# DuoTint

**Warm and dim each monitor separately, right from GNOME's Quick Settings.**

DuoTint is a GNOME Shell extension that reduces blue light and brightness on each of your screens, on its own or all together. It works on every screen GNOME draws, including monitors connected through **USB DisplayLink adapters and docks**, which GNOME Night Light and similar tools cannot reach.

---

## Why DuoTint?

Most screen-warming tools on Linux, including GNOME Night Light, work by changing each monitor's *gamma table* (its colour lookup table). Monitors driven by DisplayLink USB adapters have no gamma table, so those tools simply cannot change them. You end up with one warm screen and one bright blue one.

DuoTint takes a different route. It applies a small GPU colour filter inside GNOME Shell itself, just before each screen's picture is sent out. Because GNOME draws every screen, DuoTint can tint every screen, however it is connected, and it can give each one its own settings.

## Features

- **Per-screen warmth and brightness.** Set each monitor on its own, or link them so one pair of sliders moves both.
- **Presets.** Day, Evening and Night, one click away, each with a smooth fade. You can change their values.
- **Schedule.** Optional automatic changes at set times (for example Evening at 19:00 and Night at 22:30), with a fade. It catches up correctly after suspend.
- **Keyboard shortcuts.** Turn the tint on or off, step through presets, and nudge warmth or brightness, with an on-screen readout. All shortcuts can be changed.
- **Remembers each monitor.** Settings follow the physical monitor, not the cable or port, so they survive unplugging, docking, suspend, reboot and logout.
- **Stays on when locked.** The lock screen keeps the tint, so unlocking at night doesn't hit you with full brightness.
- **Costs nothing when off.** When the tint is off or set to neutral, the filter is removed completely.
- **Private.** No network access and no data collection. Settings stay on your computer.

## Requirements

