# Ouroboros (formerly hydra@home): local fork of the Hydra editor

This is a local copy of the Hydra web editor (github.com/hydra-synth/hydra), cloned at upstream commit
`523e0fe` and changed for offline use at home. This file records **every change from upstream**.
Keep it up to date: when you change anything here, add or update the matching section below.

**Name:** the project is called **Ouroboros** (renamed from hydra@home on 2026-12-07, see "Project name" below).
It's still Hydra underneath: keep "Hydra" where it means the language, the engine or upstream.

The launcher, desktop icon and user-facing notes live in a separate folder:
`%USERPROFILE%\Documents\claude projects\hydra@home` (`start-hydra.ps1`, `make-icon.ps1`, `README.md`).
Update that README too when a change affects how Ouroboros is used.

## Running and checking changes

- Start: `node node_modules/vite/bin/vite.js . --port 5173 --strictPort` (what the desktop launcher runs), or `npm run dev`.
  The page is http://localhost:5173. Vite hot-reloads `src/` changes.
- The server listens on IPv6 `::1`. Check it with `Get-NetTCPConnection -LocalPort 5173 -State Listen`, not an IPv4 connect.
- `git status` / `git diff` against `523e0fe` show the full set of changes. The `package-lock.json` diff comes from
  `npm install` and is not intentional.
- Test in a real browser tab and drive Hydra from the page (`osc().out()`, `hydraSynth`, `o0`...).
  Avoid huge test shaders: chained `modulate` steps repeat the whole chain each time, so the GLSL grows about 4x per step.
  Six steps produce more than 500 KB of GLSL, and the stock compile path can freeze the tab for minutes.

## Changes from upstream

### 1. Offline: no CDN dependencies (`index.html`)
- The Hydra engine loads from `/node_modules/hydra-synth/dist/hydra-synth.js` instead of `cdn.jsdelivr.net`.
- p5.js loads from `/p5.min.js` (already in `public/`, v1.6.0) instead of cdnjs.
- Still online-only, and harmless offline: the Google Fonts stylesheet, translation files from
  raw.githubusercontent.com, and the extension browser's list (`src/stores/extension-store.js`).

### 2. Canvas sizing (`src/views/Hydra.js`, `load()`)
- Upstream reads `window.innerWidth/innerHeight` once at load. If the page loads hidden or zero-sized, the canvas stays 0×0
  and nothing renders.
- Now `fitToContainer()` sizes the output to the canvas container's client size, on load, on window resize, and through a
  `ResizeObserver`. Resizes are debounced (120 ms) so the reference panel's slide animation doesn't reallocate every
  output each frame.
- `resizeKeepingPictures(w, h)` replaces the plain `hydra.setResolution()` call. `setResolution` reallocates every
  output's framebuffers, which blanks them, so feedback patches restarted whenever the reference panel opened. Each fbo
  is copied to a temporary framebuffer, Hydra is resized, then the copy is drawn back scaled. Extra buffers from
  hydra-outputs' `setBufferCount()` are resized here too (Hydra doesn't know about them).
- In display mode (change 10) the size comes from the display window instead of the container.
- **Leak fix (2026-12-11):** the temporary copies' textures are destroyed too. regl's `framebuffer.destroy()` only
  drops its reference to the colour texture, so each resize used to leak 32 full-size textures (16 outputs × 2
  buffers; ~265 MB of GPU memory at 1080×1920). Measured with `regl.stats.textureCount`: 6 resizes went 40 → 232
  before, 40 → 40 after. Recording (two resizes), the reference panel and window resizes all hit it.

### 3. Sixteen outputs and grid views (`src/views/Hydra.js`)
- `new Hydra({ ..., numOutputs: 16 })` gives `o0`–`o15`.
- `setupGridRender()` replaces `hydra.renderAll` and `render`:
  - `render()` / `render(2)`: 2×2 grid of o0–o3. Matches stock order, verified against the unmodified engine.
  - `render(3)`: 3×3 grid of o0–o8. `render(4)`: 4×4 grid of o0–o15.
  - `render(o5)`: one output full screen, unchanged.
  - Cells fill **column by column** like stock: o0 top-left, o1 below it. Each cell is drawn with its own WebGL viewport.
  - Other grid sizes warn in the console and change nothing.
- Both `hydra.synth.render` and `window.render` are replaced. The eval sandbox reads `parent.render`, so both are needed.

### 4. Built-in extensions (`public/extensions/`, loaded by `loadBuiltInExtensions()` in `Hydra.js`)
- Loaded with **synchronous** XHR plus indirect eval right after Hydra is created, so they exist before the editor runs any sketch.
  Nothing listens to the `hydra loaded` event, so loading them asynchronously would race the first sketch.
