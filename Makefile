# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 jbaker3004

UUID := duotint@jbaker3004.github.io

.PHONY: schemas test shader-check prefs-check logs pack clean

schemas:
	glib-compile-schemas --strict schemas/

test:
	gjs -m tests/run.js

# Compiles the shader with the real Mesa driver (headless). Run before every logout that changes lib/shader.js.
shader-check:
	gjs -m scripts/dump-shader.js | python3 -I scripts/check-shader.py -

# Builds the settings window off-screen against in-memory settings. Needs a graphical session.
prefs-check:
	gjs -m tests/prefs-check.js

logs:
	journalctl -f -o cat /usr/bin/gnome-shell

# gnome-extensions pack includes the schema XML, not schemas/gschemas.compiled.
pack:
	mkdir -p dist
	gnome-extensions pack --force --extra-source=lib --extra-source=prefs --extra-source=LICENSE --out-dir=dist .

clean:
	rm -rf dist schemas/gschemas.compiled
