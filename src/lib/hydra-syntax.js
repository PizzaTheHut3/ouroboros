// hydra@home: Hydra-aware syntax highlighting.
//
// A CodeMirror 5 mode, "hydra", that wraps the stock javascript mode and gives
// Hydra names their own token classes, so each kind can have its own colour:
//
//   cm-hydra-source    osc, noise, shape, voronoi, src, ... (type 'src')
//   cm-hydra-geometry  rotate, scale, kaleid, repeat, scroll... (type 'coord')
//   cm-hydra-color     color, invert, luma, thresh, ...       (type 'color')
//   cm-hydra-blend     add, diff, layer, mult, mask, ...      (type 'combine')
//   cm-hydra-modulate  modulate, modulateRotate, ...          (type 'combineCoord')
//   cm-hydra-output    o0-o15, s0-s3, out, render, hush, initCam, ...
//   cm-hydra-global    time, mouse, bpm, speed, a, fast, smooth, iterate, ...
//
// The shader function lists are read live from Hydra (glslTransforms), so
// extension functions and anything added with setFunction are included.
// Call refreshHydraNames() after code runs; if the list changed, the editors
// that use the mode are re-highlighted.
//
// Used by the editor (src/views/editor/editor.js) and the display window's
// code overlay (src/lib/display-window.js).

import CodeMirror from 'codemirror-minified/lib/codemirror'
import 'codemirror-minified/mode/javascript/javascript'

const TYPE_CLASS = {
  src: 'source',
  coord: 'geometry',
  color: 'color',
  combine: 'blend',
  combineCoord: 'modulate',
}

// Not shader functions, but Hydra all the same.
const OUTPUT_NAMES = [
  'out', 'render', 'hush', 'setResolution', 'update',
  'initCam', 'initScreen', 'initVideo', 'initImage', 'initStream', 'init', 'clear',
  // hydra-outputs
  'oS', 'setLinear', 'setNearest', 'setRepeat', 'setClamp', 'setMirror', 'setBufferCount', 'resetBuffers',
]
const GLOBAL_NAMES = [
  'time', 'mouse', 'bpm', 'speed', 'width', 'height', 'a', 'fps',
  'setFunction', 'loadScript', 'await',
  // array methods
  'fast', 'smooth', 'ease', 'offset', 'fit',
  // audio
  'fft', 'setBins', 'setSmooth', 'setCutoff', 'setScale', 'show', 'hide', 'onBeat', 'vol',
  // hydra-iterate / hydra-instance / hydra-wrap / hydra-text / shader park
  'iterate', 'fromText', 'stack', 'when', 'every', 'seed', 'rand', 'pick', 'instance',
  'hydraWrap', 'setWrap', 'setNoWrap', 'setVoid', 'setCustom',
  'createText', 'sculptToHydraRenderer',
]
const OUTPUT_RE = /^[os]\d+$/

let names = null // Map name -> class, built from Hydra's live function list
let builtFrom = -1 // how many shader functions there were when it was built

const transforms = () => window.hydraSynth?.generator?.glslTransforms

function buildNames () {
  const map = new Map()
  GLOBAL_NAMES.forEach((n) => map.set(n, 'global'))
  OUTPUT_NAMES.forEach((n) => map.set(n, 'output'))
  const t = transforms()
  if (t) {
    Object.values(t).forEach((f) => {
      if (f.name.startsWith('_')) return // hydra@home internal helpers
      const cls = TYPE_CLASS[f.refType || f.type] // refType: hydra-apply's applyX count as modulate
      if (cls) map.set(f.name, cls)
    })
  }
  // hydra-text's functions make sources
  ;['text', 'strokeText', 'fillStrokeText', 'strokeFillText'].forEach((n) => map.set(n, 'source'))
  names = map
  builtFrom = t ? Object.keys(t).length : -1
}

function classify (word) {
  if (!names) buildNames()
  if (OUTPUT_RE.test(word)) return 'output'
  return names.get(word)
}

CodeMirror.defineMode('hydra', (config) => {
  const js = CodeMirror.getMode(config, { name: 'javascript', globalVars: true })
  return Object.assign({}, js, {
    name: 'hydra',
    token (stream, state) {
      const style = js.token(stream, state)
      if (style === 'variable' || style === 'variable-2' || style === 'property') {
        const cls = classify(stream.current())
        if (cls) return style + ' hydra-' + cls
      }
      return style
    },
  })
})

// The mode option to pass to CodeMirror. A new object each time the names
// change, because CodeMirror only re-highlights when the option changes.
let modeVersion = 0
export const hydraMode = () => ({ name: 'hydra', version: modeVersion })

const editors = new Set()
export function useHydraMode (cm) {
  editors.add(cm)
  cm.setOption('mode', hydraMode())
}

// Re-reads Hydra's function list; re-highlights if it changed (setFunction,
// loadScript, Hydra finishing loading after the editor).
export function refreshHydraNames () {
  const t = transforms()
  const count = t ? Object.keys(t).length : -1
  if (names && count === builtFrom) return false
  buildNames()
  modeVersion++
  editors.forEach((cm) => cm.setOption('mode', hydraMode()))
  return true
}

window.hydraHomeSyntax = { refreshHydraNames, classify }
