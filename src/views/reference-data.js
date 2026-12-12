// hydra@home: data for the function reference panel (Reference.js).
//
// Shader functions (sources, geometry, color, blend, modulate) are read at runtime
// from hydraSynth.generator.glslTransforms, so their inputs and defaults are always
// accurate, including functions added by extensions. This file only adds a short
// description per function. Anything missing a description gets a generic one for
// its type.
//
// The other sections (outputs, text, arrays, ...) are plain JavaScript functions
// that aren't in that table, so they're described in full here.

// Section order and titles for shader function types
export const TYPE_SECTIONS = [
  { type: 'src', title: 'Source', about: 'Generate an image. Start a chain with one of these.' },
  { type: 'coord', title: 'Geometry', about: 'Move, warp or repeat the coordinates of the image before it is drawn.' },
  { type: 'color', title: 'Color', about: 'Change the colors of the image.' },
  { type: 'combine', title: 'Blend', about: 'Combine the image with another source, mixing their colors.' },
  { type: 'combineCoord', title: 'Modulate', about: 'Use another source to distort the coordinates of the image. The apply functions (applyShift, applyHue, ...) use its brightness to choose where, and how strongly, a color function changes the image.' }
]

export const GENERIC_BLURB = {
  src: 'Generates an image.',
  coord: 'Transforms the image coordinates.',
  color: 'Changes the image colors.',
  combine: 'Combines the image with another source.',
  combineCoord: 'Distorts the image using another source.'
}

// Where a function comes from, shown as a small tag
export const ORIGIN = {
  mirrorX: 'hydra-fractals', mirrorY: 'hydra-fractals', mirrorX2: 'hydra-fractals',
  mirrorY2: 'hydra-fractals', mirrorWrap: 'hydra-fractals', inversion: 'hydra-fractals',
  whitenoise: 'noise', colornoise: 'noise', unoise: 'noise', turb: 'noise',
  uturb: 'noise', warp: 'noise', cwarp: 'noise', ncontour: 'noise',
  pulse: 'op-art', pulsetrain: 'op-art', hextile: 'op-art', checker: 'op-art',
  concentric: 'op-art', spiral: 'op-art', brick: 'op-art', wave: 'op-art', lissa: 'op-art',
  ifpos: 'if-then-else', ifeven: 'if-then-else', ifzero: 'if-then-else',
  splitview: 'if-then-else', splitviewh: 'if-then-else',
  sepia: 'color', levels: 'color', monotone: 'color', grarose: 'color', grawave: 'color',
  graua: 'color', colcross: 'color', coldot: 'color', colboost: 'color', colreflect: 'color', hsvshift: 'color',
  blinking: 'soft-patterns', blobs: 'soft-patterns', softconcentric: 'soft-patterns',
  phasenoise: 'soft-patterns', sdfmove: 'soft-patterns', smoothsun: 'soft-patterns',
  cube: '3d', sphere: '3d', plane: '3d', cylinder: '3d', torus: '3d',
  // stock functions that a library replaces (still standard names)
  scroll: 'changed by hydra-wrap', scrollX: 'changed by hydra-wrap', scrollY: 'changed by hydra-wrap',
  modulateScrollX: 'changed by hydra-wrap', modulateScrollY: 'changed by hydra-wrap',
  src: 'changed by hydra-wrap', prev: 'changed by hydra-wrap', wrap: 'hydra-wrap',
  modulate: 'changed by ouroboros'
}

