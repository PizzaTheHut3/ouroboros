// hydra@home: compile new patches in the background.
//
// Stock Hydra compiles a patch's shader inside `.out()`. WebGL compiling and
// linking blocks the page until the GPU driver finishes, so a big patch freezes
// the whole editor (and the visuals) for as long as that takes.
//
// This replaces `.out()` so that:
//   1. the new shader is compiled with KHR_parallel_shader_compile, which lets
//      the driver work in the background while we poll "done yet?" each frame
//   2. the current patch keeps playing in the meantime
//   3. when every shader from one evaluation is ready, all of those outputs
//      (and any render() call from the same evaluation) switch over on the same
//      frame, so a multi-output patch appears all at once
//   4. regl then compiles the same, already-compiled source, which the browser's
//      shader cache answers quickly
//
// A job can also hold several shaders for one output plus a `chooser` function
// (used by hydra-iterate's array inputs: iterate([2, 4, 6], ...)). All of them
// are compiled before anything is shown; afterwards the output draws
// variants[chooser()] each frame, so switching between them costs nothing.
//
// A shader that fails to compile leaves the current patch running and shows the
// compile error in the editor's log line.
//
// Without the extension (or if anything here throws) it falls back to stock behaviour.
//
// onProgress({ loading, elapsedMs }) is called every frame while something is
// loading, and once with loading = 0 when it finishes or is cancelled.

// Shaders bigger than this get a heads-up in the editor log line (onWarn).
// Chained modulate() repeats the whole chain, so generated patches can grow fast:
// ~43 KB took over 45 s to compile in testing.
const LARGE_SHADER_CHARS = 30000
// Shaders bigger than this are refused instead of compiled: the driver would be
// busy for minutes, and a GPU compile can't be aborted once started (cancel only
// stops waiting for it), so it would also hold up every later compile.
const MAX_SHADER_CHARS = 1000000

