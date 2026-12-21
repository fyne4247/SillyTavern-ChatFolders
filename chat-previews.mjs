import { messagesOf } from './fork-points.mjs';

function excerpt(message, index) {
    const role = message.is_system ? 'System' : message.is_user ? 'User' : 'AI';
    const body = String(message.mes ?? '').trim() || '(No text)';
    return role + ' #' + index + '\n' + (body.length > 450 ? body.slice(0, 449) + '…' : body);
}

export function lastTurns(messages) {
    const turns = new Map();
    for (let i = messages.length - 1; i >= 0 && turns.size < 2; i--) {
        const message = messages[i];
        if (!message || message.is_system) continue;
        const user = !!message.is_user;
        if (!turns.has(user)) turns.set(user, excerpt(message, i));
    }
    return turns.size ? [...turns.values()].reverse() : ['No user or AI messages yet.'];
}

export function firstDifference(parent, child) {
    const text = message => message?.mes?.replace(/\r\n?/g, '\n');
    for (let i = 0; i < child.length; i++) {
        const a = parent[i], b = child[i];
        if (!a || !!a.is_user !== !!b.is_user || !!a.is_system !== !!b.is_system || text(a) !== text(b)) {
            return excerpt(b, i);
        }
    }
    return 'No different message in this branch yet.';
}

let dismiss;
export function attachPreview(target, read, parentRead) {
    target.title = ''; // Suppress the enclosing row’s native tooltip.
    if (!parentRead) {
        target.tabIndex = 0;
        target.setAttribute('aria-label', target.textContent.trim() + ' messages');
    }
    let close;
    function show() {
        if (close) return;
        dismiss?.();
        const tip = document.createElement('div');
        tip.className = 'chatFoldersPreview';
        tip.id = 'chatFoldersPreview';
        tip.setAttribute('role', 'tooltip');
        const hide = () => {
            clearTimeout(timer);
            tip.remove();
            target.removeAttribute('aria-describedby');
            document.removeEventListener('scroll', hide, true);
            document.removeEventListener('keydown', escape, true);
            observer.disconnect();
            close = dismiss = null;
        };
        const escape = event => { if (event.key === 'Escape') hide(); };
        const observer = new MutationObserver(() => { if (!target.isConnected) hide(); });
        close = dismiss = hide;
        document.addEventListener('scroll', hide, true);
        document.addEventListener('keydown', escape, true);
        function display(value) {
            if (close !== hide || !target.isConnected) return;
            const parts = parentRead ? [target.getAttribute('aria-label'), value] : [value].flat();
            tip.replaceChildren(...parts.map(text => {
                const part = document.createElement('div');
                part.textContent = text;
                return part;
            }));
            const box = target.getBoundingClientRect();
            tip.style.left = Math.max(8, Math.min(box.left, innerWidth - tip.offsetWidth - 8)) + 'px';
            const top = box.bottom + 8 + tip.offsetHeight <= innerHeight ? box.bottom + 8 : box.top - tip.offsetHeight - 8;
            tip.style.top = Math.max(8, top) + 'px';
        }
        const timer = setTimeout(async () => {
            if (!target.isConnected) return hide();
            observer.observe(document.body, { childList: true, subtree: true });
            document.body.append(tip);
            target.setAttribute('aria-describedby', tip.id);
            display('Loading…');
            try {
                const [child, parent] = await Promise.all([read(), parentRead?.()]);
                if (!Array.isArray(child) || (parentRead && !Array.isArray(parent))) throw new Error();
                display(parentRead ? firstDifference(messagesOf(parent), messagesOf(child)) : lastTurns(messagesOf(child)));
            } catch {
                display('Could not load the preview.');
            }
        }, 320);
    }
    target.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
    target.addEventListener('focus', () => { if (target.matches(':focus-visible')) show(); });
    for (const event of ['pointerleave', 'blur', 'click']) target.addEventListener(event, () => close?.());
}
