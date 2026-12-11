// Ouroboros (hydra@home): a media folder of images, GIFs and videos, used by name.
//
//   s0.initImage("cat")        a still image, or an animated GIF / WebP / PNG, from the folder
//   s0.initVideo("clip")       a video from the folder
//   src(s0).out()
//
// The folder is chosen once in settings > media (File System Access API). Its handle is kept in
// IndexedDB, so it's remembered between sessions; Chrome may ask again for permission to read it
// (the settings page has a "reconnect" button, and a Ctrl+Enter run asks by itself).
//
// Speed: a still image is uploaded to the GPU once. An animated image is decoded up front, every
// frame into its own texture, so playing it only swaps which texture the source hands out (no
// upload per frame). Videos upload a frame only when the video has a new one (stock Hydra uploads
// every tick). Running the same line again (Ctrl+Enter) keeps what's loaded instead of reloading.
// Names that look like URLs (https://, /, ./, data:, blob:) go to stock Hydra unchanged, as does a
// name that isn't in the folder. See CLAUDE.md change 20.

const DB_NAME = 'ouroboros-media'
const DB_STORE = 'handles'
const DB_KEY = 'folder'

const MAX_FILES = 5000
const MAX_DEPTH = 5

// An animation whose frames together would take more GPU memory than this is played by decoding
// one frame at a time instead (slower: an upload per frame change, but bounded memory).
export const PRELOAD_LIMIT_BYTES = 256 * 1024 * 1024
// Decoded media no source uses any more is kept this long (hush() and re-running are instant),
// and dropped sooner if the total goes over CACHE_LIMIT_BYTES.
const IDLE_KEEP_MS = 30000
const CACHE_LIMIT_BYTES = 512 * 1024 * 1024

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'avif', 'svg', 'ico', 'apng']
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg', 'mkv']
const MIME = {
  png: 'image/png', apng: 'image/apng', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml',
  ico: 'image/x-icon'
}

const ext = (name) => {
  const m = /\.([^./\\]+)$/.exec(name)
  return m ? m[1].toLowerCase() : ''
}
const baseName = (name) => name.replace(/\.[^./\\]+$/, '')
export const kindOf = (name) => {
  const e = ext(name)
  if (e === 'gif') return 'gif'
  if (IMAGE_EXT.includes(e)) return 'image'
  if (VIDEO_EXT.includes(e)) return 'video'
  return null
}

// A string that should go to stock Hydra as a URL rather than be looked up in the folder.
export const looksLikeUrl = (s) => /^([a-z][a-z0-9+.-]*:|\/|\.\.?\/)/i.test(s)

// ---- IndexedDB (the folder handle) -----------------------------------------

function idb (mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(DB_STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(DB_STORE, mode)
      const req = fn(tx.objectStore(DB_STORE))
      tx.oncomplete = () => { db.close(); resolve(req && req.result) }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
  })
}
const saveHandle = (h) => idb('readwrite', (s) => s.put(h, DB_KEY))
const loadHandle = () => idb('readonly', (s) => s.get(DB_KEY))
const deleteHandle = () => idb('readwrite', (s) => s.delete(DB_KEY))

// ---- the folder ---------------------------------------------------------------

