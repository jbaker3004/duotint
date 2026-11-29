// DuoTint: per-monitor screen warmth and brightness for GNOME Shell 50.
//
// STAGE 1 SPIKE (S1.4). Values are hard-coded to prove the effect works on
// both screens: the Plugable/DisplayLink screen (DVI-I-1) gets 3000 K at 80%,
// every other screen is left neutral, and debug outlines are on. Settings,
// presets and the menu come in Stages 2 and 3.

import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {multipliers} from './lib/color.js';
import {DuoTintEffect} from './lib/effect.js';
import {StageAttachment} from './lib/attach.js';
import {queryScreens, describeScreen} from './lib/monitors.js';

const SPIKE_CONNECTOR = 'DVI-I-1';
const SPIKE_KELVIN = 3000;
const SPIKE_BRIGHTNESS = 0.8;
const SPIKE_DEBUG_OUTLINES = true;

export default class DuoTintExtension extends Extension {
    enable() {
        this._logger = this.getLogger();
        this._cancellable = new Gio.Cancellable();
        this._generation = 0;

        this._effect = new DuoTintEffect();
        this._effect.setErrorHandler(e => this._logger.error(`paint-time error: ${e.message}\n${e.stack}`));
        this._effect.setDebug(SPIKE_DEBUG_OUTLINES);

        this._attachment = new StageAttachment(this._effect);
        this._attachment.attach();

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed',
            () => this._refreshScreens());
        this._refreshScreens();

        this._logger.log(`enabled (spike): strategy ${this._attachment.strategy}, ` +
            `tinting ${SPIKE_CONNECTOR} at ${SPIKE_KELVIN} K / ${SPIKE_BRIGHTNESS * 100}%, ` +
            `outlines ${SPIKE_DEBUG_OUTLINES ? 'on' : 'off'}`);
    }

    async _refreshScreens() {
        const generation = ++this._generation;
        try {
            const screens = await queryScreens(this._cancellable);
            // Ignore stale answers and answers that arrive after disable().
            if (!this._effect || generation !== this._generation)
                return;

            const neutral = [1, 1, 1];
            const tinted = multipliers(SPIKE_KELVIN, SPIKE_BRIGHTNESS);
            this._effect.setScreens(screens.map(s => ({
                x: s.x, y: s.y, width: s.width, height: s.height,
                rgb: s.connector === SPIKE_CONNECTOR ? tinted : neutral,
            })));

            this._logger.log(`screens: ${screens.map(describeScreen).join('; ')}`);
            if (!screens.some(s => s.connector === SPIKE_CONNECTOR))
                this._logger.warn(`${SPIKE_CONNECTOR} not found; nothing is tinted`);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return;
            this._logger.error(`could not read the screen list: ${e.message}`);
        }
    }

    disable() {
        this._cancellable?.cancel();
        this._cancellable = null;

        let signals = 0;
        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
            signals++;
        }

        const strategy = this._attachment?.strategy;
        this._attachment?.detach();
        this._attachment = null;
        this._effect?.setErrorHandler(null);
        this._effect = null;

        this._logger?.log(`disabled: ${strategy} effect removed, unredirect restored, ` +
            `${signals} signal disconnected, no GLib sources in use`);
        this._logger = null;
    }
}
