// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assert, assertEqual, assertClose} from './lib.js';
import {
    NEUTRAL_K, MIN_K, HARD_BRIGHTNESS_MIN,
    kelvinToRgb, mired, kelvinFromMired, lerpKelvinInMireds,
    clampWarmth, clampBrightness, effectiveFloor, multipliers,
} from '../lib/color.js';

const isUnit = v => typeof v === 'number' && !Number.isNaN(v) && v >= 0 && v <= 1;

test('kelvinToRgb(6500) is exactly neutral', () => {
    const [r, g, b] = kelvinToRgb(6500);
    assertClose(r, 1, 1e-9, 'red');
    assertClose(g, 1, 1e-9, 'green');
    assertClose(b, 1, 1e-9, 'blue');
});

test('green and blue never increase as K falls from 6500 to 1000; red stays 1', () => {
    let [, prevG, prevB] = kelvinToRgb(6500);
    for (let k = 6500; k >= 1000; k -= 10) {
        const [r, g, b] = kelvinToRgb(k);
        assertClose(r, 1, 1e-12, `red at ${k}`);
        assert(g <= prevG + 1e-12, `green rose at ${k}: ${prevG} -> ${g}`);
        assert(b <= prevB + 1e-12, `blue rose at ${k}: ${prevB} -> ${b}`);
        prevG = g;
        prevB = b;
    }
});

test('kelvinToRgb(1900) has blue = 0', () => {
    assertEqual(kelvinToRgb(1900)[2], 0);
});

test('out-of-range and junk input is clamped, never NaN or negative', () => {
    for (const k of [-5000, 0, 1, 999, 6501, 10000, 40000, NaN, Infinity, -Infinity, undefined, null, '3000']) {
        const rgb = kelvinToRgb(k);
        assertEqual(rgb.length, 3, `length for ${k}`);
        assert(rgb.every(isUnit), `bad value for ${k}: ${rgb}`);
    }
    // Above neutral clamps to neutral; below the minimum clamps to the minimum.
    assertEqual(JSON.stringify(kelvinToRgb(20000)), JSON.stringify(kelvinToRgb(NEUTRAL_K)));
    assertEqual(JSON.stringify(kelvinToRgb(500)), JSON.stringify(kelvinToRgb(MIN_K)));
});

test('mired(6500) is about 153.85', () => {
    assertClose(mired(6500), 153.85, 0.01);
});

test('K -> mired -> K round-trips within 0.5 K', () => {
    for (let k = 1000; k <= 6500; k += 50)
        assertClose(kelvinFromMired(mired(k)), k, 0.5, `round trip ${k}`);
});

test('lerpKelvinInMireds interpolates in mireds, not Kelvin', () => {
    assertClose(lerpKelvinInMireds(6500, 2000, 0), 6500, 1e-9);
    assertClose(lerpKelvinInMireds(6500, 2000, 1), 2000, 1e-9);
    const midMired = (mired(6500) + mired(2000)) / 2;
    assertClose(lerpKelvinInMireds(6500, 2000, 0.5), kelvinFromMired(midMired), 1e-9);
    // t outside [0, 1] is clamped
    assertClose(lerpKelvinInMireds(6500, 2000, 2), 2000, 1e-9);
    assertClose(lerpKelvinInMireds(6500, 2000, -1), 6500, 1e-9);
});

test('clampWarmth keeps K within [warmth-min, 6500]', () => {
    assertEqual(clampWarmth(3000, 1900), 3000);
    assertEqual(clampWarmth(1500, 1900), 1900);
    assertEqual(clampWarmth(9000, 1900), 6500);
    assertEqual(clampWarmth(NaN, 1900), 6500);
    // warmth-min itself is limited to [1000, 6500]
    assertEqual(clampWarmth(500, 200), 1000);
    assertEqual(clampWarmth(3000, 8000), 6500);
});

test('brightness below the floor returns the floor', () => {
    assertClose(clampBrightness(0.05, 0.2), 0.2, 1e-12);
    assertClose(clampBrightness(0.5, 0.2), 0.5, 1e-12);
    assertClose(clampBrightness(1.7, 0.2), 1, 1e-12);
    assertClose(clampBrightness(NaN, 0.2), 1, 1e-12);
});

test('a floor setting below 0.10 is treated as 0.10', () => {
    assertEqual(HARD_BRIGHTNESS_MIN, 0.10);
    assertClose(effectiveFloor(0.01), 0.10, 1e-12);
    assertClose(effectiveFloor(-1), 0.10, 1e-12);
    assertClose(effectiveFloor(NaN), 0.10, 1e-12);
    assertClose(effectiveFloor(0.9), 0.50, 1e-12);
    assertClose(clampBrightness(0.0, 0.0), 0.10, 1e-12);
});

test('multipliers combine warmth and brightness', () => {
    const [r, g, b] = kelvinToRgb(3000);
    const m = multipliers(3000, 0.8);
    assertClose(m[0], r * 0.8, 1e-12);
    assertClose(m[1], g * 0.8, 1e-12);
    assertClose(m[2], b * 0.8, 1e-12);
    assertEqual(JSON.stringify(multipliers(6500, 1)), JSON.stringify([1, 1, 1]));
});
