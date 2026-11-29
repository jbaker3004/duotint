// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// DuoTint settings window pages. GTK4 + libadwaita only:
// no Clutter, Meta, St or Shell imports (this runs outside GNOME Shell).
// Every control reads and writes GSettings; the running extension follows.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {
    DEFAULT_PRESETS, PRESET_NAMES, parsePresets, parseSchedule, parseScreens,
    presetTitle, screenId, setScheduleTime,
} from '../lib/model.js';

export const SHORTCUTS = [
    ['toggle-tint', 'Turn tint on or off'],
    ['next-preset', 'Next preset (Day, Evening, Night)'],
    ['warmer', 'Warmer'],
    ['cooler', 'Cooler'],
    ['brighter', 'Brighter'],
    ['dimmer', 'Dimmer'],
];

const NIGHT_LIGHT_SCHEMA = 'org.gnome.settings-daemon.plugins.color';

/**
 * Tracks signal handlers so the window can disconnect them all when it closes.
 */
class Handlers {
    constructor() {
        this._list = [];
    }

    connect(obj, signal, fn) {
        this._list.push([obj, obj.connect(signal, fn)]);
    }

    disconnectAll() {
        for (const [obj, id] of this._list)
            obj.disconnect(id);
        this._list = [];
    }
}

/** A spin row kept in step with one numeric setting, both ways. */
function numberRow(handlers, settings, key, {title, subtitle, lower, upper, step, get, set}) {
    const row = new Adw.SpinRow({
        title, subtitle,
        adjustment: new Gtk.Adjustment({lower, upper, step_increment: step, page_increment: step * 10}),
        digits: 0,
    });
    let syncing = false;
    const load = () => {
        syncing = true;
        row.value = get();
        syncing = false;
    };
    load();
    handlers.connect(row, 'notify::value', () => {
        if (!syncing)
            set(row.value);
    });
    handlers.connect(settings, `changed::${key}`, load);
    return row;
}

// ---- Screens -------------------------------------------------------------

function screensPage(handlers, settings, connectedPromise) {
    const page = new Adw.PreferencesPage({title: 'Screens', icon_name: 'video-display-symbolic'});

    const group = new Adw.PreferencesGroup({
        title: 'Screens',
        description: 'Names shown in the DuoTint menu. Settings follow each physical monitor.',
    });
    page.add(group);
    let rows = [];
    let connected = new Map(); // id -> connector
    let layoutKey = null;

    const rebuild = () => {
        const screens = parseScreens(settings.get_string('screens'));
        const key = JSON.stringify([Object.keys(screens), [...connected]]);
        if (key === layoutKey)
            return;
        layoutKey = key;
        rows.forEach(r => group.remove(r));
        rows = [];
        for (const [id, entry] of Object.entries(screens)) {
            const connector = connected.get(id);
            const row = new Adw.EntryRow({
                title: `${connector ?? 'Not connected'} · ${id}`,
                text: entry.label,
                show_apply_button: true,
            });
            row.connect('apply', () => {
                const all = parseScreens(settings.get_string('screens'));
                if (all[id]) {
                    all[id].label = row.text.trim();
                    settings.set_string('screens', JSON.stringify(all));
                }
            });
            if (!connector) {
                const forget = new Gtk.Button({
                    label: 'Forget', valign: Gtk.Align.CENTER,
                    css_classes: ['flat', 'destructive-action'],
                    tooltip_text: 'Remove the saved settings for this screen',
                });
                forget.connect('clicked', () => {
                    const all = parseScreens(settings.get_string('screens'));
                    delete all[id];
                    settings.set_string('screens', JSON.stringify(all));
                });
                row.add_suffix(forget);
            }
            group.add(row);
            rows.push(row);
        }
    };
    handlers.connect(settings, 'changed::screens', rebuild);
    rebuild();
    connectedPromise.then(map => {
        connected = map;
        layoutKey = null;
        rebuild();
    }).catch(e => console.warn(`DuoTint prefs: could not list screens: ${e.message}`));

    const limits = new Adw.PreferencesGroup({title: 'Limits'});
    page.add(limits);
    limits.add(numberRow(handlers, settings, 'warmth-min', {
        title: 'Warmest allowed', subtitle: 'Kelvin. Lower is warmer and more orange',
        lower: 1000, upper: 6500, step: 50,
        get: () => settings.get_int('warmth-min'),
        set: v => settings.set_int('warmth-min', Math.round(v)),
    }));
    limits.add(numberRow(handlers, settings, 'brightness-floor', {
        title: 'Dimmest allowed', subtitle: 'Percent. DuoTint never goes below 10%',
        lower: 10, upper: 50, step: 1,
        get: () => Math.round(settings.get_double('brightness-floor') * 100),
        set: v => settings.set_double('brightness-floor', Math.round(v) / 100),
    }));
    return page;
}

