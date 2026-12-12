// hydra@home: settings panel. Opened from the toolbar (gear icon) via
// 'ui: toggle settings'. Pages:
//   editor     syntax highlighting on/off and colours, code font and size,
//              code position (padding), autocomplete (src/lib/editor-settings.js,
//              src/lib/autocomplete.js)
//   cursor     text cursor shape/colour/invert/outline/blink/line highlight
//              (src/lib/cursor-style.js, public/css/cursor.css) and the mouse pointer
//   slideshow  src/stores/slideshow-store.js, src/lib/slideshow-settings.js
//   toolbar    which toolbar buttons show (src/stores/toolbar-store.js)
//   media      the media folder for s0.initImage("name") / initVideo (src/lib/media-folder.js)
// The footer saves all of these to a file and loads them back (src/lib/settings-file.js).
// Settings are saved per browser and apply to the editor, its bottom line and the
// display window's code overlay. See CLAUDE.md changes 12, 14 and 15.

import Component from 'choo/component'
import {
  COLOR_KEYS, PRESETS, FONTS, DEFAULTS, MIN_SIZE, MAX_SIZE,
  loadSettings, saveSettings, applySettings,
  CURSOR_DEFAULTS, CURSOR_SWATCHES, CURSOR_WIDTH,
  MOUSE_DEFAULTS, MOUSE_SIZE, mouseCursorCss, normalizeSettings,
  PADDING_SIDES, PADDING_MAX, PADDING_PRESETS, clampPadding,
} from '../lib/editor-settings.js'
import { buildSettingsFile, saveSettingsFile, readSettingsFile } from '../lib/settings-file.js'
import { applyCursorToEditor } from '../lib/cursor-style.js'
import { setAutocomplete } from '../lib/autocomplete.js'
import { SLIDESHOW_LIMITS, SLIDESHOW_DEFAULTS, formatSeconds } from '../lib/slideshow-settings.js'
import { TOOLBAR_BUTTONS, serializeToolbar } from '../stores/toolbar-store.js'
import { mediaFolder } from '../lib/media-folder.js'

const TAB_KEY = 'hydraHome.settingsTab'

