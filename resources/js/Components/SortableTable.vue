<script setup>
import { computed, ref, useSlots, watch } from 'vue';

import { usePage } from '@inertiajs/vue3';
import axios from 'axios';
import { AdjustmentsHorizontalIcon } from '@heroicons/vue/24/outline';

const props = defineProps({
    tableKey: { type: String, default: null },
    columns: {
        type: Array,
        required: true,
    },
    rows: {
        type: Array,
        required: true,
    },
    emptyMessage: {
        type: String,
        default: 'Nessun dato trovato.',
    },
    // Controlled mode: sorting is delegated to the parent (e.g. backend).
    controlled: {
        type: Boolean,
        default: false,
    },
    sortKey: {
        type: String,
        default: null,
    },
    sortDir: {
        type: String,
        default: 'asc',
    },
    flush: {
        type: Boolean,
        default: false,
    },
});

const page = usePage();
const showSettings = ref(false);
const saving = ref(false);
const feedback = ref('');
const selectedKeys = ref([]);
const density = ref('comfortable');
const defaultKeys = () => props.columns.filter(column => column.defaultVisible !== false).map(column => column.key);
watch(() => [props.tableKey, page.props.auth?.user?.id, page.props.tablePreferences], () => {
    const saved = page.props.tablePreferences?.[props.tableKey];
    selectedKeys.value = saved?.columns ?? defaultKeys();
    density.value = saved?.density ?? 'comfortable';
}, { immediate: true });
const orderedColumns = computed(() => {
    const keys = [...new Set([...selectedKeys.value, ...props.columns.map(column => column.key)])];
    return keys.map(key => props.columns.find(column => column.key === key)).filter(Boolean);
});
const visibleColumns = computed(() => {
    const visible = orderedColumns.value.filter(column => selectedKeys.value.includes(column.key) || column.required);
    return visible.length ? visible : props.columns.slice(0, 1);
});
const cellPadding = computed(() => density.value === 'compact' ? 'px-3 py-2' : 'px-5 py-4');
function moveColumn(key, offset) {
    const keys = orderedColumns.value.map(column => column.key);
    const index = keys.indexOf(key);
    if (index < 0 || index + offset < 0 || index + offset >= keys.length) return;
    [keys[index], keys[index + offset]] = [keys[index + offset], keys[index]];
    const selected = new Set(selectedKeys.value);
    selectedKeys.value = keys.filter(key => selected.has(key));
}
function resetColumns() {
    selectedKeys.value = defaultKeys();
    density.value = 'comfortable';
    feedback.value = '';
}
async function savePreferences() {
    saving.value = true;
    feedback.value = '';
    try {
        const response = await axios.put(route('table-preferences.update', props.tableKey), {
            columns: visibleColumns.value.map(column => column.key), density: density.value,
        });
        page.props.tablePreferences = { ...page.props.tablePreferences, [props.tableKey]: response.data.data };
        feedback.value = 'Vista salvata nel tuo profilo.';
    } catch {
        feedback.value = 'Salvataggio non riuscito. Riprova.';
    } finally {
        saving.value = false;
    }
}
function displayValue(row, column) {
    const value = getNestedValue(row, column.key);
    if (value == null || value === '') return '—';
    if (column.format === 'date') {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium' }).format(date);
    }
    return value;
}

const emit = defineEmits(['sort']);

const slots = useSlots();
const localSortKey = ref(null);
const localSortDir = ref('asc');

const currentSortKey = computed(() => (props.controlled ? props.sortKey : localSortKey.value));
const currentSortDir = computed(() => (props.controlled ? props.sortDir : localSortDir.value));

const setSort = (col) => {
    if (col.sortable === false) return;

    let key;
    let dir;

    if (currentSortKey.value === col.key) {
        key = col.key;
        dir = currentSortDir.value === 'asc' ? 'desc' : 'asc';
    } else {
        key = col.key;
        dir = 'asc';
    }

    if (props.controlled) {
        emit('sort', { key, dir });
        return;
    }

    localSortKey.value = key;
    localSortDir.value = dir;
};

