// hydra@home: editor settings (syntax highlighting on/off, its colours, the
// code font, autocomplete on/off). Saved in localStorage and applied as CSS variables on <html>
// (see public/css/syntax.css), in this window and in the display window.
// The settings panel is src/views/Settings.js.

const KEY = 'hydraHome.editorSettings'

// What each colour applies to, in the order the panel lists them.
export const COLOR_KEYS = [
  { key: 'text', label: 'plain text', sample: '( ) , ;' },
  { key: 'comment', label: 'comments', sample: '// note' },
  { key: 'number', label: 'numbers', sample: '0.5' },
  { key: 'string', label: 'strings', sample: '"hello"' },
  { key: 'keyword', label: 'keywords', sample: 'const' },
  { key: 'operator', label: 'operators', sample: '=> + *' },
  { key: 'name', label: 'other names', sample: 'myVar' },
  { key: 'source', label: 'sources', sample: 'osc' },
  { key: 'geometry', label: 'geometry', sample: 'rotate' },
  { key: 'color', label: 'color functions', sample: 'invert' },
  { key: 'blend', label: 'blend', sample: 'diff' },
  { key: 'modulate', label: 'modulate', sample: 'modulate' },
  { key: 'output', label: 'outputs & inputs', sample: 'o0 .out' },
  { key: 'global', label: 'globals & helpers', sample: 'time fast' },
]

export const PRESETS = {
  ouroboros: {
    text: '#cccccc',
    comment: '#8c8c8c',
    number: '#f99157',
    string: '#ffcc66',
    keyword: '#cc99cc',
    operator: '#aaaaaa',
    name: '#e0e0e0',
    source: '#ff6b81',
    geometry: '#6fb3ff',
    color: '#8fdc8f',
    blend: '#d9a0ff',
    modulate: '#5ee0d0',
    output: '#ffffff',
    global: '#ffd08a',
  },
  // the colours stock Hydra uses (tomorrow-night-eighties)
  classic: {
    text: '#cccccc',
    comment: '#d27b53',
    number: '#a16a94',
    string: '#ffcc66',
    keyword: '#f2777a',
    operator: '#cccccc',
    name: '#99cc99',
    source: '#99cc99',
    geometry: '#99cc99',
    color: '#99cc99',
    blend: '#99cc99',
    modulate: '#99cc99',
    output: '#99cc99',
    global: '#99cc99',
  },
  neon: {
    text: '#e6e6e6',
    comment: '#7a7aa8',
    number: '#ffee00',
    string: '#ffa94d',
    keyword: '#ff4fd8',
    operator: '#bbbbbb',
    name: '#ffffff',
    source: '#ff2e63',
    geometry: '#00d9ff',
    color: '#39ff14',
    blend: '#bf5fff',
    modulate: '#00ffc3',
    output: '#ffffff',
    global: '#ffee00',
  },
}