- Sources are from the official list at github.com/hydra-synth/hydra-extensions (`extensions.json`):
  - `hydra-outputs.js` (geikha, hyper-hydra). **Modified:** nearest filtering is the explicit default (as stock Hydra).
    `oS.setNearest()` runs on load (and again in `loadBuiltInExtensions`), `createBuffer` uses nearest, and
    `resetBuffers()` uses `setNearest()`. (Linear was the default for a while; the user asked for nearest back.)
  - `hydra-fractals.js` (geikha). Unchanged.
  - `hydra-text.js` (geikha). **Modified:** every text method (`text`, `strokeText`, `fillStrokeText`, `strokeFillText`,
    globally and on `createText()` sources) accepts a string, an **array of strings**, or a **function returning a string**.
    - Arrays step like Hydra number arrays: `index = floor(time * (arr._speed||1) * bpm/60 + (arr._offset||0)) % length`.
      `.fast()`, `.offset()`, `bpm` and `speed` all apply.
    - The check happens in an overridden `source.getTexture()`, which Hydra calls each frame the source is drawn.
    - **Speed (2026-12-11):** each distinct string gets its own canvas + regl texture in a per-source LRU cache
      (max 16 entries / 48 Mpx); `setText` pre-renders every distinct array element, so a switch only swaps
      `source.tex`/`source.src` (0.2 ms; it was 65–140 ms at 1600×800 because one shared canvas was redrawn,
      re-uploaded and reallocated whenever the size changed). The cache is rebuilt when the output size changes.
      Sources not drawn for 30 s have their textures freed (10 s interval check) and re-render when drawn again.
    - **Canvas size cap (all text):** `renderText` scales the canvas so neither side exceeds `canvasResize` × the
      output size, since `srcRelMask` never shows more. Short words made huge canvases ("hi" at 1600×800 was
      3200×5468 = 17.5 Mpx, now 936×1600). The look is unchanged (uniform scale, same aspect).
  - `lib-noise.js`, `lib-pattern.js`, `lib-cond.js` (Thomas Jourdan, metagrowing.org). Unchanged.
  - `lib-color.js` (Thomas Jourdan). Unchanged. Adds sepia, levels, monotone, grarose, grawave, graua, colcross,
    coldot, colboost, colreflect and hsvshift.
  - `lib-softpattern.js` (Thomas Jourdan). **Modified:** `concentric` is renamed `softconcentric`, because `lib-pattern.js`
    also defines `concentric` with different inputs. Also adds blinking, blobs, phasenoise, sdfmove and smoothsun.
  - `hydra-blend.js` (geikha): **no longer loaded** (removed at the user's request). The file is still in
    `public/extensions/` but isn't in the load list. It replaced stock `layer`, `mask` and `luma`, which broke
    ordinary stock patches: its `luma` multiplied by alpha first, so anything after stock `shift()` (alpha
    `fract(1.0 + 0.0) = 0`) went black, and its `layer` mixes differently from stock. `layer`, `mask` and `luma`
    are stock again, and its blend modes (screen, overlay, ...) are gone. Don't re-add it without asking.
  - `hydra-wrap.js` (geikha). **Replaces stock** `scroll`, `scrollX`, `scrollY`, `modulateScrollX`,
    `modulateScrollY`, `src` and `prev`, so wrapping is set globally with `hydraWrap.setWrap/setMirror/setNoWrap/
    setVoid/setCustom`. **Local change:** upstream makes the scroll functions never wrap, so a scrolled generator
    (e.g. `shape(2, .01).scrollY(0, .1)`) drifts off screen for good and feedback patches built on it go black.
    Here the scroll functions are part of `hydraWrap.defaultList` and end in the current wrapper, so in the
    default `wrap` mode they're identical to stock (`fract(_st)`), and mirror/nowrap/custom still apply.
    It must load **after** `hydra-outputs.js`: it reuses `oS` when present (keeping the
    filtering), and would otherwise recreate the output framebuffers.
  - Load order (in `loadBuiltInExtensions`): outputs, fractals, text, noise, pattern, cond, color, softpattern, wrap,
    iterate, instance, srcarray (change 4c), 3d (change 4d), apply (change 21), feeds (change 27).
  - `hydra-iterate.js`: **written for hydra@home**, not from upstream. Built-in versions of the patterns in the Hydra
    "Automatic patches" guide, all plain JS that builds ordinary chains:
    - `src.iterate(n, (s, i, t) => s...)`: i is 1..n, t = i/n. A step that returns `undefined` keeps the chain; a
      non-source return throws a clear error.
    - `src.fromText(str, (s, code, i, ch) => s...)`: one step per character code.
    - `stack(n, (i, t) => source, mode = 'add', amount)`: any blend method name (stock: add, layer, blend, mult, diff, sub,
      mask). An unknown mode throws.
    - `when(cond, a, b)` and `every(beats, ...values)`: functions re-evaluated each frame. `every` uses
      `synth.time * bpm / 60`.
    - `seed(n)`, `rand(min, max)`, `pick(arr)`: mulberry32 PRNG. `seed()` with no argument goes back to `Math.random`.
      Values are chosen once, at evaluation time.
    - **Array inputs** (`iterate([2, 4, 6], step)`, `stack([2, 3], make)`, `stack(n, make, ['add', 'diff'])`):
      - Each value changes the shader's structure, so each one becomes its own **variant** chain. `iterate` copies the base
        source per variant (`cloneSource`), because Hydra chain methods change the chain they're called on.
      - The result is a Proxy "variants" object. Any chained method is applied to every variant. `.out()` calls
        `window.hydraHomeLoader.outVariants(sources, output, chooser)`.
      - `chooser` uses Hydra's array timing: `floor(time * (arr._speed||1) * bpm/60 + (arr._offset||0)) % length`.
        With both `n` and `mode` as arrays in `stack`, they step together, timed by `n`'s array.
      - Using a variants object as an argument (e.g. `osc().modulate(iterate([...]))`) only uses the first value, with a
        console warning. Switching only happens on the chain sent to `.out()`.
      - Without the loader it falls back to compiling every variant immediately (blocking).
    - Methods are added to `hydra.generator.sourceClass.prototype`; globals go to `window` (makeGlobal).
    - Listed in the reference panel under "Iteration" (`EXTRA_SECTIONS` in `reference-data.js`).

### 4a. Grid instancing (`public/extensions/hydra-instance.js`, written for hydra@home)
- `src.instance(cols, rows, x, y, reach = 0, blend = 'add')`: the chain in every grid cell, each copy moved by its own
  (x, y) in cells (right/down positive). x/y: number, `(i, j, n) => number` (j from the top) called per copy per frame,
  or a Hydra array (beat-stepped, same for all copies). Loaded last in `loadBuiltInExtensions`.
- **Why:** the user layered copies by hand, which evaluates the whole chain once per copy per pixel. Here each pixel
  finds its cell and evaluates the chain once, like `repeat`. Measured at 1587×788 with a noise/modulate/voronoi chain:
  36 hand-layered copies 56.6 ms/frame and 27.5 s to compile; `instance(6, 6)` 3.4 ms (same as one copy, and the same
  at 20×20) and 0.5 s; reach 1 16.9 ms; reach 2 43.6 ms.
- **Offsets loop:** a `cols × rows` RGBA8 regl texture (nearest), x in R,G and y in B,A, each stored **modulo the grid
  size** as a 16-bit fraction of it (0 stored exactly, so zero offsets match `repeat()` pixel for pixel), decoded into
  -grid/2..grid/2. `_instanceCell` wraps the candidate cell (`_home = mod(_cell, grid)`), so copies leave one edge and
  come back on the other, and values can grow forever. (Before: clamped to ±4 cells, so `() => time * 0.5` stopped
  moving after 8 s, and copies past the grid edge vanished.) Checked: x = time * 0.5 at time 1000.5 matches x = 0.25
  exactly. With reach r a copy is visible only while within r cells of its home cell (search is by home cell). Texture row 0 is the bottom row.
  Refilled in the texture object's `getTexture()` (called by regl per draw) when `synth.time` changed. Decoded with
  `highp`. Textures unused for 30 s are destroyed and recreated on demand.
- Messages go through a **reporter per `.instance()` call** (each message once per call), and `_reportError` is called
  in a `setTimeout(0)`: the report often happens during the run itself (the compile wrapper calls `getTexture()`), and
  the editor clears its bottom line when a run finishes. A global "once" set was wrong both ways: clearing it per run
  let the still-visible old patch re-report over the new one.
- x/y functions are wrapped so they **never throw**: they run inside regl's uniform evaluation during the draw, and an
  exception there stops every frame (the picture froze when the user passed `(i, j) => rotate(i)`). Errors, non-numbers
  and Hydra sources are reported once each via `window._reportError` (editor bottom line) and console; the value is 0.
- **GLSL helpers** (names start with `_`, hidden from the reference panel by `Reference.js`):
  - `_instanceCell(instData, cols, rows, ox, oy, wrap)` (coord): local coords of the copy from the cell (ox, oy) away.
    Cells outside the grid return `vec2(-1000)`.
  - `_instanceBox()` (src): 1 inside 0..1, else 0.
- `reach 0`: one `_instanceCell` with `wrap = 1` (fract: the copy wraps inside its cell).
  `reach r > 0`: (2r+1)² clones (`cloneSource`), each `.mult(_instanceBox())._instanceCell(..., ox, oy, 0)` (the mask
  sits before the coord step so it's evaluated in local coords), combined with `blend`.
- **Texture-unit limit (all patches):** Hydra gives every texture *use* its own sampler uniform (`src(o0)` 20 times =
  20 samplers), and the GPU allows 16 per shader ("texture image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)"). The
  `GlslSource.compile` wrapper in `hydra-instance.js` merges every declared `sampler2D` uniform (except `prevBuffer`)
  whose value returns the same texture at compile time into one (declaration removed, name replaced in the frag).
  Note: regl framebuffers are **functions**, so don't filter on `typeof === 'object'` (that bug made it a no-op at first).
  Verified: 20× `src(o1)` → 2 samplers and pixel-identical to one use; reach-1 instance of a `src(o1)` chain 20 → 4;
  `src(o1).add(src(o2))` stays correct; all 186 `my-sketches.json` sketches (379 shaders) compile with raw GL, 0 errors.
- **Per-copy steps** (`instance(cols, rows, (i, j, n) => steps, x, y, reach, blend)`): detected by calling the 3rd
  argument once for copy 0 with the step globals installed; if it returns a `Steps` object the args shift by one.
  - While a per-copy function runs, every non-src transform name not already on `window` is a temporary global that
    records steps (`Steps` class; chaining appends). They're removed right after.
  - Hydra arrays (x/y and step inputs) go through `arrayValue`, a port of hydra-synth's `array-utils.js` `getValue`
    with `.fast()`, `.offset()`, `.smooth()` and `.ease()`. Verified pixel-exact against stock per copy. Differs only for
    negative smoothed indices (first half step after time 0), where stock returns NaN and this wraps.
  - Browser globals with transform names (`window.scroll`, `scrollX`, `scrollY`) are shadowed with
    `Object.defineProperty` during the call and restored after (non-configurable ones are skipped); only Hydra's audio
    object `a` is never shadowed. Before this, `(i, j) => scroll(...)` silently called the browser's `window.scroll`.
  - All copies are described as trees (`describe`: numbers / functions / numeric arrays are leaves; Hydra sources and
    steps are walked through `transforms[].userArgs`) and merged (`merge`) into one template. Every copy must have the
    same function names, order and argument counts (else a clear error). A leaf that's the same number everywhere stays
    a constant; anything else becomes a **slot**: per copy, a getter (number, `fn({time, bpm})` each frame, or array
    beat value).
  - Slots live in a float texture: (cols × slots) wide, rows high, each texel one IEEE float32 as RGBA8 bytes,
    decoded by `_instP()` (highp). The template is rebuilt as real Hydra calls with each slot replaced by the **GLSL
    string** `_instP(_instParams<id>, slot, slots, cols, rows)`: Hydra inlines a non-number string given for a float
    input as-is.
  - `_instP` needs the current copy's cell: `_instanceCell` writes it to the global `_instCell`. It's always the
    innermost uv argument and GLSL ES evaluates arguments left to right, so it runs before any input of that copy.
  - The `compile` wrapper injects `vec2 _instCell;`, the `_instP` function and `uniform sampler2D _instParams<id>;`
    (bound to that call's texture via the `paramTextures` map) right after the precision line.
  - Verified pixel-exact against `shape().rotate(a).instance(3, 3)` per cell, including nested sources
    (`modulate(noise(j + 1))`) and speeds (`rotate(0, i + j)`). A 12×12 grid with per-copy rotate + color cost the same
    as one copy (1.44 vs 1.42 ms/frame).
- `repeat()` is **stock and must stay stock**: it was briefly wrapped to call `instance()` when given `(i, j) =>`
  functions, and the user asked for it back to base Hydra. Don't change it.
- Listed in the reference panel under "Iteration".

### 4c. `src([...])`: switch between outputs on the beat (`public/extensions/hydra-srcarray.js`, written for hydra@home)
- `src(inputs, mode = 'cut', ease = 'linear', transition = 1)`. `inputs` is an array of outputs/sources (anything with
  `getTexture`); chains are refused with a message, because Hydra inlines a chain input at the untransformed `st`
  (`shaderString` in hydra-synth `generate-glsl.js`), so transforms after it wouldn't reach the inputs. Textures are
  sampled at the function's own `_st`, so `src([...]).scrollX(...)` etc. work. Max 15 inputs (16 texture units).
- **Timing = Hydra array timing** (hydra-synth `array-utils.js` `getValue`): `index = time * (arr._speed||1) * bpm/60 +
  (arr._offset||0)`, so `.fast()`/`.offset()` on the array, `bpm` and `speed` apply. `'cut'`: index = floor. Other
  modes copy `.smooth(transition)`: `_index = index - transition/2`, current = floor(_index), next = +1,
  `t = ease(min(fract(_index) / transition, 1))`, so the change is centred on the beat.
- Modes (GLSL, `ka = min(1, 2(1-t))`, `kb = min(1, 2t)`, so t=0 is exactly the current input and t=1 the next):
  cut; blend `mix(a,b,t)`; add `a*ka + b*kb`; diff `|a.rgb*ka - b.rgb*kb|`; layer (b over `a*ka` with alpha `b.a*kb`);
  mult and sub go a → a*b (or a−b) → b in two halves.
- Eases: hydra-synth's easing table, copied in (it isn't exported): linear, sin, easeIn/Out/InOut Quad/Cubic/Quart/
  Quint, or a function.
- One shader per array length: `_srcArrayN` (type `src`, N `sampler2D` inputs + uniforms idx, nxt, t, mode), defined
  with `setFunction` on first use and again if hydraWrap's wrapper changed (it uses `hydraWrap.currentWrapper`
  instead of `fract`). idx/nxt/t are uniform functions sharing one per-frame cache, so switching never recompiles.
- `window.src` is a getter/setter: arrays go to the array version, everything else to the current `src`; hydra-wrap
  re-defining `src` (setWrap/setMirror…) only replaces the inner function. Loaded last in `loadBuiltInExtensions`.
- Listed in the reference panel's Iteration section (`reference-data.js`).
- Verified with solid red/green/blue inputs, time frozen (`speed = 0`) and set exactly: cut steps r→g→b→r; blend
  128/128 at the beat; add yellow mid-way; mult black; easeInOutCubic 239/16 at a quarter; transition 0.5 holds then
  changes; `.fast(2)`; layer and sub; scrollX after it; plain `src(o0)` unchanged; errors for a chain, unknown mode or
  ease; still works after `hydraWrap.setMirror()`.

### 4d. 3D shapes that wrap an output (`public/extensions/hydra-3d.js`, written for Ouroboros, 2026-12-09)
- Sources `cube`, `sphere`, `plane`, `cylinder`, `torus`. Each takes an output/source as its first input (default
  `o0`) and wraps it around the shape: `cube(o1).out()`. Common inputs: `size`, `rotX`, `rotY`, `rotZ` (radians,
  applied X then Y then Z), `spin` (extra radians/s around the vertical axis, default 0.2), `shade` (0 flat to 1 full
  lambert light). `cylinder` adds `height` and `torus` adds `thickness`, both right after `size`. Being normal float
  inputs, all of them accept numbers, functions and Hydra arrays.
- Each is one `setFunction` of type `src` with a `sampler2D` input: per pixel a ray from a fixed camera (z = 3, focal 3,
  so at z = 0 the screen is 2 units high and `size` 1 = full height) is turned into the shape's space (`v * R` =
  inverse rotation) and intersected analytically (box slabs, sphere, plane, cylinder side + caps); the torus is
  sphere-traced (max 96 steps) inside its bounding sphere. Misses return `vec4(0)`, so `.layer()` works.
- UVs: plane = whole feed at the screen's aspect (`plane(o0, 1, 0, 0, 0, 0)` covers the screen exactly); cube = whole
  feed per face; sphere = equirectangular, seam at the back; cylinder = once around + whole feed on each cap; torus =
  once around ring and tube.
- The globals are wrapped (`window.X` and `hydra.synth.X`): a chain as the first input throws a clear message, because
  Hydra would inline the chain's GLSL where a sampler is expected and fail with a GLSL error. Send chains to an output.
- Limit: one shape per call, no shared depth buffer, so layered shapes don't hide each other by depth.
- None of the 171 shuffle sketches use these names outside Shader Park code (which runs in its own scope).
- Reference panel: blurbs and origin tag `3d` in `reference-data.js` (inputs come live from `glslTransforms`).
- Verified (headless Chromium, SwiftShader): all five render; functions and arrays as inputs; `.layer()`, `.scrollX()`,
  feedback (`cube(o0)` into `src(o0)` chain); the chain error shows in the editor's bottom line.

