import html from 'choo/html'
import Component from 'choo/component'
// import Hydra from 'hydra-synth'
// const HydraSynth = require('./../../../../../hydra-synth')
import P5 from './../lib/p5-wrapper.js'
import PatchBay from './../lib/patch-bay/pb-live.js'
import setupBackgroundCompile from './../lib/background-compile.js' // hydra@home
import { log } from './editor/log.js'
import { showShaderProgress } from './ShaderLoading.js'
import { setupDisplayWindow } from './../lib/display-window.js' // hydra@home: display mode
import { setupRecorder } from './../lib/recorder.js' // hydra@home: record button
import { installDefaultForUndefined } from './../lib/empty-args.js' // Local change: osc(, 1) keeps defaults
import { mediaFolder, installMediaSources } from './../lib/media-folder.js' // Local change: s0.initImage("name") from a media folder
// hydra@home: Shader Park, bundled locally (Apache-2.0, see lib/vendor/shader-park-core.NOTICE.txt)
import { sculptToHydraRenderer as spSculptToHydraRenderer } from './../lib/vendor/shader-park-core.esm.js'

let pb

// const SERVER_URL = process.env['SERVER_URL']

export default class HydraCanvas extends Component {
  constructor(id, state, emit) {
    super(id)
    this.local = state.components[id] = {}
    state.hydra = this // hacky
    this.state = state
    this.emit = emit
  }

  load(element) {
    let isIOS =
      (/iPad|iPhone|iPod/.test(navigator.platform) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
      !window.MSStream;
    let precisionValue = isIOS ? 'highp' : 'mediump'


    // local change: 16 outputs (o0-o15) instead of 4
    // hydra@home: detectAudio off, so the microphone isn't requested on load;
    // setupLazyAudio() starts it the first time a piece uses `a`
    const hydraOptions = { detectAudio: false, canvas: element.querySelector("canvas"), precision: precisionValue, numOutputs: 16 }
    // hydra@home: frames are driven by lib/display-window.js, so they keep coming
    // while the display window is visible even if this window is covered
    hydraOptions.autoLoop = false
    
    if (this.state.serverURL === null) {
      console.log('LOCAL ONLY, WILL NOT INIT webRTC and gallery')
      this.hydra = new Hydra(hydraOptions)
    } else {
      this.pb = new PatchBay()
      hydraOptions.pb = this.pb
      this.hydra = new Hydra(hydraOptions)
      this.pb.init(this.hydra.captureStream, {
        // server: window.location.origin,
        server: this.state.serverURL,
        room: 'iclc'
      })
      window.pb = this.pb
    }

    window.hydraSynth = this.hydra
    // Local change: an undefined input (from an empty argument, osc(, 1)) uses the default
    installDefaultForUndefined(this.hydra)

    // Local fix: the canvas size is read from window.innerWidth/innerHeight once at
    // page load. If the window is hidden or zero-sized at that moment, the canvas
    // stays 0x0 and nothing renders. Keep the output matched to the space the
    // canvas actually has: the whole window, or the window minus the function
    // reference panel when that's open.
    const container = element
    const fitToContainer = () => {
      // recording: a fixed size (e.g. 1080x1920); display mode: the display window's size
      const display = this.forcedSize || (this.display && this.display.size())
      const w = Math.round(display ? display.width : (container.clientWidth || window.innerWidth))
      const h = Math.round(display ? display.height : (container.clientHeight || window.innerHeight))
      if (w > 0 && h > 0 && (this.hydra.width !== w || this.hydra.height !== h)) {
        this.resizeKeepingPictures(w, h)
      }
    }
    // Resizing reallocates every output, so don't do it on each frame of the
    // panel's slide animation: wait until the size has settled (the canvas just
    // stretches smoothly in the meantime).
    let resizeTimer = null
    const fitWhenSettled = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(fitToContainer, 120)
    }
    // hydra@home: display mode (second window for the visuals)
    this.display = setupDisplayWindow({
      hydra: this.hydra,
      getCodeMirror: () => window.cm,
      onChange: (what) => {
        fitWhenSettled()
        if (what !== 'resize') this.emit('display: changed')
      }
    })
    // hydra@home: the recorder renders at a fixed size while it records (null = back to normal)
    window.hydraHomeSetRenderSize = (size) => {
      this.forcedSize = size
      clearTimeout(resizeTimer)
      fitToContainer()
    }
    // hydra@home: record button (records through the display module's frame hook)
    this.recorder = setupRecorder({
      display: this.display,
      onChange: (status) => this.emit('recorder: changed', status)
    })
    window.addEventListener('resize', fitWhenSettled)
    if (window.ResizeObserver) new ResizeObserver(fitWhenSettled).observe(container)
    fitToContainer()

    // Local change: compile new patches in the background (see lib/background-compile.js)
    this.loader = setupBackgroundCompile(this.hydra, {
      // Local change: through the store, a tick later. Written straight to the log line, these were
      // wiped at once by the re-render after the run (the store's empty errorMessage).
      onError: (msg) => setTimeout(() => this.emit('log: message', String(msg).split('\n')[0], true), 0),
      onWarn: (msg) => setTimeout(() => this.emit('log: message', String(msg), false), 0),
      onProgress: showShaderProgress // shows the cancel pill after 1 s
    })
    window.hydraHomeLoader = this.loader // used by hydra-iterate's array inputs
    this.setupGridRender()
    this.matchOnlineShift()
    this.addModulateDirection()
    this.setupLazyAudio()
    // Record stock Hydra's functions before any extension adds or replaces some.
    // The function reference panel uses this for its "show extras" toggle.
    window.hydraStandardFunctions = new Set(Object.keys(this.hydra.generator.glslTransforms))
    this.loadBuiltInExtensions()
    this.setupShaderPark()
    // Local change: s0.initImage("cat") / s0.initVideo("clip") find files in the media folder
    // chosen in settings > media (lib/media-folder.js, CLAUDE.md change 20)
    installMediaSources(this.hydra, {
      report: (msg, isError) => setTimeout(() => this.emit('log: message', String(msg), !!isError), 0)
    })
    mediaFolder.ready()
    //  if(environment !== 'local') {
    // osc().out()

    // }

    window.P5 = P5
    // window.pb = pb
    this.emit('hydra loaded')
  }

