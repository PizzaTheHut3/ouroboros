import devtools from 'choo-devtools'
import choo from 'choo'
import store from './src/stores/store.js'
import languageStore from './src/stores/language-store.js'
import extensionStore from './src/stores/extension-store.js'
import editorStore from './src/stores/editor-store.js'
import galleryStore from './src/stores/gallery-store.js'
import displayStore from './src/stores/display-store.js' // hydra@home: display mode
import recorderStore from './src/stores/recorder-store.js' // hydra@home: record button
import slideshowStore from './src/stores/slideshow-store.js' // hydra@home: slideshow mode
import toolbarStore from './src/stores/toolbar-store.js' // hydra@home: hideable toolbar buttons

import mainView from './src/views/main.js'

const app = choo()
// app.use(devtools())
app.use(store)
app.use(editorStore)
app.use(galleryStore)
app.use(displayStore)
app.use(recorderStore)
app.use(slideshowStore)
app.use(toolbarStore)

app.use(languageStore)
app.use(extensionStore)
app.route('/', mainView)
app.route('/dev', mainView)
// hydra@home: any other path too, so the app also runs from a subfolder (GitHub Pages: /ouroboros/)
app.route('*', mainView)
app.mount('body')



