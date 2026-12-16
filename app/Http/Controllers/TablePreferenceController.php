<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateTablePreferenceRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class TablePreferenceController extends Controller
{
    public function update(UpdateTablePreferenceRequest $request, string $table): JsonResponse
    {
        DB::table('user_table_preferences')->upsert([[
            'user_id' => $request->user()->id,
            'table_key' => $table,
            'preferences' => json_encode($request->validated(), JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]], ['user_id', 'table_key'], ['preferences', 'updated_at']);

        return response()->json(['data' => $request->validated()]);
    }
}