  // Local change: Shader Park built in as the global sculptToHydraRenderer(fn, uniforms).
  // Shader Park's own .out() compiles immediately (freezing the editor for its large
  // shaders) and permanently replaces output.tick to clear each frame. Instead, its
  // render passes are captured and sent through the background loader, which applies
  // the clear-each-frame tick only while the Shader Park patch is on that output.
  setupShaderPark() {
    const hydra = this.hydra
    const loader = this.loader
    window.sculptToHydraRenderer = (source, userUniforms) => {
      const sculpture = spSculptToHydraRenderer(source, userUniforms)
      return {
        out: (output = hydra.o[0]) => {
          let passes = null
          // a stand-in output that records what Shader Park would render
          sculpture.out({
            regl: output.regl,
            getTexture: () => output.getTexture(),
            render: (p) => { passes = p }
          })
          if (!passes) return
          if (loader) {
            loader.outPasses(output, passes, { clearEachFrame: true })
          } else {
            output.render(passes)
            output.tick = function (props) {
              output.regl.clear({ color: [0, 0, 0, 1], framebuffer: output.getTexture() })
              output.draw(props)
            }
          }
        }
      }
    }
  }

  // Local change: built-in extensions, served from public/extensions/ so they work offline.
  // They load synchronously so they're ready before the editor runs any sketch.
  loadBuiltInExtensions() {
    const files = [
      'hydra-outputs.js',   // geikha (local copy: setNearest() is the default)
      'hydra-fractals.js',  // geikha
      'hydra-text.js',      // geikha (local copy: text methods also accept arrays / functions)
      'lib-noise.js',       // Thomas Jourdan: noise generators
      'lib-pattern.js',     // Thomas Jourdan: op-art patterns
      'lib-cond.js',        // Thomas Jourdan: if then else
      'lib-color.js',       // Thomas Jourdan: color manipulation
      'lib-softpattern.js', // Thomas Jourdan: soft patterns (local copy: concentric -> softconcentric)
      'hydra-wrap.js',      // geikha: wrapping; after hydra-outputs so it reuses oS
      'hydra-iterate.js',   // hydra@home: iterate, fromText, stack, when, every, seed/rand/pick
      'hydra-instance.js',  // hydra@home: instance (grid instancing in one pass)
      'hydra-srcarray.js',  // hydra@home: src([o0, o1, ...], mode, ease) switching on the beat; after hydra-wrap
      'hydra-3d.js',        // hydra@home: cube, sphere, plane, cylinder, torus wrapping an output
      'hydra-apply.js'      // Ouroboros: applyShift(mask, ...) etc., masked color functions; last, so every color function gets one
    ]
    files.forEach((file) => {
      try {
        const req = new XMLHttpRequest()
        req.open('GET', `extensions/${file}`, false) // synchronous on purpose
        req.send()
        if (req.status !== 200) throw new Error(`HTTP ${req.status}`)
        // indirect eval runs the file in global scope, like a <script> tag
        ;(0, eval)(`${req.responseText}\n//# sourceURL=/extensions/${file}`)
      } catch (e) {
        console.error(`[ouroboros] could not load extension ${file}:`, e)
      }
    })
    if (window.oS && window.oS.setNearest) window.oS.setNearest()
  }

