<script setup>
import axios from 'axios';
import ConfirmationModal from '@/Components/ConfirmationModal.vue';
import { computed, ref, onMounted, watch } from 'vue';
import { router, usePage, Link } from '@inertiajs/vue3';
import AppLayout from '@/Layouts/AppLayout.vue';
import IconButton from '@/Components/IconButton.vue';
import Pagination from '@/Components/Pagination.vue';
import SortableTable from '@/Components/SortableTable.vue';
import UiSectionCard from '@/Components/ui/UiSectionCard.vue';
import UiStatusBadge from '@/Components/ui/UiStatusBadge.vue';
import { AdjustmentsHorizontalIcon, ChevronDownIcon, EyeIcon, FunnelIcon, MagnifyingGlassIcon, PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline';

const props = defineProps({
    practices: Object,
    filters: Object,
    summary: Object,
    practiceTypes: Array,
});

const selected=ref([]); const tab=ref('practices'); const operations=ref(null); const showActions=ref(false); const bulkBusy=ref(false); const bulkError=ref(''); const bulkSuccess=ref(''); const bulkAction=ref('status'); const bulkStatus=ref('in_lavorazione'); const bulkOperators=ref([]);
const states={nuova:'Nuova',in_lavorazione:'In lavorazione',in_attesa_documenti:'In attesa documenti',completata:'Completata',annullata:'Annullata',sospesa:'Sospesa'};
async function loadOperations(){try{operations.value=(await axios.get(route('operations.data'))).data.data;}catch{bulkError.value='Impossibile caricare le azioni e il carico di lavoro.';}}
onMounted(loadOperations);
watch(()=>props.practices.data,()=>selected.value=[]);
function selectPage(){const ids=props.practices.data.map(p=>p.id);selected.value=ids.every(id=>selected.value.includes(id))?[]:ids.slice(0,100);}
async function applyBulk(){bulkBusy.value=true;bulkError.value='';try{const response=await axios.post(route('operations.bulk'),{ids:selected.value,action:bulkAction.value,status:bulkStatus.value,user_ids:bulkOperators.value});bulkSuccess.value=`${response.data.data.count} pratiche aggiornate.`;selected.value=[];showActions.value=false;router.reload({only:['practices','summary']});await loadOperations();}catch(e){bulkError.value=Object.values(e.response?.data?.errors??{}).flat().join(' ')||e.response?.data?.message||'Operazione non riuscita.';}finally{bulkBusy.value=false;}}
const columns = [
    { key: 'selection', label: 'Seleziona', sortable: false, required: true },
    { key: 'id', label: 'ID' },
    { key: 'client.first_name', label: 'Cliente', sortable: false },
    { key: 'type', label: 'Tipo' },
    { key: 'status', label: 'Stato' },
    { key: 'reference_year', label: 'Anno' },
    { key: 'assigned_users', label: 'Assegnati', sortable: false },
    { key: 'tracking_code', label: 'Codice pubblico', sortable: false, defaultVisible: false },
    { key: 'client.fiscal_code', label: 'Codice fiscale cliente', sortable: false, defaultVisible: false },
    { key: 'client.phone', label: 'Telefono cliente', sortable: false, defaultVisible: false },
    { key: 'branch.name', label: 'Filiale', sortable: false, defaultVisible: false },
    { key: 'procedure.name', label: 'Procedura', sortable: false, defaultVisible: false },
    { key: 'deadline_at', label: 'Data finale', sortable: false, defaultVisible: false, format: 'date' },
    { key: 'created_at', label: 'Creata il', sortable: false, defaultVisible: false, format: 'date' },
    { key: 'updated_at', label: 'Aggiornata il', sortable: false, defaultVisible: false, format: 'date' },
];

const page = usePage();
const search = ref(props.filters?.search ?? '');
const sortKey = ref(props.filters?.sort ?? 'id');
const sortDir = ref(props.filters?.direction ?? 'desc');
const statusFilter = ref(props.filters?.status ?? '');
const practiceTypeFilter = ref(props.filters?.practice_type_id ?? '');
const showAdvancedFilters = ref(Boolean(statusFilter.value || practiceTypeFilter.value));
const canCreate = computed(() => page.props.auth.user?.permissions?.includes('practices.create'));

const performSearch = () => {
    router.get(route('practices.index'), {
        search: search.value,
        sort: sortKey.value,
        direction: sortDir.value,
        status: statusFilter.value,
        practice_type_id: practiceTypeFilter.value,
    }, { preserveState: true, replace: true });
};

const onSort = ({ key, dir }) => {
    sortKey.value = key;
    sortDir.value = dir;
    router.get(route('practices.index'), {
        search: search.value,
        sort: key,
        direction: dir,
        status: statusFilter.value,
        practice_type_id: practiceTypeFilter.value,
    }, { preserveState: true, replace: true });
};

const filterByStatus = (status) => {
    statusFilter.value = status;
    performSearch();
};

const resetFilters = () => {
    search.value = '';
    statusFilter.value = '';
    practiceTypeFilter.value = '';
    showAdvancedFilters.value = false;
    performSearch();
};

const activeFilterCount = computed(() => [search.value, statusFilter.value, practiceTypeFilter.value].filter(Boolean).length);
const activeStatus = computed(() => statusFilter.value);

const formatStatus = (status) => status ? status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';

const statCards = computed(() => [
    { label: 'Totale', value: props.summary?.total ?? 0, tone: 'nuova', status: '' },
    { label: 'In lavorazione', value: props.summary?.active ?? 0, tone: 'in_lavorazione', status: 'in_lavorazione' },
    { label: 'In attesa documenti', value: props.summary?.pending ?? 0, tone: 'in_attesa_documenti', status: 'in_attesa_documenti' },
    { label: 'Completate', value: props.summary?.complete ?? 0, tone: 'completata', status: 'completata' },
]);
</script>

<template>
    <AppLayout title="Pratiche">
        <template #header>
            <div class="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                <div>
                    <p class="text-[11px] font-semibold uppercase tracking-[0.24em] text-on-surface-variant">Spazio di lavoro / Pratiche</p>
                    <h1 class="mt-2 font-headline text-3xl font-extrabold tracking-tight text-on-surface">Gestione pratiche</h1>
                    <p class="mt-2 max-w-2xl text-sm text-on-surface-variant">Cerca e seleziona le pratiche, applica azioni multiple e consulta il carico degli operatori.</p>
                </div>

                <Link
                    v-if="canCreate"
                    :href="route('practices.create')"
                    class="app-button inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-primary to-primary-dim px-5 py-3 text-sm font-bold text-on-primary shadow-[0px_20px_40px_rgba(0,86,210,0.18)]"
                >
                    <PlusIcon class="h-5 w-5" />
                    Nuova pratica
                </Link>
            </div>
        </template>

        <div class="space-y-8">
            <div class="flex flex-wrap gap-3" role="tablist" aria-label="Viste pratiche"><button role="tab" :aria-selected="tab==='practices'" class="app-button min-h-12 rounded-xl border px-5 dark:text-white" @click="tab='practices'">Pratiche</button><button v-if="operations?.can_assign" role="tab" :aria-selected="tab==='workload'" class="app-button min-h-12 rounded-xl border px-5 dark:text-white" @click="tab='workload'">Carico di lavoro</button></div>
            <p v-if="bulkSuccess" role="status" class="text-green-700 dark:text-green-300">{{bulkSuccess}}</p><p v-if="bulkError && !showActions" role="alert" class="text-red-700 dark:text-red-300">{{bulkError}}</p>
            <section v-if="tab==='workload'" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><article v-for="worker in operations?.workload" :key="worker.id" class="rounded-2xl bg-surface-container-lowest p-5 text-on-surface"><h3 class="font-semibold">{{worker.name}}</h3><dl class="mt-4 grid grid-cols-3 gap-3"><div><dt>Aperte</dt><dd class="text-2xl">{{worker.open_count}}</dd></div><div><dt>Scadute</dt><dd class="text-2xl text-red-600">{{worker.overdue_count}}</dd></div><div><dt>Ferme da 7 giorni</dt><dd class="text-2xl">{{worker.stalled_count}}</dd></div></dl></article></section>
            <div v-show="tab==='practices'" class="space-y-8">
            <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <div
                    v-for="card in statCards"
                    :key="card.label"
                    :class="[
                        'rounded-[1.5rem] bg-surface-container-lowest p-5 shadow-[0px_20px_40px_rgba(12,15,16,0.06)] ring-1 ring-outline-variant/10 transition',
                        activeStatus === card.status ? 'ring-2 ring-primary/50' : '',
                    ]"
                >
                    <div class="flex items-center justify-between gap-2">
                        <p class="text-[10px] font-semibold uppercase tracking-[0.2em] text-on-surface-variant">{{ card.label }}</p>
                        <button class="app-button"
                            type="button"
                            @click="filterByStatus(card.status)"
                            :class="[
                                'inline-flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[0.18em] transition',
                                activeStatus === card.status
                                    ? 'bg-primary text-on-primary'
                                    : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest',
                            ]"
                            :title="activeStatus === card.status ? 'Filtro attivo' : 'Filtra per ' + card.label"
                        >
                            <FunnelIcon class="h-3 w-3" />
                            <span>{{ activeStatus === card.status ? 'Attivo' : 'Filtra' }}</span>
                        </button>
                    </div>
                    <div class="mt-4 flex items-end justify-between gap-4">
                        <p class="font-headline text-3xl font-extrabold tracking-tight text-on-surface">{{ card.value }}</p>
                        <UiStatusBadge :label="card.label" :status="card.tone" size="sm" />
                    </div>
                </div>
            </section>

            <div v-if="operations?.can_bulk" class="flex flex-wrap items-center gap-3"><button class="app-button min-h-12 rounded-xl border px-4 dark:text-white" @click="selectPage">Seleziona / deseleziona pagina</button><span class="text-sm dark:text-gray-200">{{selected.length}} selezionate · massimo 100</span><button :disabled="!selected.length" class="app-button min-h-12 rounded-xl bg-blue-700 px-5 text-white disabled:opacity-40" @click="showActions=true;bulkError=''">Azioni</button></div>
            <UiSectionCard title="Archivio pratiche" eyebrow="Vista operativa" :padded="false">
                <div class="border-b border-outline-variant/35 bg-surface-container-lowest p-4 sm:p-5">
                    <div class="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <div class="relative min-w-0 flex-1 xl:max-w-sm">
                            <label for="practice-search" class="sr-only">Cerca pratiche</label>
                                <MagnifyingGlassIcon class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-on-surface-variant" />
                                <input
                                    id="practice-search"
                                    v-model="search"
                                    type="search"
                                    placeholder="Cerca pratiche…"
                                    class="h-11 w-full rounded-xl border-0 bg-surface-container-high pl-11 pr-4 text-sm text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary/25"
                                    @keyup.enter="performSearch"
                                >
                        </div>
                        <div class="flex flex-col gap-2 sm:flex-row">
                            <button type="button" class="app-button inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition hover:bg-surface-container-highest" :aria-expanded="showAdvancedFilters" aria-controls="advanced-practice-filters" @click="showAdvancedFilters = !showAdvancedFilters">
                                <AdjustmentsHorizontalIcon class="h-5 w-5" />
                                Filtri
                                <span v-if="activeFilterCount" class="rounded-md bg-primary px-2 py-0.5 text-xs text-on-primary">{{ activeFilterCount }}</span>
                                <ChevronDownIcon :class="['h-4 w-4 transition-transform', showAdvancedFilters ? 'rotate-180' : '']" />
                            </button>
                            <button type="button" class="app-button inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition hover:bg-primary-dim" @click="performSearch">Cerca</button>
                        </div>
                    </div>
                    <div v-show="showAdvancedFilters" id="advanced-practice-filters" class="mt-3 grid gap-3 rounded-2xl border border-outline-variant/30 bg-surface-container-low p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
                        <div>
                            <label for="practice-status-filter" class="mb-1.5 block text-xs font-semibold text-on-surface-variant">Stato</label>
                            <SearchableSelect
                                id="practice-status-filter"
                                v-model="statusFilter"
                                class="h-11 w-full rounded-xl border-0 bg-surface-container-lowest px-3 text-sm text-on-surface focus:ring-2 focus:ring-primary/25"
                                @change="performSearch"
                            >
                                <option value="">Tutti gli stati</option>
                                <option value="nuova">Nuova</option>
                                <option value="in_lavorazione">In lavorazione</option>
                                <option value="in_attesa_documenti">In attesa documenti</option>
                                <option value="completata">Completata</option>
                                <option value="annullata">Annullata</option>
                                <option value="sospesa">Sospesa</option>
                            </SearchableSelect>
                        </div>
                        <div>
                            <label for="practice-type-filter" class="mb-1.5 block text-xs font-semibold text-on-surface-variant">Tipo pratica</label>
                            <SearchableSelect
                                id="practice-type-filter"
                                v-model="practiceTypeFilter"
                                class="h-11 w-full rounded-xl border-0 bg-surface-container-lowest px-3 text-sm text-on-surface focus:ring-2 focus:ring-primary/25"
                                @change="performSearch"
                            >
                                <option value="">Tutti i tipi</option>
                                <option v-for="practiceType in practiceTypes ?? []" :key="practiceType.id" :value="practiceType.id">
                                    {{ practiceType.name }}
                                </option>
                            </SearchableSelect>
                        </div>
                        <button type="button" class="app-button inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface disabled:pointer-events-none disabled:opacity-40" :disabled="!activeFilterCount" @click="resetFilters">
                            <XMarkIcon class="h-5 w-5" />
                            Azzera
                        </button>
                    </div>
                </div>

                    <SortableTable table-key="practices.index.1"
                        flush
                        :columns="columns"
                        :rows="practices.data"
                        :controlled="true"
                        :sort-key="sortKey"
                        :sort-dir="sortDir"
                        empty-message="Nessuna pratica trovata."
                        @sort="onSort"
                    >
                        <template #cell-selection="{ row }"><input v-if="operations?.can_bulk" v-model="selected" type="checkbox" :value="row.id" :disabled="!selected.includes(row.id) && selected.length>=100" :aria-label="'Seleziona pratica '+row.id" class="h-5 w-5 rounded" /></template>
                        <template #cell-id="{ row }">
                            <Link
                                :href="route('practices.show', row.id)"
                                prefetch
                                class="inline-flex min-h-[44px] items-center rounded-lg font-semibold text-primary underline-offset-4 transition hover:text-primary-dim hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                :aria-label="`Apri pratica ${row.id}`"
                            >
                                #{{ row.id }}
                            </Link>
                        </template>
                        <template #[`cell-client.first_name`]="{ row }">
                            <Link :href="route('clients.show', row.client.id)" class="font-semibold text-on-surface transition hover:text-primary">
                                {{ row.client.first_name }} {{ row.client.last_name }}
                            </Link>
                        </template>
                        <template #cell-type="{ row }">
                            <span class="rounded-full bg-surface-container-high px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant">{{ row.type }}</span>
                        </template>
                        <template #cell-status="{ row }">
                            <UiStatusBadge :label="formatStatus(row.status)" :status="row.status" size="table" />
                        </template>
                        <template #cell-reference_year="{ row }">
                            <span class="font-medium text-on-surface-variant">{{ row.reference_year || '—' }}</span>
                        </template>
                        <template #cell-assigned_users="{ row }">
                            <span class="text-sm text-on-surface-variant">{{ row.assigned_users?.map((user) => user.name).join(', ') || '—' }}</span>
                        </template>
                        <template #actions="{ row }">
                            <IconButton :as="Link" :href="route('practices.show', row.id)" tooltip="Visualizza" class="rounded-xl bg-surface-container-low p-2 text-primary transition hover:bg-primary-container">
                                <EyeIcon class="h-5 w-5" />
                            </IconButton>
                        </template>
                    </SortableTable>

                    <div v-if="practices.links && practices.links.length > 3" class="flex justify-end border-t border-outline-variant/35 bg-surface-container-lowest p-4 sm:p-5">
                        <Pagination :links="practices.links" />
                    </div>
            </UiSectionCard>
            </div>
        </div>
        <ConfirmationModal :show="showActions" @close="!bulkBusy && (showActions=false)"><template #title>Azioni su {{selected.length}} pratiche selezionate</template><template #content><div class="space-y-4"><label class="block">Operazione<SearchableSelect v-model="bulkAction" aria-label="Operazione" class="mt-2 block w-full rounded-xl dark:bg-gray-900"><option value="status">Cambia stato</option><option v-if="operations?.can_assign" value="assign">Assegna operatori</option></SearchableSelect></label><label v-if="bulkAction==='status'" class="block">Nuovo stato<SearchableSelect v-model="bulkStatus" aria-label="Nuovo stato" class="mt-2 block w-full rounded-xl dark:bg-gray-900"><option v-for="(label,value) in states" :key="value" :value="value">{{label}}</option></SearchableSelect></label><fieldset v-else><legend>Sostituisci gli operatori assegnati</legend><label v-for="worker in operations?.operators" :key="worker.id" class="flex min-h-12 items-center gap-3"><input v-model="bulkOperators" type="checkbox" :value="worker.id" />{{worker.name}}</label></fieldset><p v-if="bulkError" role="alert" class="text-red-600">{{bulkError}}</p></div></template><template #footer><button class="app-button min-h-12 px-4" :disabled="bulkBusy" @click="showActions=false">Annulla</button><button class="app-button min-h-12 rounded-xl bg-blue-700 px-5 text-white disabled:opacity-40" :disabled="bulkBusy || (bulkAction==='assign'&&!bulkOperators.length)" @click="applyBulk">{{bulkBusy?'Applicazione…':'Applica a '+selected.length+' pratiche'}}</button></template></ConfirmationModal>
    </AppLayout>
</template>
