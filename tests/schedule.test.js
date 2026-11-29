// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

import {test, assert, assertEqual} from './lib.js';
import {FakeSettings, FakeTimers} from './fakes.js';
import {Scheduler} from '../lib/schedule.js';

const SCHEDULE = '[{"preset":"day","time":"07:00"},{"preset":"evening","time":"19:00"},{"preset":"night","time":"22:30"}]';
const silent = {log() {}, warn() {}, error() {}};

function setup(values = {}, hhmm = '12:00') {
    const settings = new FakeSettings({'schedule-enabled': true, 'schedule': SCHEDULE, ...values});
    const timers = new FakeTimers();
    let clock = hhmm;
    const applied = [];
    const controller = {applyPreset: name => applied.push(name)};
    let resume = null, unsubscribed = false;
    const scheduler = new Scheduler({
        settings, controller, timers, logger: silent,
        now: () => {
            const [h, m] = clock.split(':').map(Number);
            return new Date(2026, 10, 29, h, m, 0);
        },
        subscribeResume: cb => {
            resume = cb;
            return () => (unsubscribed = true);
        },
    });
    scheduler.start();
    return {
        settings, timers, applied, scheduler,
        setTime: t => (clock = t),
        resume: () => resume(),
        get unsubscribed() { return unsubscribed; },
    };
}

test('on start, the preset in force now is applied once', () => {
    const {applied, timers} = setup({}, '20:15');
    assertEqual(JSON.stringify(applied), '["evening"]');
    timers.advance(5 * 60 * 1000, 1000);
    assertEqual(applied.length, 1, 'not re-applied every minute');
});

test('schedule off: nothing is applied and no timer runs', () => {
    const {applied, timers} = setup({'schedule-enabled': false});
    timers.advance(60 * 60 * 1000, 1000);
    assertEqual(applied.length, 0);
    assertEqual(timers.count, 0);
});

test('the next entry is applied within a minute of its time', () => {
    const {applied, timers, setTime} = setup({}, '22:29');
    assertEqual(JSON.stringify(applied), '["evening"]');
    setTime('22:30');
    timers.advance(60 * 1000, 1000);
    assertEqual(JSON.stringify(applied), '["evening","night"]');
});

test('a manual change is not undone until the next scheduled change', () => {
    const {applied, timers, setTime} = setup({}, '19:30');
    // the user picks Day by hand; the scheduler does not know or care
    setTime('21:00');
    timers.advance(10 * 60 * 1000, 1000);
    assertEqual(JSON.stringify(applied), '["evening"]', 'evening not re-applied');
    setTime('22:31');
    timers.advance(60 * 1000, 1000);
    assertEqual(applied[applied.length - 1], 'night');
});

test('resume from suspend checks immediately', () => {
    const t = setup({}, '18:00');
    t.setTime('23:10'); // slept through 19:00 and 22:30
    t.resume();
    assertEqual(JSON.stringify(t.applied), '["day","night"]');
});

test('resume with no change applies nothing (keeps a manual choice)', () => {
    const t = setup({}, '12:00');
    t.setTime('13:00');
    t.resume();
    assertEqual(t.applied.length, 1);
});

test('turning the schedule on applies the current preset at once; off stops the timer', () => {
    const {settings, applied, timers} = setup({'schedule-enabled': false}, '23:00');
    settings.external('schedule-enabled', true);
    assertEqual(JSON.stringify(applied), '["night"]');
    assert(timers.count > 0, 'timer running');
    settings.external('schedule-enabled', false);
    assertEqual(timers.count, 0, 'timer removed');
});

test('editing the times so a different entry is now active applies it, after the edits settle', () => {
    const {settings, applied, timers} = setup({}, '20:00');
    settings.external('schedule', '[{"preset":"day","time":"07:00"},{"preset":"night","time":"19:30"}]');
    assertEqual(JSON.stringify(applied), '["evening"]', 'not applied mid-edit');
    timers.advance(2100, 100);
    assertEqual(JSON.stringify(applied), '["evening","night"]');
});

test('clicking through times in the settings window applies only the final result', () => {
    // Found in testing: each spin-button click saved the schedule and flipped Day/Night.
    const {settings, applied, timers} = setup({}, '17:39');
    assertEqual(JSON.stringify(applied), '["day"]');
    for (const t of ['18:39', '17:39', '17:34', '17:29', '18:29', '17:39']) {
        settings.external('schedule', JSON.stringify([
            {preset: 'day', time: '07:00'}, {preset: 'night', time: t}, {preset: 'evening', time: '19:00'}]));
        timers.advance(300, 100);
    }
    assertEqual(JSON.stringify(applied), '["day"]', 'nothing applied while clicking');
    timers.advance(2100, 100);
    assertEqual(JSON.stringify(applied), '["day","night"]', 'only the final time counts');
});

test('malformed schedule JSON falls back to the default schedule', () => {
    const {applied} = setup({'schedule': '{oops'}, '23:00');
    assertEqual(JSON.stringify(applied), '["night"]');
});

test('destroy removes the timer and the resume subscription', () => {
    const t = setup({}, '12:00');
    const summary = t.scheduler.destroy();
    assertEqual(t.timers.count, 0);
    assert(t.unsubscribed, 'resume unsubscribed');
    assertEqual(t.settings.handlerCount, 0);
    assertEqual(summary.sources, 1);
    assertEqual(summary.signals, 2);
});

test('destroy also removes a pending edit check', () => {
    const t = setup({}, '12:00');
    t.settings.external('schedule', '[]');
    const summary = t.scheduler.destroy();
    assertEqual(t.timers.count, 0);
    assertEqual(summary.sources, 2);
});
