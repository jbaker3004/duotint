// DuoTint: per-monitor screen warmth and brightness for GNOME Shell 50.
//
// Stage 0 skeleton: only logs on enable and disable, so the install and
// recovery path can be rehearsed while the extension is harmless.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class DuoTintExtension extends Extension {
    enable() {
        this._logger = this.getLogger();
        this._logger.log('enabled (stage 0 skeleton: no effect attached)');
    }

    disable() {
        this._logger?.log('disabled (stage 0 skeleton: nothing to remove)');
        this._logger = null;
    }
}
