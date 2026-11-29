#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 jbaker3004
# Samples the CPU use of gnome-shell and DisplayLinkManager once a second for
# 30 seconds and prints the average for each. Read-only.
# Usage: sh scripts/measure-load.sh [label]
set -e
label="${1:-run}"
shell_pid=$(pgrep -u "$(id -u)" -x gnome-shell | head -1)
dl_pid=$(pgrep -f /usr/lib/displaylink-driver/DisplayLinkManager | head -1)
[ -n "$shell_pid" ] || { echo "gnome-shell not found" >&2; exit 1; }
pids="$shell_pid"
[ -n "$dl_pid" ] && pids="$pids,$dl_pid" || echo "warning: DisplayLinkManager not found" >&2

echo "Sampling for 30 s ($label). Keep doing the activity until it finishes..."
# 31 frames: top's first frame has no previous sample to compare with, so it is dropped.
top -b -d 1 -n 31 -p "$pids" | awk -v shell="$shell_pid" -v dl="$dl_pid" -v label="$label" '
    /^top -/ { frame++ }
    frame > 1 && $1 == shell { s += $9; sn++ }
    frame > 1 && $1 == dl    { d += $9; dn++ }
    END {
        sa = sn ? s / sn : 0; da = dn ? d / dn : 0
        printf "%s: gnome-shell %.1f%%  DisplayLinkManager %.1f%%  combined %.1f%%  (%d samples)\n", label, sa, da, sa + da, sn
    }'