| | |
|---|---|
| **GNOME Shell** | **50**, on Wayland. Tested on Ubuntu 26.04 LTS |
| **GNOME Shell 51** | Supported in the code but not yet tested, so this release only declares GNOME 50. See [GNOME 51](#gnome-51) |
| **Graphics** | Any GPU GNOME runs on. Tested on Intel UHD Graphics 630 |
| **Screens** | Up to four, connected any way, including DisplayLink USB adapters |

## Installation

### From a release (recommended)

1. Download `duotint@jbaker3004.github.io.shell-extension.zip` from the [latest release](https://github.com/jbaker3004/duotint/releases/latest).
2. Install it from a terminal, in the folder where you saved it:
   ```sh
   gnome-extensions install --force duotint@jbaker3004.github.io.shell-extension.zip
   ```
3. **Log out and log back in.** GNOME on Wayland only loads new extensions at login.
4. Enable it:
   ```sh
   gnome-extensions enable duotint@jbaker3004.github.io
   ```
   You can also switch it on in the **Extensions** app.

DuoTint starts **off**. Nothing changes on screen until you choose a preset or move a slider.

### From source

```sh
git clone https://github.com/jbaker3004/duotint.git
cd duotint
make pack
gnome-extensions install --force dist/duotint@jbaker3004.github.io.shell-extension.zip
```

Then log out and in, and enable it as above.

## Using DuoTint

### The Quick Settings tile

Open the **Quick Settings** panel in the top-right corner of the screen (where Wi-Fi, volume and power are). You will find a **DuoTint** tile:

- **Click the tile** to turn the tint on or off. Your values are kept.
- **Click the › arrow** to open the DuoTint menu.

The menu contains:

| Control | What it does |
|---|---|
| **Day / Evening / Night** | Fade to that preset |
| **Off** | Fade the tint out |
| **Link screens** | On: one pair of sliders for all screens. Off: a pair for each screen |
| **Warmth** slider | Left is neutral (6500 K, no tint). Right is warmest |
| **Brightness** slider | Left is the dimmest allowed. Right is 100% |
| **Settings…** | Opens the settings window |

While a tint is on, a small brightness icon appears in the top bar. You can hide it in the settings window.

**Tip:** turn **Link screens** off to set each screen separately, then turn it back on to give both screens the left screen's values.

### Default presets

| Preset | Warmth | Brightness |
|---|---|---|
| Day | 6500 K (no tint) | 100% |
| Evening | 3400 K | 90% |
| Night | 2300 K | 70% |

Lower Kelvin means warmer and more orange. You can change all three in the settings window.

### Keyboard shortcuts

**Super** is the key with the Windows logo.

| Keys | Action |
|---|---|
| <kbd>Super</kbd> + <kbd>Alt</kbd> + <kbd>D</kbd> | Turn the tint on or off |
| <kbd>Super</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd> | Next preset: Day → Evening → Night |
| <kbd>Super</kbd> + <kbd>Alt</kbd> + <kbd>→</kbd> / <kbd>←</kbd> | Warmer / cooler |
| <kbd>Super</kbd> + <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Brighter / dimmer |

- When **Link screens** is off, warmer, cooler, brighter and dimmer change only **the screen your mouse pointer is on**.
- Hold a key to keep stepping.
- A small pop-up shows the new value.

To change a shortcut, open the settings window, go to **Shortcuts**, click the shortcut and press the new keys.

### Settings window

Open it from the DuoTint menu (**Settings…**) or from the **Extensions** app.

| Page | What you can change |
|---|---|
| **Screens** | Rename your screens. Forget screens that are no longer connected. Set the warmest (down to 1000 K) and dimmest (down to 10%) values allowed |
| **Presets** | Warmth and brightness for Day, Evening and Night |
| **Schedule** | Turn the schedule on or off, set each preset's start time, and set the fade length |
| **Shortcuts** | Change any shortcut. Press <kbd>Esc</kbd> to cancel or <kbd>Backspace</kbd> to turn a shortcut off |
| **Advanced** | Debug outlines (a magenta border inside each screen, to check alignment), the top-bar icon, and the effect method |

### The schedule

When the schedule is on, DuoTint switches to each preset at its start time and fades over the fade length (20 seconds by default). The preset in force is always the one whose start time most recently passed, including across midnight.

If you pick a preset or move a slider yourself, your choice stays until the **next** scheduled change. After suspend, DuoTint catches up straight away.

### Several screens

- Screens are labelled by position at first: **Left screen** and **Right screen**, or **Top screen** and **Bottom screen**. You can rename them.
- Settings belong to the physical monitor, identified by its make, model and serial number. Unplug a monitor and plug it back in, even on a different port or dock, and it gets its own settings back.
- A screen that is not connected keeps its saved settings until you choose **Forget** on the **Screens** page.

### GNOME Night Light

Keep GNOME's own **Night Light** switched off while using DuoTint. Night Light only affects screens on your computer's own video ports, so it would tint those twice. If Night Light is on, the DuoTint settings window shows a warning, with a button that opens GNOME Settings.

## Performance

DuoTint's filter runs on the GPU. With the tint on, the extra processor load measured while continuously scrolling a web page on a DisplayLink screen was within about 1 percentage point of having the tint off. There was no visible lag.

When the tint is off, or set to fully neutral (for example the Day preset), the filter is removed entirely and costs nothing.

## Known limitations

- **It changes the picture, not the backlight.** The monitor's own brightness setting still sets the maximum. For the deepest dimming, lower the monitor's brightness too.
- **The mouse pointer is usually not tinted.** GNOME often draws it on a separate hardware layer.
- **Screenshots and screen recordings may not show the tint.**
- **Not for colour-critical work.** Switch DuoTint off for photo or video editing.
- **The login screen is not tinted**, only your own session and its lock screen.

## Troubleshooting

**Nothing happens after installing.**
Log out and back in, then check that DuoTint is enabled: `gnome-extensions info duotint@jbaker3004.github.io` should show `State: ACTIVE`.

**One screen is not tinted.**
Open the menu and check that screen's sliders, if **Link screens** is off. If they look right, turn on **Debug outlines** in **Settings → Advanced**. Each screen should get a magenta border. Please open an issue saying which screen is missing its border.

**See what DuoTint is doing.**
```sh
journalctl -f -o cat /usr/bin/gnome-shell | grep DuoTint
```

**Reset all DuoTint settings.**
```sh
gsettings --schemadir ~/.local/share/gnome-shell/extensions/duotint@jbaker3004.github.io/schemas \
    reset-recursively org.gnome.shell.extensions.duotint
```

**If the desktop will not start properly.**
This should never happen, and any tint disappears as soon as GNOME restarts. If an extension ever stops your desktop from loading:
1. Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>F3</kbd> for a text console and log in.
2. Move DuoTint out of the way:
   ```sh
   mv ~/.local/share/gnome-shell/extensions/duotint@jbaker3004.github.io ~/duotint-disabled
   ```
3. Reboot with `sudo reboot`.

## Uninstalling

```sh
gnome-extensions uninstall duotint@jbaker3004.github.io
```

Then log out and back in. Both screens return to normal immediately when DuoTint is disabled or removed.

## GNOME 51

GNOME 51 removed the GNOME Shell class DuoTint uses for its filter on GNOME 50. DuoTint already contains a second implementation for GNOME 51, based on `Clutter.ShaderEffect`, and picks the right one automatically. Everything else DuoTint uses is unchanged in GNOME 51.

The GNOME 51 path has not yet been tested on a GNOME 51 system, so this release declares GNOME 50 only. If you run GNOME 51 and would like to help, please open an issue.

## How it works

For readers who want the technical picture:

- A GLSL fragment shader is attached to GNOME Shell's top-level UI group, which holds windows, panels, the overview and the wallpaper. For each pixel, it works out which screen the pixel lands on and multiplies the colour by that screen's red, green and blue factors.
- Warmth is converted to RGB factors with a black-body colour approximation (after Tanner Helland), normalised so that 6500 K is exactly neutral.
- Fades and the warmth slider move in *mireds* (one million divided by Kelvin), so equal steps look like equal changes.
- Screens are identified through Mutter's `org.gnome.Mutter.DisplayConfig` D-Bus interface.
- All settings live in GSettings (`org.gnome.shell.extensions.duotint`). The menu, shortcuts, schedule and settings window all write there, and the filter follows.

## Development

```sh
make schemas        # compile the settings schema (needed when running from a source checkout)
make test           # unit tests for the pure logic, run with gjs
make shader-check   # compile the shader with your real GPU driver, headless
make prefs-check    # build the settings window off-screen against in-memory settings
make pack           # build the installable zip in dist/
make logs           # follow the GNOME Shell log
```

To work on DuoTint from a checkout, link it into place, then log out and in:
```sh
ln -s "$PWD" ~/.local/share/gnome-shell/extensions/duotint@jbaker3004.github.io
make schemas
gnome-extensions enable duotint@jbaker3004.github.io
```

GNOME Shell on Wayland cannot reload extension code in a running session. Log out and in after changing `extension.js` or anything in `lib/`. The settings window (`prefs.js`, `prefs/`) reloads each time it opens.

| Path | Contents |
|---|---|
| `extension.js` | Starts and stops everything |
| `lib/` | Effect, engine, screen tracking, menu, shortcuts, schedule. `color.js`, `model.js`, `geometry.js` and `shader.js` are pure and unit tested |
| `prefs.js`, `prefs/` | The settings window (GTK 4 and libadwaita) |
| `schemas/` | Settings schema |
| `tests/` | Unit tests and the settings-window check |
| `scripts/` | Shader compile check, load measurement, emergency disable |

Bug reports and pull requests are welcome. Please run `make test` before sending changes.

## Licence

DuoTint is free software, released under the [GNU General Public License v3.0 or later](LICENSE).
