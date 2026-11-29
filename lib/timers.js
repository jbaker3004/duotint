// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// GLib main-loop timers behind a tiny interface, so modules that use them can
// be tested with tests/fakes.js FakeTimers instead.
//
//   add(ms, fn) -> id   fn returning true keeps the timer repeating
//   remove(id)

import GLib from 'gi://GLib';

export const glibTimers = {
    add: (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms,
        () => (fn() ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE)),
    remove: id => GLib.Source.remove(id),
};

/** Monotonic clock in milliseconds. */
export const glibClock = {
    now: () => GLib.get_monotonic_time() / 1000,
};
