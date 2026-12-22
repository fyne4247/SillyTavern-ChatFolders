import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const playwrightPath = process.env.CF_PLAYWRIGHT_MODULE;
const chromePath = process.env.CF_CHROME_PATH;
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');

// Render the extension with its real modules and synthetic ST inputs. All HTTP
// requests are intercepted, including module imports and the read-only chat API.
test('branch families work with the column controls, sorting, keyboard and pins', { skip: !playwrightPath || !chromePath }, async t => {
    const { chromium } = await import(pathToFileURL(playwrightPath).href);
    const browser = await chromium.launch({ executablePath: chromePath, headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1170, height: 940 } });
        page.setDefaultTimeout(5000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        const source = read('index.js').split('(function init()')[0].replace(/^import \{[^}]*\} from '\.\.\/[^']+';/gm, '');
        const stub = `
            const extension_settings = JSON.parse(localStorage.getItem('settings')) ?? { chatFolders: { enabled: true } };
            const characters = [{ name: 'Test', avatar: 'Test.png' }];
            const getRequestHeaders = () => ({ 'Content-Type': 'application/json' });
            const this_chid = 0, SillyTavern = { getContext: () => ({}) };
            const getCurrentChatId = () => window.testChat, getThumbnailUrl = () => 'data:,';
            const saveSettingsDebounced = () => localStorage.setItem('settings', JSON.stringify(extension_settings));
            const world_info = {}, world_names = ['Book'];
            const accountStorage = localStorage;
            export { settings, renderInto, buildFolders, characters, addSettingsUi, primeWelcome, takeWelcomeRead, trackChat, revealLastChat, ensureFloat };
            export function switchSidebar(name) {
                window.testChat = name;
                sidebarRoot = document.querySelector('aside');
                showSidebarSelection();
            }
        `;
        const messages = Array.from({ length: 25 }, (_, i) => ({ mes: 'Message ' + i }));
        messages[23].is_user = true;
        const parent = structuredClone(messages);
        messages[16].mes = 'Different reply';
        parent[0].extra = { bookmark_link: 'Greeting' };
        parent[15].extra = { branches: ['Alternate'] };
        const data = { Main: parent, Alternate: messages, Nested: messages.slice(0, 13) };
        const failOnce = new Set();
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            const send = (body, contentType = 'text/javascript') => route.fulfill({ body, contentType });
            if (url.pathname === '/') return send(`<style>
                :root { --mainFontSize: 16px; --SmartThemeBodyColor: #222; --SmartThemeQuoteColor: gold; --SmartThemeBorderColor: grey; }
                body { font-family: sans-serif; }
                .fa-fw { display: inline-block; width: 1.25em; text-align: center; } /* Font Awesome's own size */
                ${read('style.css')}
            </style><section id="extensions_settings2"></section><main class="chatfolders-root"></main>
            <aside class="chatfolders-root chatfolders-sidebar"></aside>`, 'text/html');
            if (url.pathname === '/index.js') return send(stub + source);
            if (url.pathname === '/api/chats/get') {
                const name = request.postDataJSON().file_name;
                reads.push(name);
                if (failOnce.delete(name)) return route.fulfill({ status: 503, body: '' });
                return route.fulfill({ json: [{ chat_metadata: {} }, ...data[name]] });
            }
            if (/^\/(vendor\/lucide\/)?[\w-]+\.m?js$/.test(url.pathname)) return send(read('.' + url.pathname));
            errors.push('Unexpected request ' + url.pathname);
            return route.abort();
        });
        await page.goto('http://chatfolders.test/');
        await page.evaluate(async () => {
            const { renderInto, buildFolders, characters } = await import('/index.js');
            const row = (name, count, date, parent = '') => ({
                file_name: name + '.jsonl', chat_items: count, avatar: 'Test.png', last_mes: date,
                chat_metadata: { main_chat: parent, world_info: 'Book' },
            });
            const rows = [row('Main', 25, 100), row('Alternate', 25, 300, 'Main'),
                row('Nested', 13, 500, 'Alternate'), row('Greeting', 5, 250, 'Main'), row('Solo', 40, 400)];
            localStorage.setItem('SillyTavern-ChatFolders.expanded', JSON.stringify({ 'c:Test.png': 1 }));
            renderInto(document.querySelector('main'), buildFolders(rows, { characters }));
        });
        const summary = page.locator('.chatFoldersSummary');
        const toggle = summary.locator('.chatFoldersSummaryToggle');
        const chat = name => page.locator(`[data-cf-scope="chats"][data-chat-name="${name}"]`);
        const fork = name => chat(name).locator('.chatFoldersForkLink');
        const symbol = button => button.locator('.chatFoldersSymbol').innerHTML();
        const columns = page.locator('.chatFoldersColumnPanel');
        const order = () => page.locator('.chatFoldersChat:visible').evaluateAll(rows => rows.map(row => row.dataset.chatName));
        assert.equal(await summary.locator('strong').innerText(), '3 branches');
        assert.equal((await summary.locator('.chatFoldersCount').textContent()).trim(), '68');
        assert.equal(await summary.locator('select, .chatFoldersAction').count(), 0);
        assert.deepEqual(await order(), ['Solo']);
        await page.locator('.chatFoldersColumnControls > button').click();
        await columns.locator('select').selectOption('chats');
        const visible = columns.getByRole('checkbox', { name: 'Forked from' });
        await visible.uncheck();
        await toggle.press('Space');
        assert.deepEqual(await order(), ['Main', 'Alternate', 'Greeting', 'Solo']);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        assert.deepEqual(reads, []);
        await visible.check();
        await fork('Greeting').filter({ hasText: '#0' }).waitFor();
        assert.equal(await fork('Alternate').textContent(), '#15');
        assert.deepEqual(reads, ['Main']);
        const book = chat('Alternate').locator('select');
        assert.equal(await book.locator('option').count(), 1);
        await book.focus();
        assert.equal(await book.locator('option').count(), 3);
        assert.equal(await book.inputValue(), 'Book');
        await chat('Alternate').locator('.chatFoldersChatLink').press('Space');
        await fork('Nested').filter({ hasText: '≈#12' }).waitFor();
        assert.deepEqual(reads, ['Main', 'Alternate', 'Nested']);
        await columns.getByRole('button', { name: 'Move Forked from up' }).click();
        for (const node of [summary, chat('Nested')]) {
            assert.equal(await node.locator(':scope > :nth-child(2)').getAttribute('data-cf-column'), 'fork');
        }
        const picker = summary.locator('.chatFoldersSymbolButton');
        const before = await symbol(picker);
        await picker.press('Enter');
        await page.getByRole('button', { name: 'Pick at random' }).click();
        // The dialog's close event restores focus on the next browser frame.
        await page.locator('.chatFoldersSymbolPicker').waitFor({ state: 'detached' });
        assert.equal(await picker.evaluate(button => button === document.activeElement), true);
        const updated = await symbol(picker);
        assert.notEqual(updated, before);
        assert.equal(await symbol(fork('Greeting')), updated);
        assert.equal(await symbol(fork('Alternate')), updated);
        assert.notEqual(await symbol(fork('Nested')), updated);
        assert.equal(await symbol(fork('Nested')), await symbol(chat('Alternate').locator('.chatFoldersSymbolButton')));
        await fork('Nested').press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.chatName), 'Alternate');
        const sort = page.locator('[data-sort-label="Forked from"]');
        await sort.click();
        assert.deepEqual(await order(), ['Main', 'Greeting', 'Alternate', 'Nested', 'Solo']);
        await sort.click();
        assert.deepEqual(await order(), ['Main', 'Alternate', 'Nested', 'Greeting', 'Solo']);
        assert.equal(await symbol(picker), updated);
        assert.equal(reads.length, 3);
        const preview = page.getByRole('tooltip');
        await chat('Alternate').locator('.chatFoldersCount').hover();
        await preview.filter({ hasText: 'Message 24' }).waitFor();
        assert.deepEqual(await preview.locator('div').allTextContents(), ['User #23\nMessage 23', 'AI #24\nMessage 24']);
        await fork('Alternate').hover();
        await preview.filter({ hasText: 'Different reply' }).waitFor();
        assert.match(await preview.textContent(), /AI #16\nDifferent reply/);
        await page.keyboard.press('Escape');
        assert.equal(await preview.count(), 0);
        await chat('Main').locator('.chatFoldersPinAction').click();
        await page.locator('.chatFoldersPinned .chatFoldersHeader').click();
        assert.equal((await page.locator('.chatFoldersPinned .chatFoldersChat .chatFoldersCount').textContent()).trim(), '25');
        assert.equal(await page.locator('.chatFoldersPinned .chatFoldersSummary').count(), 0);
        const pinnedLefts = await page.evaluate(() => ['lore', 'messages', 'date'].map(id => [
            ...document.querySelectorAll(`main > .chatFoldersSortRow > [data-cf-column="${id}"], main .chatFoldersPinned [data-cf-column="${id}"]`),
        ].map(cell => cell.getBoundingClientRect().left)));
        for (const lefts of pinnedLefts) {
            assert.equal(lefts.length, 4);
            assert.ok(Math.max(...lefts) - Math.min(...lefts) <= 1, `pinned columns line up: ${lefts}`);
        }
        const titleLeft = () => chat('Solo').locator('.chatFoldersTopTitle').evaluate(node => node.getBoundingClientRect().left);
        const unpinned = await titleLeft();
        await chat('Solo').locator('.chatFoldersPinAction').click();
        assert.notEqual(await chat('Solo').locator('.chatFoldersPinMark').evaluate(node => getComputedStyle(node).display), 'none');
        assert.equal(await titleLeft(), unpinned, 'a pin does not push the title over');
        await toggle.press('Enter');
        assert.equal(await chat('Main').isVisible(), false);
        await t.test('reopening retries failed parent and child reads while sorting available forks', async () => {
            await page.reload();
            reads.length = 0;
            failOnce.add('Main');
            failOnce.add('Retry');
            data.Retry = messages.slice(0, 8);
            await page.evaluate(async () => {
                localStorage.clear();
                const { renderInto, buildFolders, characters, settings } = await import('/index.js');
                settings().chatSort = 'fork-asc';
                const rows = ['Main', 'Greeting', 'Alternate', 'Retry'].map((name, i) => ({
                    file_name: name + '.jsonl', avatar: 'Test.png', chat_items: 25, last_mes: 100 + i,
                    chat_metadata: { main_chat: i ? 'Main' : '' },
                }));
                localStorage.setItem('SillyTavern-ChatFolders.expanded', JSON.stringify({ 'c:Test.png': 1 }));
                renderInto(document.querySelector('main'), buildFolders(rows, { characters }));
            });
            const reopen = async () => {
                await toggle.press('Space');
                await chat('Main').waitFor({ state: 'hidden' });
                await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
                await toggle.press('Space');
            };
            await toggle.press('Space');
            await fork('Greeting').filter({ hasText: '?' }).waitFor();
            assert.match(await fork('Greeting').getAttribute('aria-label'), /retry/i);
            assert.deepEqual(reads, ['Main']);
            await reopen();
            await fork('Greeting').filter({ hasText: '#0' }).waitFor();
            await fork('Retry').filter({ hasText: '?' }).waitFor();
            assert.equal(await fork('Alternate').textContent(), '#15');
            assert.deepEqual(await order(), ['Main', 'Greeting', 'Alternate', 'Retry']);
            assert.deepEqual(reads, ['Main', 'Main', 'Retry']);
            await reopen();
            await fork('Retry').filter({ hasText: '≈#7' }).waitFor();
            assert.deepEqual(await order(), ['Main', 'Greeting', 'Retry', 'Alternate']);
            assert.deepEqual(reads, ['Main', 'Main', 'Retry', 'Main', 'Retry']);
        });
        await t.test('automatic titles switch in both lists and the preference survives reload', async () => {
            const original = 'Test - 2026-12-20@18h05m02s213ms';
            const branch = original + ' - Branch #2';
            data[original] = [{ mes: 'Greeting', extra: { branches: [branch, 'Custom title'] } }];
            const mount = async () => {
                await page.reload();
                await page.evaluate(async ({ original, branch }) => {
                    const { renderInto, buildFolders, characters, addSettingsUi } = await import('/index.js');
                    addSettingsUi();
                    const rows = [original, branch, 'Custom title'].map((name, i) => ({
                        file_name: name + '.jsonl', avatar: 'Test.png', chat_items: 1,
                        chat_metadata: { main_chat: i ? original : '' },
                    }));
                    localStorage.setItem('SillyTavern-ChatFolders.expanded', JSON.stringify({
                        'c:Test.png': 1, ['b:c:Test.png\u0000' + original]: 1,
                    }));
                    for (const root of document.querySelectorAll('.chatfolders-root')) {
                        renderInto(root, buildFolders(rows, { characters }));
                    }
                }, { original, branch });
            };
            const option = page.getByRole('checkbox', { name: 'Shorten automatic chat titles' });
            const verify = async short => {
                assert.equal(await option.isChecked(), short);
                for (const root of [page.locator('main'), page.locator('aside')]) {
                    const link = name => root.locator(`[data-chat-name="${name}"] .chatFoldersChatLink`);
                    assert.equal(await link(original).isVisible(), true);
                    assert.equal(await link(original).textContent(), short ? 'Original' : original);
                    assert.equal(await link(branch).textContent(), short ? 'Branch #2' : branch);
                    assert.equal(await link(branch).getAttribute('title'), 'Open ' + branch);
                    assert.equal(await link('Custom title').textContent(), 'Custom title');
                    assert.equal((await root.locator('.chatFoldersSummaryToggle').textContent()).includes(original), !short);
                }
            };
            await mount();
            await verify(true);
            await option.uncheck();
            await verify(false);
            await mount();
            await verify(false);
            await option.check();
            await verify(true);
        });
        await t.test('the sidebar is a compact list that follows the main list', async () => {
            await page.evaluate(async () => {
                localStorage.clear();
                const { renderInto, buildFolders, characters, settings } = await import('/index.js');
                characters.push({ name: 'Zed', avatar: 'Zed.png' });
                settings().folderSort = 'name-asc';
                settings().chatSort = 'recent';
                const row = (name, avatar, last_mes, main_chat = '') => ({ file_name: name + '.jsonl', avatar, chat_items: 5, last_mes, chat_metadata: { main_chat } });
                const rows = [row('Main', 'Test.png', 300), row('Alternate', 'Test.png', 200, 'Main'), row('Nested', 'Test.png', 100, 'Alternate'),
                    row('Solo with a very long title that cannot possibly fit the sidebar', 'Test.png', 400), row('Other', 'Zed.png', 50)];
                localStorage.setItem('SillyTavern-ChatFolders.expanded', JSON.stringify({ 'c:Test.png': 1 }));
                document.querySelector('aside').style.width = '270px';
                for (const root of document.querySelectorAll('.chatfolders-root')) renderInto(root, buildFolders(rows, { characters }));
                const { ensureFloat } = await import('/index.js');
                ensureFloat();
            });
            const side = page.locator('aside');
            assert.equal(await side.locator('select, .chatFoldersSortRow, .chatFoldersColumnControls, .chatFoldersFork, .chatFoldersCount').count(), 0);
            const folderNames = root => root.locator('.chatFoldersName').allTextContents();
            const chatNames = root => root.locator('.chatFoldersBranchNode[data-chat]').evaluateAll(nodes => nodes.map(node => node.dataset.chat));
            for (const label of ['Character', 'Messages']) {
                await page.locator('main > .chatFoldersSortRow').getByRole('button', { name: new RegExp(label) }).first().click();
                assert.deepEqual(await folderNames(side), await folderNames(page.locator('main')));
            }
            const before = await chatNames(side);
            await page.locator('main .chatFoldersBody [data-sort-label="Last active"]').first().click();
            assert.notDeepEqual(await chatNames(side), before);
            assert.deepEqual(await chatNames(side), await chatNames(page.locator('main')));
            const branches = page.locator('.chatFoldersFloatBranches');
            const nested = root => root.locator('[data-chat-name="Nested"]');
            assert.equal(await nested(side).isVisible(), false);
            await branches.click();
            assert.equal(await nested(side).isVisible(), true);
            assert.equal(await nested(page.locator('main')).isVisible(), true);
            assert.equal(await branches.getAttribute('aria-label'), 'Collapse all branches');
            const fits = await side.evaluate(node => [...node.querySelectorAll('.chatFoldersCompact')].filter(row => row.offsetParent).every(row => {
                const name = row.children[0].getBoundingClientRect(), date = row.children[1].getBoundingClientRect(), box = row.getBoundingClientRect();
                return name.right <= date.left && date.right <= box.right && row.offsetHeight < 40 && date.width > 20;
            }) && node.scrollWidth <= node.clientWidth);
            assert.ok(fits, 'one line each: name, then date');
            const pin = side.locator('[data-chat-name="Nested"] .chatFoldersPinAction');
            await nested(side).hover();
            assert.equal(await pin.evaluate(node => getComputedStyle(node.parentElement).opacity), '1');
            if (process.env.CF_SIDE_SHOT) {
                await page.addStyleTag({ content: ':root { --SmartThemeBodyColor: #dcc; --SmartThemeBorderColor: #46547a; --SmartThemeBlurTintColor: #1b2136; --cobalt30a: #2a4a9a55; --white30a: #ffffff30 } body { background: #1b2136; color: #dcc } .fa-chevron-right::after { content: "›" } .avatar img { background: #567 } .fa-pen::after { content: "✎" } .fa-trash-can::after { content: "x" } .fa-thumbtack::after { content: "p" } .fa-code-branch::after { content: "Y" } .fa-folder-minus::after { content: "F" }' });
                await page.screenshot({ path: process.env.CF_SIDE_SHOT });
            }
            await branches.click();
            assert.equal(await nested(side).isVisible(), false);
            // Closed folders stay closed, and there is then nothing for the branch button to do.
            await page.locator('.chatFoldersFloatFolders').click();
            assert.equal(await branches.getAttribute('aria-disabled'), 'true');
            await page.locator('#chatfolders-float').evaluate(node => node.remove());
        });
        await t.test('reuses the early welcome read once and highlights sidebar chats without a fetch', async () => {
            let requests = 0;
            await page.route('**/api/chats/recent', route => route.fulfill({ json: [++requests] }));
            const result = await page.evaluate(async () => {
                const { primeWelcome, takeWelcomeRead, switchSidebar } = await import('/index.js');
                switchSidebar('Nested');
                const selected = document.querySelector('aside .chatFoldersCurrent')?.dataset.chatName;
                primeWelcome();
                switchSidebar(undefined);
                primeWelcome();
                return [selected, await takeWelcomeRead(), await takeWelcomeRead()];
            });
            assert.deepEqual(result, ['Nested', [1], [2]]);
            assert.equal(requests, 2);
        });
        await t.test('leaving a chat opens, centers and highlights it once on the welcome screen', async () => {
            await page.reload();
            const state = await page.evaluate(async () => {
                localStorage.clear();
                document.querySelector('aside').remove();
                const main = document.querySelector('main');
                const scroller = document.createElement('div');
                scroller.style.cssText = 'height: 400px; overflow-y: scroll';
                main.replaceWith(scroller);
                scroller.append(main);
                const { renderInto, buildFolders, characters, trackChat, revealLastChat } = await import('/index.js');
                const rows = Array.from({ length: 30 }, (_, i) => ({ file_name: 'Solo ' + i + '.jsonl', avatar: 'Test.png', chat_items: 40, last_mes: 900 - i }));
                rows.splice(15, 0, ...['Main', 'Alternate', 'Nested'].map((name, i) => ({ file_name: name + '.jsonl', avatar: 'Test.png',
                    chat_items: 25, last_mes: 885, chat_metadata: { main_chat: ['', 'Main', 'Alternate'][i] } })));
                const show = () => { renderInto(main, buildFolders(rows, { characters })); revealLastChat(main); };
                const look = () => {
                    const row = main.querySelector('.chatFoldersCurrent');
                    const at = row?.getBoundingClientRect(), view = scroller.getBoundingClientRect();
                    return { name: row?.dataset.chatName, count: main.querySelectorAll('.chatFoldersCurrent').length, top: scroller.scrollTop,
                        off: at && Math.round(at.top + at.height / 2 - view.top - view.height / 2) };
                };
                trackChat(); // page load without a chat
                show();
                const fresh = look();
                window.testChat = 'Nested';
                trackChat();
                window.testChat = undefined;
                trackChat();
                show();
                const left = look();
                scroller.scrollTop = 0;
                show();
                return { fresh, left, again: look() };
            });
            assert.equal(state.fresh.name, undefined);
            assert.equal(state.left.name, 'Nested');
            assert.equal(state.left.count, 1);
            assert.ok(Math.abs(state.left.off) <= 1, 'centered');
            assert.equal(state.again.name, 'Nested');
            assert.equal(state.again.top, 0, 'later refreshes leave the scroll position alone');
        });
        await t.test('top-level chats look alike and an open family is one aligned box', async () => {
            const look = await page.evaluate(() => {
                const row = name => document.querySelector(`main .chatFoldersChat[data-chat-name="${name}"]`);
                const summary = document.querySelector('main .chatFoldersSummary');
                const left = (node, query) => Math.round(node.querySelector(query).getBoundingClientRect().left);
                const box = document.querySelector('main .chatFoldersFamily.open > .chatFoldersBranchBody');
                const solo = row('Solo 1');
                return {
                    backgrounds: [getComputedStyle(solo).backgroundColor, getComputedStyle(summary).backgroundColor],
                    symbols: [left(solo, '.chatFoldersSymbolButton'), left(summary, '.chatFoldersSymbolButton')],
                    titles: [left(solo, '.chatFoldersChatLink'), left(summary, 'strong')],
                    weights: [getComputedStyle(solo.querySelector('.chatFoldersChatLink')).fontWeight, getComputedStyle(row('Alternate').querySelector('.chatFoldersChatLink')).fontWeight],
                    columns: ['lore', 'fork', 'messages', 'date'].map(id => [solo, summary, row('Main'), row('Nested')].map(node => Math.round(node.querySelector(`[data-cf-column="${id}"]`).getBoundingClientRect().left))),
                    border: getComputedStyle(box).borderTopWidth,
                };
            });
            assert.equal(look.backgrounds[0], look.backgrounds[1]);
            assert.equal(look.symbols[0], look.symbols[1]);
            assert.equal(look.titles[0], look.titles[1]);
            assert.deepEqual(look.weights, ['700', '400']);
            for (const lefts of look.columns) assert.ok(Math.max(...lefts) - Math.min(...lefts) <= 1, String(lefts));
            assert.equal(look.border, '2px');
            if (process.env.CF_SHOT) {
                await page.addStyleTag({ content: ':root { --SmartThemeBodyColor: #dcc; --SmartThemeBorderColor: #46547a; --cobalt30a: #2a4a9a55; --white30a: #ffffff30 } body { background: #1b2136; color: #dcc } .fa-chevron-right::after { content: "›" }' });
                await page.evaluate(() => { document.querySelector('main .chatFoldersCurrent').scrollIntoView({ block: 'center' }); });
                await page.screenshot({ path: process.env.CF_SHOT });
            }
        });
        await t.test('renaming in the main list focuses the saved name once without opening the chat', async () => {
            await page.reload();
            let nameReads = 0;
            await page.route('**/api/characters/chats', route => route.fulfill({
                json: [{ file_id: 'Last opened' }, { file_id: nameReads++ ? 'Solo 15' : 'Before' }],
            }));
            await page.route('**/api/chats/recent', route => route.fulfill({ json: [] }));
            await page.evaluate(async () => {
                localStorage.clear();
                const { renderInto, buildFolders, characters, trackChat, revealLastChat, settings } = await import('/index.js');
                const main = document.querySelector('main');
                const scroller = document.createElement('div');
                scroller.style.cssText = 'height: 320px; overflow-y: scroll';
                main.replaceWith(scroller);
                scroller.append(main);
                const names = Array.from({ length: 30 }, (_, i) => 'Solo ' + i);
                names[0] = 'Last opened';
                names[15] = 'Before';
                settings().chatSort = 'name-asc'; // The renamed row moves out of the initial viewport.
                window.testChat = names[0];
                trackChat();
                window.testChat = undefined;
                trackChat();
                window.openWelcomeScreen = () => {
                    const rows = names.map((name, i) => ({ file_name: name + '.jsonl', avatar: 'Test.png', last_mes: 100 - i }));
                    renderInto(main, buildFolders(rows, { characters }));
                    revealLastChat(main);
                };
                window.POPUP_TYPE = {};
                window.callGenericPopup = () => 'Solo 15?';
                window.renameGroupOrCharacterChat = () => { names[15] = 'Solo 15'; };
                window.toastr = { success() {}, error(message) { throw new Error(message); } };
                window.openWelcomeScreen();
            });
            await chat('Before').locator('.fa-pen').click();
            await chat('Solo 15').waitFor();
            const selection = () => page.locator('main').evaluate(main => {
                const row = main.querySelector('.chatFoldersCurrent');
                const at = row.getBoundingClientRect(), view = main.parentElement.getBoundingClientRect();
                return { name: row.dataset.chatName, focused: document.activeElement === row,
                    centered: Math.abs(at.top + at.height / 2 - view.top - view.height / 2) <= 1 };
            });
            assert.deepEqual(await selection(), { name: 'Solo 15', focused: true, centered: true });
            assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('SillyTavern-ChatFolders.lastChat')).name), 'Last opened');
            await page.evaluate(() => {
                document.querySelector('main').parentElement.scrollTop = 0;
                window.openWelcomeScreen();
            });
            assert.deepEqual(await selection(), { name: 'Solo 15', focused: false, centered: false });
            await page.evaluate(async () => {
                const { trackChat } = await import('/index.js');
                window.testChat = 'Solo 10';
                trackChat();
                window.testChat = undefined;
                trackChat();
                window.openWelcomeScreen();
            });
            assert.equal((await selection()).name, 'Solo 10');
        });
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
});
