// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Attaching the effect to GNOME Shell's actors.
//
// Whole-stage strategy: one effect on
// Main.layoutManager.uiGroup, which holds windows, top bar, dock, overview and
// wallpaper. A per-actor strategy is not implemented.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DuoTintEffect} from './effect.js';

const EFFECT_NAME = 'duotint-stage';

export class StageAttachment {
    /** @param {Clutter.Effect} effect */
    constructor(effect) {
        this._effect = effect;
        this._actor = null;
        this._unredirectDisabled = false;
    }

    attach() {
        if (this._actor)
            return;
        this._actor = Main.layoutManager.uiGroup;
        this._actor.add_effect_with_name(EFFECT_NAME, this._effect);

        // Fullscreen windows are normally sent straight to the screen
        // ("unredirected"), skipping the compositor, so no effect could tint
        // them. GNOME's own magnifier turns this off the same way. The call is
        // reference counted; detach() gives our reference back.
        global.compositor.disable_unredirect();
        this._unredirectDisabled = true;
    }

    detach() {
        if (this._unredirectDisabled) {
            global.compositor.enable_unredirect();
            this._unredirectDisabled = false;
        }
        if (this._actor && this._effect)
            this._actor.remove_effect(this._effect);
        this._actor = null;
        this._effect = null;
    }
}

/**
 * The renderer TintEngine drives: creates the effect when the tint is needed
 * and removes it completely when it is not, so DuoTint costs nothing while
 * off or neutral.
 */
export class StageRenderer {
    constructor({onError}) {
        this._onError = onError;
        this._effect = null;
        this._attachment = null;
        this._screens = [];
        this._debug = false;
    }

    get strategy() {
        return 'stage';
    }

    get attached() {
        return this._attachment !== null;
    }

    attach() {
        if (this._attachment)
            return;
        this._effect = new DuoTintEffect();
        this._effect.setErrorHandler(this._onError);
        this._effect.setDebug(this._debug);
        this._effect.setScreens(this._screens);
        this._attachment = new StageAttachment(this._effect);
        this._attachment.attach();
    }

    detach() {
        this._attachment?.detach();
        this._attachment = null;
        this._effect?.setErrorHandler(null);
        this._effect = null;
    }

    setScreens(list) {
        this._screens = list;
        this._effect?.setScreens(list);
    }

    setDebug(on) {
        this._debug = on;
        this._effect?.setDebug(on);
    }
}
