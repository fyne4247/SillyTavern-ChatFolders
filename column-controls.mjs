import { COLUMN_SCOPES, moveColumn, normalizeColumnLayout, normalizeColumnWidth, resizeColumnBoundary } from './column-layout.mjs';

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(text, label = text) {
    const node = element('button', 'chatFoldersColumnButton', text);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.title = label;
    return node;
}

const dictionary = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const columnSurface = root => root.classList.contains('chatfolders-sidebar') ? 'sidebar' : 'welcome';

export function createColumnController({ settings, save }) {
    // Every list on a surface shares its widths; Threads and Fork count as one column.
    const peers = scope => Object.keys(COLUMN_SCOPES).filter(other => other !== scope);
    const widthKey = id => id === 'fork' ? 'threads' : id;
    // Pinned rows have a blank Threads cell, so size them as a folder row.
    const widthScope = scope => scope === 'pinned' ? 'folders' : scope;
    const savedLayout = (surface, scope) => normalizeColumnLayout(scope, surface, settings().columnLayouts?.[surface]?.[scope]);
    function getLayout(surface, scope) {
        const layout = savedLayout(surface, scope);
        // For legacy layouts prefer an explicit folder width, then a chat width.
        // Separate pinned widths from older versions are not used.
        const sources = ['folders', 'chats'].map(source => savedLayout(surface, source));
        for (const item of layout) {
            const [folder, chat] = sources.map(source => source.find(cell => widthKey(cell.id) === widthKey(item.id)).width);
            item.width = folder ?? chat;
        }
        return layout;
    }
    const roots = surface => document.querySelectorAll(`[data-cf-surface="${surface}"]`);

    function orderCells(row, surface, layout) {
        const cells = new Map([...row.children].map(cell => [cell.dataset.cfColumn, cell]));
        const ordered = layout.map(({ id, visible }) => {
            const cell = cells.get(id);
            cell.hidden = !visible;
            return cell;
        });
        ordered.push(cells.get('actions'));
        if (row.dataset.cfScope === 'pinned') {
            // Hold the place of Threads: before the first column that follows it in folders.
            const folders = getLayout(surface, 'folders');
            const threads = folders.findIndex(item => item.id === 'threads');
            const after = new Set(folders.slice(threads + 1).map(item => item.id)).add('actions');
            const spacer = cells.get('threads');
            spacer.hidden = !folders[threads].visible;
            ordered.splice(ordered.findIndex(cell => after.has(cell.dataset.cfColumn)), 0, spacer);
        }
        if (ordered.some((cell, index) => row.children[index] !== cell)) row.append(...ordered);
    }

    function applyWidths(root, scope, layout) {
        for (const { id, width } of layout) {
            const property = `--cf-width-${scope}-${id}`;
            if (width === null) root.style.removeProperty(property);
            else root.style.setProperty(property, `${width}px`);
            if (id === 'name') root.style.setProperty(`--cf-grow-${scope}-name`, width === null ? '1' : '0');
        }
    }

    function saveLayout(surface, scope, proposed, reorder = true) {
        const layout = normalizeColumnLayout(scope, surface, proposed);
        const s = settings();
        s.columnLayouts = dictionary(s.columnLayouts);
        s.columnLayouts[surface] = dictionary(s.columnLayouts[surface]);
        s.columnLayouts[surface][scope] = layout;
        const widths = new Map(layout.map(item => [widthKey(item.id), item.width]));
        for (const linked of peers(scope)) {
            // The pinned list has no Threads width of its own to share.
            s.columnLayouts[surface][linked] = savedLayout(surface, linked).map(item => ({
                ...item, width: widths.has(widthKey(item.id)) ? widths.get(widthKey(item.id)) : item.width,
            }));
        }
        for (const root of roots(surface)) {
            for (const each of Object.keys(COLUMN_SCOPES)) {
                const current = getLayout(surface, each);
                applyWidths(root, each, current);
                // Pinned rows also follow the position and visibility of the folders' Threads.
                if (reorder && (each === scope || (each === 'pinned' && scope === 'folders'))) {
                    for (const row of root.querySelectorAll(`[data-cf-scope="${each}"]`)) orderCells(row, surface, current);
                }
            }
            const panel = root.querySelector('.chatFoldersColumnPanel');
            if (panel) {
                if (reorder) panel.refreshColumns();
                else for (const input of panel.querySelectorAll('input[data-width-for]')) {
                    if (document.activeElement !== input) input.value = s.columnLayouts[surface][panel.dataset.scope].find(item => item.id === input.dataset.widthFor).width ?? '';
                }
            }
        }
        save();
    }

    function setWidth(surface, scope, column, width) {
        const normalized = normalizeColumnWidth(column, width);
        const layout = getLayout(surface, scope);
        if (layout.find(item => item.id === column.id).width === normalized) return;
        saveLayout(surface, scope, layout.map(item => item.id === column.id ? { ...item, width: normalized } : item), false);
    }

    function resizeHandle(surface, listScope, column) {
        const scope = widthScope(listScope);
        const handle = element('span', 'chatFoldersColumnResize');
        handle.tabIndex = 0;
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('aria-label', `Resize ${column.label}`);
        handle.setAttribute('aria-valuemin', String(column.min));
        handle.setAttribute('aria-valuemax', String(column.max));
        handle.title = `Resize ${column.label}. Drag or use ← / →. Home or double-click resets the width.`;
        const measuredWidth = () => handle.parentElement.getBoundingClientRect().width;
        const currentWidth = () => getLayout(surface, scope).find(item => item.id === column.id).width ?? measuredWidth();
        const announce = () => {
            const savedWidth = getLayout(surface, scope).find(item => item.id === column.id).width;
            handle.setAttribute('aria-valuenow', String(normalizeColumnWidth(column, currentWidth())));
            if (savedWidth === null) handle.setAttribute('aria-valuetext', 'Automatic width');
            else handle.removeAttribute('aria-valuetext');
        };
        const savedWidth = getLayout(surface, scope).find(item => item.id === column.id).width;
        handle.setAttribute('aria-valuenow', String(savedWidth ?? column.min));
        if (savedWidth === null) handle.setAttribute('aria-valuetext', 'Automatic width');
        handle.addEventListener('focus', announce);
        const snapshot = () => {
            const heading = handle.parentElement;
            const row = heading.parentElement;
            const target = heading.getBoundingClientRect();
            const center = target.top + target.height / 2;
            const cells = [...row.children].filter(cell => !cell.hidden);
            const rects = cells.map(cell => cell.getBoundingClientRect());
            // Briefly turn shrinking off to find the cells squeezed to fit this row.
            row.classList.add('chatFoldersMeasuring');
            const preferred = cells.map(cell => cell.getBoundingClientRect().width);
            row.classList.remove('chatFoldersMeasuring');
            const line = cells.map((cell, index) => ({
                id: cell.dataset.cfColumn, rect: rects[index], style: getComputedStyle(cell),
                shrunk: preferred[index] > rects[index].width + 0.5,
            })).filter(({ rect }) => rect.top <= center + 1 && rect.bottom >= center - 1)
                .map(({ id, rect, style, shrunk }) => ({
                    id, width: rect.width, shrunk,
                    margin: id === 'actions' ? 0 : parseFloat(style.marginLeft) + parseFloat(style.marginRight),
                }));
            const style = getComputedStyle(row);
            const contentWidth = row.getBoundingClientRect().width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
                - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const occupied = line.reduce((sum, cell) => sum + cell.width + cell.margin, 0) + parseFloat(style.columnGap) * (line.length - 1);
            return { layout: getLayout(surface, scope), line, freeSpace: Math.max(0, contentWidth - occupied), width: target.width };
        };
        const resize = (start, width) => {
            const next = resizeColumnBoundary(scope, start.layout, column.id, width, start.line, start.freeSpace);
            if (JSON.stringify(next) !== JSON.stringify(getLayout(surface, scope))) saveLayout(surface, scope, next, false);
            announce();
        };
        const resetWidth = () => { setWidth(surface, scope, column, null); announce(); };
        let drag = null;
        handle.addEventListener('pointerdown', event => {
            if (event.button !== 0 || drag) return;
            event.stopPropagation();
            event.preventDefault();
            handle.focus({ preventScroll: true });
            drag = { id: event.pointerId, x: event.clientX, start: snapshot(), moved: false };
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener('pointermove', event => {
            if (drag?.id !== event.pointerId) return;
            const distance = event.clientX - drag.x;
            if (!drag.moved && Math.abs(distance) < 2) return;
            drag.moved = true;
            resize(drag.start, drag.start.width + distance);
        });
        handle.addEventListener('lostpointercapture', () => { drag = null; });
        handle.addEventListener('dblclick', event => { event.stopPropagation(); resetWidth(); });
        handle.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Home') { resetWidth(); return; }
            const start = snapshot();
            const step = event.shiftKey ? 40 : 10;
            const width = event.key === 'End' ? column.max : start.width + (event.key === 'ArrowLeft' ? -step : step);
            resize(start, width);
        });
        return handle;
    }

    function attachRow(row, surface, scope, cells, actions) {
        row.dataset.cfScope = scope;
        if (scope === 'pinned') {
            const spacer = element('span');
            spacer.setAttribute('aria-hidden', 'true');
            cells = { ...cells, threads: spacer };
        }
        const minimums = new Map(COLUMN_SCOPES[widthScope(scope)].columns.map(column => [column.id, column.min]));
        for (const [id, cell] of Object.entries(cells)) {
            const source = id === 'threads' ? 'folders' : scope;
            cell.dataset.cfColumn = id;
            cell.classList.add('chatFoldersColumn');
            cell.style.setProperty('--cf-cell-width', `var(--cf-width-${source}-${id}, var(--cf-default-${id}))`);
            cell.style.setProperty('--cf-cell-min', `${minimums.get(id)}px`);
            if (id === 'name') cell.style.setProperty('--cf-cell-grow', `var(--cf-grow-${scope}-name, 1)`);
            row.append(cell);
        }
        actions.dataset.cfColumn = 'actions';
        actions.classList.add('chatFoldersColumnActions');
        row.append(actions);
        orderCells(row, surface, getLayout(surface, scope));
    }

    function createControls(surface) {
        const container = element('div', 'chatFoldersColumnControls');
        const toggle = button('Columns', `Customize ${surface === 'sidebar' ? 'sidebar' : 'chat list'} columns`);
        toggle.prepend(element('i', 'fa-solid fa-table-columns'));
        toggle.setAttribute('aria-expanded', 'false');
        const panel = element('div', 'chatFoldersColumnPanel');
        panel.hidden = true;
        const scopeSelect = element('select', 'text_pole chatFoldersColumnScope');
        scopeSelect.setAttribute('aria-label', 'List to customize');
        for (const [scope, { label }] of Object.entries(COLUMN_SCOPES)) {
            scopeSelect.append(Object.assign(element('option', '', label), { value: scope }));
        }
        const list = element('div', 'chatFoldersColumnList');
        const reset = button('Reset this list', 'Reset this list (order, visibility and widths)');
        panel.append(scopeSelect, element('small', '', 'Widths are shared by all three lists, and Threads and Fork count as one. Leave a width blank for automatic sizing.'), list, reset);
        container.append(toggle, panel);
        const render = () => {
            const scope = scopeSelect.value;
            panel.dataset.scope = scope;
            const layout = getLayout(surface, scope);
            const definitions = COLUMN_SCOPES[scope].columns;
            const active = document.activeElement;
            const focusId = list.contains(active) ? active.dataset.control : null;
            list.replaceChildren();
            for (const [index, item] of layout.entries()) {
                const column = definitions.find(definition => definition.id === item.id);
                const row = element('div', 'chatFoldersColumnSetting');
                const label = element('label', 'chatFoldersColumnLabel');
                const check = element('input');
                check.type = 'checkbox';
                check.checked = item.visible;
                check.disabled = !!column.required;
                check.dataset.control = `${item.id}-visible`;
                check.addEventListener('change', () => saveLayout(surface, scope, getLayout(surface, scope).map(entry => entry.id === item.id ? { ...entry, visible: check.checked } : entry)));
                label.append(check, element('span', '', column.label + (column.required ? ' (required)' : '')));
                const width = element('input', 'text_pole chatFoldersColumnWidth');
                width.type = 'number';
                width.min = String(column.min);
                width.max = String(column.max);
                width.placeholder = 'Auto';
                width.value = item.width ?? '';
                width.dataset.widthFor = item.id;
                width.dataset.control = `${item.id}-width`;
                width.setAttribute('aria-label', `${column.label} width in pixels`);
                width.addEventListener('change', () => {
                    setWidth(surface, scope, column, width.valueAsNumber);
                    width.value = getLayout(surface, scope).find(entry => entry.id === item.id).width ?? '';
                });
                const up = button('↑', `Move ${column.label} up`);
                const down = button('↓', `Move ${column.label} down`);
                up.disabled = index === 0;
                down.disabled = index === layout.length - 1;
                up.dataset.control = `${item.id}-up`;
                down.dataset.control = `${item.id}-down`;
                up.addEventListener('click', () => saveLayout(surface, scope, moveColumn(getLayout(surface, scope), item.id, -1)));
                down.addEventListener('click', () => saveLayout(surface, scope, moveColumn(getLayout(surface, scope), item.id, 1)));
                row.append(label, width, up, down);
                list.append(row);
            }
            if (focusId) {
                const focus = [...list.querySelectorAll('[data-control]')].find(node => node.dataset.control === focusId);
                if (focus?.disabled) {
                    const partner = focusId.endsWith('-up') ? focusId.replace(/-up$/, '-down') : focusId.replace(/-down$/, '-up');
                    list.querySelector(`[data-control="${partner}"]`)?.focus();
                } else focus?.focus();
            }
        };
        panel.refreshColumns = render;
        scopeSelect.addEventListener('change', render);
        reset.addEventListener('click', () => saveLayout(surface, scopeSelect.value, undefined));
        toggle.addEventListener('click', () => {
            panel.hidden = !panel.hidden;
            toggle.setAttribute('aria-expanded', String(!panel.hidden));
            if (!panel.hidden) render();
        });
        panel.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            panel.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
            toggle.focus();
        });
        render();
        return container;
    }

    function prepareRoot(root) {
        const surface = columnSurface(root);
        root.dataset.cfSurface = surface;
        for (const scope of Object.keys(COLUMN_SCOPES)) applyWidths(root, scope, getLayout(surface, scope));
        return root.querySelector(':scope > .chatFoldersColumnControls') ?? createControls(surface);
    }

    return { attachRow, resizeHandle, prepareRoot };
}
