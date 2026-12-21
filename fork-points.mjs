// Only look for a split after ST has identified the direct parent via main_chat.
// The metadata header is not a message. A headerless group starts at index 0 too.
export function messagesOf(data) {
    if (!Array.isArray(data)) return [];
    const first = data[0];
    return first && !Object.hasOwn(first, 'mes') && (Object.hasOwn(first, 'chat_metadata')
        || Object.hasOwn(first, 'user_name') || Object.hasOwn(first, 'character_name')) ? data.slice(1) : data;
}

export function recordedForks(messages) {
    const links = new Map();
    messages.forEach((message, index) => {
        const { branches, bookmark_link } = message?.extra ?? {};
        for (const link of [bookmark_link, ...(Array.isArray(branches) ? branches : [])]) {
            if (typeof link !== 'string' || !link) continue;
            const name = link.replace(/\.jsonl$/i, '');
            // A link on two different messages cannot identify a unique fork.
            if (!links.has(name)) links.set(name, { index, estimated: false });
            else if (links.get(name)?.index !== index) links.set(name, null);
        }
    });
    return links;
}

const text = value => typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : null;

// Branches made from a selected swipe can differ on the fork message itself.
// Edits or truncation can also change the shared history, so never call this exact.
export function estimateFork(parent, child) {
    let shared = 0;
    while (shared < Math.min(parent.length, child.length)) {
        const a = parent[shared], b = child[shared];
        if (!a || !b || !!a.is_user !== !!b.is_user || !!a.is_system !== !!b.is_system) break;
        const left = text(a.mes), right = text(b.mes);
        if (left == null || right == null) break;
        if (left !== right) {
            if (Array.isArray(a.swipes) && a.swipes.some(swipe => text(swipe) === right)) shared++;
            break;
        }
        shared++;
    }
    return shared ? { index: shared - 1, estimated: true } : null;
}

// Limit simultaneous reads on large lists. Share overlapping requests for
// nested parents, then release all message content. Only the result lives on
// the chat object for this rendering of the list.
export function createForkLoader(read, limit = 3) {
    const pending = new WeakMap();
    // An expanded nested chat is both someone's child and someone else's
    // parent. Reuse its read for that second comparison in the same batch.
    const nested = new Map();
    const queue = [];
    let running = 0;

    function messages(folder, chat) {
        if (nested.has(chat)) return nested.get(chat);
        if (!pending.has(chat)) {
            const request = Promise.resolve().then(() => read(folder, chat)).then(messagesOf)
                .catch(() => []).finally(() => pending.delete(chat));
            pending.set(chat, request);
            if (chat.mainChat && chat.children.length) {
                if (nested.size === limit) nested.delete(nested.keys().next().value);
                nested.set(chat, request);
            }
        }
        return pending.get(chat);
    }

    async function resolve(folder, parent, active, update) {
        const unresolved = parent.children.filter(chat => chat.fork === undefined);
        if (!unresolved.length || !active()) return;
        const history = await messages(folder, parent);
        const links = recordedForks(history);
        for (const chat of unresolved) {
            if (!active()) return;
            if (links.has(chat.name)) chat.fork = links.get(chat.name);
            else if (history.length) chat.fork = estimateFork(history, await messages(folder, chat));
            else chat.fork = null;
            if (active()) update(chat);
        }
    }

    function next() {
        if (running >= limit || !queue.length) return;
        running++;
        queue.shift()().finally(() => {
            running--;
            if (!running && !queue.length) nested.clear();
            next();
        });
    }

    return (folder, parent, active, update) => new Promise((done, fail) => {
        queue.push(() => resolve(folder, parent, active, update).then(done, fail));
        next();
    });
}
