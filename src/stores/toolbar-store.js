// hydra@home: which toolbar buttons are shown, and whether the toolbar is
// collapsed (the » button at its right end slides the other buttons away).
// Saved per browser. Used by src/views/toolbar.js and the "toolbar" page of the
// settings panel (src/views/Settings.js).
//
// state.toolbar = { collapsed, hidden: { [buttonId]: true } }

const KEY = 'hydraHome.toolbar'

// Every button that can be hidden, in toolbar order. `id` matches the icon id
// in toolbar.js ("<id>-icon"). The gear (settings) and the » button always stay,
// so the toolbar can always be brought back.
export const TOOLBAR_BUTTONS = [
  { id: 'run', icon: 'fa-play-circle', label: 'run code' },
  { id: 'clear', icon: 'fa-trash', label: 'clear everything' },
  { id: 'add', icon: 'fa-puzzle-piece', label: 'load library or extension', hiddenByDefault: true },
  { id: 'shuffle', icon: 'fa-random', label: 'random sketch from your list' },
  { id: 'slideshow', icon: 'fa-images', label: 'slideshow' },
  { id: 'mutator', icon: 'fa-dice', label: 'make random change', hiddenByDefault: true },
  { id: 'share', icon: 'fa-upload', label: 'share to the gallery (only with a gallery server)' },
  { id: 'record', icon: 'fa-circle', label: 'record 30 s video' },
  { id: 'display', icon: 'fa-tv', label: 'display window (and its code button)' },
  { id: 'reference', icon: 'fa-book', label: 'function reference' },
  { id: 'info', icon: 'fa-question-circle', label: 'show info window', hiddenByDefault: true },
  // addedLater: toolbars saved before this button existed don't mention it, so
  // it takes its default there (see normalizeToolbar)
  { id: 'request', icon: 'fa-ticket-alt', label: 'send a request or bug report (GitHub issue)', hiddenByDefault: true, addedLater: true },
]

const defaultHidden = () => {
  const h = {}
  TOOLBAR_BUTTONS.forEach((b) => { if (b.hiddenByDefault) h[b.id] = true })
  return h
}

function load () {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {} } catch (e) {}
  return normalizeToolbar(saved)
}

// checks a toolbar setting (from localStorage or a settings file).
// Saved `hidden` maps list every button as true/false (serializeToolbar). Older
// saves only listed hidden buttons (true), so a missing button counts as shown,
// except buttons added later, which take their own default.
export function normalizeToolbar (saved) {
  if (!saved || typeof saved !== 'object') saved = {}
  const hidden = {}
  const src = saved.hidden && typeof saved.hidden === 'object' ? saved.hidden : defaultHidden()
  TOOLBAR_BUTTONS.forEach((b) => {
    const v = src[b.id]
    const hide = typeof v === 'boolean' ? v : (b.addedLater ? !!b.hiddenByDefault : false)
    if (hide) hidden[b.id] = true
  })
  return { collapsed: saved.collapsed === true, hidden }
}

// what goes to localStorage and settings files: every button, true or false
export function serializeToolbar (tb) {
  const hidden = {}
  TOOLBAR_BUTTONS.forEach((b) => { hidden[b.id] = !!(tb && tb.hidden && tb.hidden[b.id]) })
  return { collapsed: !!(tb && tb.collapsed), hidden }
}

export default function toolbarStore (state, emitter) {
  const tb = state.toolbar = load()

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(serializeToolbar(tb))) } catch (e) {}
    emitter.emit('render')
  }

  emitter.on('toolbar: toggle collapsed', () => {
    tb.collapsed = !tb.collapsed
    save()
  })

  // show (true) or hide (false) one button
  emitter.on('toolbar: show button', (id, show) => {
    if (!TOOLBAR_BUTTONS.some((b) => b.id === id)) return
    if (show) delete tb.hidden[id]
    else tb.hidden[id] = true
    save()
  })

  // replace everything (loading a settings file)
  emitter.on('toolbar: set', (settings) => {
    const t = normalizeToolbar(settings)
    tb.hidden = t.hidden
    tb.collapsed = t.collapsed
    save()
  })

  emitter.on('toolbar: reset', () => {
    tb.hidden = defaultHidden()
    tb.collapsed = false
    save()
  })
}
