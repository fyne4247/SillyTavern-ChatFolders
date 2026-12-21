// Definitions are shared by the column headings, layout controls and data rows.
const NAME = { id: 'name', required: true, min: 144, max: 1200, sort: ['name-asc', 'name-desc', 'name-asc'] };
const LORE = { id: 'lore', label: 'Lorebook', min: 112, max: 800, sort: ['lore-asc', 'lore-desc', 'lore-asc'] };
const THREADS = { id: 'threads', label: 'Threads', min: 52, max: 240, sort: ['threads-asc', 'threads-desc', 'threads-desc'] };
const MESSAGES = { id: 'messages', label: 'Messages', min: 58, max: 240, sort: ['messages-asc', 'messages-desc', 'messages-desc'] };
const DATE = { id: 'date', label: 'Last active', min: 72, max: 360, sort: ['oldest', 'recent', 'recent'] };

export const COLUMN_SCOPES = {
    folders: { label: 'Folders', columns: [{ ...NAME, label: 'Character' }, LORE, THREADS, MESSAGES, DATE] },
    chats: { label: 'Branches and chats', columns: [{ ...NAME, label: 'Branch' }, LORE, MESSAGES, DATE] },
    pinned: { label: 'Pinned conversations', columns: [{ ...NAME, label: 'Character' }, LORE, MESSAGES, DATE] },
};

export function normalizeColumnWidth(column, width) {
    if (typeof width !== 'number' || !Number.isFinite(width)) return null;
    return Math.round(Math.min(column.max, Math.max(column.min, width)));
}

// Older settings may have no layout; partial or outdated layouts get new columns
// in their default order after the saved ones. Identity is always available.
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
