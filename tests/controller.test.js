// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assert, assertEqual, assertClose} from './lib.js';
import {FakeSettings, FakeTimers, FakeRenderer} from './fakes.js';
import {TintEngine} from '../lib/engine.js';
import {Debouncer} from '../lib/debounce.js';
import {Controller} from '../lib/controller.js';
import {parseScreens} from '../lib/model.js';
import {mired} from '../lib/color.js';

const LEFT = {id: 'L', index: 1, connector: 'DVI-I-1', x: 0, y: 0, width: 1920, height: 1080};
const RIGHT = {id: 'R', index: 0, connector: 'DP-3', x: 1920, y: 0, width: 1920, height: 1080};
const silent = {log() {}, warn() {}, error() {}};

function setup(values = {}, pointer = 'R') {
    const settings = new FakeSettings(values);
    const timers = new FakeTimers();
    const clock = {now: () => timers.now};
    const renderer = new FakeRenderer();
    const engine = new TintEngine({settings, renderer, timers, clock, logger: silent});
    engine.start();
    engine.setScreens([LEFT, RIGHT]);
    const writes = new Debouncer(250, timers);
    const controller = new Controller({settings, engine, writes, pointerScreenId: () => pointer});
    timers.advance(1000);
    settings.writes.length = 0;
    return {settings, timers, renderer, engine, controller};
}

const stored = s => parseScreens(s.values['screens']);

test('tile click toggles on and off, keeping the values', () => {
    const {settings, controller} = setup({'enabled': true, 'linked-warmth': 3000});
    controller.toggle();
    assertEqual(settings.values['enabled'], false);
    assertEqual(settings.values['linked-warmth'], 3000);
    controller.toggle();
    assertEqual(settings.values['enabled'], true);
});

test('preset click turns on, sets the preset and fades over fade-seconds', () => {
    const {settings, timers, controller} = setup({'enabled': false, 'fade-seconds': 20});
    controller.applyPreset('night');
    assertEqual(settings.values['enabled'], true);
    assertEqual(settings.values['active-preset'], 'night');
    assertEqual(settings.values['linked-warmth'], 2300);
    assertClose(settings.values['linked-brightness'], 0.7, 1e-12);
    timers.advance(10000);
    assert(timers.count > 0, 'still fading after 10 s');
    timers.advance(10100);
    assertEqual(timers.count, 0, 'fade done after 20 s');
});

test('Off click turns off with a fade over fade-seconds', () => {
    const {settings, timers, renderer, controller} = setup({'enabled': true, 'linked-warmth': 3000, 'fade-seconds': 5});
    controller.turnOff();
    assertEqual(settings.values['enabled'], false);
    timers.advance(2500);
    assert(renderer.attached, 'still fading out');
    timers.advance(2600);
    assert(!renderer.attached, 'detached after the fade');
});

test('slider drag previews instantly and writes once after a 250 ms pause', () => {
    const {settings, timers, renderer, controller} = setup({'enabled': false});
    controller.setValue(null, 'warmth', 3000);
    controller.setValue(null, 'warmth', 2900);
    controller.setValue(null, 'warmth', 2800);
    assert(renderer.attached, 'tint shows straight away');
    assertEqual(settings.writes.length, 0, 'nothing written while dragging');
    timers.advance(300);
    assertEqual(settings.values['enabled'], true);
    assertEqual(settings.values['active-preset'], 'custom');
    assertEqual(settings.values['linked-warmth'], 2800);
    const keys = settings.writes.map(([k]) => k).sort();
    assertEqual(JSON.stringify(keys), '["enabled","linked-warmth"]', 'one batch, only changed keys');
});

test('separate-mode slider changes only its own screen', () => {
    const {settings, timers, controller} = setup({
        'enabled': true, 'linked': false,
        'screens': JSON.stringify({L: {label: 'Left screen', warmth: 6500, brightness: 1}, R: {label: 'Right screen', warmth: 6500, brightness: 1}}),
    });
    controller.setValue('L', 'brightness', 0.6);
    timers.advance(300);
    assertClose(stored(settings).L.brightness, 0.6, 1e-12);
    assertEqual(stored(settings).R.brightness, 1);
});

test('link off copies the shared values to each screen; link on takes the leftmost screen', () => {
    const {settings, controller} = setup({'enabled': true, 'linked-warmth': 3000, 'linked-brightness': 0.8});
    controller.setLinked(false);
    assertEqual(settings.values['linked'], false);
    assertEqual(stored(settings).L.warmth, 3000);
    assertEqual(stored(settings).R.warmth, 3000);
    settings.external('screens', JSON.stringify({L: {label: 'Left screen', warmth: 2500, brightness: 0.6}, R: {label: 'Right screen', warmth: 5000, brightness: 1}}));
    controller.setLinked(true);
    assertEqual(settings.values['linked'], true);
    assertEqual(settings.values['linked-warmth'], 2500);
});

test('warmer shortcut, linked: both screens, 10 mireds', () => {
    const {settings, timers, controller} = setup({'enabled': true, 'linked-warmth': 3000});
    const result = controller.step('warmth', +1);
    timers.advance(300);
    assertClose(mired(settings.values['linked-warmth']), mired(3000) + 10, 0.2);
    assertEqual(result.id, null);
});

test('warmer shortcut, separate: only the screen under the pointer', () => {
    const {settings, timers, controller} = setup({
        'enabled': true, 'linked': false,
        'screens': JSON.stringify({L: {label: 'Left screen', warmth: 3000, brightness: 1}, R: {label: 'Right screen', warmth: 3000, brightness: 1}}),
    }, 'L');
    const result = controller.step('warmth', +1);
    timers.advance(300);
    assert(stored(settings).L.warmth < 3000, 'left warmer');
    assertEqual(stored(settings).R.warmth, 3000, 'right unchanged');
    assertEqual(result.id, 'L');
});

test('held shortcut: repeats are previewed and written once', () => {
    const {settings, timers, controller} = setup({'enabled': true, 'linked-brightness': 0.9});
    for (let i = 0; i < 4; i++)
        controller.step('brightness', -1);
    assertEqual(settings.writes.length, 0);
    timers.advance(300);
    assertClose(settings.values['linked-brightness'], 0.7, 1e-9);
});

test('dimmer stops at the floor', () => {
    const {settings, timers, controller} = setup({'enabled': true, 'linked-brightness': 0.25, 'brightness-floor': 0.2});
    controller.step('brightness', -1);
    controller.step('brightness', -1);
    timers.advance(300);
    assertClose(settings.values['linked-brightness'], 0.2, 1e-9);
});

test('next preset cycles from the active one', () => {
    const {settings, controller} = setup({'enabled': true, 'active-preset': 'evening'});
    assertEqual(controller.nextPreset(), 'night');
    assertEqual(settings.values['active-preset'], 'night');
    assertEqual(controller.nextPreset(), 'day');
});

test('a step while off turns the tint on, starting from the stored values', () => {
    const {settings, timers, controller} = setup({'enabled': false, 'linked-warmth': 3000});
    controller.step('warmth', +1);
    timers.advance(300);
    assertEqual(settings.values['enabled'], true);
    assert(settings.values['linked-warmth'] < 3000);
});

test('flushing pending writes on destroy keeps the last value', () => {
    const {settings, controller} = setup({'enabled': true});
    controller.setValue(null, 'warmth', 2700);
    controller.destroy();
    assertEqual(settings.values['linked-warmth'], 2700);
});
