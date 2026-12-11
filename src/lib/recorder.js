// hydra@home: record 30 s of the piece with the computer's sound, as a vertical
// 1080x1920 MP4.
//
// - Picture: from the countdown on, Hydra renders at exactly 1080x1920
//   (window.hydraHomeSetRenderSize). After each Hydra frame the canvas is copied into
//   a 2D canvas whose captureStream() is recorded by MediaRecorder (Chrome encodes
//   H.264 + AAC MP4 with the GPU; WebCodecs' encoder was far too slow at this size).
// - Chrome only captures a canvas stream while its window is painted, and it stops
//   painting minimized or fully covered windows (that froze the first recordings
//   after a few seconds). So the capture canvas lives in the window you're looking
//   at: the display window when it's open and visible, otherwise the editor. If that
//   window gets hidden anyway, the REC box warns, and so does the result.
//   display.keepRunning() keeps Hydra itself drawing in any case.
// - Sound: Chrome's screen-share dialog with "Also share system audio". Only the
//   audio track is kept; the stream is reused, so Chrome asks once per session.
// - The recorder starts with the countdown, so the encoder is warmed up (its first
//   second used to stutter). The server (server/recordings.js) cuts exactly the 30 s
//   after the countdown and re-encodes with ffmpeg: H.264 High, steady 60 fps, AAC.
// - Adaptive frame rate (lib/adaptive-fps.js): each frame waits for the GPU to finish
//   and is timed; patches too heavy for 60 fps at 1080x1920 are drawn at 30 or 20 fps
//   (display.setFrameCap) instead of falling behind and stalling. The rates used are
//   logged and reported with the result. The display window's preview is made lighter
//   while recording (display.setLightPreview).

import { createFrameRateController, describeFrameRates } from './adaptive-fps.js'
import { createGpuFrameTimer } from './gpu-frame-timer.js'

const WIDTH = 1080
const HEIGHT = 1920
const SECONDS = 30
const COUNTDOWN = 3
const MIME_TYPES = [
  'video/mp4;codecs=avc1.64002A,mp4a.40.2',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4'
]

