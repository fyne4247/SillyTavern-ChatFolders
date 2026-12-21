import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstDifference, lastTurns } from './chat-previews.mjs';

test('latest turn for each speaker preserves order and skips system messages', () => {
    const messages = [{ mes: 'Hello' }, { mes: 'Reply' }, { mes: 'Hi', is_user: true }, { is_system: true, mes: 'Hidden' }];
    assert.deepEqual(lastTurns(messages), ['AI #1\nReply', 'User #2\nHi']);
    assert.deepEqual(lastTurns(messages.slice(0, 1)), ['AI #0\nHello']);
    assert.match(lastTurns([])[0], /No user/);
});

test('fork preview handles swipes, continuation, line endings and identical prefixes', () => {
    const parent = [{ mes: 'A\r\nB', swipes: ['C'] }];
    const child = [{ mes: 'A\nB' }];
    assert.equal(firstDifference(parent, [{ mes: 'C' }]), 'AI #0\nC');
    assert.match(firstDifference(parent, child), /No different/);
    assert.equal(firstDifference(parent, [...child, { mes: 'Hi', is_user: true }]), 'User #1\nHi');
    assert.match(firstDifference(parent, []), /No different/);
});
