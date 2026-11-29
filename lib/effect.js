// The DuoTint GPU effect.
//
// GNOME 50 path: a Shell.GLSLEffect subclass. Checked in S1.2 against the
// Mutter 50.1 source: Clutter.ShaderEffect there only offers
// get_static_shader_source() (a whole GLSL program); the
// vfunc_get_static_snippet() used on GNOME 51 does not exist yet. So GNOME 50
// needs Shell.GLSLEffect. Keep the public interface (setScreens, setDebug)
// stable so a GNOME 51 class can replace this one.

import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Shader from './shader.js';
import {offscreenTextureRect} from './geometry.js';

export const DuoTintEffect = GObject.registerClass(
class DuoTintEffect extends Shell.GLSLEffect {
    constructor(params = {}) {
        super(params);

        // Shell.GLSLEffect calls vfunc_build_pipeline() once per class, during
        // construction, so the uniforms exist by the time we get here.
        this._locations = new Map();
        for (const name of Shader.UNIFORMS)
            this._locations.set(name, this.get_uniform_location(name));
        this._values = new Map();
        this._onError = null;
        this._errorReported = false;

        this._setValues({duo_tx: 0, duo_ty: 0, duo_tw: 1, duo_th: 1, duo_debug: 0});
        this._setValues(Shader.screenUniformValues([]));
    }

    vfunc_build_pipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT,
            Shader.DECLARATIONS, Shader.CODE, false);
    }

    // Runs once per frame before Clutter paints the actor into the offscreen
    // texture. Chain up first: it sizes the texture from the paint volume.
    // Then tell the shader where that texture sits.
    vfunc_pre_paint(node, paintContext) {
        const ok = super.vfunc_pre_paint(node, paintContext);
        if (ok) {
            try {
                this._updateTextureRect();
            } catch (e) {
                this._reportError(e);
            }
        }
        return ok;
    }

    /** @param {function(Error)} callback - called once, on the first paint-time error */
    setErrorHandler(callback) {
        this._onError = callback;
    }

    /**
     * @param {Array<{x, y, width, height, rgb: number[]}>} screens - stage
     *   coordinates in logical pixels, multipliers in [0, 1]
     */
    setScreens(screens) {
        if (this._setValues(Shader.screenUniformValues(screens)))
            this.queue_repaint();
    }

    /** @param {boolean} on - draw a magenta outline inside each screen */
    setDebug(on) {
        if (this._setValues({duo_debug: on ? 1 : 0}))
            this.queue_repaint();
    }

    _updateTextureRect() {
        const actor = this.get_actor();
        if (!actor)
            return;

        let volumeBox = null;
        const volume = actor.get_paint_volume();
        if (volume) {
            const o = volume.get_origin();
            volumeBox = {x1: o.x, y1: o.y, x2: o.x + volume.get_width(), y2: o.y + volume.get_height()};
        }
        const a = actor.get_allocation_box();
        const rect = offscreenTextureRect(volumeBox, {x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2});
        if (!rect)
            return;

        // The rectangle is in the actor's own coordinates. Strategy A attaches
        // to uiGroup, which sits at the stage origin, so these are also stage
        // coordinates. Strategy B (per actor) will need the actor's stage
        // position added here.
        this._setValues({duo_tx: rect.x, duo_ty: rect.y, duo_tw: rect.width, duo_th: rect.height});
    }

    // Returns true if any value changed.
    _setValues(values) {
        let changed = false;
        for (const [name, value] of Object.entries(values)) {
            if (this._values.get(name) === value)
                continue;
            this._values.set(name, value);
            this.set_uniform_float(this._locations.get(name), 1, [value]);
            changed = true;
        }
        return changed;
    }

    _reportError(e) {
        if (this._errorReported)
            return;
        this._errorReported = true;
        this._onError?.(e);
    }
});
