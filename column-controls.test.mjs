import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Optional headless browser check. Set these paths to a local Playwright module
// and Chromium executable; no SillyTavern instance or user data is needed.
const playwrightPath = process.env.CF_PLAYWRIGHT_MODULE;
const chromePath = process.env.CF_CHROME_PATH;
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

test('column controls update actual sort and chat rows, persist, and wrap on narrow lists', { skip: !playwrightPath || !chromePath }, async () => {
    const { chromium } = await import(pathToFileURL(playwrightPath).href);
    const browser = await chromium.launch({ executablePath: chromePath, headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const source = read('./index.js');
        const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
        const layoutUrl = dataUrl(read('./column-layout.mjs'));
        const controlsUrl = dataUrl(read('./column-controls.mjs').replace('./column-layout.mjs', layoutUrl));
        await page.setContent(`<style>
            :root { --mainFontSize: 16px; --SmartThemeBodyColor: #ddd; --SmartThemeBorderColor: #888;
                --SmartThemeBlurTintColor: #333; --SmartThemeQuoteColor: gold; --white30a: #555; }
            body { background: #222; color: #ddd; font: 16px sans-serif; margin: 10px; }
            .fa-solid { display: inline-block; width: 1em; } .fa-solid::after { content: '•'; }
            .avatar { width: 50px; height: 50px; flex-grow: 1; }
            ${read('./style.css')}
        </style><div id="welcome" class="chatfolders-root" style="width: 1094px"></div>
        <div id="sidebar" class="chatfolders-root chatfolders-sidebar" style="width: 270px"></div>`);
        await page.evaluate(async ({ controlsUrl, layoutUrl, dateUrl, rendering }) => {
            const { createColumnController, columnSurface } = await import(controlsUrl);
            const { COLUMN_SCOPES } = await import(layoutUrl);
            let store = { folderSort: 'name-asc', chatSort: 'recent', pinnedSort: 'name-desc' };
            const log = [];
            const columns = createColumnController({ settings: () => store, save: () => log.push('save') });
            const fmtLong = value => String(value);
            const { dateCell } = await import(dateUrl);
            const pinOf = (_folder, chat) => chat.name;
            const pinKeyOf = value => value;
            const highlightedChat = () => null;
            const branchSymbols = { button: () => document.createElement('button') };
            const attachPreview = () => {};
            const CURRENT_CHAT = 'current';
            const pinnedNow = new Set();
            const setPinMark = () => {};
            const rowGestures = { cancel() {} };
            const openChat = (_folder, name) => log.push(`open:${name}`);
            const togglePin = () => log.push('pin');
            const renameChat = () => log.push('rename');
            const deleteChat = () => log.push('delete');
            const lorebookSelect = () => {
                const wrap = document.createElement('span');
                wrap.className = 'chatFoldersLore';
                const select = document.createElement('select');
                select.add(new Option('Mock book'));
                wrap.append(document.createElement('i'), select, document.createElement('i'));
                return wrap;
            };
            const pinnedAvatar = () => document.createElement('i');
            const { el, sortHeaderRow, renderChat } = eval('"use strict";\n' + rendering + '\n({ el, sortHeaderRow, renderChat });');
            const folder = { kind: 'character', key: 'c:example', name: 'Example character' };
            const row = (surface, scope, root) => {
                const header = sortHeaderRow(scope, 'recent', value => log.push(value), surface);
                root.append(header);
                if (scope === 'folders') {
                    const data = el('div', 'chatFoldersHeader');
                    const cells = Object.fromEntries(COLUMN_SCOPES.folders.columns.map(col => [col.id, el('span', '', col.label)]));
                    const identity = el('div', 'chatFoldersFolderIdentity');
                    const info = el('div', 'chatFoldersInfo', 'Synthetic group');
                    identity.append(el('i', 'chatFoldersCarets fa-solid'), el('div', 'avatar'), info);
                    cells.name = identity;
                    columns.attachRow(data, surface, scope, cells, el('span'));
                    root.append(data);
                } else {
                    root.append(renderChat(folder, { name: 'Mock parent chat', children: [], ms: 1, count: 12 }, 0, scope === 'pinned', surface));
                    root.append(renderChat(folder, { name: 'Mock branch', children: [], ms: 2, count: 5 }, 12, scope === 'pinned', surface));
                }
            };
            const render = () => {
                for (const root of document.querySelectorAll('.chatfolders-root')) {
                    const surface = columnSurface(root);
                    root.replaceChildren(columns.prepareRoot(root));
                    for (const scope of Object.keys(COLUMN_SCOPES)) row(surface, scope, root);
                }
            };
            window.fixture = { log, getStore: () => store, reload: () => { store = JSON.parse(JSON.stringify(store)); render(); } };
            render();
        }, {
            controlsUrl, layoutUrl, dateUrl: dataUrl(read('./date-cell.mjs')),
            rendering: section('function syncSortButton(', 'function setSharedChatSort(')
                + section('function el(', 'function branchKey(')
                + section('function renderChat(', 'function renderTree('),
        });
        const welcome = page.locator('#welcome');
        const sidebar = page.locator('#sidebar');
        const defaultWidths = root => root.evaluate(node => {
            const width = id => node.querySelector('.chatFoldersSortRow > [data-cf-column="' + id + '"]').getBoundingClientRect().width;
            return [width('threads'), width('fork')];
        });
        const [wideThreads, wideFork] = await defaultWidths(welcome);
        assert.equal(wideFork, wideThreads);
        await welcome.evaluate(node => { node.style.width = '700px'; });
        const [narrowThreads, narrowFork] = await defaultWidths(welcome);
        assert.ok(narrowThreads < wideThreads);
        assert.equal(narrowFork, narrowThreads);
        assert.deepEqual(await defaultWidths(sidebar), [narrowThreads, narrowThreads]);
        // Wrapped rows line up too, including pinned ones.
        for (const root of [welcome, sidebar]) {
            const spreads = await root.evaluate(node => ['threads', 'messages', 'date'].map(id => {
                const lefts = [...node.querySelectorAll(`[data-cf-scope] > :is([data-cf-column="${id}"]${id === 'threads' ? ', [data-cf-column="fork"]' : ''})`)]
                    .map(cell => cell.getBoundingClientRect().left);
                return Math.max(...lefts) - Math.min(...lefts);
            }));
            assert.ok(spreads.every(spread => spread < 1.5), String(spreads));
        }
        await welcome.evaluate(node => { node.style.width = '1094px'; });
        assert.deepEqual(await defaultWidths(welcome), [wideThreads, wideThreads]);
        // Widths saved in a wide window must still fit one line in a narrower one.
        await page.evaluate(() => {
            const saved = { name: 352, lore: 225, fork: 92, threads: 92, messages: 97, date: 145 };
            const scope = ids => ids.map(id => ({ id, visible: true, width: saved[id] }));
            fixture.getStore().columnLayouts = { welcome: {
                folders: scope(['name', 'lore', 'threads', 'messages', 'date']),
                chats: scope(['name', 'lore', 'fork', 'messages', 'date']),
                // Separate widths from an older version no longer apply.
                pinned: scope(['name', 'lore', 'messages', 'date']).map(item => ({ ...item, width: item.width + 40 })),
            } };
            fixture.reload();
        });
        for (const listWidth of [701, 717, 850, 1094]) {
            await welcome.evaluate((node, px) => { node.style.width = `${px}px`; }, listWidth);
            const problems = await welcome.evaluate(node => {
                const found = [];
                const lefts = {};
                for (const row of node.querySelectorAll('[data-cf-scope]')) {
                    const cells = [...row.children].map(cell => [cell.dataset.cfColumn, cell.getBoundingClientRect()]);
                    const bounds = row.getBoundingClientRect();
                    for (const [index, [id, rect]] of cells.entries()) {
                        if (index && rect.left < cells[index - 1][1].right - 1) found.push(`${row.className}: ${id} wrapped`);
                        if (rect.right > bounds.right + 1) found.push(`${row.className}: ${id} overflows`);
                        const key = id === 'fork' ? 'threads' : id;
                        if (Math.abs((lefts[key] ??= rect.left) - rect.left) > 1.5) found.push(`${row.className}: ${id} misaligned`);
                    }
                }
                for (const text of node.querySelectorAll('.chatFoldersSortText, .chatFoldersSortCompact')) {
                    if (text.clientWidth && text.scrollWidth > text.clientWidth) found.push(`${text.textContent} clipped`);
                }
                return found;
            });
            assert.deepEqual(problems, [], `one aligned line at ${listWidth}px`);
        }
        await welcome.evaluate(node => { node.style.width = '717px'; });
        if (process.env.CF_SHOT) await welcome.screenshot({ path: process.env.CF_SHOT });
        // A pinned divider follows the pointer and moves the same column in every list.
        const pinnedDivider = welcome.locator('.chatFoldersSortRow[data-cf-scope="pinned"]').getByRole('separator', { name: 'Resize Character' });
        const pinnedStart = await pinnedDivider.boundingBox();
        await page.mouse.move(pinnedStart.x + 6, pinnedStart.y + 8);
        await page.mouse.down();
        await page.mouse.move(pinnedStart.x - 9, pinnedStart.y + 8, { steps: 4 });
        await page.mouse.up();
        assert.ok(Math.abs((await pinnedDivider.boundingBox()).x - pinnedStart.x + 15) < 2.5);
        const spread = await welcome.evaluate(node => {
            const lefts = [...node.querySelectorAll('[data-cf-scope] > [data-cf-column="lore"]')].map(cell => cell.getBoundingClientRect().left);
            return Math.max(...lefts) - Math.min(...lefts);
        });
        assert.ok(spread < 1.5, 'all lists move together');
        const squeezed = welcome.locator('.chatFoldersSortRow[data-cf-scope="folders"]').getByRole('separator', { name: 'Resize Character' });
        const squeezedBox = await squeezed.boundingBox();
        await page.mouse.move(squeezedBox.x + 6, squeezedBox.y + 8);
        await page.mouse.down();
        await page.mouse.move(squeezedBox.x - 14, squeezedBox.y + 8, { steps: 4 });
        await page.mouse.up();
        assert.ok(Math.abs((await squeezed.boundingBox()).x - squeezedBox.x + 20) < 2.5, 'divider follows the pointer in a squeezed row');
        await page.evaluate(() => { fixture.getStore().columnLayouts = {}; fixture.reload(); });
        await welcome.evaluate(node => { node.style.width = '1094px'; });
        const dates = await page.evaluate(() => {
            const root = document.querySelector('#welcome');
            return [300, 145, 90, 72].map(px => {
                for (const scope of ['folders', 'chats', 'pinned']) root.style.setProperty(`--cf-width-${scope}-date`, `${px}px`);
                const cells = [...root.querySelectorAll('.chatFoldersDate')];
                const shown = cells.map(cell => [...cell.children].filter(span => span.getClientRects().length));
                if (cells.some(cell => cell.scrollWidth > cell.clientWidth)) return 'clipped';
                return [...new Set(shown.map(spans => spans.map(span => span.dataset.cfDate).join()))].join('|');
            });
        });
        assert.deepEqual(dates, ['full', 'medium', 'numeric', 'compact']);
        await page.evaluate(() => fixture.reload());
        const folderHeader = welcome.locator('.chatFoldersSortRow[data-cf-scope="folders"]');
        const folderData = welcome.locator('.chatFoldersHeader[data-cf-scope="folders"]');
        const order = row => row.locator(':scope > [data-cf-column]').evaluateAll(cells => cells.map(cell => cell.dataset.cfColumn));
        await welcome.getByRole('button', { name: 'Customize chat list columns' }).click();
        const panel = welcome.locator('.chatFoldersColumnPanel');
        const width = panel.getByRole('spinbutton', { name: 'Lorebook width in pixels' });
        const reset = panel.getByRole('button', { name: 'Reset this list (order, visibility and widths)' });
        const dragBy = async (handle, distance) => {
            const initial = await handle.boundingBox();
            await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2);
            await page.mouse.down();
            await page.mouse.move(initial.x + initial.width / 2 + distance, initial.y + initial.height / 2, { steps: 4 });
            await page.mouse.up();
            return (await handle.boundingBox()).x - initial.x;
        };
        const defaultFolderLore = await folderHeader.locator('[data-cf-column="lore"]').boundingBox();
        const defaultChatLore = await welcome.locator('.chatFoldersSortRow[data-cf-scope="chats"] > [data-cf-column="lore"]').boundingBox();
        assert.ok(Math.abs(defaultFolderLore.x - defaultChatLore.x) < 2, 'default wide layouts align the Lorebook columns');
        const loreDivider = folderHeader.getByRole('separator', { name: 'Resize Lorebook' });
        const nameDivider = folderHeader.getByRole('separator', { name: 'Resize Character' });
        assert.ok(await folderHeader.locator('[data-sort-label="Threads"] .chatFoldersSortText').evaluate(node => node.scrollWidth <= node.clientWidth));
        assert.ok(await folderHeader.locator('[data-sort-label="Messages"] .chatFoldersSortText').evaluate(node => node.scrollWidth <= node.clientWidth));
        const avatar = await folderData.locator('.avatar').boundingBox();
        assert.equal(avatar.width, 50);
        assert.equal(avatar.height, 50);
        assert.ok(Math.abs(await dragBy(loreDivider, -80) + 80) < 2, 'Lorebook right edge follows a leftward drag');
        await reset.click();
        assert.ok(Math.abs(await dragBy(nameDivider, 75) - 75) < 2, 'Character right edge follows a rightward drag');
        for (const row of [folderHeader, folderData]) {
            assert.ok(await row.evaluate(node => {
                const name = node.querySelector('[data-cf-column="name"]').getBoundingClientRect();
                const actions = node.querySelector('[data-cf-column="actions"]').getBoundingClientRect();
                return actions.top >= name.top - 1 && actions.bottom <= name.bottom + 1;
            }), 'actions remain on the same line after a Character adjustment');
        }
        await reset.click();
        const beforeKey = await loreDivider.boundingBox();
        await loreDivider.focus();
        await loreDivider.press('ArrowLeft');
        assert.ok(Math.abs((await loreDivider.boundingBox()).x - beforeKey.x + 10) < 2);
        await reset.click();
        const chatHeader = welcome.locator('.chatFoldersSortRow[data-cf-scope="chats"]').first();
        await chatHeader.getByRole('separator', { name: 'Resize Forked from' }).press('ArrowLeft');
        const cellWidth = (row, id) => row.locator('[data-cf-column="' + id + '"]').evaluate(node => node.getBoundingClientRect().width);
        assert.equal(await cellWidth(folderHeader, 'threads'), await cellWidth(chatHeader, 'fork'));
        await reset.click();
        await width.fill('250');
        await width.press('Tab');
        assert.equal(await cellWidth(chatHeader, 'lore'), 250);
        assert.equal(await folderHeader.locator('[data-cf-column="lore"]').evaluate(node => node.getBoundingClientRect().width), 250);
        assert.equal(await cellWidth(welcome.locator('.chatFoldersSortRow[data-cf-scope="pinned"]'), 'lore'), 250);
        assert.equal(await folderData.locator('[data-cf-column="lore"]').evaluate(node => node.getBoundingClientRect().width), 250);
        await panel.getByRole('button', { name: 'Move Lorebook up' }).click();
        assert.deepEqual(await order(folderHeader), ['lore', 'name', 'threads', 'messages', 'date', 'actions']);
        assert.deepEqual(await order(folderData), await order(folderHeader));
        await panel.getByRole('checkbox', { name: 'Lorebook' }).uncheck();
        assert.equal(await folderHeader.locator('[data-cf-column="lore"]').isVisible(), false);
        assert.equal(await folderData.locator('[data-cf-column="lore"]').isVisible(), false);
        assert.equal(await panel.getByRole('checkbox', { name: 'Character (required)' }).isDisabled(), true);
        await page.evaluate(() => window.fixture.reload());
        assert.deepEqual(await order(folderHeader), ['lore', 'name', 'threads', 'messages', 'date', 'actions']);
        assert.equal(await panel.getByRole('spinbutton', { name: 'Lorebook width in pixels' }).inputValue(), '250');
        await panel.getByRole('checkbox', { name: 'Lorebook' }).check();
        assert.equal(await folderData.locator('[data-cf-column="lore"]').evaluate(node => node.getBoundingClientRect().width), 250);
        await folderHeader.getByRole('button', { name: /Sort by Lorebook/ }).click();
        assert.equal(await page.evaluate(() => fixture.log.at(-1)), 'lore-asc');
        const handle = folderHeader.getByRole('separator', { name: 'Resize Lorebook' });
        await handle.focus();
        await handle.press('ArrowRight');
        assert.equal(await panel.getByRole('spinbutton', { name: 'Lorebook width in pixels' }).inputValue(), '260');
        const bounds = await handle.boundingBox();
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await page.mouse.down();
        await page.mouse.move(bounds.x + bounds.width / 2 + 20, bounds.y + bounds.height / 2, { steps: 4 });
        await page.mouse.up();
        assert.equal(await panel.getByRole('spinbutton', { name: 'Lorebook width in pixels' }).inputValue(), '280');
        await panel.getByRole('button', { name: 'Reset this list (order, visibility and widths)' }).click();
        assert.deepEqual(await order(folderHeader), ['name', 'lore', 'threads', 'messages', 'date', 'actions']);
        assert.equal(await width.inputValue(), '');

        await panel.getByRole('combobox', { name: 'List to customize' }).selectOption('chats');
        await panel.getByRole('checkbox', { name: 'Messages' }).uncheck();
        const branch = welcome.locator('.chatFoldersChat[data-cf-scope="chats"]').last();
        const pinned = welcome.locator('.chatFoldersChat[data-cf-scope="pinned"]').last();
        assert.equal(await branch.locator('[data-cf-column="messages"]').isVisible(), false);
        assert.equal(await pinned.locator('[data-cf-column="messages"]').isVisible(), true);
        assert.equal(await branch.locator('[data-cf-column="actions"]').isVisible(), true);
        await branch.locator('.chatFoldersChatLink').click();
        assert.equal(await page.evaluate(() => fixture.log.at(-1)), 'open:Mock branch');
        await branch.locator('.chatFoldersAction[title="Rename chat"]').click();
        assert.equal(await page.evaluate(() => fixture.log.at(-1)), 'rename');
        await panel.getByRole('combobox', { name: 'List to customize' }).selectOption('pinned');
        await panel.getByRole('button', { name: 'Move Last active up' }).click();
        assert.deepEqual(await order(pinned), ['name', 'lore', 'threads', 'date', 'messages', 'actions']);
        assert.deepEqual(await order(branch), ['name', 'lore', 'fork', 'messages', 'date', 'actions']);
        const savedSorts = await page.evaluate(() => {
            const { folderSort, chatSort, pinnedSort } = fixture.getStore();
            return [folderSort, chatSort, pinnedSort];
        });
        assert.deepEqual(savedSorts, ['name-asc', 'recent', 'name-desc']);
        await welcome.evaluate(node => { node.style.width = '368px'; });
        for (const [label, short] of [['Threads', 'Chats'], ['Messages', 'Msgs'], ['Last active', 'Active']]) {
            const compact = folderHeader.locator(`[data-sort-label="${label}"] .chatFoldersSortCompact`);
            assert.equal(await compact.innerText(), short);
            assert.ok(await compact.isVisible());
            assert.ok(await compact.evaluate(node => node.scrollWidth <= node.clientWidth));
            assert.ok((await compact.evaluate(node => node.parentElement.getAttribute('aria-label'))).toLowerCase().includes(short.toLowerCase()));
        }
        assert.ok(await welcome.evaluate(node => node.scrollWidth <= node.clientWidth));
        assert.ok(await branch.locator('.chatFoldersChatLink').evaluate(node => node.getBoundingClientRect().width > 20));
        await sidebar.getByRole('button', { name: 'Customize sidebar columns' }).click();
        const sidebarPanel = sidebar.locator('.chatFoldersColumnPanel');
        await sidebarPanel.getByRole('combobox', { name: 'List to customize' }).selectOption('chats');
        assert.equal(await sidebarPanel.getByRole('checkbox', { name: 'Lorebook' }).isChecked(), false);
        await sidebarPanel.getByRole('checkbox', { name: 'Lorebook' }).check();
        assert.equal(await sidebarPanel.getByRole('checkbox', { name: 'Messages' }).isChecked(), true);
        const sidebarRow = sidebar.locator('.chatFoldersChat[data-cf-scope="chats"]').last();
        assert.equal(await sidebarRow.locator('[data-cf-column="lore"]').isVisible(), true);
        assert.ok(await sidebarRow.locator('.chatFoldersChatLink').evaluate(node => node.getBoundingClientRect().width > 20));
        assert.ok(await sidebarRow.evaluate(node => node.scrollWidth <= node.clientWidth));
        assert.ok(await sidebar.evaluate(node => node.scrollWidth <= node.clientWidth));
        await sidebarPanel.getByRole('combobox', { name: 'List to customize' }).press('Escape');
        assert.equal(await sidebarPanel.isVisible(), false);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
});
