import repl from './repl-v2.js'
import { refreshHydraNames } from '../lib/hydra-syntax.js' // hydra@home
// console.log('ENVIRONMENT IS', process.env.NODE_ENV)

export default function store(state, emitter) {
  state.showInfo = false
  state.showUI = true
  state.showExtensions = false
  state.errorMessage = ''
  state.isError = false

  // if backend gallery endpoint supplied, then enable gallery functionality
  const SERVER_URL = import.meta.env.VITE_SERVER_URL
  state.serverURL = SERVER_URL !== undefined ? SERVER_URL : null

  // hydra@home: messages from the background compiler (Hydra.js); kept in state so re-renders don't erase them
  emitter.on('log: message', (msg, isError = false) => {
    state.errorMessage = msg
    state.isError = isError
    emitter.emit('render')
  })

  window._reportError = (err) => {
    state.errorMessage = err.message
    state.isError = true
    emitter.emit('render')
  }

  emitter.on('load and eval code', (code, shouldUpdateURL = true) => {
    emitter.emit('editor: load code', code)
    emitter.emit('repl: eval', code)
    if(shouldUpdateURL) emitter.emit('gallery: save to URL', code)
  })

  emitter.on('repl: eval', (code = '', callback) => {
    repl.eval(code, (info) => {
      state.errorMessage = info.errorMessage
      state.isError = info.isError
      if(callback) callback(info.codeString, info.isError)
      refreshHydraNames() // hydra@home: re-highlight if setFunction/loadScript added functions
      emitter.emit('render')
    })

  })

  emitter.on('screencap', () => {
    screencap()
    const editor = state.editor.editor
    const text = editor.getValue()
    const data = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a')
    a.style.display = 'none'
    let d = new Date()
    a.download = `ouroboros-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}-${d.getHours()}.${d.getMinutes()}.${d.getSeconds()}.js`
    a.href = URL.createObjectURL(data)
    a.click()

    setTimeout(() => {
      window.URL.revokeObjectURL(a.href);
    }, 300);
  })

  function clearAll() {
    const editor = state.editor.editor
    hush()
    speed = 1
    emitter.emit('gallery: clear')
    editor.clear()
  }

  emitter.on('clear all', () => {
    clearAll()
  })


  emitter.on('ui: hide all', function () {
    state.showUI = !state.showUI
    emitter.emit('render')
  })

  emitter.on('ui: toggle info', function (count) {
    if (state.showInfo) {
      // state.showInfo = false
      // state.showExtensions = false
      emitter.emit('ui: hide info')
    } else {
      emitter.emit('ui: show info')
    }
    // state.showInfo = !state.showInfo
    //emitter.emit('render')
  })

  // hydra@home: function reference panel
  state.showReference = false
  emitter.on('ui: toggle reference', () => {
    state.showReference = !state.showReference
    emitter.emit('render') // main.js puts the "reference-open" class on <body>
  })

  // hydra@home: settings panel (src/views/Settings.js)
  state.showSettings = false
  emitter.on('ui: toggle settings', () => {
    state.showSettings = !state.showSettings
    if (state.showSettings) state.showRequest = false
    emitter.emit('render')
  })

  // Ouroboros: request panel (src/views/RequestPanel.js); it sits where the
  // settings panel does, so opening one closes the other
  state.showRequest = false
  emitter.on('ui: toggle request', () => {
    state.showRequest = !state.showRequest
    if (state.showRequest) state.showSettings = false
    emitter.emit('render')
  })

  emitter.on('ui: show info', () => {
    state.showInfo = true
    emitter.emit('render')
  })

  emitter.on('ui: hide info', () => {
    state.showInfo = false
    state.showExtensions = false
    emitter.emit('render')
  })

  // emitter.on('hide info', function (count) {
  //   state.showInfo = false
  //   state.showExtensions = false
  //   emitter.emit('render')
  // })

  emitter.on('ui: show extensions', () => {
    state.showExtensions = true
    state.showInfo = true
    emitter.emit('extensions: select category')
    emitter.emit('render')
  })

  emitter.on('ui: hide extensions', () => {
    state.showExtensions = false
    emitter.emit('render')
  })



  // emitter.on('mutate sketch', function () {

  // })
}

