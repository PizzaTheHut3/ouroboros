// hydra@home: what the record button shows (src/lib/recorder.js): the countdown,
// a "REC 12s / 30s" pill with a sound meter, and the finished clip.

import html from 'choo/html'

export default function recorderView (state, emit) {
  const s = state.recorder || { phase: 'idle' }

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
      ${s.fps && s.fps < 60 ? html`<span class="rec-fps" title="this patch is too heavy for 60 fps at 1080x1920 right now, so it's recording at ${s.fps} fps instead of freezing">${s.fps} fps</span>` : ''}
      ${s.hasAudio
        ? html`<span class="rec-meter" title="sound level"><span style="width:${Math.round(level * 100)}%"></span></span>`
        : html`<span class="rec-warn">no sound</span>`}
      ${s.hidden ? html`<span class="rec-warn">the picture isn't updating: ${s.inDisplay ? 'the display window' : 'this window'} is covered, or the patch is too heavy for the GPU</span>` : ''}
      <button type="button" onclick=${() => emit('recorder: toggle')}>stop</button>
    </div>`
  }
  if (s.phase === 'saving') {
    return html`<div id="recorder-pill" class="visible">saving (about 15 s)…</div>`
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
      <video src=${s.previewUrl} controls autoplay loop muted playsinline></video>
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