// ---- Presets -------------------------------------------------------------

function presetsPage(handlers, settings) {
    const page = new Adw.PreferencesPage({title: 'Presets', icon_name: 'view-list-symbolic'});
    const update = (name, field, value) => {
        const presets = parsePresets(settings.get_string('presets'));
        presets[name][field] = value;
        settings.set_string('presets', JSON.stringify(presets));
    };
    for (const name of PRESET_NAMES) {
        const group = new Adw.PreferencesGroup({title: presetTitle(name)});
        page.add(group);
        group.add(numberRow(handlers, settings, 'presets', {
            title: 'Warmth', subtitle: 'Kelvin. 6500 is no tint',
            lower: 1000, upper: 6500, step: 50,
            get: () => parsePresets(settings.get_string('presets'))[name].warmth,
            set: v => update(name, 'warmth', Math.round(v)),
        }));
        group.add(numberRow(handlers, settings, 'presets', {
            title: 'Brightness', subtitle: 'Percent',
            lower: 10, upper: 100, step: 1,
            get: () => Math.round(parsePresets(settings.get_string('presets'))[name].brightness * 100),
            set: v => update(name, 'brightness', Math.round(v) / 100),
        }));
    }
    const reset = new Adw.PreferencesGroup();
    page.add(reset);
    const button = new Adw.ButtonRow({title: 'Reset presets to defaults'});
    button.connect('activated', () => settings.reset('presets'));
    reset.add(button);
    return page;
}

// ---- Schedule ------------------------------------------------------------

function timeRow(handlers, settings, preset) {
    const row = new Adw.ActionRow({title: presetTitle(preset)});
    const hour = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({lower: 0, upper: 23, step_increment: 1}),
        valign: Gtk.Align.CENTER, wrap: true, numeric: true, width_chars: 2,
    });
    const minute = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({lower: 0, upper: 59, step_increment: 5}),
        valign: Gtk.Align.CENTER, wrap: true, numeric: true, width_chars: 2,
    });
    // Show minutes as two digits.
    minute.connect('output', () => {
        minute.text = String(minute.adjustment.value).padStart(2, '0');
        return true;
    });
    row.add_suffix(hour);
    row.add_suffix(new Gtk.Label({label: ':'}));
    row.add_suffix(minute);

    let syncing = false;
    const load = () => {
        const entry = parseSchedule(settings.get_string('schedule')).find(e => e.preset === preset);
        const [h, m] = (entry?.time ?? DEFAULT_TIMES[preset]).split(':').map(Number);
        syncing = true;
        hour.value = h;
        minute.value = m;
        syncing = false;
    };
    const save = () => {
        if (syncing)
            return;
        const time = `${String(hour.value).padStart(2, '0')}:${String(minute.value).padStart(2, '0')}`;
        const schedule = setScheduleTime(parseSchedule(settings.get_string('schedule')), preset, time);
        settings.set_string('schedule', JSON.stringify(schedule));
    };
    load();
    handlers.connect(hour, 'value-changed', save);
    handlers.connect(minute, 'value-changed', save);
    handlers.connect(settings, 'changed::schedule', load);
    return row;
}

const DEFAULT_TIMES = {day: '07:00', evening: '19:00', night: '22:30'};

