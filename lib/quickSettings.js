// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Quick Settings tile and menu.
//
// The menu never changes anything itself: every control calls the Controller,
// which writes GSettings. The menu then follows GSettings. A "syncing" guard
// stops slider updates from being sent back as new changes,
// and a slider being dragged is never moved by a settings update.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';
import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';

import {clampWarmth, clampBrightness} from './color.js';
import {
    PRESET_NAMES, presetSubtitle, presetTitle,
    warmthToSlider, sliderToWarmth, brightnessToSlider, sliderToBrightness,
    formatWarmth, formatBrightness,
} from './model.js';
import {readState, readLimits} from './store.js';

const ICON = 'display-brightness-symbolic';

/** A "Name ... value" row above a slider, like GNOME's own menus. */
const ValueSlider = GObject.registerClass(
class DuoTintValueSlider extends PopupMenu.PopupBaseMenuItem {
    _init(name, {toPosition, fromPosition, format, onChange}) {
        super._init({activate: false, style_class: 'duotint-slider-item'});
        this.orientation = Clutter.Orientation.VERTICAL;

        this._toPosition = toPosition;
        this._fromPosition = fromPosition;
        this._format = format;
        this._syncing = false;
        this._dragging = false;

        const row = new St.BoxLayout({x_expand: true});
        row.add_child(new St.Label({text: name, x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        this._valueLabel = new St.Label({style_class: 'duotint-value', y_align: Clutter.ActorAlign.CENTER});
        row.add_child(this._valueLabel);
        this.add_child(row);

        this._slider = new Slider.Slider(0);
        this._slider.accessible_name = name;
        this.add_child(this._slider);

        this._slider.connect('notify::value', () => {
            if (this._syncing)
                return;
            const value = this._fromPosition(this._slider.value);
            this._valueLabel.text = this._format(value);
            onChange(value);
        });
        this._slider.connect('drag-begin', () => (this._dragging = true));
        this._slider.connect('drag-end', () => (this._dragging = false));
    }

    /** Show a value from settings, unless the user is dragging this slider. */
    setValue(value) {
        if (this._dragging)
            return;
        this._syncing = true;
        this._slider.value = this._toPosition(value);
        this._syncing = false;
        this._valueLabel.text = this._format(value);
    }
});

const DuoTintToggle = GObject.registerClass(
class DuoTintToggle extends QuickSettings.QuickMenuToggle {
    _init({settings, controller, tracker, openPreferences}) {
        super._init({title: 'DuoTint', iconName: ICON, toggleMode: false});

        this._settings = settings;
        this._controller = controller;
        this._tracker = tracker;
        this._syncing = false;
        this._layoutKey = null;
        this._sliders = [];

        this.connect('clicked', () => this._controller.toggle());

        // Preset chips
        const chipsItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        const chips = new St.BoxLayout({style_class: 'duotint-chips', x_expand: true});
        this._chips = new Map();
        for (const name of [...PRESET_NAMES, 'off']) {
            const chip = new St.Button({
                label: name === 'off' ? 'Off' : presetTitle(name),
                style_class: 'button duotint-chip',
                can_focus: true,
                x_expand: true,
            });
            chip.connect('clicked', () => {
                if (name === 'off')
                    this._controller.turnOff();
                else
                    this._controller.applyPreset(name);
            });
            chips.add_child(chip);
            this._chips.set(name, chip);
        }
        chipsItem.add_child(chips);
        this.menu.addMenuItem(chipsItem);

        // Link screens
        this._linkItem = new PopupMenu.PopupSwitchMenuItem('Link screens', true);
        this._linkItem.connect('toggled', (_item, state) => {
            if (!this._syncing)
                this._controller.setLinked(state);
        });
        this.menu.addMenuItem(this._linkItem);

        // Screen sections (rebuilt when the layout changes)
        this._section = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._section);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Settings…', () => {
            Main.panel.closeQuickSettings();
            openPreferences();
        });

        this._settingsId = this._settings.connect('changed', () => this._sync());
        this._trackerId = this._tracker.connect('screens-changed', () => this._sync());
        this.connect('destroy', () => this._onDestroy());

        this._sync();
    }

    _onDestroy() {
        if (this._settingsId)
            this._settings.disconnect(this._settingsId);
        if (this._trackerId)
            this._tracker.disconnect(this._trackerId);
        this._settingsId = 0;
        this._trackerId = 0;
        this._settings = null;
        this._controller = null;
        this._tracker = null;
    }

    _sync() {
        if (!this._settings)
            return;
        const state = readState(this._settings);
        const limits = readLimits(this._settings);
        const subtitle = presetSubtitle(state);

        this._syncing = true;
        try {
            this.checked = state.enabled;
            this.subtitle = subtitle;
            this.menu.setHeader(ICON, 'DuoTint', subtitle);
            for (const [name, chip] of this._chips)
                chip.checked = name === 'off' ? !state.enabled : state.enabled && state.activePreset === name;
            this._linkItem.setToggleState(state.linked);

            this._rebuildIfNeeded(state);
            for (const s of this._sliders) {
                const values = s.id === null
                    ? {warmth: state.linkedWarmth, brightness: state.linkedBrightness}
                    : state.screens[s.id] ?? {warmth: state.linkedWarmth, brightness: state.linkedBrightness};
                s.item.setValue(s.field === 'warmth'
                    ? clampWarmth(values.warmth, limits.warmthMin)
                    : clampBrightness(values.brightness, limits.brightnessFloor));
            }
        } finally {
            this._syncing = false;
        }
    }

    // Rebuilding destroys the sliders, so only do it when the set of sections
    // or their labels change, never on a value change.
    _rebuildIfNeeded(state) {
        const screens = this._tracker.screens;
        const sections = state.linked
            ? [{id: null, title: screens.length > 1 ? 'Both screens' : 'Screen'}]
            : screens.map(s => ({
                id: s.id,
                title: `${state.screens[s.id]?.label || 'Screen'} · ${s.connector || '?'}`,
            }));
        const key = JSON.stringify(sections);
        if (key === this._layoutKey)
            return;
        this._layoutKey = key;

        this._section.removeAll();
        this._sliders = [];
        for (const {id, title} of sections) {
            this._section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(title));
            this._addSlider(id, 'warmth', 'Warmth');
            this._addSlider(id, 'brightness', 'Brightness');
        }
    }

    _addSlider(id, field, name) {
        const limits = () => readLimits(this._settings);
        const item = field === 'warmth'
            ? new ValueSlider(name, {
                toPosition: k => warmthToSlider(k, limits().warmthMin),
                fromPosition: p => Math.round(sliderToWarmth(p, limits().warmthMin)),
                format: formatWarmth,
                onChange: v => this._controller.setValue(id, field, v),
            })
            : new ValueSlider(name, {
                toPosition: b => brightnessToSlider(b, limits().brightnessFloor),
                fromPosition: p => sliderToBrightness(p, limits().brightnessFloor),
                format: formatBrightness,
                onChange: v => this._controller.setValue(id, field, v),
            });
        this._section.addMenuItem(item);
        this._sliders.push({id, field, item});
    }
});

