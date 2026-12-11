// hydra@home: Hydra-aware autocomplete in the editor (off by default; the
// switch is on the editor page of the settings panel, `autocomplete` in
// src/lib/editor-settings.js).
//
// Uses CodeMirror 5's show-hint addon (already bundled with the editor).
// While it's on, the list opens by itself:
//   - after 2 letters of a name: sources, outputs, globals and helpers
//   - right after a "." : the chain methods (geometry, color, blend, modulate,
//     out, iterate, instance...), or what fits the thing before the dot
//     (`[1, 2].` array methods, `s0.` init*, `a.` audio, `Math.`, `hydraWrap.`,
//     `oS.` hydra-outputs, `mouse.` x/y)
// Ctrl+Space opens it by hand. Up/Down choose, Enter or Tab insert, Esc closes.
// Functions insert `name()` with the cursor between the brackets (just the name
// when a "(" already follows); typing ")" there steps over the added one. Nothing opens inside strings, comments or
// numbers. The shader functions and their inputs are read live from Hydra
// (glslTransforms), so extensions and setFunction are included.

import CodeMirror from 'codemirror-minified/lib/codemirror'
import 'codemirror-minified/addon/hint/show-hint'
import { BLURBS, GENERIC_BLURB } from '../views/reference-data.js'

const TYPE_CLASS = { src: 'source', coord: 'geometry', color: 'color', combine: 'blend', combineCoord: 'modulate' }

// name, kind (colour class from hydra-syntax), fn (insert brackets), sig
const fn = (name, kind, sig = '', blurb) => ({ name, kind, fn: true, sig, blurb })
const val = (name, kind, blurb) => ({ name, kind, fn: false, sig: '', blurb })

const GLOBALS = [
  val('time', 'global', 'Seconds since Hydra started.'),
  val('mouse', 'global', 'Mouse position in pixels: mouse.x, mouse.y.'),
  val('bpm', 'global', 'Beats per minute for arrays and every().'),
  val('speed', 'global', 'Multiplies how fast time runs.'),
  val('width', 'global'), val('height', 'global'),
  val('a', 'global', 'Audio analysis (starts the microphone): a.fft[0]...'),
  val('update', 'global', 'update = (dt) => { ... } runs every frame.'),
  val('Math', 'name'),
  val('hydraWrap', 'global', 'Wrapping mode for scroll/src: setWrap, setMirror, setNoWrap...'),
  val('oS', 'output', 'hydra-outputs settings: setLinear, setNearest, setBufferCount...'),
  fn('render', 'output', '(output)', 'Show one output, or render() / render(3) / render(4) for a grid.'),
  fn('hush', 'output', '()', 'Clear every output.'),
  fn('setResolution', 'output', '(width, height)'),
  fn('setFunction', 'global', '({ name, type, inputs, glsl })', 'Add your own shader function.'),
  fn('loadScript', 'global', '(url)'),
  fn('stack', 'global', "(n, (i, t) => source, mode = 'add', amount)", 'Combine n sources made by a function.'),
  fn('when', 'global', '(cond, a = 1, b = 0)', 'a while cond() is true, else b.'),
  fn('every', 'global', '(beats, ...values)', 'Step through values every few beats.'),
  fn('seed', 'global', '(n)', 'Fix the random numbers of rand() and pick().'),
  fn('rand', 'global', '(min = 0, max = 1)', 'A random number, chosen once.'),
  fn('pick', 'global', '(array)', 'A random element, chosen once.'),
  fn('createText', 'source', '()', 'A text source you can keep changing.'),
  fn('sculptToHydraRenderer', 'source', '(() => { ... }, uniforms)', 'A Shader Park sculpture as a Hydra source.'),
]
for (let i = 0; i < 16; i++) GLOBALS.push(val('o' + i, 'output'))
for (let i = 0; i < 4; i++) GLOBALS.push(val('s' + i, 'output'))

const TEXT_SOURCES = ['text', 'strokeText', 'fillStrokeText', 'strokeFillText']
  .map((n) => fn(n, 'source', '(str, font, ...)', 'Text as a source; also takes an array or a function.'))

const CHAIN_EXTRAS = [
  fn('out', 'output', '(output = o0)', 'Send the chain to an output.'),
  fn('iterate', 'global', '(n, (s, i, t) => s...)', 'Repeat steps n times.'),
  fn('fromText', 'global', '(str, (s, code, i, ch) => s...)', 'One step per character.'),
  fn('instance', 'global', '(cols, rows, x, y, reach = 0, blend)', 'The chain in every grid cell, each copy moved.'),
]