const getNestedValue = (obj, key) => key.split('.').reduce((o, k) => (o != null ? o[k] : null), obj);

const sortedRows = computed(() => {
    // In controlled mode, the parent/backend is responsible for sorting.
    if (props.controlled) return props.rows;

    const sortKey = localSortKey.value;
    if (!sortKey) return props.rows;

    return [...props.rows].sort((a, b) => {
        const av = getNestedValue(a, sortKey);
        const bv = getNestedValue(b, sortKey);

        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;

        if (typeof av === 'number' && typeof bv === 'number') {
            return localSortDir.value === 'asc' ? av - bv : bv - av;
        }

        const da = Date.parse(av);
        const db = Date.parse(bv);
        if (!Number.isNaN(da) && !Number.isNaN(db)) {
            return localSortDir.value === 'asc' ? da - db : db - da;
        }

        const sa = String(av).toLowerCase();
        const sb = String(bv).toLowerCase();
        if (sa < sb) return localSortDir.value === 'asc' ? -1 : 1;
        if (sa > sb) return localSortDir.value === 'asc' ? 1 : -1;
        return 0;
    });
});

const totalCols = computed(() => visibleColumns.value.length + (slots.actions ? 1 : 0));
</script>

<template>
    <div class="min-w-0">
        <div v-if="tableKey" class="border-b border-outline-variant/30 bg-surface-container-lowest p-3 text-on-surface">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <span class="text-xs text-on-surface-variant">{{ rows.length }} righe in questa pagina · {{ visibleColumns.length }} colonne</span>
                <button type="button" class="app-button inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface-container-high px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary" :aria-expanded="showSettings" @click="showSettings = !showSettings">
                    <AdjustmentsHorizontalIcon class="h-5 w-5" /> Personalizza tabella
                </button>
            </div>
            <section v-if="showSettings" aria-label="Personalizza tabella" class="mt-3 grid gap-4 rounded-xl border border-outline-variant/30 bg-surface-container-low p-4">
                <p class="text-sm text-on-surface-variant">Scegli le informazioni da mostrare e il loro ordine. La vista è personale e viene salvata per questa tabella.</p>
                <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    <div v-for="(column, index) in orderedColumns" :key="column.key" class="flex items-center gap-2 rounded-lg bg-surface-container-lowest px-3">
                        <label class="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-sm">
                            <input v-model="selectedKeys" type="checkbox" :value="column.key" :disabled="saving || column.required || (selectedKeys.length === 1 && selectedKeys.includes(column.key))" class="rounded border-outline text-primary focus:ring-primary" />
                            {{ column.label }}
                        </label>
                        <button type="button" :aria-label="'Sposta a sinistra: ' + column.label" :disabled="saving || index === 0 || !selectedKeys.includes(column.key)" class="min-h-11 px-2 disabled:opacity-30" @click="moveColumn(column.key, -1)">←</button>
                        <button type="button" :aria-label="'Sposta a destra: ' + column.label" :disabled="saving || index === orderedColumns.length - 1 || !selectedKeys.includes(column.key)" class="min-h-11 px-2 disabled:opacity-30" @click="moveColumn(column.key, 1)">→</button>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-3">
                    <label class="flex items-center gap-2 text-sm">Densità
                        <select v-model="density" :disabled="saving" class="rounded-lg border-outline-variant bg-surface-container-lowest text-sm focus:ring-primary">
                            <option value="comfortable">Comoda</option><option value="compact">Compatta</option>
                        </select>
                    </label>
                    <button type="button" :disabled="saving" class="app-button min-h-11 rounded-xl px-4 text-sm font-semibold" @click="resetColumns">Ripristina predefinite</button>
                    <button type="button" :disabled="saving" class="app-button min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-50" @click="savePreferences">{{ saving ? 'Salvataggio…' : 'Salva nel profilo' }}</button>
                    <p role="status" class="text-sm">{{ feedback }}</p>
                </div>
            </section>
        </div>
        <div :class="['overflow-x-auto', flush ? '' : 'rounded-2xl border border-outline-variant/35']">
            <table class="min-w-full border-collapse text-sm text-on-surface">
                <thead class="border-b border-outline-variant/35 bg-surface-container-low text-on-surface-variant">
                    <tr>
                        <th
                            v-for="col in visibleColumns"
                            :key="col.key"
                            scope="col"
                            :class="[
                                'whitespace-nowrap px-5 py-3.5 text-[11px] font-bold uppercase tracking-[0.12em] select-none',
                                col.align === 'right' ? 'text-right' : 'text-left',
                                col.sortable !== false ? 'cursor-pointer transition hover:text-primary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary' : '',
                            ]"
                            :tabindex="col.sortable !== false ? 0 : undefined"
                            :aria-sort="currentSortKey === col.key ? (currentSortDir === 'asc' ? 'ascending' : 'descending') : 'none'"
                            @click="setSort(col)"
                            @keydown.enter.prevent="setSort(col)"
                            @keydown.space.prevent="setSort(col)"
                        >
                            <span class="inline-flex items-center gap-2">
                                {{ col.label }}
                                <span v-if="col.sortable !== false" class="inline-flex flex-col leading-none">
                                    <svg
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        :class="[
                                            'h-3 w-3 -mb-1 transition-colors',
                                            currentSortKey === col.key && currentSortDir === 'asc' ? 'text-primary' : 'text-outline-variant',
                                        ]"
                                    >
                                        <path fill-rule="evenodd" d="M14.77 12.79a.75.75 0 01-1.06-.02L10 8.832 6.29 12.77a.75.75 0 11-1.08-1.04l4.25-4.5a.75.75 0 011.08 0l4.25 4.5a.75.75 0 01-.02 1.06z" clip-rule="evenodd" />
                                    </svg>
                                    <svg
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        :class="[
                                            'h-3 w-3 transition-colors',
                                            currentSortKey === col.key && currentSortDir === 'desc' ? 'text-primary' : 'text-outline-variant',
                                        ]"
                                    >
                                        <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" />
                                    </svg>
                                </span>
                            </span>
                        </th>

                        <th
                            v-if="slots.actions"
                            scope="col"
                            class="sticky right-0 z-20 min-w-[112px] whitespace-nowrap border-l border-outline-variant/35 bg-surface-container-low px-5 py-3.5 text-right text-[11px] font-bold uppercase tracking-[0.12em] text-on-surface-variant shadow-[-12px_0_18px_-18px_rgba(15,23,42,0.8)]"
                        >
                            Azioni
                        </th>
                    </tr>
                </thead>

                <tbody>
                    <tr v-if="sortedRows.length === 0">
                        <td :colspan="totalCols" class="bg-surface-container-lowest px-6 py-16 text-center text-sm text-on-surface-variant">
                            {{ emptyMessage }}
                        </td>
                    </tr>

                    <tr
                        v-for="(row, index) in sortedRows"
                        :key="row.id ?? JSON.stringify(row)"
                        :class="[
                            'border-t border-outline-variant/25 transition-colors first:border-t-0 hover:bg-primary-container/25',
                            index % 2 === 0 ? 'bg-surface-container-lowest' : 'bg-surface/45',
                        ]"
                    >
                        <td
                            v-for="col in visibleColumns"
                            :key="col.key"
                            :class="[
                                'align-middle text-sm', cellPadding,
                                col.align === 'right' ? 'text-right' : 'text-left',
                            ]"
                        >
                            <slot :name="'cell-' + col.key" :row="row" :value="getNestedValue(row, col.key)">
                                <span class="text-on-surface-variant">
                                    {{ displayValue(row, col) }}
                                </span>
                            </slot>
                        </td>

                        <td v-if="slots.actions" :class="cellPadding" class="sticky right-0 z-10 min-w-[112px] border-l border-outline-variant/25 bg-surface-container-lowest text-right align-middle shadow-[-12px_0_18px_-18px_rgba(15,23,42,0.8)]">
                            <slot name="actions" :row="row" />
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
