# Theme Shift

A light/dark puzzle-platformer made for **GitHub Game Off 2026** (theme: **SHIFT**).

Source: https://github.com/xrmsofthosting/theme-shift · Licence: MIT (see [LICENSE](LICENSE))

Press **Shift** to flip the whole world between a light theme and a dark theme.
Every block belongs to the light theme, the dark theme, or both. Blocks from the other
theme show as dashed outlines and only become solid after you shift. You can't shift
while standing inside one, and every level has a shift limit.

## Controls

| Key | Action |
|---|---|
| A / D or ← / → | Move |
| Space / W / ↑ | Jump (hold for higher) |
| Shift | Flip theme |
| R | Restart level |
| Esc / P | Pause |

On touch screens, on-screen Left / Right / Jump / Shift buttons appear in the side gutters.

Stars: 1 for reaching the door, 1 for every gem, 1 for finishing within the level's shift par.

**11 levels.** Later levels add theme spikes (pink = deadly, dashed = from the other theme, harmless
until you shift) and teal shift orbs (+1 to the level's shift limit). The background music is a
soft arpeggio that changes key with the theme: major in light, minor in dark.

## Run locally

Plain HTML5 Canvas + JavaScript, no build step and no dependencies.

```
node tools/serve.mjs 4173
```

Then open http://localhost:4173.

## Upload to itch.io

Zip `index.html`, `style.css`, `favicon.svg` and the `js/` folder (not `tools/` or `itch/`),
upload as an HTML game, and set the viewport to 1280 × 720 with fullscreen enabled.

Store art lives in `itch/`: `cover.png` (630 × 500) and four 1280 × 720 screenshots.
To regenerate it after visual changes, run the local server and open
http://localhost:4173/?art; `tools/art.js` renders the images with the game's own drawing
code and the server saves them to `itch/`. Suggested page text is in `itch/PAGE.md`.

## Project layout

- `index.html`: page, HUD and menu screens
- `style.css`: daisyUI-inspired styling (hand-written)
- `js/levels.js`: level data (32 × 18 tile grid)
- `js/game.js`: physics, shift mechanic, rendering, screens, save data (localStorage)
- `js/audio.js`: synthesized sound effects (Web Audio)
- `tools/serve.mjs`: local static server for testing

## Credits

Xrmsoft Technologies. Built with help from Claude Code (AI-assisted code).

Fonts (SIL Open Font License, loaded from Google Fonts): JetBrains Mono (titles, UI, numbers)
and Inter (hints and help text). Visual style: "Blueprint" — light theme as a whiteprint, dark
theme as a blueprint. Without an internet connection the game falls back to system fonts.
