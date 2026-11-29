// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Debounced writes: live slider drags write GSettings
// only after the drag pauses, so dconf is not written hundreds of times a
// second. One pending write per key; a new call for the same key replaces it.
//
// Timers are injectable so tests can run outside GNOME Shell.

import {glibTimers} from './timers.js';

export class Debouncer {
    /**
     * @param {number} delayMs
     * @param {{add: function(number, function): number, remove: function(number)}} timers
     */
    constructor(delayMs = 250, timers = glibTimers) {
        this._delayMs = delayMs;
        this._timers = timers;
        this._pending = new Map(); // key -> {id, fn}
    }

    /** Runs fn after delayMs, unless schedule() is called again for the same key first. */
    schedule(key, fn) {
        const old = this._pending.get(key);
        if (old)
            this._timers.remove(old.id);
        const id = this._timers.add(this._delayMs, () => {
            this._pending.delete(key);
            fn();
        });
        this._pending.set(key, {id, fn});
    }

    /** Runs every pending write now. */
    flush() {
        const pending = [...this._pending.values()];
        this._pending.clear();
        for (const {id, fn} of pending) {
            this._timers.remove(id);
            fn();
        }
    }

    /** Drops every pending write. */
    cancel() {
        for (const {id} of this._pending.values())
            this._timers.remove(id);
        this._pending.clear();
    }

    get pending() {
        return this._pending.size;
    }
}
