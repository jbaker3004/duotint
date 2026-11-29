# DuoTint

Per-monitor screen warmth and brightness for GNOME Shell 50 on Wayland.

DuoTint tints and dims each screen separately using a GPU shader inside GNOME Shell, so it also works on screens driven through DisplayLink USB adapters, which have no gamma table for Night Light or similar tools to use.

**Status:** in development. See [PLAN.md](PLAN.md).

## Install (development)

```sh
ln -s ~/Projects/DuoTint ~/.local/share/gnome-shell/extensions/duotint@local
make schemas
# log out and back in, then:
gnome-extensions enable duotint@local
```

## If something goes wrong

- Desktop works but DuoTint misbehaves: `gnome-extensions disable duotint@local`
- Desktop unusable: press Ctrl+Alt+F3, log in, run `sh ~/Projects/DuoTint/scripts/emergency-disable.sh`, then `sudo reboot`.

To restore afterwards, recreate the symlink above, log out and in, and enable it again.

## Development

| Command | Does |
|---|---|
| `make schemas` | Compile the settings schema |
| `make test` | Run unit tests (`gjs -m tests/run.js`) |
| `make logs` | Follow the GNOME Shell log |
| `make pack` | Build a zip in `dist/` |

## Known limits

- Changes the picture, not the monitor's backlight.
- The mouse pointer is probably not tinted.
- Screenshots and recordings may not show the tint.
- Not for colour-critical work: switch it off for photo or video editing.
