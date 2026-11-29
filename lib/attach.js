// Attaching the effect to GNOME Shell's actors.
//
// Strategy A (whole stage): one effect on Main.layoutManager.uiGroup, which
// holds windows, top bar, dock, overview and wallpaper.
// Strategy B (per actor) is added only if Gate A needs it (S1.7).

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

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

    get strategy() {
        return 'stage';
    }
}
