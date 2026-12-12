// hydra@home: what the record button shows (src/lib/recorder.js): the choices before
// recording (length, sound, size), the countdown, a "REC 12s / 30s" pill with a sound
// meter, and the finished clip.

import html from 'choo/html'
import { LENGTH_PRESETS, MIN_SECONDS, MAX_SECONDS, MIN_SIDE, MAX_SIDE, SIZE_PRESETS, normalizeOptions, resolveSize } from '../lib/recording-options.js'

function setupView (s, emit) {
  const o = normalizeOptions(s.options)
  const size = resolveSize(o)
  const set = (changes) => emit('recorder: options', changes)
  const chip = (active, label, onclick, title) =>
    html`<button type="button" class=${'rec-chip' + (active ? ' active' : '')} title=${title || ''} onclick=${onclick}>${label}</button>`
  const numberField = (value, min, max, onset, label) => html`<input type="number" class="rec-number" min=${min} max=${max} step="1" value=${value} aria-label=${label}
    onchange=${(e) => onset(e.target.value)}
    onkeydown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); onset(e.target.value); emit('recorder: start') } }}>`
  // a little box with the video's shape
  const scale = 56 / Math.max(size.width, size.height)
  const lengthText = o.seconds >= 60 && o.seconds % 60 === 0 ? `${o.seconds / 60} min` : `${o.seconds} s`
  const hosted = !import.meta.env.DEV
  return html`<div id="recorder-setup" role="dialog" aria-label="recording options">
    <div class="rec-setup-title">record a video</div>

    <div class="rec-row-label">length</div>
    <div class="rec-row">
      ${LENGTH_PRESETS.map((n) => chip(o.seconds === n, n >= 60 ? `${n / 60} min` : `${n} s`, () => set({ seconds: n })))}
      <label class="rec-inline">${numberField(o.seconds, MIN_SECONDS, MAX_SECONDS, (v) => set({ seconds: v }), 'seconds')} s</label>
    </div>

    <div class="rec-row-label">sound</div>
    <div class="rec-row">
      ${chip(o.audio, "computer's sound", () => set({ audio: true }), 'Chrome asks you to share the screen once per session: choose Entire screen and turn on "Also share system audio". Only the sound is used.')}
      ${chip(!o.audio, 'no sound', () => set({ audio: false }), 'picture only, nothing to share')}
    </div>

    <div class="rec-row-label">size</div>
    <div class="rec-sizes">
      ${SIZE_PRESETS.map((p) => {
        const dims = p.width ? `${p.width}×${p.height}` : (p.id === 'window' ? (() => { const w = resolveSize({ ...o, size: 'window' }); return `${w.width}×${w.height}` })() : '')
        return html`<button type="button" class=${'rec-size' + (o.size === p.id ? ' active' : '')} title=${p.note || ''} onclick=${() => set({ size: p.id })}>
          <span class="rec-size-name">${p.label}</span>
          <span class="rec-size-dims">${dims}${p.note ? html`<span class="rec-size-note"> · ${p.note}</span>` : ''}</span>
        </button>`
      })}
    </div>
    ${o.size === 'custom' ? html`<div class="rec-row">
      <label class="rec-inline">width ${numberField(o.customWidth, MIN_SIDE, MAX_SIDE, (v) => set({ customWidth: v }), 'width')}</label>
      <label class="rec-inline">height ${numberField(o.customHeight, MIN_SIDE, MAX_SIDE, (v) => set({ customHeight: v }), 'height')}</label>
      <span class="rec-hint">${MIN_SIDE}–${MAX_SIDE} px, rounded to even</span>
    </div>` : ''}

    <div class="rec-summary">
      <span class="rec-shape" style=${`width:${Math.round(size.width * scale)}px;height:${Math.round(size.height * scale)}px`}></span>
      <span>${lengthText}, ${size.width}×${size.height}, ${o.audio ? "with the computer's sound" : 'no sound'}${hosted ? html`<br><span class="rec-hint">downloads to your Downloads folder, untrimmed (includes the 3 s countdown)</span>` : ''}</span>
    </div>

    <div class="rec-buttons">
      <button type="button" class="rec-start" onclick=${() => emit('recorder: start')}>start recording</button>
      <button type="button" onclick=${() => emit('recorder: close setup')}>cancel</button>
    </div>
  </div>`
}

export default function recorderView (state, emit) {
  const s = state.recorder || { phase: 'idle' }

  if (s.phase === 'setup') return setupView(s, emit)

  if (s.phase === 'asking') {
    return html`<div id="recorder-pill" class="visible">choose <b>Entire screen</b> and turn on <b>Also share system audio</b></div>`
  }
  if (s.phase === 'countdown') {
    return html`<div id="recorder-countdown">${s.countdown}</div>`
  }
  if (s.phase === 'recording') {
    const secs = Math.floor(s.elapsed || 0)
    const level = Math.min(1, (s.level || 0) * 1.2)
    return html`<div id="recorder-pill" class="visible recording">
      <span class="rec-dot"></span><span>REC ${secs}s / ${s.total}s</span>
      ${s.fps && s.fps < 60 ? html`<span class="rec-fps" title="this patch is too heavy for 60 fps at ${s.size || 'this size'} right now, so it's recording at ${s.fps} fps instead of freezing">${s.fps} fps</span>` : ''}
      ${s.hasAudio
        ? html`<span class="rec-meter" title="sound level"><span style="width:${Math.round(level * 100)}%"></span></span>`
        : s.wantedAudio ? html`<span class="rec-warn">no sound</span>` : html`<span class="rec-nosound">no sound</span>`}
      ${s.hidden ? html`<span class="rec-warn">the picture isn't updating: ${s.inDisplay ? 'the display window' : 'this window'} is covered, or the patch is too heavy for the GPU</span>` : ''}
      <button type="button" onclick=${() => emit('recorder: toggle')}>stop</button>
    </div>`
  }
  if (s.phase === 'saving') {
    return html`<div id="recorder-pill" class="visible">saving (about ${s.savingSeconds || 15} s)…</div>`
  }
  if (s.phase === 'error') {
    return html`<div id="recorder-pill" class="visible error">
      <span>recording: ${s.error}</span>
      <button type="button" onclick=${() => emit('recorder: dismiss')}>ok</button>
    </div>`
  }
  if (s.phase === 'done' && s.result) {
    const r = s.result
    return html`<div id="recorder-result">
      <video src=${s.previewUrl} controls autoplay loop muted playsinline style=${!(r.width && r.height) ? '' : r.width > r.height
        ? `aspect-ratio:${r.width} / ${r.height};width:min(55vw, 560px);height:auto`
        : `aspect-ratio:${r.width} / ${r.height}`}></video>
      <div class="rec-info">
        <div class="rec-title">saved ${r.name}</div>
        <div class="rec-path">${r.downloaded ? 'in your Downloads folder' : r.folder}</div>
        ${r.warning ? html`<div class="rec-warn">${r.warning}</div>` : ''}
        ${r.fpsNote ? html`<div class="rec-warn rec-fps-note">${r.fpsNote}</div>` : ''}
        <div class="rec-buttons">
          ${r.downloaded ? '' : html`<button type="button" onclick=${() => emit('recorder: show file')}>show in folder</button>`}
          ${r.downloaded ? '' : html`<button type="button" onclick=${() => emit('recorder: discard')}>discard</button>`}
          <button type="button" onclick=${() => emit('recorder: dismiss')}>close</button>
        </div>
      </div>
    </div>`
  }
  return html`<div id="recorder-pill"></div>`
}