function createMediaFolder () {
  const listeners = new Set()
  const status = {
    supported: typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function',
    folderName: null,
    permission: 'none', // none | granted | prompt | denied | session (picked without saving)
    scanning: false,
    files: [], // { path, name, kind, code } sorted by path
    error: null,
    memoryBytes: 0
  }
  let handle = null // FileSystemDirectoryHandle
  let sessionFiles = null // File[] from the <input webkitdirectory> fallback (not remembered)
  let byKey = new Map() // lower-case path / file name / name without extension -> entry
  let lastScan = 0
  let ready = null // promise for the first restore + scan

  const changed = () => listeners.forEach((fn) => { try { fn(status) } catch (e) { console.error(e) } })

  function buildIndex (entries) {
    entries.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }))
    const counts = new Map()
    const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1)
    entries.forEach((e) => { bump(e.name.toLowerCase()); bump(baseName(e.name).toLowerCase()) })
    const map = new Map()
    const add = (k, e) => { if (!map.has(k)) map.set(k, e) }
    entries.forEach((e) => add(e.path.toLowerCase(), e))
    entries.forEach((e) => add(baseName(e.path).toLowerCase(), e))
    entries.forEach((e) => add(e.name.toLowerCase(), e))
    entries.forEach((e) => add(baseName(e.name).toLowerCase(), e))
    // the shortest name that finds this file (shown in settings, copied as code)
    entries.forEach((e) => {
      const short = baseName(e.name)
      e.code = counts.get(short.toLowerCase()) === 1 && map.get(short.toLowerCase()) === e
        ? short
        : (counts.get(e.name.toLowerCase()) === 1 && map.get(e.name.toLowerCase()) === e ? e.name : e.path)
    })
    byKey = map
    status.files = entries.map(({ path, name, kind, code }) => ({ path, name, kind, code }))
  }

  async function scan () {
    if (!handle && !sessionFiles) return
    status.scanning = true
    status.error = null
    changed()
    const entries = []
    try {
      if (sessionFiles) {
        sessionFiles.forEach((file) => {
          const rel = (file.webkitRelativePath || file.name).split('/').slice(1).join('/') || file.name
          const kind = kindOf(file.name)
          if (kind && entries.length < MAX_FILES) entries.push({ path: rel, name: file.name, kind, file })
        })
      } else {
        const walk = async (dir, prefix, depth) => {
          for await (const item of dir.values()) {
            if (entries.length >= MAX_FILES) return
            if (item.name.startsWith('.')) continue
            if (item.kind === 'directory') {
              if (depth < MAX_DEPTH) await walk(item, prefix + item.name + '/', depth + 1)
            } else {
              const kind = kindOf(item.name)
              if (kind) entries.push({ path: prefix + item.name, name: item.name, kind, handle: item })
            }
          }
        }
        await walk(handle, '', 0)
      }
      buildIndex(entries)
    } catch (e) {
      status.error = 'could not read the folder: ' + (e && e.message ? e.message : e)
      console.warn('[ouroboros] media folder:', e)
    }
    lastScan = performance.now()
    status.scanning = false
    changed()
  }

  async function checkPermission (ask) {
    if (!handle) return status.permission
    try {
      let p = await handle.queryPermission({ mode: 'read' })
      if (p !== 'granted' && ask) p = await handle.requestPermission({ mode: 'read' })
      status.permission = p
    } catch (e) {
      // requestPermission needs a click or key press; without one it throws
      status.permission = 'prompt'
    }
    changed()
    return status.permission
  }

  async function restore () {
    if (!status.supported || typeof indexedDB === 'undefined') return
    try {
      handle = await loadHandle()
    } catch (e) {
      handle = null
    }
    if (!handle) return
    status.folderName = handle.name
    if (await checkPermission(false) === 'granted') await scan()
    else changed()
  }

  const api = {
    status,
    onChange (fn) { listeners.add(fn); return () => listeners.delete(fn) },
    ready () { return ready || (ready = restore()) },

    // settings > media > choose folder (needs a click)
    async pick () {
      if (status.supported) {
        let h
        try {
          h = await window.showDirectoryPicker({ id: 'ouroboros-media', mode: 'read' })
        } catch (e) {
          if (e && e.name === 'AbortError') return false // cancelled
          throw e
        }
        handle = h
        sessionFiles = null
        status.folderName = h.name
        status.permission = 'granted'
        try { await saveHandle(h) } catch (e) { console.warn('[ouroboros] could not remember the media folder', e) }
        await scan()
        return true
      }
      // fallback: a one-off folder upload, not remembered after reload
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.webkitdirectory = true
        input.multiple = true
        input.addEventListener('change', async () => {
          const files = Array.from(input.files || [])
          if (!files.length) return resolve(false)
          sessionFiles = files
          handle = null
          status.folderName = (files[0].webkitRelativePath || '').split('/')[0] || 'folder'
          status.permission = 'session'
          await scan()
          resolve(true)
        })
        input.click()
      })
    },

    // settings > media > reconnect (needs a click)
    async reconnect () {
      if (await checkPermission(true) === 'granted') await scan()
      return status.permission
    },

    async forget () {
      handle = null
      sessionFiles = null
      byKey = new Map()
      status.folderName = null
      status.permission = 'none'
      status.files = []
      status.error = null
      try { await deleteHandle() } catch (e) {}
      changed()
    },

    rescan () { return scan() },

    // Finds a file by name. Resolves to { entry, file } or null (no folder, not found, no permission).
    // Called from initImage/initVideo, usually inside Ctrl+Enter's key press, which lets Chrome
    // show its permission prompt if the folder needs it again.
    async find (name) {
      const askNow = handle && status.permission === 'prompt'
      const asking = askNow ? checkPermission(true) : null // before any await, while the key press counts
      await api.ready()
      if (asking) {
        if (await asking === 'granted') await scan()
      }
      if (!handle && !sessionFiles) return null
      if (handle && status.permission !== 'granted') {
        return { error: `media folder "${status.folderName}" needs permission again: settings > media > reconnect` }
      }
      const key = String(name).trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
      let entry = byKey.get(key)
      if (!entry && performance.now() - lastScan > 1500) {
        await scan() // maybe the file was just added
        entry = byKey.get(key)
      }
      if (!entry) return null
      try {
        const file = entry.file || await entry.handle.getFile()
        return { entry, file }
      } catch (e) {
        // deleted or renamed since the scan
        await scan()
        const again = byKey.get(key)
        if (!again) return null
        return { entry: again, file: again.file || await again.handle.getFile() }
      }
    }
  }
  return api
}

