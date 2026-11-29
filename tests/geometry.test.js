// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assertEqual} from './lib.js';
import {enlargeForEffects, offscreenTextureRect} from '../lib/geometry.js';

const same = (a, b, msg) => assertEqual(JSON.stringify(a), JSON.stringify(b), msg);

test('enlargeForEffects pads a stage-sized box to (-2,-2)..(W+1,H+1)', () => {
    same(enlargeForEffects({x1: 0, y1: 0, x2: 3840, y2: 1080}),
        {x1: -2, y1: -2, x2: 3841, y2: 1081});
});

test('enlargeForEffects follows Clutter for fractional boxes', () => {
    // width 100.3 rounds to 100; x2 = ceil(100.6 + 0.75) = 102; x1 = 102 - 100 - 3
    same(enlargeForEffects({x1: 0.3, y1: 0, x2: 100.6, y2: 50}),
        {x1: -1, y1: -2, x2: 102, y2: 51});
});

test('enlargeForEffects leaves an empty box alone', () => {
    same(enlargeForEffects({x1: 5, y1: 5, x2: 5, y2: 9}), {x1: 5, y1: 5, x2: 5, y2: 9});
});

test('texture rect from a stage-sized paint volume', () => {
    same(offscreenTextureRect({x1: 0, y1: 0, x2: 3840, y2: 1080}, null),
        {x: -2, y: -2, width: 3843, height: 1083});
});

test('texture rect grows when a child paints off the left edge', () => {
    same(offscreenTextureRect({x1: -500, y1: 0, x2: 3840, y2: 1080}, null),
        {x: -502, y: -2, width: 4343, height: 1083});
});

test('texture rect falls back to the allocation when there is no paint volume', () => {
    // Offset is relative to the actor's own origin, as in Clutter.
    same(offscreenTextureRect(null, {x1: 0, y1: 0, x2: 3840, y2: 1080}),
        {x: -2, y: -2, width: 3843, height: 1083});
    same(offscreenTextureRect(null, {x1: 100, y1: 50, x2: 300, y2: 150}),
        {x: -2, y: -2, width: 203, height: 103});
});

test('texture rect is null when there is nothing to paint', () => {
    assertEqual(offscreenTextureRect({x1: 0, y1: 0, x2: 0, y2: 0}, null), null);
    assertEqual(offscreenTextureRect(null, null), null);
});