const AFTER = {
  array: ['fast(speed = 1)', 'smooth(amount = 1)', 'ease(name)', 'offset(amount = 0.5)', 'fit(low = 0, high = 1)'],
  source: ['initCam(index)', 'initScreen()', 'initVideo(url)', 'initImage(url)', 'initStream(name)', 'init({ src })', 'clear()'],
  audio: ['fft', 'setBins(n)', 'setSmooth(amount)', 'setCutoff(amount)', 'setScale(amount)', 'show()', 'hide()', 'onBeat', 'vol'],
  wrap: ['setWrap()', 'setMirror()', 'setNoWrap()', 'setVoid()', 'setCustom(glsl)'],
  outputs: ['setLinear()', 'setNearest()', 'setRepeat()', 'setClamp()', 'setMirror()', 'setBufferCount(n)', 'resetBuffers()'],
  mouse: ['x', 'y'],
}
// 'fast(speed = 1)' -> fn('fast', ..., '(speed = 1)'); 'fft' -> val
const fromSpecs = (specs, kind) => specs.map((s) => {
  const p = s.indexOf('(')
  return p < 0 ? val(s, kind) : fn(s.slice(0, p), kind, s.slice(p))
})
const AFTER_ITEMS = {
  array: fromSpecs(AFTER.array, 'global'),
  source: fromSpecs(AFTER.source, 'output'),
  audio: fromSpecs(AFTER.audio, 'global'),
  wrap: fromSpecs(AFTER.wrap, 'global'),
  outputs: fromSpecs(AFTER.outputs, 'output'),
  mouse: fromSpecs(AFTER.mouse, 'global'),
}

// "(frequency = 60, sync = 0.1, offset = 0)", like the reference panel
function signature (t) {
  const args = t.inputs.map((i) => {
    const d = i.default
    if (i.type === 'sampler2D' || d === undefined || (typeof d === 'number' && Number.isNaN(d))) return i.name
    return `${i.name} = ${Array.isArray(d) ? `[${d.join(', ')}]` : d}`
  })
  if (t.type === 'combine' || t.type === 'combineCoord') {
    // the texture input: Hydra's setFunction puts a vec4 'color' first for these
    if (t.inputs[0] && t.inputs[0].type === 'vec4') args[0] = t.applyOf ? 'mask' : 'texture'
    else args.unshift('texture')
  }
  return `(${args.join(', ')})`
}

function shaderItems () {
  const t = window.hydraSynth?.generator?.glslTransforms || {}
  const sources = []
  const methods = []
  Object.values(t).forEach((f) => {
    if (!f.name || f.name.startsWith('_')) return // hydra@home internal helpers
    const kind = TYPE_CLASS[f.refType || f.type] // refType: hydra-apply's applyX count as modulate
    if (!kind) return
    const item = fn(f.name, kind, signature(f), BLURBS[f.name] || f.blurb || GENERIC_BLURB[f.type])
    ;(f.type === 'src' ? sources : methods).push(item)
  })
  return { sources, methods }
}

let mathItems = null
const getMathItems = () => mathItems || (mathItems = Object.getOwnPropertyNames(Math)
  .filter((n) => !n.startsWith('@'))
  .map((n) => (typeof Math[n] === 'function' ? fn(n, 'name', '(...)') : val(n, 'name'))))

// What to offer after a dot, from the text just before it.
function itemsAfterDot (before) {
  const m = before.match(/([A-Za-z_$][\w$]*|[\])])\s*$/)
  const word = m ? m[1] : ''
  if (word === ']') return AFTER_ITEMS.array
  if (/^s\d+$/.test(word)) return AFTER_ITEMS.source
  if (/^o\d+$/.test(word)) return []
  if (word === 'a') return AFTER_ITEMS.audio
  if (word === 'Math') return getMathItems()
  if (word === 'hydraWrap') return AFTER_ITEMS.wrap
  if (word === 'oS') return AFTER_ITEMS.outputs
  if (word === 'mouse') return AFTER_ITEMS.mouse
  if (!word) return [] // a number like 0.5, or nothing
  return shaderItems().methods.concat(CHAIN_EXTRAS)
}

function rank (items, typed) {
  // exact-case prefix first (os -> osc before oS), then any-case prefix, then
  // names that contain it (rot -> modulateRotate); alphabetical within each
  const t = typed.toLowerCase()
  const seen = new Set()
  const groups = [[], [], []]
  items.forEach((it) => {
    if (seen.has(it.name)) return
    const n = it.name.toLowerCase()
    const g = it.name.startsWith(typed) ? 0 : n.startsWith(t) ? 1 : t && n.includes(t) ? 2 : -1
    if (g < 0) return
    seen.add(it.name)
    groups[g].push(it)
  })
  const byName = (a, b) => a.name.localeCompare(b.name)
  return groups.flatMap((g) => g.sort(byName))
}

function render (elt, data, cur) {
  const name = document.createElement('span')
  name.className = 'hh-hint-name cm-hydra-' + cur.item.kind
  name.textContent = cur.item.name
  elt.appendChild(name)
  if (cur.item.sig) {
    const sig = document.createElement('span')
    sig.className = 'hh-hint-sig'
    sig.textContent = cur.item.sig
    elt.appendChild(sig)
  }
}

// The ")" that pick() adds: typing ")" just before it steps over it instead of
// adding a second one, like most code editors. A bookmark per inserted ")".
const autoClose = new WeakMap() // cm -> [bookmark]

