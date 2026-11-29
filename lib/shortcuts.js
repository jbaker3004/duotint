// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Keyboard shortcuts. Keys are read from the extension's settings
// (toggle-tint, next-preset, warmer, cooler, brighter, dimmer), so changing
// them in the settings window takes effect without reloading anything.

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    presetSubtitle, presetTitle, warmthToSlider, brightnessToSlider,
    formatWarmth, formatBrightness,
} from './model.js';
import {readLimits} from './store.js';

const MODES = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;
const ICON_NAME = 'display-brightness-symbolic';

export class Shortcuts {
    constructor({settings, controller, engine, tracker}) {
        this._settings = settings;
        this._controller = controller;
        this._engine = engine;
        this._tracker = tracker;
        this._names = [];
        // Created here (from enable()), not at import: no GObjects at module load.
        this._icon = new Gio.ThemedIcon({name: ICON_NAME});
    }

    enable() {
        const once = Meta.KeyBindingFlags.IGNORE_AUTOREPEAT;
        const repeat = Meta.KeyBindingFlags.NONE; // holding the key keeps stepping
        this._add('toggle-tint', once, () => {
            this._controller.toggle();
            Main.osdWindowManager.showAll(this._icon, `DuoTint ${presetSubtitle(this._engine.state)}`);
        });
        this._add('next-preset', once, () => {
            const name = this._controller.nextPreset();
            Main.osdWindowManager.showAll(this._icon, `DuoTint ${presetTitle(name)}`);
        });
        this._add('warmer', repeat, () => this._step('warmth', +1));
        this._add('cooler', repeat, () => this._step('warmth', -1));
        this._add('brighter', repeat, () => this._step('brightness', +1));
        this._add('dimmer', repeat, () => this._step('brightness', -1));
    }

    _add(name, flags, handler) {
        Main.wm.addKeybinding(name, this._settings, flags, MODES, handler);
        this._names.push(name);
    }

    _step(field, direction) {
        const {id, value} = this._controller.step(field, direction);
        const limits = readLimits(this._settings);
        const [label, level] = field === 'warmth'
            ? [`Warmth ${formatWarmth(value)}`, warmthToSlider(value, limits.warmthMin)]
            : [`Brightness ${formatBrightness(value)}`, brightnessToSlider(value, limits.brightnessFloor)];
        const screen = id === null ? null : this._tracker.screens.find(s => s.id === id);
        if (screen)
            Main.osdWindowManager.showOne(screen.index, this._icon, label, level, 1);
        else
            Main.osdWindowManager.showAll(this._icon, label, level, 1);
    }

    /** @returns {number} keybindings removed */
    destroy() {
        for (const name of this._names)
            Main.wm.removeKeybinding(name);
        const removed = this._names.length;
        this._names = [];
        this._settings = null;
        this._controller = null;
        this._engine = null;
        this._tracker = null;
        this._icon = null;
        return removed;
    }
}