export const BLURBS = {
  // ---- sources
  noise: 'Smooth, flowing Perlin-style noise in grayscale.',
  voronoi: 'Cell pattern made of regions around moving points.',
  osc: 'Stripes from a sine wave. sync sets how fast they move, offset splits the color channels apart.',
  shape: 'A polygon with the given number of sides. Use many sides for a circle.',
  gradient: 'A color gradient across the screen that can shift over time.',
  src: 'Draws an external source (s0–s3) or an output (o0–o15), for feedback and layering.',
  solid: 'A single flat color.',
  prev: 'The previous frame of the current output.',

  // ---- geometry
  rotate: 'Rotates the image. speed keeps it spinning.',
  scale: 'Zooms the image. xMult and yMult stretch each axis, offset moves the center.',
  pixelate: 'Breaks the image into blocks of the given size.',
  repeat: 'Tiles the image in a grid.',
  repeatX: 'Tiles the image horizontally.',
  repeatY: 'Tiles the image vertically.',
  kaleid: 'Kaleidoscope: mirrors the image around the center into nSides slices.',
  scroll: 'Moves the image. The speed inputs keep it moving.',
  scrollX: 'Moves the image horizontally.',
  scrollY: 'Moves the image vertically.',

  // ---- color
  posterize: 'Reduces the image to a few color levels.',
  shift: 'Shifts each color channel by a different amount.',
  invert: 'Inverts the colors.',
  contrast: 'Raises or lowers contrast.',
  brightness: 'Raises or lowers brightness.',
  luma: 'Keeps only parts brighter than the threshold and makes the rest transparent.',
  thresh: 'Turns the image black and white at a brightness threshold.',
  color: 'Multiplies the red, green, blue and alpha channels.',
  saturate: 'Raises or lowers color saturation.',
  hue: 'Rotates the hue of the colors.',
  colorama: 'Shifts colors through the HSV color space for psychedelic banding.',
  sum: 'Adds the channels together into one value.',
  r: 'Keeps only the red channel, as grayscale.',
  g: 'Keeps only the green channel, as grayscale.',
  b: 'Keeps only the blue channel, as grayscale.',
  a: 'Keeps only the alpha channel, as grayscale.',

  // ---- blend
  add: 'Adds the colors of another source.',
  sub: 'Subtracts the colors of another source.',
  layer: 'Puts another source on top, using its transparency.',
  blend: 'Mixes with another source by amount (0 to 1).',
  mult: 'Multiplies with another source.',
  diff: 'Shows the difference between this image and another source.',
  mask: 'Uses the brightness of another source as transparency.',

  // ---- modulate
  modulate: 'Displaces the image using the colors of another source. direction (radians) turns the push: 0 is stock, Math.PI pushes the opposite way.',
  modulateScale: 'Zooms the image by different amounts depending on another source.',
  modulatePixelate: 'Pixelates the image by different amounts depending on another source.',
  modulateRotate: 'Rotates the image by different amounts depending on another source.',
  modulateHue: 'Shifts the image using the hue of another source.',
  modulateRepeat: 'Tiles the image, with tile offsets driven by another source.',
  modulateRepeatX: 'Tiles the image horizontally, driven by another source.',
  modulateRepeatY: 'Tiles the image vertically, driven by another source.',
  modulateKaleid: 'Kaleidoscope effect driven by another source.',
  modulateScrollX: 'Scrolls the image horizontally by amounts from another source.',
  modulateScrollY: 'Scrolls the image vertically by amounts from another source.',

  // ---- hydra-fractals (geikha)
  mirrorX: 'Mirrors the image across a vertical line. Chain several for fractal-like folds.',
  mirrorY: 'Mirrors the image across a horizontal line.',
  mirrorX2: 'Like mirrorX, but keeps the other half of the image.',
  mirrorY2: 'Like mirrorY, but keeps the other half of the image.',
  mirrorWrap: 'Mirrors the image at its edges instead of wrapping, so repeats meet seamlessly.',
  inversion: 'Circle inversion: turns the image inside out around the center.',

  // ---- noise generators (Thomas Jourdan)
  whitenoise: 'Random grayscale static. Raise dynamic to make it change over time.',
  colornoise: 'Random color static. Raise dynamic to make it change over time.',
  unoise: 'Smooth noise mapped to the full 0–1 range.',
  turb: 'Turbulence: several layers (octaves) of noise added together, for cloudy textures.',
  uturb: 'Turbulence mapped to the full 0–1 range.',
  warp: 'Domain-warped noise: noise used to bend more noise, for marbled shapes.',
  cwarp: 'Domain-warped noise with a focus control for sharper detail.',
  ncontour: 'Contour lines drawn through animated noise, like a topographic map.',

  // ---- op-art patterns (Thomas Jourdan)
  pulse: 'A single vertical bar with soft edges.',
  pulsetrain: 'A row of evenly spaced bars.',
  hextile: 'A hexagonal tile pattern.',
  checker: 'A checkerboard.',
  concentric: 'Concentric rings around a center point.',
  spiral: 'A spiral line. a and b shape the curve, thickness sets the line width.',
  brick: 'A brick wall pattern.',
  wave: 'An animated wave line.',
  lissa: 'A Lissajous (harmonograph-style) curve.',

  // ---- if then else (Thomas Jourdan)
  ifpos: 'Shows another source when value is 0 or more, otherwise this image.',
  ifeven: 'Shows this image when floor(value) is even, otherwise another source.',
  ifzero: 'Shows this image when value is near 0 (within eps), otherwise another source.',
  splitview: 'Splits the screen left/right: another source on the left, this image on the right.',
  splitviewh: 'Splits the screen top/bottom: another source on the bottom, this image on top.',

  // ---- color manipulation (Thomas Jourdan)
  sepia: 'Old-photo brown tint. amount mixes it with the original.',
  levels: 'Cuts each color channel into a few flat steps.',
  monotone: 'Turns the image into a few shades of a single hue, like a poster print.',
  grarose: 'Maps brightness onto a pink-and-violet color gradient.',
  grawave: 'Maps brightness onto a wavy, rainbow-like color gradient.',
  graua: 'Maps brightness onto a yellow-green-blue color gradient.',
  colcross: 'Mixes in the cross product of this color and another source: strong, unexpected color shifts.',
  coldot: 'Mixes in dot products between this color and rotated channels of another source.',
  colboost: 'Normalizes the colors to full strength (the other source is not used).',
  colreflect: 'Bends the colors around the direction of another source\'s color.',
  hsvshift: 'Shifts hue and scales saturation and brightness.',

  // ---- soft patterns (Thomas Jourdan)
  blinking: 'A grid of softly blinking colored tiles.',
  blobs: 'Soft blobs that orbit the center and merge.',
  softconcentric: 'Soft rings rippling out from the center, with extra layers of detail. (Called concentric in the original library; renamed here so it doesn\'t replace the op-art concentric.)',
  phasenoise: 'Smooth color noise; base and range choose the hues.',
  sdfmove: 'Soft glowing dots sliding sideways at different speeds.',
  smoothsun: 'A soft, noisy sun disc with a glowing edge.',

  wrap: 'Wraps the coordinates using the current hydraWrap setting.'
}

