UUID := duotint@local

.PHONY: schemas test logs pack clean

schemas:
	glib-compile-schemas --strict schemas/

test:
	gjs -m tests/run.js

logs:
	journalctl -f -o cat /usr/bin/gnome-shell

# gnome-extensions pack includes the schema XML, not schemas/gschemas.compiled.
pack:
	mkdir -p dist
	gnome-extensions pack --force --extra-source=lib --out-dir=dist .

clean:
	rm -rf dist schemas/gschemas.compiled
