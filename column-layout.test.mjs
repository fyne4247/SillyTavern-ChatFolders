import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLUMN_SCOPES, moveColumn, normalizeColumnLayout, normalizeColumnWidth } from './column-layout.mjs';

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
    ];
    assert.deepEqual(normalizeColumnLayout('chats', 'welcome', JSON.parse(JSON.stringify(proposed))), proposed);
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
    assert.deepEqual(moved.map(item => item.id), ['lore', 'name', 'messages', 'date']);
    assert.deepEqual(moved[0], original[1]);
    assert.deepEqual(moveColumn(moved, 'lore', 1), original);
    assert.equal(moveColumn(original, 'name', -1), original);
    assert.equal(moveColumn(original, 'date', 1), original);
    assert.equal(moveColumn(original, 'missing', 1), original);
});
