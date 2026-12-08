// hydra@home: tap tempo.
// Hold Ctrl+Shift and tap B in time with the music. After two taps the tempo is
// set live (window.bpm, so arrays and every() follow immediately) and the first
// `bpm = …` line in the editor is rewritten to match (or `bpm = N` is added at
// the top if there isn't one). Consecutive taps merge into one undo step.

const SHORTCUT_KEY = 'KeyB'      // with Ctrl+Shift (Cmd+Shift on a Mac)
const RESET_AFTER_MS = 2000      // a longer pause starts a new count
const MAX_TAPS = 8               // average over the last 8 taps (7 gaps)
const MIN_BPM = 20
const MAX_BPM = 400

// first line of the form `bpm = 120` / `window.bpm = 98.5` (anything may follow)
const BPM_LINE = /^(\s*(?:window\.)?bpm\s*=\s*)(\d+(?:\.\d+)?|\.\d+)/

export function bpmFromTaps (taps) {
  if (taps.length < 2) return null
  const avgGap = (taps[taps.length - 1] - taps[0]) / (taps.length - 1)
  const bpm = Math.round(60000 / avgGap)
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm))
}

// Rewrites the first bpm line, or inserts one at the top. Returns what it did.
export function writeBpmToEditor (cm, bpm) {
  if (!cm) return 'no editor'
  const lines = cm.lineCount()
  for (let i = 0; i < lines; i++) {
    const m = BPM_LINE.exec(cm.getLine(i))
    if (!m) continue
    if (Number(m[2]) === bpm) return 'unchanged'
    const from = { line: i, ch: m[1].length }
    const to = { line: i, ch: m[1].length + m[2].length }
    // origin starting with '+' lets CodeMirror merge quick successive taps into one undo step
    cm.replaceRange(String(bpm), from, to, '+taptempo')
    return 'updated'
  }
  cm.replaceRange(`bpm = ${bpm}\n`, { line: 0, ch: 0 }, { line: 0, ch: 0 }, '+taptempo')
  return 'inserted'
}

export function setupTapTempo ({ getEditor = () => window.cm, log = () => {} } = {}) {
  let taps = []

  const tap = (when) => {
    if (taps.length && when - taps[taps.length - 1] > RESET_AFTER_MS) taps = []
    taps.push(when)
    if (taps.length > MAX_TAPS) taps.shift()

    const bpm = bpmFromTaps(taps)
    if (bpm === null) {
      log('tap tempo: keep tapping (Ctrl+Shift+B)…')
      return
    }
    window.bpm = bpm
    writeBpmToEditor(getEditor(), bpm)
    log(`tap tempo: ${bpm} bpm (${taps.length} taps)`)
  }

  const onKeyDown = (e) => {
    if (e.code !== SHORTCUT_KEY || !e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey)) return
    // capture phase + stopPropagation: CodeMirror and other inputs never see it,
    // and the browser's own Ctrl+Shift+B (bookmarks bar) is suppressed
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return // holding the key down isn't tapping
    tap(e.timeStamp || performance.now())
  }

  window.addEventListener('keydown', onKeyDown, true)
  const api = { tap: (t = performance.now()) => tap(t), reset: () => { taps = [] } }
  window.hydraHomeTapTempo = api
  return api
}
