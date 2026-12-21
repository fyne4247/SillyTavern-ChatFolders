import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const playwrightPath = process.env.CF_PLAYWRIGHT_MODULE;
const chromePath = process.env.CF_CHROME_PATH;
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');

// Render the extension with its real modules and synthetic ST inputs. All HTTP
// requests are intercepted, including module imports and the read-only chat API.
test('branch families work with the column controls, sorting, keyboard and pins', { skip: !playwrightPath || !chromePath }, async () => {
    const { chromium } = await import(pathToFileURL(playwrightPath).href);
    const browser = await chromium.launch({ executablePath: chromePath, headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1170, height: 940 } });
        page.setDefaultTimeout(5000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        const source = read('index.js').split('(function init()')[0].replace(/^import \{[^}]*\} from '\.\.\/[^']+';/gm, '');
        const stub = `
            const extension_settings = { chatFolders: { enabled: true } };
            const characters = [{ name: 'Test', avatar: 'Test.png' }];
            const getRequestHeaders = () => ({ 'Content-Type': 'application/json' });
            const getCurrentChatId = () => null, getThumbnailUrl = () => 'data:,';
            const saveSettingsDebounced = () => {}, world_info = {}, world_names = ['Book'];
            const accountStorage = localStorage;
            export { settings, renderInto, buildFolders, characters };
        `;
        const messages = Array.from({ length: 25 }, (_, i) => ({ mes: 'Message ' + i }));
        const parent = structuredClone(messages);
        parent[0].extra = { bookmark_link: 'Greeting' };
        parent[15].extra = { branches: ['Alternate'] };
        const data = { Main: parent, Alternate: messages, Nested: messages.slice(0, 13) };
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            const send = (body, contentType = 'text/javascript') => route.fulfill({ body, contentType });
            if (url.pathname === '/') return send(`<style>
                :root { --mainFontSize: 16px; --SmartThemeQuoteColor: gold; --SmartThemeBorderColor: grey; }
                body { font-family: sans-serif; }
                ${read('style.css')}
            </style><main class="chatfolders-root"></main>`, 'text/html');
            if (url.pathname === '/index.js') return send(stub + source);
            if (url.pathname === '/api/chats/get') {
                const name = request.postDataJSON().file_name;
                reads.push(name);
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
        await chat('Main').locator('.chatFoldersPinAction').click();
        await page.locator('.chatFoldersPinned .chatFoldersHeader').click();
        assert.equal((await page.locator('.chatFoldersPinned .chatFoldersChat .chatFoldersCount').textContent()).trim(), '25');
        assert.equal(await page.locator('.chatFoldersPinned .chatFoldersSummary').count(), 0);
        await toggle.press('Enter');
        assert.equal(await chat('Main').isVisible(), false);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
});