const el = (tag, className, text) => {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

const CUSTOM = '__custom__'

export default class Settings extends Component {
  constructor (id, state, emit) {
    super(id)
    this.state = state
    this.emit = emit
    this.settings = loadSettings()
    applySettings(this.settings)
    this.built = false
    this.isOpen = false
  }

  load () {
    this.build()
    this.sync(this.state)
    // cursor shape/blink/line highlight need the editor, which may load just after this
    const applyCursor = (tries = 0) => {
      if (window.cm) {
        applyCursorToEditor(window.cm, this.settings.cursor)
        setAutocomplete(window.cm, this.settings.autocomplete)
      } else if (tries < 50) setTimeout(() => applyCursor(tries + 1), 100)
    }
    applyCursor()
  }

  update (state) {
    this.sync(state)
    this.refreshSlideshow()
    this.refreshToolbar()
    return false // DOM is managed here, not re-rendered by choo
  }

  sync (state) {
    const open = !!state.showSettings
    if (open === this.isOpen) return
    this.isOpen = open
    this.panel.classList.toggle('open', open)
    this.panel.setAttribute('aria-hidden', String(!open))
    if (open) this.refreshControls()
  }

  createElement () {
    this.panel = el('div')
    this.panel.id = 'settings-panel'
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-label', 'settings')
    this.panel.setAttribute('aria-hidden', 'true')
    return this.panel
  }

  // ---- changes -----------------------------------------------------------

  change (fn, { fontChanged = false } = {}) {
    fn(this.settings)
    saveSettings(this.settings)
    applySettings(this.settings)
    window.dispatchEvent(new CustomEvent('hydrahome-settings', { detail: this.settings }))
    setAutocomplete(window.cm, this.settings.autocomplete)
    // CodeMirror measures characters; re-measure after a font change
    if (fontChanged && window.cm) {
      clearTimeout(this.refreshTimer)
      this.refreshTimer = setTimeout(() => window.cm.refresh(), 50)
    }
    this.refreshControls()
  }

  close () {
    if (this.state.showSettings) this.emit('ui: toggle settings')
  }

  // ---- building ----------------------------------------------------------

  build () {
    if (this.built) return
    this.built = true
    const p = this.panel

    p.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close() }
    })

    const header = el('div', 'set-header')
    header.appendChild(el('span', 'set-title', 'settings'))
    const close = el('button', 'set-close fas fa-times')
    close.type = 'button'
    close.title = 'close settings'
    close.setAttribute('aria-label', 'close settings')
    close.addEventListener('click', () => this.close())
    header.appendChild(close)
    p.appendChild(header)

    // pages: editor (highlighting, colours, font) and slideshow
    const tabs = el('div', 'set-tabs')
    tabs.setAttribute('role', 'tablist')
    p.appendChild(tabs)
    const body = el('div', 'set-body')
    p.appendChild(body)
    const slideBody = el('div', 'set-body')
    p.appendChild(slideBody)
    const toolbarBody = el('div', 'set-body')
    p.appendChild(toolbarBody)
    const cursorBody = el('div', 'set-body')
    p.appendChild(cursorBody)
    const mediaBody = el('div', 'set-body')
    p.appendChild(mediaBody)
    this.pages = { editor: body, cursor: cursorBody, slideshow: slideBody, toolbar: toolbarBody, media: mediaBody }
    this.tabButtons = {}
    Object.keys(this.pages).forEach((name) => {
      const b = el('button', 'set-tab', name)
      b.type = 'button'
      b.setAttribute('role', 'tab')
      b.addEventListener('click', () => this.showPage(name))
      tabs.appendChild(b)
      this.tabButtons[name] = b
    })
    this.buildSlideshowPage(slideBody)
    this.buildToolbarPage(toolbarBody)
    this.buildCursorPage(cursorBody)
    this.buildMediaPage(mediaBody)
    this.buildFileFooter(p)
    let tab = 'editor'
    try { tab = localStorage.getItem(TAB_KEY) || 'editor' } catch (e) {}
    this.showPage(this.pages[tab] ? tab : 'editor')

    // -- syntax highlighting
    body.appendChild(el('h2', 'set-heading', 'syntax highlighting'))

    this.hlSwitch = el('button', 'set-switch-row')
    this.hlSwitch.type = 'button'
    this.hlSwitch.setAttribute('role', 'switch')
    this.hlSwitch.appendChild(el('span', 'set-switch'))
    this.hlSwitchLabel = el('span', '', '')
    this.hlSwitch.appendChild(this.hlSwitchLabel)
    this.hlSwitch.addEventListener('click', () => this.change((s) => { s.highlight = !s.highlight }))
    body.appendChild(this.hlSwitch)

    const presetRow = el('label', 'set-row')
    presetRow.appendChild(el('span', 'set-label', 'colours'))
    this.presetSelect = el('select', 'set-select')
    Object.keys(PRESETS).forEach((name) => {
      const o = el('option', '', name)
      o.value = name
      this.presetSelect.appendChild(o)
    })
    const customOpt = el('option', '', 'custom')
    customOpt.value = CUSTOM
    customOpt.disabled = true
    this.presetSelect.appendChild(customOpt)
    this.presetSelect.addEventListener('change', () => {
      const name = this.presetSelect.value
      if (!PRESETS[name]) return
      this.change((s) => { s.preset = name; s.colors = { ...PRESETS[name] } })
    })
    presetRow.appendChild(this.presetSelect)
    body.appendChild(presetRow)

    this.colorList = el('div', 'set-colors')
    this.colorInputs = {}
    this.samples = {}
    COLOR_KEYS.forEach(({ key, label, sample }) => {
      const row = el('label', 'set-color')
      const input = el('input', 'set-color-input')
      input.type = 'color'
      input.addEventListener('input', () => this.change((s) => {
        s.colors[key] = input.value
        s.preset = matchingPreset(s.colors)
      }))
      row.appendChild(input)
      row.appendChild(el('span', 'set-color-name', label))
      const sampleEl = el('code', 'set-sample', sample)
      row.appendChild(sampleEl)
      this.colorInputs[key] = input
      this.samples[key] = sampleEl
      this.colorList.appendChild(row)
    })
    body.appendChild(this.colorList)

    // -- font
    body.appendChild(el('h2', 'set-heading', 'font'))

    const fontRow = el('label', 'set-row')
    fontRow.appendChild(el('span', 'set-label', 'font'))
    this.fontSelect = el('select', 'set-select')
    ;['monospace', 'other'].forEach((group) => {
      const og = el('optgroup')
      og.label = group === 'monospace' ? 'monospace (best for code)' : 'other'
      FONTS.filter((f) => f.group === group).forEach((f) => {
        const o = el('option', '', f.label)
        o.value = f.value
        o.style.fontFamily = f.value
        og.appendChild(o)
      })
      this.fontSelect.appendChild(og)
    })
    const customFont = el('option', '', 'another installed font…')
    customFont.value = CUSTOM
    this.fontSelect.appendChild(customFont)
    this.fontSelect.addEventListener('change', () => {
      const v = this.fontSelect.value
      if (v === CUSTOM) {
        this.customFontRow.hidden = false
        this.customFontInput.focus()
        if (this.customFontInput.value.trim()) this.applyCustomFont()
        return
      }
      this.change((s) => { s.font = v }, { fontChanged: true })
    })
    fontRow.appendChild(this.fontSelect)
    body.appendChild(fontRow)

    this.customFontRow = el('label', 'set-row')
    this.customFontRow.appendChild(el('span', 'set-label', 'name'))
    this.customFontInput = el('input', 'set-text')
    this.customFontInput.type = 'text'
    this.customFontInput.placeholder = 'e.g. Fira Code'
    this.customFontInput.spellcheck = false
    this.customFontInput.addEventListener('input', () => this.applyCustomFont())
    this.customFontRow.appendChild(this.customFontInput)
    this.customFontRow.hidden = true
    body.appendChild(this.customFontRow)

    const sizeRow = el('label', 'set-row')
    sizeRow.appendChild(el('span', 'set-label', 'size'))
    this.sizeInput = el('input', 'set-range')
    this.sizeInput.type = 'range'
    this.sizeInput.min = MIN_SIZE
    this.sizeInput.max = MAX_SIZE
    this.sizeInput.step = 1
    this.sizeInput.addEventListener('input', () => this.change((s) => { s.fontSize = Number(this.sizeInput.value) }, { fontChanged: true }))
    sizeRow.appendChild(this.sizeInput)
    this.sizeValue = el('span', 'set-size-value')
    sizeRow.appendChild(this.sizeValue)
    body.appendChild(sizeRow)

    // -- code position (padding); replaces the old "wrap lines halfway" switch
    this.buildPaddingSection(body)

    // -- autocomplete (src/lib/autocomplete.js)
    this.acSwitch = el('button', 'set-switch-row set-switch-block')
    this.acSwitch.type = 'button'
    this.acSwitch.setAttribute('role', 'switch')
    this.acSwitch.appendChild(el('span', 'set-switch'))
    this.acSwitch.appendChild(el('span', '', 'autocomplete: suggest Hydra names while typing'))
    this.acSwitch.addEventListener('click', () => this.change((s) => { s.autocomplete = !s.autocomplete }))
    body.appendChild(this.acSwitch)

    // -- reset
    const reset = el('button', 'set-button', 'reset everything')
    reset.type = 'button'
    reset.addEventListener('click', () => this.change((s) => {
      // the cursor page has its own reset
      Object.assign(s, DEFAULTS, { colors: { ...DEFAULTS.colors }, padding: { ...DEFAULTS.padding }, cursor: s.cursor, mouse: s.mouse })
    }, { fontChanged: true }))
    body.appendChild(reset)

    this.refreshControls()
  }

  showPage (name) {
    Object.entries(this.pages).forEach(([n, page]) => {
      page.hidden = n !== name
      this.tabButtons[n].classList.toggle('on', n === name)
      this.tabButtons[n].setAttribute('aria-selected', String(n === name))
    })
    try { localStorage.setItem(TAB_KEY, name) } catch (e) {}
  }

  // ---- slideshow page ----------------------------------------------------
  // Values live in state.slideshow.settings (src/stores/slideshow-store.js);
  // changes go back through 'slideshow: settings'.

  buildSlideshowPage (body) {
    const ss = () => this.state.slideshow
    const set = (changes) => this.emit('slideshow: settings', changes)

    body.appendChild(el('h2', 'set-heading', 'slideshow'))
    body.appendChild(el('p', 'set-note', 'Plays random sketches from your shuffle list, one after another. Esc or the slideshow button stops it.'))

    const buttons = el('div', 'set-row')
    this.ssStart = el('button', 'set-button set-button-main')
    this.ssStart.type = 'button'
    this.ssStart.addEventListener('click', () => this.emit('slideshow: toggle'))
    buttons.appendChild(this.ssStart)
    this.ssNext = el('button', 'set-button', 'next sketch')
    this.ssNext.type = 'button'
    this.ssNext.addEventListener('click', () => this.emit('slideshow: next'))
    buttons.appendChild(this.ssNext)
    body.appendChild(buttons)
    this.ssStatus = el('p', 'set-status', '')
    this.ssStatus.setAttribute('aria-live', 'polite')
    body.appendChild(this.ssStatus)

    // chaos range: two handles on one track (1 calm … 10 most chaotic)
    body.appendChild(el('h2', 'set-heading', 'chaos'))
    const chaosRow = el('div', 'set-chaos')
    const track = el('div', 'set-dual')
    const fill = el('div', 'set-dual-fill')
    track.appendChild(fill)
    const mk = (label) => {
      const r = el('input', 'set-dual-input')
      r.type = 'range'
      r.min = SLIDESHOW_LIMITS.chaos.min
      r.max = SLIDESHOW_LIMITS.chaos.max
      r.step = 1
      r.setAttribute('aria-label', label)
      track.appendChild(r)
      return r
    }
    const lo = mk('least chaotic')
    const hi = mk('most chaotic')
    const onInput = (moved) => {
      let a = Number(lo.value)
      let b = Number(hi.value)
      if (a > b) { if (moved === lo) b = a; else a = b }
      lo.value = a
      hi.value = b
      set({ chaosMin: a, chaosMax: b })
    }
    lo.addEventListener('input', () => onInput(lo))
    hi.addEventListener('input', () => onInput(hi))
    chaosRow.appendChild(track)
    const ends = el('div', 'set-dual-ends')
    ends.appendChild(el('span', '', '1 calm'))
    ends.appendChild(el('span', '', '10 chaotic'))
    chaosRow.appendChild(ends)
    this.ssChaosValue = el('p', 'set-status', '')
    chaosRow.appendChild(this.ssChaosValue)
    body.appendChild(chaosRow)
    this.ssChaos = { lo, hi, fill }

    // ratings of the sketches, to show how many are in the range
    this.ssRatings = null
    fetch('my-sketches.json', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { this.ssRatings = (d.sketches || []).map((s) => s.chaos); this.refreshSlideshow() })
      .catch(() => {})

    body.appendChild(el('h2', 'set-heading', 'timing'))
    const range = (label, key, fmt) => {
      const row = el('label', 'set-row')
      row.appendChild(el('span', 'set-label set-label-wide', label))
      const input = el('input', 'set-range')
      input.type = 'range'
      const lim = SLIDESHOW_LIMITS[key]
      input.min = lim.min
      input.max = lim.max
      input.step = lim.step
      const value = el('span', 'set-size-value set-value-wide')
      input.addEventListener('input', () => {
        value.textContent = fmt(Number(input.value))
        set({ [key]: Number(input.value) })
      })
      row.appendChild(input)
      row.appendChild(value)
      body.appendChild(row)
      return { input, value, key, fmt }
    }
    this.ssRanges = [
      range('time per sketch', 'interval', formatSeconds),
      range('skip slow loads after', 'skipAfter', formatSeconds),
    ]

    body.appendChild(el('h2', 'set-heading', 'options'))
    const toggle = (key, label) => {
      const b = el('button', 'set-switch-row set-switch-block')
      b.type = 'button'
      b.setAttribute('role', 'switch')
      b.appendChild(el('span', 'set-switch'))
      b.appendChild(el('span', '', label))
      b.addEventListener('click', () => set({ [key]: !ss().settings[key] }))
      body.appendChild(b)
      return { b, key }
    }
    this.ssToggles = [
      toggle('noRepeat', 'show every sketch once before repeating'),
      toggle('hideCode', 'hide the code while playing'),
      toggle('stopOnType', 'stop when I type in the editor'),
      toggle('showProgress', 'progress bar at the top'),
    ]

    const reset = el('button', 'set-button', 'reset slideshow settings')
    reset.type = 'button'
    reset.addEventListener('click', () => set({ ...SLIDESHOW_DEFAULTS }))
    body.appendChild(reset)

    this.refreshSlideshow()
  }

  refreshSlideshow () {
    const ss = this.state.slideshow
    if (!this.ssStart || !ss) return
    const s = ss.settings
    this.ssStart.textContent = ss.playing ? 'stop slideshow' : 'start slideshow'
    this.ssStart.classList.toggle('on', ss.playing)
    this.ssNext.disabled = !ss.playing
    this.ssStatus.textContent = ss.playing
      ? `playing: ${ss.shown} shown${ss.skipped ? `, ${ss.skipped} skipped` : ''}${ss.phase === 'loading' ? ' (loading the next one…)' : ''}`
      : 'stopped'
    this.ssRanges.forEach(({ input, value, key, fmt }) => {
      if (document.activeElement !== input) input.value = s[key]
      value.textContent = fmt(s[key])
    })
    this.ssToggles.forEach(({ b, key }) => {
      b.classList.toggle('on', s[key])
      b.setAttribute('aria-checked', String(s[key]))
    })
    const { lo, hi, fill } = this.ssChaos
    if (document.activeElement !== lo) lo.value = s.chaosMin
    if (document.activeElement !== hi) hi.value = s.chaosMax
    const span = SLIDESHOW_LIMITS.chaos.max - SLIDESHOW_LIMITS.chaos.min
    fill.style.left = ((s.chaosMin - 1) / span * 100) + '%'
    fill.style.right = ((10 - s.chaosMax) / span * 100) + '%'
    const range = s.chaosMin === s.chaosMax ? `level ${s.chaosMin}` : `levels ${s.chaosMin} to ${s.chaosMax}`
    let count = ''
    if (this.ssRatings) {
      const n = this.ssRatings.filter((c) => typeof c !== 'number' || (c >= s.chaosMin && c <= s.chaosMax)).length
      count = `: ${n} of ${this.ssRatings.length} sketches`
    }
    this.ssChaosValue.textContent = range + count
  }

  // ---- media page --------------------------------------------------------
  // The folder of images, GIFs and videos that s0.initImage("name") / s0.initVideo("name") read.

  buildMediaPage (body) {
    body.appendChild(el('h2', 'set-heading', 'media folder'))
    const note = el('p', 'set-note')
    note.innerHTML = 'Choose a folder of images, GIFs and videos, then use them by file name (the extension is optional):' +
      '<br><code>s0.initImage("cat")</code> <code>s0.initVideo("clip")</code> <code>src(s0).out()</code>' +
      '<br>GIFs and animated WebP play. Subfolders work too (<code>"loops/rain"</code>). Click a file to copy its line.'
    body.appendChild(note)
    this.mdStatus = el('p', 'set-note set-media-status')
    body.appendChild(this.mdStatus)

    const row = el('div', 'set-row set-media-buttons')
    const button = (text, fn) => {
      const b = el('button', 'set-button', text)
      b.type = 'button'
      b.addEventListener('click', async () => {
        b.disabled = true
        try { await fn() } catch (e) { this.mdError = String(e && e.message ? e.message : e) }
        b.disabled = false
        this.refreshMedia()
      })
      row.appendChild(b)
      return b
    }
    this.mdPick = button('choose folder', () => { this.mdError = null; return mediaFolder.pick() })
    this.mdReconnect = button('reconnect', () => mediaFolder.reconnect())
    this.mdRescan = button('rescan', () => mediaFolder.rescan())
    this.mdForget = button('forget', () => mediaFolder.forget())
    body.appendChild(row)

    this.mdFilter = el('input', 'set-text set-media-filter')
    this.mdFilter.type = 'search'
    this.mdFilter.placeholder = 'filter files'
    this.mdFilter.addEventListener('input', () => this.refreshMedia())
    body.appendChild(this.mdFilter)
    this.mdList = el('div', 'set-media-list')
    body.appendChild(this.mdList)

    mediaFolder.onChange(() => this.refreshMedia())
    mediaFolder.ready()
    this.refreshMedia()
  }

  refreshMedia () {
    if (!this.mdList) return
    const st = mediaFolder.status
    const has = !!st.folderName
    let text
    if (!has) {
      text = st.supported
        ? 'No folder chosen.'
        : 'No folder chosen. This browser can\'t remember folders, so you\'ll pick it again after each reload (Chrome or Edge can).'
    } else if (st.permission === 'prompt' || st.permission === 'denied') {
      text = `"${st.folderName}": the browser needs your OK to read it again. Click reconnect (running a sketch that uses it also asks).`
    } else if (st.scanning) {
      text = `"${st.folderName}": reading…`
    } else {
      const n = { image: 0, gif: 0, video: 0 }
      st.files.forEach((f) => { n[f.kind]++ })
      const count = (k, one, many) => `${n[k]} ${n[k] === 1 ? one : many}`
      const mb = st.memoryBytes / 1048576
      text = `"${st.folderName}": ${count('image', 'image', 'images')}, ${count('gif', 'GIF', 'GIFs')}, ${count('video', 'video', 'videos')}` +
        (st.permission === 'session' ? ' (until reload)' : '') +
        (st.memoryBytes ? ` · loaded now: ${mb < 1 ? '<1' : Math.round(mb)} MB` : '')
    }
    const err = this.mdError || st.error
    this.mdStatus.textContent = text + (err ? ' · ' + err : '')
    this.mdStatus.classList.toggle('set-error', !!err)
    this.mdPick.textContent = has ? 'change folder' : 'choose folder'
    this.mdReconnect.hidden = !(has && (st.permission === 'prompt' || st.permission === 'denied'))
    this.mdRescan.hidden = !has || !this.mdReconnect.hidden
    this.mdForget.hidden = !has
    this.mdFilter.hidden = st.files.length < 8

    const q = this.mdFilter.value.trim().toLowerCase()
    const files = st.files.filter((f) => !q || f.path.toLowerCase().includes(q))
    const key = files.map((f) => f.path).join('\n')
    if (key === this.mdListKey) return
    this.mdListKey = key
    this.mdList.textContent = ''
    const shown = files.slice(0, 400)
    shown.forEach((f) => {
      const b = el('button', 'set-media-file')
      b.type = 'button'
      const line = `s0.${f.kind === 'video' ? 'initVideo' : 'initImage'}(${JSON.stringify(f.code)})`
      b.title = line + '  (click to copy)'
      b.appendChild(el('span', 'set-media-kind', f.kind === 'gif' ? 'gif' : f.kind === 'video' ? 'vid' : 'img'))
      b.appendChild(el('span', 'set-media-path', f.path))
      b.addEventListener('click', () => {
        const done = () => {
          b.classList.add('copied')
          setTimeout(() => b.classList.remove('copied'), 900)
        }
        if (navigator.clipboard) navigator.clipboard.writeText(line).then(done, () => {})
      })
      this.mdList.appendChild(b)
    })
    if (files.length > shown.length) this.mdList.appendChild(el('p', 'set-note', `…and ${files.length - shown.length} more (use the filter)`))
  }

  // ---- toolbar page ------------------------------------------------------
  // Which toolbar buttons are shown (state.toolbar, src/stores/toolbar-store.js).

  buildToolbarPage (body) {
    body.appendChild(el('h2', 'set-heading', 'toolbar buttons'))
    body.appendChild(el('p', 'set-note', 'Choose which buttons appear in the toolbar. The settings gear and the » button (which slides the toolbar away and back) always stay.'))
    this.tbToggles = TOOLBAR_BUTTONS.map(({ id, icon, label }) => {
      const b = el('button', 'set-switch-row set-switch-block set-tb-row')
      b.type = 'button'
      b.setAttribute('role', 'switch')
      b.appendChild(el('span', 'set-switch'))
      const i = el('i', 'fas set-tb-icon ' + icon)
      i.setAttribute('aria-hidden', 'true')
      b.appendChild(i)
      b.appendChild(el('span', '', label))
      b.addEventListener('click', () => {
        const tb = this.state.toolbar
        this.emit('toolbar: show button', id, !!tb.hidden[id])
      })
      body.appendChild(b)
      return { b, id }
    })
    const reset = el('button', 'set-button', 'reset toolbar')
    reset.type = 'button'
    reset.addEventListener('click', () => this.emit('toolbar: reset'))
    body.appendChild(reset)
    this.refreshToolbar()
  }

  refreshToolbar () {
    const tb = this.state.toolbar
    if (!this.tbToggles || !tb) return
    this.tbToggles.forEach(({ b, id }) => {
      const on = !tb.hidden[id]
      b.classList.toggle('on', on)
      b.setAttribute('aria-checked', String(on))
    })
  }

  applyCustomFont () {
    const name = this.customFontInput.value.trim().replace(/["\\;{}]/g, '')
    if (!name) return
    this.change((s) => { s.font = `"${name}", monospace` }, { fontChanged: true })
  }

  // Puts the current settings into the controls.
  refreshControls () {
    if (!this.built) return
    const s = this.settings
    this.hlSwitch.classList.toggle('on', s.highlight)
    this.hlSwitch.setAttribute('aria-checked', String(s.highlight))
    this.hlSwitchLabel.textContent = s.highlight ? 'on' : 'off'
    this.colorList.classList.toggle('dimmed', !s.highlight)

    this.presetSelect.value = PRESETS[s.preset] ? s.preset : CUSTOM
    COLOR_KEYS.forEach(({ key }) => {
      if (this.colorInputs[key].value !== s.colors[key]) this.colorInputs[key].value = s.colors[key]
      this.samples[key].style.color = s.highlight ? s.colors[key] : s.colors.text
    })

    const known = FONTS.some((f) => f.value === s.font)
    if (known) {
      this.fontSelect.value = s.font
      if (document.activeElement !== this.customFontInput) this.customFontRow.hidden = true
    } else {
      this.fontSelect.value = CUSTOM
      this.customFontRow.hidden = false
      if (document.activeElement !== this.customFontInput) {
        this.customFontInput.value = s.font.replace(/^"([^"]*)".*$/, '$1')
      }
    }
    this.sizeInput.value = s.fontSize
    this.sizeValue.textContent = s.fontSize + 'px'
    this.refreshPadding()
    this.acSwitch.classList.toggle('on', s.autocomplete)
    this.acSwitch.setAttribute('aria-checked', String(s.autocomplete))
    this.refreshCursor()
    this.refreshMouse()
  }

  // ---- code position (padding) -------------------------------------------
  // Space between the screen's edges and the code, in % of the screen
  // (src/lib/editor-settings.js, public/css/syntax.css). A small picture of the
  // screen shows where the code box sits.

  buildPaddingSection (body) {
    body.appendChild(el('h2', 'set-heading', 'code position'))
    body.appendChild(el('p', 'set-note', 'Space between the edges of the screen and the code. Long lines wrap at the right edge of the code box.'))

    // the little screen: the dark box is the screen, the lit box is the code
    this.padPreview = el('div', 'set-pad-preview')
    this.padPreview.setAttribute('aria-hidden', 'true')
    this.padBox = el('div', 'set-pad-box')
    ;['osc(10).rotate()', '  .kaleid(4)', '  .out()'].forEach((t) => this.padBox.appendChild(el('div', 'set-pad-line', t)))
    this.padPreview.appendChild(this.padBox)
    body.appendChild(this.padPreview)

    const presets = el('div', 'set-row set-pad-presets')
    this.padPresetButtons = PADDING_PRESETS.map(({ label, value }) => {
      const b = el('button', 'set-button set-pad-preset', label)
      b.type = 'button'
      b.addEventListener('click', () => this.change((s) => { s.padding = { ...value } }, { fontChanged: true }))
      presets.appendChild(b)
      return { b, value }
    })
    body.appendChild(presets)

    this.padInputs = {}
    this.padValues = {}
    PADDING_SIDES.forEach((side) => {
      const row = el('label', 'set-row')
      row.appendChild(el('span', 'set-label', side))
      const input = el('input', 'set-range')
      input.type = 'range'
      input.min = 0
      input.max = PADDING_MAX
      input.step = 1
      // fontChanged: CodeMirror has to re-measure after its box changes size
      input.addEventListener('input', () => this.change((s) => {
        s.padding = clampPadding({ ...s.padding, [side]: Number(input.value) }, side)
      }, { fontChanged: true }))
      row.appendChild(input)
      const value = el('span', 'set-size-value')
      row.appendChild(value)
      this.padInputs[side] = input
      this.padValues[side] = value
      body.appendChild(row)
    })
  }

  refreshPadding () {
    const p = this.settings.padding
    PADDING_SIDES.forEach((side) => {
      if (String(this.padInputs[side].value) !== String(p[side])) this.padInputs[side].value = p[side]
      this.padValues[side].textContent = p[side] + '%'
    })
    // same shape as this window (the editor's screen)
    if (window.innerWidth > 0 && window.innerHeight > 0) this.padPreview.style.aspectRatio = `${window.innerWidth} / ${window.innerHeight}`
    Object.assign(this.padBox.style, {
      top: p.top + '%', right: p.right + '%', bottom: p.bottom + '%', left: p.left + '%',
    })
    this.padPresetButtons.forEach(({ b, value }) => {
      b.classList.toggle('on', PADDING_SIDES.every((k) => value[k] === p[k]))
    })
  }

  // ---- cursor page -------------------------------------------------------
  // Ways to make the cursor easier to see on a busy picture. The editor's real
  // cursor is hidden while the panel has focus, so the page has its own preview.

  changeCursor (patch) {
    this.change((s) => { s.cursor = { ...s.cursor, ...patch } })
    applyCursorToEditor(window.cm, this.settings.cursor)
  }

  buildCursorPage (body) {
    body.appendChild(el('h2', 'set-heading', 'cursor'))
    body.appendChild(el('p', 'set-note', 'Make the cursor easier to see on a busy picture. The preview shows it over a busy background.'))

    // preview: a line of code over a busy background, with a cursor on one character
    const preview = el('div', 'cur-preview')
    preview.setAttribute('aria-hidden', 'true')
    const line = el('div', 'cur-preview-line')
    line.appendChild(document.createTextNode('osc('))
    const ch = el('span', 'cur-preview-char', '1')
    this.curPreviewCursor = el('span', 'cur-preview-cursor')
    ch.appendChild(this.curPreviewCursor)
    line.appendChild(ch)
    line.appendChild(document.createTextNode('0, .1, 1).out()'))
    preview.appendChild(el('div', 'cur-preview-line', 'noise(3).rotate()'))
    preview.appendChild(line)
    preview.appendChild(el('div', 'cur-preview-line', 'render(o0)'))
    this.curPreviewLine = line
    body.appendChild(preview)

    // segmented choice (shape, outline)
    const segmented = (label, key, options) => {
      const row = el('div', 'set-row')
      row.appendChild(el('span', 'set-label', label))
      const group = el('div', 'set-seg')
      group.setAttribute('role', 'radiogroup')
      group.setAttribute('aria-label', label)
      const buttons = options.map(([value, text]) => {
        const b = el('button', 'set-seg-btn', text)
        b.type = 'button'
        b.setAttribute('role', 'radio')
        b.addEventListener('click', () => this.changeCursor({ [key]: value }))
        group.appendChild(b)
        return { b, value }
      })
      row.appendChild(group)
      body.appendChild(row)
      return { key, buttons }
    }
    const toggle = (key, label) => {
      const b = el('button', 'set-switch-row set-switch-block')
      b.type = 'button'
      b.setAttribute('role', 'switch')
      b.appendChild(el('span', 'set-switch'))
      b.appendChild(el('span', '', label))
      b.addEventListener('click', () => this.changeCursor({ [key]: !this.settings.cursor[key] }))
      body.appendChild(b)
      return { b, key }
    }

    this.curSegs = [segmented('shape', 'style', [['line', 'line'], ['block', 'block'], ['underline', 'underline']])]

    this.curWidthRow = el('label', 'set-row')
    this.curWidthRow.appendChild(el('span', 'set-label', 'thickness'))
    this.curWidth = el('input', 'set-range')
    this.curWidth.type = 'range'
    this.curWidth.min = CURSOR_WIDTH.min
    this.curWidth.max = CURSOR_WIDTH.max
    this.curWidth.step = 1
    this.curWidth.addEventListener('input', () => this.changeCursor({ width: Number(this.curWidth.value) }))
    this.curWidthRow.appendChild(this.curWidth)
    this.curWidthValue = el('span', 'set-size-value')
    this.curWidthRow.appendChild(this.curWidthValue)
    body.appendChild(this.curWidthRow)

    this.curColorRow = el('div', 'set-row')
    this.curColorRow.appendChild(el('span', 'set-label', 'colour'))
    const swatches = el('div', 'set-swatches')
    this.curSwatches = CURSOR_SWATCHES.map((c) => {
      const b = el('button', 'set-swatch')
      b.type = 'button'
      b.style.background = c
      b.title = c
      b.setAttribute('aria-label', 'cursor colour ' + c)
      b.addEventListener('click', () => this.changeCursor({ color: c }))
      swatches.appendChild(b)
      return { b, c }
    })
    this.curColor = el('input', 'set-color-input')
    this.curColor.type = 'color'
    this.curColor.title = 'any colour'
    this.curColor.setAttribute('aria-label', 'any cursor colour')
    this.curColor.addEventListener('input', () => this.changeCursor({ color: this.curColor.value }))
    swatches.appendChild(this.curColor)
    this.curColorRow.appendChild(swatches)
    body.appendChild(this.curColorRow)

    this.curToggles = [toggle('invert', 'invert the colours under the cursor (shows on any background)')]
    this.curSegs.push(segmented('outline', 'outline', [['none', 'none'], ['dark', 'dark edge'], ['glow', 'glow']]))
    this.curToggles.push(toggle('blink', 'blink'))
    this.curToggles.push(toggle('lineHighlight', 'highlight the line the cursor is on'))

    const reset = el('button', 'set-button', 'reset cursor')
    reset.type = 'button'
    reset.addEventListener('click', () => this.changeCursor({ ...CURSOR_DEFAULTS }))
    body.appendChild(reset)

    this.buildMouseSection(body)
  }

  // ---- save / load all settings (footer, on every page) ------------------

  buildFileFooter (panel) {
    const foot = el('div', 'set-footer')
    const row = el('div', 'set-footer-row')
    const save = el('button', 'set-button', 'save settings to a file…')
    save.type = 'button'
    save.addEventListener('click', () => this.saveToFile())
    const load = el('button', 'set-button', 'load settings from a file…')
    load.type = 'button'
    this.fileInput = el('input')
    this.fileInput.type = 'file'
    this.fileInput.accept = '.json,application/json'
    this.fileInput.hidden = true
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files && this.fileInput.files[0]
      this.fileInput.value = ''
      if (f) this.loadFromFile(f)
    })
    load.addEventListener('click', () => this.fileInput.click())
    row.appendChild(save)
    row.appendChild(load)
    foot.appendChild(row)
    foot.appendChild(this.fileInput)
    this.fileStatus = el('p', 'set-status set-file-status', '')
    this.fileStatus.setAttribute('aria-live', 'polite')
    foot.appendChild(this.fileStatus)
    // Ouroboros: on the online copy (GitHub Pages), offer the ready-to-run download (Ouroboros.zip, built beside
    // index.html by .github/workflows/pages.yml). Not shown in the local or downloaded copies.
    if (/\.github\.io$/i.test(location.hostname)) {
      const dl = el('a', 'set-download', 'download Ouroboros to run without the internet (zip, nothing to install)')
      dl.href = 'Ouroboros.zip'
      dl.setAttribute('download', '')
      foot.appendChild(dl)
    }
    panel.appendChild(foot)
  }

  setFileStatus (text, isError = false) {
    this.fileStatus.textContent = text
    this.fileStatus.classList.toggle('error', isError)
  }

  async saveToFile () {
    const tb = this.state.toolbar
    const data = buildSettingsFile({
      editor: this.settings,
      slideshow: this.state.slideshow && this.state.slideshow.settings,
      toolbar: serializeToolbar(tb),
    })
    try {
      const how = await saveSettingsFile(data)
      if (how === 'saved') this.setFileStatus('settings saved')
      else if (how === 'downloaded') this.setFileStatus('settings saved to your Downloads folder')
      else this.setFileStatus('')
    } catch (e) {
      this.setFileStatus('could not save: ' + (e && e.message || e), true)
    }
  }

  async loadFromFile (file) {
    let data
    try {
      data = await readSettingsFile(file)
    } catch (e) {
      this.setFileStatus(e.message, true)
      return
    }
    if (data.editor) {
      const loaded = normalizeSettings(data.editor)
      this.change((s) => { Object.assign(s, loaded) }, { fontChanged: true })
      applyCursorToEditor(window.cm, this.settings.cursor)
    }
    if (data.slideshow) this.emit('slideshow: settings', data.slideshow)
    if (data.toolbar) this.emit('toolbar: set', data.toolbar)
    const when = data.saved ? new Date(data.saved) : null
    const date = when && !isNaN(when) ? ` (saved ${when.toLocaleDateString()})` : ''
    this.setFileStatus(`loaded ${file.name}${date}`)
  }

  // ---- mouse pointer (also on the cursor page) ---------------------------

  changeMouse (patch) {
    this.change((s) => { s.mouse = { ...s.mouse, ...patch } })
  }

  buildMouseSection (body) {
    body.appendChild(el('h2', 'set-heading', 'mouse pointer'))
    body.appendChild(el('p', 'set-note', 'A bigger pointer with a dark outline, over the picture and the code. Buttons keep their usual pointer.'))

    // preview: the pointer drawn over a busy background (hovering it shows it too)
    const preview = el('div', 'cur-preview mouse-preview')
    this.mousePreviewImg = el('img', 'mouse-preview-img')
    this.mousePreviewImg.alt = ''
    preview.appendChild(this.mousePreviewImg)
    this.mousePreviewNote = el('span', 'mouse-preview-note', '')
    preview.appendChild(this.mousePreviewNote)
    body.appendChild(preview)

    const row = el('div', 'set-row')
    row.appendChild(el('span', 'set-label', 'pointer'))
    const group = el('div', 'set-seg')
    group.setAttribute('role', 'radiogroup')
    group.setAttribute('aria-label', 'mouse pointer')
    this.mouseSeg = [['system', 'normal'], ['arrow', 'arrow'], ['crosshair', 'cross'], ['ring', 'ring'], ['dot', 'dot']].map(([value, text]) => {
      const b = el('button', 'set-seg-btn', text)
      b.type = 'button'
      b.setAttribute('role', 'radio')
      b.addEventListener('click', () => this.changeMouse({ style: value }))
      group.appendChild(b)
      return { b, value }
    })
    row.appendChild(group)
    body.appendChild(row)

    this.mouseSizeRow = el('label', 'set-row')
    this.mouseSizeRow.appendChild(el('span', 'set-label', 'size'))
    this.mouseSize = el('input', 'set-range')
    this.mouseSize.type = 'range'
    this.mouseSize.min = MOUSE_SIZE.min
    this.mouseSize.max = MOUSE_SIZE.max
    this.mouseSize.step = MOUSE_SIZE.step
    this.mouseSize.addEventListener('input', () => this.changeMouse({ size: Number(this.mouseSize.value) }))
    this.mouseSizeRow.appendChild(this.mouseSize)
    this.mouseSizeValue = el('span', 'set-size-value')
    this.mouseSizeRow.appendChild(this.mouseSizeValue)
    body.appendChild(this.mouseSizeRow)

    this.mouseColorRow = el('div', 'set-row')
    this.mouseColorRow.appendChild(el('span', 'set-label', 'colour'))
    const swatches = el('div', 'set-swatches')
    this.mouseSwatches = CURSOR_SWATCHES.map((c) => {
      const b = el('button', 'set-swatch')
      b.type = 'button'
      b.style.background = c
      b.title = c
      b.setAttribute('aria-label', 'pointer colour ' + c)
      b.addEventListener('click', () => this.changeMouse({ color: c }))
      swatches.appendChild(b)
      return { b, c }
    })
    this.mouseColor = el('input', 'set-color-input')
    this.mouseColor.type = 'color'
    this.mouseColor.title = 'any colour'
    this.mouseColor.setAttribute('aria-label', 'any pointer colour')
    this.mouseColor.addEventListener('input', () => this.changeMouse({ color: this.mouseColor.value }))
    swatches.appendChild(this.mouseColor)
    this.mouseColorRow.appendChild(swatches)
    body.appendChild(this.mouseColorRow)

    const reset = el('button', 'set-button', 'reset mouse pointer')
    reset.type = 'button'
    reset.addEventListener('click', () => this.changeMouse({ ...MOUSE_DEFAULTS }))
    body.appendChild(reset)
  }

  refreshMouse () {
    if (!this.mouseSeg) return
    const m = this.settings.mouse
    const custom = m.style !== 'system'
    this.mouseSeg.forEach(({ b, value }) => {
      b.classList.toggle('on', m.style === value)
      b.setAttribute('aria-checked', String(m.style === value))
    })
    if (document.activeElement !== this.mouseSize) this.mouseSize.value = m.size
    this.mouseSizeValue.textContent = m.size + 'px'
    this.mouseSizeRow.classList.toggle('dimmed', !custom)
    this.mouseColorRow.classList.toggle('dimmed', !custom)
    this.mouseSwatches.forEach(({ b, c }) => b.classList.toggle('on', c.toLowerCase() === m.color.toLowerCase()))
    if (this.mouseColor.value !== m.color) this.mouseColor.value = m.color
    const css = mouseCursorCss(m)
    const src = css && css.match(/^url\("([^"]+)"\)/)
    this.mousePreviewImg.hidden = !src
    if (src) this.mousePreviewImg.src = src[1]
    this.mousePreviewNote.textContent = custom ? '' : 'normal pointer'
  }

  refreshCursor () {
    if (!this.curSegs) return
    const c = this.settings.cursor
    this.curSegs.forEach(({ key, buttons }) => buttons.forEach(({ b, value }) => {
      b.classList.toggle('on', c[key] === value)
      b.setAttribute('aria-checked', String(c[key] === value))
    }))
    this.curToggles.forEach(({ b, key }) => {
      b.classList.toggle('on', c[key])
      b.setAttribute('aria-checked', String(c[key]))
    })
    if (document.activeElement !== this.curWidth) this.curWidth.value = c.width
    this.curWidthValue.textContent = c.width + 'px'
    this.curWidthRow.classList.toggle('dimmed', c.style === 'block') // thickness doesn't apply to a block
    this.curColorRow.classList.toggle('dimmed', c.invert) // invert ignores the colour
    this.curSwatches.forEach(({ b, c: col }) => b.classList.toggle('on', col.toLowerCase() === c.color.toLowerCase()))
    if (this.curColor.value !== c.color) this.curColor.value = c.color
    this.curPreviewCursor.classList.toggle('blink', c.blink)
    this.curPreviewLine.classList.toggle('on', c.lineHighlight)
  }
}

function matchingPreset (colors) {
  const found = Object.entries(PRESETS).find(([, p]) => Object.keys(p).every((k) => p[k].toLowerCase() === colors[k].toLowerCase()))
  return found ? found[0] : CUSTOM
}
