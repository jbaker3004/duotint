// DuoTint: per-monitor screen warmth and brightness for GNOME Shell 50.
//
// enable() builds, in order: settings -> renderer -> engine -> screen tracker.
// disable() takes them down in reverse and logs what it removed.
// GSettings is the single source of truth (PLAN 4.2); there is no menu yet
// (Stage 3), so for now the tint is driven with `gsettings` (PLAN 6.4).

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {StageRenderer} from './lib/attach.js';
import {Debouncer} from './lib/debounce.js';
import {TintEngine} from './lib/engine.js';
import {ScreenTracker} from './lib/monitors.js';

export default class DuoTintExtension extends Extension {
    enable() {
        this._logger = this.getLogger();
        this._settings = this.getSettings();

        const strategy = this._settings.get_string('effect-strategy');
        if (strategy === 'per-actor')
            this._logger.warn('effect-strategy "per-actor" is not implemented; using "stage" (Gate A choice)');

        this._renderer = new StageRenderer({
            onError: e => this._logger.error(`paint-time error: ${e.message}\n${e.stack}`),
        });
        this._engine = new TintEngine({
            settings: this._settings, renderer: this._renderer, logger: this._logger,
        });
        // Used by the menu's live sliders from Stage 3 (S2.5).
        this._writes = new Debouncer(250);

        this._tracker = new ScreenTracker({logger: this._logger});
        this._trackerId = this._tracker.connect('screens-changed',
            (_tracker, screens) => this._engine.setScreens(screens));

        this._engine.start();
        this._tracker.start();

        const s = this._settings;
        this._logger.log(`enabled: strategy ${this._renderer.strategy}, ` +
            `tint ${s.get_boolean('enabled') ? 'on' : 'off'}, ${s.get_boolean('linked') ? 'linked' : 'separate'}`);
    }

    disable() {
        // Pending slider writes are flushed, not dropped, so the last value a
        // user dragged to is kept.
        const pendingWrites = this._writes?.pending ?? 0;
        this._writes?.flush();
        this._writes = null;

        let signals = 0, sources = pendingWrites;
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

        signals += t.signals + e.signals;
        sources += t.sources + e.sources;
        this._logger?.log(`disabled: effect removed, ${signals} signals disconnected, ` +
            `${sources} main-loop sources removed`);
        this._logger = null;
    }
}
