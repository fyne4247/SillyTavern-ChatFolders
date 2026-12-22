// One date at several lengths. Each cell holds all of them, and style.css shows
// the longest that fits the column, so dates adapt while a divider is dragged.
const FORMATS = {
    full: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
    medium: { year: 'numeric', month: 'short', day: 'numeric' },
    numeric: { year: 'numeric', month: '2-digit', day: '2-digit' },
    compact: { month: '2-digit', day: '2-digit' },
};

export function dateFormats(ms, now = Date.now(), locale = undefined) {
    const date = new Date(ms);
    // Without a year, a chat from last December would look like this December's.
    const older = date.getFullYear() !== new Date(now).getFullYear();
    return Object.entries(FORMATS).map(([size, options]) => [size, date.toLocaleDateString(locale,
        size === 'compact' && older ? { ...options, year: '2-digit' } : options)]);
}

export function dateCell(ms) {
    const cell = document.createElement('small');
    cell.className = 'chatFoldersDate';
    if (!ms) return cell;
    cell.title = new Date(ms).toLocaleString();
    for (const [size, text] of dateFormats(ms)) {
        const span = document.createElement('span');
        span.dataset.cfDate = size;
        span.textContent = text;
        cell.append(span);
    }
    return cell;
}