function pick (cm, data, cur) {
  const after = cm.getRange(data.to, { line: data.to.line, ch: data.to.ch + 1 })
  if (cur.item.fn && after !== '(') {
    cm.replaceRange(cur.item.name + '()', data.from, data.to, 'complete')
    const inside = { line: data.from.line, ch: data.from.ch + cur.item.name.length + 1 }
    cm.setCursor(inside)
    const marks = autoClose.get(cm) || []
    marks.push(cm.setBookmark(inside, { insertLeft: true }))
    autoClose.set(cm, marks)
  } else {
    cm.replaceRange(cur.item.name, data.from, data.to, 'complete')
  }
}

// The hint function show-hint calls (again on every keystroke while open).
function hydraHint (cm, options) {
  const cursor = cm.getCursor()
  const line = cm.getLine(cursor.line)
  const tok = cm.getTokenAt(cursor)
  if (/\b(string|comment|number|string-2)\b/.test(tok.type || '')) return null

  let start = cursor.ch
  while (start > 0 && /[\w$]/.test(line.charAt(start - 1))) start--
  const typed = line.slice(start, cursor.ch)
  if (/^\d/.test(typed)) return null
  const dot = line.charAt(start - 1) === '.'
  if (!dot && !options.manual && typed.length < 2) return null

  let items
  if (dot) {
    items = itemsAfterDot(line.slice(0, start - 1))
  } else {
    const { sources } = shaderItems()
    items = sources.concat(TEXT_SOURCES, GLOBALS)
  }
  const ranked = rank(items, typed)
  if (!ranked.length) return null
  // nothing to add: the only match is what's typed, and it's not a function
  if (ranked.length === 1 && ranked[0].name === typed && !ranked[0].fn) return null

  const data = {
    from: CodeMirror.Pos(cursor.line, start),
    to: CodeMirror.Pos(cursor.line, cursor.ch),
    list: ranked.slice(0, 80).map((item) => ({ text: item.name, item, render, hint: pick })),
  }
  CodeMirror.on(data, 'select', (completion, elt) => showBlurb(elt, completion.item.blurb))
  CodeMirror.on(data, 'close', () => showBlurb(null))
  return data
}

// A one-line description under the list for the highlighted entry.
let blurbEl = null
function showBlurb (elt, text) {
  if (!elt || !text) {
    if (blurbEl) blurbEl.remove()
    blurbEl = null
    return
  }
  const ul = elt.parentNode
  if (!blurbEl) {
    blurbEl = document.createElement('div')
    blurbEl.className = 'hh-hint-blurb'
  }
  if (blurbEl.parentNode !== ul.parentNode) ul.parentNode.appendChild(blurbEl)
  blurbEl.textContent = text
  const below = ul.getBoundingClientRect()
  blurbEl.style.left = below.left + 'px'
  blurbEl.style.width = Math.max(below.width, 240) + 'px'
  // under the list, or above it when it's near the bottom of the window
  const top = below.bottom + 2
  blurbEl.style.top = top + 'px'
  if (top + blurbEl.offsetHeight > window.innerHeight) {
    blurbEl.style.top = Math.max(0, below.top - blurbEl.offsetHeight - 2) + 'px'
  }
}

const HINT_OPTIONS = {
  hint: hydraHint,
  completeSingle: false,
  closeCharacters: /[\s()[\]{};:>,=+\-*/'"`]/,
}

let enabled = false
const hooked = new WeakSet()

function onInputRead (cm, change) {
  if (!enabled || cm.state.completionActive) return
  if (change.origin !== '+input') return
  const ch = change.text[change.text.length - 1].slice(-1)
  if (!/[\w$.]/.test(ch)) return
  cm.showHint(HINT_OPTIONS)
}

function onBeforeChange (cm, change) {
  const marks = autoClose.get(cm)
  if (!marks || !marks.length) return
  // forget bookmarks whose ")" is gone
  const live = marks.filter((m) => {
    const pos = m.find()
    const ok = pos && cm.getRange(pos, { line: pos.line, ch: pos.ch + 1 }) === ')'
    if (!ok) m.clear()
    return ok
  })
  autoClose.set(cm, live)
  if (change.origin !== '+input' || change.text.length !== 1 || change.text[0] !== ')') return
  if (CodeMirror.cmpPos(change.from, change.to) !== 0) return
  const i = live.findIndex((m) => CodeMirror.cmpPos(m.find(), change.from) === 0)
  if (i < 0) return
  live[i].clear()
  live.splice(i, 1)
  // type the ")" over the existing one, so the cursor ends up after it
  change.update(change.from, { line: change.from.line, ch: change.from.ch + 1 }, [')'])
}

export function setAutocomplete (cm, on) {
  enabled = !!on
  if (!cm) return
  if (!hooked.has(cm)) {
    hooked.add(cm)
    cm.on('inputRead', onInputRead)
    cm.on('beforeChange', onBeforeChange)
    cm.addKeyMap({
      'Ctrl-Space': (c) => {
        if (!enabled) return CodeMirror.Pass
        c.showHint({ ...HINT_OPTIONS, manual: true })
      },
    })
  }
  if (!enabled && cm.state.completionActive) cm.closeHint()
}

// for testing
window.hydraHomeAutocomplete = { hint: hydraHint, isOn: () => enabled }