/** Top-bar icon (shown while tinting, if show-indicator is on) plus the tile. */
export const DuoTintIndicator = GObject.registerClass(
class DuoTintIndicator extends QuickSettings.SystemIndicator {
    _init({settings, controller, tracker, openPreferences}) {
        super._init();
        this._settings = settings;

        this._icon = this._addIndicator();
        this._icon.icon_name = ICON;

        this.quickSettingsItems.push(new DuoTintToggle({settings, controller, tracker, openPreferences}));

        this._settingsId = settings.connect('changed', (_s, key) => {
            if (key === 'enabled' || key === 'show-indicator')
                this._syncIcon();
        });
        this._syncIcon();
    }

    _syncIcon() {
        this._icon.visible = this._settings.get_boolean('enabled') &&
            this._settings.get_boolean('show-indicator');
    }

    /** @returns {number} signals disconnected (here and in the tile) */
    destroyAll() {
        let signals = 0;
        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
            signals++;
        }
        for (const item of this.quickSettingsItems) {
            signals += (item._settingsId ? 1 : 0) + (item._trackerId ? 1 : 0);
            // GNOME 50 puts the item's menu in a separate overlay and does not
            // destroy it with the item (checked in js/ui/quickSettings.js), so
            // destroy it here or it would be left behind after every disable.
            item.menu?.destroy();
            item.destroy();
        }
        this.quickSettingsItems = [];
        this._settings = null;
        this.destroy();
        return signals;
    }
});
