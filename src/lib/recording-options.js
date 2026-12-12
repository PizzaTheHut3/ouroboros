// hydra@home: the choices the record button offers before it starts (GitHub issue 8):
// how long, with or without the computer's sound, and the video's size / shape.
// Saved per browser in localStorage `hydraHome.recordingOptions`. The defaults are what
// the button always did: 30 s, computer sound, vertical 1080x1920.

const KEY = 'hydraHome.recordingOptions'

export const LENGTH_PRESETS = [10, 15, 30, 60, 120]
export const MIN_SECONDS = 1
export const MAX_SECONDS = 180 // the server's limit too (server/recordings.js)
export const MIN_SIDE = 128
export const MAX_SIDE = 2160

// width/height null = taken from the window when recording starts
export const SIZE_PRESETS = [
  { id: 'vertical', label: '9:16 vertical', note: 'Reels, TikTok, Shorts', width: 1080, height: 1920 },
  { id: 'portrait', label: '4:5 portrait', note: 'Instagram feed', width: 1080, height: 1350 },
  { id: 'square', label: '1:1 square', width: 1080, height: 1080 },
  { id: 'wide', label: '16:9 wide', note: 'YouTube, screens', width: 1920, height: 1080 },
  { id: 'wide720', label: '16:9 smaller', note: 'lighter for heavy patches', width: 1280, height: 720 },
  { id: 'classic', label: '4:3', width: 1440, height: 1080 },
  { id: 'window', label: 'same as the window', note: 'its shape, longest side 1920', width: null, height: null },
  { id: 'custom', label: 'custom', width: null, height: null }
]

export const DEFAULT_OPTIONS = {
  seconds: 30,
  audio: true,
  size: 'vertical',
  customWidth: 1080,
  customHeight: 1920
}

// H.264 with yuv420p needs even sides
const even = (n) => Math.max(2, Math.round(n / 2) * 2)
const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

export function normalizeOptions (o) {
  o = o && typeof o === 'object' ? o : {}
  const d = DEFAULT_OPTIONS
  return {
    seconds: clampInt(o.seconds, MIN_SECONDS, MAX_SECONDS, d.seconds),
    audio: o.audio === undefined ? d.audio : !!o.audio,
    size: SIZE_PRESETS.some((p) => p.id === o.size) ? o.size : d.size,
    customWidth: even(clampInt(o.customWidth, MIN_SIDE, MAX_SIDE, d.customWidth)),
    customHeight: even(clampInt(o.customHeight, MIN_SIDE, MAX_SIDE, d.customHeight))
  }
}

export function loadOptions () {
  try { return normalizeOptions(JSON.parse(localStorage.getItem(KEY))) } catch (e) { return normalizeOptions({}) }
}

export function saveOptions (o) {
  try { localStorage.setItem(KEY, JSON.stringify(normalizeOptions(o))) } catch (e) {}
}

// the window's shape with its longest side at 1920 (never bigger than MAX_SIDE)
export function windowSize (w = window.innerWidth, h = window.innerHeight) {
  if (!(w > 0 && h > 0)) return { width: 1920, height: 1080 }
  const scale = 1920 / Math.max(w, h)
  return {
    width: even(Math.min(MAX_SIDE, Math.max(MIN_SIDE, w * scale))),
    height: even(Math.min(MAX_SIDE, Math.max(MIN_SIDE, h * scale)))
  }
}

// { width, height } in pixels for the chosen size
export function resolveSize (o, win) {
  o = normalizeOptions(o)
  if (o.size === 'custom') return { width: o.customWidth, height: o.customHeight }
  if (o.size === 'window') return win ? windowSize(win.width, win.height) : windowSize()
  const p = SIZE_PRESETS.find((s) => s.id === o.size)
  return { width: p.width, height: p.height }
}
