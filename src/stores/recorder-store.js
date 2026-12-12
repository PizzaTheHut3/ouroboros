// hydra@home: the record button (src/lib/recorder.js, src/views/recorder-view.js).

export default function recorderStore (state, emitter) {
  state.recorder = { phase: 'idle', options: {} }
  const recorder = () => window.hydraHomeRecorder

  emitter.on('recorder: toggle', () => { if (recorder()) recorder().toggle() })
  emitter.on('recorder: dismiss', () => { if (recorder()) recorder().dismiss() })
  // the choices panel shown before recording (recording length, sound, size)
  emitter.on('recorder: options', (changes) => { if (recorder()) recorder().setOptions(changes) })
  emitter.on('recorder: start', () => { if (recorder()) recorder().start() })
  emitter.on('recorder: close setup', () => { if (recorder()) recorder().closeSetup() })

  // Esc closes the choices panel
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || state.recorder.phase !== 'setup') return
    e.preventDefault()
    e.stopPropagation()
    emitter.emit('recorder: close setup')
  }, true)

  // sent by Hydra.js whenever the recorder's status changes
  emitter.on('recorder: changed', (status) => {
    state.recorder = status
    emitter.emit('render')
  })

  const call = (action) => {
    const result = state.recorder.result
    if (!result || !result.name || result.downloaded) return Promise.resolve()
    return fetch(`/__hydra/recordings/${action}?name=${encodeURIComponent(result.name)}`, { method: 'POST' })
  }
  emitter.on('recorder: show file', () => { call('show') })
  emitter.on('recorder: discard', async () => {
    await call('discard')
    if (recorder()) recorder().dismiss()
  })
}
