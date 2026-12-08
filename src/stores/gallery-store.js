import Gallery from './gallery.js'
let sketches

export default function galleryStore(state, emitter) {
    emitter.on('DOMContentLoaded', function () {
   
        sketches = new Gallery((code, sketchFromURL) => {
          emitter.emit('load and eval code', code, false)
          // hydra@home: never open the welcome/info window on launch
          // (it's still available from the ? button in the toolbar)
          emitter.emit('ui: hide info')
          emitter.emit('render')
          // @todo create gallery store
        //  console.warn('gallery callback not let implemented')
        }, state, emitter)
    
        state.gallery = sketches
      })

      // redundant with below
      // emitter.on('gallery:saveToURL', function () {
      //   let editor = state.editor.editor
      //   const editorText = editor.getValue()
      //   sketches.saveLocally(editorText)
      // }) 
      
      // save to url
      emitter.on('gallery: save to URL', function (code) {
        // let editor = state.editor.editor
        // const editorText = editor.getValue()
        sketches.saveLocally(code)
      }) 

      emitter.on('gallery: clear', () => {
        sketches.clear()
      })

      emitter.on('gallery:shareSketch', function () {
        let editor = state.editor.editor
        const editorText = editor.getValue()
        emitter.emit('repl: eval', editorText, (code, error) => {
            if (!error) {
                showConfirmation((name) => {
                  sketches.shareSketch(editorText, state.hydra.hydra, name)
                }, () => { })
              } else {
                console.warn(error)
              }
        })
        // repl.eval(editor.getValue(), (code, error) => {
        //   //  console.log('evaluated', code, error)
         
        // })
      })

      // hydra@home: the shuffle button loads a random sketch from your own list
      // in public/my-sketches.json (saved locally, so it works offline).
      let mySketches = null
      let lastIndex = -1

      // Hydra share links keep the code base64-encoded in ?code=. A '+' in the
      // base64 can arrive as a space after URL parsing, so put those back.
      const codeFromLink = (link) => {
        try {
          const b64 = new URL(link).searchParams.get('code')
          return b64 ? sketches.decodeBase64(b64.replace(/ /g, '+')) : null
        } catch (e) {
          return null
        }
      }

      // opts.index (from the slideshow, src/stores/slideshow-store.js) loads that
      // sketch instead of a random one; opts.count is how many sketches the
      // slideshow saw, so the list is re-read if the file changed since.
      // (The toolbar's shuffle button passes its click event here.)
      emitter.on('gallery:showExample', async (opts) => {
        const editor = state.editor.editor
        const wanted = opts && typeof opts.index === 'number' ? opts : null
        if (wanted && mySketches && mySketches.length !== wanted.count) mySketches = null
        try {
          if (!mySketches) {
            const res = await fetch('/my-sketches.json', { cache: 'no-store' })
            mySketches = (await res.json()).sketches || []
          }
        } catch (e) {
          console.warn('[ouroboros] could not read my-sketches.json', e)
          mySketches = []
        }
        if (mySketches.length === 0) {
          console.warn('[ouroboros] no sketches in public/my-sketches.json yet')
          return
        }

        let index = Math.floor(Math.random() * mySketches.length)
        if (wanted && wanted.index < mySketches.length) index = wanted.index
        else if (mySketches.length > 1) {
          while (index === lastIndex) index = Math.floor(Math.random() * mySketches.length)
        }
        lastIndex = index

        const sketch = mySketches[index]
        const code = codeFromLink(sketch.link)
        if (code === null) {
          console.warn('[ouroboros] could not read the code in', sketch.link)
          return
        }

        emitter.emit('clear all')
        emitter.emit('repl: eval', code)
        editor.setValue(code)
        // keep the sketch in the address bar, like a normal Hydra share link
        const b64 = new URL(sketch.link).searchParams.get('code').replace(/ /g, '+')
        const url = `${window.location.pathname}?code=${encodeURIComponent(b64)}`
        window.history.replaceState({ path: url }, '', url)
      })
}

function showConfirmation(successCallback, terminateCallback) {
  var c = prompt(`

HYDRA SKETCH GALLERY
///////////////////////////////////////

🎨 Add your sketch to the gallery of hydra sketches at https://botsin.space/@hydra. 

✍️ Type your name, mastodon handle, or a short description below, and then press 'OK' to share.

‼️ Make sure you are ready to share - there is no undo button!

💖 Thank you for sharing! You are also warmly invited to join the the live coding server on the fediverse at https://social.toplap.org/.
` 
, '')

  //  console.log('confirm value', c)
  if (c !== null) {
    successCallback(c)
  } else {
    terminateCallback()
  }
}