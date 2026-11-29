// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// DuoTint: per-monitor screen warmth and brightness for GNOME Shell 50.
//
// enable() builds, in order:
//   settings -> renderer -> engine -> screen tracker -> controller -> schedule
//   -> (when not locked) menu and shortcuts
// disable() takes them down in reverse and logs what it removed.
// GSettings is the single source of truth.

import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {StageRenderer} from './lib/attach.js';
import {Controller} from './lib/controller.js';
import {EFFECT_API} from './lib/effect.js';
import {TintEngine} from './lib/engine.js';
import {ScreenTracker} from './lib/monitors.js';
import {DuoTintIndicator} from './lib/quickSettings.js';
import {Scheduler} from './lib/schedule.js';
import {Shortcuts} from './lib/shortcuts.js';

/** Calls back after resume from suspend (logind PrepareForSleep(false)). */
function subscribeResume(callback) {
    const bus = Gio.DBus.system;
    const id = bus.signal_subscribe('org.freedesktop.login1', 'org.freedesktop.login1.Manager',
        'PrepareForSleep', '/org/freedesktop/login1', null, Gio.DBusSignalFlags.NONE,
        (_conn, _sender, _path, _iface, _signal, params) => {
            const [sleeping] = params.deepUnpack();
            if (!sleeping)
                callback();
        });
    return () => bus.signal_unsubscribe(id);
}

export default class DuoTintExtension extends Extension {
    enable() {
        this._logger = this.getLogger();
        this._settings = this.getSettings();

        if (this._settings.get_string('effect-strategy') === 'per-actor')
            this._logger.warn('effect-strategy "per-actor" is not implemented; using "stage"');

        this._renderer = new StageRenderer({
            onError: e => this._logger.error(`paint-time error: ${e.message}\n${e.stack}`),
        });
        this._engine = new TintEngine({
            settings: this._settings, renderer: this._renderer, logger: this._logger,
        });

        this._tracker = new ScreenTracker({logger: this._logger});
        // Connected before the menu, so the engine knows the new screens first.
        this._trackerId = this._tracker.connect('screens-changed',
            (_tracker, screens) => this._engine.setScreens(screens));

        this._controller = new Controller({
            settings: this._settings,
            engine: this._engine,
            pointerScreenId: () => {
                const index = global.display.get_current_monitor();
                return this._tracker?.screens.find(s => s.index === index)?.id ?? null;
            },
        });

        this._engine.start();
        this._tracker.start();

        this._scheduler = new Scheduler({
            settings: this._settings, controller: this._controller,
            subscribeResume, logger: this._logger,
        });
        this._scheduler.start();

        this._sessionId = Main.sessionMode.connect('updated', () => this._syncSessionMode());
        this._syncSessionMode();

        const s = this._settings;
        this._logger.log(`enabled: strategy ${this._renderer.strategy} via ${EFFECT_API}, ` +
            `tint ${s.get_boolean('enabled') ? 'on' : 'off'}, ${s.get_boolean('linked') ? 'linked' : 'separate'}, ` +
            `schedule ${s.get_boolean('schedule-enabled') ? 'on' : 'off'}`);
    }

    // The menu, top-bar icon and shortcuts exist only while unlocked: no
    // DuoTint controls on the lock screen.
    _syncSessionMode() {
        if (Main.sessionMode.isLocked)
            this._destroyControls();
        else
            this._createControls();
    }

    _createControls() {
        if (this._indicator)
            return;
        this._indicator = new DuoTintIndicator({
            settings: this._settings, controller: this._controller, tracker: this._tracker,
            openPreferences: () => this.openPreferences(),
        });
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
        this._shortcuts = new Shortcuts({
            settings: this._settings, controller: this._controller,
            engine: this._engine, tracker: this._tracker,
        });
        this._shortcuts.enable();
    }

    /** @returns {{keys: number, signals: number}} */
    _destroyControls() {
        const keys = this._shortcuts?.destroy() ?? 0;
        this._shortcuts = null;
        const signals = this._indicator?.destroyAll() ?? 0;
        this._indicator = null;
        return {keys, signals};
    }

    // This extension declares "session-modes": ["user", "unlock-dialog"] so
    // the tint stays on while the screen is locked, as a deliberate choice.
    // Otherwise GNOME would disable it at every lock and the lock screen
    // would be untinted. While locked, only the effect, engine, screen tracker
    // and schedule run; the menu and shortcuts are removed in
    // _syncSessionMode(). disable() is still called on logout and when the
    // user turns the extension off, and removes everything.
    disable() {
        let signals = 0, sources = 0;

        if (this._sessionId) {
            Main.sessionMode.disconnect(this._sessionId);
            this._sessionId = 0;
            signals++;
        }
        const ui = this._destroyControls();
        signals += ui.signals;

        const sch = this._scheduler?.destroy() ?? {signals: 0, sources: 0};
        this._scheduler = null;

        // Pending slider writes are flushed, not dropped, so the last value a
        // user dragged to is kept.
        sources += this._controller?.destroy() ?? 0;
        this._controller = null;

        if (this._trackerId) {
            this._tracker.disconnect(this._trackerId);
            this._trackerId = 0;
            signals++;
        }
        const t = this._tracker?.destroy() ?? {signals: 0, sources: 0};
        this._tracker = null;

        const e = this._engine?.destroy() ?? {signals: 0, sources: 0};
        this._engine = null;
        this._renderer = null; // the engine detached it
        this._settings = null;

        signals += sch.signals + t.signals + e.signals;
        sources += sch.sources + t.sources + e.sources;
        this._logger?.log(`disabled: effect removed, menu removed, ${ui.keys} shortcuts removed, ` +
            `${signals} signals disconnected, ${sources} main-loop sources removed`);
        this._logger = null;
    }
}
