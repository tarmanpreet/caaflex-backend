<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTablePreferenceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'columns' => ['required', 'array', 'min:1', 'max:100'],
            'columns.*' => ['required', 'string', 'max:100', 'distinct', 'regex:/^[a-zA-Z0-9_.-]+$/'],
            'column_order' => ['sometimes', 'array', 'min:1', 'max:100'],
            'column_order.*' => ['required', 'string', 'max:100', 'distinct', 'regex:/^[a-zA-Z0-9_.-]+$/'],
            'density' => ['required', Rule::in(['comfortable', 'compact'])],
        ];
    }
}
