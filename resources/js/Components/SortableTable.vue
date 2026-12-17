<script setup>
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, useSlots, watch } from 'vue';

import { usePage } from '@inertiajs/vue3';
import axios from 'axios';
import Modal from '@/Components/Modal.vue';
import { AdjustmentsHorizontalIcon, Bars3Icon, ChevronUpIcon, ChevronDownIcon, CheckCircleIcon, XMarkIcon } from '@heroicons/vue/24/outline';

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
const settingsTitleId = `table-settings-title-${getCurrentInstance()?.uid}`;
const showSettings = ref(false);
const saving = ref(false);
const feedback = ref('');
const selectedKeys = ref([]);
const columnOrder = ref([]);
const density = ref('comfortable');
const draftSelectedKeys = ref([]);
const draftOrder = ref([]);
const draftDensity = ref('comfortable');
const draggedKey = ref(null);
const dropIndex = ref(0);
const dropAllowed = ref(false);
const dragPosition = ref({ x: 0, y: 0 });
const dragSize = ref({ width: 0, height: 0 });
let dragSession = null;
let scrollFrame = null;
const announcement = ref('');
const defaultKeys = () => props.columns.filter(column => column.defaultVisible !== false || column.required).map(column => column.key);
const normalizeOrder = (keys = []) => [...new Set([...keys, ...props.columns.map(column => column.key)])]
    .filter(key => props.columns.some(column => column.key === key));
const columnsForKeys = keys => keys.map(key => props.columns.find(column => column.key === key)).filter(Boolean);
watch(() => [props.tableKey, page.props.auth?.user?.id, page.props.tablePreferences], () => {
    const saved = page.props.tablePreferences?.[props.tableKey];
    selectedKeys.value = saved?.columns ?? defaultKeys();
    columnOrder.value = normalizeOrder(saved?.column_order ?? saved?.columns);
    density.value = saved?.density ?? 'comfortable';
}, { immediate: true });
const orderedColumns = computed(() => columnsForKeys(columnOrder.value));
const draftColumns = computed(() => columnsForKeys(draftOrder.value));
const previewOrder = computed(() => {
    if (!draggedKey.value) return draftOrder.value;
    const keys = draftOrder.value.filter(key => key !== draggedKey.value);
    keys.splice(dropIndex.value, 0, draggedKey.value);
    return keys;
});
const previewColumns = computed(() => columnsForKeys(previewOrder.value));
const draggedColumn = computed(() => props.columns.find(column => column.key === draggedKey.value));
const dragPreviewStyle = computed(() => ({
    width: `${dragSize.value.width}px`,
    minHeight: `${dragSize.value.height}px`,
    transform: `translate3d(${dragPosition.value.x}px, ${dragPosition.value.y}px, 0)`,
}));
const draftVisibleKeys = computed(() => draftColumns.value
    .filter(column => draftSelectedKeys.value.includes(column.key) || column.required).map(column => column.key));
