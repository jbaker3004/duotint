// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Timed presets.
//
// Checks once a minute, immediately on start, when the schedule is switched on,
// 2 s after the times stop being edited, and on resume from suspend. This corrects itself after suspend
// without exact timers. A preset is applied only when the entry in force
// *changes*, so a manual choice stays until the next scheduled change.
//
// No GNOME Shell imports: timers, clock and the resume signal are passed in.

import {parseSchedule, activeScheduleEntry} from './model.js';
import {glibTimers} from './timers.js';

const CHECK_MS = 60 * 1000;

/**
 * Edits to the times are acted on only after they stop for this long. The
 * settings window saves on every spin-button click, and acting on each
 * in-between time flipped the screens between presets (found in testing).
 */
const EDIT_SETTLE_MS = 2000;

export class Scheduler {
    /**
     * @param {object} p
     * @param {Gio.Settings} p.settings
     * @param {{applyPreset(name: string)}} p.controller
     * @param {function(function()): function()} p.subscribeResume - calls back
     *   after resume from suspend; returns an unsubscribe function
     * @param {function(): Date} [p.now]
     */
    constructor({settings, controller, subscribeResume, logger, timers = glibTimers, now = () => new Date()}) {
        this._settings = settings;
        this._controller = controller;
        this._subscribeResume = subscribeResume;
        this._logger = logger;
        this._timers = timers;
        this._now = now;
        this._timerId = 0;
        this._editId = 0;
        this._settingsId = 0;
        this._unsubscribeResume = null;
        this._lastKey = null;
    }

    start() {
        this._settingsId = this._settings.connect('changed', (_s, key) => {
            if (key === 'schedule-enabled')
                this._sync();
            else if (key === 'schedule')
                this._scheduleEditCheck();
        });
        this._unsubscribeResume = this._subscribeResume(() => this._check());
        this._sync();
    }

    _sync() {
        const on = this._settings.get_boolean('schedule-enabled');
        if (on && !this._timerId) {
            this._lastKey = null; // switching on applies the current preset
            this._timerId = this._timers.add(CHECK_MS, () => {
                this._check();
                return true;
            });
        } else if (!on && this._timerId) {
            this._timers.remove(this._timerId);
            this._timerId = 0;
        }
        if (on)
            this._check();
    }

    _scheduleEditCheck() {
        if (this._editId)
            this._timers.remove(this._editId);
        this._editId = this._timers.add(EDIT_SETTLE_MS, () => {
            this._editId = 0;
            this._check();
            return false;
        });
    }

    _check() {
        if (!this._timerId)
            return; // schedule is off
        const schedule = parseSchedule(this._settings.get_string('schedule'));
        const d = this._now();
        const entry = activeScheduleEntry(schedule, d.getHours() * 60 + d.getMinutes());
        if (!entry)
            return;
        const key = `${entry.time} ${entry.preset}`;
        if (key === this._lastKey)
            return;
        this._lastKey = key;
        this._logger.log(`schedule: ${entry.preset} (from ${entry.time})`);
        this._controller.applyPreset(entry.preset);
    }

    /** @returns {{signals: number, sources: number}} */
    destroy() {
        let signals = 0, sources = 0;
        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
            signals++;
        }
        if (this._unsubscribeResume) {
            this._unsubscribeResume();
            this._unsubscribeResume = null;
            signals++;
        }
        if (this._timerId) {
            this._timers.remove(this._timerId);
            this._timerId = 0;
            sources++;
        }
        if (this._editId) {
            this._timers.remove(this._editId);
            this._editId = 0;
            sources++;
        }
        this._settings = null;
        this._controller = null;
        return {signals, sources};
    }
}
