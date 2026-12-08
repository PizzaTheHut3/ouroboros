// hydra@home: slideshow mode. Plays random sketches from public/my-sketches.json
// one after another, through the same path as the shuffle button
// ('gallery:showExample' with an index).
//
// Timing runs on Hydra's own frame loop (hydraHomeDisplay.onFrame), not timers:
// with the display window on a projector the editor window may be hidden, and
// Chrome throttles timers in hidden windows (down to once a minute), while the
// frame loop keeps running from whichever window is visible.
//
// For each sketch:
//   loading  until the background compiler has nothing left to load. If that
//            takes longer than skipAfter seconds, the load is cancelled and the
//            next sketch is tried. A sketch whose code throws is skipped too.
//   showing  for interval seconds, then the next sketch.
//
// state.slideshow = { playing, settings, shown, skipped, total, phase }

import { loadSlideshowSettings, saveSlideshowSettings, normalize } from '../lib/slideshow-settings.js'

const SETTLE_MS = 1000 // a sketch that queues nothing counts as loaded after this

export default function slideshowStore (state, emitter) {
  const ss = state.slideshow = {
    playing: false,
    settings: loadSlideshowSettings(),
    shown: 0,
    skipped: 0,
    total: 0,
    inRange: 0, // how many sketches are inside the chaos range
    phase: null, // 'loading' | 'showing'
  }

  let unhook = null // frame hook
  let ratings = [] // chaos rating (1-10, or undefined) of each sketch in my-sketches.json
  let pool = [] // indices of the sketches inside the chosen chaos range
  let order = [] // indices still to show (no-repeat mode)
  let lastIndex = -1
  let phaseStart = 0
  let sawLoading = false
  let showUntil = 0
  let hookedCm = null

  const loader = () => window.hydraHomeLoader
  const bar = () => document.getElementById('slideshow-bar-fill')

  const setBar = (fraction) => {
    const el = bar()
    if (el) el.style.transform = `scaleX(${Math.max(0, Math.min(1, fraction))})`
  }

  // sketches whose chaos rating is inside the chosen range; unrated ones always count
  const buildPool = () => {
    const { chaosMin, chaosMax } = ss.settings
    pool = []
    ratings.forEach((c, i) => {
      if (typeof c !== 'number' || (c >= chaosMin && c <= chaosMax)) pool.push(i)
    })
    ss.inRange = pool.length
    order = []
  }

  const shuffled = () => {
    const a = pool.slice()
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    // don't start a new round with the sketch that ended the last one
    if (a.length > 1 && a[a.length - 1] === lastIndex) [a[0], a[a.length - 1]] = [a[a.length - 1], a[0]]
    return a
  }

  const pickIndex = () => {
    const n = pool.length
    if (ss.settings.noRepeat) {
      if (order.length === 0) order = shuffled()
      return order.pop()
    }
    let k = Math.floor(Math.random() * n)
    if (n > 1) while (pool[k] === lastIndex) k = Math.floor(Math.random() * n)
    return pool[k]
  }

  const next = () => {
    if (!ss.playing) return
    if (pool.length === 0) {
      emitter.emit('log: message', 'slideshow: no sketches in that chaos range', true)
      emitter.emit('slideshow: stop')
      return
    }
    const index = pickIndex()
    lastIndex = index
    // what a sketch leaves behind that hush() doesn't clear
    try { window.update = () => {}; window.hydraSynth.synth.update = () => {} } catch (e) {}
    window.speed = 1
    window.bpm = 30 // hydra's default
    emitter.emit('gallery:showExample', { index, count: ss.total })
    ss.phase = 'loading'
    phaseStart = performance.now()
    sawLoading = false
    setBar(0)
    emitter.emit('render')
  }

  const skip = (why) => {
    ss.skipped++
    try { loader() && loader().cancel() } catch (e) {}
    setTimeout(() => emitter.emit('log: message', `slideshow: skipped a sketch (${why})`, false), 0)
    next()
  }

  // runs after every Hydra frame while playing
  const onFrame = (now) => {
    if (!ss.playing) return
    const s = ss.settings
    if (ss.phase === 'loading') {
      const busy = loader() ? loader().loading : 0
      if (busy > 0) sawLoading = true
      const elapsed = now - phaseStart
      if (busy > 0 && elapsed > s.skipAfter * 1000) return skip(`took over ${s.skipAfter} s to load`)
      if (busy === 0 && (sawLoading || elapsed > SETTLE_MS)) {
        if (state.isError) return skip('error: ' + String(state.errorMessage || '').slice(0, 80))
        ss.phase = 'showing'
        ss.shown++
        showUntil = now + s.interval * 1000
        emitter.emit('render')
      }
    } else if (ss.phase === 'showing') {
      const left = showUntil - now
      setBar(1 - left / (s.interval * 1000))
      if (left <= 0) next()
    }
  }

  // typing in the editor stops the slideshow (tap tempo and the slideshow's own
  // setValue don't count)
  const hookEditor = () => {
    const cm = window.cm
    if (!cm || cm === hookedCm) return
    hookedCm = cm
    cm.on('change', (_cm, change) => {
      if (!ss.playing || !ss.settings.stopOnType) return
      if (/^(\+input|\+delete|paste|cut|drag|undo|redo)/.test(change.origin || '')) emitter.emit('slideshow: stop')
    })
  }

  // Esc stops it (but not while the settings panel has focus: there Esc closes the panel)
  const onKey = (e) => {
    if (!ss.playing || e.key !== 'Escape') return
    if (e.target && e.target.closest && e.target.closest('#settings-panel')) return
    emitter.emit('slideshow: stop')
  }

  emitter.on('slideshow: start', async () => {
    if (ss.playing) return
    const display = window.hydraHomeDisplay
    if (!display) return
    try {
      const res = await fetch('/my-sketches.json', { cache: 'no-store' })
      const list = (await res.json()).sketches || []
      ss.total = list.length
      ratings = list.map((s) => s.chaos)
    } catch (e) {
      ss.total = 0
      ratings = []
    }
    buildPool()
    if (!ss.total) {
      emitter.emit('log: message', 'slideshow: no sketches in my-sketches.json', true)
      return
    }
    if (!pool.length) {
      emitter.emit('log: message', 'slideshow: no sketches in that chaos range', true)
      emitter.emit('render')
      return
    }
    hookEditor()
    ss.playing = true
    ss.shown = 0
    ss.skipped = 0
    unhook = display.onFrame(onFrame)
    window.addEventListener('keydown', onKey, true)
    next()
  })

  emitter.on('slideshow: stop', () => {
    if (!ss.playing) return
    ss.playing = false
    ss.phase = null
    if (unhook) unhook()
    unhook = null
    window.removeEventListener('keydown', onKey, true)
    setBar(0)
    emitter.emit('render')
  })

  emitter.on('slideshow: toggle', () => {
    emitter.emit(ss.playing ? 'slideshow: stop' : 'slideshow: start')
  })

  // skip to the next sketch now
  emitter.on('slideshow: next', () => { if (ss.playing) next() })

  emitter.on('slideshow: settings', (changes) => {
    const before = ss.settings
    ss.settings = normalize({ ...before, ...changes })
    saveSlideshowSettings(ss.settings)
    if (!ss.settings.noRepeat) order = []
    // a new chaos range applies from the next sketch
    if (ss.settings.chaosMin !== before.chaosMin || ss.settings.chaosMax !== before.chaosMax) buildPool()
    // a new time per sketch applies to the one showing now too
    if (ss.phase === 'showing' && ss.settings.interval !== before.interval) {
      const shownFor = before.interval * 1000 - (showUntil - performance.now())
      showUntil = performance.now() + Math.max(0, ss.settings.interval * 1000 - shownFor)
    }
    emitter.emit('render')
  })
}
