import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import { parse, compileScript } from '@vue/compiler-sfc';
import { computed, ref, watch, reactive, nextTick } from 'vue';

async function table(saved = {}, failSave = false) {
    const page = reactive({ props: { auth: { user: { id: 1 } }, tablePreferences: saved } });
    const requests = [];
    const context = createContext({ Intl, Date, route: (name, key) => `${name}/${key}` });
    const dependencies = {
        vue: { computed, nextTick, onBeforeUnmount() {}, getCurrentInstance: () => ({ uid: 1 }), ref, watch, useSlots: () => ({ actions: true }) },
        '@inertiajs/vue3': { usePage: () => page },
        axios: { default: { put: async (url, data) => { requests.push({ url, data }); if (failSave) throw new Error('Offline'); return { data: { data } }; } } },
        '@heroicons/vue/24/outline': { AdjustmentsHorizontalIcon: {}, Bars3Icon: {}, ChevronUpIcon: {}, ChevronDownIcon: {}, CheckCircleIcon: {}, XMarkIcon: {} },
        '@/Components/Modal.vue': { default: {} },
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
    state.openSettings();
    state.draftSelectedKeys.value = ['id', 'name', 'phone'];
    state.moveColumn('phone', -1);
    state.draftDensity.value = 'compact';
    await state.savePreferences();
    assert.equal(requests[0].url, 'table-preferences.update/practices.index.1');
    assert.deepEqual(Array.from(requests[0].data.columns), ['id', 'phone', 'name']);
    assert.equal(requests[0].data.density, 'compact');
    state.openSettings();
    state.resetColumns();
    await state.savePreferences();
    assert.deepEqual(Array.from(requests[1].data.columns), ['id', 'name']);
    assert.equal(requests[1].data.density, 'comfortable');
    state.setSort({ key: 'id' });
    assert.deepEqual(Array.from(state.sortedRows.value, row => row.id), [1, 2]);
    state.setSort({ key: 'id' });
    assert.deepEqual(Array.from(state.sortedRows.value, row => row.id), [2, 1]);
});


test('toggling visibility never reorders options and cancel discards the entire draft', async () => {
    const { state } = await table();
    state.openSettings();
    const order = Array.from(state.draftOrder.value);
    state.draftSelectedKeys.value.push('phone');
    assert.deepEqual(Array.from(state.draftColumns.value, column => column.key), order);
    state.draftSelectedKeys.value = ['id', 'phone'];
    assert.deepEqual(Array.from(state.draftColumns.value, column => column.key), order);
    state.moveColumn('phone', -1);
    state.draftDensity.value = 'compact';
    state.closeSettings();
    assert.deepEqual(Array.from(state.visibleColumns.value, column => column.key), ['id', 'name']);
    state.openSettings();
    assert.deepEqual(Array.from(state.draftOrder.value), order);
    assert.deepEqual(Array.from(state.draftSelectedKeys.value), ['id', 'name']);
    assert.equal(state.draftDensity.value, 'comfortable');
});

test('hidden column order survives save and reopening without changing visibility', async () => {
    const { state, requests } = await table();
    state.openSettings();
    state.reorderColumn('phone', 'id');
    await state.savePreferences();
    assert.deepEqual(Array.from(requests[0].data.column_order), ['phone', 'id', 'name']);
    assert.deepEqual(Array.from(requests[0].data.columns), ['id', 'name']);
    state.openSettings();
    assert.deepEqual(Array.from(state.draftOrder.value), ['phone', 'id', 'name']);
    state.draftSelectedKeys.value.push('phone');
    assert.deepEqual(Array.from(state.draftOrder.value), ['phone', 'id', 'name']);
    await state.savePreferences();
    assert.deepEqual(Array.from(state.visibleColumns.value, column => column.key), ['phone', 'id', 'name']);
});

test('failed saving keeps the modal and draft available for retry', async () => {
    const { state } = await table({}, true);
    state.openSettings();
    state.draftSelectedKeys.value.push('phone');
    await state.savePreferences();
    assert.equal(state.showSettings.value, true);
    assert.equal(state.saving.value, false);
    assert.match(state.feedback.value, /non riuscito/);
    assert.deepEqual(Array.from(state.visibleColumns.value, column => column.key), ['id', 'name']);
    assert.deepEqual(Array.from(state.draftSelectedKeys.value), ['id', 'name', 'phone']);
});

