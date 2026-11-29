// DuoTint: per-monitor screen warmth and brightness for GNOME Shell 50.
//
// enable() builds, in order:
//   settings -> renderer -> engine -> screen tracker -> controller -> menu -> shortcuts
// disable() takes them down in reverse and logs what it removed.
// GSettings is the single source of truth (PLAN 4.2).

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {StageRenderer} from './lib/attach.js';
import {Controller} from './lib/controller.js';
import {TintEngine} from './lib/engine.js';
import {ScreenTracker} from './lib/monitors.js';
import {DuoTintIndicator} from './lib/quickSettings.js';
import {Shortcuts} from './lib/shortcuts.js';

export default class DuoTintExtension extends Extension {
    enable() {
        this._logger = this.getLogger();
        this._settings = this.getSettings();

        if (this._settings.get_string('effect-strategy') === 'per-actor')
            this._logger.warn('effect-strategy "per-actor" is not implemented; using "stage" (Gate A choice)');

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

        this._indicator = new DuoTintIndicator({
            settings: this._settings, controller: this._controller, tracker: this._tracker,
        });
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);

        this._shortcuts = new Shortcuts({
            settings: this._settings, controller: this._controller,
            engine: this._engine, tracker: this._tracker,
        });
        this._shortcuts.enable();

        const s = this._settings;
        this._logger.log(`enabled: strategy ${this._renderer.strategy}, ` +
            `tint ${s.get_boolean('enabled') ? 'on' : 'off'}, ${s.get_boolean('linked') ? 'linked' : 'separate'}`);
    }

    disable() {
        let signals = 0, sources = 0;

        const keys = this._shortcuts?.destroy() ?? 0;
        this._shortcuts = null;

        signals += this._indicator?.destroyAll() ?? 0;
        this._indicator = null;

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

        signals += t.signals + e.signals;
        sources += t.sources + e.sources;
        this._logger?.log(`disabled: effect removed, menu removed, ${keys} shortcuts removed, ` +
            `${signals} signals disconnected, ${sources} main-loop sources removed`);
        this._logger = null;
    }
}
