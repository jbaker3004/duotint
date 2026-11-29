// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// TintEngine: reads GSettings, works out what each screen should show,
// enforces the limits (the only place that clamps), fades in
// mireds, and drives the renderer (effect + attachment).
//
// No GNOME Shell imports: the renderer, timers and clock are passed in, so the
// engine can be unit tested with tests/fakes.js.
//
// Renderer interface: attach(), detach(), setScreens(list), setDebug(bool).

import {clampWarmth, clampBrightness, multipliers, NEUTRAL_K} from './color.js';
import {resolveTargets, withNewScreens, lerpTargets, targetsEqual} from './model.js';
import {readState, readLimits, writePatch, STATE_KEYS, LIMIT_KEYS} from './store.js';
import {glibTimers, glibClock} from './timers.js';

/** Fade length for changes that did not ask for one (terminal, hotplug, login). */
export const DEFAULT_TRANSITION_MS = 500;

/** About 30 updates a second. */
const FRAME_MS = 33;

/** How long a requestFade() waits for the settings change it was made for. */
const FADE_REQUEST_VALID_MS = 1000;

const isNeutral = t => t.warmth >= NEUTRAL_K - 0.5 && t.brightness >= 1 - 1e-4;

export class TintEngine {
    constructor({settings, renderer, logger, timers = glibTimers, clock = glibClock}) {
        this._settings = settings;
        this._renderer = renderer;
        this._logger = logger;
        this._timers = timers;
        this._clock = clock;

        this._state = null;
        this._limits = null;
        this._debug = false;
        this._connected = [];
        this._current = {};     // what is on screen now: id -> {warmth, brightness}
        this._target = null;    // where we are heading
        this._fade = null;      // {from, to, start, ms}
        this._fadeId = 0;
        this._fadeRequest = null;
        this._attached = false;
        this._settingsId = 0;
        this._destroyed = false;
    }

    start() {
        this._state = readState(this._settings);
        this._limits = readLimits(this._settings);
        this._debug = this._settings.get_boolean('debug-outlines');
        this._renderer.setDebug(this._debug);
        this._settingsId = this._settings.connect('changed', (_s, key) => this._onSettingChanged(key));
        this._retarget(DEFAULT_TRANSITION_MS);
    }

    /** Current settings snapshot (plus any preview). */
    get state() {
        return this._state;
    }

    /** Connected screens, as last given to setScreens(). */
    get screens() {
        return this._connected;
    }

    /**
     * Called by the monitor tracker whenever the screen list changes.
     *
     * @param {Array<{id, connector, x, y, width, height}>} connected
     */
    setScreens(connected) {
        if (this._destroyed)
            return;
        this._connected = connected;
        const {screens, added} = withNewScreens(this._state, connected);
        if (added)
            writePatch(this._settings, {screens}); // comes back through _onSettingChanged
        this._retarget(DEFAULT_TRANSITION_MS);
    }

    /**
     * Live slider drags: show a patch instantly, before it reaches GSettings.
     * When the debounced write arrives it equals the target, so it is a no-op.
     */
    preview(patch) {
        if (this._destroyed)
            return;
        this._state = {...this._state, ...patch};
        this._retarget(0);
    }

    /** The next settings change (within about a second) fades over this many seconds. */
    requestFade(seconds) {
        this._fadeRequest = {
            ms: Math.max(0, seconds) * 1000,
            until: this._clock.now() + FADE_REQUEST_VALID_MS,
        };
    }

    /** @returns {{signals: number, sources: number}} what was removed, for the log */
    destroy() {
        this._destroyed = true;
        let signals = 0, sources = 0;
        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
            signals++;
        }
        if (this._stopFade())
            sources++;
        if (this._attached) {
            this._renderer.detach();
            this._attached = false;
        }
        this._settings = null;
        this._renderer = null;
        return {signals, sources};
    }

    _onSettingChanged(key) {
        if (this._destroyed)
            return;
        if (key === 'debug-outlines') {
            this._debug = this._settings.get_boolean(key);
            this._renderer.setDebug(this._debug);
            if (this._debug) {
                this._attach();
                this._render();
            } else {
                this._settle();
            }
            return;
        }
        if (STATE_KEYS.includes(key) || LIMIT_KEYS.includes(key)) {
            this._state = readState(this._settings);
            this._limits = readLimits(this._settings);
            this._retarget(this._takeFadeRequest());
        }
    }

    _takeFadeRequest() {
        const req = this._fadeRequest;
        this._fadeRequest = null;
        if (req && this._clock.now() <= req.until)
            return req.ms;
        return DEFAULT_TRANSITION_MS;
    }

    _computeTargets() {
        const raw = resolveTargets(this._state, this._connected);
        const {warmthMin, brightnessFloor} = this._limits;
        const targets = {};
        for (const [id, t] of Object.entries(raw)) {
            targets[id] = {
                warmth: clampWarmth(t.warmth, warmthMin),
                brightness: clampBrightness(t.brightness, brightnessFloor),
            };
        }
        return targets;
    }

    _needsEffect(values) {
        return this._debug || Object.values(values).some(t => !isNeutral(t));
    }

    _retarget(ms) {
        const targets = this._computeTargets();
        if (this._target && targetsEqual(targets, this._target))
            return;
        this._target = targets;

        if (!this._attached && !this._needsEffect(targets) && !this._needsEffect(this._current)) {
            this._current = targets; // nothing to show, nothing to remove
            return;
        }
        this._attach();
        this._stopFade();

        if (ms <= 0) {
            this._current = targets;
            this._render();
            this._settle();
            return;
        }

        const from = {};
        for (const id of Object.keys(targets))
            from[id] = this._current[id] ?? {warmth: NEUTRAL_K, brightness: 1};
        this._fade = {from, to: targets, start: this._clock.now(), ms};
        this._fadeId = this._timers.add(FRAME_MS, () => this._tick());
    }

    _tick() {
        const {from, to, start, ms} = this._fade;
        const t = (this._clock.now() - start) / ms;
        this._current = lerpTargets(from, to, t);
        this._render();
        if (t < 1)
            return true;
        this._fadeId = 0;
        this._fade = null;
        this._settle();
        return false;
    }

    // Returns true if a running fade timer was removed.
    _stopFade() {
        this._fade = null;
        if (!this._fadeId)
            return false;
        this._timers.remove(this._fadeId);
        this._fadeId = 0;
        return true;
    }

    _attach() {
        if (this._attached)
            return;
        this._renderer.attach();
        this._attached = true;
    }

    // Detach once nothing needs drawing: off and faded out, fully neutral
    // (for example Day), and no debug outlines. Costs nothing while detached.
    _settle() {
        if (this._attached && !this._fade && !this._needsEffect(this._current)) {
            this._renderer.detach();
            this._attached = false;
        }
    }

    _render() {
        if (!this._attached)
            return;
        const list = [];
        for (const s of this._connected) {
            const v = this._current[s.id];
            if (!v)
                continue;
            list.push({
                x: s.x, y: s.y, width: s.width, height: s.height,
                rgb: multipliers(v.warmth, v.brightness),
            });
        }
        this._renderer.setScreens(list);
    }
}
