// hydra@home: slideshow settings, saved per browser. Used by
// src/stores/slideshow-store.js and the slideshow page of the settings panel.

const KEY = 'hydraHome.slideshowSettings'

export const SLIDESHOW_LIMITS = {
  interval: { min: 5, max: 300, step: 5 }, // seconds each sketch is shown
  skipAfter: { min: 1, max: 30, step: 1 }, // seconds a sketch may take to load
  chaos: { min: 1, max: 10, step: 1 }, // chaos rating in my-sketches.json (1 calm … 10 most chaotic)
}

export const SLIDESHOW_DEFAULTS = {
  interval: 30,
  skipAfter: 5,
  chaosMin: 1, // only sketches rated chaosMin..chaosMax (unrated ones always play)
  chaosMax: 10,
  noRepeat: true, // show every sketch once before any repeats
  hideCode: false, // hide the editor's code while playing
  stopOnType: true, // typing in the editor stops the slideshow
  showProgress: true, // thin bar at the top counting down to the next sketch
}

const clamp = (v, { min, max }, d) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d
}

export function loadSlideshowSettings () {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {} } catch (e) {}
  return normalize({ ...SLIDESHOW_DEFAULTS, ...saved })
}

export function normalize (s) {
  const out = { ...SLIDESHOW_DEFAULTS }
  out.interval = clamp(s.interval, SLIDESHOW_LIMITS.interval, SLIDESHOW_DEFAULTS.interval)
  out.skipAfter = clamp(s.skipAfter, SLIDESHOW_LIMITS.skipAfter, SLIDESHOW_DEFAULTS.skipAfter)
  out.chaosMin = clamp(s.chaosMin, SLIDESHOW_LIMITS.chaos, SLIDESHOW_DEFAULTS.chaosMin)
  out.chaosMax = clamp(s.chaosMax, SLIDESHOW_LIMITS.chaos, SLIDESHOW_DEFAULTS.chaosMax)
  if (out.chaosMin > out.chaosMax) [out.chaosMin, out.chaosMax] = [out.chaosMax, out.chaosMin]
  ;['noRepeat', 'hideCode', 'stopOnType', 'showProgress'].forEach((k) => {
    out[k] = typeof s[k] === 'boolean' ? s[k] : SLIDESHOW_DEFAULTS[k]
  })
  return out
}

export function saveSlideshowSettings (s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch (e) {}
}

// "30 s", "2 min", "1 min 30 s"
export function formatSeconds (sec) {
  if (sec < 60) return sec + ' s'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return s ? `${m} min ${s} s` : `${m} min`
}
