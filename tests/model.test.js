import {test, assert, assertEqual, assertClose} from './lib.js';
import {
    DEFAULT_PRESETS, DEFAULT_SCHEDULE, PRESET_NAMES,
    parseScreens, parsePresets, parseSchedule,
    screenId, defaultLabels, withNewScreens, resolveTargets, lerpTargets, targetsEqual,
    applyPreset, turnOff, toggleEnabled, setSliderValue, setLinkedMode,
} from '../lib/model.js';
import {mired} from '../lib/color.js';

const same = (a, b, msg) => assertEqual(JSON.stringify(a), JSON.stringify(b), msg);

const LEFT = {id: 'AOC:27B1:G1', connector: 'DVI-I-1', x: 0, y: 0, width: 1920, height: 1080};
const RIGHT = {id: 'ACR:S271HL:L1', connector: 'DP-3', x: 1920, y: 0, width: 1920, height: 1080};

const baseState = (over = {}) => ({
    enabled: true,
    linked: true,
    linkedWarmth: 4000,
    linkedBrightness: 0.9,
    activePreset: 'custom',
    screens: {
        [LEFT.id]: {label: 'Left screen', warmth: 3000, brightness: 0.8},
        [RIGHT.id]: {label: 'Right screen', warmth: 5000, brightness: 1.0},
    },
    ...over,
});

// ---- parsing -------------------------------------------------------------

test('parseScreens reads valid JSON', () => {
    same(parseScreens('{"a":{"label":"L","warmth":3000,"brightness":0.5}}'),
        {a: {label: 'L', warmth: 3000, brightness: 0.5}});
});

test('parseScreens falls back to {} for malformed or non-object JSON', () => {
    for (const bad of ['', 'not json', '[1,2]', '"str"', '42', 'null', '{"a":', undefined, null])
        same(parseScreens(bad), {}, `input ${bad}`);
});

test('parseScreens repairs bad fields and drops non-object entries', () => {
    same(parseScreens('{"a":{"label":7,"warmth":"hot","brightness":null},"b":5,"c":[1]}'),
        {a: {label: '', warmth: 6500, brightness: 1}});
});

test('parseScreens keeps out-of-range numbers (the engine clamps, not the model)', () => {
    same(parseScreens('{"a":{"label":"x","warmth":100,"brightness":9}}'),
        {a: {label: 'x', warmth: 100, brightness: 9}});
});

test('parsePresets falls back to defaults per preset', () => {
    same(parsePresets('garbage'), DEFAULT_PRESETS);
    const p = parsePresets('{"day":{"warmth":6000,"brightness":0.95},"night":{"warmth":"x"},"bogus":{}}');
    same(p.day, {warmth: 6000, brightness: 0.95});
    same(p.evening, DEFAULT_PRESETS.evening);
    same(p.night, DEFAULT_PRESETS.night);
    same(Object.keys(p), PRESET_NAMES);
});

test('parseSchedule keeps valid entries sorted by time and drops bad ones', () => {
    same(parseSchedule('[{"preset":"night","time":"22:30"},{"preset":"day","time":"07:00"},' +
        '{"preset":"nope","time":"08:00"},{"preset":"evening","time":"25:00"},' +
        '{"preset":"evening","time":"7:5"},{"preset":"evening"}]'),
    [{preset: 'day', time: '07:00'}, {preset: 'night', time: '22:30'}]);
});

test('parseSchedule falls back to the default for malformed JSON, keeps a valid empty list', () => {
    same(parseSchedule('{'), DEFAULT_SCHEDULE);
    same(parseSchedule('{"a":1}'), DEFAULT_SCHEDULE);
    same(parseSchedule('[]'), []);
});

// ---- screens -------------------------------------------------------------

test('screenId uses the serial, or the connector when the serial is empty', () => {
    assertEqual(screenId({vendor: 'AOC', product: '27B1', serial: 'G1', connector: 'DVI-I-1'}), 'AOC:27B1:G1');
    assertEqual(screenId({vendor: 'AOC', product: '27B1', serial: '', connector: 'DVI-I-1'}), 'AOC:27B1:DVI-I-1');
});

