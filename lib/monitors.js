// Screen list: geometry from Main.layoutManager.monitors, identity from
// Mutter's DisplayConfig D-Bus interface (queried asynchronously).
//
// Minimal Stage 1 version (S1.3). Stable IDs, labels and hotplug handling
// come in S2.2.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BUS_NAME = 'org.gnome.Mutter.DisplayConfig';
const OBJECT_PATH = '/org/gnome/Mutter/DisplayConfig';
const INTERFACE = 'org.gnome.Mutter.DisplayConfig';

/**
 * @param {?Gio.Cancellable} cancellable
 * @returns {Promise<Array<{index, x, y, width, height, connector, vendor, product, serial}>>}
 *   sorted left to right, then top to bottom. Identity fields are '' when
 *   Mutter reports no matching logical monitor.
 */
export async function queryScreens(cancellable = null) {
    const reply = await Gio.DBus.session.call(
        BUS_NAME, OBJECT_PATH, INTERFACE, 'GetCurrentState',
        null, new GLib.VariantType('(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})'),
        Gio.DBusCallFlags.NONE, 3000, cancellable);

    // (serial, monitors, logical_monitors, properties)
    const [, , logicalMonitors] = reply.recursiveUnpack();

    const screens = Main.layoutManager.monitors.map(m => {
        // Logical monitor: (x, y, scale, transform, primary, [(connector, vendor, product, serial)], props)
        const logical = logicalMonitors.find(l => l[0] === m.x && l[1] === m.y);
        const [connector, vendor, product, serial] = logical?.[5]?.[0] ?? ['', '', '', ''];
        return {
            index: m.index, x: m.x, y: m.y, width: m.width, height: m.height,
            connector, vendor, product, serial,
        };
    });
    screens.sort((a, b) => a.x - b.x || a.y - b.y);
    return screens;
}

/** One line for the log, e.g. "DVI-I-1 AOC 27B1 0,0 1920x1080". */
export function describeScreen(s) {
    return `${s.connector || '?'} ${s.vendor} ${s.product} ${s.x},${s.y} ${s.width}x${s.height}`;
}