// Font choices. Monospace ones installed with Windows first; any installed
// font can also be typed in as a custom font.
export const FONTS = [
  { group: 'monospace', label: 'default monospace', value: 'monospace' },
  { group: 'monospace', label: 'Consolas', value: 'Consolas, monospace' },
  { group: 'monospace', label: 'Courier New', value: '"Courier New", monospace' },
  { group: 'monospace', label: 'Lucida Console', value: '"Lucida Console", monospace' },
  { group: 'other', label: 'Chivo (needs internet)', value: 'Chivo, sans-serif' },
  { group: 'other', label: 'Segoe UI', value: '"Segoe UI", sans-serif' },
  { group: 'other', label: 'Arial', value: 'Arial, sans-serif' },
  { group: 'other', label: 'Verdana', value: 'Verdana, sans-serif' },
  { group: 'other', label: 'Georgia', value: 'Georgia, serif' },
  { group: 'other', label: 'Times New Roman', value: '"Times New Roman", serif' },
  { group: 'other', label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { group: 'other', label: 'Impact', value: 'Impact, sans-serif' },
  { group: 'other', label: 'Comic Sans MS', value: '"Comic Sans MS", cursive' },
]

export const DEFAULTS = {
  highlight: true,
  preset: 'ouroboros',
  colors: { ...PRESETS.ouroboros },
  font: 'monospace',
  fontSize: 18,
  padding: null, // filled with PADDING_DEFAULTS below: where the code sits on the screen
  autocomplete: false, // suggest Hydra names while typing (src/lib/autocomplete.js)
  cursor: null, // filled with CURSOR_DEFAULTS below
}

// Cursor options (the "cursor" page of the settings panel; src/lib/cursor-style.js)
export const CURSOR_STYLES = ['line', 'block', 'underline']
export const CURSOR_OUTLINES = ['none', 'dark', 'glow']
export const CURSOR_SWATCHES = ['#ffffff', '#ffee00', '#00e5ff', '#ff3df2', '#39ff14', '#ff5a1f']
export const CURSOR_WIDTH = { min: 1, max: 8 }
export const CURSOR_DEFAULTS = {
  style: 'line', // line | block | underline
  width: 3, // px: line thickness, or underline height
  color: '#999999', // the stock colour
  invert: false, // flip the colours under the cursor (shows on any background)
  outline: 'none', // none | dark | glow
  blink: true,
  lineHighlight: false, // tint the whole line the cursor is on
}
DEFAULTS.cursor = { ...CURSOR_DEFAULTS }

// Code padding (the "code position" part of the editor page): space between the
// screen's edges and the code, in % of the screen's width (left/right) or height
// (top/bottom). Replaces the old "wrap lines halfway" switch (= right 50).
// CodeMirror wraps lines at the right edge of its box, so right padding also
// moves where long lines wrap.
export const PADDING_SIDES = ['top', 'right', 'bottom', 'left']
export const PADDING_MAX = 80 // %, for one side and for left + right (or top + bottom): keeps room for code
export const PADDING_DEFAULTS = { top: 0, right: 0, bottom: 0, left: 0 }
DEFAULTS.padding = { ...PADDING_DEFAULTS }
export const PADDING_PRESETS = [
  { label: 'full screen', value: { top: 0, right: 0, bottom: 0, left: 0 } },
  { label: 'left half', value: { top: 0, right: 50, bottom: 0, left: 0 } },
  { label: 'right half', value: { top: 0, right: 0, bottom: 0, left: 50 } },
  { label: 'centre', value: { top: 10, right: 25, bottom: 10, left: 25 } },
  { label: 'bottom', value: { top: 55, right: 0, bottom: 0, left: 0 } },
]

// Clamps one side so it and its opposite side never add up past PADDING_MAX.
export function clampPadding (p, changedSide) {
  const out = {}
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
  PADDING_SIDES.forEach((k) => { out[k] = Math.min(PADDING_MAX, Math.max(0, Math.round(Number(p[k]) || 0))) })
  const fix = (a) => {
    const b = opposite[a]
    if (out[a] + out[b] > PADDING_MAX) out[b] = PADDING_MAX - out[a]
  }
  if (changedSide) fix(changedSide)
  else { fix('left'); fix('top') }
  return out
}

function normalizePadding (p, wrapHalf) {
  if (!p || typeof p !== 'object') {
    // settings saved before padding existed: "wrap lines halfway" = right half empty
    return wrapHalf === true ? { ...PADDING_DEFAULTS, right: 50 } : { ...PADDING_DEFAULTS }
  }
  return clampPadding(p)
}

// Mouse pointer options (also on the "cursor" page). Drawn as an SVG cursor with
// a dark outline so it shows on any picture.
export const MOUSE_STYLES = ['system', 'arrow', 'crosshair', 'ring', 'dot']
export const MOUSE_SIZE = { min: 16, max: 96, step: 4 }
export const MOUSE_DEFAULTS = {
  style: 'system', // the normal pointer
  size: 40, // px
  color: '#ffffff',
}
DEFAULTS.mouse = { ...MOUSE_DEFAULTS }

function normalizeMouse (m = {}) {
  const out = { ...MOUSE_DEFAULTS }
  if (MOUSE_STYLES.includes(m.style)) out.style = m.style
  const z = Math.round(Number(m.size))
  if (Number.isFinite(z)) out.size = Math.min(MOUSE_SIZE.max, Math.max(MOUSE_SIZE.min, z))
  if (typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color)) out.color = m.color
  return out
}

// The CSS `cursor` value for a mouse setting, or null for the system pointer.
// Chrome accepts cursor images up to 128 px; the hotspot is the arrow's tip or
// the centre of the other shapes.
export function mouseCursorCss (m) {
  if (!m || m.style === 'system') return null
  const s = m.size
  const c = m.color
  const k = '#000'
  let body
  let hx = s / 2
  let hy = s / 2
  if (m.style === 'arrow') {
    // a classic arrow in a 24-unit box, scaled to the size
    body = `<g transform="scale(${s / 24})"><path d="M2 1.5 L2 19 L6.6 14.8 L9.6 21.6 L12.8 20.2 L9.9 13.5 L16 13.5 Z" fill="${c}" stroke="${k}" stroke-width="1.6" stroke-linejoin="round"/></g>`
    hx = Math.round(2 * s / 24)
    hy = Math.round(1.5 * s / 24)
  } else if (m.style === 'crosshair') {
    const h = s / 2
    const w = Math.max(2, s / 16)
    const gap = s * 0.14
    const arm = (x1, y1, x2, y2) =>
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${k}" stroke-width="${w + 3}" stroke-linecap="round"/>` +
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`
    body = arm(h, 2, h, h - gap) + arm(h, h + gap, h, s - 2) + arm(2, h, h - gap, h) + arm(h + gap, h, s - 2, h) +
      `<circle cx="${h}" cy="${h}" r="${Math.max(1.5, w / 1.5)}" fill="${c}" stroke="${k}" stroke-width="1"/>`
  } else if (m.style === 'ring') {
    const w = Math.max(2.5, s / 12)
    const r = s / 2 - w - 1
    body = `<circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="${k}" stroke-width="${w + 3}"/>` +
      `<circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>` +
      `<circle cx="${s / 2}" cy="${s / 2}" r="1.8" fill="${c}" stroke="${k}" stroke-width="1"/>`
  } else { // dot
    body = `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 2.5}" fill="${c}" stroke="${k}" stroke-width="2.5"/>`
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${body}</svg>`
  const fallback = m.style === 'arrow' ? 'default' : 'crosshair'
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(hx)} ${Math.round(hy)}, ${fallback}`
}