test('defaultLabels: two side by side are Left/Right, whatever the list order', () => {
    const labels = defaultLabels([RIGHT, LEFT]);
    assertEqual(labels.get(LEFT.id), 'Left screen');
    assertEqual(labels.get(RIGHT.id), 'Right screen');
});

test('defaultLabels: stacked, single and three screens', () => {
    const top = {id: 't', x: 0, y: 0, width: 100, height: 100};
    const bottom = {id: 'b', x: 0, y: 100, width: 100, height: 100};
    const stacked = defaultLabels([bottom, top]);
    assertEqual(stacked.get('t'), 'Top screen');
    assertEqual(stacked.get('b'), 'Bottom screen');
    assertEqual(defaultLabels([LEFT]).get(LEFT.id), 'Screen');
    const third = {id: 'c', x: 3840, y: 0, width: 1920, height: 1080};
    const three = defaultLabels([third, RIGHT, LEFT]);
    same([three.get(LEFT.id), three.get(RIGHT.id), three.get('c')], ['Screen 1', 'Screen 2', 'Screen 3']);
});

test('withNewScreens adds unseen screens with a label and the shared values; keeps the rest', () => {
    const state = baseState({screens: {gone: {label: 'Old', warmth: 2000, brightness: 0.5}}});
    const {screens, added} = withNewScreens(state, [LEFT, RIGHT]);
    assertEqual(added, true);
    same(screens.gone, {label: 'Old', warmth: 2000, brightness: 0.5}, 'disconnected screen kept');
    same(screens[LEFT.id], {label: 'Left screen', warmth: 4000, brightness: 0.9});
    same(screens[RIGHT.id], {label: 'Right screen', warmth: 4000, brightness: 0.9});
});

test('withNewScreens fills in an empty label but never renames', () => {
    const state = baseState();
    state.screens[LEFT.id].label = '';
    state.screens[RIGHT.id].label = 'My Acer';
    const {screens, added} = withNewScreens(state, [LEFT, RIGHT]);
    assertEqual(added, true);
    assertEqual(screens[LEFT.id].label, 'Left screen');
    assertEqual(screens[RIGHT.id].label, 'My Acer');
    assertEqual(withNewScreens(baseState(), [LEFT, RIGHT]).added, false);
});

// ---- targets -------------------------------------------------------------

test('resolveTargets: off means neutral on every connected screen', () => {
    same(resolveTargets(baseState({enabled: false}), [LEFT, RIGHT]), {
        [LEFT.id]: {warmth: 6500, brightness: 1},
        [RIGHT.id]: {warmth: 6500, brightness: 1},
    });
});

test('resolveTargets: linked uses the shared values; separate uses each screen', () => {
    same(resolveTargets(baseState(), [LEFT, RIGHT]), {
        [LEFT.id]: {warmth: 4000, brightness: 0.9},
        [RIGHT.id]: {warmth: 4000, brightness: 0.9},
    });
    same(resolveTargets(baseState({linked: false}), [LEFT, RIGHT]), {
        [LEFT.id]: {warmth: 3000, brightness: 0.8},
        [RIGHT.id]: {warmth: 5000, brightness: 1.0},
    });
});

test('resolveTargets: a separate-mode screen with no entry uses the shared values', () => {
    same(resolveTargets(baseState({linked: false, screens: {}}), [LEFT]),
        {[LEFT.id]: {warmth: 4000, brightness: 0.9}});
});

test('lerpTargets fades warmth in mireds and brightness linearly; new screens start neutral', () => {
    const from = {a: {warmth: 6500, brightness: 1}};
    const to = {a: {warmth: 2000, brightness: 0.5}, b: {warmth: 3000, brightness: 0.6}};
    const mid = lerpTargets(from, to, 0.5);
    assertClose(mired(mid.a.warmth), (mired(6500) + mired(2000)) / 2, 1e-9);
    assertClose(mid.a.brightness, 0.75, 1e-12);
    assertClose(mid.b.brightness, 0.8, 1e-12, 'new screen starts from neutral');
    same(Object.keys(lerpTargets(from, to, 1)).sort(), ['a', 'b'], 'only target screens');
    same(lerpTargets(from, to, 1), to);
});

