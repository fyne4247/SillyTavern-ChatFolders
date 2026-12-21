import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchTitle, buildFolders, sortChatSiblings } from './grouping.js';
import { assignSymbols, createBranchSymbols } from './branch-symbols.mjs';
import { createForkLoader, estimateFork, messagesOf, recordedForks } from './fork-points.mjs';
import { icons } from './vendor/lucide/icons.mjs';

const character = { name: 'Example', avatar: 'Example.png' };
const row = (name, count, ms, parent, book = '') => ({
    file_name: name + '.jsonl', avatar: character.avatar, last_mes: ms, chat_items: count,
    chat_metadata: { main_chat: parent, world_info: book },
});
function families() {
    return buildFolders([
        row('Original', 77, 80, '', 'Parent book'),
        row('Side story', 89, 102, 'Original.jsonl'),
        row('Nested', 45, 130, 'Side story'),
        row('Another fork', 17, 105, 'Original'),
        row('Earlier', 63, 101),
        row('Alternate', 51, 99, 'Earlier'),
        row('Other', 23, 95, 'Earlier'),
        row('Greeting', 9, 90, 'Earlier'),
    ], { characters: [character] })[0];
}

test('summary counts all descendants, sums complete chat lengths and uses newest activity at any depth', () => {
    const folder = families();
    assert.deepEqual([folder.count, folder.messages, folder.lastMs], [8, 374, 130]);
    const roots = sortChatSiblings(folder.chats, 'recent', true);
    assert.deepEqual(roots.map(chat => chat.summary), [
        { name: 'Original', branches: 3, count: 228, ms: 130 },
        { name: 'Earlier', branches: 3, count: 146, ms: 101 },
    ]);
    assert.equal(roots[0].children.find(c => c.name === 'Side story').summary, undefined);
    assert.equal(roots[0].lorebook, 'Parent book');
    assert.equal(roots[0].count, 77);
    assert.equal(roots[0].ms, 80);
    assert.equal(roots[0].summary.lorebook, undefined);
    assert.equal(sortChatSiblings(folder.chats, 'recent')[0].name, 'Earlier', 'pinned uses real dates');
});

test('root sorting compares a whole family to individual chats without changing the tree', () => {
    const roots = [...families().chats, { name: 'Standalone', count: 170, ms: 120, lorebook: 'A', children: [] }];
    const sorted = mode => sortChatSiblings(roots, mode, true).map(c => c.name);
    assert.deepEqual(sorted('messages-desc'), ['Original', 'Standalone', 'Earlier']);
    assert.deepEqual(sorted('oldest'), ['Earlier', 'Standalone', 'Original']);
    assert.deepEqual(sorted('lore-desc'), ['Standalone', 'Earlier', 'Original']);
    assert.deepEqual(sorted('fork-desc'), sorted('recent'));
    assert.deepEqual(roots.map(c => c.name), ['Earlier', 'Original', 'Standalone']);
});

test('sorting fork references compares numbers, preserves original subtrees and keeps unknowns last', () => {
    const children = [{ name: 'Z', fork: null }, { name: 'X', fork: { index: 0 } },
        { name: 'Y', fork: { index: 11, estimated: true }, children: [{}] }, { name: 'W', fork: { index: 2 } }];
    assert.deepEqual(sortChatSiblings(children, 'fork-asc').map(c => c.name), ['X', 'W', 'Y', 'Z']);
    assert.deepEqual(sortChatSiblings(children, 'fork-desc').map(c => c.name), ['Y', 'W', 'X', 'Z']);
    assert.equal(sortChatSiblings(children, 'fork-desc')[0], children[2]);
});

test('group and character files with the same name stay separate and broken links remain usable', () => {
    const folders = buildFolders([row('A', 9, 5), row('B', 2, 3, 'Missing'), row('C', 5, 2, 'D'), row('D', 8, 1, 'C'),
        { ...row('A', 2, 1), group: '1' }, { ...row('B', 5, 2, 'A'), group: '1' }],
    { characters: [character], groups: [{ name: 'Team', id: 1 }] });
    assert.equal(folders[0].chats.length, 4);
    assert.ok(folders[0].chats.every(c => !c.summary));
    assert.deepEqual(folders[1].chats[0].summary, { name: 'A', count: 7, ms: 2, branches: 1 });
});

test('short labels only apply to generated names with a matching character and full timestamp', () => {
    const title = 'Example - 2026-12-20@18h05m02s213ms';
    assert.equal(branchTitle('Example', title, true), 'Original');
    assert.equal(branchTitle('Example', title), '2026-12-20 18:05:02');
    assert.equal(branchTitle('Example', title + ' - Branch #12'), 'Branch #12');
    assert.equal(branchTitle('Example', 'Branch #3 - ' + title), 'Branch #3');
    for (const name of ['My story', '2026-12-20', 'Example - 2026-12-20@18h', title + ' extra', 'Story - Branch #4']) {
        assert.equal(branchTitle('Example', name, true), name);
    }
    assert.equal(branchTitle('Other', title, true), title);
});

