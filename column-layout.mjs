// Definitions are shared by the column headings, layout controls and data rows.
const NAME = { id: 'name', required: true, min: 144, max: 1200, sort: ['name-asc', 'name-desc', 'name-asc'] };
const LORE = { id: 'lore', label: 'Lorebook', min: 112, max: 800, sort: ['lore-asc', 'lore-desc', 'lore-asc'] };
const THREADS = { id: 'threads', label: 'Threads', compactLabel: 'Chats', min: 72, max: 260, sort: ['threads-asc', 'threads-desc', 'threads-desc'] };
const FORK = { id: 'fork', label: 'Forked from', compactLabel: 'Fork', min: 72, max: 260, sort: ['fork-asc', 'fork-desc', 'fork-asc'] };
const MESSAGES = { id: 'messages', label: 'Messages', compactLabel: 'Msgs', min: 58, max: 240, sort: ['messages-asc', 'messages-desc', 'messages-desc'] };
const DATE = { id: 'date', label: 'Last active', compactLabel: 'Active', min: 72, max: 360, sort: ['oldest', 'recent', 'recent'] };

export const COLUMN_SCOPES = {
    folders: { label: 'Folders', columns: [{ ...NAME, label: 'Character' }, LORE, THREADS, MESSAGES, DATE] },
    chats: { label: 'Branches and chats', columns: [{ ...NAME, label: 'Branch' }, LORE, FORK, MESSAGES, DATE] },
    pinned: { label: 'Pinned conversations', columns: [{ ...NAME, label: 'Character' }, LORE, MESSAGES, DATE] },
};

export function normalizeColumnWidth(column, width) {
    if (typeof width !== 'number' || !Number.isFinite(width)) return null;
    return Math.round(Math.min(column.max, Math.max(column.min, width)));
}

// Keep older layouts intact and put the new fork reference beside Messages.
export function normalizeColumnLayout(scope, surface, saved) {
    const definitions = COLUMN_SCOPES[scope].columns;
    const known = new Map(definitions.map(column => [column.id, column]));
    const layout = [];
    const use = (column, preference) => {
        known.delete(column.id);
        layout.push({
            id: column.id,
            visible: column.required || (typeof preference?.visible === 'boolean'
                ? preference.visible : surface !== 'sidebar' || column.id !== 'lore'),
            width: normalizeColumnWidth(column, preference?.width),
        });
    };
    if (Array.isArray(saved)) {
        for (const preference of saved) {
            const column = known.get(preference?.id);
            if (column === MESSAGES && known.has('fork') && !saved.some(item => item?.id === 'fork')) use(FORK);
            if (column) use(column, preference);
        }
    }
    for (const column of known.values()) use(column);
    return layout;
}

export function moveColumn(layout, id, offset) {
    const index = layout.findIndex(column => column.id === id);
    const next = index + offset;
    if (index < 0 || next < 0 || next >= layout.length) return layout;
    const result = [...layout];
    [result[index], result[next]] = [result[next], result[index]];
    return result;
}

// A divider moves relative to the columns before it. Hold an earlier growing
// name at its measured width and, if needed, borrow room from columns to its
// right. Measurements describe the current wrapped line, including its gaps
// and reserved action cell; a resize must stay within that line's available room.
// Cells marked shrunk are displayed below their preferred width. Keep them at the
// displayed width, or they would spring back and pull the divider off the pointer.
export function resizeColumnBoundary(scope, layout, id, requestedWidth, line, freeSpace) {
    const definitions = new Map(COLUMN_SCOPES[scope].columns.map(column => [column.id, column]));
    const index = line.findIndex(cell => cell.id === id);
    if (index < 0) return layout;
    const column = definitions.get(id);
    const current = line[index].width;
    let target = normalizeColumnWidth(column, requestedWidth);
    if (target === null || Math.abs(target - current) < 1) return layout;
    const changes = new Map(line.filter(cell => cell.shrunk && definitions.has(cell.id))
        .map(cell => [cell.id, normalizeColumnWidth(definitions.get(cell.id), Math.floor(cell.width))]));
    if (target > current) {
        let needed = Math.max(0, target - current - freeSpace);
        // Prefer automatic neighbors; if they cannot make enough room, use the
        // nearest subsequent custom-width columns before hitting a hard limit.
        const following = line.slice(index + 1).filter(cell => definitions.has(cell.id));
        const automatic = cell => layout.find(item => item.id === cell.id).width === null;
        following.sort((a, b) => Number(automatic(b)) - Number(automatic(a)));
        for (const cell of following) {
            if (needed <= 0) break;
            const definition = definitions.get(cell.id);
            const width = normalizeColumnWidth(definition, Math.floor(cell.width - needed));
            if (width >= cell.width) continue;
            changes.set(cell.id, width);
            needed -= cell.width - width;
        }
        target = Math.max(column.min, Math.floor(target - Math.max(0, needed)));
        if (target <= current) return layout;
    }
    const name = line.slice(0, index).find(cell => cell.id === 'name');
    if (name && layout.find(item => item.id === 'name').width === null) {
        changes.set('name', normalizeColumnWidth(definitions.get('name'), Math.floor(name.width)));
    }
    changes.set(id, target);
    return layout.map(item => changes.has(item.id) ? { ...item, width: changes.get(item.id) } : item);
}
