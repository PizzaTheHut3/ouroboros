// hydra@home: function reference panel on the right side of the screen.
// Toggled from the toolbar (book icon) via 'ui: toggle reference'.
// While open, body has the class "reference-open"; reference.css narrows the
// canvas and editor, and Hydra.js resizes the output to the new canvas size.

import html from 'choo/html'
import Component from 'choo/component'
import { TYPE_SECTIONS, GENERIC_BLURB, ORIGIN, BLURBS, EXTRA_SECTIONS } from './reference-data.js'

const el = (tag, className, text) => {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

const formatDefault = (input) => {
  const d = input.default
  if (input.type === 'sampler2D') return null
  if (Array.isArray(d)) return `[${d.join(', ')}]`
  if (typeof d === 'number' && Number.isNaN(d)) return null
  return d === undefined ? null : String(d)
}

export default class Reference extends Component {
  constructor (id, state, emit) {
    super(id)
    this.state = state
    this.emit = emit
    this.built = false
    // show functions that aren't part of stock Hydra? (remembered per browser)
    this.showExtras = true
    try { this.showExtras = localStorage.getItem('hydraHome.refShowExtras') !== 'false' } catch (e) {}
  }

  load (element) {
    if (this.state.showReference) this.build()
  }

  update (state) {
    if (state.showReference && !this.built) this.build()
    return false // DOM is managed here, not re-rendered by choo
  }

  // Builds the panel's contents. Done the first time it's opened, after
  // hydra and its extensions have loaded, so extension functions are included.
  build () {
    const transforms = window.hydraSynth?.generator?.glslTransforms
    if (!transforms || !this.body) return
    this.built = true
    this.body.innerHTML = ''

    // shader functions, grouped by type
    TYPE_SECTIONS.forEach(({ type, title, about }) => {
      const fns = Object.values(transforms)
        .filter((t) => (t.refType || t.type) === type && !t.name.startsWith('_')) // hydra@home: '_' = internal helpers; refType: hydra-apply's applyX go under Modulate
        .sort((a, b) => a.name.localeCompare(b.name))
      if (!fns.length) return
      const section = this.section(title, about, fns.length)
      fns.forEach((t) => section.list.appendChild(this.shaderEntry(t)))
    })

    // everything else
    EXTRA_SECTIONS.forEach(({ title, about, entries, standard = true }) => {
      const section = this.section(title, about, entries.length)
      entries.forEach((e) => section.list.appendChild(this.extraEntry({ standard, ...e })))
    })

    this.filter(this.search.value)
  }

  // A collapsible section. Sections start collapsed; click the title to open.
  section (title, about, count) {
    const sec = el('section', 'ref-section collapsed')

    const h = el('h2', 'ref-section-title')
    const toggle = el('button', 'ref-section-toggle')
    toggle.type = 'button'
    toggle.setAttribute('aria-expanded', 'false')
    toggle.appendChild(el('span', 'ref-chevron', '▸'))
    toggle.appendChild(el('span', 'ref-section-name', title))
    const countEl = el('span', 'ref-count', String(count))
    toggle.appendChild(countEl)
    sec._countEl = countEl
    toggle.addEventListener('click', () => {
      const collapsed = sec.classList.toggle('collapsed')
      toggle.setAttribute('aria-expanded', String(!collapsed))
    })
    h.appendChild(toggle)
    sec.appendChild(h)

    // grid-row trick: animates between 0 and the content's natural height
    const collapsible = el('div', 'ref-collapsible')
    const inner = el('div', 'ref-collapsible-inner')
    if (about) inner.appendChild(el('p', 'ref-section-about', about))
    const list = el('div', 'ref-list')
    inner.appendChild(list)
    collapsible.appendChild(inner)
    sec.appendChild(collapsible)

    this.body.appendChild(sec)
    return { sec, list }
  }

  // Shows "osc( frequency = 60, sync = 0.1, offset = 0 )" etc.
  shaderEntry (t) {
    const isMethod = t.type !== 'src'
    const needsTexture = t.type === 'combine' || t.type === 'combineCoord'
    // Hydra's setFunction puts a vec4 'color' input first for these: that's the texture
    // argument itself, shown once as 'texture' (or 'mask' for hydra-apply's applyX)
    const own = needsTexture && t.inputs[0] && t.inputs[0].type === 'vec4' ? t.inputs.slice(1) : t.inputs
    const texName = t.applyOf ? 'mask' : 'texture'
    const args = own.map((i) => {
      const d = formatDefault(i)
      return d === null ? i.name : `${i.name} = ${d}`
    })
    if (needsTexture) args.unshift(texName)
    const signature = `${isMethod ? '.' : ''}${t.name}( ${args.join(', ')} )`

    const inputs = own.map((i) => {
      const d = formatDefault(i)
      const kind = i.type === 'sampler2D' ? 'source or output' : i.type
      return [i.name, d === null ? kind : `${kind}, default ${d}`]
    })
    if (needsTexture) {
      inputs.unshift(t.applyOf
        ? ['mask', `source or output; its brightness sets how much of ${t.applyOf}() is applied, such as noise() or o1`]
        : ['texture', 'source or output to combine with, such as osc() or o1'])
    }

    return this.entry({
      name: t.name,
      signature,
      blurb: BLURBS[t.name] || t.blurb || GENERIC_BLURB[t.type] || '',
      origin: ORIGIN[t.name] || (t.applyOf ? 'apply' : undefined),
      inputs,
      // standard = a function stock Hydra has (even if a library changed it)
      standard: !window.hydraStandardFunctions || window.hydraStandardFunctions.has(t.name)
    })
  }

  extraEntry (e) {
    return this.entry(e)
  }

  entry ({ name, signature, blurb, origin, inputs = [], standard = true }) {
    const item = el('article', 'ref-fn')
    item.dataset.search = `${name} ${signature} ${blurb} ${origin || ''}`.toLowerCase()
    item.dataset.standard = standard ? '1' : '0'

    const head = el('div', 'ref-fn-head')
    const code = el('code', 'ref-sig', signature)
    code.title = 'Click to copy'
    code.addEventListener('click', () => {
      navigator.clipboard?.writeText(signature).then(() => {
        code.classList.add('copied')
        setTimeout(() => code.classList.remove('copied'), 700)
      }).catch(() => {})
    })
    head.appendChild(code)
    if (origin) head.appendChild(el('span', 'ref-origin', origin))
    item.appendChild(head)

    if (blurb) item.appendChild(el('p', 'ref-blurb', blurb))

    if (inputs.length) {
      const ul = el('ul', 'ref-inputs')
      inputs.forEach(([iname, desc]) => {
        const li = el('li')
        li.appendChild(el('code', 'ref-input-name', iname))
        li.appendChild(el('span', 'ref-input-desc', desc))
        ul.appendChild(li)
      })
      item.appendChild(ul)
    } else {
      item.appendChild(el('p', 'ref-no-inputs', 'no inputs'))
    }
    return item
  }

  filter (query) {
    const q = (query || '').trim().toLowerCase()
    // while searching, matching sections show their results even if collapsed;
    // clearing the search returns them to how you left them
    this.body.classList.toggle('searching', q.length > 0)
    this.body.querySelectorAll('.ref-section').forEach((sec) => {
      let visible = 0
      sec.querySelectorAll('.ref-fn').forEach((fn) => {
        const matches = !q || fn.dataset.search.includes(q)
        const allowed = this.showExtras || fn.dataset.standard === '1'
        const show = matches && allowed
        fn.style.display = show ? '' : 'none'
        if (show) visible++
      })
      sec.style.display = visible ? '' : 'none'
      if (sec._countEl) sec._countEl.textContent = String(visible)
    })
  }

  setShowExtras (on) {
    this.showExtras = on
    try { localStorage.setItem('hydraHome.refShowExtras', String(on)) } catch (e) {}
    this.extrasToggle.setAttribute('aria-pressed', String(on))
    this.extrasToggle.classList.toggle('on', on)
    this.extrasToggle.title = on
      ? 'Showing all functions, including built-in libraries. Click to show only standard Hydra.'
      : 'Showing only standard Hydra functions. Click to also show built-in libraries.'
    if (this.body) this.filter(this.search.value)
  }

  createElement (state, emit) {
    this.search = html`<input class="ref-search" type="search" placeholder="search functions" spellcheck="false"
      oninput=${(e) => this.filter(e.target.value)}
      onkeydown=${(e) => e.stopPropagation()} />`
    this.body = html`<div class="ref-body"></div>`
    this.extrasToggle = html`<button type="button" class="ref-extras" aria-pressed="true"
      onclick=${() => this.setShowExtras(!this.showExtras)}>
      <span class="ref-switch" aria-hidden="true"></span>extras
    </button>`
    this.setShowExtras(this.showExtras)
    return html`<aside id="reference-panel" aria-label="Hydra function reference">
      <header class="ref-header">
        <div class="ref-title">functions</div>
        ${this.search}
        ${this.extrasToggle}
        <i class="fas fa-times icon ref-close" title="close reference" onclick=${() => emit('ui: toggle reference')}></i>
      </header>
      ${this.body}
    </aside>`
  }
}
