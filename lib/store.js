// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Reads and writes the settings model (lib/model.js) to GSettings.
// Pure apart from the settings object it is given, so it can be tested with
// a fake. GSettings stays the single source of truth.

import {parseScreens} from './model.js';

// model field -> [GSettings key, type]
const FIELDS = {
    enabled: ['enabled', 'boolean'],
    linked: ['linked', 'boolean'],
    linkedWarmth: ['linked-warmth', 'int'],
    linkedBrightness: ['linked-brightness', 'double'],
    activePreset: ['active-preset', 'string'],
    screens: ['screens', 'screens'],
};

/** Every GSettings key that is part of the state snapshot. */
export const STATE_KEYS = Object.values(FIELDS).map(([key]) => key);

/** Keys that change limits rather than state. */
export const LIMIT_KEYS = ['warmth-min', 'brightness-floor'];

/** @returns {{enabled, linked, linkedWarmth, linkedBrightness, activePreset, screens}} */
export function readState(settings) {
    return {
        enabled: settings.get_boolean('enabled'),
        linked: settings.get_boolean('linked'),
        linkedWarmth: settings.get_int('linked-warmth'),
        linkedBrightness: settings.get_double('linked-brightness'),
        activePreset: settings.get_string('active-preset'),
        screens: parseScreens(settings.get_string('screens')),
    };
}

/** @returns {{warmthMin: number, brightnessFloor: number}} unclamped */
export function readLimits(settings) {
    return {
        warmthMin: settings.get_int('warmth-min'),
        brightnessFloor: settings.get_double('brightness-floor'),
    };
}

/**
 * Writes a patch from lib/model.js. Only keys whose value differs are
 * written, all in one delay()/apply() batch so listeners never see a
 * half-applied change.
 */
export function writePatch(settings, patch) {
    const writes = [];
    for (const [field, value] of Object.entries(patch)) {
        const spec = FIELDS[field];
        if (!spec)
            throw new Error(`unknown settings field ${field}`);
        const [key, type] = spec;
        switch (type) {
        case 'boolean':
            if (settings.get_boolean(key) !== value)
                writes.push(() => settings.set_boolean(key, value));
            break;
        case 'int': {
            const v = Math.round(value);
            if (settings.get_int(key) !== v)
                writes.push(() => settings.set_int(key, v));
            break;
        }
        case 'double':
            if (settings.get_double(key) !== value)
                writes.push(() => settings.set_double(key, value));
            break;
        case 'string':
            if (settings.get_string(key) !== value)
                writes.push(() => settings.set_string(key, value));
            break;
        case 'screens': {
            const json = JSON.stringify(value);
            if (JSON.stringify(parseScreens(settings.get_string(key))) !== json)
                writes.push(() => settings.set_string(key, json));
            break;
        }
        }
    }
    if (writes.length === 0)
        return;
    settings.delay();
    try {
        writes.forEach(w => w());
    } finally {
        settings.apply();
    }
}
