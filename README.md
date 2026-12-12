<p align="center"><img src="docs/logo/ouroboros-logo.svg" alt="Ouroboros logo: a finned loop that fades from magenta to blue" width="200"></p>

# Ouroboros

Ouroboros is an offline fork of the [Hydra](https://hydra.ojack.xyz) live-coding video synth by Olivia Jack and
contributors, with extra features for performing and live coding at home. You write ordinary Hydra code in it.

The name comes from the [ouroboros](https://en.wikipedia.org/wiki/Ouroboros), a snake eating its own tail, like a
Hydra feedback loop.

## Download and run it

**[⬇ Download Ouroboros.zip](https://github.com/PizzaTheHut3/ouroboros/releases/latest/download/Ouroboros.zip)**
(about 6 MB, nothing to install), or **[use it online](https://pizzathehut3.github.io/ouroboros/)** with no download.

1. Unzip it (right-click > Extract All).
2. Windows: double-click **Start Ouroboros.cmd**. Mac/Linux: double-click or run `start-ouroboros.command`
   (needs Python 3).
3. Ouroboros opens in Chrome or Edge at http://localhost:5174 and works offline. Keep the small window open while
   you use it; close it to stop.

If Windows shows "Windows protected your PC", click **More info > Run anyway**. The launcher is a short script that
runs a local web server with the PowerShell built into Windows (`serve.ps1`, readable in Notepad). The zip is rebuilt
from `main` on every change; download it again to update (your settings stay). `READ ME.txt` inside has the details.

Recording works in both, but the browser downloads the clip as it is. Trimmed, re-encoded clips saved to
`Videos\Ouroboros` need the version run from source (below).

## Running it from source

You need [Node.js](https://nodejs.org) and Chrome or Edge.

```
npm install
npm run dev
```

Then open http://localhost:5173. Everything runs locally and works offline.

**Recording** (the red dot) also needs [ffmpeg](https://ffmpeg.org) on the PATH. Clips are saved in
`Videos\Ouroboros` in your user folder. The save/preview helpers are written for Windows.

## What's added to Hydra

- **16 outputs** (`o0`–`o15`) and grid views: `render(3)`, `render(4)`.
- **No freezing when running code:** new shaders compile in the background while the current patch keeps
  playing, and slow loads can be cancelled.
- **Built-in libraries**, loaded offline: hyper-hydra (geikha), extra-shaders-for-hydra (Thomas Jourdan),
  plus new ones:
  - `iterate` / `stack`: generate patches with code.
  - `.instance()`: a grid of copies in one fast pass.
  - `src([o0, o1, o2], mode, ease)`: switches between outputs on the beat, with transitions and easing.
  - `cube`, `sphere`, `plane`, `cylinder`, `torus`: 3D shapes with an output wrapped around them, e.g. `cube(o1).out()`.
  - **Feeds as inputs:** any number input also takes a chain or an output, read per pixel, e.g.
    `osc(noise(2).range(5, 60)).out()` or `shape(4, o1)`. Patches that don't use it compile exactly as before.
- **Hydra-aware syntax highlighting** and a **settings panel**:
  - colours, font, and where the code sits on the screen (padding on each side)
  - a more visible text cursor and mouse pointer
  - which toolbar buttons show
  - saving and loading your settings to a file
- **Display window** for a projector or second screen, with or without the code.
- **Record button:** 30 s vertical 1080×1920 MP4 with your computer's sound, ready for Instagram Reels.
- **Shuffle and slideshow** of your own sketch list (`public/my-sketches.json`). Each sketch has a measured
  1–10 chaos rating, so you can pick how wild the slideshow gets.
- **Function reference panel**, **tap tempo** (Ctrl+Shift+B), formatting that keeps your place
  (Ctrl+Shift+F), and the microphone is only requested when a piece uses audio.
- `shift()` behaves like online Hydra (the bundled engine is 1.3.27; this matches 1.4.0).

[CLAUDE.md](CLAUDE.md) documents every change from upstream Hydra in detail.

## Credits and licences

- [Hydra](https://github.com/hydra-synth/hydra) and
  [hydra-synth](https://github.com/hydra-synth/hydra-synth) by Olivia Jack and contributors: AGPL-3.0.
  Hydra's original README is in [docs/hydra-README.md](docs/hydra-README.md).
- [hyper-hydra](https://github.com/geikha/hyper-hydra) libraries by geikha (hydra-outputs, hydra-text, hydra-wrap,
  hydra-fractals): GPL-3.0, with the licence text in `public/extensions/LICENSE-hyper-hydra.txt`. They're in
  `public/extensions/`, and the top of each file says whether it was changed.
- [extra-shaders-for-hydra](https://metagrowing.org/extra-shaders-for-hydra/) by Thomas Jourdan
  (lib-noise, lib-pattern, lib-cond, lib-color, lib-softpattern): AGPL-3.0.
- p5.js: LGPL-2.1.

Ouroboros itself is licensed under the [GNU AGPL-3.0](LICENSE), like Hydra.