function normalizeCursor (c = {}) {
  const out = { ...CURSOR_DEFAULTS }
  if (CURSOR_STYLES.includes(c.style)) out.style = c.style
  if (CURSOR_OUTLINES.includes(c.outline)) out.outline = c.outline
  const w = Math.round(Number(c.width))
  if (Number.isFinite(w)) out.width = Math.min(CURSOR_WIDTH.max, Math.max(CURSOR_WIDTH.min, w))
  if (typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color)) out.color = c.color
  ;['invert', 'blink', 'lineHighlight'].forEach((k) => { if (typeof c[k] === 'boolean') out[k] = c[k] })
  return out
}

export const MIN_SIZE = 10
export const MAX_SIZE = 48

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)

export function loadSettings () {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {} } catch (e) {}
  return normalizeSettings(saved)
}

// Checks every value (from localStorage or from a settings file the user loads)
// and keeps only known settings, falling back to the defaults.
export function normalizeSettings (saved) {
  if (!saved || typeof saved !== 'object') saved = {}
  const s = { ...DEFAULTS, colors: { ...DEFAULTS.colors } }
  if (saved.colors) Object.keys(DEFAULTS.colors).forEach((k) => { if (isColor(saved.colors[k])) s.colors[k] = saved.colors[k] })
  s.highlight = saved.highlight !== false
  s.padding = normalizePadding(saved.padding, saved.wrapHalf)
  s.autocomplete = saved.autocomplete === true
  s.preset = typeof saved.preset === 'string' ? saved.preset : DEFAULTS.preset
  if (s.preset === 'hydra@home') s.preset = 'ouroboros' // the default preset's name before the rename
  s.cursor = normalizeCursor(saved.cursor)
  s.mouse = normalizeMouse(saved.mouse)
  s.fontSize = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Number(saved.fontSize) || DEFAULTS.fontSize))
  // a CSS font-family list; no characters that could end the declaration
  const font = typeof saved.font === 'string' ? saved.font.replace(/[;{}<>\\]/g, '').slice(0, 200).trim() : ''
  s.font = font || DEFAULTS.font
  return s
}

export function saveSettings (s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch (e) {}
}

// Applies the settings to a document (this window, or the display window).
export function applySettings (s, doc = document) {
  const root = doc.documentElement
  Object.entries(s.colors).forEach(([k, v]) => root.style.setProperty('--hl-' + k, v))
  root.style.setProperty('--code-font', s.font)
  root.style.setProperty('--code-size', s.fontSize + 'px')
  root.classList.toggle('syntax-off', !s.highlight)
  // code padding (public/css/syntax.css)
  const pad = s.padding || PADDING_DEFAULTS
  PADDING_SIDES.forEach((k) => root.style.setProperty('--pad-' + k, (pad[k] || 0) + '%'))
  // cursor (public/css/cursor.css)
  const c = s.cursor || CURSOR_DEFAULTS
  root.style.setProperty('--cur-color', c.invert ? '#ffffff' : c.color)
  root.style.setProperty('--cur-width', c.width + 'px')
  CURSOR_STYLES.forEach((st) => root.classList.toggle('cur-' + st, c.style === st))
  root.classList.toggle('cur-invert', c.invert)
  root.classList.toggle('cur-outline-dark', c.outline === 'dark')
  root.classList.toggle('cur-outline-glow', c.outline === 'glow')
  // mouse pointer (public/css/cursor.css)
  const mouse = mouseCursorCss(s.mouse)
  if (mouse) root.style.setProperty('--mouse-cursor', mouse)
  else root.style.removeProperty('--mouse-cursor')
  root.classList.toggle('mouse-custom', !!mouse)
}
