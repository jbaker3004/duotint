// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Pure colour maths. No gi:// or resource:// imports, so gjs -m can test it
// outside GNOME Shell.
//
// The helpers here only keep the maths valid (no NaN, nothing outside [0, 1]).
// Applying the user's limits to settings values is TintEngine's job; it does
// that by calling clampWarmth() and clampBrightness() below.

export const NEUTRAL_K = 6500;
export const MIN_K = 1000;
export const HARD_BRIGHTNESS_MIN = 0.10;
export const MAX_BRIGHTNESS_FLOOR = 0.50;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Converts anything to a finite number, or returns the fallback.
function toFinite(v, fallback) {
    const n = typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) ? n : fallback;
}

// Tanner Helland's black-body approximation, in 0..255 per channel.
function hellandRgb255(kelvin) {
    const t = kelvin / 100;
    const r = t <= 66
        ? 255
        : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    const g = t <= 66
        ? 99.4708025861 * Math.log(t) - 161.1195681661
        : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    let b;
    if (t >= 66)
        b = 255;
    else if (t <= 19)
        b = 0;
    else
        b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
}

const NEUTRAL_RGB255 = hellandRgb255(NEUTRAL_K);

/**
 * Colour temperature to RGB multipliers in [0, 1], normalised so that
 * 6500 K gives exactly [1, 1, 1]. Input is clamped to [1000, 6500] K.
 *
 * @param {number} kelvin
 * @returns {number[]} [r, g, b]
 */
export function kelvinToRgb(kelvin) {
    const k = clamp(toFinite(kelvin, NEUTRAL_K), MIN_K, NEUTRAL_K);
    if (k === NEUTRAL_K)
        return [1, 1, 1];
    const rgb = hellandRgb255(k);
    return rgb.map((c, i) => clamp(c / NEUTRAL_RGB255[i], 0, 1));
}

/** @param {number} kelvin @returns {number} mireds */
export function mired(kelvin) {
    return 1e6 / kelvin;
}

/** @param {number} mireds @returns {number} Kelvin */
export function kelvinFromMired(mireds) {
    return 1e6 / mireds;
}

/**
 * Interpolates between two colour temperatures in mireds, so equal steps of
 * t look like equal steps of change. t is clamped to [0, 1].
 */
export function lerpKelvinInMireds(fromK, toK, t) {
    const u = clamp(toFinite(t, 1), 0, 1);
    const m = mired(fromK) + (mired(toK) - mired(fromK)) * u;
    return kelvinFromMired(m);
}

/** The warmth-min setting, limited to [1000, 6500] K. */
export function effectiveWarmthMin(warmthMin) {
    return clamp(toFinite(warmthMin, MIN_K), MIN_K, NEUTRAL_K);
}

/** Warmth limited to [warmth-min, 6500] K. Junk input means neutral. */
export function clampWarmth(kelvin, warmthMin) {
    return clamp(toFinite(kelvin, NEUTRAL_K), effectiveWarmthMin(warmthMin), NEUTRAL_K);
}

/** The brightness-floor setting, limited to [0.10, 0.50]. */
export function effectiveFloor(floor) {
    return clamp(toFinite(floor, HARD_BRIGHTNESS_MIN), HARD_BRIGHTNESS_MIN, MAX_BRIGHTNESS_FLOOR);
}

/** Brightness limited to [floor, 1]. Junk input means full brightness. */
export function clampBrightness(brightness, floor) {
    return clamp(toFinite(brightness, 1), effectiveFloor(floor), 1);
}

/**
 * Final per-screen multipliers. Callers pass values already clamped by
 * TintEngine; this only guards the maths.
 *
 * @returns {number[]} [r, g, b] in [0, 1]
 */
export function multipliers(kelvin, brightness) {
    const b = clamp(toFinite(brightness, 1), 0, 1);
    return kelvinToRgb(kelvin).map(c => c * b);
}
