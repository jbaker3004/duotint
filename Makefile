UUID := duotint@local

.PHONY: schemas test shader-check logs pack clean

schemas:
	glib-compile-schemas --strict schemas/

test:
	gjs -m tests/run.js

# Compiles the shader with the real Mesa driver (headless). Run before every logout that changes lib/shader.js.
shader-check:
	gjs -m scripts/dump-shader.js | python3 -I scripts/check-shader.py -

logs:
	journalctl -f -o cat /usr/bin/gnome-shell

# gnome-extensions pack includes the schema XML, not schemas/gschemas.compiled.
pack:
	mkdir -p dist
	gnome-extensions pack --force --extra-source=lib --out-dir=dist .

clean:
	rm -rf dist schemas/gschemas.compiled