  // Local change: ask for the microphone only when a piece uses audio.
  // Stock Hydra starts audio analysis (getUserMedia) on load, so every visit
  // asked for the mic. Hydra is created with detectAudio off, and the global `a`
  // is a getter: the first read (a.fft, a.show(), () => a.fft[0], ...) creates
  // Hydra's Audio object, which asks for the mic. Comments and strings never
  // read it. Assigning to `a` (a = 5) replaces the getter with a plain value,
  // the same as overwriting the global in stock Hydra.
  // The camera needs no change: only initCam() asks for it.
  setupLazyAudio() {
    const hydra = this.hydra
    const start = () => {
      if (!hydra.synth.a) {
        hydra._initAudio()
        hydra.detectAudio = true // so tick() updates a.fft every frame
      }
      return hydra.synth.a
    }
    Object.defineProperty(window, 'a', {
      configurable: true,
      enumerable: true,
      get: start,
      set: (value) => {
        Object.defineProperty(window, 'a', { value, writable: true, configurable: true, enumerable: true })
      }
    })
    window.hydraHomeAudioStarted = () => !!hydra.synth.a
  }

  // Local change: shift() as in hydra-synth 1.4.0, the engine hydra.ojack.xyz loads.
  // The local engine is 1.3.27, whose shift() wraps every channel
  // (c2.a = fract(c2.a + a)), so an opaque pixel's alpha 1.0 became 0.0 and
  // anything shifted vanished under layer()/mult(). 1.4.0 adds fract(x) instead.
  // It's the only shader function that differs between the two versions.
  matchOnlineShift() {
    this.hydra.synth.setFunction({
      name: 'shift',
      type: 'color',
      inputs: [
        { type: 'float', name: 'r', default: 0.5 },
        { type: 'float', name: 'g', default: 0 },
        { type: 'float', name: 'b', default: 0 },
        { type: 'float', name: 'a', default: 0 }
      ],
      glsl: `   vec4 c2 = vec4(_c0);
   c2.r += fract(r);
   c2.g += fract(g);
   c2.b += fract(b);
   c2.a += fract(a);
   return vec4(c2.rgba);`
    })
  }

  // Local change: modulate(texture, amount = 0.1, direction = 0). The third input turns
  // the displacement by `direction` radians (counter-clockwise on screen). Stock modulate
  // pushes each pixel by the texture's (r, g) * amount; here that vector is rotated
  // first. direction 0 gives exactly the stock result (cos 0 = 1, sin 0 = 0), so old
  // patches are unchanged. Like any input it takes numbers, functions and arrays.
  addModulateDirection() {
    this.hydra.synth.setFunction({
      name: 'modulate',
      type: 'combineCoord',
      inputs: [
        { type: 'float', name: 'amount', default: 0.1 },
        { type: 'float', name: 'direction', default: 0 }
      ],
      glsl: `   vec2 d = _c0.xy * amount;
   float c = cos(direction);
   float s = sin(direction);
   return _st + vec2(c * d.x - s * d.y, s * d.x + c * d.y);`
    })
  }

