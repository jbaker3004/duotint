// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Test doubles for GSettings, GLib timers and the renderer.

const SCHEMA_DEFAULTS = {
    'enabled': false,
    'linked': true,
    'linked-warmth': 6500,
    'linked-brightness': 1.0,
    'screens': '{}',
    'active-preset': 'custom',
    'warmth-min': 1000,
    'brightness-floor': 0.2,
    'fade-seconds': 20,
    'debug-outlines': false,
    'effect-strategy': 'auto',
    'presets': '{"day":{"warmth":6500,"brightness":1.0},"evening":{"warmth":3400,"brightness":0.9},"night":{"warmth":2300,"brightness":0.7}}',
    'show-indicator': true,
    'schedule-enabled': false,
    'schedule': '[{"preset":"day","time":"07:00"},{"preset":"evening","time":"19:00"},{"preset":"night","time":"22:30"}]',
};

export class FakeSettings {
    constructor(values = {}) {
        this.values = {...SCHEMA_DEFAULTS, ...values};
        this.writes = [];
        this._handlers = new Map();
        this._nextId = 1;
        this._delayed = null;
    }

    get_boolean(k) { return this.values[k]; }
    get_int(k) { return this.values[k]; }
    get_double(k) { return this.values[k]; }
    get_string(k) { return this.values[k]; }

    set_boolean(k, v) { this._set(k, v); }
    set_int(k, v) { this._set(k, v); }
    set_double(k, v) { this._set(k, v); }
    set_string(k, v) { this._set(k, v); }

    delay() { this._delayed = []; }
    apply() {
        const changed = this._delayed ?? [];
        this._delayed = null;
        for (const k of changed)
            this._emit(k);
    }

    /** Like `gsettings set` from a terminal: write and notify. */
    external(k, v) {
        this.values[k] = v;
        this._emit(k);
    }

    connect(signal, fn) {
        const id = this._nextId++;
        this._handlers.set(id, fn);
        return id;
    }

    disconnect(id) { this._handlers.delete(id); }

    get handlerCount() { return this._handlers.size; }

    _set(k, v) {
        this.values[k] = v;
        this.writes.push([k, v]);
        if (this._delayed)
            this._delayed.push(k);
        else
            this._emit(k);
    }

    _emit(k) {
        for (const fn of [...this._handlers.values()])
            fn(this, k);
    }
}

export class FakeTimers {
    constructor() {
        this.now = 0;
        this._nextId = 1;
        this._pending = new Map();
    }

    add(ms, fn) {
        const id = this._nextId++;
        this._pending.set(id, {at: this.now + ms, ms, fn});
        return id;
    }

    remove(id) { this._pending.delete(id); }

    /** Advance time in small steps, firing due callbacks; repeating timers re-arm. */
    advance(ms, step = 10) {
        const end = this.now + ms;
        while (this.now < end) {
            this.now = Math.min(end, this.now + step);
            for (const [id, t] of [...this._pending]) {
                if (!this._pending.has(id) || t.at > this.now)
                    continue;
                const again = t.fn();
                if (again && this._pending.has(id))
                    t.at = this.now + t.ms;
                else
                    this._pending.delete(id);
            }
        }
    }

    get count() { return this._pending.size; }
}

export class FakeRenderer {
    constructor() {
        this.attached = false;
        this.attachCount = 0;
        this.detachCount = 0;
        this.frames = [];
        this.debug = false;
    }

    attach() { this.attached = true; this.attachCount++; }
    detach() { this.attached = false; this.detachCount++; }
    setScreens(list) { this.frames.push(list); }
    setDebug(on) { this.debug = on; }
    get last() { return this.frames[this.frames.length - 1]; }
}
