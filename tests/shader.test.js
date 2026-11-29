// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assert, assertEqual, assertClose} from './lib.js';
import {MAX_SCREENS, UNIFORMS, DECLARATIONS, CODE, screenUniformValues} from '../lib/shader.js';

test('every uniform is declared as a float in the shader', () => {
    for (const name of UNIFORMS)
        assert(DECLARATIONS.includes(`uniform float ${name};`), `missing declaration for ${name}`);
    const declared = DECLARATIONS.match(/uniform\s+\w+\s+\w+;/g);
    assertEqual(declared.length, UNIFORMS.length, 'declared uniform count');
    assert(!/uniform\s+vec/.test(DECLARATIONS), 'no vector uniforms (4.5)');
});

test('shader uses the texture rectangle and never touches alpha', () => {
    assert(CODE.includes('vec2(duo_tx, duo_ty) + cogl_tex_coord_in[0].st * vec2(duo_tw, duo_th)'));
    const writes = [...CODE.matchAll(/cogl_color_out(\.\w+)?\s*[-+*/]?=(?!=)/g)];
    assert(writes.length > 0, 'shader writes the colour');
    for (const w of writes)
        assertEqual(w[1], '.rgb', `only cogl_color_out.rgb may be written, found "${w[0]}"`);
});

test('shader has a branch for every screen slot', () => {
    for (let i = 0; i < MAX_SCREENS; i++)
        assert(CODE.includes(`duo_n > ${i}.5`), `slot ${i}`);
});

test('screenUniformValues packs screens and pads unused slots as neutral', () => {
    const v = screenUniformValues([
        {x: 0, y: 0, width: 1920, height: 1080, rgb: [1, 0.7, 0.44]},
        {x: 1920, y: 0, width: 1920, height: 1080, rgb: [1, 1, 1]},
    ]);
    assertEqual(v.duo_n, 2);
    assertEqual(v.duo_x0, 0);
    assertEqual(v.duo_w0, 1920);
    assertClose(v.duo_g0, 0.7, 1e-12);
    assertEqual(v.duo_x1, 1920);
    for (const i of [2, 3]) {
        assertEqual(v[`duo_w${i}`], 0, `unused slot ${i} width`);
        assertEqual(v[`duo_r${i}`], 1, `unused slot ${i} red`);
    }
    const names = Object.keys(v).sort();
    const expected = UNIFORMS.filter(n => /^duo_([xywhrgb]\d|n)$/.test(n)).sort();
    assertEqual(JSON.stringify(names), JSON.stringify(expected), 'exactly the screen uniforms');
});

test('screenUniformValues ignores screens beyond the fourth', () => {
    const s = {x: 0, y: 0, width: 10, height: 10, rgb: [1, 1, 1]};
    assertEqual(screenUniformValues([s, s, s, s, s, s]).duo_n, MAX_SCREENS);
    assertEqual(screenUniformValues([]).duo_n, 0);
});
