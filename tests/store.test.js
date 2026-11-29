// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assertEqual} from './lib.js';
import {FakeSettings} from './fakes.js';
import {readState, readLimits, writePatch} from '../lib/store.js';

const same = (a, b, msg) => assertEqual(JSON.stringify(a), JSON.stringify(b), msg);

test('readState reads every state key and parses screens', () => {
    const s = new FakeSettings({
        'enabled': true, 'linked': false, 'linked-warmth': 3000, 'linked-brightness': 0.7,
        'active-preset': 'night', 'screens': '{"a":{"label":"L","warmth":2000,"brightness":0.5}}',
    });
    same(readState(s), {
        enabled: true, linked: false, linkedWarmth: 3000, linkedBrightness: 0.7,
        activePreset: 'night', screens: {a: {label: 'L', warmth: 2000, brightness: 0.5}},
    });
});

test('readState survives malformed screens JSON', () => {
    same(readState(new FakeSettings({'screens': '{oops'})).screens, {});
});

test('readLimits reads warmth-min and brightness-floor', () => {
    same(readLimits(new FakeSettings({'warmth-min': 1900, 'brightness-floor': 0.3})),
        {warmthMin: 1900, brightnessFloor: 0.3});
});

test('writePatch writes only changed keys, in one batch', () => {
    const s = new FakeSettings({'enabled': false, 'linked-warmth': 6500});
    let notified = 0;
    s.connect('changed', () => notified++);
    writePatch(s, {enabled: true, linkedWarmth: 6500, activePreset: 'night'});
    same(s.writes, [['enabled', true], ['active-preset', 'night']]);
    assertEqual(notified, 2, 'notified after apply');
});

test('writePatch rounds warmth to an integer and serialises screens', () => {
    const s = new FakeSettings();
    writePatch(s, {linkedWarmth: 3123.7, screens: {a: {label: 'L', warmth: 3000, brightness: 0.5}}});
    same(s.writes, [
        ['linked-warmth', 3124],
        ['screens', '{"a":{"label":"L","warmth":3000,"brightness":0.5}}'],
    ]);
});

test('writePatch with an empty patch writes nothing', () => {
    const s = new FakeSettings();
    writePatch(s, {});
    same(s.writes, []);
});