const line = (mes, extra = {}, is_user = false) => ({ mes, extra, is_user });
const messages = Array.from({ length: 20 }, (_, index) => line('Message ' + index));

test('header rows do not count toward ST message indexes, including a fork from the greeting', () => {
    const chat = [line('Hello', { bookmark_link: 'Greet.jsonl' }), line('Next', { branches: ['Fork'] })];
    for (const data of [chat, [{ chat_metadata: {} }, ...chat], [{ user_name: 'Me' }, ...chat]]) {
        const links = recordedForks(messagesOf(data));
        assert.deepEqual(links.get('Greet'), { index: 0, estimated: false });
        assert.deepEqual(links.get('Fork'), { index: 1, estimated: false });
    }
    assert.deepEqual(messagesOf(null), []);
    assert.equal(recordedForks([chat[0], chat[0]]).get('Greet'), null);
    assert.equal(recordedForks([null, line('X', { branches: 'invalid' })]).size, 0);
});

test('shared history estimates the last common ST index and never matches a later accidental repeat', () => {
    assert.deepEqual(estimateFork(messages, messages.slice(0, 16)), { index: 15, estimated: true });
    assert.deepEqual(estimateFork(messages, [...messages.slice(0, 16), line('Changed'), ...messages.slice(17)]), { index: 15, estimated: true });
    assert.deepEqual(estimateFork([line('A\nB')], [line('A\r\nB')]), { index: 0, estimated: true });
    assert.equal(estimateFork([line('Same')], [line('Same', {}, true)]), null);
    assert.equal(estimateFork([line('A')], [line('B')]), null);
    assert.equal(estimateFork([{}], [{}]), null);
    assert.equal(estimateFork(messages, []), null);
    const parent = [line('Hello'), { mes: 'A', swipes: ['A', 'B'] }, line('After')];
    assert.deepEqual(estimateFork(parent, [line('Hello'), line('B'), line('After')]), { index: 1, estimated: true });
});

test('lazy reader prefers direct links, reads missing children only, and caches no bodies on the tree', async () => {
    const parent = { name: 'Root', children: ['Linked', 'Inferred', 'Missing'].map(name => ({ name })) };
    const log = [];
    const lookup = createForkLoader(async (_folder, chat) => {
        log.push(chat.name);
        if (chat.name === 'Root') return [{ chat_metadata: {} }, ...messages, line('End', { branches: ['Linked'] })];
        if (chat.name === 'Inferred') return messages.slice(0, 16);
        return []; // A successful read without any shared messages.
    });
    const run = active => lookup({}, parent, () => active, () => {});
    await run(false);
    assert.deepEqual(log, []);
    await run(true);
    await run(true);
    assert.deepEqual(log, ['Root', 'Inferred', 'Missing']);
    assert.deepEqual(parent.children.map(c => c.fork), [{ index: 20, estimated: false }, { index: 15, estimated: true }, null]);
    assert.doesNotMatch(JSON.stringify(parent), /Message|Hello/);
});

test('a parent read failure retries on the next view and still prefers the recorded fork', async () => {
    const child = { name: 'Linked' };
    const parent = { name: 'Root', children: [child] };
    let reads = 0;
    const lookup = createForkLoader(async (_folder, chat) => {
        assert.equal(chat, parent);
        if (++reads === 1) throw new Error('Timeout');
        return [line('Hello', { branches: ['Linked'] })];
    });
    const run = () => lookup({}, parent, () => true, () => {});
    await run();
    assert.equal(child.fork, undefined);
    assert.equal(child.forkReadFailed, true);
    await run();
    await run();
    assert.equal(reads, 2);
    assert.deepEqual(child.fork, { index: 0, estimated: false });
    assert.ok(!child.forkReadFailed);
});

test('a failed child read leaves known and genuinely unknown sibling results cached', async () => {
    const [known, missing, retry] = ['Known', 'Unknown', 'Retry'].map(name => ({ name }));
    const parent = { name: 'Root', children: [known, missing, retry] };
    const log = [];
    let recovered = false;
    const lookup = createForkLoader(async (_folder, chat) => {
        log.push(chat.name);
        if (chat === parent) return messages;
        if (chat === known) return messages.slice(0, 2);
        if (chat === missing) return [line('Different')];
        if (!recovered) throw new Error('Temporarily unavailable');
        return messages.slice(0, 4);
    });
    const run = () => lookup({}, parent, () => true, () => {});
    await run();
    assert.equal(missing.fork, null);
    assert.equal(retry.fork, undefined);
    assert.equal(retry.forkReadFailed, true);
    recovered = true;
    await run();
    await run();
    assert.deepEqual(log, ['Root', 'Known', 'Unknown', 'Retry', 'Root', 'Retry']);
    assert.deepEqual(retry.fork, { index: 3, estimated: true });
    assert.ok(!retry.forkReadFailed);
    assert.doesNotMatch(JSON.stringify(parent), /Message|Different/);
});

