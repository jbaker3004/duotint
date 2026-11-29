// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Off-screen check of the settings window (make prefs-check). Builds every
// page against in-memory settings (nothing is written to the real dconf
// database and no window is shown), then drives a few controls.
// Needs a graphical session (GTK needs a display), so it is not part of
// `make test`.

import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

import {fillWindow, acceleratorFromKey} from '../prefs/pages.js';
import {parsePresets, parseSchedule, parseScreens} from '../lib/model.js';

Adw.init();

const dir = GLib.build_filenamev([GLib.path_get_dirname(GLib.path_get_dirname(
    GLib.filename_from_uri(import.meta.url)[0])), 'schemas']);
const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
const memory = () => Gio.memory_settings_backend_new();
const settings = new Gio.Settings({settings_schema: source.lookup('org.gnome.shell.extensions.duotint', false), backend: memory()});
const nlSchema = Gio.SettingsSchemaSource.get_default().lookup('org.gnome.settings-daemon.plugins.color', true);
const nightLight = new Gio.Settings({settings_schema: nlSchema, backend: memory()});

settings.set_string('screens', JSON.stringify({
    'AOC:27B1:G1': {label: 'Left screen', warmth: 3000, brightness: 0.8},
    'OLD:0:X': {label: 'Gone', warmth: 6500, brightness: 1},
}));

let failed = 0;
const check = (ok, msg) => {
    print(`  ${ok ? 'ok  ' : 'FAIL'}  ${msg}`);
    if (!ok)
        failed++;
};

function* walk(w) {
    yield w;
    for (let c = w.get_first_child(); c; c = c.get_next_sibling())
        yield* walk(c);
}
const find = (root, type, title) => [...walk(root)].filter(w => w instanceof type && (title === undefined || w.title === title));

const window = new Adw.PreferencesWindow();
const {banner} = fillWindow(window, settings, {
    connected: Promise.resolve(new Map([['AOC:27B1:G1', 'DVI-I-1']])),
    nightLight,
});
await new Promise(r => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (r(), GLib.SOURCE_REMOVE)));

const pages = find(window, Adw.PreferencesPage).map(p => p.title).filter(Boolean); // skip the built-in search page
check(JSON.stringify(pages) === '["Screens","Presets","Schedule","Shortcuts","Advanced"]', `five pages: ${pages}`);

// Screens
const entries = find(window, Adw.EntryRow);
check(entries.some(r => r.title === 'DVI-I-1 · AOC:27B1:G1' && r.text === 'Left screen'), 'connected screen row with connector');
const gone = entries.find(r => r.title.startsWith('Not connected'));
check(gone !== undefined, 'disconnected screen shown as not connected');
check(find(gone, Gtk.Button).some(b => b.label === 'Forget'), 'Forget button only on the disconnected screen');
check(!find(entries.find(r => r.text === 'Left screen'), Gtk.Button).some(b => b.label === 'Forget'), 'no Forget on a connected screen');
const left = entries.find(r => r.text === 'Left screen');
left.text = 'Plugable';
left.emit('apply');
check(parseScreens(settings.get_string('screens'))['AOC:27B1:G1'].label === 'Plugable', 'renaming writes the label');
find(gone, Gtk.Button).find(b => b.label === 'Forget').emit('clicked');
check(!('OLD:0:X' in parseScreens(settings.get_string('screens'))), 'Forget removes the saved screen');

// Limits
const warmest = find(window, Adw.SpinRow, 'Warmest allowed')[0];
check(warmest.value === 1000, `warmest shows 1000 (got ${warmest.value})`);
warmest.value = 1900;
check(settings.get_int('warmth-min') === 1900, 'warmest writes warmth-min');
const dimmest = find(window, Adw.SpinRow, 'Dimmest allowed')[0];
dimmest.value = 30;
check(Math.abs(settings.get_double('brightness-floor') - 0.3) < 1e-9, 'dimmest writes brightness-floor as a fraction');
settings.set_int('warmth-min', 2000);
check(warmest.value === 2000, 'row follows an outside change');

