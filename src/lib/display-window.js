// hydra@home: display mode. A second window (public/display.html) shows the
// visuals full size, for a projector or second screen, while this window keeps
// the editor. The code can be shown or hidden on the display.
//
// - Nothing is rendered twice: after each Hydra frame, the canvas is copied into
//   the display window's canvas (same task, so the WebGL buffer is still valid).
// - Hydra runs with autoLoop off and is ticked from here instead, by whichever
//   window is visible: the display window's animation frames while it's on
//   screen, otherwise this window's. Chrome stops animation frames in a hidden or
//   fully covered window, so a full-screen display on the same monitor would
//   otherwise freeze everything.
// - While the display is open, Hydra renders at the display window's size; the
//   editor shows the same picture letterboxed (see display.css).
// - display.html attaches itself (window.opener.hydraHomeDisplay.attach), so it
//   reconnects when either window is reloaded.

import CodeMirror from 'codemirror-minified/lib/codemirror'
import 'codemirror-minified/mode/javascript/javascript'
import 'codemirror-minified/addon/runmode/runmode'
import { hydraMode } from './hydra-syntax.js'
import { loadSettings, applySettings } from './editor-settings.js'

const SHOW_CODE_KEY = 'hydraHome.displayShowCode'
const MAX_DT = 250 // ms; longer gaps (window hidden) don't jump time ahead
const DISPLAY_STALE_MS = 100 // display frames older than this: it's hidden, tick from here