### 4b. Shader Park: removed (2026-12-12, Joel's ask: "it doesn't match the rest of Ouroboros")
- It was built in as shader-park-core 0.2.8 (`src/lib/vendor/`, 2.8 MB) with a global `sculptToHydraRenderer`
  wrapper (`setupShaderPark()` in `Hydra.js`) that sent its passes through the background loader. All of that is gone:
  the vendor files, the wrapper, the loader's `outPasses`/`clearEachFrame`, the reference panel's "Shader Park"
  section, its autocomplete entry and highlighting name, and the README credit. The built app's main bundle went
  from 1.62 MB to 1.04 MB (minified).
- The loader's `install()` still deletes an output's own `tick` before installing a patch, so a sketch that imports
  Shader Park's stock bridge itself (it replaces `output.tick` to clear each frame) stops clearing once a normal
  patch replaces it.
- The 16 shuffle sketches that used Shader Park (they `await import()`ed it from unpkg.com) were moved to
  `my-sketches-removed.json` (change 6), so shuffle and slideshow no longer play them. Don't re-add it without asking.

### 5. Function reference panel
- Files: `src/views/Reference.js`, `src/views/reference-data.js`, `public/css/reference.css`.
- Hooks: a book icon in `src/views/toolbar.js`; `state.showReference` and the `ui: toggle reference` event in
  `src/stores/store.js`; the component and a `<body class="reference-open">` in `src/views/main.js`.
- Put the open class in the body **template**. choo re-renders `<body>`, which strips classes added with `classList`.
- Shader functions and their inputs are read live from `hydraSynth.generator.glslTransforms`. `reference-data.js` only adds
  descriptions (`BLURBS`), origin tags (`ORIGIN`) and the non-shader sections (`EXTRA_SECTIONS`).
  - Add a blurb there for any new function. Descriptions are original wording.
- The panel slides in (CSS transform). The canvas, editor and `#info-container` widths animate in step, and the output
  re-renders at the new size once the size settles (see change 2).
- Sections start collapsed. Searching expands sections with matches and restores them when cleared.
- **Extras toggle** (header switch): hides everything that isn't stock Hydra.
  - "Standard" shader functions come from `window.hydraStandardFunctions`, a Set of `glslTransforms` names recorded in
    `Hydra.js` **before** the extensions load. Stock names that a library replaces (scroll, src, prev, ...) count as
    standard.
  - Non-shader sections carry `standard: true/false` in `EXTRA_SECTIONS`.
  - Section counts show the visible number. The choice persists in `localStorage` (`hydraHome.refShowExtras`).
  - Measured: 161 entries with extras on (188 before hydra-blend was removed), 82 off. With extras off: 8 sources, 10 geometry, 16 color, 7 blend,
    11 modulate, plus the standard non-shader sections.
- Origin tags (`ORIGIN`) say which library a function comes from, or "changed by …" for a replaced stock function.

### 5b. No welcome window on launch (`src/stores/gallery-store.js`)
- Upstream opens the info window on launch when the URL has no sketch. The gallery callback now always emits
  `ui: hide info`. The **?** toolbar button still opens it.

### 6. Startup and shuffle (`src/stores/gallery.js`, `src/stores/gallery-store.js`, `public/my-sketches.json`)
- No `?code=` / `?sketch_id=` in the URL: the editor starts **empty**. Upstream loaded a random example.
- The shuffle button (`gallery:showExample`) loads a random sketch from `public/my-sketches.json`, never the same one twice
  in a row. It runs the sketch, sets the editor text and puts `?code=` in the URL.
  - Restores `+` in the base64 if URL parsing turned it into a space.
- `my-sketches.json` holds 155 Hydra share links the user posted in a Discord channel, from 2026-07-22 to
  2026-11-20. Entry shape: `{ posted, discordMessage, link, chaos, chaosStats }`; the app uses `link` and `chaos`.
