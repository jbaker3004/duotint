// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Pure settings model. No gi:// or resource:// imports, so gjs -m can test it.
//
// "State" is a plain snapshot of the GSettings values:
//   {enabled, linked, linkedWarmth, linkedBrightness, activePreset, screens}
// where screens is {id: {label, warmth, brightness}}.
//
// Actions take a state and return a *patch*: only the fields to
// write back to GSettings. They never mutate their input.
//
// The model repairs wrong types (so nothing downstream sees NaN or a string)
// but does not clamp ranges. TintEngine is the one place that clamps (4.2).

import {
    NEUTRAL_K, lerpKelvinInMireds, mired, kelvinFromMired,
    clampWarmth, clampBrightness, effectiveWarmthMin, effectiveFloor,
} from './color.js';

export const PRESET_NAMES = ['day', 'evening', 'night'];

export const DEFAULT_PRESETS = {
    day: {warmth: 6500, brightness: 1.0},
    evening: {warmth: 3400, brightness: 0.9},
    night: {warmth: 2300, brightness: 0.7},
};

export const DEFAULT_SCHEDULE = [
    {preset: 'day', time: '07:00'},
    {preset: 'evening', time: '19:00'},
    {preset: 'night', time: '22:30'},
];

const NEUTRAL = Object.freeze({warmth: NEUTRAL_K, brightness: 1});

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function parseJson(text) {
    if (typeof text !== 'string')
        return undefined;
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

// ---- parsing -------------------------------------------------------------

/** @returns {Object<string, {label: string, warmth: number, brightness: number}>} */
export function parseScreens(text) {
    const raw = parseJson(text);
    const screens = {};
    if (!isPlainObject(raw))
        return screens;
    for (const [id, entry] of Object.entries(raw)) {
        if (!isPlainObject(entry))
            continue;
        screens[id] = {
            label: typeof entry.label === 'string' ? entry.label : '',
            warmth: num(entry.warmth, NEUTRAL_K),
            brightness: num(entry.brightness, 1),
        };
    }
    return screens;
}

/** @returns {{day, evening, night}} each {warmth, brightness}; bad presets fall back to defaults */
export function parsePresets(text) {
    const raw = parseJson(text);
    const presets = {};
    for (const name of PRESET_NAMES) {
        const entry = isPlainObject(raw) ? raw[name] : undefined;
        const ok = isPlainObject(entry) &&
            typeof num(entry.warmth, null) === 'number' &&
            typeof num(entry.brightness, null) === 'number';
        presets[name] = ok
            ? {warmth: entry.warmth, brightness: entry.brightness}
            : {...DEFAULT_PRESETS[name]};
    }
    return presets;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** @returns {Array<{preset, time}>} valid entries sorted by time; default if not a JSON array */
export function parseSchedule(text) {
    const raw = parseJson(text);
    if (!Array.isArray(raw))
        return DEFAULT_SCHEDULE.map(e => ({...e}));
    return raw
        .filter(e => isPlainObject(e) && PRESET_NAMES.includes(e.preset) &&
            typeof e.time === 'string' && TIME_RE.test(e.time))
        .map(e => ({preset: e.preset, time: e.time}))
        .sort((a, b) => a.time.localeCompare(b.time));
}

// ---- screens -------------------------------------------------------------

/** Stable ID (4.7): vendor:product:serial, or vendor:product:connector if no serial. */
export function screenId({vendor, product, serial, connector}) {
    return `${vendor}:${product}:${serial || connector}`;
}

/**
 * Default labels by position: "Left screen" / "Right screen" for two side by
 * side, "Top screen" / "Bottom screen" when stacked.
 *
 * @param {Array<{id, x, y, width, height}>} connected
 * @returns {Map<string, string>} id -> label
 */
export function defaultLabels(connected) {
    const labels = new Map();
    const byX = [...connected].sort((a, b) => a.x - b.x || a.y - b.y);
    if (byX.length === 1) {
        labels.set(byX[0].id, 'Screen');
    } else if (byX.length === 2) {
        const [a, b] = byX;
        // Side by side if they overlap vertically; otherwise stacked.
        const sideBySide = a.y < b.y + b.height && b.y < a.y + a.height;
        if (sideBySide) {
            labels.set(a.id, 'Left screen');
            labels.set(b.id, 'Right screen');
        } else {
            const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
            labels.set(top.id, 'Top screen');
            labels.set(bottom.id, 'Bottom screen');
        }
    } else {
        byX.forEach((s, i) => labels.set(s.id, `Screen ${i + 1}`));
    }
    return labels;
}

/**
 * Adds an entry for every connected screen not seen before (label by
 * position, shared values), and fills in empty labels. Existing labels and
 * disconnected screens are kept.
 *
 * @returns {{screens: object, added: boolean}} added is true if anything changed
 */
export function withNewScreens(state, connected) {
    const labels = defaultLabels(connected);
    const screens = {...state.screens};
    let added = false;
    for (const s of connected) {
        const entry = screens[s.id];
        if (!entry) {
            screens[s.id] = {
                label: labels.get(s.id),
                warmth: state.linkedWarmth,
                brightness: state.linkedBrightness,
            };
            added = true;
        } else if (!entry.label) {
            screens[s.id] = {...entry, label: labels.get(s.id)};
            added = true;
        }
    }
    return {screens, added};
}

// ---- targets -------------------------------------------------------------

/**
 * What each connected screen should show, before clamping.
 *
 * @returns {Object<string, {warmth, brightness}>}
 */
export function resolveTargets(state, connected) {
    const shared = {warmth: state.linkedWarmth, brightness: state.linkedBrightness};
    const targets = {};
    for (const s of connected) {
        let t;
        if (!state.enabled)
            t = NEUTRAL;
        else if (state.linked)
            t = shared;
        else
            t = state.screens[s.id] ?? shared;
        targets[s.id] = {warmth: t.warmth, brightness: t.brightness};
    }
    return targets;
}

/** Fade step: warmth in mireds, brightness linear. Screens new in `to` start neutral. */
export function lerpTargets(from, to, t) {
    const out = {};
    for (const [id, target] of Object.entries(to)) {
        const start = from[id] ?? NEUTRAL;
        out[id] = {
            warmth: lerpKelvinInMireds(start.warmth, target.warmth, t),
            brightness: start.brightness + (target.brightness - start.brightness) * Math.min(1, Math.max(0, t)),
        };
    }
    return out;
}

/** True if both have the same screens with values equal to within rounding. */
export function targetsEqual(a, b) {
    const ids = Object.keys(a);
    if (ids.length !== Object.keys(b).length)
        return false;
    return ids.every(id => b[id] &&
        Math.abs(a[id].warmth - b[id].warmth) < 0.5 &&
        Math.abs(a[id].brightness - b[id].brightness) < 1e-4);
}

// ---- actions ------------------------------------------------------------

const mapScreens = (screens, fn) =>
    Object.fromEntries(Object.entries(screens).map(([id, e]) => [id, fn(e, id)]));

/** Day / Evening / Night click. */
export function applyPreset(state, name, presets) {
    const p = PRESET_NAMES.includes(name) ? presets[name] : undefined;
    if (!p)
        return {};
    const patch = {enabled: true, activePreset: name};
    if (state.linked) {
        patch.linkedWarmth = p.warmth;
        patch.linkedBrightness = p.brightness;
    } else {
        patch.screens = mapScreens(state.screens, e => ({...e, warmth: p.warmth, brightness: p.brightness}));
    }
    return patch;
}

/** Off click. */
export function turnOff() {
    return {enabled: false};
}

/** Tile click: slider values are kept. */
export function toggleEnabled(state) {
    return {enabled: !state.enabled};
}

/**
 * A slider moved.
 *
 * @param {?string} id - screen ID, or null for the shared (linked) sliders
 * @param {'warmth'|'brightness'} field
 */
export function setSliderValue(state, id, field, value) {
    const patch = {enabled: true, activePreset: 'custom'};
    if (id === null) {
        patch[field === 'warmth' ? 'linkedWarmth' : 'linkedBrightness'] = value;
    } else {
        const entry = state.screens[id] ?? {label: '', warmth: state.linkedWarmth, brightness: state.linkedBrightness};
        patch.screens = {...state.screens, [id]: {...entry, [field]: value}};
    }
    return patch;
}

/**
 * Link screens switch.
 * On -> off: every screen takes the shared values, so nothing visibly jumps.
 * Off -> on: the shared values come from the leftmost connected screen.
 */
export function setLinkedMode(state, linked, connected) {
    if (linked === state.linked)
        return {};
    if (!linked) {
        return {
            linked: false,
            screens: mapScreens(state.screens, e => ({
                ...e, warmth: state.linkedWarmth, brightness: state.linkedBrightness,
            })),
        };
    }
    const leftmost = [...connected]
        .sort((a, b) => a.x - b.x || a.y - b.y)
        .find(s => state.screens[s.id]);
    if (!leftmost)
        return {linked: true};
    const e = state.screens[leftmost.id];
    return {linked: true, linkedWarmth: e.warmth, linkedBrightness: e.brightness};
}

// ---- menu and shortcut helpers -------------------------------------------
// These map values to slider positions and apply shortcut steps. Limits come
// from TintEngine's own clamp functions (lib/color.js), so the menu and
// shortcuts can never store a value the engine would show differently.

const clamp01 = v => Math.min(1, Math.max(0, v));

/** Warmth slider (5.2): 0 = 6500 K on the left, 1 = warmth-min on the right, linear in mireds. */
export function warmthToSlider(kelvin, warmthMin) {
    const k = clampWarmth(kelvin, warmthMin);
    const lo = mired(NEUTRAL_K), hi = mired(effectiveWarmthMin(warmthMin));
    return hi > lo ? clamp01((mired(k) - lo) / (hi - lo)) : 0;
}

export function sliderToWarmth(position, warmthMin) {
    const lo = mired(NEUTRAL_K), hi = mired(effectiveWarmthMin(warmthMin));
    return kelvinFromMired(lo + (hi - lo) * clamp01(position));
}

/** Brightness slider (5.2): 0 = floor on the left, 1 = 100% on the right, linear. */
export function brightnessToSlider(brightness, floor) {
    const f = effectiveFloor(floor);
    return clamp01((clampBrightness(brightness, floor) - f) / (1 - f));
}

export function sliderToBrightness(position, floor) {
    const f = effectiveFloor(floor);
    return f + (1 - f) * clamp01(position);
}

/** "3400 K": rounded to the nearest 50 K. */
export function formatWarmth(kelvin) {
    return `${Math.round(kelvin / 50) * 50} K`;
}

/** "90%": rounded to a whole percent. */
export function formatBrightness(brightness) {
    return `${Math.round(brightness * 100)}%`;
}

const PRESET_TITLES = {day: 'Day', evening: 'Evening', night: 'Night', custom: 'Custom'};

/** Tile subtitle (5.1): preset name, "Custom" or "Off". */
export function presetSubtitle(state) {
    if (!state.enabled)
        return 'Off';
    return PRESET_TITLES[state.activePreset] ?? 'Custom';
}

export function presetTitle(name) {
    return PRESET_TITLES[name] ?? name;
}

/** Day -> Evening -> Night -> Day; anything else starts at Day. */
export function nextPreset(active) {
    const i = PRESET_NAMES.indexOf(active);
    return PRESET_NAMES[(i + 1) % PRESET_NAMES.length];
}

/** Warmer (+1) or cooler (-1) by 10 mireds (5.4), from and to the clamped value. */
export function stepWarmth(kelvin, direction, warmthMin) {
    const k = clampWarmth(kelvin, warmthMin);
    return clampWarmth(kelvinFromMired(mired(k) + 10 * Math.sign(direction)), warmthMin);
}

/** Brighter (+1) or dimmer (-1) by 5 percentage points (5.4), from and to the clamped value. */
export function stepBrightness(brightness, direction, floor) {
    const b = clampBrightness(brightness, floor);
    return clampBrightness(Math.round((b + 0.05 * Math.sign(direction)) * 1e6) / 1e6, floor);
}

// ---- schedule maths -----------------------------------------------------

/** "07:30" -> 450 (minutes after midnight). Expects a time parseSchedule() accepted. */
export function minutesOf(time) {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
}

/**
 * The entry in force at `minutes` after midnight: the latest one at or before
 * it, wrapping past midnight to the last entry of the day before.
 *
 * @returns {?{preset, time}} null for an empty schedule
 */
export function activeScheduleEntry(schedule, minutes) {
    if (schedule.length === 0)
        return null;
    const sorted = [...schedule].sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
    let active = sorted[sorted.length - 1];
    for (const e of sorted) {
        if (minutesOf(e.time) <= minutes)
            active = e;
    }
    return active;
}

/** Sets the time for one preset (adding it if missing). Returns a new, sorted schedule. */
export function setScheduleTime(schedule, preset, time) {
    const rest = schedule.filter(e => e.preset !== preset).map(e => ({...e}));
    return [...rest, {preset, time}].sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
}
