// hydra@home: the record button (src/lib/recorder.js, src/views/recorder-view.js).

export default function recorderStore (state, emitter) {
  state.recorder = { phase: 'idle' }
  const recorder = () => window.hydraHomeRecorder

  emitter.on('recorder: toggle', () => { if (recorder()) recorder().toggle() })
  emitter.on('recorder: dismiss', () => { if (recorder()) recorder().dismiss() })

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