- **Git:** the copies of `my-sketches.json` and `my-sketches-removed.json` committed to the GitHub repo have no
  `discordMessage` ids and a generic `source` (the user's choice, 2026-12-07). The local files keep them, and both
  paths are marked `git update-index --skip-worktree` so a `git add` won't upload the Discord details. To commit a
  real change to the list, write a cleaned copy (drop `discordMessage`, keep `source` generic) the same way, or ask.
- 2026-12-11: the "work it / harder" text sketch (index 20) had `tex = textures[index]`; `textures` doesn't exist,
  so it stopped with a ReferenceError before `update` was set and the words never changed. Now
  `tex = text(words[index]).modulate(noise(2, .1), .1)` + `tex.out(o3)`, so the first word shows at once and `update`
  steps through the list each beat. Only `link` changed (re-encoded as `btoa(encodeURIComponent(code))`).
- 2026-12-04: 15 of the original 186 were removed at the user's request and moved to `public/my-sketches-removed.json`
  (each with `originalIndex` and `reason`): 5 too big to load, 3 never finished loading, 4 over 5 s to load, 3 using
  GIFs or images from other sites. Audit details: `hydra@home/sketch-audit.md`. Shuffle only reads `my-sketches.json`.
- 2026-12-12: the 16 sketches that use Shader Park (they imported it from unpkg) were moved there too, at the user's
  request when Shader Park was removed (change 4b): original indices 27-32, 51, 52, 54, 56, 60, 150, 159, 161-163,
  reason "uses Shader Park". 171 → 155 in shuffle and slideshow. (Counts of "171" elsewhere in this file are from
  before.)

### 7. Background shader compile (`src/lib/background-compile.js`, hooked in `Hydra.js`)
- Upstream compiles inside `.out()`, which blocks the page until the GPU driver finishes. Big patches froze the editor
  and visuals; an 8.5 KB shader caused a 470 ms freeze.
- `.out()` is replaced on `hydra.generator.sourceClass.prototype`. It hooks at `.out()`, not `Output.render`, because
  hydra-outputs' `setBufferCount` overrides `render` per output.
  - It compiles and links the new program with raw GL and polls `KHR_parallel_shader_compile`'s `COMPLETION_STATUS_KHR`
    each frame, without blocking. The current patch keeps playing.
  - Everything one evaluation queues forms a **batch**. The batch stays open until a `setTimeout(0)` after the code runs.
  - When every job in the oldest batch is done, all those outputs call the real `output.render(glsl)` on the same frame.
    regl's recompile of the same source hits the browser's shader cache: no measurable hitch.
  - `render()` called during an evaluation that queued shaders is deferred until that batch swaps
    (`loader.deferIfLoading`).
  - A newer `.out()` to the same output drops the older pending job.
  - Compile/link errors keep the current patch and show the first line in the editor log line
    (`src/views/editor/log.js`, class `log-error`).
  - Without the extension, or on any unexpected exception, it falls back to stock `.out()`.
  - **Several variants per output** (for hydra-iterate array inputs): a job holds `glslList` plus `chooser`, and `parts`
    holds one raw GL program per variant. The job is ready only when **every** part is. `install()` then calls
    `output.render()` once per variant to capture each regl draw command, and sets `output.draw` to a wrapper that draws
    `draws[chooser()]` each frame. Measured: no playback cost; frame times matched a single patch even switching 4×/s.
    The loading box counts every variant.
  - **Shader size checks** (added for generated patches, where nested `modulate()` grows the text about 4× per step):
    - Over `LARGE_SHADER_CHARS` (30 KB): warns in the editor log line, then loads as normal.
    - Over `MAX_SHADER_CHARS` (1 MB): refused with an error; the current patch stays. A GPU compile can't be aborted
      once started, so a huge one would hold up every later compile even after cancel.
    - A `RangeError` while building the text (past the browser's string limit) is also reported, not thrown.
  - The loader's `onError`/`onWarn` (in `Hydra.js`) emit `log: message` (`store.js`) in a `setTimeout(0)`, which puts
    the text in `state.errorMessage`. Writing to the log line directly (as before) was erased at once: the size checks
    run during the eval, and the eval callback then re-renders the log with the store's empty message, so a refused
    patch showed no message at all.
- Measured: `.out()` returns in about 0–1 ms. A 15 KB shader compiled in about 3.3 s with no frame over 18 ms.

### 8. Cancel a slow shader load (`src/views/ShaderLoading.js`, `public/css/shader-loading.css`)
- The loader reports `onProgress({ loading, elapsedMs })` each frame while loading, and once with `loading: 0` at the end.
  `Hydra.js` passes it to `showShaderProgress`.
- Once the oldest pending batch has been loading for **1 s**, a pill appears at the bottom right of the canvas:
  "loading shader 1.4s [cancel]". It moves left of the reference panel when that panel is open.
  - It's a cached choo component in the `main.js` template. Elements appended to `<body>` directly get removed on re-render.
- **cancel** calls `loader.cancel()`. That drops every pending batch, including deferred `render()` calls, keeps the current
  patch, and writes "cancelled loading …" to the editor log line.
- Abandoned programs (cancelled or superseded) are **not deleted right away**. Deleting a program the driver is still
  compiling makes Chrome's GPU process wait for it, which stalled the next GL call for 7.6 s in testing.
  They go on an `orphans` list and are deleted once `COMPLETION_STATUS_KHR` reports them done.
  After the fix: no frame over 19 ms after cancelling, and a new small patch appeared about 0.1 s after a cancel.

### 9. Tap tempo, Ctrl+Shift+B (`src/lib/tap-tempo.js`, installed in `EditorComponent.js` `load()`)
- A `keydown` listener on `window` in the **capture** phase, so it works with the editor hidden or another input
  focused. It calls `preventDefault` + `stopPropagation`, so CodeMirror never types "B" and Chrome's bookmarks-bar
  shortcut is suppressed. Key repeat (`e.repeat`) is ignored. Cmd+Shift+B also works.
- bpm = 60000 / average gap over the last 8 taps, rounded to a whole number and clamped to 20–400. It needs 2 taps;
  a gap over 2 s starts a new count.
- On each tap after the first: sets `window.bpm` (not `synth.bpm`, which `sandbox.tick()` overwrites from
  `window.bpm`), then rewrites the number in the first line matching `bpm = N` or `window.bpm = N` (the rest of the
  line is kept). With no such line, `bpm = N` is inserted at line 1.
- Edits use the CodeMirror origin `+taptempo`, so a quick run of taps merges into one undo step.
- Messages go to the editor's bottom line (`log.log`). `window.hydraHomeTapTempo.tap(t)` / `.reset()` are there for
  testing with exact timestamps.
- Not done (the user may want it later): aligning the beat phase to the last tap.

### 10. Display mode: a second window for the visuals (`src/lib/display-window.js`, `public/display.html`)
- Toolbar **tv** icon (`display: toggle`) opens `/display.html` with `window.open(..., 'hydra-display', 'popup')`.
  While it's open, a **code** icon (`display: toggle code`) shows or hides the code on the display.
  State lives in `src/stores/display-store.js` (`state.displayOpen`, `state.displayShowCode`; the latter persists in
  `localStorage` as `hydraHome.displayShowCode`). `main.js` adds `display-open` to the body class.
- `display.html` has no app code of its own: it calls `window.opener.hydraHomeDisplay.attach(window)` on load and
  every 500 ms when the opener's object changed, so it reconnects after either window reloads.
  Double-click toggles full screen; the pointer hides after 2 s still.
- **Picture:** nothing renders twice. After each Hydra tick, the WebGL canvas is copied with `drawImage` into the
  display's 2D canvas, in the same task, so the drawing buffer is still valid (`preserveDrawingBuffer` is off).
- **Frame driver:** Hydra is created with `autoLoop: false`. `display-window.js` ticks it from the display window's
  `requestAnimationFrame` while that's firing, otherwise from the editor window's (one driver at a time; the editor's
  loop skips while the display drew a frame in the last 100 ms). Chrome stops rAF in hidden/covered windows, so a
  full-screen display covering the editor would otherwise freeze. Measured: 60 ticks/s with both windows visible.
  - `window.hydraHomeRequestFrame(cb)` runs `cb` after the next tick. `background-compile.js` polls with it instead
    of `requestAnimationFrame`, so new patches still swap in while the editor window is hidden.
- **Resolution:** while the display is open, Hydra renders at the display window's inner size (via
  `resizeKeepingPictures`); the editor's canvas is letterboxed with `object-fit: contain` (`public/css/display.css`).
- **Code overlay:** the editor text is tokenized with CodeMirror's `runMode` (javascript mode, `globalVars`) and
  written as `pre.CodeMirror-line > span[role=presentation] > span.cm-*`, so the editor's theme CSS
  (`codemirror.css`, `tomorrow-night-eighties.css`, loaded by `display.html`) gives the same look. Re-rendered on the
  next frame after a CodeMirror `changes` or `cursorActivity` event; scrolls to keep the cursor line on screen when
  the code is taller than the display.

### 11. Record button: MP4 with system audio, length/sound/size chosen first (`src/lib/recorder.js`, `server/recordings.js`)
- **Choices before recording** (2026-12-12, GitHub issue 8; `src/lib/recording-options.js`): the record button opens a
  panel (`#recorder-setup`, phase `setup`, in `recorder-view.js`) with length (chips 10 s–2 min plus a number field,
  1–180 s), sound (computer's sound / no sound: then no share dialog at all) and size (9:16 1080×1920, 4:5 1080×1350,
  1:1 1080×1080, 16:9 1920×1080, 16:9 1280×720, 4:3 1440×1080, "same as the window" = its shape with the longest side
  1920, custom 128–2160 per side). Sides are rounded to even (H.264 yuv420p). **start recording** (or Enter in a
  number field) starts; the record button again, cancel or Esc closes it. Saved in localStorage
  `hydraHome.recordingOptions`; the defaults are the old behaviour (30 s, sound, 1080×1920). Not in the settings file.
  Store events `recorder: options | start | close setup`. Sizes in messages (fps note, warnings, server freeze
  warning via `?width=&height=`) name the chosen size. The server's length cap went from 60 to 180 s.
  `hydraHomeRecorder.startForTest(options)` takes the same options. Verified (headless Chromium): defaults shown,
  choices saved, custom 1001×5000 → 1002×2160; 4 s 1280×720 no sound → ffprobe 1280×720, 4.000 s, 60 fps; 3 s
  1920×1080 and 1080×1920 the same; choosing sound still asks to share (the headless browser refuses: "Not supported").
- Toolbar red dot (`recorder: toggle`): start; during the countdown it cancels; while recording it stops early and keeps
  the clip. State in `src/stores/recorder-store.js` (`state.recorder` = the recorder's status object); UI in
  `src/views/recorder-view.js` (plain function view in `main.js`), `public/css/recorder.css`. Body class `recording`
  during countdown + recording letterboxes the editor canvas (`object-fit: contain`).
- **Sound:** `getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: {...no processing, suppressLocalAudioPlayback:
  false}, systemAudio: 'include' })`. Video tracks are stopped at once; the audio track is kept in `audioStream` and
  reused until it ends, so Chrome asks once per session. An AnalyserNode (not connected to the speakers) drives the meter.
- **Picture:** `window.hydraHomeSetRenderSize({ width: 1080, height: 1920 })` (in `Hydra.js`, overrides the size in
  `fitToContainer`, through `resizeKeepingPictures`) from the countdown until the end. A 1080×1920 2D canvas copies the
  Hydra canvas in `display.onFrame()` (persistent hook in `display-window.js`, runs right after each tick in the same
  task); `canvas.captureStream(0)` + `requestFrame()` feeds `MediaRecorder` (`video/mp4;codecs=avc1.64002A,mp4a.40.2`).
- **Lessons (all measured on the user's AMD Radeon integrated GPU, Chrome 158):**
  - Chrome only captures a canvas stream while its window is **painted**; minimized or fully covered windows aren't,
    and the video stops while the audio continues. Chrome still reports such windows as `visible`. So the capture canvas
    is created in the **display window's document when it's open and visible**, else the editor's. A rAF loop in that
    window detects real stalls (no paint for 1 s) for the live warning.
  - **WebCodecs was tried and dropped:** `VideoEncoder` H.264 at 1080×1920 runs 10–30 fps here (High profile at 1080
    wide falls back to software ~11 fps; Baseline/HEVC hardware ~30), MediaRecorder ~58 fps. mp4-muxer was installed
    and removed again. AudioEncoder has no AAC on this machine.
  - **GPU overload resets the WebGL context.** Heavy patches cost far more at 1080×1920 (the user's 4-layer
    osc/noise/voronoi + feedback piece: 11 ms/frame at window size, 27 ms at 1080×1920). The first `keepRunning` worker
    ticked whenever rAF was >50 ms late, i.e. exactly when the GPU was the bottleneck, flooding it until Chrome lost the
    context (`CONTEXT_LOST_WEBGL`) and the picture froze mid-recording. Now `keepRunning` only ticks when no rAF for
    250 ms (window really not painting) and waits for the GPU after each tick (1-pixel `readPixels`). 4/4 clean 30 s
    recordings of that piece after the fix (it failed in 1 of 5 of the user's tries before).
  - On `webglcontextlost` during recording, it stops, keeps what was recorded and says to reload Hydra.
- **Warm-up and trim:** MediaRecorder starts at the beginning of the countdown (its first second used to stutter).
  The POST carries `?start=<s after recorder start when the countdown ended>&length=<s>`; the server cuts that with
  ffmpeg and **re-encodes**: libx264 veryfast, High, yuv420p, CRF 17 (max 20 Mbps), CFR 60 fps, AAC 256k, +faststart
  (~15 s for 30 s; ~75 MB). x264 was faster than h264_amf here (13 s vs 17.6 s for 26 s).
- **Only the page itself may call it** (2026-12-11): requests whose `Sec-Fetch-Site` is cross-site, or whose `Origin`
  host isn't the server's, get 403. Before, any open website could POST there (open Explorer windows, upload
  500 MB files, recycle recordings by guessing their timestamp names). `vite.config.js` also sets
  `server.cors: false`: Vite 4 answered every origin with `Access-Control-Allow-Origin: *`, which let other
  websites read files through the dev server (with the `?import&raw??` bypass, even files outside the project).
- **Server** (`server/recordings.js`, Vite plugin in `vite.config.js`; editing it restarts the dev server): saves to
  `%USERPROFILE%\Videos\Hydra\hydra-YYYY-MM-DD_HH-MM-SS.mp4`; ffmpeg from PATH or the WinGet Gyan.FFmpeg folder.
  `firstFreeze()` scans Chrome's raw video packet times inside the cut and warns where the picture first stops for
  >0.5 s. `GET /file?name=` serves the clip for the preview, `POST /show` opens Explorer, `POST /discard` sends it to the
  Recycle Bin. Names are checked against a strict regex. If the endpoint fails, the browser downloads Chrome's file.
- Not done yet (step 2): posting to Instagram (Graph API, needs a Creator/Business account and a Meta app).
- **Adaptive frame rate** (2026-12-07; `src/lib/adaptive-fps.js`, `src/lib/gpu-frame-timer.js`): live capture at
  1080×1920 skipped frames and stalled when a patch needed more than 16.7 ms a frame. Now:
  - **Frame cost = GPU time** from `EXT_disjoint_timer_query` (begin in `display.onFrameStart`, end after the capture
    copy in `display.onFrame`; results polled a frame or two later; disjoint frames dropped). Measured on the user's
    machine at 1080×1920: light 5 ms, medium 8, heavy 13.5 (p90 15), heavier 17.6. **Don't time it with
    `readPixels`/`gl.finish` on the clock:** in Chrome that also waits for the page's compositing, so even
    `osc().out()` measured ~16 ms and would have been recorded at 30 fps.
  - **Controller** (`createFrameRateController`): levels 60/30/20; p90 of the last 30 costs; step down when p90 > 90%
    of the current frame time (after ≥ 10 frames at that rate), step up when p90 < 70% of the faster rate's frame time
    for 2 s. Simulated: light/borderline stay 60, 27 ms → 30 in 0.24 s, 40 ms → 20, one 500 ms hiccup → no change.
  - **Cap** (`display.setFrameCap(fps)` in `display-window.js`): the frame driver only ticks when
    `now - lastTick >= 1000/fps - 4`; `dt` still follows the clock, so motion keeps its speed (measured ratio 1.000).
    The recorder sets 60 from the start (also caps >60 Hz screens) and clears it in `cleanUp`.
  - Without the timer extension: counts late frames (gap > 1.5 × frame time); ≥ 6 of the last 20–30 → `stepDown()`.
    It never steps back up then.
  - **Reporting:** `status.fps` → the REC pill shows "30 fps" when below 60; segments `{ fps, from, to }` (seconds
    after the countdown; the countdown settles the start rate) → `describeFrameRates()` → `result.fpsNote`, shown under
    the freeze warning in the result panel. The server still outputs CFR 60 (ffmpeg repeats frames), and its freeze
    check (> 0.5 s gaps) isn't triggered by 30/20 fps.
  - **Lighter preview:** `display.setLightPreview(true)` while recording: the display window gets a half-size copy on
    every 2nd frame and its code overlay pauses (caught up afterwards).
  - Test-only: `hydraHomeRecorder.startForTest()` records the picture without asking to share sound.
  - Verified in the browser pane: cap gives exactly 60/30/20; heavier piece → 30 fps from the countdown, 30 s
    recording with no freeze warning, ffprobe 1080×1920 60/1, 1800 frames; light → heavier at 10 s → light again gave
    "30 fps from 10.1 s to 23.1 s". Not tested: the lighter display-window preview (the pane can't open that window).

### 12. Syntax highlighting and the settings panel
- **Highlighting** (`src/lib/hydra-syntax.js`): CodeMirror 5 mode `hydra` wraps the stock `javascript` mode
  (`globalVars: true`) and adds a class to `variable`/`variable-2`/`property` tokens that are Hydra names:
  `hydra-source` (type `src`), `hydra-geometry` (`coord`), `hydra-color` (`color`), `hydra-blend` (`combine`),
  `hydra-modulate` (`combineCoord`), `hydra-output` (`o0`-`o15`, `s0`-`s3` by regex, `out`, `render`, `init*`, hydra-outputs
  methods), `hydra-global` (`time`, `bpm`, `mouse`, `a`, array methods, hydra-iterate/instance/wrap helpers).
  Shader names are read live from `hydraSynth.generator.glslTransforms` (names starting with `_` skipped);
  hydra-text's `text` etc. count as sources.
  - `useHydraMode(cm)` (called in `editor/editor.js`) registers the editor. `refreshHydraNames()` runs after every
    eval (`store.js`, `repl: eval` callback): if the number of shader functions changed (setFunction, loadScript),
    the name map is rebuilt and the mode option is reset with a new `version` object so CodeMirror re-highlights.
  - The display window's code overlay (`display-window.js`) uses the same mode through `runMode(..., hydraMode())`.
- **Colours and font** (`public/css/syntax.css`, loaded by `index.html` and `display.html` after the theme): every
  token class reads a CSS variable (`--hl-text`, `--hl-comment`, ... `--hl-global`, `--code-font`, `--code-size`).
  Selectors carry `.CodeMirror-line` so they beat `tomorrow-night-eighties.css`. Highlighting off = `syntax-off`
  class on `<html>` (not `<body>`, which choo re-renders): all tokens get `--hl-text`. The console line's font uses
  `#editor-container .console` because `style.css` loads later.
- **Settings** (`src/lib/editor-settings.js`): `{ highlight, preset, colors, font, fontSize }` in localStorage
  `hydraHome.editorSettings`; `applySettings(s, doc)` sets the variables. Presets: `hydra@home` (default), `classic`
  (stock tomorrow-night-eighties colours, i.e. the old look), `neon`. Editing one colour switches the preset to custom.
  Fonts: Windows' monospace fonts plus a few others, and a free-text "another installed font" (quotes/semicolons
  stripped). Size 10-48 px (default 18, as before).
- **Code position / padding** (2026-12-12, replaced the "wrap lines halfway" switch `wrapHalf`): editor page section
  **code position**: `settings.padding = { top, right, bottom, left }` in % of the screen (0-80 per side; a side and
  its opposite add up to at most 80, the side being dragged wins, `clampPadding`). `applySettings` sets
  `--pad-top/right/bottom/left` on `<html>`; `syntax.css` positions the editor's `.CodeMirror` with them
  (`top/left: 15px + pad`, `width: 100% - 60px - left - right`, `height: 100% - top - bottom`, so all zeros = the
  stock box), and `display.html`'s `#display-code` rule uses the same variables. CodeMirror's `lineWrapping` breaks
  lines at the box's right edge, so right padding also sets where lines wrap. Every change calls `cm.refresh()`
  (`fontChanged` path). The section has a small picture of the screen (window aspect) with the code box in it,
  presets (full screen, left half, right half, centre, bottom) and four sliders. Old saves with `wrapHalf: true` load as
  right 50 (`normalizePadding`). "Reset everything" resets padding too.
  Verified (headless Chromium, 1280×800): an old `wrapHalf` save → box 15..595 px; centre → 335,91..915,699 and a long
  line wraps inside it; sliders clamp; full screen and reset → 15,15..1235,775 (same as before the change).
- **Cursor options** (settings panel page **cursor**; `settings.cursor` in `hydraHome.editorSettings`):
  `style` line | block | underline, `width` 1–8 px (line thickness / underline height), `color` (swatches or picker;
  default #999999 = stock), `invert` (`mix-blend-mode: difference`, colour forced white; the cursors layer is raised
  to z-index 4 so it reaches the picture), `outline` none | dark | glow (box-shadow), `blink`, `lineHighlight`.
  - CSS: `public/css/cursor.css`, driven by `--cur-color`/`--cur-width` and `html.cur-*` classes from `applySettings`.
    Block/underline use CodeMirror's own `cm-fat-cursor` wrapper class, which makes it size the cursor to the
    character (underline = bottom stripe of a background gradient, because stock CSS forces `border: 0` there).
  - `src/lib/cursor-style.js` `applyCursorToEditor(cm, cursor)`: toggles `cm-fat-cursor`, sets `cursorBlinkRate`
    (0 = solid), adds/removes the `hh-cursor-line` background class on cursorActivity. Called from `Settings.load()`
    (waits for `window.cm`) and on every change. The editor page's "reset everything" keeps the cursor; the cursor
    page has its own reset.
  - The real cursor is hidden whenever the editor isn't focused (stock CodeMirror), so the page has a preview
    (`.cur-preview`, a busy CSS gradient background with a sample cursor using the same classes).
  - Verified: computed styles for every option on the real cursor, `cm-fat-cursor` toggling, blink rate 0/530, line
    class, saving; screenshot of an inverted block over a chaos-10 sketch.
- **Mouse pointer** (`settings.mouse` `{ style: system | arrow | crosshair | ring | dot, size 16–96, color }`, on the
  cursor page): `mouseCursorCss()` in `editor-settings.js` draws an SVG (colour fill + black outline) as a data-URL
  `cursor` value with its hotspot (arrow tip, or centre) and a fallback keyword; `applySettings` puts it in
  `--mouse-cursor` with `html.mouse-custom`. `cursor.css` applies it with `!important` to everything except buttons,
  inputs, selects, labels, links, `.icon` and the reference panel's copyable signatures, so controls keep their hand.
  `system` (default) removes it. The cursor page shows the pointer image over the busy preview background.
- **Save / load all settings** (`src/lib/settings-file.js`, footer of the settings panel on every page):
  JSON `{ app: 'hydra@home', kind: 'settings', version: 1, saved, editor, slideshow, toolbar }`. Save uses
  `showSaveFilePicker` (Chrome's save dialog) when present, else a download (`hydra-settings-YYYY-MM-DD.json`);
  cancelling does nothing. Load reads a chosen file (≤ 1 MB, must have `app`/`kind`), then applies each part through
  the normal checks: `normalizeSettings()` (editor; drops unknown keys, strips `;{}<>\` from the font), the
  `slideshow: settings` event (`normalize`), and the new `toolbar: set` event (`normalizeToolbar`). Errors show in red
  in the footer and change nothing.
  - The panel is a flex column: pages scroll (`.set-body` flex 1, min-height 0), the footer stays.
  - Verified: save written through a stand-in picker; after changing mouse, highlighting, font size, slideshow interval
    and a toolbar button, loading the file restored all of them; a non-hydra file and a non-JSON file were refused.
    The browser pane has no `showSaveFilePicker`, so there it would download instead.
- **Panel** (`src/views/Settings.js`, `public/css/settings.css`): choo component with self-managed DOM, like
  `Reference.js`. Toolbar gear icon → `ui: toggle settings` (`state.showSettings`, `store.js`). Changes apply live,
  are saved, and are sent to the display window with a `hydrahome-settings` window event (`display-window.js` applies
  them to its document; it also applies the saved settings on `attach`). Font changes call `cm.refresh()` so
  CodeMirror re-measures. Escape or × closes it; it moves left of the reference panel when that's open.

### 13. `shift()` matches online Hydra (`matchOnlineShift()` in `src/views/Hydra.js`)
- hydra.ojack.xyz loads hydra-synth from jsdelivr **without a version**, so it runs the latest (1.4.0 since 2025-09).
  Change 1 loads `node_modules/hydra-synth`, which `package-lock.json` pins at **1.3.27**, so going offline froze
  the engine at that version.
- The only shader-function difference between 1.3.27 and 1.4.0 (`src/glsl/glsl-functions.js` diffed) is `shift`:
  1.3.27 does `c2.x = fract(c2.x + x)` on every channel, so an opaque pixel's alpha 1.0 becomes 0.0 and shifted
  content disappears under `layer()`/`mult()` (some sketches went black, a shifted circle showed only its soft edge).
  1.4.0 does `c2.x += fract(x)`. `matchOnlineShift()` installs the 1.4.0 version with `setFunction` right after Hydra
  is created, before `hydraStandardFunctions` is recorded (so it still counts as stock).
- Verified: sketches 81, 87, 106 of `my-sketches.json` went from black to showing a picture; `src(o3).shift(.1)` of an
  opaque white circle keeps alpha 255 (was 0).
- If hydra-synth is ever upgraded to 1.4.0 or later in `node_modules`, this override can go.

### 14. Slideshow mode (`src/stores/slideshow-store.js`, `src/lib/slideshow-settings.js`, `src/views/SlideshowBar.js`)
- Toolbar **images** icon (`slideshow: toggle`, yellow while playing) plays random sketches from `my-sketches.json`.
  Events: `slideshow: start | stop | toggle | next | settings` (partial settings object). State: `state.slideshow`
  `{ playing, settings, shown, skipped, total, phase }`.
- Loads each sketch through `gallery:showExample` with `{ index, count }` (`gallery-store.js` now accepts that; with no
  index it's the old random shuffle; `count` re-reads the list if the file changed). Before each sketch it resets
  `update` (window and `synth.update`), `speed = 1` and `bpm = 30`, which `hush()` leaves alone.
- **Timing runs on `hydraHomeDisplay.onFrame`**, not timers: with the display window on a projector the editor window
  may be hidden, and Chrome throttles hidden-window timers (eventually to once a minute).
  - `loading` phase: waits until `hydraHomeLoader.loading` is 0 (or 1 s if nothing was queued). Over `skipAfter`
    seconds → `loader.cancel()` and the next sketch; an eval error (`state.isError`) → skipped too. Skips are written
    to the log line.
  - `showing` phase: `interval` seconds (the timer starts after loading), then the next sketch.
- No-repeat mode deals a shuffled deck of indices; a new round doesn't start with the sketch that ended the last one.
- Stops on: the toolbar button, Esc (capture listener; ignored inside `#settings-panel`, where Esc closes the panel),
  and typing in the editor if `stopOnType` (CodeMirror `change` with origin `+input`/`+delete`/paste/cut/drag/undo/redo;
  tap tempo's `+taptempo` and `setValue` don't count).
- Settings (localStorage `hydraHome.slideshowSettings`): `interval` 5–300 s (default 30), `skipAfter` 1–30 s
  (default 5), `noRepeat`, `hideCode`, `stopOnType`, `showProgress`. Body classes from `main.js`:
  `slideshow-playing`, `slideshow-hide-code`, `slideshow-progress` (`public/css/slideshow.css`).
- Progress bar: `SlideshowBar` component (choo `update` returns false); the store sets the fill's `scaleX` each frame.
- **Chaos range** (`chaosMin`/`chaosMax`, 1–10, default 1–10): the store builds a pool of indices whose `chaos` value
  in `my-sketches.json` is in range (entries with no `chaos` are always included) and only picks from it; a range
  change rebuilds the pool and applies from the next sketch. An empty pool stops with a log message.
  - Ratings (added 2026-12-04, `chaos` + `chaosStats { noise, motion, score }` on each entry): each sketch ran in the
    pane, waited 2.5 s, then its displayed output was read 6× about 0.25 s of Hydra time apart (`regl.read`, every
    2nd pixel, luminance). noise = mean |Δ| between neighbouring pixels; motion = mean |Δ| between samples per 0.25 s.
    score = mean of the two percentile ranks; levels = score deciles (18 + 9 × 17). Raw data:
    `hydra@home/chaos/chaos-measurements.json`, `chaos-levels.json`. Spot-checked: 1 = slow soft blobs, 5 = flowing
    colour swirls, 10 = dense shimmering texture.
  - Settings page: two range inputs stacked on one track (`.set-dual`, thumbs take pointer events); handles can't
    cross; shows "levels a to b: N of M sketches" (the page fetches the list for the count).
- **Settings panel pages:** `Settings.js` now has tabs, **editor** (change 12) and **slideshow** (start/stop, next,
  status, timing, options, reset). The last open tab is remembered (`hydraHome.settingsTab`).
- Verified in the browser pane: 5 s interval switched 5 sketches in 24 s; next, hide code, skip-after-5 s (loader
  stubbed busy), stop on typing / Esc / toolbar all worked. Not verified with the display window open (the pane opens
  popups in the same tab).

### 15. Collapsible toolbar and hideable buttons (`src/stores/toolbar-store.js`, `src/views/toolbar.js`, `public/css/toolbar.css`)
- A **»** button (`#toolbar-toggle-icon`, `toolbar: toggle collapsed`) at the toolbar's right end collapses the other
  buttons: `#toolbar-items` animates `grid-template-columns` 1fr → 0fr plus opacity, the inner row slides 40 px right,
  and the » turns into a dim «. 320 ms; `prefers-reduced-motion` turns it off.
- `state.toolbar = { collapsed, hidden: { id: true } }`, saved in localStorage `hydraHome.toolbar`. Events:
  `toolbar: toggle collapsed`, `toolbar: show button` (id, show), `toolbar: reset`.
- `TOOLBAR_BUTTONS` (in the store) lists the hideable buttons in toolbar order. **Hidden by default** (the user's
  choice): `add` (load library or extension), `mutator` (make random change), `info` (show info window).
- Always shown: the settings gear and the » button, so neither can be lost. A hidden button still shows while its own
  window or mode is active (extensions open, info open, slideshow playing, recording, display open, reference open),
  so it can be closed. The display window's code button follows the display button.
- Settings panel: third page **toolbar**, with one switch per button (with its icon) and **reset toolbar**.
- `#toolbar-container` is now `display: flex`.
- **Share to gallery removed** (2026-12-12, Joel's request): the upload button (`gallery:shareSketch`, only shown when a
  gallery server was set) is gone from `toolbar.js` and `TOOLBAR_BUTTONS`, and so is its Ctrl+Shift+G shortcut
  (`editor/keymaps.js` and the unused cm6 keymaps). The `gallery:shareSketch` handler in `gallery-store.js` stays,
  with nothing calling it.
- Verified in the browser pane: the defaults, collapse/expand (all five transitions run, the state is remembered),
  the switches and reset.

### 16. Microphone only when a piece uses audio (`setupLazyAudio()` in `src/views/Hydra.js`)
- Stock Hydra is created with `detectAudio: true`, whose `Audio` constructor calls `getUserMedia({ audio: true })`
  on load, so every visit asked for the mic. Now `detectAudio: false`, and `window.a` is a getter: the first read
  calls `hydra._initAudio()` and sets `hydra.detectAudio = true` (so `tick()` updates `a.fft`), then returns
  `synth.a`. Assigning `a = …` replaces the getter with a plain value (same as overwriting the global in stock).
- Comments and strings never read `a`; a local `const a` shadows the global. `window.hydraHomeAudioStarted()` reports it.
- The camera needed no change: only `initCam()` (hydra-synth `lib/webcam.js`) asks for it.
- Verified: no `getUserMedia` call on load or for plain pieces / comments / a local `a`; `osc(10, () => a.fft[0])`
  makes exactly one `{ audio: true }` request and `a.fft` has its 4 bins. None of the 171 shuffle sketches use `a`.

### 17. Formatting keeps your place (`formatCode()` in `src/views/editor/editor.js`)
- Ctrl+Shift+F (`editor: format code`) and the random-change button run js-beautify. Upstream then called
  `cm.setValue()`, which moved the cursor to the start and scrolled to the top.
- Now: nothing happens if the text is already formatted; otherwise the cursor's place is found again by counting the
  non-whitespace characters before it (formatting only changes whitespace), it's set with `{ scroll: false }`, and
  the view scrolls so the cursor's line keeps its height on screen. All in one `cm.operation`; one undo step.
- Verified: 72 messy lines → 293 formatted; cursor stayed inside `voro|noi(7`, at the same 200 px from the top of the
  view (scrollTop 812 → 4840 instead of 0); one Ctrl+Z restored the original.

### 18. Empty arguments keep the default (`src/lib/empty-args.js`, 2026-12-11)
- `osc(, 1)` means `osc(60, 1)`; `shape(4, , .1)` keeps the default radius; works for every function (stock,
  extensions, `setFunction`), nested sources and chained steps. It was a JavaScript syntax error before.
- **Rewrite before eval:** `fillEmptyArgs(code)` (called in `src/stores/repl-v2.js`, which runs all editor/shuffle/
  slideshow/URL code, and in the old `src/views/editor/repl.js` and the mutator's acorn parse) turns each empty slot
  inside parentheses (`,` right after `(` or after another `,`) into `undefined`. It only touches code that doesn't
  parse (checked with `new Function`), so valid code is never changed; array holes `[1, , 2]` and a trailing comma
  stay; strings, template literals, comments and regexes are skipped. The editor text and the `?code=` URL keep the
  empty arguments (such links won't run on online Hydra).
- **Engine:** stock Hydra passes `undefined` straight into the shader (`format-arguments.js` only checks
  `userArgs.length > index`). `installDefaultForUndefined(hydra)` (right after `new Hydra` in `Hydra.js`) replaces
  `generator.sourceClass` with a subclass whose `transforms` is a `TransformList` (Array subclass): its `push`
  swaps any `undefined` input for that input's `default`. Generators read `this.sourceClass` on every call, Hydra's
  chain methods use `this.transforms.push`, and `slice()` (hydra-iterate/instance `cloneSource`) keeps the subclass,
  so everything is covered. Plain JS functions (render, iterate, stack, instance) already use default parameters.
- The mutator (random change button) regenerates the code, so after it empty arguments show as `undefined`.
- Verified (headless Chromium): 13 pairs pixel-identical, e.g. `osc(,.5)` = `osc(60,.5)`, `color(,,.2)`,
  `modulate(noise(,0),)`, `cube(,1,.3,.4)` = `cube(o0,…)`, per-copy `instance(3,3,(i,j)=>rotate(,i))`,
  `stack(3,(i)=>shape(3+i,,.01))`. All 171 shuffle sketches unchanged by the rewrite; ran them all with no new errors.

### 19. Autocomplete, off by default (`src/lib/autocomplete.js`, `public/css/autocomplete.css`, 2026-12-11)
- Settings panel, editor page: switch **autocomplete: suggest Hydra names while typing** (`autocomplete` in
  `hydraHome.editorSettings`, default `false`; `normalizeSettings` keeps only `true`). `Settings.change()` and
  `load()` call `setAutocomplete(window.cm, on)`; settings files and "reset everything" go through the same path.
- Uses CodeMirror 5's show-hint addon (already imported by `editor.js`). While on, the list opens on `inputRead`
  after 2 letters of a name, or right after a `.`; **Ctrl+Space** opens it by hand (passes through when off).
  Up/Down, Enter or Tab insert, Esc closes. Nothing opens inside strings, comments or numbers (`0.5`).
- Entries: top level = shader sources + hydra-text + outputs/globals/helpers; after `.` = non-src shader functions +
  `out`, `iterate`, `fromText`, `instance`. Context after the dot: `]` array methods, `s0.` init*, `a.` audio,
  `Math.`, `hydraWrap.`, `oS.`, `mouse.`, `o0.` nothing. Shader names and inputs are read live from
  `glslTransforms` (so extensions/setFunction count), `_` helpers skipped. Ranking: exact-case prefix, any-case
  prefix, then contains (`rot` → `rotate`, `modulateRotate`).
- Each row shows the name in its highlighting colour and the signature like the reference panel
  (`osc(frequency = 60, ...)`; combine types show `texture` for Hydra's leading vec4 input). A box under the list
  shows the `BLURBS` text of the highlighted entry.
- Functions insert `name()` with the cursor inside (just the name if `(` follows). A bookmark (`insertLeft`) marks
  the added `)`; typing `)` there replaces it (`change.update` in `beforeChange`), so `osc(10)` doesn't end in `))`.
- Verified (headless Chromium): default off, no list while off (typing or Ctrl+Space); on via the switch, saved,
  still on after reload; `os` → osc first, Enter → `osc()`; `10).rot` + Tab → `osc(10).rotate()`; `[1,2].` → array
  methods; no list in `// osc`, `0.5`; Ctrl+Enter still evaluates with the list open.

### 20. Media folder: `s0.initImage("name")` / `s0.initVideo("name")` (`src/lib/media-folder.js`, 2026-12-11)
- Settings panel page **media**: choose a folder of images, GIFs and videos (`showDirectoryPicker`, read only).
  The handle is kept in IndexedDB (`ouroboros-media` / `handles` / `folder`), so it's remembered; Chrome may need
  the OK again after a restart: the page shows **reconnect**, and a Ctrl+Enter run that uses a name asks by itself
  (`requestPermission` is called before any `await`, inside the key press). Without the API (not Chrome/Edge) it
  falls back to `<input webkitdirectory>`, not remembered. Rescan / forget buttons; a filterable file list where a
  click copies `s0.initImage("cat")`. Subfolders up to 5 deep, max 5000 files, hidden names skipped.
- **Names:** full relative path, file name, or either without the extension, case-insensitive. A miss rescans the
  folder once (new files are found). The list shows the shortest name that is unique. Strings that look like URLs
  (`https:`, `data:`, `blob:`, `/`, `./`) and names not in the folder go to stock Hydra unchanged (a miss also
  writes a note in the log line). The file decides the kind: `initImage` on a video plays it and vice versa.
- **Patched on `HydraSource.prototype`** (`installMediaSources`, called after the extensions in `Hydra.js`):
  `initImage`, `initVideo`, `clear` (also used by `hush()`), `tick`. A per-source token makes the latest call win.
  Same file + size + mtime + params already on that source = **no reload** (re-running keeps a video/GIF playing).
- **Speed:** stills upload once. Animated GIF / WebP / PNG / AVIF are decoded up front with WebCodecs
  `ImageDecoder` (frames come out composited), each frame its own regl texture; `tick` only swaps `source.tex`
  by **Hydra time** (`synth.time`, so `speed` applies; delays under 11 ms play at 100 ms like browsers). The first
  frame shows while the rest decode. Over 256 MB of frames (`PRELOAD_LIMIT_BYTES`) it plays from the decoder
  instead, one upload per frame change, with a log note. Videos (blob URL, muted, looped) upload only when
  `requestVideoFrameCallback` reports a new frame (stock uploads every tick); if those callbacks stop (window
  hidden while the display window drives frames) it falls back to "currentTime moved".
- Decoded stills/animations are shared between sources and kept 30 s after the last source lets go (hush + re-run
  is instant), dropped sooner past 512 MB total. Video elements are per source and freed on release.
- `window.hydraHomeMedia` is the folder object (`status`, `pick`, `reconnect`, `rescan`, `forget`, `find`).
- The folder isn't part of the save/load settings file (a folder handle can't go in JSON).
- Five settings tabs now: `.set-tab` shrinks (`flex: 1 1 auto`, `min-width: 0`, padding 2 px, letter-spacing 0.04em,
  `nowrap`) so MEDIA doesn't fall off the panel's right edge (it did at 340 px). Checked with and without Chivo loaded.
- Verified (headless Chromium, folder stubbed with an OPFS directory): still = exact colour; a 3-frame GIF at 0.5 s a
  frame shows frame 0/1/2/0 at 0.1/0.6/1.1/1.6 s with time set by hand; re-run kept the same decoded entry;
  webm video by name and from a subfolder; `initImage` on a video; unknown name falls back with the log note;
  `hush()` releases all four; reload restores the folder (permission granted, 3 files); a 1000×1000 70-frame GIF
  (280 MB) took the streaming path and showed frames 0, 5 and 69 with the exact colours.

### 21. Masked color functions: `applyShift(mask, ...)` etc. (`public/extensions/hydra-apply.js`, 2026-12-11)
- For every color-type function X there is `applyX(mask, ...X's inputs)` (same defaults):
  `result = mix(image, image.X(...), clamp(luminance(mask), 0, 1))`. So `osc(10).applyShift(noise(1), .1)` shifts
  by nothing where the noise is black, by .1 where it's white, by .05 at mid grey. For additive/scaling functions
  (shift, brightness, color...) that equals scaling X's amount by the mask.
- 22 functions: the stock color ones and lib-color's, except stock `sum` (its GLSL doesn't compile upstream).
  Color functions added later with `setFunction` (or re-defined) get one too: `generator.setFunction` is wrapped
  (also `synth.setFunction` / `window.setFunction`). An existing function named `applyX` is never replaced.
- Each is a Hydra `combine` function; its GLSL carries a renamed copy of X's function (`_applyBase_X`), so it
  doesn't depend on X being in the chain. Loaded last in `loadBuiltInExtensions`.
- **Filed under Modulate** (the user's choice): the transform carries `refType: 'combineCoord'`, which the reference
  panel (`Reference.js`), highlighting (`hydra-syntax.js`) and autocomplete read before `type`. Also `blurb`
  (used when `BLURBS` has none), `applyOf`, origin tag `apply`, and the texture argument is shown as `mask`.
- Also fixed in `Reference.js`: Blend and Modulate entries listed Hydra's internal vec4 `color` input as an extra
  argument (`.blend( texture, color, amount )`); now `.blend( texture, amount )`, like autocomplete.
- Verified (headless Chromium): all 22 compile with raw GL; `solid(.2,.4,.6).applyShift(m, .1)` gives r 51 with a
  black mask, 76 (= `shift(.1)`) with white, 64 with mid grey; a chain as mask; a user `setFunction` color function
  got `applyMyRed`; Modulate shows 33 entries.

### 22. Hosted copy on GitHub Pages (`.github/workflows/pages.yml`, 2026-12-11)
- Every push to `main` builds the app (`npx vite build`) and publishes it at **https://pizzathehut3.github.io/ouroboros/**,
  so it can be used on a computer where nothing may be installed. The local dev server is unchanged.
- Pages serves the site from the `/ouroboros/` subfolder, so the build had to work away from `/`:
  - Runtime URLs are relative: `extensions/<file>` (`Hydra.js`), `my-sketches.json` (gallery, slideshow, settings),
    `display.html` (`display-window.js`), and `css/...` in `public/display.html`. `vite.config.js` already had `base: ''`.
  - choo only knew the routes `/` and `/dev` and threw "route '/ouroboros' did not match" before Hydra started;
    `index.js` adds `app.route('*', mainView)`.
  - `vite build` can't bundle the plain `<script src="/node_modules/hydra-synth/...">` tag (change 1) and left it
    pointing at a folder the built site doesn't have, so the built page had no engine. The `engineForBuild()` plugin
    in `vite.config.js` (build only) copies `hydra-synth.js` beside `index.html` and points the tag at it.
- Recording (change 11) has no server there: `recorder.js` skips the POST when `!import.meta.env.DEV` and downloads
  Chrome's file (untrimmed, countdown included, not re-encoded).
- Works there as at home: everything in the editor, extensions, shuffle/slideshow (committed `my-sketches.json`,
  without Discord details), settings (saved per browser), media folder (folders on that computer, Chrome/Edge).
  Needs the internet: the site itself, plus what already did (fonts).
- The site is public, like the repo. Instagram code never goes to the repo, so never to the site either.
- One-time setting (can't be done from a cloud session): repo Settings > Pages > Source = **GitHub Actions**.
- Verified: built site served from a `/ouroboros/` subfolder in headless Chromium: Hydra, extensions (`cube`, `text`)
  load, `osc().out()` draws, shuffle runs a sketch and sets `?code=`.

### 23. Logo (`docs/logo/`, `public/favicon.svg`, 2026-12-12)
- An abstract ouroboros: a loop that tapers from a round, solid magenta head to a hairline tail that slips under it,
  with curved fins on the outer edge that shrink toward the tail, coloured magenta → blue → light blue. Joel picked it
  from several rounds of options (shape "s8-fins-fade", palette "g4-ocean"); no eye or mouth, on purpose.
- Files: `ouroboros-logo.svg` (transparent, centred on the whole shape, works on light and dark; top of `README.md`),
  `ouroboros-icon.svg` (on a #111 rounded square, copied to `public/favicon.svg`), `ouroboros-icon-512.png`, and
  `ouroboros.ico` (16–256 px, PNG-in-ICO) for the Windows desktop shortcut (copied to the launcher folder, see the
  README there).
- Regenerate: `python3 docs/logo/source/make-logo.py c "g4-ocean+s8-fins-fade" > raw.svg`, then
  `node docs/logo/source/center.js raw.svg ouroboros-logo.svg 0.96` and
  `node docs/logo/source/center.js raw.svg ouroboros-icon.svg 0.78 "#111"` (needs Playwright, measures the bounding
  box). `make-logo.py` also holds the other shape (`s`) and palette (`g`) options.
- `index.html` and `public/display.html` use `favicon.svg` instead of Hydra's online favicon (relative path, so it
  works offline and on GitHub Pages).

### 24. `modulate()` takes a direction (`addModulateDirection()` in `src/views/Hydra.js`, 2026-12-12)
- `modulate(texture, amount = 0.1, direction = 0)`: the third input turns the displacement vector (the texture's
  (r, g) × amount) by `direction` radians, counter-clockwise. `Math.PI` pushes the opposite way. Numbers, functions
  and arrays all work, as with any input.
- Installed with `setFunction` right after `matchOnlineShift()`, before `hydraStandardFunctions` is recorded, so it
  still counts as stock in the reference panel; origin tag "changed by ouroboros" and an extended blurb in
  `reference-data.js`.
- direction 0 is exactly stock (cos 0 = 1, sin 0 = 0), so existing patches are unchanged.
- Verified (headless Chromium): `modulate(noise(3), .3)` and `modulate(noise(3), .3, 0)` pixel-identical to the stock
  GLSL; `modulate(solid(1,0,0), .25, PI/2)` = `modulate(solid(0,1,0), .25)` and `modulate(solid(1,0,0), .25, PI)` =
  `modulate(solid(1,0,0), -.25)`, both pixel-exact; a function and an array as direction render.
- Online Hydra has no third input: a sketch that uses it runs there with the direction ignored.

### 24b. `kaleid(0)` returns the original picture (`addKaleidZero()` in `src/views/Hydra.js`, 2026-12-16)
- GitHub issue 14: stock `kaleid` divides by `nSides`, so `kaleid(0)` gave a black feed. Now `nSides == 0` returns `_st`
  (the picture unchanged); every other value runs the stock GLSL.
- Installed with `setFunction` right after `addModulateDirection()`, before `hydraStandardFunctions` is recorded, so it
  still counts as stock in the reference panel. `modulateKaleid` is unchanged.
- Online Hydra still shows black for `kaleid(0)`.

### 25. Request button: send Joel a GitHub issue (`src/views/RequestPanel.js`, `src/lib/issue-request.js`, 2026-12-12)
- Toolbar **ticket** icon (`request`, **hidden by default**; turn it on in settings > toolbar) → `ui: toggle request`
  (`state.showRequest`, `store.js`; opening it closes the settings panel and vice versa). Panel styles:
  `public/css/request.css` plus the settings panel's classes.
- Form: kind (idea → label `enhancement`, bug → `bug`, question → `question`), title, details, switches to include the
  editor code (default off) and browser/screen details (default on: host + path, user agent, sizes; never `?code=`).
  **open on GitHub** (or Ctrl+Enter) opens `github.com/PizzaTheHut3/ouroboros/issues/new?title=&body=&labels=` in a
  new tab; the issue is only created when **Create** is pressed there, signed in to GitHub. No token in the app (it's
  public on GitHub Pages). The draft is kept in localStorage `hydraHome.requestDraft` until sent.
- Links stay under 7500 characters (GitHub refuses ~8 KB): code that doesn't fit is copied to the clipboard instead,
  with a note in the issue to paste it.
- **Toolbar save format** (`toolbar-store.js`): `hidden` is now saved with every button as `true`/`false`
  (`serializeToolbar`, also used by settings files). Old saves listed only hidden buttons, so a missing button meant
  shown; buttons marked `addedLater` take their own default instead, so this one stays off for existing setups.
- Verified (headless Chromium): hidden with an old-style saved toolbar; shown via the settings switch; the link has
  the title, label, body with a fenced code block and the details; long code → clipboard note, link 593 chars;
  draft cleared after sending; Esc closes.

### 26. Ready-to-run download, Ouroboros.zip (`download/`, `scripts/make-download.sh`, 2026-12-12)
- Joel asked for an easy way to get Ouroboros from the GitHub page and run it locally. The Pages workflow
  (`.github/workflows/pages.yml`) now also packages the built site with `scripts/make-download.sh` into
  `Ouroboros.zip`: one folder `Ouroboros/` with `app/` (the built site + `ouroboros-version.txt`), `Start Ouroboros.cmd`,
  `serve.ps1`, `start-ouroboros.command`, `READ ME.txt` and `LICENSE.txt`.
- Published twice on every push to `main`: beside `index.html` on the Pages site, and as the GitHub release
  `download` (the `release` job deletes and recreates it, `--latest`), so
  `https://github.com/PizzaTheHut3/ouroboros/releases/latest/download/Ouroboros.zip` is always the newest build.
  The README's top section links it.
- **Nothing to install** (Joel's work-computer rule): `Start Ouroboros.cmd` runs `serve.ps1` with the Windows
  PowerShell 5.1 built into Windows (`-ExecutionPolicy Bypass`, process only). It's a `System.Net.HttpListener` on
  `http://localhost:5174/` (localhost only, no admin needed) serving `app/` with proper MIME types (module scripts
  need `text/javascript`), `Cache-Control: no-cache`, and a check that the resolved path stays inside `app/`.
  It opens Chrome, else Edge, else the default browser. A second start finds the running one through
  `ouroboros-version.txt` and just opens it; if 5174 is taken by something else it tries 5175-5183 and warns that
  settings (localStorage is per address) won't carry over. Keep `serve.ps1` ASCII and PowerShell 5.1 syntax.
  Mac/Linux: `start-ouroboros.command` uses `python3 -m http.server`.
- `.gitattributes` gives the Windows files in `download/` CRLF line endings.
- The online copy's settings panel footer shows a "download Ouroboros…" link (only on `*.github.io`).
- The built copies (download and Pages) record by downloading Chrome's file; trimmed recordings need the dev server.
- Verified: the zip served by `serve.ps1` (PowerShell 7 on Linux) loads the app in headless Chromium with no errors
  and `osc().out()` draws; second start detected; 404 for missing files and `..` paths; the settings link shows on a
  github.io address only. Not tested on Windows itself (no Windows here) or the release job (runs after merge).

### 27. Any number input takes a feed (`public/extensions/hydra-feeds.js`, 2026-12-12)
- Every `float` input of every shader function (stock, extensions, `setFunction`) also takes a **chain**
  (`osc(noise(2))`) or an **output/source** (`shape(4, o1)`, `s0`). The value at each pixel is the feed's
  brightness there: `_luminance(rgb)` (the same weights as `luma()`), or the exact value when the colour is grey.
- `.range(low, high)` (new `color` function, same file): `mix(low, high, luminance)` as grey, so
  `osc(noise(2).range(5, 60))` gives frequencies 5..60. Skipped by hydra-apply (`SKIP`), so no `applyRange`.
- **How:** stock already inlines a chain given for a float input (`shaderString` in hydra-synth `generate-glsl.js`),
  but as a vec4: `format-arguments.js` would convert it with `sum`, except `glsl_return_type` is never set anywhere,
  so the shader failed to compile (an output there became `[object Object]`). The extension wraps
  `sourceClass.prototype.compile` (loaded last, so it wraps hydra-instance's wrapper): on a **copy** of the
  transform list, each float argument that is a chain or a texture source (outputs go through `generators.src`) is
  replaced by `{ transforms: [...feed, _feedValue] }`, where `_feedValue` is an unregistered `color` transform with
  `glsl_return_type: 'float'` returning that luminance. Chains given for texture inputs (blend, modulate) are
  converted inside too, recursively. The user's chains are never changed.
- **No cost for existing patches:** when no float input is a feed, `convertList` returns the same array, so the
  shader text is exactly what it was. A feed costs one more evaluation of its chain per pixel.
- Feeds are read at the screen `st` (stock's inlining), not the function's transformed coordinates.
- Reference panel: `range` blurb, origin `feeds`, and an extras section "Feeds as inputs" (`reference-data.js`).
- Verified (headless Chromium, time frozen): `shape(4, solid(.3,.3,.3))` = `shape(4, .3)`, `osc(solid(1,1,1)
  .range(5, 60), .1)` = `osc(60, .1)`, `osc(10, .1, o3)` with o3 grey 128 = `osc(10, .1, 128/255)`,
  `modulate(noise(3), solid(.2,.2,.2))` = `modulate(noise(3), .2)`, all pixel-exact; `modulate(..., .2,
  solid(1,1,1).range(0, PI))` and a feed inside a blend input within 1/255. A numeric patch's transform list is
  returned unchanged; the user's chain keeps its length. Compile with no errors: nested feeds, `instance()`,
  `cube(o3, feed)`, `src(o3).scale(feed)`, `osc(s0)`, `rotate(voronoi(5).range(0, 3.14))`.
- Online Hydra can't run sketches that use it (stock fails to compile a chain in a number input).

## Known issues (found, not fixed: waiting on the user)
- **Vite 4.4.4 is out of date** (code audit, 2026-12-11): `npm audit` lists 22 advisories for it, mostly
  `server.fs.deny` bypasses (reading files outside the project) and launch-editor command injection on Windows.
  `server.cors: false` (change 11) blocks other websites from reading the answers; the real fix is a current Vite
  (6.4.4 or later), which needs a test of the recordings plugin and `optimizeDeps` settings. `npm run dev` uses
  `--host`, which also exposes all of this to the local network; the desktop launcher doesn't.
- **hydra-wrap: calling `hydraWrap.setWrap/setMirror/setNoWrap/setCustom/setVoid` more than once breaks
  `modulateScrollX/Y`** until reload. `generateFunctionListFromWrapper` copies definitions with `Object.assign({}, _f)`,
  which shares the `inputs` array, and hydra-synth's `setFunction` unshifts a `color` input into it for
  `combineCoord` types on every call. First a "no matching overloaded function" shader error, then
  "Cannot read properties of undefined (reading 'getTexture')". Fix: copy `inputs` as well
  (`f.inputs = _f.inputs.map((i) => ({ ...i }))`). None of the user's sketches call hydraWrap.
- **Shuffle leaks `update`:** `hush()` doesn't reset `update` (or `speed`/`bpm`), so a sketch's `update = ...` keeps
  running into the next shuffled sketch (seen with the "work it / harder" text sketch). The slideshow already resets
  them before each sketch (change 14); the shuffle button (`gallery:showExample` without an index) doesn't.

## Sketch audit and data (`%USERPROFILE%\Documents\claude projects\hydra@home\`)
- `sketch-audit.md`: the full audit of the original 186 shuffle sketches (2026-12-04), causes, the user's decisions,
  and how it was run. Its `#` numbers are the old 186-entry order.
- `chaos/chaos-measurements.json` and `chaos/chaos-levels.json`: raw noise/motion measurements behind the `chaos`
  ratings in `my-sketches.json` (change 14).
- Sharing (asked about 2026-12-05; now a private GitHub repo, see "Git and GitHub"). Licences: Hydra and Thomas
  Jourdan's libs are AGPL-3.0 (Shader Park, Apache-2.0, was bundled until 2026-12-12). geikha's hyper-hydra
  (github.com/geikha/hyper-hydra) is **GPL-3.0** for the whole repo (its `LICENSE` file, checked 2026-12-07); the
  files themselves (`hydra-outputs`, `hydra-text`, `hydra-wrap`, `hydra-fractals`, and the unused `hydra-blend`)
  have no headers of their own. GPL-3.0 and AGPL-3.0 explicitly allow being combined (section 13 of each), so
  bundling them is fine. Done 2026-12-07: the GPL-3.0 text (copied from their repo, unchanged, 35,149 bytes) is
  `public/extensions/LICENSE-hyper-hydra.txt`, and each of the five files starts with a credit line and
  `// Licence: GPL-3.0, see LICENSE-hyper-hydra.txt in this folder.`, plus a note saying whether the copy is changed
  (outputs, text, wrap) or unchanged (fractals, blend). `my-sketches.json` (the local copy)
  holds Discord message ids;
  recording needs ffmpeg (found on PATH or the winget install), which another computer won't have. Options discussed:
  a Node launcher .exe, an Electron app, or GitHub Pages (recordings would have to download instead).

## Testing notes (learned the hard way)
- **Memory:** building GLSL for oversized generated sketches makes 40–64 MB strings in the page, and a long
  per-sketch wait keeps heavy compiles alive; a session nearly ran out of memory. When looping over many sketches,
  use a short load limit (the user's rule: over 5 s counts as "didn't load", cancel it), keep results in localStorage
  as you go, poll in short calls, and return only small summaries.
- Never call `hydraWrap.setWrap()` (or any set*) between test sketches: see Known issues.
- Reset between sketches with `hush()`, `update = () => {}` (window and `hydraSynth.synth.update`), `bpm = 30`,
  `speed = 1`, `render(o0)`. Measure the picture with `hydraSynth.regl.read({ framebuffer: output.getCurrent() })`.
- Sketches that load code from the internet (`await import(...)` from unpkg) can still be downloading when
  `hydraHomeLoader.loading` is 0, so measure them after a longer wait.
- After testing many sketches, reload with plain `http://localhost:5173/`: a heavy `?code=` left in the address bar
  re-runs on reload and can hang the page.
- Editing a `src/` file makes Vite reload the page, which kills any script running in it.
- In the Claude desktop app's browser pane: Hydra can run as slowly as ~2 fps, so CSS animations look stuck mid-way
  (check `getAnimations()` instead); `window.open` opens in the same tab (the display window can't be tested);
  screenshots can crop the right/bottom of a 1024 px page (check layout with `getBoundingClientRect`); there's no
  `showSaveFilePicker`; CodeMirror hides its cursor while the pane isn't focused; mic and camera are blocked.

## Git and GitHub (set up 2026-12-07)
- Private repo **github.com/PizzaTheHut3/ouroboros** (remote `github`); `origin` is still upstream
  `hydra-synth/hydra`, for pulling future Hydra changes.
- Work happens on the local branch **`ouroboros`**, which tracks `github/main`. `push.default = upstream` is set
  in this repo's git config, so a plain `git push` sends it to `main`. Local `main`
  is upstream's history, untouched.
- The first commit, `8d19e5f`, has every change up to the rename. The repo `README.md` is a new Ouroboros README with
  credits and licences; Hydra's own README moved to `docs/hydra-README.md`.
- The sketch lists are committed without Discord details and are `--skip-worktree` locally (see change 6).
- Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Project name: Ouroboros (renamed from hydra@home, 2026-12-07)
- **Renamed (what the user sees):** browser tab `< ouroboros >` (`index.html`); display window `ouroboros display`
  and its waiting messages (`display.html`, `display-window.js`); reference-panel wording (`reference-data.js`);
  console prefixes `[ouroboros]`; the default colour preset `ouroboros` (a saved `preset: 'hydra@home'` is moved over
  in `normalizeSettings`); settings files `app: 'ouroboros'`, `ouroboros-settings-<date>.json`; code downloads
  (Ctrl+Shift+S) `ouroboros-….js`; recordings `ouroboros-<date>.mp4` in `Videos\Ouroboros`; the launcher's error
  dialogs; the desktop shortcut **Ouroboros.lnk** (`make-icon.ps1` removes the old `Hydra.lnk` only if it points at
  `start-hydra.ps1`; since 2026-12-12 its icon is `ouroboros.ico`, the logo, see change 23).
- **Kept for compatibility:** localStorage keys `hydraHome.*` (renaming would reset the user's settings); settings
  files with `app: 'hydra@home'` still load; recordings named `hydra-<date>.mp4` are looked up in the old
  `Videos\Hydra` folder (`server/recordings.js` `OLD_FOLDER`); window globals `hydraHome*`; `hydra@home` comment
  markers in code; file and folder names (`%USERPROFILE%\hydra`, the `hydra@home` notes folder, `start-hydra.ps1`,
  `hydra.ico`).
- **Not renamed on purpose:** "Hydra" for the language/engine/functions, upstream credits, the welcome window's text
  (it's Hydra's own introduction), `og:`/`twitter:` meta tags (they describe hydra.ojack.xyz).

## Conventions
- Mark local changes in code with a `hydra@home` or `Local change:` comment (the old project name; still used as
  the marker so all local changes can be found with one search).
- Prefer new files (`src/lib/...`, `src/views/...`, `public/...`) over large edits to upstream files, to keep merges simple.
- Don't edit `node_modules/` (lost on `npm install`). Patch from the app instead, as with changes 3 and 7.
