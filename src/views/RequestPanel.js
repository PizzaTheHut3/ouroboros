// Ouroboros (hydra@home): request panel, opened by the toolbar's ticket button
// ('ui: toggle request', hidden by default in src/stores/toolbar-store.js).
// A small form (kind, title, description, optional code and browser details)
// that opens a filled-in "new issue" page on the GitHub repo
// (src/lib/issue-request.js). The draft is kept in localStorage until sent.
// Uses the settings panel's look (public/css/settings.css, public/css/request.css).

import Component from 'choo/component'
import { KINDS, REPO, buildIssueUrl, environmentInfo } from '../lib/issue-request.js'

const DRAFT_KEY = 'hydraHome.requestDraft'

const el = (tag, className, text) => {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

const emptyDraft = () => ({ kind: 'feature', title: '', description: '', includeCode: false, includeInfo: true })

function loadDraft () {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY))
    if (d && typeof d === 'object') {
      const e = emptyDraft()
      return {
        kind: KINDS.some((k) => k.id === d.kind) ? d.kind : e.kind,
        title: typeof d.title === 'string' ? d.title : '',
        description: typeof d.description === 'string' ? d.description : '',
        includeCode: d.includeCode === true,
        includeInfo: d.includeInfo !== false,
      }
    }
  } catch (e) {}
  return emptyDraft()
}

export default class RequestPanel extends Component {
  constructor (id, state, emit) {
    super(id)
    this.state = state
    this.emit = emit
    this.draft = loadDraft()
    this.built = false
    this.isOpen = false
  }

  load () {
    this.build()
    this.sync(this.state)
  }

  update (state) {
    this.sync(state)
    return false // DOM is managed here
  }

  createElement () {
    this.panel = el('div')
    this.panel.id = 'request-panel'
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-label', 'send a request')
    this.panel.setAttribute('aria-hidden', 'true')
    return this.panel
  }

  sync (state) {
    const open = !!state.showRequest
    if (open === this.isOpen) return
    this.isOpen = open
    this.panel.classList.toggle('open', open)
    this.panel.setAttribute('aria-hidden', String(!open))
    if (open) {
      this.refresh()
      this.setStatus('')
      setTimeout(() => (this.draft.title ? this.descInput : this.titleInput).focus(), 50)
    }
  }

  close () {
    if (this.state.showRequest) this.emit('ui: toggle request')
  }

