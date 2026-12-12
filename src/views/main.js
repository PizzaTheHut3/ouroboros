import html from 'choo/html'
import info from './info.js'
import Hydra from './Hydra.js'
import Editor from './EditorComponent.js'
import Reference from './Reference.js' // hydra@home: function reference panel
import ShaderLoading from './ShaderLoading.js' // hydra@home: shader loading / cancel pill
import recorderView from './recorder-view.js' // hydra@home: record button
import Settings from './Settings.js' // hydra@home: settings panel (highlighting, colours, font)
import SlideshowBar from './SlideshowBar.js' // hydra@home: slideshow progress bar
import RequestPanel from './RequestPanel.js' // Ouroboros: send a request (GitHub issue)
// import Editor from './EditorCm6.js'

// hydra@home: slideshow classes (public/css/slideshow.css)
function slideshowClasses (state) {
  const ss = state.slideshow
  if (!ss || !ss.playing) return ''
  return ' slideshow-playing' +
    (ss.settings.hideCode ? ' slideshow-hide-code' : '') +
    (ss.settings.showProgress ? ' slideshow-progress' : '')
}

export default function mainView(state, emit) {
  return html`
  <body class=${(state.showReference ? 'reference-open' : '') + (state.displayOpen ? ' display-open' : '') + (['countdown', 'recording'].includes(state.recorder && state.recorder.phase) ? ' recording' : '') + slideshowClasses(state)}>
    <div id="hydra-ui">
      ${state.cache(Hydra, 'hydra-canvas').render(state, emit)}
      <!---<canvas id="audio-canvas">
      </canvas>--->
    </div>
  ${info(state, emit)}
  ${state.cache(Editor, 'editor').render(state, emit)}
  ${state.cache(Reference, 'reference').render(state, emit)}
  ${state.cache(Settings, 'settings').render(state, emit)}
  ${state.cache(RequestPanel, 'request').render(state, emit)}
  ${state.cache(ShaderLoading, 'shader-loading').render(state, emit)}
  ${recorderView(state, emit)}
  ${state.cache(SlideshowBar, 'slideshow-bar').render(state, emit)}
  </body>
 `
}