// ---- hydra-3d (Ouroboros): 3D shapes wrapped in an output
Object.assign(BLURBS, {
  cube: 'A 3D cube with an output or source (o0–o15, s0–s3) on every face, e.g. cube(o1). Rotation in radians around each axis; spin turns it around the vertical axis (radians per second); shade adds light and shadow (0 = flat). Every number can be a function or an array. To wrap a chain, send it to an output first. The background is transparent, so .layer() puts it over something.',
  sphere: 'A 3D ball with an output or source wrapped once around it, like a world map, e.g. sphere(o1, 0.6, 0, () => time). Same rotation, spin and shade inputs as cube.',
  plane: 'A flat card in 3D showing a whole output at its own shape, e.g. plane(o1, 0.6, () => Math.sin(time) * 0.5). plane(o0, 1, 0, 0, 0, 0) covers the screen exactly, a good start for feedback.',
  cylinder: 'A 3D tube with an output wrapped once around its side, and the whole output on each end. height is its full height (1 = the screen height).',
  torus: 'A 3D ring (doughnut) with an output wrapped around the ring and around the tube. size is the ring radius, thickness the tube radius.'
})

// Changed descriptions for stock functions a built-in library replaces.
// (These are still standard Hydra names, so they stay visible with extras hidden.)
Object.assign(BLURBS, {
  src: 'Draws an external source (s0–s3) or an output (o0–o15). Edges follow the hydraWrap setting.',
  prev: 'The previous frame of the current output. Edges follow the hydraWrap setting.'
})

