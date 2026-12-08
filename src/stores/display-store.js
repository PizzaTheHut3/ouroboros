// hydra@home: display mode (see src/lib/display-window.js).
// state.displayOpen: the display window is open.
// state.displayShowCode: the code is shown on the display window (remembered).

export default function displayStore (state, emitter) {
  const display = () => window.hydraHomeDisplay

  state.displayOpen = false
  state.displayShowCode = true
  try { state.displayShowCode = localStorage.getItem('hydraHome.displayShowCode') !== 'false' } catch (e) {}

  emitter.on('display: toggle', () => {
    const d = display()
    if (!d) return
    if (d.isOpen()) d.close()
    else d.open()
  })

  emitter.on('display: toggle code', () => {
    const d = display()
    state.displayShowCode = !state.displayShowCode
    if (d) d.setShowCode(state.displayShowCode)
    emitter.emit('render')
  })

  // sent by Hydra.js when the display window opens or closes
  emitter.on('display: changed', () => {
    const d = display()
    state.displayOpen = !!(d && d.isOpen())
    emitter.emit('render')
  })
}
