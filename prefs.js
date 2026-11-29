// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// DuoTint settings window. Runs in its own process, not in GNOME Shell, so it
// may use GTK and libadwaita but never Clutter, Meta, St or Shell.

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {fillWindow} from './prefs/pages.js';

export default class DuoTintPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window.set_default_size(640, 720);
        fillWindow(window, this.getSettings());
    }
}