export function setupRecorder ({ display, onChange }) {
  let status = { phase: 'idle' } // idle | asking | countdown | recording | saving | done | error
  let audioStream = null
  let meter = null
  let job = null

  const set = (next) => {
    status = { ...status, ...next }
    onChange(status)
  }

  const liveAudio = () => {
    const track = audioStream && audioStream.getAudioTracks()[0]
    return track && track.readyState === 'live' ? track : null
  }

  // Ask Chrome for the computer's sound. Must run from a click.
  const askForAudio = async () => {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'monitor' },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        suppressLocalAudioPlayback: false
      },
      systemAudio: 'include',
      monitorTypeSurfaces: 'include',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude'
    })
    const track = stream.getAudioTracks()[0]
    // only the sound is used
    stream.getVideoTracks().forEach((t) => t.stop())
    if (!track) {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('no sound was shared. Click record again, choose "Entire screen" and turn on "Also share system audio"')
    }
    audioStream = new MediaStream([track])
    track.addEventListener('ended', () => {
      audioStream = null
      stopMeter()
    })
    startMeter()
  }

  // a level meter for the shared sound, so you can see it's coming through
  const startMeter = () => {
    stopMeter()
    try {
      const ac = new AudioContext()
      const source = ac.createMediaStreamSource(audioStream)
      const analyser = ac.createAnalyser()
      analyser.fftSize = 1024
      source.connect(analyser) // not connected to the speakers: no echo
      const buf = new Float32Array(analyser.fftSize)
      meter = {
        ac,
        level: () => {
          analyser.getFloatTimeDomainData(buf)
          let peak = 0
          for (let k = 0; k < buf.length; k++) peak = Math.max(peak, Math.abs(buf[k]))
          return peak
        }
      }
    } catch (e) {
      meter = null
    }
  }
  const stopMeter = () => {
    if (meter) meter.ac.close().catch(() => {})
    meter = null
  }

  // the window the capture canvas goes in: the one you can see
  const captureWindow = () => {
    const w = display.window && display.window()
    if (w && !w.closed && w.document.visibilityState === 'visible') return w
    return window
  }

  // withoutSound: only for testing (hydraHomeRecorder.startForTest()), records the
  // picture alone without asking to share the computer's sound
  const start = async ({ withoutSound = false } = {}) => {
    if (job || status.phase === 'asking' || status.phase === 'saving') return
    const mimeType = MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
    if (!mimeType) {
      set({ phase: 'error', error: 'this browser cannot record MP4 (use Chrome or Edge)' })
      return
    }
    try {
      if (!liveAudio() && !withoutSound) {
        set({ phase: 'asking', error: null })
        await askForAudio()
      }
    } catch (e) {
      const cancelled = e && (e.name === 'NotAllowedError' || e.name === 'AbortError')
      set({ phase: cancelled ? 'idle' : 'error', error: cancelled ? null : e.message })
      return
    }

    window.hydraHomeSetRenderSize({ width: WIDTH, height: HEIGHT })
    display.keepRunning(true)
    display.setFrameCap(60) // also caps screens faster than 60 Hz
    display.setLightPreview(true)
    const thisJob = { cancelled: false }
    job = thisJob
    try {
      record(thisJob, mimeType, withoutSound)
    } catch (e) {
      console.error(e)
      cleanUp(thisJob)
      set({ phase: 'error', error: e.message || String(e) })
    }
  }

  const cleanUp = (thisJob) => {
    window.hydraHomeSetRenderSize(null)
    display.keepRunning(false)
    display.setFrameCap(null)
    display.setLightPreview(false)
    if (job === thisJob) job = null
  }

  const record = (thisJob, mimeType, withoutSound = false) => {
    const win = captureWindow()
    const canvas = win.document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const ctx = canvas.getContext('2d', { alpha: false })
    const videoTrack = canvas.captureStream(0).getVideoTracks()[0]
    const hydraCanvas = window.hydraSynth.canvas
    const gl = window.hydraSynth.regl._gl

    // adaptive frame rate: which rates were used when (seconds after the countdown)
    let goAt = null // when the 30 s began (end of the countdown)
    const segments = []
    const fpsCtl = createFrameRateController({
      onChange: (fps, now) => {
        display.setFrameCap(fps)
        lastFrameAt = null
        if (goAt !== null) {
          const at = Math.max(0, (now - goAt) / 1000)
          const last = segments[segments.length - 1]
          if (last) last.to = at
          segments.push({ fps, from: at, to: null })
        }
        set({ fps })
      }
    })
    thisJob.segments = segments

    // Frame cost = the GPU's time for Hydra's drawing (lib/gpu-frame-timer.js).
    // Without the timer extension: count frames that arrive late (a missed screen
    // refresh) and step down when many do; it can't tell when to go back up then.
    const gpuTimer = createGpuFrameTimer(gl)
    const late = []
    let lastFrameAt = null
    const unhookStart = display.onFrameStart(() => { if (!gl.isContextLost()) gpuTimer.begin() })
    const unhookFrame = display.onFrame((frameStart) => {
      ctx.drawImage(hydraCanvas, 0, 0, WIDTH, HEIGHT)
      videoTrack.requestFrame()
      if (gl.isContextLost()) return
      gpuTimer.end()
      const now = performance.now()
      if (gpuTimer.supported) {
        gpuTimer.poll().forEach((ms) => fpsCtl.frame(ms, now))
      } else if (lastFrameAt !== null) {
        late.push(frameStart - lastFrameAt > 1.5 * (1000 / fpsCtl.fps))
        if (late.length > 30) late.shift()
        if (late.length >= 20 && late.filter(Boolean).length >= 6) { late.length = 0; fpsCtl.stepDown(now) }
      }
      lastFrameAt = frameStart
    })
    const unhook = () => { unhookStart(); unhookFrame(); gpuTimer.dispose() }

    const tracks = [videoTrack]
    const audio = withoutSound ? null : liveAudio()
    if (audio) tracks.push(audio)
    const chunks = []
    const Recorder = win.MediaRecorder || MediaRecorder
    const mr = new Recorder(new win.MediaStream(tracks), {
      mimeType,
      videoBitsPerSecond: 16000000,
      audioBitsPerSecond: 256000
    })
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }

    let recStart = null // when MediaRecorder started (its time 0)
    let hiddenFor = 0
    let ticker = null
    let timer = null
    let countdown = null
    // Chrome still calls a covered window "visible", so check that it's actually
    // being painted: its animation frames stop when it isn't
    let lastPaint = performance.now()
    const paintLoop = () => {
      if (win.closed || thisJob.done) return
      lastPaint = performance.now()
      win.requestAnimationFrame(paintLoop)
    }
    win.requestAnimationFrame(paintLoop)
    const hiddenNow = () => win.closed || win.document.visibilityState !== 'visible' || performance.now() - lastPaint > 1000

    mr.onstart = () => { recStart = performance.now() }
    mr.onstop = () => {
      thisJob.done = true
      if (thisJob.unlisten) thisJob.unlisten()
      unhook()
      videoTrack.stop()
      clearInterval(countdown)
      clearInterval(ticker)
      clearTimeout(timer)
      cleanUp(thisJob)
      if (thisJob.cancelled || goAt === null) { set({ phase: 'idle' }); return }
      const blob = new Blob(chunks, { type: 'video/mp4' })
      const startSec = Math.max(0, (goAt - (recStart || goAt)) / 1000)
      const lengthSec = Math.min(SECONDS, (performance.now() - goAt) / 1000)
      const last = segments[segments.length - 1]
      if (last) last.to = lengthSec
      const fpsNote = describeFrameRates(segments.filter((s) => s.from < lengthSec).map((s) => ({ ...s, to: Math.min(s.to, lengthSec) })))
      set({ phase: 'saving', previewUrl: null })
      save(blob, startSec, lengthSec, hiddenFor > 0, thisJob.contextLost, fpsNote)
    }

    thisJob.stop = () => { if (mr.state !== 'inactive') mr.stop() }

    // the graphics driver reset Hydra's WebGL context (the GPU was overloaded):
    // nothing more can be drawn, so stop and keep what was recorded
    const onLost = () => {
      thisJob.contextLost = true
      thisJob.stop()
    }
    gl.canvas.addEventListener('webglcontextlost', onLost)
    thisJob.unlisten = () => gl.canvas.removeEventListener('webglcontextlost', onLost)

    mr.start(1000)

    // countdown: the recorder is already running, so the encoder is warm at "go"
    let n = COUNTDOWN
    set({ phase: 'countdown', countdown: n, result: null, error: null, previewUrl: null, fps: fpsCtl.fps })
    countdown = setInterval(() => {
      if (thisJob.cancelled) { thisJob.stop(); return }
      n--
      if (n > 0) { set({ countdown: n }); return }
      clearInterval(countdown)
      goAt = performance.now()
      // the countdown already settled the frame rate; log from here
      segments.push({ fps: fpsCtl.fps, from: 0, to: null })
      timer = setTimeout(thisJob.stop, SECONDS * 1000)
      ticker = setInterval(() => {
        const hidden = hiddenNow()
        if (hidden) hiddenFor += 0.1
        set({ elapsed: Math.min(SECONDS, (performance.now() - goAt) / 1000), level: meter ? meter.level() : null, hidden })
      }, 100)
      set({ phase: 'recording', elapsed: 0, total: SECONDS, hasAudio: !!audio, hidden: hiddenNow(), inDisplay: win !== window, fps: fpsCtl.fps })
    }, 1000)
  }

  // the server cuts the 30 s and re-encodes it into Videos\Ouroboros
  const save = async (blob, startSec, lengthSec, wasHidden, contextLost, fpsNote) => {
    try {
      // hydra@home: the hosted copy (GitHub Pages) has no recordings server, so go straight to the download
      if (!import.meta.env.DEV) throw new Error('no local server in the hosted version')
      const q = `start=${startSec.toFixed(3)}&length=${lengthSec.toFixed(3)}`
      const res = await fetch(`/__hydra/recordings?${q}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'video/mp4' } })
      const info = await res.json()
      if (!res.ok) throw new Error(info.error || `HTTP ${res.status}`)
      info.fpsNote = fpsNote
      if (contextLost) info.warning = `the graphics card was overloaded and reset Hydra's drawing, so the recording stopped at ${lengthSec.toFixed(1)} s. Reload Hydra (F5) to draw again. Heavy patches are much slower at 1080x1920; a lighter patch, or fewer layers, avoids this`
      else if (wasHidden && !info.warning) info.warning = 'the picture stopped updating for part of the time (the recording window was covered, or the patch is too heavy for the GPU at 1080x1920)'
      set({ phase: 'done', result: info, previewUrl: `/__hydra/recordings/file?name=${encodeURIComponent(info.name)}` })
    } catch (e) {
      // no server endpoint: download Chrome's file instead (not trimmed)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const d = new Date()
      const pad = (k) => String(k).padStart(2, '0')
      a.download = `ouroboros-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}.mp4`
      a.href = url
      a.click()
      set({ phase: 'done', previewUrl: url, result: { name: a.download, downloaded: true, fpsNote, warning: `couldn't save through the Ouroboros server (${e.message}), so it was downloaded instead, untrimmed (it includes the countdown)` } })
    }
  }

  // the record button: start, or stop early (keeping what was recorded), or cancel the countdown
  const toggle = () => {
    if (status.phase === 'countdown' && job) { job.cancelled = true; return }
    if (status.phase === 'recording' && job && job.stop) { job.stop(); return }
    start()
  }

  const dismiss = () => {
    if (status.previewUrl && status.previewUrl.startsWith('blob:')) URL.revokeObjectURL(status.previewUrl)
    set({ phase: 'idle', result: null, previewUrl: null, error: null })
  }

  const api = {
    toggle,
    dismiss,
    // testing only: record the picture without asking to share the computer's sound
    startForTest: () => start({ withoutSound: true }),
    get status () { return status }
  }
  window.hydraHomeRecorder = api
  return api
}
