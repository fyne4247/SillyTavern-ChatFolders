import { icons } from './vendor/lucide/icons.mjs';

const shapes = Object.keys(icons);
const basic = shapes.slice(0, 12);
const valid = value => typeof value === 'string' && value.split('+').every(id => Object.hasOwn(icons, id));
const describe = value => value.replaceAll('+', ' and ').replaceAll('-', ' ');

function randomSymbol(used) {
    // Prefer simple shapes. Very large folders can use combinations without
    // giving two parents the same reference or renumbering existing chats.
    let prefix = '';
    for (;;) {
        for (const pool of [basic, shapes]) {
            const free = pool.filter(id => !used.has(prefix + id));
            if (free.length) return prefix + free[Math.floor(Math.random() * free.length)];
        }
        prefix += shapes[Math.floor(Math.random() * shapes.length)] + '+';
    }
}

export function assignSymbols(chats, saved = {}) {
    const parents = [];
    const collect = list => {
        for (const chat of list) if (chat.children.length) {
            parents.push(chat);
            collect(chat.children);
        }
    };
    collect(chats);
    const seen = new Set(), duplicates = new Set();
    for (const { integrity } of parents) {
        if (seen.has(integrity)) duplicates.add(integrity);
        seen.add(integrity);
    }
    const used = new Set();
    const result = {};
    // Reserve all prior choices first, even when a new chat sorts ahead of them.
    for (const chat of parents) {
        const id = chat.integrity;
        const byName = 'name:' + chat.name;
        chat.symbolKey = typeof id === 'string' && id && !duplicates.has(id) ? 'id:' + id : byName;
        const symbol = saved?.[chat.symbolKey] ?? saved?.[byName];
        if (valid(symbol) && !used.has(symbol)) {
            result[chat.symbolKey] = symbol;
            used.add(symbol);
        }
    }
    for (const { symbolKey } of parents) if (!result[symbolKey]) {
        result[symbolKey] = randomSymbol(used);
        used.add(result[symbolKey]);
    }
    return result;
}

// Only the bundled path data goes into SVG markup. Chat names and settings
// never enter innerHTML.
function draw(element, symbol) {
    const nodes = symbol.split('+').map(id => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = icons[id];
        return svg;
    });
    element.replaceChildren(...nodes);
}

function pickSymbol(trigger, name, current, used, change) {
    const dialog = document.createElement('dialog');
    dialog.className = 'chatFoldersSymbolPicker';
    dialog.setAttribute('aria-label', 'Choose a branch symbol');
    const title = document.createElement('strong');
    title.textContent = 'Branch symbol';
    const description = document.createElement('div');
    description.className = 'chatFoldersSymbolName';
    description.textContent = name;
    const grid = document.createElement('div');
    grid.className = 'chatFoldersSymbolGrid';
    const close = () => dialog.close();
    const choose = symbol => { change(symbol); close(); };
    const button = (label, action) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'chatFoldersColumnButton';
        item.textContent = label;
        item.addEventListener('click', action);
        return item;
    };
    for (const id of shapes) {
        const item = button('', () => choose(id));
        item.disabled = id !== current && used.has(id);
        item.title = describe(id) + (item.disabled ? ' (already used in this folder)' : '');
        item.setAttribute('aria-label', item.title);
        item.setAttribute('aria-pressed', String(id === current));
        if (id === current) item.autofocus = true;
        draw(item, id);
        grid.append(item);
    }
    const footer = document.createElement('div');
    footer.className = 'chatFoldersPickerActions';
    footer.append(button('Pick at random', () => choose(randomSymbol(used))), button('Cancel', close));
    dialog.append(title, description, grid, footer);
    dialog.addEventListener('close', () => {
        dialog.remove();
        trigger.focus({ preventScroll: true });
    }, { once: true });
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    });
    document.body.append(dialog);
    dialog.showModal();
}

export function createBranchSymbols(settings, save) {
    function prepare(folder) {
        const prefs = settings();
        if (!prefs.branchSymbols || typeof prefs.branchSymbols !== 'object' || Array.isArray(prefs.branchSymbols)) prefs.branchSymbols = {};
        const previous = prefs.branchSymbols[folder.key];
        const next = assignSymbols(folder.chats, previous);
        if (Object.keys(previous ?? {}).length !== Object.keys(next).length ||
            Object.keys(next).some(key => previous?.[key] !== next[key])) {
            prefs.branchSymbols[folder.key] = next;
            save();
        }
    }

    function rename(key, oldName, newName) {
        const saved = settings().branchSymbols?.[key];
        if (saved?.['name:' + oldName]) {
            saved['name:' + newName] = saved['name:' + oldName];
            delete saved['name:' + oldName];
            save();
        }
    }

    function button(folder, source, target = null) {
        const reference = !!target;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = reference ? 'chatFoldersForkLink' : 'chatFoldersSymbolButton';
        item.dataset.cfSymbol = JSON.stringify([folder.key, source.symbolKey]);
        const graphic = document.createElement('span');
        graphic.className = 'chatFoldersSymbol';
        item.append(graphic);
        const number = document.createElement('span');
        if (reference) item.append(number);
        else item.setAttribute('aria-haspopup', 'dialog');
        const saved = () => settings().branchSymbols[folder.key];
        const value = () => saved()?.[source.symbolKey] ?? 'circle';
        const refresh = () => {
            const symbol = value();
            draw(graphic, symbol);
            const label = describe(symbol);
            if (reference) {
                const fork = target.chat.fork;
                const failed = fork === undefined && target.chat.forkReadFailed;
                number.textContent = failed || fork === null ? '?' : fork === undefined ? '…' : (fork.estimated ? '≈#' : '#') + fork.index;
                const detail = failed ? 'Could not read the chat. Reopen the branch to retry'
                    : fork === undefined ? 'Looking up the fork point' : fork === null ? 'Fork point unknown'
                    : fork.estimated ? 'Estimated from shared messages at #' + fork.index : 'Recorded at message #' + fork.index;
                item.setAttribute('aria-label', detail + '. Show parent (' + label + ') — ' + source.name);
            } else {
                item.title = 'Change branch symbol (' + label + ') — ' + source.name;
                item.setAttribute('aria-label', item.title);
            }
        };
        item.addEventListener('cf-symbol-change', refresh);
        item.addEventListener('click', event => {
            event.stopPropagation();
            if (reference) {
                target.row.focus({ preventScroll: true });
                target.row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                target.row.classList.add('chatFoldersSource');
                target.row.addEventListener('blur', () => target.row.classList.remove('chatFoldersSource'), { once: true });
                return;
            }
            pickSymbol(item, source.name, value(), new Set(Object.values(saved())), symbol => {
                saved()[source.symbolKey] = symbol;
                save();
                for (const link of document.querySelectorAll('[data-cf-symbol]')) {
                    if (link.dataset.cfSymbol === item.dataset.cfSymbol) link.dispatchEvent(new Event('cf-symbol-change'));
                }
            });
        });
        refresh();
        return item;
    }
    return { prepare, rename, button };
}
