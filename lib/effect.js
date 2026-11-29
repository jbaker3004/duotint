// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// The DuoTint GPU effect, for GNOME 50 and GNOME 51.
//
// GNOME 50: a Shell.GLSLEffect subclass. Mutter 50's Clutter.ShaderEffect only
// offers get_static_shader_source() (a whole GLSL program), so the snippet API
// is not available there.
//
// GNOME 51: Shell.GLSLEffect is removed. A Clutter.ShaderEffect subclass
// returns the same GLSL as a Cogl.Snippet from vfunc_get_static_snippet()
// (gjs.guide GNOME 51 porting notes; checked against the Mutter 51.1 source).
// Uniforms are set by name and applied by Mutter at paint time.
//
// Both classes share the shader (lib/shader.js), the texture-rectangle mapping
// (lib/geometry.js; the Mutter code it mirrors is unchanged in 51.1) and the
// public interface: setScreens(), setDebug(), setErrorHandler().
// The class is chosen once, when this module loads.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Shader from './shader.js';
import {offscreenTextureRect} from './geometry.js';

/** Logic shared by both classes; `effect` is the effect instance. */
const common = {
    init(effect) {
        effect._values = new Map();
        effect._onError = null;
        effect._errorReported = false;
        common.setValues(effect, {duo_tx: 0, duo_ty: 0, duo_tw: 1, duo_th: 1, duo_debug: 0});
        common.setValues(effect, Shader.screenUniformValues([]));
    },

    // Runs once per frame before Clutter paints the actor into the offscreen
    // texture. The caller has chained up first, which sizes the texture from
    // the paint volume. Then tell the shader where that texture sits.
    afterPrePaint(effect) {
        try {
            const actor = effect.get_actor();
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
            // The rectangle is in the actor's own coordinates. The effect is
            // attached to uiGroup, which sits at the stage origin, so these
            // are also stage coordinates.
            common.setValues(effect, {duo_tx: rect.x, duo_ty: rect.y, duo_tw: rect.width, duo_th: rect.height});
        } catch (e) {
            if (!effect._errorReported) {
                effect._errorReported = true;
                effect._onError?.(e);
            }
        }
    },

    // Returns true if any value changed.
    setValues(effect, values) {
        let changed = false;
        for (const [name, value] of Object.entries(values)) {
            if (effect._values.get(name) === value)
                continue;
            effect._values.set(name, value);
            effect._setUniform(name, value);
            changed = true;
        }
        return changed;
    },
};

/** Public methods, the same on both classes. */
const publicMethods = {
    /** @param {function(Error)} callback - called once, on the first paint-time error */
    setErrorHandler(callback) {
        this._onError = callback;
    },

    /**
     * @param {Array<{x, y, width, height, rgb: number[]}>} screens - stage
     *   coordinates in logical pixels, multipliers in [0, 1]
     */
    setScreens(screens) {
        if (common.setValues(this, Shader.screenUniformValues(screens)))
            this.queue_repaint();
    },

    /** @param {boolean} on - draw a magenta outline inside each screen */
    setDebug(on) {
        if (common.setValues(this, {duo_debug: on ? 1 : 0}))
            this.queue_repaint();
    },
};

function defineGnome50Effect() {
    const cls = GObject.registerClass(
    class DuoTintGLSLEffect extends Shell.GLSLEffect {
        constructor(params = {}) {
            super(params);
            // Shell.GLSLEffect calls vfunc_build_pipeline() once per class,
            // during construction, so the uniforms exist by now.
            this._locations = new Map(Shader.UNIFORMS.map(n => [n, this.get_uniform_location(n)]));
            common.init(this);
        }

        vfunc_build_pipeline() {
            this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, Shader.DECLARATIONS, Shader.CODE, false);
        }

        vfunc_pre_paint(node, paintContext) {
            const ok = super.vfunc_pre_paint(node, paintContext);
            if (ok)
                common.afterPrePaint(this);
            return ok;
        }

        _setUniform(name, value) {
            this.set_uniform_float(this._locations.get(name), 1, [value]);
        }
    });
    Object.assign(cls.prototype, publicMethods);
    return cls;
}

function defineGnome51Effect() {
    const cls = GObject.registerClass(
    class DuoTintShaderEffect extends Clutter.ShaderEffect {
        constructor(params = {}) {
            super(params);
            common.init(this);
        }

        // Called once per class; the same snippet is shared by all instances.
        vfunc_get_static_snippet() {
            return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, Shader.DECLARATIONS, Shader.CODE);
        }

        vfunc_pre_paint(node, paintContext) {
            const ok = super.vfunc_pre_paint(node, paintContext);
            if (ok)
                common.afterPrePaint(this);
            return ok;
        }

        _setUniform(name, value) {
            this.set_uniform_float(name, 1, [value]);
        }
    });
    Object.assign(cls.prototype, publicMethods);
    return cls;
}

/** Which implementation this GNOME version uses, for the log. */
export const EFFECT_API = Shell.GLSLEffect ? 'Shell.GLSLEffect (GNOME 50)' : 'Clutter.ShaderEffect (GNOME 51)';

export const DuoTintEffect = Shell.GLSLEffect ? defineGnome50Effect() : defineGnome51Effect();
