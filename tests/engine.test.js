// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assert, assertEqual, assertClose} from './lib.js';
import {FakeSettings, FakeTimers, FakeRenderer} from './fakes.js';
import {TintEngine, DEFAULT_TRANSITION_MS} from '../lib/engine.js';
import {multipliers} from '../lib/color.js';
import {parseScreens} from '../lib/model.js';

const LEFT = {id: 'AOC:27B1:G1', connector: 'DVI-I-1', x: 0, y: 0, width: 1920, height: 1080};
const RIGHT = {id: 'ACR:S271HL:L1', connector: 'DP-3', x: 1920, y: 0, width: 1920, height: 1080};

const silent = {log() {}, warn() {}, error() {}};

function setup(values = {}, screens = [LEFT, RIGHT]) {
    const settings = new FakeSettings(values);
    const timers = new FakeTimers();
    const renderer = new FakeRenderer();
    const engine = new TintEngine({
        settings, renderer, timers, clock: {now: () => timers.now}, logger: silent,
    });
    engine.start();
    if (screens)
        engine.setScreens(screens);
    return {settings, timers, renderer, engine};
}

const rgbOf = (frame, connector) => frame.find(s => s.x === (connector === 'L' ? 0 : 1920)).rgb;

function assertRgb(actual, expected, msg) {
    for (let i = 0; i < 3; i++)
        assertClose(actual[i], expected[i], 1e-6, `${msg} channel ${i}`);
}

const NEUTRAL = [1, 1, 1];

test('off at start: the effect is never attached', () => {
    const {renderer, timers} = setup({'enabled': false});
    timers.advance(2000);
    assertEqual(renderer.attachCount, 0);
    assertEqual(timers.count, 0);
});

test('on at start: attaches and fades in over the default transition', () => {
    const {renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000, 'linked-brightness': 0.8});
    assert(renderer.attached, 'attached');
    timers.advance(DEFAULT_TRANSITION_MS / 2);
    const midBlue = rgbOf(renderer.last, 'L')[2];
    assert(midBlue < 1 && midBlue > multipliers(3000, 0.8)[2], `mid-fade blue ${midBlue}`);
    timers.advance(DEFAULT_TRANSITION_MS);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(3000, 0.8), 'left');
    assertRgb(rgbOf(renderer.last, 'R'), multipliers(3000, 0.8), 'right');
    assertEqual(timers.count, 0, 'fade timer finished');
});

test('screens are rendered at their stage geometry', () => {
    const {renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    const left = renderer.last.find(s => s.x === 0);
    assertEqual(JSON.stringify([left.x, left.y, left.width, left.height]), '[0,0,1920,1080]');
    assertEqual(renderer.last.length, 2);
});

test('separate mode: each screen gets its own values', () => {
    const {renderer, timers} = setup({
        'enabled': true, 'linked': false,
        'screens': JSON.stringify({
            [LEFT.id]: {label: 'Left screen', warmth: 3000, brightness: 0.8},
            [RIGHT.id]: {label: 'Right screen', warmth: 6500, brightness: 1.0},
        }),
    });
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(3000, 0.8), 'left tinted');
    assertRgb(rgbOf(renderer.last, 'R'), NEUTRAL, 'right untouched');
});

test('limits: warmth below warmth-min and brightness below the floor are clamped', () => {
    const {renderer, timers} = setup({
        'enabled': true, 'linked-warmth': 500, 'linked-brightness': 0.01,
        'warmth-min': 1900, 'brightness-floor': 0.3,
    });
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(1900, 0.3), 'clamped');
});

test('limits: a floor setting below 0.10 is treated as 0.10', () => {
    const {renderer, timers} = setup({'enabled': true, 'linked-brightness': 0, 'brightness-floor': 0.01});
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(6500, 0.10), 'hard floor');
});

test('limits apply live when warmth-min changes', () => {
    const {settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 1200});
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(1200, 1), 'before');
    settings.external('warmth-min', 2000);
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(2000, 1), 'after');
});

test('turning off fades to neutral, then detaches the effect', () => {
    const {settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    settings.external('enabled', false);
    assert(renderer.attached, 'still attached during the fade');
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), NEUTRAL, 'neutral');
    assert(!renderer.attached, 'detached');
    assertEqual(renderer.detachCount, 1);
});

test('turning back on re-attaches and fades in', () => {
    const {settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    settings.external('enabled', false);
    timers.advance(1000);
    settings.external('enabled', true);
    assert(renderer.attached);
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(3000, 1), 'back on');
});