const visibleColumns = computed(() => {
    const visible = orderedColumns.value.filter(column => selectedKeys.value.includes(column.key) || column.required);
    return visible.length ? visible : props.columns.slice(0, 1);
});
const cellPadding = computed(() => density.value === 'compact' ? 'px-3 py-2' : 'px-5 py-4');
function openSettings() {
    draftOrder.value = [...columnOrder.value];
    draftSelectedKeys.value = visibleColumns.value.map(column => column.key);
    draftDensity.value = density.value;
    feedback.value = '';
    announcement.value = '';
    showSettings.value = true;
}
function cancelDrag() {
    const session = dragSession;
    dragSession = null;
    if (session) {
        if (scrollFrame !== null) session.window.cancelAnimationFrame(scrollFrame);
        session.window.removeEventListener('blur', cancelDrag);
        session.window.removeEventListener('keydown', cancelDragOnEscape, true);
        session.document.removeEventListener('visibilitychange', cancelDrag);
        if (draggedKey.value) {
            session.document.body.style.cursor = session.previousCursor;
            session.document.body.style.userSelect = session.previousUserSelect;
        }
        if (session.list.hasPointerCapture(session.pointerId)) session.list.releasePointerCapture(session.pointerId);
    }
    scrollFrame = null;
    draggedKey.value = null;
    dropAllowed.value = false;
}
async function restoreDragFocus(session) {
    await nextTick();
    const row = [...session.list.querySelectorAll('[data-column-key]')].find(row => row.dataset.columnKey === session.key);
    row?.querySelector('[data-drag-handle]')?.focus({ preventScroll: true });
}
async function cancelDragOnEscape(event) {
    if (event.key !== 'Escape' || !dragSession) return;
    event.preventDefault();
    event.stopPropagation();
    const session = dragSession;
    cancelDrag();
    await restoreDragFocus(session);
}
onBeforeUnmount(cancelDrag);
function closeSettings() {
    if (saving.value) return;
    cancelDrag();
    showSettings.value = false;
}
function reorderColumn(key, targetKey) {
    if (saving.value || key === targetKey) return;
    const keys = [...draftOrder.value];
    const from = keys.indexOf(key);
    const to = keys.indexOf(targetKey);
    if (from < 0 || to < 0) return;
    keys.splice(from, 1);
    keys.splice(to, 0, key);
    draftOrder.value = keys;
    const column = props.columns.find(column => column.key === key);
    announcement.value = `${column.label}, posizione ${to + 1} di ${keys.length}.`;
}
function moveColumn(key, offset) {
    if (dragSession) return;
    const index = draftOrder.value.indexOf(key);
    const targetKey = draftOrder.value[index + offset];
    if (targetKey) reorderColumn(key, targetKey);
}
function startDrag(event, key) {
    if (saving.value || dragSession || event.button !== 0 || event.isPrimary === false) return;
    const handle = event.currentTarget;
    const list = handle.closest('[data-column-list]');
    const row = handle.closest('[data-column-key]');
    const bounds = row.getBoundingClientRect();
    const document = handle.ownerDocument;
    dragSession = {
        key, list, document, window: document.defaultView, pointerId: event.pointerId,
        startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
        offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
        touchOffset: event.pointerType === 'touch' ? 40 : 0,
        previousCursor: document.body.style.cursor, previousUserSelect: document.body.style.userSelect,
    };
    dragSize.value = { width: bounds.width, height: bounds.height };
    dropIndex.value = draftOrder.value.indexOf(key);
    handle.focus({ preventScroll: true });
    list.setPointerCapture(event.pointerId);
    dragSession.window.addEventListener('blur', cancelDrag);
    dragSession.window.addEventListener('keydown', cancelDragOnEscape, true);
    document.addEventListener('visibilitychange', cancelDrag);
}
function updateDropPosition() {
    const session = dragSession;
    if (!session || !draggedKey.value) return;
    const bounds = session.list.getBoundingClientRect();
    dropAllowed.value = session.x >= bounds.left - 16 && session.x <= bounds.right + 16
        && session.y >= bounds.top && session.y <= bounds.bottom;
    if (!dropAllowed.value) return;
    const rows = [...session.list.querySelectorAll('[data-column-key]')];
    const rowTop = row => bounds.top + session.list.clientTop + row.offsetTop - session.list.scrollTop;
    const placeholder = rows.find(row => row.dataset.columnKey === draggedKey.value);
    if (placeholder && session.y >= rowTop(placeholder) && session.y <= rowTop(placeholder) + placeholder.offsetHeight) return;
    dropIndex.value = rows.filter(row => row.dataset.columnKey !== draggedKey.value
        && session.y >= rowTop(row) + row.offsetHeight / 2).length;
}
function scrollWhileDragging(timestamp) {
    scrollFrame = null;
    const session = dragSession;
    if (!session || !draggedKey.value) return;
    const bounds = session.list.getBoundingClientRect();
    const elapsed = Math.min(32, timestamp - (session.lastFrame ?? timestamp));
    session.lastFrame = timestamp;
    if (session.x >= bounds.left - 24 && session.x <= bounds.right + 24
        && session.y >= bounds.top - 40 && session.y <= bounds.bottom + 40) {
        const edge = Math.min(56, bounds.height / 3);
        const proximity = session.y < bounds.top + edge
            ? -Math.min(1, (bounds.top + edge - session.y) / edge)
            : session.y > bounds.bottom - edge ? Math.min(1, (session.y - bounds.bottom + edge) / edge) : 0;
        if (proximity) {
            session.list.scrollTop += proximity * elapsed * 0.65;
            updateDropPosition();
        }
    }
    scrollFrame = session.window.requestAnimationFrame(scrollWhileDragging);
}
function updateDrag(event) {
    const session = dragSession;
    if (!session || event.pointerId !== session.pointerId) return;
    session.x = event.clientX;
    session.y = event.clientY;
    if (!draggedKey.value) {
        if (Math.hypot(session.x - session.startX, session.y - session.startY) < 5) return;
        draggedKey.value = session.key;
        session.document.body.style.cursor = 'grabbing';
        session.document.body.style.userSelect = 'none';
        scrollFrame = session.window.requestAnimationFrame(scrollWhileDragging);
        announcement.value = `${draggedColumn.value.label} selezionata. Trascina per spostarla, Esc per annullare.`;
    }
    dragPosition.value = {
        x: Math.max(8, Math.min(session.x - session.offsetX, session.window.innerWidth - dragSize.value.width - 8)),
        y: Math.max(8, Math.min(session.y - session.offsetY - session.touchOffset, session.window.innerHeight - dragSize.value.height - 8)),
    };
    updateDropPosition();
}
async function finishDrag(event) {
    const session = dragSession;
    if (!session || event.pointerId !== session.pointerId) return;
    updateDrag(event);
    if (draggedKey.value && dropAllowed.value) {
        draftOrder.value = [...previewOrder.value];
        announcement.value = `${draggedColumn.value.label}, posizione ${dropIndex.value + 1} di ${draftOrder.value.length}.`;
    }
    cancelDrag();
    await restoreDragFocus(session);
}
function resetColumns() {
    cancelDrag();
    draftOrder.value = props.columns.map(column => column.key);
    draftSelectedKeys.value = defaultKeys();
    draftDensity.value = 'comfortable';
    feedback.value = '';
}
async function savePreferences() {
    if (saving.value || dragSession || !draftVisibleKeys.value.length) return;
    saving.value = true;
    feedback.value = '';
    try {
        const response = await axios.put(route('table-preferences.update', props.tableKey), {
            columns: [...draftVisibleKeys.value], column_order: [...draftOrder.value], density: draftDensity.value,
        });
        page.props.tablePreferences = { ...page.props.tablePreferences, [props.tableKey]: response.data.data };
        selectedKeys.value = response.data.data.columns;
        columnOrder.value = normalizeOrder(response.data.data.column_order);
        density.value = response.data.data.density;
        showSettings.value = false;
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
                <button type="button" class="app-button inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface-container-high px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary" aria-haspopup="dialog" @click="openSettings">
                    <AdjustmentsHorizontalIcon class="h-5 w-5" /> Personalizza tabella
                </button>
            </div>
            <p v-if="feedback && !showSettings" role="status" class="mt-2 text-sm text-on-surface-variant">{{ feedback }}</p>
        </div>
        <Modal :show="showSettings" :closeable="!saving" :labelled-by="settingsTitleId" @close="closeSettings">
            <div class="flex max-h-[calc(100dvh-2rem)] flex-col">
                <header class="shrink-0 px-6 pb-3 pt-5">
                    <div class="flex items-center justify-between gap-3">
                        <h2 :id="settingsTitleId" class="font-headline text-xl font-bold text-on-surface">Personalizza tabella</h2>
                        <button type="button" aria-label="Chiudi personalizzazione" :disabled="saving" class="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary" @click="closeSettings"><XMarkIcon class="h-5 w-5" /></button>
                    </div>
                </header>
                <div class="min-h-0 overflow-y-auto px-6 pb-5 text-sm leading-6 text-on-surface-variant">
                    <p>Scegli le colonne visibili. Trascina la maniglia per ordinarle, oppure usa le frecce.</p>
                    <div class="my-4 flex flex-wrap items-center justify-between gap-3">
                        <span class="text-sm font-semibold text-on-surface">{{ draftVisibleKeys.length }} di {{ columns.length }} colonne visibili</span>
                        <label class="flex items-center gap-2 text-sm">Densità
                            <select v-model="draftDensity" aria-label="Densità" :disabled="saving" class="rounded-lg border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:ring-primary">
                                <option value="comfortable">Comoda</option><option value="compact">Compatta</option>
                            </select>
                        </label>
                    </div>
                    <TransitionGroup tag="ol" name="column-sort" data-column-list aria-label="Ordine delle colonne" @pointermove="updateDrag" @pointerup="finishDrag" @pointercancel="cancelDrag" @lostpointercapture="cancelDrag" @keydown.esc.stop.prevent="dragSession ? cancelDrag() : closeSettings()"
                        :class="draggedKey ? 'select-none' : ''" class="relative grid max-h-[45dvh] gap-2 overflow-y-auto overscroll-contain rounded-xl border border-outline-variant/30 bg-surface-container-low p-2">
                        <li v-for="(column, index) in previewColumns" :key="column.key" :data-column-key="column.key"
                            :class="['relative flex items-center gap-2 rounded-xl border px-2 text-on-surface', draggedKey === column.key ? 'border-dashed border-primary bg-primary-container/30' : 'border-outline-variant/30 bg-surface-container-lowest']"
                            :style="draggedKey === column.key ? { minHeight: `${dragSize.height}px` } : undefined">
                            <span v-if="draggedKey === column.key" aria-hidden="true" class="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm font-semibold text-primary"><Bars3Icon class="h-4 w-4" /> Rilascia qui · {{ index + 1 }}</span>
                            <div :class="['flex w-full items-center gap-2', draggedKey === column.key ? 'invisible' : '']">
                                <button data-drag-handle type="button" :aria-label="'Riordina: ' + column.label" :disabled="saving" class="grid h-11 w-11 shrink-0 touch-none select-none place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary" :class="draggedKey ? 'cursor-grabbing' : 'cursor-grab'"
                                    @pointerdown="startDrag($event, column.key)" @dragstart.prevent
                                    @keydown.up.prevent="moveColumn(column.key, -1)" @keydown.down.prevent="moveColumn(column.key, 1)">
                                    <Bars3Icon class="h-5 w-5" />
                                </button>
                                <label class="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 text-sm">
                                    <input v-model="draftSelectedKeys" type="checkbox" :value="column.key" :disabled="saving || !!draggedKey || column.required || (draftVisibleKeys.length === 1 && draftVisibleKeys.includes(column.key))" class="rounded border-outline text-primary focus:ring-primary" />
                                    <span class="min-w-0 break-words">{{ column.label }}<span v-if="column.required" class="block text-xs text-on-surface-variant">Sempre visibile</span></span>
                                </label>
                                <div class="flex shrink-0">
                                    <button type="button" :aria-label="'Sposta su: ' + column.label" :disabled="saving || !!draggedKey || index === 0" class="grid h-11 w-9 place-items-center rounded-lg hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30" @click="moveColumn(column.key, -1)"><ChevronUpIcon class="h-4 w-4" /></button>
                                    <button type="button" :aria-label="'Sposta giù: ' + column.label" :disabled="saving || !!draggedKey || index === draftColumns.length - 1" class="grid h-11 w-9 place-items-center rounded-lg hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30" @click="moveColumn(column.key, 1)"><ChevronDownIcon class="h-4 w-4" /></button>
                                </div>
                            </div>
                        </li>
                    </TransitionGroup>
                    <p aria-live="polite" class="sr-only">{{ announcement }}</p>
                    <p v-if="feedback" role="alert" class="mt-3 text-sm text-error">{{ feedback }}</p>
                </div>
                <Teleport to="body">
                    <div v-if="draggedColumn" data-column-drag-preview aria-hidden="true" :style="dragPreviewStyle"
                        :class="['pointer-events-none fixed left-0 top-0 z-[100] flex items-center gap-3 rounded-xl border-2 border-primary bg-surface-container-lowest px-4 py-3 text-on-surface shadow-2xl ring-4 ring-primary/15 will-change-transform', !dropAllowed ? 'opacity-75' : '']">
                        <Bars3Icon class="h-5 w-5 shrink-0 text-primary" />
                        <CheckCircleIcon v-if="draftSelectedKeys.includes(draggedColumn.key) || draggedColumn.required" class="h-5 w-5 shrink-0 text-primary" />
                        <span v-else class="h-4 w-4 shrink-0 rounded border border-outline" />
                        <div class="min-w-0 flex-1">
                            <p class="break-words text-sm font-bold">{{ draggedColumn.label }}</p>
                            <p class="text-xs text-on-surface-variant">{{ dropAllowed ? `Posizione ${dropIndex + 1} di ${columns.length}` : 'Fuori dalla lista · rilascio annullato' }}</p>
                        </div>
                    </div>
                </Teleport>
                <footer class="grid shrink-0 grid-cols-2 gap-2 border-t border-outline-variant/35 bg-surface-container-low px-6 py-4 sm:flex sm:items-center sm:justify-end">
                    <button type="button" :disabled="saving || !!draggedKey" class="app-button col-span-2 min-h-11 rounded-xl px-4 text-sm font-semibold sm:mr-auto" @click="resetColumns">Ripristina predefinite</button>
                    <button type="button" :disabled="saving" class="app-button min-h-11 rounded-xl px-4 text-sm font-semibold" @click="closeSettings">Annulla</button>
                    <button type="button" :disabled="saving || !!draggedKey || !draftVisibleKeys.length" class="app-button min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-50" @click="savePreferences">{{ saving ? 'Salvataggio…' : 'Salva nel profilo' }}</button>
                </footer>
            </div>
        </Modal>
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

<style scoped>
.column-sort-move {
    transition: transform 180ms ease;
}
@media (prefers-reduced-motion: reduce) {
    .column-sort-move {
        transition: none;
    }
}
</style>