  // Local change: grid views of the outputs.
  //   render()     2x2 grid of o0-o3 (same as stock Hydra)
  //   render(2)    2x2 grid of o0-o3
  //   render(3)    3x3 grid of o0-o8
  //   render(4)    4x4 grid of o0-o15
  //   render(o5)   one output full screen (unchanged)
  // Outputs fill the grid column by column, top to bottom, the same order as
  // stock render(): o0 top-left, o1 below it, then the next column.
  setupGridRender() {
    const hydra = this.hydra
    const regl = hydra.regl
    const precision = hydra.precision

    // draws one texture into a rectangle of the canvas
    const drawCell = regl({
      frag: `
      precision ${precision} float;
      varying vec2 uv;
      uniform sampler2D tex0;
      void main () {
        gl_FragColor = texture2D(tex0, vec2(1.0 - uv.x, uv.y));
      }`,
      vert: `
      precision ${precision} float;
      attribute vec2 position;
      varying vec2 uv;
      void main () {
        uv = position;
        gl_Position = vec4(1.0 - 2.0 * position, 0, 1);
      }`,
      attributes: { position: [[-2, 0], [0, -2], [2, 2]] },
      uniforms: { tex0: regl.prop('tex0') },
      viewport: regl.prop('viewport'),
      count: 3,
      depth: { enable: false }
    })

    let gridSize = 2
    const maxGrid = Math.floor(Math.sqrt(hydra.o.length))

    // hydra's tick() calls renderAll whenever it is in "render all" mode
    hydra.renderAll = () => {
      const W = hydra.canvas.width
      const H = hydra.canvas.height
      const n = gridSize
      for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
          // column by column, like stock render(): o0 top-left, o1 below it, ...
          const output = hydra.o[col * n + row]
          if (!output) continue
          // integer cell edges so neighbouring cells meet exactly
          const x0 = Math.round(col * W / n), x1 = Math.round((col + 1) * W / n)
          const y0 = Math.round(row * H / n), y1 = Math.round((row + 1) * H / n)
          drawCell({
            tex0: output.getCurrent(),
            // WebGL viewports count from the bottom edge
            viewport: { x: x0, y: H - y1, width: x1 - x0, height: y1 - y0 }
          })
        }
      }
    }

    const render = (target) => {
      // if this evaluation is still compiling a new patch, switch views together with it
      if (this.loader && this.loader.deferIfLoading(() => render(target))) return
      if (target === undefined || target === null) {
        gridSize = 2
        hydra.isRenderingAll = true
      } else if (typeof target === 'number') {
        const n = Math.round(target)
        if (n < 1 || n > maxGrid) {
          console.warn(`render(${target}): use a grid size from 1 to ${maxGrid}`)
          return
        }
        gridSize = n
        hydra.isRenderingAll = true
      } else {
        hydra.output = target
        hydra.isRenderingAll = false
      }
    }

    hydra.synth.render = render
    window.render = render
  }

  // Local change: hydra.setResolution() reallocates every output's buffers, which
  // blanks them, so feedback patches (anything using src(o0) etc.) start over
  // whenever the size changes, e.g. when the function reference panel opens.
  // Copy each buffer aside first, resize, then draw the copy back scaled to the
  // new size, so the running piece carries on where it was.
  resizeKeepingPictures(w, h) {
    const hydra = this.hydra
    const regl = hydra.regl
    if (!this.copyPicture) {
      this.copyPicture = regl({
        frag: `
          precision mediump float;
          varying vec2 uv;
          uniform sampler2D src;
          void main () { gl_FragColor = texture2D(src, uv); }`,
        vert: `
          precision mediump float;
          attribute vec2 position;
          varying vec2 uv;
          void main () {
            uv = position;
            gl_Position = vec4(2.0 * position - 1.0, 0, 1);
          }`,
        attributes: { position: regl.buffer([[-2, 0], [0, -2], [2, 2]]) },
        uniforms: { src: regl.prop('src') },
        framebuffer: regl.prop('dst'),
        depth: { enable: false },
        blend: { enable: false },
        count: 3
      })
    }
    const saved = []
    try {
      hydra.o.forEach((output) => output.fbos.forEach((fbo) => {
        const tex = regl.texture({ width: fbo.width, height: fbo.height, min: 'linear', mag: 'linear' })
        const copy = regl.framebuffer({ color: tex, depthStencil: false })
        try {
          this.copyPicture({ src: fbo.color[0], dst: copy })
        } catch (e) {
          copy.destroy()
          tex.destroy()
          throw e
        }
        saved.push([fbo, copy, tex])
      }))
    } catch (e) {
      console.warn('could not keep the picture while resizing', e)
    }
    hydra.setResolution(w, h)
    // buffers added by hydra-outputs' setBufferCount() aren't resized by Hydra
    hydra.o.forEach((output) => output.fbos.forEach((fbo) => {
      if (fbo.width !== w || fbo.height !== h) fbo.resize(w, h)
    }))
    saved.forEach(([fbo, copy, tex]) => {
      try { this.copyPicture({ src: tex, dst: fbo }) } catch (e) {}
      copy.destroy()
      // Local fix: regl's framebuffer.destroy() only drops the framebuffer's reference to
      // the texture; the texture itself must be destroyed too, or every resize leaked one
      // full-size texture per output buffer (32 with 16 outputs)
      tex.destroy()
    })
  }

  update(center) {
    return false
  }

  createElement({ width = window.innerWidth, height = window.innerHeight } = {}) {

    return html`<div style="width:100%;height:100%;">
        <canvas id="hydra-canvas" class="bg-black" style="image-rendering:pixelated; width:100%;height:100%" width="${width}" height="${height}"></canvas></div>`
  }
}