test('targetsEqual tolerates rounding but not real differences', () => {
    const a = {x: {warmth: 3000, brightness: 0.8}};
    assert(targetsEqual(a, {x: {warmth: 3000.0001, brightness: 0.8000001}}));
    assert(!targetsEqual(a, {x: {warmth: 3050, brightness: 0.8}}));
    assert(!targetsEqual(a, {x: {warmth: 3000, brightness: 0.8}, y: {warmth: 3000, brightness: 0.8}}));
});

// ---- actions (PLAN 5.2) --------------------------------------------------

test('preset click when linked: turns on and sets the shared values', () => {
    same(applyPreset(baseState({enabled: false}), 'night', DEFAULT_PRESETS), {
        enabled: true, activePreset: 'night', linkedWarmth: 2300, linkedBrightness: 0.7,
    });
});

test('preset click when separate: sets every screen, keeps labels', () => {
    const patch = applyPreset(baseState({linked: false}), 'evening', DEFAULT_PRESETS);
    assertEqual(patch.enabled, true);
    assertEqual(patch.activePreset, 'evening');
    same(patch.screens[LEFT.id], {label: 'Left screen', warmth: 3400, brightness: 0.9});
    same(patch.screens[RIGHT.id], {label: 'Right screen', warmth: 3400, brightness: 0.9});
    assertEqual(patch.linkedWarmth, undefined, 'shared values untouched');
});

test('unknown preset does nothing', () => {
    same(applyPreset(baseState(), 'custom', DEFAULT_PRESETS), {});
    same(applyPreset(baseState(), 'nope', DEFAULT_PRESETS), {});
});

test('Off and toggle', () => {
    same(turnOff(), {enabled: false});
    same(toggleEnabled(baseState({enabled: true})), {enabled: false});
    same(toggleEnabled(baseState({enabled: false})), {enabled: true});
});

test('moving a slider turns on and switches to custom', () => {
    same(setSliderValue(baseState({enabled: false, activePreset: 'night'}), null, 'warmth', 3100),
        {enabled: true, activePreset: 'custom', linkedWarmth: 3100});
    same(setSliderValue(baseState(), null, 'brightness', 0.6),
        {enabled: true, activePreset: 'custom', linkedBrightness: 0.6});
    const patch = setSliderValue(baseState({linked: false}), LEFT.id, 'warmth', 2500);
    same(patch.screens[LEFT.id], {label: 'Left screen', warmth: 2500, brightness: 0.8});
    same(patch.screens[RIGHT.id], {label: 'Right screen', warmth: 5000, brightness: 1.0}, 'other screen untouched');
});

test('link on -> off copies the shared values to every screen (no visible jump)', () => {
    const state = baseState();
    const patch = setLinkedMode(state, false, [LEFT, RIGHT]);
    assertEqual(patch.linked, false);
    same(patch.screens[LEFT.id], {label: 'Left screen', warmth: 4000, brightness: 0.9});
    same(patch.screens[RIGHT.id], {label: 'Right screen', warmth: 4000, brightness: 0.9});
    same(resolveTargets({...state, ...patch}, [LEFT, RIGHT]), resolveTargets(state, [LEFT, RIGHT]),
        'targets unchanged');
});

test('link off -> on takes the shared values from the leftmost connected screen', () => {
    same(setLinkedMode(baseState({linked: false}), true, [RIGHT, LEFT]),
        {linked: true, linkedWarmth: 3000, linkedBrightness: 0.8});
});

test('link off -> on with no known connected screen keeps the shared values', () => {
    same(setLinkedMode(baseState({linked: false, screens: {}}), true, [LEFT]), {linked: true});
    same(setLinkedMode(baseState({linked: false}), true, []), {linked: true});
});

test('setting link to its current value does nothing', () => {
    same(setLinkedMode(baseState({linked: true}), true, [LEFT, RIGHT]), {});
});

test('actions never mutate the state they are given', () => {
    const state = baseState({linked: false});
    const before = JSON.stringify(state);
    applyPreset(state, 'night', DEFAULT_PRESETS);
    setSliderValue(state, LEFT.id, 'warmth', 2000);
    setLinkedMode(state, true, [LEFT, RIGHT]);
    withNewScreens(state, [LEFT, RIGHT, {id: 'new', x: 4000, y: 0, width: 10, height: 10}]);
    assertEqual(JSON.stringify(state), before);
});