  save () {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(this.draft)) } catch (e) {}
  }

  setStatus (text, isError = false) {
    this.status.textContent = text
    this.status.classList.toggle('error', isError)
  }

  build () {
    if (this.built) return
    this.built = true
    const p = this.panel

    p.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close() }
      // Ctrl+Enter sends (instead of running the sketch)
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); this.send() }
    })

    const header = el('div', 'set-header')
    header.appendChild(el('span', 'set-title', 'send a request'))
    const close = el('button', 'set-close fas fa-times')
    close.type = 'button'
    close.title = 'close'
    close.setAttribute('aria-label', 'close')
    close.addEventListener('click', () => this.close())
    header.appendChild(close)
    p.appendChild(header)

    const body = el('div', 'set-body')
    p.appendChild(body)

    const intro = el('p', 'set-note')
    intro.append('Write it here, then ', el('b', '', 'open on GitHub'), ` fills in a new issue on ${REPO}. Press `,
      el('b', '', 'Create'), ' there to send it (you need to be signed in to GitHub).')
    body.appendChild(intro)

    // kind
    body.appendChild(el('h2', 'set-heading', 'kind'))
    const kinds = el('div', 'req-kinds')
    kinds.setAttribute('role', 'radiogroup')
    this.kindButtons = KINDS.map((k) => {
      const b = el('button', 'set-button req-kind', k.label)
      b.type = 'button'
      b.setAttribute('role', 'radio')
      b.addEventListener('click', () => { this.draft.kind = k.id; this.save(); this.refresh() })
      b.dataset.kind = k.id
      kinds.appendChild(b)
      return b
    })
    body.appendChild(kinds)

    // title
    body.appendChild(el('h2', 'set-heading', 'title'))
    this.titleInput = el('input', 'set-text req-title')
    this.titleInput.type = 'text'
    this.titleInput.maxLength = 200
    this.titleInput.placeholder = 'short summary'
    this.titleInput.addEventListener('input', () => { this.draft.title = this.titleInput.value; this.save() })
    body.appendChild(this.titleInput)

    // description
    body.appendChild(el('h2', 'set-heading', 'details'))
    this.descInput = el('textarea', 'set-text req-desc')
    this.descInput.rows = 7
    this.descInput.placeholder = 'what should change, or what went wrong and how to make it happen'
    this.descInput.addEventListener('input', () => { this.draft.description = this.descInput.value; this.save() })
    body.appendChild(this.descInput)

    // options
    const sw = (text, key) => {
      const b = el('button', 'set-switch-row set-switch-block')
      b.type = 'button'
      b.setAttribute('role', 'switch')
      b.appendChild(el('span', 'set-switch'))
      b.appendChild(el('span', '', text))
      b.addEventListener('click', () => { this.draft[key] = !this.draft[key]; this.save(); this.refresh() })
      body.appendChild(b)
      return b
    }
    body.appendChild(el('h2', 'set-heading', 'include'))
    this.codeSwitch = sw('the code in the editor', 'includeCode')
    this.infoSwitch = sw('browser and screen details', 'includeInfo')

    // send
    const row = el('div', 'set-row req-actions')
    this.sendButton = el('button', 'set-button set-button-main on', 'open on GitHub')
    this.sendButton.type = 'button'
    this.sendButton.title = 'open the filled-in issue on GitHub (Ctrl+Enter)'
    this.sendButton.addEventListener('click', () => this.send())
    row.appendChild(this.sendButton)
    const clear = el('button', 'set-button', 'clear')
    clear.type = 'button'
    clear.addEventListener('click', () => { this.draft = emptyDraft(); this.save(); this.refresh(); this.setStatus('') })
    row.appendChild(clear)
    body.appendChild(row)

    this.status = el('p', 'set-note req-status')
    this.status.setAttribute('aria-live', 'polite')
    body.appendChild(this.status)
  }

  refresh () {
    const d = this.draft
    this.kindButtons.forEach((b) => {
      const on = b.dataset.kind === d.kind
      b.classList.toggle('on', on)
      b.setAttribute('aria-checked', String(on))
    })
    if (this.titleInput.value !== d.title) this.titleInput.value = d.title
    if (this.descInput.value !== d.description) this.descInput.value = d.description
    for (const [b, on] of [[this.codeSwitch, d.includeCode], [this.infoSwitch, d.includeInfo]]) {
      b.classList.toggle('on', on)
      b.setAttribute('aria-checked', String(on))
    }
  }

  editorCode () {
    try { return window.cm ? window.cm.getValue() : '' } catch (e) { return '' }
  }

  send () {
    const d = this.draft
    if (!d.title.trim() && !d.description.trim()) {
      this.setStatus('Write a title or some details first.', true)
      this.titleInput.focus()
      return
    }
    const code = d.includeCode ? this.editorCode() : ''
    const { url, codeCut, descriptionCut } = buildIssueUrl({
      kind: d.kind,
      title: d.title,
      description: d.description,
      code,
      info: d.includeInfo ? environmentInfo(window) : '',
    })
    if (codeCut && navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {})
    // (window.open with noopener returns null even when it worked, so the
    // link is shown in the status line either way)
    window.open(url, '_blank', 'noopener')
    const notes = ['Opened GitHub in a new tab. Press "Create" there to send it.']
    if (codeCut) notes.push('The code was too long for a link: it is on the clipboard, paste it into the issue.')
    if (descriptionCut) notes.push('The details were too long for a link and were cut.')
    this.setStatus(notes.join(' '))
    const link = el('a', 'req-link', 'open it again')
    link.href = url
    link.target = '_blank'
    link.rel = 'noopener'
    this.status.append(' ', link)
    // sent: start a fresh draft next time
    this.draft = emptyDraft()
    this.save()
    this.refresh()
  }
}
