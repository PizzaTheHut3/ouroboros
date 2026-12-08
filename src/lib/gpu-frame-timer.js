// hydra@home: measures how long the GPU spends on each Hydra frame, with WebGL's
// EXT_disjoint_timer_query (TIME_ELAPSED). Used by the recorder's adaptive frame
// rate (src/lib/recorder.js, lib/adaptive-fps.js).
//
// Why not just wait for the GPU and time it on the clock? In Chrome that wait also
// includes the browser's own compositing of the page, so even a trivial patch looked
// like ~16 ms (one screen refresh), and light patches would have been recorded at
// 30 fps. The timer query counts only the commands between begin() and end().
//
//   const t = createGpuFrameTimer(gl)
//   t.supported            false when the browser doesn't offer the extension
//   t.begin() / t.end()    around one frame's drawing (no nesting)
//   t.poll()               frame times (ms) that have become available, oldest first;
//                          results arrive a frame or two later. Frames the GPU
//                          reports as "disjoint" (timer reset) are dropped.

const MAX_PENDING = 8

export function createGpuFrameTimer (gl) {
  const ext = gl && gl.getExtension('EXT_disjoint_timer_query')
  if (!ext) return { supported: false, begin () {}, end () {}, poll: () => [], dispose () {} }

  const pending = []
  let active = null

  return {
    supported: true,
    begin () {
      if (active || pending.length >= MAX_PENDING) return // results lagging: skip this frame
      active = ext.createQueryEXT()
      ext.beginQueryEXT(ext.TIME_ELAPSED_EXT, active)
    },
    end () {
      if (!active) return
      ext.endQueryEXT(ext.TIME_ELAPSED_EXT)
      pending.push(active)
      active = null
    },
    poll () {
      const out = []
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT)
      while (pending.length) {
        const q = pending[0]
        if (!ext.getQueryObjectEXT(q, ext.QUERY_RESULT_AVAILABLE_EXT)) break
        pending.shift()
        const ns = ext.getQueryObjectEXT(q, ext.QUERY_RESULT_EXT)
        ext.deleteQueryEXT(q)
        if (!disjoint) out.push(ns / 1e6)
      }
      return out
    },
    dispose () {
      if (active) { try { ext.endQueryEXT(ext.TIME_ELAPSED_EXT) } catch (e) {} ; ext.deleteQueryEXT(active); active = null }
      pending.splice(0).forEach((q) => ext.deleteQueryEXT(q))
    },
  }
}