export default function setupBackgroundCompile (hydra, { onError = () => {}, onWarn = () => {}, onProgress = () => {} } = {}) {
  const gl = hydra.regl._gl
  const ext = gl.getExtension('KHR_parallel_shader_compile')
  const proto = hydra.generator && hydra.generator.sourceClass && hydra.generator.sourceClass.prototype
  if (!ext || !proto || typeof proto.out !== 'function') {
    console.log('[ouroboros] background compile unavailable, using normal compile')
    return null
  }

  const stockOut = proto.out

  // batches[0] is the oldest evaluation still loading. A batch is "open" until the
  // current synchronous evaluation finishes, so everything one run of code does
  // lands in the same batch.
  const batches = []
  let openBatch = null
  let polling = false
  // hydra@home: after the next Hydra frame, whichever window drives it (display mode)
  const nextFrame = (cb) => (window.hydraHomeRequestFrame || requestAnimationFrame)(cb)

  // ---- raw GL programs -----------------------------------------------------

  const startCompile = (vertSrc, fragSrc) => {
    const vs = gl.createShader(gl.VERTEX_SHADER)
    gl.shaderSource(vs, vertSrc)
    gl.compileShader(vs)
    const fs = gl.createShader(gl.FRAGMENT_SHADER)
    gl.shaderSource(fs, fragSrc)
    gl.compileShader(fs)
    const program = gl.createProgram()
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    // no status queries here: those would block until the driver finishes
    return { vs, fs, program }
  }

  const partReady = (p) => gl.getProgramParameter(p.program, ext.COMPLETION_STATUS_KHR)
  const isReady = (job) => job.parts.every(partReady)

  const partError = (p) => {
    if (gl.getProgramParameter(p.program, gl.LINK_STATUS)) return null
    return (
      gl.getShaderInfoLog(p.fs) ||
      gl.getShaderInfoLog(p.vs) ||
      gl.getProgramInfoLog(p.program) ||
      'shader could not compile'
    ).trim()
  }
  const errorOf = (job) => {
    for (const p of job.parts) {
      const e = partError(p)
      if (e) return e
    }
    return null
  }

  const deletePart = (p) => {
    try {
      gl.deleteProgram(p.program)
      gl.deleteShader(p.vs)
      gl.deleteShader(p.fs)
    } catch (e) {}
  }

  // Deleting a program the driver is still compiling makes Chrome's GPU process
  // wait for that compile, which stalls the next GL call (measured: a 7.6 s frame).
  // So abandoned programs (cancelled or replaced) are only deleted once the driver
  // reports them complete, checked without blocking on each frame.
  const orphans = []
  const freeJob = (job) => {
    job.parts.forEach((p) => {
      if (partReady(p)) deletePart(p)
      else orphans.push(p)
    })
  }
  const reapOrphans = () => {
    for (let i = orphans.length - 1; i >= 0; i--) {
      if (partReady(orphans[i])) { deletePart(orphans[i]); orphans.splice(i, 1) }
    }
  }

  // ---- batches ---------------------------------------------------------------

  const getOpenBatch = () => {
    if (!openBatch) {
      openBatch = { jobs: new Map(), afterSwap: [], started: performance.now() }
      batches.push(openBatch)
      // close the batch once the current evaluation has finished running
      setTimeout(() => { openBatch = null }, 0)
    }
    return openBatch
  }

  // Installs a finished job on its output.
  const install = (output, job) => {
    // Shader Park patches clear the output every frame (job.clearEachFrame).
    // Any other patch puts the normal per-frame tick back, so feedback works again.
    if (Object.prototype.hasOwnProperty.call(output, 'tick')) delete output.tick
    if (job.clearEachFrame) {
      output.tick = function (props) {
        output.regl.clear({ color: [0, 0, 0, 1], framebuffer: output.getTexture() })
        output.draw(props)
      }
    }
    if (!job.chooser) {
      output.render(job.glslList[0]) // regl compiles the same (now cached) source
      return
    }
    // several variants: build a regl draw command for each, then pick one per frame
    const draws = job.glslList.map((glsl) => {
      output.render(glsl)
      return output.draw
    })
    const chooser = job.chooser
    output.draw = function (props) {
      let i = 0
      try { i = chooser() } catch (e) {}
      i = ((Math.floor(i) % draws.length) + draws.length) % draws.length
      return draws[i](props)
    }
  }

  const swap = (batch) => {
    batch.jobs.forEach((job, output) => {
      const error = errorOf(job)
      if (error) {
        console.log('shader could not compile', error)
        onError(error)
      } else {
        try {
          install(output, job)
        } catch (e) {
          console.log('shader could not compile', e)
          onError(String(e.message || e))
        }
      }
      freeJob(job)
    })
    batch.afterSwap.forEach((fn) => { try { fn() } catch (e) { console.error(e) } })
  }

  const poll = () => {
    reapOrphans()
    // apply finished batches in order, oldest first
    while (batches.length) {
      const batch = batches[0]
      if (batch === openBatch) break // still being filled by running code
      let ready = true
      batch.jobs.forEach((job) => { if (!isReady(job)) ready = false })
      if (!ready) break
      batches.shift()
      swap(batch)
    }
    report()
    if (batches.length || orphans.length) nextFrame(poll)
    else polling = false
  }

  const pendingCount = () => batches.reduce((n, b) => {
    let c = 0
    b.jobs.forEach((job) => { c += job.parts.length })
    return n + c
  }, 0)

  const report = () => {
    const loading = pendingCount()
    const elapsedMs = loading ? performance.now() - batches[0].started : 0
    try { onProgress({ loading, elapsedMs }) } catch (e) {}
  }

  // Drops everything still loading: the current patch stays on screen and
  // deferred render() calls from those evaluations are discarded.
  // (The GPU driver may still finish the abandoned compile in its own thread,
  // but nothing here waits for it or uses the result.)
  const cancel = () => {
    const dropped = pendingCount()
    batches.forEach((b) => b.jobs.forEach(freeJob))
    batches.length = 0
    openBatch = null
    report()
    startPolling() // keeps reaping abandoned programs
    return dropped
  }

  const startPolling = () => {
    if (!polling) {
      polling = true
      nextFrame(poll)
    }
  }

  // ---- queueing ----------------------------------------------------------------

  // Size checks for a list of compiled-to-text passes. Returns false if refused.
  const sizeCheck = (glslList) => {
    const sizes = glslList.map((g) => g[0].frag.length)
    const biggest = Math.max(...sizes)
    if (biggest > MAX_SHADER_CHARS) {
      onError(`patch is too large (~${Math.round(biggest / 1000)} KB shader, limit ${MAX_SHADER_CHARS / 1000} KB): use fewer iterations or nested modulate()s`)
      return false
    }
    const total = sizes.reduce((a, b) => a + b, 0)
    if (total > LARGE_SHADER_CHARS) {
      const what = sizes.length > 1 ? `${sizes.length} shaders, ~${Math.round(total / 1000)} KB in total` : `~${Math.round(total / 1000)} KB`
      onWarn(`large shader (${what}): it may take a while to load; you can cancel it`)
    }
    return true
  }

  // Queue one or more shader variants for an output. With several variants,
  // chooser() returns which one to draw each frame once they're all loaded.
  const queue = (output, glslList, chooser = null, { clearEachFrame = false } = {}) => {
    if (!sizeCheck(glslList)) return

    let job
    try {
      job = { glslList, chooser, clearEachFrame, parts: glslList.map((g) => startCompile(output.vert, g[0].frag)) }
    } catch (e) {
      // anything unexpected: compile the normal (blocking) way
      try { install(output, { glslList, chooser, clearEachFrame }) } catch (err) { console.log('shader could not compile', err) }
      return
    }

    // a newer patch for this output replaces any older one still loading
    batches.forEach((b) => {
      const old = b.jobs.get(output)
      if (old) { freeJob(old); b.jobs.delete(output) }
    })
    getOpenBatch().jobs.set(output, job)
    startPolling()
  }

  // Builds the shader text like stock .out(); reports patches too big to build.
  const buildGlsl = (source, output) => {
    try {
      return source.glsl(output)
    } catch (e) {
      if (e instanceof RangeError) {
        onError('patch is too large to build: use fewer iterations or nested modulate()s')
        return null
      }
      throw e // other JS errors reach the editor as before
    } finally {
      source.synth.currentFunctions = []
    }
  }

  proto.out = function (_output) {
    const output = _output || this.defaultOutput
    if (!output) return stockOut.call(this, _output)
    const glsl = buildGlsl(this, output)
    if (glsl) queue(output, [glsl])
  }

  return {
    // render() called while code is still loading switches the view together
    // with the new patch instead of showing the old content first
    deferIfLoading (fn) {
      const batch = openBatch && openBatch.jobs.size ? openBatch : null
      if (!batch) return false
      batch.afterSwap.push(fn)
      return true
    },
    // for hydra-iterate: several shader variants for one output, switched by chooser()
    outVariants (sources, output, chooser) {
      output = output || sources[0].defaultOutput
      const glslList = []
      for (const s of sources) {
        const g = buildGlsl(s, output)
        if (!g) return
        glslList.push(g)
      }
      queue(output, glslList, chooser)
    },
    // ready-made render passes (used for Shader Park): [{ frag, uniforms }]
    outPasses (output, passes, opts) {
      queue(output, [passes], null, opts)
    },
    cancel,
    get loading () {
      return pendingCount()
    }
  }
}
