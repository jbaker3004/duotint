// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assertEqual} from './lib.js';
import {Debouncer} from '../lib/debounce.js';

// Fake timer: nothing runs until tick() fires due callbacks.
function fakeTimers() {
    let now = 0, nextId = 1;
    const pending = new Map();
    return {
        add: (ms, fn) => {
            const id = nextId++;
            pending.set(id, {at: now + ms, fn});
            return id;
        },
        remove: id => pending.delete(id),
        tick(ms) {
            now += ms;
            for (const [id, t] of [...pending]) {
                if (t.at <= now) {
                    pending.delete(id);
                    t.fn();
                }
            }
        },
        get count() {
            return pending.size;
        },
    };
}

test('only the last value is written, 250 ms after the last call', () => {
    const timers = fakeTimers();
    const written = [];
    const d = new Debouncer(250, timers);
    d.schedule('linked-warmth', () => written.push(3000));
    timers.tick(100);
    d.schedule('linked-warmth', () => written.push(3100));
    timers.tick(200);
    assertEqual(written.length, 0, 'still dragging');
    timers.tick(50);
    assertEqual(JSON.stringify(written), '[3100]');
    assertEqual(timers.count, 0);
});

test('different keys are debounced separately', () => {
    const timers = fakeTimers();
    const written = [];
    const d = new Debouncer(250, timers);
    d.schedule('a', () => written.push('a'));
    d.schedule('b', () => written.push('b'));
    timers.tick(250);
    assertEqual(JSON.stringify(written.sort()), '["a","b"]');
});

test('flush writes pending values now and removes the timers', () => {
    const timers = fakeTimers();
    const written = [];
    const d = new Debouncer(250, timers);
    d.schedule('a', () => written.push('a'));
    d.flush();
    assertEqual(JSON.stringify(written), '["a"]');
    assertEqual(timers.count, 0);
    timers.tick(1000);
    assertEqual(written.length, 1, 'not written twice');
});

test('cancel drops pending values and removes the timers', () => {
    const timers = fakeTimers();
    const written = [];
    const d = new Debouncer(250, timers);
    d.schedule('a', () => written.push('a'));
    d.cancel();
    timers.tick(1000);
    assertEqual(written.length, 0);
    assertEqual(timers.count, 0);
    assertEqual(d.pending, 0);
});
