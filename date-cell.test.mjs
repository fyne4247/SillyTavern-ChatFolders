import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateFormats } from './date-cell.mjs';

const now = new Date(2026, 11, 21, 12).getTime();

test('a date gets shorter in steps and follows the locale order', () => {
    assert.deepEqual(dateFormats(now, now, 'en-US'), [
        ['full', 'Monday, December 21, 2026'], ['medium', 'Dec 21, 2026'], ['numeric', '12/21/2026'], ['compact', '12/21'],
    ]);
    assert.equal(dateFormats(now, now, 'en-GB')[3][1], '21/12');
});

test('the shortest date keeps the year when it is not the current one', () => {
    assert.equal(dateFormats(new Date(2025, 11, 21, 12).getTime(), now, 'en-US')[3][1], '12/21/25');
});
