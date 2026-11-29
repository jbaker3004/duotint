// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Pure: GLSL source for the DuoTint effect and uniform packing.
// No gi:// or resource:// imports, so it can be unit tested.
//
// Float uniforms only: GNOME 51's Clutter.ShaderEffect is reported
// not to take vector uniforms easily.
//
// Pixel position: Clutter renders the actor into an offscreen texture that
// covers the rectangle (duo_tx, duo_ty, duo_tw, duo_th) in stage coordinates
// (see lib/geometry.js). Texture coordinate (0, 0) is that rectangle's
// top-left corner.

export const MAX_SCREENS = 4;
export const OUTLINE_PX = 4;

const SLOT_FIELDS = ['x', 'y', 'w', 'h', 'r', 'g', 'b'];
const slot = (field, i) => `duo_${field}${i}`;
const SLOTS = [...Array(MAX_SCREENS).keys()];

export const UNIFORMS = [
    'duo_tx', 'duo_ty', 'duo_tw', 'duo_th', 'duo_n', 'duo_debug',
    ...SLOTS.flatMap(i => SLOT_FIELDS.map(f => slot(f, i))),
];

const f = n => n.toFixed(1);

// The #ifndef guard is cheap insurance: another extension author reports Cogl's
// linker failing (windows turning invisible) when uniform declarations repeat.
export const DECLARATIONS = `
#ifndef DUOTINT_DECLARATIONS
#define DUOTINT_DECLARATIONS
${UNIFORMS.map(n => `uniform float ${n};`).join('\n')}

bool duo_in(vec2 p, float x, float y, float w, float h) {
    return p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
}

bool duo_edge(vec2 p, float x, float y, float w, float h) {
    return p.x < x + ${f(OUTLINE_PX)} || p.x >= x + w - ${f(OUTLINE_PX)} ||
           p.y < y + ${f(OUTLINE_PX)} || p.y >= y + h - ${f(OUTLINE_PX)};
}
#endif
`;

const slotBranch = i => {
    const [x, y, w, h, r, g, b] = SLOT_FIELDS.map(fl => slot(fl, i));
    return `${i === 0 ? 'if' : 'else if'} (duo_n > ${i}.5 && duo_in(duo_p, ${x}, ${y}, ${w}, ${h})) {
    duo_m = vec3(${r}, ${g}, ${b});
    duo_on_edge = duo_edge(duo_p, ${x}, ${y}, ${w}, ${h});
}`;
};

// Fragment hook: cogl_color_out already holds the sampled, premultiplied colour.
// Multiplying RGB by values in [0, 1] keeps it valid; alpha is never touched.
export const CODE = `
vec2 duo_p = vec2(duo_tx, duo_ty) + cogl_tex_coord_in[0].st * vec2(duo_tw, duo_th);
vec3 duo_m = vec3(1.0);
bool duo_on_edge = false;
${SLOTS.map(slotBranch).join('\n')}
if (duo_debug > 0.5 && duo_on_edge)
    cogl_color_out.rgb = vec3(1.0, 0.0, 1.0) * cogl_color_out.a;
else
    cogl_color_out.rgb *= duo_m;
`;

/**
 * Uniform values for a list of screens. Unused slots get zero size and
 * neutral multipliers.
 *
 * @param {Array<{x, y, width, height, rgb: number[]}>} screens
 * @returns {Object<string, number>} uniform name -> value (screen uniforms and duo_n)
 */
export function screenUniformValues(screens) {
    const used = screens.slice(0, MAX_SCREENS);
    const values = {duo_n: used.length};
    for (const i of SLOTS) {
        const s = used[i];
        const [r, g, b] = s ? s.rgb : [1, 1, 1];
        Object.assign(values, {
            [slot('x', i)]: s ? s.x : 0,
            [slot('y', i)]: s ? s.y : 0,
            [slot('w', i)]: s ? s.width : 0,
            [slot('h', i)]: s ? s.height : 0,
            [slot('r', i)]: r,
            [slot('g', i)]: g,
            [slot('b', i)]: b,
        });
    }
    return values;
}