// Presets
const warmthRows = find(window, Adw.SpinRow, 'Warmth');
check(warmthRows.length === 3, 'three preset warmth rows');
warmthRows[2].value = 2000; // Night
check(parsePresets(settings.get_string('presets')).night.warmth === 2000, 'night warmth written');
check(parsePresets(settings.get_string('presets')).day.warmth === 6500, 'day untouched');
find(window, Adw.ButtonRow, 'Reset presets to defaults')[0].emit('activated');
check(parsePresets(settings.get_string('presets')).night.warmth === 2300, 'reset restores presets');

// Schedule
const nightRow = find(window, Adw.ActionRow, 'Night').find(r => find(r, Gtk.SpinButton).length === 2);
const [hour, minute] = find(nightRow, Gtk.SpinButton);
check(hour.value === 22 && minute.value === 30, `night time shows 22:30 (got ${hour.value}:${minute.value})`);
hour.value = 23;
check(parseSchedule(settings.get_string('schedule')).find(e => e.preset === 'night').time === '23:30', 'changing the hour writes the schedule');
const useSchedule = find(window, Adw.SwitchRow, 'Use schedule')[0];
useSchedule.active = true;
check(settings.get_boolean('schedule-enabled'), 'schedule switch bound');

// Shortcuts
const labels = find(window, Adw.ShortcutLabel);
check(labels.length === 6, 'six shortcut rows');
check(labels[0].accelerator === '<Super><Alt>d', `toggle shows its keys (got ${labels[0].accelerator})`);
const S = Gdk.ModifierType;
const a = acceleratorFromKey(Gdk.KEY_t, S.SUPER_MASK | S.ALT_MASK);
check(a.accel !== undefined && Gtk.accelerator_parse(a.accel)[1] === Gdk.KEY_t, `Super+Alt+T captured as ${a.accel}`);
check(acceleratorFromKey(Gdk.KEY_T, S.SUPER_MASK | S.SHIFT_MASK).accel?.toLowerCase().includes('shift'), 'Shift is kept');
check(acceleratorFromKey(Gdk.KEY_Escape, 0).cancel === true, 'Esc cancels');
check(acceleratorFromKey(Gdk.KEY_BackSpace, 0).clear === true, 'Backspace clears');
check(acceleratorFromKey(Gdk.KEY_d, 0).error !== undefined, 'a plain letter is refused');
check(acceleratorFromKey(Gdk.KEY_Shift_L, S.SHIFT_MASK).accel === undefined, 'a lone modifier keeps waiting');
settings.set_strv('warmer', ['<Super><Alt>w']);
check(labels[2].accelerator === '<Super><Alt>w', 'label follows a changed shortcut');
find(window, Adw.ButtonRow, 'Reset shortcuts to defaults')[0].emit('activated');
check(settings.get_strv('warmer')[0] === '<Super><Alt>Right', 'reset restores shortcuts');

// Advanced and Night Light warning
check(banner.revealed === false, 'banner hidden while Night Light is off');
const warnGroup = find(window, Adw.ActionRow, 'GNOME Night Light is on')[0].get_ancestor(Adw.PreferencesGroup);
check(warnGroup.visible === false, 'Advanced warning hidden while Night Light is off');
nightLight.set_boolean('night-light-enabled', true);
check(banner.revealed === true && warnGroup.visible === true, 'both appear when Night Light turns on');
nightLight.set_boolean('night-light-enabled', false);
check(banner.revealed === false && warnGroup.visible === false, 'both go when it turns off');
const strategy = find(window, Adw.ComboRow, 'Effect method')[0];
strategy.selected = 1;
check(settings.get_string('effect-strategy') === 'stage', 'strategy combo writes stage');

// A window that was never shown gets no close-request from close(); send it as GTK would.
window.emit('close-request');
settings.set_int('warmth-min', 1500);
check(warmest.value === 2000, 'rows stop following settings after the window closes');

print(`\n${failed === 0 ? 'all checks passed' : `${failed} failed`}`);
System.exit(failed ? 1 : 0);
