// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Screen list: geometry from Main.layoutManager.monitors, identity from
// Mutter's DisplayConfig D-Bus interface (queried asynchronously).
//
// ScreenTracker emits 'screens-changed' (screens) whenever the list changes.
// Each screen: {id, index, connector, vendor, product, serial, x, y, width, height}.
// IDs follow the physical monitor (lib/model.js screenId), so settings survive
// the Plugable unit reconnecting under another connector name.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {screenId} from './model.js';
import {glibTimers} from './timers.js';

const BUS_NAME = 'org.gnome.Mutter.DisplayConfig';
const OBJECT_PATH = '/org/gnome/Mutter/DisplayConfig';
const INTERFACE = 'org.gnome.Mutter.DisplayConfig';
const REPLY_TYPE = '(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})';

/** DisplayLink screens can take a few seconds to come back after resume or replug. */
const RETRY_MS = 2000;

/**
 * @param {?Gio.Cancellable} cancellable
 * @returns {Promise<Array>} screens sorted left to right, then top to bottom.
 *   Identity fields are '' when Mutter reports no matching logical monitor.
 */
export async function queryScreens(cancellable = null) {
    const reply = await Gio.DBus.session.call(
        BUS_NAME, OBJECT_PATH, INTERFACE, 'GetCurrentState',
        null, new GLib.VariantType(REPLY_TYPE),
        Gio.DBusCallFlags.NONE, 3000, cancellable);

    // (serial, monitors, logical_monitors, properties)
    const [, , logicalMonitors] = reply.recursiveUnpack();
    return withGeometry(m => {
        // Logical monitor: (x, y, scale, transform, primary, [(connector, vendor, product, serial)], props)
        const logical = logicalMonitors.find(l => l[0] === m.x && l[1] === m.y);
        return logical?.[5]?.[0] ?? ['', '', '', ''];
    });
}

function withGeometry(identify) {
    const screens = Main.layoutManager.monitors.map(m => {
        const [connector, vendor, product, serial] = identify(m);
        const s = {index: m.index, x: m.x, y: m.y, width: m.width, height: m.height,
            connector, vendor, product, serial};
        s.id = connector ? screenId(s) : `unknown:${m.index}`;
        return s;
    });
    screens.sort((a, b) => a.x - b.x || a.y - b.y);
    return screens;
}

/** One line for the log, e.g. "DVI-I-1 AOC 27B1 0,0 1920x1080". */
export function describeScreen(s) {
    return `${s.connector || '?'} ${s.vendor} ${s.product} ${s.x},${s.y} ${s.width}x${s.height}`;
}

const fingerprint = list => JSON.stringify(list.map(s => [s.id, s.connector, s.x, s.y, s.width, s.height]));

export class ScreenTracker extends EventEmitter {
    constructor({logger, timers = glibTimers}) {
        super();
        this._logger = logger;
        this._timers = timers;
        this._screens = [];
        this._seen = new Set();
        this._generation = 0;
        this._retryId = 0;
        this._monitorsChangedId = 0;
        this._cancellable = new Gio.Cancellable();
    }

    start() {
        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed',
            () => this._refresh(true));
        this._refresh(true);
    }

    get screens() {
        return this._screens;
    }

    async _refresh(allowRetry) {
        const generation = ++this._generation;
        let screens;
        try {
            screens = await queryScreens(this._cancellable);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return;
            // Without identities, tint by position only, so the screens still work.
            this._logger.warn(`could not read screen identities: ${e.message}`);
            screens = withGeometry(() => ['', '', '', '']);
        }
        if (!this._cancellable || generation !== this._generation)
            return; // destroyed, or a newer refresh is on its way

        const ids = new Set(screens.map(s => s.id));
        const missing = [...this._seen].filter(id => !ids.has(id));
        screens.forEach(s => this._seen.add(s.id));
        if (missing.length > 0 && allowRetry && !this._retryId) {
            this._retryId = this._timers.add(RETRY_MS, () => {
                this._retryId = 0;
                this._refresh(false);
                return false;
            });
        }

        if (fingerprint(screens) === fingerprint(this._screens))
            return;
        this._screens = screens;
        this._logger.log(`screens: ${screens.map(describeScreen).join('; ') || 'none'}`);
        this.emit('screens-changed', screens);
    }

    /** @returns {{signals: number, sources: number}} */
    destroy() {
        let signals = 0, sources = 0;
        this._cancellable?.cancel();
        this._cancellable = null;
        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
            signals++;
        }
        if (this._retryId) {
            this._timers.remove(this._retryId);
            this._retryId = 0;
            sources++;
        }
        return {signals, sources};
    }
}
