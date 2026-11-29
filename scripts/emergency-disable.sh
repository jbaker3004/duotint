#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 jbaker3004
# Moves the DuoTint extension out of GNOME's extensions folder so GNOME Shell no longer loads it.
set -e
src="$HOME/.local/share/gnome-shell/extensions/duotint@jbaker3004.github.io"
dst="$HOME/duotint-disabled-$(date +%Y%m%d-%H%M%S)"
if [ -e "$src" ] || [ -L "$src" ]; then
    mv "$src" "$dst"
    echo "Moved $src to $dst. Reboot or log in again to start without DuoTint."
else
    echo "DuoTint is not installed at $src. Nothing to do."
fi