function schedulePage(handlers, settings) {
    const page = new Adw.PreferencesPage({title: 'Schedule', icon_name: 'alarm-symbolic'});
    const group = new Adw.PreferencesGroup({
        title: 'Timed presets',
        description: 'Fades to each preset at its time. A manual change lasts until the next scheduled one.',
    });
    page.add(group);
    const enabled = new Adw.SwitchRow({title: 'Use schedule'});
    settings.bind('schedule-enabled', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(enabled);
    const times = new Adw.PreferencesGroup({title: 'Start times'});
    page.add(times);
    for (const preset of PRESET_NAMES)
        times.add(timeRow(handlers, settings, preset));
    const fade = new Adw.PreferencesGroup();
    page.add(fade);
    fade.add(numberRow(handlers, settings, 'fade-seconds', {
        title: 'Fade length', subtitle: 'Seconds, for scheduled changes and preset buttons',
        lower: 0, upper: 600, step: 1,
        get: () => settings.get_int('fade-seconds'),
        set: v => settings.set_int('fade-seconds', Math.round(v)),
    }));
    return page;
}

// ---- Shortcuts -----------------------------------------------------------

const MOD_MASK = Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK |
    Gdk.ModifierType.SUPER_MASK | Gdk.ModifierType.SHIFT_MASK;
const NEEDS_ONE_OF = Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK;

/**
 * Turns a key press into an accelerator string, or explains why not.
 *
 * @returns {{accel?: string, clear?: boolean, cancel?: boolean, error?: string}}
 */
export function acceleratorFromKey(keyval, state) {
    const mods = state & MOD_MASK;
    if (mods === 0 && keyval === Gdk.KEY_Escape)
        return {cancel: true};
    if (mods === 0 && keyval === Gdk.KEY_BackSpace)
        return {clear: true};
    const lower = Gdk.keyval_to_lower(keyval);
    if (!Gtk.accelerator_valid(lower, mods))
        return {}; // a modifier on its own: keep waiting
    if ((mods & NEEDS_ONE_OF) === 0)
        return {error: 'Use at least one of Super, Ctrl or Alt, so normal typing is not taken over.'};
    return {accel: Gtk.accelerator_name(lower, mods)};
}

function captureShortcut(parent, settings, key, title) {
    const body = 'Press the new keys.\nEsc cancels. Backspace turns this shortcut off.';
    const dialog = new Adw.AlertDialog({heading: title, body});
    dialog.add_response('cancel', 'Cancel');
    const keys = new Gtk.EventControllerKey();
    keys.connect('key-pressed', (_c, keyval, _keycode, state) => {
        const r = acceleratorFromKey(keyval, state);
        if (r.cancel) {
            dialog.close();
        } else if (r.clear) {
            settings.set_strv(key, []);
            dialog.close();
        } else if (r.error) {
            dialog.body = `${r.error}\n\n${body}`;
        } else if (r.accel) {
            const clash = SHORTCUTS.find(([k]) => k !== key && settings.get_strv(k).includes(r.accel));
            if (clash) {
                dialog.body = `That is already used for “${clash[1]}”.\n\n${body}`;
            } else {
                settings.set_strv(key, [r.accel]);
                dialog.close();
            }
        }
        return true; // keep the key away from the dialog's buttons
    });
    dialog.add_controller(keys);
    dialog.present(parent);
}

function shortcutsPage(handlers, settings, parent) {
    const page = new Adw.PreferencesPage({title: 'Shortcuts', icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic'});
    const group = new Adw.PreferencesGroup({
        title: 'Keyboard shortcuts',
        description: 'Click a shortcut to change it. Warmer, cooler, brighter and dimmer act on the screen under the pointer when screens are not linked.',
    });
    page.add(group);
    for (const [key, title] of SHORTCUTS) {
        const label = new Adw.ShortcutLabel({accelerator: '', disabled_text: 'Off', valign: Gtk.Align.CENTER});
        const load = () => (label.accelerator = settings.get_strv(key)[0] ?? '');
        load();
        handlers.connect(settings, `changed::${key}`, load);
        const row = new Adw.ActionRow({title, activatable: true});
        row.add_suffix(label);
        row.connect('activated', () => captureShortcut(parent, settings, key, title));
        group.add(row);
    }
    const reset = new Adw.PreferencesGroup();
    page.add(reset);
    const button = new Adw.ButtonRow({title: 'Reset shortcuts to defaults'});
    button.connect('activated', () => SHORTCUTS.forEach(([k]) => settings.reset(k)));
    reset.add(button);
    return page;
}

// ---- Advanced ------------------------------------------------------------

const STRATEGIES = [['auto', 'Automatic (whole screen)'], ['stage', 'Whole screen']];

function nightLightSettings() {
    const source = Gio.SettingsSchemaSource.get_default();
    const schema = source?.lookup(NIGHT_LIGHT_SCHEMA, true);
    return schema ? new Gio.Settings({settings_schema: schema}) : null;
}

/** Shows `widget` only while GNOME Night Light is on (read-only check). */
function followNightLight(handlers, nightLight, widget, property = 'visible') {
    if (!nightLight) {
        widget[property] = false;
        return;
    }
    const sync = () => (widget[property] = nightLight.get_boolean('night-light-enabled'));
    sync();
    handlers.connect(nightLight, 'changed::night-light-enabled', sync);
}

function openDisplaySettings() {
    try {
        Gio.Subprocess.new(['gnome-control-center', 'display'], Gio.SubprocessFlags.NONE);
    } catch (e) {
        console.warn(`DuoTint prefs: could not open Settings: ${e.message}`);
    }
}

function advancedPage(handlers, settings, nightLight) {
    const page = new Adw.PreferencesPage({title: 'Advanced', icon_name: 'applications-engineering-symbolic'});

    const warning = new Adw.PreferencesGroup();
    page.add(warning);
    const warnRow = new Adw.ActionRow({
        title: 'GNOME Night Light is on',
        subtitle: 'It tints the right screen a second time. Turn it off in Settings → Displays → Night Light.',
        activatable: true,
    });
    warnRow.add_prefix(new Gtk.Image({icon_name: 'dialog-warning-symbolic'}));
    warnRow.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
    warnRow.connect('activated', openDisplaySettings);
    warning.add(warnRow);
    followNightLight(handlers, nightLight, warning);

    const group = new Adw.PreferencesGroup({title: 'Advanced'});
    page.add(group);

    const model = new Gtk.StringList();
    STRATEGIES.forEach(([, label]) => model.append(label));
    const strategy = new Adw.ComboRow({
        title: 'Effect method', subtitle: 'How the tint is applied', model,
    });
    let syncing = false;
    const loadStrategy = () => {
        syncing = true;
        const i = STRATEGIES.findIndex(([v]) => v === settings.get_string('effect-strategy'));
        strategy.selected = Math.max(0, i);
        syncing = false;
    };
    loadStrategy();
    handlers.connect(strategy, 'notify::selected', () => {
        if (!syncing)
            settings.set_string('effect-strategy', STRATEGIES[strategy.selected][0]);
    });
    handlers.connect(settings, 'changed::effect-strategy', loadStrategy);
    group.add(strategy);

    const outlines = new Adw.SwitchRow({title: 'Debug outlines', subtitle: 'Magenta border inside each screen, to check alignment'});
    settings.bind('debug-outlines', outlines, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(outlines);

    const icon = new Adw.SwitchRow({title: 'Top-bar icon', subtitle: 'Show a small icon while a tint is on'});
    settings.bind('show-indicator', icon, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(icon);
    return page;
}

// ---- connected screens (read-only D-Bus query) ----------------------------

/** @returns {Promise<Map<string, string>>} screen ID -> connector, for connected screens */
export function queryConnected() {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call(
            'org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig',
            'org.gnome.Mutter.DisplayConfig', 'GetCurrentState', null, null,
            Gio.DBusCallFlags.NONE, 3000, null, (conn, res) => {
                try {
                    const [, monitors] = conn.call_finish(res).recursiveUnpack();
                    const map = new Map();
                    for (const [[connector, vendor, product, serial]] of monitors)
                        map.set(screenId({connector, vendor, product, serial}), connector);
                    resolve(map);
                } catch (e) {
                    reject(e);
                }
            });
    });
}

// ---- window --------------------------------------------------------------

/**
 * Fills a preferences window. Disconnects everything when it closes.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {Gio.Settings} settings
 * @param {object} [opts]
 * @param {Promise<Map>} [opts.connected] - for tests
 * @param {?Gio.Settings} [opts.nightLight] - for tests
 */
export function fillWindow(window, settings, opts = {}) {
    const handlers = new Handlers();
    const connected = opts.connected ?? queryConnected();
    const nightLight = 'nightLight' in opts ? opts.nightLight : nightLightSettings();

    const screens = screensPage(handlers, settings, connected);
    // Night Light warning on the first page too, so it cannot be missed.
    const banner = new Adw.Banner({
        title: 'GNOME Night Light is on and tints the right screen a second time',
        button_label: 'Open Settings',
    });
    banner.connect('button-clicked', openDisplaySettings);
    followNightLight(handlers, nightLight, banner, 'revealed');
    screens.banner = banner;

    window.add(screens);
    window.add(presetsPage(handlers, settings));
    window.add(schedulePage(handlers, settings));
    window.add(shortcutsPage(handlers, settings, window));
    window.add(advancedPage(handlers, settings, nightLight));
    window.connect('close-request', () => {
        handlers.disconnectAll();
        return false;
    });
    return {banner, handlers};
}
