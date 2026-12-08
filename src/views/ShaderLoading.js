// hydra@home: "loading shader… cancel" pill.
// Appears once a background shader compile (lib/background-compile.js) has been
// running for more than SHOW_AFTER_MS. Cancel drops everything still loading and
// keeps the current patch on screen.

import html from 'choo/html'
import Component from 'choo/component'
import { log } from './editor/log.js'

const SHOW_AFTER_MS = 1000

let instance = null

// called by Hydra.js with the loader's progress, every frame while loading
export function showShaderProgress (progress) {
  if (instance) instance.setProgress(progress)
}

export default class ShaderLoading extends Component {
  constructor (id, state, emit) {
    super(id)
    this.state = state
    this.shownSecond = -1
    instance = this
  }

  update () {
    return false // managed directly, not re-rendered by choo
  }

  setProgress ({ loading, elapsedMs }) {
    if (!this.element) return
    const show = loading > 0 && elapsedMs >= SHOW_AFTER_MS
    this.element.classList.toggle('visible', show)
    this.button.disabled = !show
    if (show) {
      // update the text at most every 0.1 s
      const tenths = Math.floor(elapsedMs / 100)
      if (tenths !== this.shownSecond) {
        this.shownSecond = tenths
        this.timeEl.textContent = `${(tenths / 10).toFixed(1)}s`
        this.countEl.textContent = loading > 1 ? `${loading} shaders` : 'shader'
      }
    } else {
      this.shownSecond = -1
    }
  }

  cancel () {
    const loader = this.state.hydra && this.state.hydra.loader
    if (!loader) return
    const dropped = loader.cancel()
    if (dropped) log(`cancelled loading ${dropped > 1 ? dropped + ' shaders' : 'the new shader'}, kept the current patch`)
  }

  createElement () {
    this.timeEl = html`<span class="sl-time" aria-hidden="true"></span>`
    this.countEl = html`<span class="sl-count">shader</span>`
    this.button = html`<button class="sl-cancel" type="button" disabled
      title="Stop loading and keep the current patch"
      onclick=${() => this.cancel()}>cancel</button>`
    return html`<div id="shader-loading" role="status">
      <span class="sl-spinner" aria-hidden="true"></span>
      <span class="sl-label">loading ${this.countEl}</span>
      ${this.timeEl}
      ${this.button}
    </div>`
  }
}