test('a malformed nested read is released even while another lookup is queued', async () => {
    const nested = { name: 'Nested', mainChat: 'Root', children: [{ name: 'Leaf' }] };
    const root = { name: 'Root', children: [nested] };
    let nestedReads = 0;
    const lookup = createForkLoader(async (_folder, chat) => {
        if (chat === nested && ++nestedReads === 1) return { error: true };
        return messages;
    }, 1);
    const run = parent => lookup({}, parent, () => true, () => {});
    await Promise.all([run(root), run(nested)]);
    assert.equal(nestedReads, 2);
    assert.equal(nested.fork, undefined);
    assert.deepEqual(nested.children[0].fork, { index: 19, estimated: true });
});

test('fork requests are bounded and closing a family skips remaining reads', async () => {
    let running = 0, peak = 0, calls = 0, open = true;
    const lookup = createForkLoader(async () => {
        peak = Math.max(peak, ++running);
        calls++;
        await new Promise(done => setTimeout(done, 2));
        open = false;
        running--;
        return messages;
    }, 2);
    await Promise.all(Array.from({ length: 12 }, () => lookup({}, { children: [{ name: 'A' }] }, () => open, () => {})));
    assert.equal(peak, 2);
    assert.equal(calls, 2);
});

test('a nested source is read once in an active batch and its history is released afterwards', async () => {
    const child = { name: 'Child', mainChat: 'Root', children: [{ name: 'Grandchild' }] };
    const root = { name: 'Root', children: [child] };
    const log = [];
    const lookup = createForkLoader(async (_folder, chat) => {
        log.push(chat.name);
        return messages;
    }, 1);
    const run = chat => lookup({}, chat, () => true, () => {});
    await Promise.all([run(child), run(root)]);
    assert.deepEqual(log, ['Child', 'Grandchild', 'Root']);
    delete child.fork;
    await run(root);
    assert.deepEqual(log.slice(3), ['Root', 'Child']);
});

const parent = (name, integrity) => ({ name, integrity, children: [{ name: name + ' fork', children: [] }] });
test('symbols are unique within a folder and stay with their parents across sorting, adding and renaming', () => {
    const a = parent('A', 'id-a'), b = parent('B'), c = parent('C');
    b.children.push(c);
    const chosen = assignSymbols([a, b], { 'name:B': 'heart' });
    assert.equal(chosen['name:B'], 'heart');
    assert.equal(new Set(Object.values(chosen)).size, 3);
    a.name = 'Renamed';
    const newChoices = assignSymbols([parent('New'), b, a], JSON.parse(JSON.stringify(chosen)));
    for (const chat of [a, b, c]) assert.equal(newChoices[chat.symbolKey], chosen[chat.symbolKey]);
    assert.equal(new Set(Object.values(newChoices)).size, 4);
});

test('symbol preferences survive a legacy rename and malformed choices cannot inject icon markup', () => {
    const prefs = { branchSymbols: { 'c:Example.png': { 'name:Old': 'diamond' } } };
    let saves = 0;
    const controller = createBranchSymbols(() => prefs, () => saves++);
    const folder = { key: 'c:Example.png', chats: [parent('New')] };
    controller.rename(folder.key, 'Old', 'New');
    controller.prepare(folder);
    assert.equal(prefs.branchSymbols[folder.key]['name:New'], 'diamond');
    assert.equal(saves, 1);
    const saved = { 'name:A': '<script>', 'name:B': 'star', 'name:C': 'star' };
    const chosen = assignSymbols([parent('A', 'unsafe-duplicate'), parent('B', 'unsafe-duplicate'), parent('C')], saved);
    assert.equal(new Set(Object.values(chosen)).size, 3);
    assert.ok(Object.values(chosen).every(id => Object.hasOwn(icons, id)));
});

test('unbranched chats get their own symbol, keep it when they branch, and never displace a parent', () => {
    const single = (name, integrity) => ({ name, integrity, children: [] });
    const a = parent('A', 'id-a'), solo = single('Solo', 'id-solo');
    const chosen = assignSymbols([solo, a], { 'id:id-a': 'heart' });
    assert.equal(chosen['id:id-a'], 'heart');
    assert.ok(Object.hasOwn(icons, chosen['id:id-solo']));
    assert.notEqual(chosen['id:id-solo'], 'heart');
    assert.deepEqual(assignSymbols([a, solo], chosen), chosen);
    solo.children.push(single('Solo fork'));
    assert.equal(assignSymbols([a, solo], chosen)['id:id-solo'], chosen['id:id-solo']);
    // A copy sharing a parent's id must not change the parent's saved key.
    assert.equal(assignSymbols([a, single('Copy', 'id-a')], chosen)['id:id-a'], 'heart');
    const many = assignSymbols([...Array.from({ length: 80 }, (_, i) => single(String(i))), parent('P')]);
    const { 'name:P': symbol, ...others } = many;
    assert.ok(Object.values(others).every(id => Object.hasOwn(icons, id)));
    assert.equal(typeof symbol, 'string');
});

test('large folders keep distinct references after all single symbols are taken', () => {
    const chats = Array.from({ length: 110 }, (_, i) => parent(String(i)));
    const choices = assignSymbols(chats);
    assert.equal(new Set(Object.values(choices)).size, chats.length);
    assert.deepEqual(assignSymbols([...chats].reverse(), choices), choices);
});