test('on but fully neutral (for example Day): the effect is detached to save load', () => {
    const {settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    settings.external('linked-warmth', 6500);
    timers.advance(1000);
    assert(!renderer.attached, 'detached while neutral');
});

test('debug outlines keep the effect attached even when neutral or off', () => {
    const {settings, renderer, timers} = setup({'enabled': false, 'debug-outlines': true});
    assert(renderer.attached, 'attached for outlines');
    assert(renderer.debug, 'outlines on');
    timers.advance(1000);
    settings.external('debug-outlines', false);
    timers.advance(1000);
    assert(!renderer.attached, 'detached once outlines go off');
    assert(!renderer.debug);
});

test('a settings change equal to the current target does nothing', () => {
    const {settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    const frames = renderer.frames.length;
    settings.external('active-preset', 'night');
    settings.external('linked-warmth', 3000);
    timers.advance(1000);
    assertEqual(renderer.frames.length, frames, 'no new frames');
    assertEqual(timers.count, 0, 'no timers');
});

test('preview renders immediately without a fade', () => {
    const {engine, settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(1000);
    engine.preview({enabled: true, activePreset: 'custom', linkedWarmth: 2500});
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(2500, 1), 'instant');
    assertEqual(timers.count, 0, 'no fade timer');
    const frames = renderer.frames.length;
    settings.external('linked-warmth', 2500);
    timers.advance(1000);
    assertEqual(renderer.frames.length, frames, 'settings write after the drag is a no-op');
});

test('preview turns the tint on from off', () => {
    const {engine, renderer} = setup({'enabled': false});
    engine.preview({enabled: true, activePreset: 'custom', linkedWarmth: 2500});
    assert(renderer.attached);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(2500, 1), 'instant');
});

test('requestFade sets the length of the next change', () => {
    const {engine, settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 6500, 'debug-outlines': true});
    timers.advance(1000);
    engine.requestFade(20);
    settings.external('linked-warmth', 2000);
    timers.advance(10000);
    assert(timers.count > 0, 'still fading after 10 s');
    const b = rgbOf(renderer.last, 'L')[2];
    assert(b > multipliers(2000, 1)[2] && b < 1, `halfway blue ${b}`);
    timers.advance(10100);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(2000, 1), 'done after 20 s');
});

test('a fade request that is not used soon expires', () => {
    const {engine, settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 6500, 'debug-outlines': true});
    timers.advance(1000);
    engine.requestFade(20);
    timers.advance(2000);
    settings.external('linked-warmth', 2000);
    timers.advance(DEFAULT_TRANSITION_MS + 50);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(2000, 1), 'default length used');
});

test('a new change during a fade continues from what is on screen', () => {
    const {engine, settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 6500, 'debug-outlines': true});
    timers.advance(1000);
    engine.requestFade(10);
    settings.external('linked-warmth', 2000);
    timers.advance(5000);
    const midBlue = rgbOf(renderer.last, 'L')[2];
    settings.external('linked-warmth', 6500);
    timers.advance(20);
    const nextBlue = rgbOf(renderer.last, 'L')[2];
    assert(Math.abs(nextBlue - midBlue) < 0.05, `no jump: ${midBlue} -> ${nextBlue}`);
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), NEUTRAL, 'reached the new target');
});

test('malformed screens JSON in separate mode falls back to the shared values', () => {
    const {renderer, timers} = setup({
        'enabled': true, 'linked': false, 'linked-warmth': 3000, 'screens': '{not json',
    });
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(3000, 1), 'left');
});

test('new screens are stored with position labels', () => {
    const {settings} = setup({'enabled': false});
    const screens = parseScreens(settings.values['screens']);
    assertEqual(screens[LEFT.id].label, 'Left screen');
    assertEqual(screens[RIGHT.id].label, 'Right screen');
});

test('an unplugged screen keeps its settings and gets them back when replugged', () => {
    const {engine, settings, renderer, timers} = setup({
        'enabled': true, 'linked': false,
        'screens': JSON.stringify({
            [LEFT.id]: {label: 'Left screen', warmth: 3000, brightness: 0.8},
            [RIGHT.id]: {label: 'Right screen', warmth: 6500, brightness: 1.0},
        }),
    });
    timers.advance(1000);
    engine.setScreens([RIGHT]);
    timers.advance(1000);
    assertEqual(renderer.last.length, 1, 'only the right screen');
    assert(parseScreens(settings.values['screens'])[LEFT.id], 'left screen kept in settings');
    engine.setScreens([LEFT, RIGHT]);
    timers.advance(1000);
    assertRgb(rgbOf(renderer.last, 'L'), multipliers(3000, 0.8), 'left back to its own values');
});

test('destroy removes timers, disconnects settings and detaches', () => {
    const {engine, settings, renderer, timers} = setup({'enabled': true, 'linked-warmth': 3000});
    timers.advance(100);
    assert(timers.count > 0, 'fading');
    const summary = engine.destroy();
    assertEqual(timers.count, 0, 'timers removed');
    assertEqual(settings.handlerCount, 0, 'settings disconnected');
    assert(!renderer.attached, 'detached');
    assertEqual(summary.signals, 1);
    assertEqual(summary.sources, 1);
    settings.external('linked-warmth', 2000); // must not throw or render
});
