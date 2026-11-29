// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Controller: the one place the menu and the keyboard shortcuts go through to
// change anything. It applies the behaviour rules for each control (via the pure
// actions in lib/model.js) and writes GSettings, which TintEngine then
// follows. No GNOME Shell imports, so it is tested with tests/fakes.js.

import {
    applyPreset, turnOff, toggleEnabled, setSliderValue, setLinkedMode,
    nextPreset, stepWarmth, stepBrightness, parsePresets,
} from './model.js';
import {readLimits, writePatch} from './store.js';
import {Debouncer} from './debounce.js';

/** Live drags write GSettings only after a 250 ms pause. */
const WRITE_DELAY_MS = 250;

export class Controller {
    /**
     * @param {object} p
     * @param {Gio.Settings} p.settings
     * @param {TintEngine} p.engine
     * @param {function(): ?string} p.pointerScreenId - ID of the screen under the pointer
     * @param {Debouncer} [p.writes]
     */
    constructor({settings, engine, pointerScreenId, writes = new Debouncer(WRITE_DELAY_MS)}) {
        this._settings = settings;
        this._engine = engine;
        this._pointerScreenId = pointerScreenId;
        this._writes = writes;
    }

    get _state() {
        return this._engine.state;
    }

    /** Tile click: on/off, slider values kept. Uses the engine's short default fade. */
    toggle() {
        writePatch(this._settings, toggleEnabled(this._state));
    }

    /** Day / Evening / Night click: fades over fade-seconds. */
    applyPreset(name) {
        const presets = parsePresets(this._settings.get_string('presets'));
        const patch = applyPreset(this._state, name, presets);
        if (Object.keys(patch).length === 0)
            return;
        this._writes.cancel(); // a pending slider write must not undo the preset
        this._engine.requestFade(this._settings.get_int('fade-seconds'));
        writePatch(this._settings, patch);
    }

    /** Next-preset shortcut. @returns {string} the preset applied */
    nextPreset() {
        const name = nextPreset(this._state.activePreset);
        this.applyPreset(name);
        return name;
    }

    /** Off click: fades out over fade-seconds. */
    turnOff() {
        this._writes.cancel();
        this._engine.requestFade(this._settings.get_int('fade-seconds'));
        writePatch(this._settings, turnOff());
    }

    /** Link screens switch. */
    setLinked(linked) {
        this._writes.flush();
        writePatch(this._settings, setLinkedMode(this._state, linked, this._engine.screens));
    }

    /**
     * A slider moved (or a shortcut step): show it now, write it after a pause.
     *
     * @param {?string} id - screen ID, or null for the shared sliders
     * @param {'warmth'|'brightness'} field
     * @param {number} value
     */
    setValue(id, field, value) {
        // Whole Kelvin, as GSettings stores it, so the preview equals what is written.
        const v = field === 'warmth' ? Math.round(value) : value;
        const patch = setSliderValue(this._state, id, field, v);
        this._engine.preview(patch);
        this._writes.schedule('values', () => writePatch(this._settings, patch));
    }

    /**
     * Warmer/cooler/brighter/dimmer shortcut. Linked: both screens. Separate:
     * the screen under the pointer.
     *
     * @param {'warmth'|'brightness'} field
     * @param {number} direction - +1 warmer/brighter, -1 cooler/dimmer
     * @returns {{id: ?string, field: string, value: number}}
     */
    step(field, direction) {
        const state = this._state;
        let id = null;
        if (!state.linked) {
            const ids = this._engine.screens.map(s => s.id);
            const pointer = this._pointerScreenId();
            id = ids.includes(pointer) ? pointer : ids[0] ?? null;
        }
        const entry = id === null ? null : state.screens[id];
        const {warmthMin, brightnessFloor} = readLimits(this._settings);
        let value;
        if (field === 'warmth') {
            value = Math.round(stepWarmth(entry?.warmth ?? state.linkedWarmth, direction, warmthMin));
        } else {
            value = stepBrightness(entry?.brightness ?? state.linkedBrightness, direction, brightnessFloor);
        }
        this.setValue(id, field, value);
        return {id, field, value};
    }

    /** Writes anything still pending. @returns {number} pending writes that were flushed */
    destroy() {
        const pending = this._writes.pending;
        this._writes.flush();
        this._writes = null;
        this._engine = null;
        this._settings = null;
        return pending;
    }
}