// Non-shader functions, grouped into extra sections.
// Each entry: { name, signature, blurb, inputs: [[name, description], ...] }
export const EXTRA_SECTIONS = [
  {
    title: 'Output',
    standard: true,
    about: 'Send a chain to an output and choose what is shown on screen.',
    entries: [
      { name: '.out', signature: '.out(output = o0)', blurb: 'Renders the chain into an output.', inputs: [['output', 'o0 to o15']] },
      { name: 'render', signature: 'render(target)', blurb: 'Chooses what is shown on screen. Ouroboros adds grid sizes.',
        inputs: [['target', 'nothing or 2: 2×2 grid of o0–o3 · 3: 3×3 grid of o0–o8 · 4: 4×4 grid of o0–o15 · an output such as o5: that output full screen']] },
      { name: 'hush', signature: 'hush()', blurb: 'Clears all outputs and sources and goes back to showing o0.', inputs: [] },
      { name: 'setResolution', signature: 'setResolution(width, height)', blurb: 'Sets the size of the rendering canvas in pixels.', inputs: [['width', 'pixels'], ['height', 'pixels']] }
    ]
  },
  {
    title: 'Output settings',
    standard: false,
    about: 'From hydra-outputs (geikha). Call on one output, for example o0.setLinear(), or on all outputs with oS, for example oS.setNearest(). Nearest is the default.',
    entries: [
      { name: '.setLinear', signature: 'o0.setLinear()', blurb: 'Smooth (linear) sampling when the output is scaled.', inputs: [] },
      { name: '.setNearest', signature: 'o0.setNearest()', blurb: 'Blocky (nearest-pixel) sampling when the output is scaled. This is the default.', inputs: [] },
      { name: '.setRepeat', signature: 'o0.setRepeat()', blurb: 'Coordinates outside the image wrap around.', inputs: [] },
      { name: '.setMirror', signature: 'o0.setMirror()', blurb: 'Coordinates outside the image are mirrored.', inputs: [] },
      { name: '.setClamp', signature: 'o0.setClamp()', blurb: 'Coordinates outside the image stretch the edge pixels (the default).', inputs: [] },
      { name: '.clear', signature: 'o0.clear()', blurb: 'Clears the output to transparent black.', inputs: [] },
      { name: '.setBufferCount', signature: 'o0.setBufferCount(count)', blurb: 'How many frames the output keeps for feedback. More frames give longer trails with src(o0).', inputs: [['count', 'number of buffers, 2 or more']] },
      { name: '.resetBuffers', signature: 'o0.resetBuffers()', blurb: 'Back to 2 buffers, linear, clamp.', inputs: [] },
      { name: '.setFbos', signature: 'o0.setFbos(options0, options1)', blurb: 'Sets filtering and wrapping in regl style.', inputs: [['options', '{ min, mag: "linear" | "nearest", wrapS, wrapT: "repeat" | "clamp" | "mirror" }']] }
    ]
  },
  {
    title: 'Text',
    standard: false,
    about: 'From hydra-text (geikha). In Ouroboros, the text can be a string, an array of strings (one per beat, follows .fast() and .offset()), or a function that returns a string.',
    entries: [
      { name: 'text', signature: 'text(str, config)', blurb: 'Filled text as a source.', inputs: [['str', 'string, array of strings, or function'], ['config', 'optional: font name, or settings such as { font, fontStyle, fontSize, textAlign, fillStyle, strokeStyle, lineWidth }']] },
      { name: 'strokeText', signature: 'strokeText(str, config)', blurb: 'Outlined text as a source.', inputs: [['str', 'string, array of strings, or function'], ['config', 'optional settings']] },
      { name: 'fillStrokeText', signature: 'fillStrokeText(str, config)', blurb: 'Filled text with an outline on top.', inputs: [['str', 'string, array of strings, or function'], ['config', 'optional settings']] },
      { name: 'strokeFillText', signature: 'strokeFillText(str, config)', blurb: 'Outlined text with the fill drawn on top.', inputs: [['str', 'string, array of strings, or function'], ['config', 'optional settings']] },
      { name: 'createText', signature: 't0 = createText()', blurb: 'A reusable text source. Change it with t0.text(...) etc. and use it with src(t0).', inputs: [] },
      { name: 'hydraText', signature: 'hydraText.font = "serif"', blurb: 'Default settings for all text.', inputs: [['font, fontStyle, fontSize, textAlign, fillStyle, strokeStyle, lineWidth, lineJoin, canvasResize, interpolation', 'set any of these to change the defaults']] }
    ]
  },
  {
    title: 'Arrays',
    standard: true,
    about: 'Use an array of numbers as any input to step through its values on each beat.',
    entries: [
      { name: '.fast', signature: '[1, 2, 3].fast(speed)', blurb: 'Steps through the array faster or slower.', inputs: [['speed', 'multiplier, default 1']] },
      { name: '.smooth', signature: '[1, 2, 3].smooth(amount)', blurb: 'Glides between values instead of jumping.', inputs: [['amount', '0 to 1, default 1']] },
      { name: '.ease', signature: "[1, 2, 3].ease('easeInOutCubic')", blurb: 'Glides between values with an easing curve.', inputs: [['ease', 'easing name or function']] },
      { name: '.offset', signature: '[1, 2, 3].offset(amount)', blurb: 'Shifts the timing of the steps.', inputs: [['amount', '0 to 1, fraction of a step']] },
      { name: '.fit', signature: '[1, 2, 3].fit(low, high)', blurb: 'Rescales the values to a new range.', inputs: [['low', 'new minimum'], ['high', 'new maximum']] }
    ]
  },
  {
    title: 'Iteration',
    standard: false,
    about: 'Ouroboros built-ins for generating patches automatically: repeat a step, stack layers, instance a grid, live conditions and repeatable randomness. They build ordinary chains, so watch the shader size: nested modulate() steps grow it quickly (the editor warns above ~30 KB, and slow loads can be cancelled).',
    entries: [
      { name: '.iterate', signature: '.iterate(n, (s, i, t) => s.rotate(i * 0.2))', blurb: 'Applies the step function n times to the chain. Return the new chain from the step. With an array, e.g. [2, 4, 6].fast(2), it switches between those counts on the beat; every version is loaded before anything is shown.',
        inputs: [['n', 'how many times, or an array of counts to step through'], ['s', 'the chain so far'], ['i', 'step number, 1 to n'], ['t', 'progress, i / n (from 1/n up to 1)']] },
      { name: '.fromText', signature: '.fromText("text", (s, code, i) => s.rotate(code / 100))', blurb: 'One step per character, passing its character code. Different words grow different patches.',
        inputs: [['text', 'any string'], ['code', 'character code of this letter'], ['i', 'position, from 0']] },
      { name: 'stack', signature: "stack(n, (i, t) => shape(4, t), 'add', amount)", blurb: 'Builds n layers and combines them into one source. n and mode can be arrays that switch on the beat, e.g. stack([2, 3, 5], ...) or stack(3, ..., [\'add\', \'diff\']); every version is loaded before anything is shown.',
        inputs: [['n', 'how many layers, or an array of counts'], ['make', '(i, t) => source for layer i'], ['mode', "blend function: 'add' (default), 'layer', 'blend', 'mult', 'diff', 'sub', 'mask', or an array of them"], ['amount', 'optional amount for the blend']] },
      { name: 'src([…])', signature: "src([o0, o1, o2], 'blend', 'sin', transition = 1)", blurb: "Like src(), but with an array of outputs or sources that it switches between on the beat, like a Hydra array: .fast() and .offset() on the array, bpm and speed all apply. The mode sets how one turns into the next, and the ease sets the speed curve of that change. One shader, so switching never reloads. Example: src([o0, o1, o2], 'diff', 'easeInOutCubic').out(o3)",
        inputs: [
          ['inputs', 'array of outputs or sources, e.g. [o0, o1, o2] or [o0, s0]; to use a chain, send it to an output first'],
          ['mode', "'cut' (default: jump on the beat), 'blend' (crossfade), 'add' (both added mid-way), 'diff' (their difference mid-way), 'layer' (next laid over, then the old fades), 'mult', 'sub'"],
          ['ease', "speed curve of the change: 'linear' (default), 'sin', 'easeInQuad', 'easeOutQuad', 'easeInOutQuad', 'easeInCubic', 'easeOutCubic', 'easeInOutCubic', … 'easeInOutQuint', or a function t => t"],
          ['transition', 'part of each step spent changing, 0 to 1 (default 1 = always moving; 0.3 = holds, then changes in the last 30%)']
        ] },
      { name: '.instance', signature: '.instance(3, 3, (i, j) => rotate(0, i + j))', blurb: 'Draws the chain in every cell of a grid, like repeat(), but each copy can have its own inputs and its own position, and it stays as cheap as drawing one copy. Two ways to call it: .instance(cols, rows, x, y) moves each copy; .instance(cols, rows, steps, x, y) also gives each copy its own steps. Example: shape(3, 0.3).instance(3, 3, (i, j) => rotate(0, i + j)).out() spins each triangle at a different speed.',
        inputs: [
          ['cols, rows', 'grid size, as plain numbers, e.g. 3, 3'],
          ['steps', 'optional: (i, j) => steps, written like a chain without a source, e.g. (i, j) => rotate(0, i).color(i / 3, j / 3, 1). Every copy must use the same steps in the same order; only the numbers may differ. Numbers can also be functions, e.g. () => time * i'],
          ['i, j', 'which copy: i = column from the left, j = row from the top, both from 0'],
          ['x, y', 'optional: how far each copy moves, in cells (right and down are positive). A number, or (i, j) => number, e.g. (i, j) => Math.sin(time + i) * 0.3. It loops: the value can keep growing, e.g. (i, j) => time * (j + 1) * 0.2, and copies that leave one edge come back on the other'],
          ['reach', 'optional, default 0: each copy stays inside its own cell and wraps around in it. 1 or 2: a copy is drawn while it is within that many cells of its own cell, so copies can overlap (costs about 9 or 25 copies)'],
          ['blend', "optional, with reach 1 or 2: how overlapping copies combine: 'add' (default), 'layer', 'blend', 'mult', 'diff', 'sub'"]
        ] },
      { name: 'when', signature: 'when(() => time % 10 < 3, 0.5, 0)', blurb: 'A value that is checked every frame: the first value while the condition is true, otherwise the second.',
        inputs: [['cond', 'true/false, or a function returning it'], ['a', 'value while true (number or function)'], ['b', 'value while false, default 0']] },
      { name: 'every', signature: 'every(4, 1, 2, 3)', blurb: 'A value that moves to the next of its values every few beats (follows bpm and speed).',
        inputs: [['beats', 'beats per step'], ['values...', 'the values to cycle through']] },
      { name: 'seed', signature: 'seed(7)', blurb: 'Makes rand() and pick() repeatable: the same seed builds the same patch. seed() goes back to fully random.',
        inputs: [['n', 'any number']] },
      { name: 'rand', signature: 'rand(min, max)', blurb: 'A random number, chosen once when the code runs. Use it to vary generated patches.',
        inputs: [['min', 'default 0'], ['max', 'default 1']] },
      { name: 'pick', signature: 'pick([osc(), noise(), voronoi()])', blurb: 'A random element of an array, chosen once when the code runs.',
        inputs: [['array', 'anything: numbers, sources, colors']] }
    ]
  },
  {
    title: 'Wrapping',
    standard: false,
    about: 'From hydra-wrap (geikha). Chooses what src(), prev() and wrap() show past the edges of an image, for every patch evaluated afterwards. The default is wrap (repeat).',
    entries: [
      { name: 'hydraWrap.setWrap', signature: 'hydraWrap.setWrap()', blurb: 'Edges repeat (tile). The default. Same as hydraWrap.setRepeat().', inputs: [] },
      { name: 'hydraWrap.setMirror', signature: 'hydraWrap.setMirror()', blurb: 'Edges mirror, so tiles meet seamlessly.', inputs: [] },
      { name: 'hydraWrap.setNoWrap', signature: 'hydraWrap.setNoWrap()', blurb: 'No repeating: the edge pixels stretch outwards. Same as hydraWrap.setClamp().', inputs: [] },
      { name: 'hydraWrap.setVoid', signature: 'hydraWrap.setVoid(true)', blurb: 'Shows nothing (transparent) outside the image. Call after choosing a wrap mode.', inputs: [['to', 'true or false']] },
      { name: 'hydraWrap.setCustom', signature: 'hydraWrap.setCustom("fract(_st * 2.0)")', blurb: 'Your own GLSL expression for wrapping the coordinate _st.', inputs: [['glsl', 'a GLSL vec2 expression using _st']] }
    ]
  },
  {
    title: 'Shader Park',
    standard: false,
    about: 'Shader Park (Peter Whidden, Torin Blankensmith and contributors; Hydra bridge by emptyflash): describe 3D shapes in JavaScript and render them as a Hydra source. The code inside the function is Shader Park, not Hydra. Shader Park shaders are big, so they load in the background with the loading box.',
    entries: [
      { name: 'sculptToHydraRenderer', signature: 'sculptToHydraRenderer(() => { sphere(0.5) }).out(o0)', blurb: 'Renders a Shader Park sculpture into an output. Use it like a source chain that ends in .out(); other patches can then read it with src(o0).',
        inputs: [['sculpt', 'a function (or string) of Shader Park code'], ['uniforms', 'optional extra values, e.g. { opacity: 0.8 }']] },
      { name: 'shapes', signature: 'sphere(r)  box(x, y, z)  torus(r1, r2)  cylinder(r, h)', blurb: 'Basic 3D shapes, used inside the sculpt function.', inputs: [] },
      { name: 'space', signature: 'rotateX(a)  rotateY(a)  rotateZ(a)  displace(x, y, z)  mirrorN(n, r)', blurb: 'Move, turn and repeat everything drawn after them.', inputs: [] },
      { name: 'surface', signature: 'color(r, g, b)  shine(x)  metal(x)  normal  getSpace()  noise(v)', blurb: 'Coloring and material, plus values for the current point in space.', inputs: [] },
      { name: 'combine', signature: 'union()  difference()  intersect()  blend(amount)', blurb: 'How the next shapes combine with the previous ones.', inputs: [] }
    ]
  },
  {
    title: 'External sources',
    standard: true,
    about: 'Bring outside media into s0–s3, then draw it with src(s0).',
    entries: [
      { name: '.initCam', signature: 's0.initCam(index)', blurb: 'Webcam input.', inputs: [['index', 'which camera, default 0']] },
      { name: '.initImage', signature: 's0.initImage(url)', blurb: 'An image from a URL, or a file from your media folder by name (settings > media). GIFs and animated WebP play.', inputs: [['url', 'image address, or a file name like "cat"']] },
      { name: '.initVideo', signature: 's0.initVideo(url)', blurb: 'A video from a URL, or a file from your media folder by name (settings > media).', inputs: [['url', 'video address, or a file name like "clip"']] },
      { name: '.initScreen', signature: 's0.initScreen()', blurb: 'Captures a screen or window.', inputs: [] },
      { name: '.init', signature: 's0.init({ src: element })', blurb: 'Any canvas, image or video element.', inputs: [['src', 'an HTML canvas, image or video']] },
      { name: '.clear', signature: 's0.clear()', blurb: 'Stops the source and frees it.', inputs: [] }
    ]
  },
  {
    title: 'Audio',
    standard: true,
    about: 'Microphone input. Needs microphone permission.',
    entries: [
      { name: 'a.fft', signature: '() => a.fft[0]', blurb: 'Loudness of each frequency bin, low to high. Use inside a function as an input.', inputs: [] },
      { name: 'a.setBins', signature: 'a.setBins(n)', blurb: 'How many frequency bins to split the audio into.', inputs: [['n', 'number of bins']] },
      { name: 'a.setSmooth', signature: 'a.setSmooth(amount)', blurb: 'Smooths the values over time.', inputs: [['amount', '0 to 1']] },
      { name: 'a.setCutoff', signature: 'a.setCutoff(level)', blurb: 'Ignores sound below this level.', inputs: [['level', 'cutoff level']] },
      { name: 'a.setScale', signature: 'a.setScale(level)', blurb: 'Sets the loudness that counts as full scale.', inputs: [['level', 'scale level']] },
      { name: 'a.show', signature: 'a.show()', blurb: 'Shows the audio levels in the corner. a.hide() hides them.', inputs: [] }
    ]
  },
  {
    title: 'Synth settings',
    standard: true,
    about: 'Global values you can read or set.',
    entries: [
      { name: 'time', signature: 'time', blurb: 'Seconds since Hydra started, scaled by speed.', inputs: [] },
      { name: 'speed', signature: 'speed = 1', blurb: 'Global speed of time.', inputs: [] },
      { name: 'bpm', signature: 'bpm = 30', blurb: 'Beats per minute, used to step through arrays. Tap Ctrl+Shift+B in time with the music to set it: the first bpm = … line is updated to match.', inputs: [] },
      { name: 'fps', signature: 'fps = 30', blurb: 'Limits the frame rate. Leave unset for the screen rate.', inputs: [] },
      { name: 'mouse', signature: 'mouse.x, mouse.y', blurb: 'Mouse position in pixels.', inputs: [] },
      { name: 'width / height', signature: 'width, height', blurb: 'Canvas size in pixels.', inputs: [] },
      { name: 'update', signature: 'update = (dt) => { }', blurb: 'A function that runs every frame. dt is the time since the last frame in ms.', inputs: [] },
      { name: 'screencap', signature: 'screencap()', blurb: 'Saves a screenshot of the canvas.', inputs: [] },
      { name: 'setFunction', signature: 'setFunction({ name, type, inputs, glsl })', blurb: 'Defines a new shader function.', inputs: [['type', "'src', 'coord', 'color', 'combine' or 'combineCoord'"]] }
    ]
  }
]
