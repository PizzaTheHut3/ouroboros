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

// checks a toolbar setting (from localStorage or a settings file)
export function normalizeToolbar (saved) {
  if (!saved || typeof saved !== 'object') saved = {}
  const hidden = {}
  const src = saved.hidden && typeof saved.hidden === 'object' ? saved.hidden : defaultHidden()
  TOOLBAR_BUTTONS.forEach((b) => { if (src[b.id] === true) hidden[b.id] = true })
  return { collapsed: saved.collapsed === true, hidden }
}

export default function toolbarStore (state, emitter) {
  const tb = state.toolbar = load()

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ collapsed: tb.collapsed, hidden: tb.hidden })) } catch (e) {}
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