export function setupDisplayWindow ({ hydra, getCodeMirror, onChange = () => {} }) {
  let win = null // the attached display window
  let canvas = null
  let ctx = null
  let codeEl = null
  let lastTick = performance.now()
  let lastDisplayFrame = -Infinity
  let frameCallbacks = []
  const frameHooks = new Set() // run after every frame (the recorder uses this)
  const frameStartHooks = new Set() // run just before every frame (the recorder's GPU timer)
  let codeDirty = true
  let hookedCm = null

  let showCode = true
  try { showCode = localStorage.getItem(SHOW_CODE_KEY) !== 'false' } catch (e) {}

  const isOpen = () => !!(win && !win.closed)

  // ---- frame driver ------------------------------------------------------

  const tick = () => {
    const now = performance.now()
    const dt = Math.min(Math.max(now - lastTick, 0), MAX_DT)
    lastTick = now
    frameStartHooks.forEach((fn) => { try { fn(now) } catch (e) { console.error(e) } })
    hydra.tick(dt)
    if (isOpen()) copyFrame()
    frameHooks.forEach((fn) => { try { fn(now) } catch (e) { console.error(e) } })
    const cbs = frameCallbacks
    frameCallbacks = []
    cbs.forEach((cb) => { try { cb(now) } catch (e) { console.error(e) } })
  }

  let lastRafTick = -Infinity // last frame driven by a window's animation frames

  // hydra@home: frame-rate cap (the recorder's adaptive frame rate, lib/adaptive-fps.js).
  // With a cap, Hydra draws only on the screen refreshes that keep it at or under
  // that rate (every 2nd refresh for 30 fps on a 60 Hz screen); time still follows
  // the clock, so motion keeps its speed. null = every refresh (normal).
  let frameCap = null
  const capAllows = (now) => !frameCap || now - lastTick >= 1000 / frameCap - 4 // 4 ms: refresh timing jitter

  const mainFrame = () => {
    requestAnimationFrame(mainFrame)
    if (win && win.closed) detach() // closed without a pagehide event
    // the display window is drawing frames: let it drive
    if (isOpen() && performance.now() - lastDisplayFrame < DISPLAY_STALE_MS) return
    lastRafTick = performance.now()
    if (capAllows(lastRafTick)) tick()
  }
  requestAnimationFrame(mainFrame)

  const displayFrame = (forWin) => () => {
    if (forWin !== win || forWin.closed) return
    forWin.requestAnimationFrame(displayFrame(forWin))
    lastDisplayFrame = performance.now()
    lastRafTick = lastDisplayFrame
    if (capAllows(lastDisplayFrame)) tick()
  }

  // Keep drawing while neither window gets animation frames. Chrome stops them for
  // a window that's minimized or covered. A worker's timer isn't throttled like
  // that, so while this is on (the recorder turns it on), it drives frames when no
  // window has drawn for a quarter of a second.
  // It must not add frames when frames are merely slow: then the GPU is the
  // bottleneck, and piling more work on it made the driver reset Hydra's WebGL
  // context (heavy patches at 1080x1920). So it only steps in when animation frames
  // have stopped, and waits for the GPU to finish each frame it sends.
  let keepAlive = null
  const keepRunning = (on) => {
    if (on && !keepAlive) {
      const src = 'let t = null; onmessage = (e) => { clearInterval(t); t = setInterval(() => postMessage(0), e.data) }'
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
      keepAlive = new Worker(url)
      URL.revokeObjectURL(url)
      const gl = hydra.regl._gl
      const px = new Uint8Array(4)
      keepAlive.onmessage = () => {
        if (performance.now() - lastRafTick < 250 || gl.isContextLost()) return
        tick()
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) // wait for the GPU
      }
      keepAlive.postMessage(1000 / 60)
    } else if (!on && keepAlive) {
      keepAlive.terminate()
      keepAlive = null
    }
  }

  // like requestAnimationFrame, but runs after the next Hydra frame, whichever
  // window drives it (used by the background shader loader)
  window.hydraHomeRequestFrame = (cb) => { frameCallbacks.push(cb) }

  // ---- picture -----------------------------------------------------------

  // hydra@home: lighter preview while recording. The display window then gets a
  // half-size copy (scaled up by CSS) on every 2nd frame, and its code overlay
  // waits until recording ends, leaving that GPU time to the recording.
  let lightPreview = false
  let previewCount = 0

  const copyFrame = () => {
    if (!ctx) return
    if (lightPreview && (previewCount++ % 2)) return
    const scale = lightPreview ? 0.5 : 1
    const w = Math.round(win.innerWidth * scale)
    const h = Math.round(win.innerHeight * scale)
    if (w <= 0 || h <= 0) return
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    try {
      const cw = hydra.canvas.width
      const ch = hydra.canvas.height
      if (Math.abs(cw / ch - w / h) < 0.01) {
        ctx.drawImage(hydra.canvas, 0, 0, w, h)
      } else {
        // a different shape (e.g. vertical while recording): letterbox, don't stretch
        const scale = Math.min(w / cw, h / ch)
        const dw = cw * scale
        const dh = ch * scale
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(hydra.canvas, (w - dw) / 2, (h - dh) / 2, dw, dh)
      }
    } catch (e) {}
    if (codeDirty && !lightPreview) renderCode()
  }

  // ---- code overlay ------------------------------------------------------

  const hookEditor = () => {
    const cm = getCodeMirror()
    if (!cm || cm === hookedCm) return cm
    hookedCm = cm
    cm.on('changes', () => { codeDirty = true })
    cm.on('cursorActivity', () => { codeDirty = true })
    return cm
  }

  // Draws the editor's text in the display window, highlighted the same way
  // (CodeMirror's own tokenizer, the editor's theme classes).
  const renderCode = () => {
    codeDirty = false
    const cm = hookEditor()
    if (!codeEl || !cm) return
    codeEl.style.display = showCode ? '' : 'none'
    if (!showCode) return
    const doc = win.document
    const frag = doc.createDocumentFragment()
    const lines = []
    let inner = null
    const newLine = () => {
      const pre = doc.createElement('pre')
      pre.className = 'CodeMirror-line'
      inner = doc.createElement('span')
      inner.setAttribute('role', 'presentation')
      pre.appendChild(inner)
      frag.appendChild(pre)
      lines.push(inner)
    }
    newLine()
    CodeMirror.runMode(cm.getValue(), hydraMode(), (text, style) => {
      if (text === '\n') { newLine(); return }
      if (style) {
        const s = doc.createElement('span')
        s.className = style.split(' ').map((c) => 'cm-' + c).join(' ')
        s.textContent = text
        inner.appendChild(s)
      } else {
        inner.appendChild(doc.createTextNode(text))
      }
    })
    lines.forEach((l) => { if (!l.firstChild) l.textContent = '​' })
    codeEl.textContent = ''
    codeEl.appendChild(frag)

    // keep the line being edited on screen when the code is taller than the display
    const cursorLine = codeEl.children[cm.getCursor().line]
    if (cursorLine) {
      const top = cursorLine.offsetTop
      const bottom = top + cursorLine.offsetHeight
      if (top < codeEl.scrollTop) codeEl.scrollTop = top
      else if (bottom > codeEl.scrollTop + codeEl.clientHeight) codeEl.scrollTop = bottom - codeEl.clientHeight
    }
  }

  // ---- window management -------------------------------------------------

  const attach = (w) => {
    if (!w || w.closed) return
    const wasOpen = isOpen()
    win = w
    canvas = w.document.getElementById('display-canvas')
    ctx = canvas ? canvas.getContext('2d') : null
    codeEl = w.document.getElementById('display-code')
    applySettings(loadSettings(), w.document) // highlighting colours + font (editor-settings.js)
    codeDirty = true
    w.addEventListener('pagehide', () => { if (win === w) detach() })
    w.addEventListener('resize', () => onChange('resize'))
    w.requestAnimationFrame(displayFrame(w))
    w.document.title = 'ouroboros display'
    onChange(wasOpen ? 'resize' : 'open')
  }

  // settings panel changes (src/views/Settings.js)
  window.addEventListener('hydrahome-settings', (e) => {
    if (!isOpen()) return
    applySettings(e.detail, win.document)
    codeDirty = true
  })

  const detach = () => {
    win = null
    canvas = ctx = codeEl = null
    lastDisplayFrame = -Infinity
    onChange('close')
  }

  const open = () => {
    if (isOpen()) { win.focus(); return }
    const w = Math.round(screen.availWidth / 2)
    const h = Math.round(w * 9 / 16)
    // display.html calls attach() once it has loaded
    const opened = window.open('/display.html', 'hydra-display', `popup,width=${w},height=${h}`)
    if (!opened) console.warn('[ouroboros] the display window was blocked by the browser')
  }

  const close = () => {
    const w = win
    detach()
    if (w && !w.closed) w.close()
  }

  const setShowCode = (value) => {
    showCode = !!value
    try { localStorage.setItem(SHOW_CODE_KEY, String(showCode)) } catch (e) {}
    codeDirty = true
    if (isOpen()) renderCode()
  }

  // display.html looks for this on its opener
  const api = {
    attach,
    open,
    close,
    isOpen,
    size: () => (isOpen() ? { width: win.innerWidth, height: win.innerHeight } : null),
    // fn(now) after every Hydra frame, in the same task (the WebGL picture is still valid)
    onFrame (fn) { frameHooks.add(fn); return () => frameHooks.delete(fn) },
    // fn(now) just before every Hydra frame
    onFrameStart (fn) { frameStartHooks.add(fn); return () => frameStartHooks.delete(fn) },
    // keep Hydra drawing even when no window gets animation frames (while recording)
    keepRunning,
    // the open display window, or null (the recorder records from it when it's visible)
    window: () => (isOpen() ? win : null),
    // draw at most this many frames a second (null = every screen refresh)
    setFrameCap (fps) { frameCap = fps || null },
    get frameCap () { return frameCap },
    // half-size, half-rate display copy and no code overlay updates (while recording)
    setLightPreview (on) {
      lightPreview = !!on
      previewCount = 0
      if (!on) codeDirty = true // catch up on code changes made while recording
    },
    get showCode () { return showCode },
    setShowCode
  }
  window.hydraHomeDisplay = api
  return api
}