export const mediaFolder = createMediaFolder()
if (typeof window !== 'undefined') window.hydraHomeMedia = mediaFolder

// ---- Hydra sources ------------------------------------------------------------

// Patches HydraSource's initImage / initVideo / clear / tick so named files come from the folder.
// `report(message, isError)` writes to the editor's bottom line.
export function installMediaSources (hydra, { report = () => {} } = {}) {
  const regl = hydra.regl
  const Source = hydra.s && hydra.s[0] && hydra.s[0].constructor
  if (!Source || Source.prototype._mediaFolderInstalled) return
  const proto = Source.prototype
  proto._mediaFolderInstalled = true
  const stock = { initImage: proto.initImage, initVideo: proto.initVideo, clear: proto.clear, tick: proto.tick }
  const synthTime = () => (hydra.synth && typeof hydra.synth.time === 'number' ? hydra.synth.time : performance.now() / 1000)

  // decoded media, shared between sources: key -> entry
  //   { key, kind: 'still' | 'frames' | 'stream', textures, durations, total, bytes, users: Set, idleSince }
  const cache = new Map()

  const videos = new Set() // video media in use (not cached: each source has its own element)

  const updateMemory = () => {
    let bytes = 0
    cache.forEach((c) => { bytes += c.bytes })
    videos.forEach((v) => { bytes += v.bytes || 0 })
    if (mediaFolder.status.memoryBytes !== bytes) {
      mediaFolder.status.memoryBytes = bytes
      mediaFolder.status.cached = cache.size
    }
  }

  const destroyEntry = (c) => {
    cache.delete(c.key)
    ;(c.textures || []).forEach((t) => { try { t.destroy() } catch (e) {} })
    c.textures = []
    if (c.decoder) { try { c.decoder.close() } catch (e) {} }
    updateMemory()
  }

  // drop idle entries after IDLE_KEEP_MS, or sooner while over the memory limit
  setInterval(() => {
    const now = performance.now()
    let total = 0
    cache.forEach((c) => { total += c.bytes })
    const idle = [...cache.values()].filter((c) => c.users.size === 0).sort((a, b) => a.idleSince - b.idleSince)
    idle.forEach((c) => {
      if (now - c.idleSince > IDLE_KEEP_MS || total > CACHE_LIMIT_BYTES) {
        total -= c.bytes
        destroyEntry(c)
      }
    })
  }, 5000)

  // what a source is showing
  function release (source) {
    const m = source._media
    if (!m) return
    source._media = null
    if (m.video) {
      const v = m.video
      videos.delete(m)
      try { v.pause(); v.removeAttribute('src'); v.load() } catch (e) {}
      if (m.url) URL.revokeObjectURL(m.url)
      if (m.ownTexture && source.tex !== m.ownTexture) { try { m.ownTexture.destroy() } catch (e) {} }
      m.dead = true
    }
    if (m.entry) {
      m.entry.users.delete(source)
      if (m.entry.users.size === 0) m.entry.idleSince = performance.now()
    }
    updateMemory()
  }

  function texParams (params) {
    return params && typeof params === 'object' ? params : {}
  }

  async function loadStill (file, params) {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const tex = regl.texture({ data: img, ...texParams(params) })
      return { kind: 'still', textures: [tex], bytes: img.naturalWidth * img.naturalHeight * 4, width: img.naturalWidth, height: img.naturalHeight }
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  // Animated GIF / WebP / PNG through WebCodecs' ImageDecoder (frames come out fully composited).
  // Returns null when the file isn't animated (or ImageDecoder can't read it).
  async function loadAnimation (file, params, onFirstFrame) {
    if (typeof window.ImageDecoder !== 'function') return null
    const type = file.type || MIME[ext(file.name)] || ''
    try { if (!type || !(await window.ImageDecoder.isTypeSupported(type))) return null } catch (e) { return null }
    const decoder = new window.ImageDecoder({ data: await file.arrayBuffer(), type })
    try {
      await decoder.tracks.ready
      const track = decoder.tracks.selectedTrack
      if (!track || !track.animated) { decoder.close(); return null }
      await decoder.completed
      const count = track.frameCount
      if (count <= 1) { decoder.close(); return null }
      const first = await decoder.decode({ frameIndex: 0 })
      const w = first.image.displayWidth
      const h = first.image.displayHeight
      const frameBytes = w * h * 4
      const p = texParams(params)
      const toTexture = async (frame) => {
        const bmp = await createImageBitmap(frame)
        frame.close()
        const t = regl.texture({ data: bmp, ...p })
        bmp.close()
        return t
      }
      // GIF delays under 20 ms play at 100 ms in browsers; do the same
      const ms = (frame) => {
        const d = frame.duration ? frame.duration / 1000 : 0
        return d < 11 ? 100 : d
      }
      const durations = [ms(first.image)]
      if (frameBytes * count > PRELOAD_LIMIT_BYTES) {
        // too big to keep every frame: decode one at a time into a single texture
        const tex = await toTexture(first.image)
        for (let i = 1; i < count; i++) {
          const r = await decoder.decode({ frameIndex: i })
          durations.push(ms(r.image))
          r.image.close()
        }
        return { kind: 'stream', textures: [tex], durations, decoder, count, bytes: frameBytes, width: w, height: h, shown: 0, busy: false, partial: true }
      }
      const textures = [await toTexture(first.image)]
      if (onFirstFrame) onFirstFrame(textures[0])
      for (let i = 1; i < count; i++) {
        const r = await decoder.decode({ frameIndex: i })
        durations.push(ms(r.image))
        textures.push(await toTexture(r.image))
      }
      decoder.close()
      return { kind: 'frames', textures, durations, bytes: frameBytes * count, width: w, height: h }
    } catch (e) {
      try { decoder.close() } catch (e2) {}
      throw e
    }
  }

  function finishTimeline (c) {
    if (!c.durations) return
    c.starts = []
    let t = 0
    c.durations.forEach((d) => { c.starts.push(t); t += d })
    c.total = t
  }

  function frameAt (c, timeSec) {
    const t = ((timeSec * 1000) % c.total + c.total) % c.total
    // binary search in the frame start times
    let lo = 0
    let hi = c.starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (c.starts[mid] <= t) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  async function loadVideo (source, file, params, token) {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.muted = true
    v.loop = true
    v.autoplay = true
    v.playsInline = true
    v.preload = 'auto'
    const m = { key: null, video: v, url, params: texParams(params), dirty: true, lastFrameCb: 0, lastTime: -1, ownTexture: null, bytes: 0 }
    await new Promise((resolve, reject) => {
      v.addEventListener('loadeddata', resolve, { once: true })
      v.addEventListener('error', () => reject(new Error('the browser could not play this video')), { once: true })
      v.src = url
    }).catch((e) => { URL.revokeObjectURL(url); throw e })
    if (source._mediaToken !== token) { // a newer call won
      v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url)
      return null
    }
    v.play().catch(() => {})
    m.ownTexture = regl.texture({ data: v, ...m.params })
    m.bytes = v.videoWidth * v.videoHeight * 4
    // upload only when the video presents a new frame
    if (typeof v.requestVideoFrameCallback === 'function') {
      const onFrame = () => {
        if (m.dead) return
        m.dirty = true
        m.lastFrameCb = performance.now()
        v.requestVideoFrameCallback(onFrame)
      }
      v.requestVideoFrameCallback(onFrame)
    }
    return m
  }

  function show (source, m, tex) {
    const old = source._media
    source._media = m
    source.src = m.video || null
    source.dynamic = false // our tick() does the work
    source.tex = tex
    if (old) {
      source._media = old
      release(source)
      source._media = m
    }
    updateMemory()
  }

  async function loadNamed (source, name, params, wanted) {
    const token = (source._mediaToken = (source._mediaToken || 0) + 1)
    const found = await mediaFolder.find(name)
    if (source._mediaToken !== token) return true
    if (!found) return false
    if (found.error) { report(found.error, true); return true }
    const { entry, file } = found
    const kind = entry.kind
    const key = `${entry.path}|${file.size}|${file.lastModified}|${JSON.stringify(params || {})}`
    // same file, same options, already on this source: keep playing
    if (source._media && source._media.key === key) return true
    // initImage("clip") plays the video and initVideo("photo") shows the image: the file decides
    try {
      if (kind === 'video') {
        const m = await loadVideo(source, file, params, token)
        if (!m) return true
        m.key = key
        videos.add(m)
        show(source, m, m.ownTexture)
        return true
      }
      let c = cache.get(key)
      if (!c) {
        let firstShown = false
        const anim = (kind === 'gif' || ['webp', 'png', 'apng', 'avif'].includes(ext(entry.name)))
          ? await loadAnimation(file, params, (tex) => {
            // show the first frame while the rest decode
            if (source._mediaToken === token) {
              const temp = { key: null, entry: null }
              show(source, temp, tex)
              firstShown = true
            }
          })
          : null
        c = anim || await loadStill(file, params)
        c.key = key
        c.users = new Set()
        c.idleSince = performance.now()
        finishTimeline(c)
        if (firstShown && source._media && source._media.key === null) source._media = null
        // another source may have loaded the same file meanwhile
        const raced = cache.get(key)
        if (raced) { destroyEntryLater(c); c = raced } else cache.set(key, c)
      }
      if (source._mediaToken !== token) {
        if (c.users.size === 0) c.idleSince = performance.now()
        return true
      }
      const m = { key, entry: c }
      c.users.add(source)
      const tex = c.kind === 'frames' ? c.textures[frameAt(c, synthTime())] : c.textures[0]
      show(source, m, tex)
      if (c.bytes > 64 * 1048576 || c.kind === 'stream') {
        report(`${entry.name}: ${c.width}×${c.height}, ${c.durations ? c.durations.length + ' frames' : ''} ` +
          (c.kind === 'stream' ? '(too big to keep in memory, decoded as it plays: slower)' : `uses ${Math.round(c.bytes / 1048576)} MB`), false)
      }
      return true
    } catch (e) {
      report(`could not load ${entry.name}: ${e && e.message ? e.message : e}`, true)
      return true
    }
  }

  function destroyEntryLater (c) {
    ;(c.textures || []).forEach((t) => { try { t.destroy() } catch (e) {} })
    if (c.decoder) { try { c.decoder.close() } catch (e) {} }
  }

  function routed (stockFn, wanted) {
    return function (url = '', params) {
      if (typeof url !== 'string' || !url.trim() || looksLikeUrl(url.trim())) {
        this._mediaToken = (this._mediaToken || 0) + 1
        release(this)
        return stockFn.call(this, url, params)
      }
      const source = this
      loadNamed(source, url, params, wanted).then((handled) => {
        if (handled) return
        // not in the media folder: stock behaviour (a relative URL on this server)
        if (mediaFolder.status.folderName) report(`"${url}" isn't in the media folder; trying it as a web address`, false)
        release(source)
        stockFn.call(source, url, params)
      }).catch((e) => {
        console.error('[ouroboros] media:', e)
        report(String(e && e.message ? e.message : e), true)
      })
    }
  }

  proto.initImage = routed(stock.initImage, 'image')
  proto.initVideo = routed(stock.initVideo, 'video')

  proto.clear = function () {
    this._mediaToken = (this._mediaToken || 0) + 1
    const m = this._media
    const result = stock.clear.call(this) // replaces this.tex with a 1×1 texture
    if (m) {
      this._media = m
      release(this)
    }
    return result
  }

  proto.tick = function (time) {
    const m = this._media
    if (!m) return stock.tick.call(this, time)
    if (m.video) {
      const v = m.video
      if (v.readyState < 2) return
      // with requestVideoFrameCallback: only new frames. If its callbacks stop (this window is
      // hidden while the display window drives the frames), fall back to "the time moved".
      const cbAlive = performance.now() - m.lastFrameCb < 250
      const fresh = cbAlive ? m.dirty : v.currentTime !== m.lastTime
      if (!fresh) return
      m.dirty = false
      m.lastTime = v.currentTime
      const t = m.ownTexture
      if (v.videoWidth !== t.width || v.videoHeight !== t.height) {
        t({ data: v, ...m.params }) // reallocates at the new size
        m.bytes = v.videoWidth * v.videoHeight * 4
      } else {
        t.subimage(v)
      }
      return
    }
    const c = m.entry
    if (!c || !c.durations) return
    if (c.kind === 'frames') {
      this.tex = c.textures[frameAt(c, synthTime())]
    } else if (c.kind === 'stream') {
      const i = frameAt(c, synthTime())
      if (i === c.shown || c.busy) return
      c.busy = true
      c.decoder.decode({ frameIndex: i }).then(async ({ image }) => {
        const bmp = await createImageBitmap(image)
        image.close()
        if (c.textures[0]) c.textures[0].subimage(bmp)
        bmp.close()
        c.shown = i
      }).catch(() => {}).then(() => { c.busy = false })
    }
  }

  return { cacheSize: () => cache.size }
}