function dragHarness(state, pointerType = 'mouse') {
    const frames = new Map();
    const listeners = new Map();
    let nextFrame = 0;
    let capture = false;
    let focused = false;
    const window = {
        innerWidth: 400, innerHeight: 700,
        requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
        cancelAnimationFrame: id => frames.delete(id),
        addEventListener: (name, callback) => listeners.set(name, callback),
        removeEventListener: name => listeners.delete(name),
    };
    const document = { defaultView: window, body: { style: { cursor: 'default', userSelect: 'auto' } },
        addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) };
    const list = {
        clientTop: 1, scrollTop: 0,
        getBoundingClientRect: () => ({ top: 0, bottom: 300, left: 0, right: 340, height: 300 }),
        setPointerCapture() { capture = true; }, hasPointerCapture: () => capture,
        releasePointerCapture() { capture = false; },
        querySelectorAll: () => Array.from(state.previewOrder.value, (key, index) => ({
            dataset: { columnKey: key }, offsetTop: 8 + index * 56, offsetHeight: 48,
            querySelector: () => ({ focus() { focused = true; } }),
        })),
    };
    const handle = {
        ownerDocument: document, focus() {},
        closest: selector => selector === '[data-column-list]' ? list : { getBoundingClientRect: () => ({ left: 8, top: 8, width: 320, height: 48 }) },
    };
    const event = { button: 0, isPrimary: true, pointerId: 1, pointerType, currentTarget: handle, clientX: 40, clientY: 30 };
    return { event, list, document, frames, listeners, focused: () => focused,
        frame(timestamp) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(timestamp)); } };
}

test('drag preview follows the pointer and shows the insertion order before committing on release', async () => {
    const { state } = await table();
    state.openSettings();
    const harness = dragHarness(state);
    state.startDrag(harness.event, 'id');
    state.updateDrag({ ...harness.event, clientY: 33 });
    assert.equal(state.draggedKey.value, null, 'small clicks must not begin dragging');
    const moved = { ...harness.event, clientX: 60, clientY: 200 };
    state.updateDrag(moved);
    assert.equal(state.draggedColumn.value.label, 'ID');
    assert.equal(state.dropIndex.value, 2);
    assert.deepEqual(Array.from(state.previewOrder.value), ['name', 'phone', 'id']);
    assert.deepEqual(Array.from(state.draftOrder.value), ['id', 'name', 'phone']);
    assert.equal(state.dragPreviewStyle.value.width, '320px');
    assert.match(state.dragPreviewStyle.value.transform, /28px, 178px/);
    assert.equal(harness.document.body.style.cursor, 'grabbing');
    await state.finishDrag(moved);
    assert.deepEqual(Array.from(state.draftOrder.value), ['name', 'phone', 'id']);
    assert.equal(state.draggedKey.value, null);
    assert.equal(harness.frames.size, 0);
    assert.equal(harness.listeners.size, 0);
    assert.equal(harness.document.body.style.cursor, 'default');
    assert.equal(harness.focused(), true);
});

test('cancellation and releasing outside the list discard the preview order', async () => {
    const { state } = await table();
    state.openSettings();
    const harness = dragHarness(state);
    const moved = { ...harness.event, clientY: 200 };
    state.startDrag(harness.event, 'id');
    state.updateDrag(moved);
    state.cancelDrag();
    assert.deepEqual(Array.from(state.draftOrder.value), ['id', 'name', 'phone']);
    assert.equal(harness.frames.size, 0);
    state.startDrag(harness.event, 'id');
    state.updateDrag(moved);
    await state.finishDrag({ ...moved, clientX: 390, clientY: 450 });
    assert.deepEqual(Array.from(state.draftOrder.value), ['id', 'name', 'phone']);
    assert.equal(harness.document.body.style.userSelect, 'auto');
});

test('touch preview is raised above the finger and other pointers cannot move or release it', async () => {
    const { state } = await table();
    state.openSettings();
    const harness = dragHarness(state, 'touch');
    state.startDrag(harness.event, 'id');
    const moved = { ...harness.event, clientY: 200 };
    state.updateDrag(moved);
    assert.equal(state.dragPosition.value.y, 138);
    state.updateDrag({ ...moved, pointerId: 2, clientY: 50 });
    await state.finishDrag({ ...moved, pointerId: 2 });
    assert.equal(state.dragPosition.value.y, 138);
    assert.equal(state.draggedKey.value, 'id');
    state.cancelDrag();
});

test('edge scrolling continues on animation frames without additional pointer movements and stops on blur', async () => {
    const { state } = await table();
    state.openSettings();
    const harness = dragHarness(state);
    state.startDrag(harness.event, 'id');
    state.updateDrag({ ...harness.event, clientY: 290 });
    harness.frame(100);
    harness.frame(116);
    harness.frame(132);
    assert.ok(harness.list.scrollTop > 0);
    assert.equal(harness.frames.size, 1);
    harness.listeners.get('blur')();
    assert.equal(harness.frames.size, 0);
    assert.equal(state.draggedKey.value, null);
    assert.deepEqual(Array.from(state.draftOrder.value), ['id', 'name', 'phone']);
});


test('Escape cancels the drag without closing the modal and returns focus to the handle', async () => {
    const { state } = await table();
    state.openSettings();
    const harness = dragHarness(state);
    state.startDrag(harness.event, 'id');
    state.updateDrag({ ...harness.event, clientY: 200 });
    let stopped = false;
    await harness.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped = true; } });
    await nextTick();
    assert.equal(stopped, true);
    assert.equal(state.showSettings.value, true);
    assert.equal(state.draggedKey.value, null);
    assert.equal(harness.focused(), true);
    assert.deepEqual(Array.from(state.draftOrder.value), ['id', 'name', 'phone']);
});
