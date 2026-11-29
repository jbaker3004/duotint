# DuoTint

Per-monitor screen warmth and brightness for GNOME Shell 50 on Wayland.

DuoTint warms (reduces blue light) and dims each screen separately, or both together. It works by applying a GPU shader inside GNOME Shell, so it also works on screens connected through DisplayLink USB adapters. Those have no gamma table, so GNOME Night Light and similar tools cannot reach them.

## Using it

Open the **Quick Settings** panel (top-right corner of the screen) and find the **DuoTint** tile.

- **Click the tile** to turn the tint on or off.
- **Click the › arrow** on the tile to open its menu:
  - **Day / Evening / Night** fade to that preset. **Off** fades the tint out.
  - **Link screens**: when on, one pair of sliders controls both screens. When off, each screen has its own **Warmth** and **Brightness** sliders.
  - **Settings…** opens the settings window.
- A small brightness icon appears in the top bar while a tint is on. You can hide it in Settings → Advanced.

The tint stays on while the screen is locked. The menu and shortcuts are not available on the lock screen.

### Keyboard shortcuts

Super is the key with the Windows logo.

| Keys | Action |
|---|---|
| Super+Alt+D | Turn the tint on or off |
| Super+Alt+P | Next preset: Day, Evening, Night |
| Super+Alt+Right / Left | Warmer / cooler |
| Super+Alt+Up / Down | Brighter / dimmer |

When the screens are not linked, warmer, cooler, brighter and dimmer change only the screen the mouse pointer is on. Hold a key to keep stepping. You can change any shortcut in Settings → Shortcuts.

### Settings window

| Page | What it has |
|---|---|
| Screens | Rename screens; forget screens that are no longer connected; the warmest and dimmest values allowed |
| Presets | Warmth and brightness for Day, Evening and Night |
| Schedule | Switch between presets automatically at set times, with a fade |
| Shortcuts | Click a shortcut, then press the new keys (Esc cancels, Backspace turns it off) |
| Advanced | Effect method, debug outlines, top-bar icon, Night Light warning |

Keep GNOME's own **Night Light** off while using DuoTint. Night Light only reaches the screen on the PC's own video port and would tint it a second time. DuoTint shows a warning in its settings window if Night Light is on.

## Known limits

- It changes the picture, not the monitor's backlight. The monitor's own brightness setting still sets the maximum.
- The mouse pointer is probably not tinted.
- Screenshots and screen recordings may not show the tint.
- Not for colour-critical work: switch it off for photo or video editing.
- The login screen is not covered.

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
| `make test` | Unit tests for the pure modules (`gjs -m tests/run.js`) |
| `make shader-check` | Compile the shader with the real Mesa driver, headless |
| `make prefs-check` | Build the settings window off-screen against in-memory settings (needs a graphical session) |
| `make logs` | Follow the GNOME Shell log |
| `make pack` | Build a zip in `dist/` |

GNOME Shell cannot reload extension code in a running Wayland session: log out and back in to load changes to `extension.js` or `lib/`. The settings window reloads each time it opens. [PLAN.md](PLAN.md) has the design, the decision log and the test record.
