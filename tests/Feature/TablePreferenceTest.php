<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TablePreferenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_preferences_are_saved_per_user_and_table_and_shared_after_reload(): void
    {
        $this->withoutVite();
        $user = User::factory()->create(['is_active' => true]);
        $other = User::factory()->create(['is_active' => true]);
        $preferences = ['columns' => ['status', 'id'], 'density' => 'compact'];
        $this->actingAs($user)->putJson(route('table-preferences.update', 'practices.index.1'), $preferences)->assertOk()->assertJsonPath('data.columns', $preferences['columns'])->assertJsonPath('data.density', 'compact');
        $this->putJson(route('table-preferences.update', 'clients.index.1'), ['columns' => ['phone'], 'density' => 'comfortable'])->assertOk();
        $this->putJson(route('table-preferences.update', 'practices.index.1'), ['columns' => ['id'], 'density' => 'comfortable'])->assertOk();
        $this->assertSame(2, DB::table('user_table_preferences')->where('user_id', $user->id)->count());
        $this->actingAs($other)->putJson(route('table-preferences.update', 'practices.index.1'), $preferences)->assertOk();
        $this->assertSame(3, DB::table('user_table_preferences')->count());
        $request = \Illuminate\Http\Request::create('/');
        $request->setUserResolver(fn () => $user);
        $shared = (new \App\Http\Middleware\HandleInertiaRequests)->share($request);
        $this->assertSame(['id'], $shared['tablePreferences']()['practices.index.1']['columns']);
        $this->assertSame(['phone'], $shared['tablePreferences']()['clients.index.1']['columns']);
    }

    public function test_invalid_preferences_are_rejected(): void
    {
        $this->actingAs(User::factory()->create(['is_active' => true]));
        foreach ([[], ['id', 'id'], ['<script>']] as $columns) {
            $this->putJson(route('table-preferences.update', 'practices.index.1'), ['columns' => $columns, 'density' => 'compact'])->assertUnprocessable();
        }
        $this->putJson(route('table-preferences.update', 'practices.index.1'), ['columns' => ['id'], 'density' => 'invalid'])->assertUnprocessable();
        $this->assertSame(0, DB::table('user_table_preferences')->count());
    }

    public function test_full_column_order_including_hidden_columns_is_saved_and_shared(): void
    {
        $user = User::factory()->create(['is_active' => true]);
        $preferences = ['columns' => ['id', 'status'], 'column_order' => ['phone', 'id', 'status'], 'density' => 'compact'];
        $this->actingAs($user)->putJson(route('table-preferences.update', 'practices.index.1'), $preferences)
            ->assertOk()->assertJsonPath('data.column_order', $preferences['column_order']);
        $request = \Illuminate\Http\Request::create('/');
        $request->setUserResolver(fn () => $user);
        $shared = (new \App\Http\Middleware\HandleInertiaRequests)->share($request);
        $this->assertSame($preferences['column_order'], $shared['tablePreferences']()['practices.index.1']['column_order']);
    }

    public function test_invalid_column_order_is_rejected(): void
    {
        $this->actingAs(User::factory()->create(['is_active' => true]));
        foreach ([[], ['id', 'id'], ['<script>'], 'id', null] as $order) {
            $this->putJson(route('table-preferences.update', 'practices.index.1'), [
                'columns' => ['id'], 'column_order' => $order, 'density' => 'compact',
            ])->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('user_table_preferences')->count());
    }

    public function test_guests_cannot_save_preferences(): void
    {
        $this->putJson(route('table-preferences.update', 'practices.index.1'), ['columns' => ['id'], 'density' => 'compact'])->assertUnauthorized();
    }
}
