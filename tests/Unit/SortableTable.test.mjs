import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import { parse, compileScript } from '@vue/compiler-sfc';
import { computed, ref, watch, reactive, nextTick } from 'vue';

async function table(saved = {}) {
    const page = reactive({ props: { auth: { user: { id: 1 } }, tablePreferences: saved } });
    const requests = [];
    const context = createContext({ Intl, Date, route: (name, key) => `${name}/${key}` });
    const dependencies = {
        vue: { computed, ref, watch, useSlots: () => ({ actions: true }) },
        '@inertiajs/vue3': { usePage: () => page },
        axios: { default: { put: async (url, data) => { requests.push({ url, data }); return { data: { data } }; } } },
        '@heroicons/vue/24/outline': { AdjustmentsHorizontalIcon: {} },
    };
    const source = await readFile(new URL('../../resources/js/Components/SortableTable.vue', import.meta.url), 'utf8');
    const { descriptor } = parse(source);
    const compiled = compileScript(descriptor, { id: 'table-test' });
    const module = new SourceTextModule(compiled.content, { context });
    await module.link(name => new SyntheticModule(Object.keys(dependencies[name]), function () {
        for (const [key, value] of Object.entries(dependencies[name])) this.setExport(key, value);
    }, { context }));
    await module.evaluate();
    const props = reactive({ tableKey: 'practices.index.1', columns: [
        { key: 'id', label: 'ID', required: true }, { key: 'name', label: 'Nome' },
        { key: 'phone', label: 'Telefono', defaultVisible: false },
    ], rows: [{ id: 2, name: 'B' }, { id: 1, name: 'A' }], controlled: false });
    const state = module.namespace.default.setup(props, { expose() {}, emit() {} });
    return { state, props, page, requests };
}

test('table restores ordered columns and density, ignoring removed columns and retaining required ones', async () => {
    const { state, props, page } = await table({ 'practices.index.1': { columns: ['phone', 'removed', 'name'], density: 'compact' } });
    assert.deepEqual(Array.from(state.visibleColumns.value, c => c.key), ['phone', 'name', 'id']);
    assert.equal(state.density.value, 'compact');
    props.tableKey = 'clients.index.1';
    await nextTick();
    assert.deepEqual(Array.from(state.visibleColumns.value, c => c.key), ['id', 'name']);
    page.props.auth.user.id = 2;
    await nextTick();
    assert.equal(state.density.value, 'comfortable');
});

test('column order and compact density are saved to the current table and reset can be persisted', async () => {
    const { state, requests } = await table();
    state.selectedKeys.value = ['id', 'name', 'phone'];
    state.moveColumn('phone', -1);
    state.density.value = 'compact';
    await state.savePreferences();
    assert.equal(requests[0].url, 'table-preferences.update/practices.index.1');
    assert.deepEqual(Array.from(requests[0].data.columns), ['id', 'phone', 'name']);
    assert.equal(requests[0].data.density, 'compact');
    state.resetColumns();
    await state.savePreferences();
    assert.deepEqual(Array.from(requests[1].data.columns), ['id', 'name']);
    assert.equal(requests[1].data.density, 'comfortable');
    state.setSort({ key: 'id' });
    assert.deepEqual(Array.from(state.sortedRows.value, row => row.id), [1, 2]);
    state.setSort({ key: 'id' });
    assert.deepEqual(Array.from(state.sortedRows.value, row => row.id), [2, 1]);
});
