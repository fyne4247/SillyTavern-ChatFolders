import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLUMN_SCOPES, moveColumn, normalizeColumnLayout, normalizeColumnWidth, resizeColumnBoundary } from './column-layout.mjs';

for (const [scope, { columns }] of Object.entries(COLUMN_SCOPES)) {
    test(`${scope} gets the original column order and surface-specific defaults`, () => {
        const welcome = normalizeColumnLayout(scope, 'welcome');
        const sidebar = normalizeColumnLayout(scope, 'sidebar');
        assert.deepEqual(welcome.map(item => item.id), columns.map(column => column.id));
        assert.ok(welcome.every(item => item.visible && item.width === null));
        assert.ok(sidebar.every(item => item.visible === (item.id !== 'lore') && item.width === null));
    });
}

test('saved column order, visibility, and widths survive serialization and reload', () => {
    const proposed = [
        { id: 'date', visible: false, width: 140 },
        { id: 'name', visible: true, width: 250 },
        { id: 'lore', visible: true, width: 160 },
        { id: 'messages', visible: false, width: 80 },
        { id: 'fork', visible: false, width: 98 },
    ];
    assert.deepEqual(normalizeColumnLayout('chats', 'welcome', JSON.parse(JSON.stringify(proposed))), proposed);
});

test('upgrading a custom chat layout places Forked from next to Messages only once', () => {
    const previous = ['date', 'messages', 'name', 'lore'].map(id => ({ id, width: 165, visible: id !== 'date' }));
    const upgraded = normalizeColumnLayout('chats', 'sidebar', previous);
    assert.deepEqual(upgraded, [previous[0], { id: 'fork', width: null, visible: true }, ...previous.slice(1)]);
    assert.deepEqual(normalizeColumnLayout('chats', 'sidebar', upgraded), upgraded);
    assert.deepEqual(normalizeColumnLayout('pinned', 'sidebar', previous), previous);
});

test('obsolete and duplicate columns are ignored, required name restored, and missing columns added', () => {
    const normalized = normalizeColumnLayout('folders', 'sidebar', [
        { id: 'unknown', visible: true }, null,
        { id: 'messages', visible: false, width: -99 },
        { id: 'messages', visible: true, width: 100 },
        { id: 'name', visible: false, width: 1e6 },
        { id: 'date', visible: 'false', width: '100' },
    ]);
    assert.deepEqual(normalized, [
        { id: 'messages', visible: false, width: 58 },
        { id: 'name', visible: true, width: 1200 },
        { id: 'date', visible: true, width: null },
        { id: 'lore', visible: false, width: null },
        { id: 'threads', visible: true, width: null },
    ]);
    assert.ok(normalizeColumnLayout('pinned', 'welcome', { broken: true }).every(item => item.visible));
});

test('width validation handles empty, malformed, fractional and out-of-range values', () => {
    const column = COLUMN_SCOPES.chats.columns[0];
    for (const invalid of [undefined, null, '', NaN, Infinity, '175']) assert.equal(normalizeColumnWidth(column, invalid), null);
    assert.equal(normalizeColumnWidth(column, 180.9), 181);
    assert.equal(normalizeColumnWidth(column, 0), column.min);
    assert.equal(normalizeColumnWidth(column, 9000), column.max);
});

test('moving columns preserves preferences and handles both ends of the list', () => {
    const original = normalizeColumnLayout('chats', 'welcome');
    original[1].visible = false;
    original[1].width = 200;
    const moved = moveColumn(original, 'lore', -1);
    assert.deepEqual(moved.map(item => item.id), ['lore', 'name', 'fork', 'messages', 'date']);
    assert.deepEqual(moved[0], original[1]);
    assert.deepEqual(moveColumn(moved, 'lore', 1), original);
    assert.equal(moveColumn(original, 'name', -1), original);
    assert.equal(moveColumn(original, 'date', 1), original);
    assert.equal(moveColumn(original, 'missing', 1), original);
});

const defaultFolders = () => normalizeColumnLayout('folders', 'welcome');
const measuredFolderLine = [
    { id: 'name', width: 388 }, { id: 'lore', width: 300 }, { id: 'threads', width: 90 },
    { id: 'messages', width: 115 }, { id: 'date', width: 112 }, { id: 'actions', width: 76 },
];
const widths = layout => Object.fromEntries(layout.map(({ id, width }) => [id, width]));

test('shrinking Lorebook holds the preceding automatic name at its measured width', () => {
    const layout = defaultFolders();
    const resized = resizeColumnBoundary('folders', layout, 'lore', 220, measuredFolderLine, 0);
    assert.deepEqual(widths(resized), { name: 388, lore: 220, threads: null, messages: null, date: null });
    assert.deepEqual(widths(layout), { name: null, lore: null, threads: null, messages: null, date: null });
});

test('growing Character borrows width from the next automatic column before wrapping actions', () => {
    const layout = defaultFolders();
    const resized = resizeColumnBoundary('folders', layout, 'name', 463, measuredFolderLine, 0);
    assert.deepEqual(widths(resized), { name: 463, lore: 225, threads: null, messages: null, date: null });
    const withRoom = resizeColumnBoundary('folders', layout, 'name', 463, measuredFolderLine, 50);
    assert.equal(widths(withRoom).lore, 275);
});

test('resizing a squeezed line keeps the other columns at their displayed widths', () => {
    const saved = { name: 352, lore: 225, threads: 92, messages: 97, date: 145 };
    const layout = defaultFolders().map(item => ({ ...item, width: saved[item.id] }));
    const line = [
        { id: 'name', width: 221.4, shrunk: true }, { id: 'lore', width: 141.6, shrunk: true },
        { id: 'threads', width: 72, shrunk: true }, { id: 'messages', width: 61, shrunk: true },
        { id: 'date', width: 91.2, shrunk: true }, { id: 'actions', width: 71 },
    ];
    const resized = resizeColumnBoundary('folders', layout, 'lore', 121.6, line, 0);
    assert.deepEqual(widths(resized), { name: 221, lore: 122, threads: 72, messages: 61, date: 91 });
});

test('divider movement stops at the available width and respects neighboring limits', () => {
    const layout = defaultFolders();
    const line = [{ id: 'name', width: 180 }, { id: 'lore', width: 125 }, { id: 'actions', width: 76 }];
    const resized = resizeColumnBoundary('folders', layout, 'name', 300, line, 10);
    assert.equal(widths(resized).name, 203);
    assert.equal(widths(resized).lore, 112);
    assert.equal(resizeColumnBoundary('folders', layout, 'name', 180, line, 10), layout);
});
