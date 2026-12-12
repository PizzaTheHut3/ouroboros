// hydra@home: saves recordings from the record button (src/lib/recorder.js).
// A Vite plugin, so it runs inside the local Hydra server (localhost only).
//
//   POST /__hydra/recordings?start=&length=&width=&height=   body: the MP4 Chrome recorded
//        (width/height only name the size in warnings; the video keeps the size it was recorded at)
//        -> ffmpeg cuts `length` s from `start` (after the countdown) and re-encodes:
//           H.264 High, steady 60 fps, AAC, +faststart, into Videos\Ouroboros\ouroboros-<date>.mp4
//   GET  /__hydra/recordings/file?name=   the saved file (for the preview)
//   POST /__hydra/recordings/show?name=   opens Explorer with the file selected
//   POST /__hydra/recordings/discard?name= moves the file to the Recycle Bin

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

// New recordings go to Videos\Ouroboros. Clips made before the project was
// renamed (hydra-<date>.mp4 in Videos\Hydra) can still be previewed/shown/discarded.
const FOLDER = path.join(os.homedir(), 'Videos', 'Ouroboros')
const OLD_FOLDER = path.join(os.homedir(), 'Videos', 'Hydra')
const NAME_RE = /^(ouroboros|hydra)-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(-\d+)?\.mp4$/
const MAX_BYTES = 500 * 1024 * 1024

const run = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) { err.stderr = stderr; reject(err) } else resolve(stdout)
  })
})

// ffmpeg on PATH, or the winget install (the server may start without the updated PATH)
let ffmpegPath = null
const findFfmpeg = async () => {
  if (ffmpegPath) return ffmpegPath
  const candidates = ['ffmpeg']
  const winget = path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages')
  try {
    fs.readdirSync(winget).filter((d) => d.startsWith('Gyan.FFmpeg')).forEach((d) => {
      fs.readdirSync(path.join(winget, d)).forEach((sub) => {
        candidates.push(path.join(winget, d, sub, 'bin', 'ffmpeg.exe'))
      })
    })
  } catch (e) {}
  for (const c of candidates) {
    try {
      await run(c, ['-version'])
      ffmpegPath = c
      return c
    } catch (e) {}
  }
  return null
}

const stamp = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
}

const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => {
    size += c.length
    if (size > MAX_BYTES) { reject(new Error('recording too large')); req.destroy() } else chunks.push(c)
  })
  req.on('end', () => resolve(Buffer.concat(chunks)))
  req.on('error', reject)
})

const send = (res, code, obj) => {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(obj))
}

const fileFromQuery = (req) => {
  const name = new URL(req.url, 'http://localhost').searchParams.get('name') || ''
  if (!NAME_RE.test(name)) return null
  const file = path.join(name.startsWith('hydra-') ? OLD_FOLDER : FOLDER, name)
  return fs.existsSync(file) ? file : null
}

// seconds into the clip where Chrome's video first stops for more than half a
// second (or ends early), or null
const firstFreeze = async (file, start, length) => {
  const ffprobe = (await findFfmpeg()).replace(/ffmpeg(\.exe)?$/i, (m, ext) => 'ffprobe' + (ext || ''))
  const out = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file])
  const times = out.trim().split(/\s+/).map(Number).filter(Number.isFinite).sort((a, b) => a - b)
  const end = start + length
  let prev = start
  for (const t of times) {
    if (t <= start) { prev = start; continue }
    if (t > end) break
    if (t - prev > 0.5) return prev - start
    prev = t
  }
  return end - prev > 0.5 ? prev - start : null
}

// Local fix: only Ouroboros's own page may use these endpoints. Without this, any website
// open in the browser could post to localhost:5173 and open Explorer windows, fill the disk
// with uploads, or send recordings (their names are just timestamps) to the Recycle Bin.
// Browsers send Sec-Fetch-Site and, for POSTs, Origin, so a cross-site request is
// recognisable; requests without either (curl, old browsers) are let through.
const fromOwnPage = (req) => {
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.origin
  if (!origin) return true
  try { return new URL(origin).host === req.headers.host } catch (e) { return false }
}

export default function recordingsPlugin () {
  return {
    name: 'hydra-home-recordings',
    configureServer (server) {
      server.middlewares.use('/__hydra/recordings', async (req, res) => {
        try {
          if (!fromOwnPage(req)) return send(res, 403, { error: 'only the Ouroboros page can use this' })
          const route = req.url.split('?')[0]

          if (route === '/file' && req.method === 'GET') {
            const file = fileFromQuery(req)
            if (!file) return send(res, 404, { error: 'no such recording' })
            res.setHeader('Content-Type', 'video/mp4')
            res.setHeader('Content-Length', fs.statSync(file).size)
            fs.createReadStream(file).pipe(res)
            return
          }

          if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })

          if (route === '/show') {
            const file = fileFromQuery(req)
            if (!file) return send(res, 404, { error: 'no such recording' })
            execFile('explorer.exe', [`/select,${file}`], { windowsHide: false }, () => {})
            return send(res, 200, { ok: true })
          }

          if (route === '/discard') {
            const file = fileFromQuery(req)
            if (!file) return send(res, 404, { error: 'no such recording' })
            const ps = `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${file.replace(/'/g, "''")}', 'OnlyErrorDialogs', 'SendToRecycleBin')`
            await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps])
            return send(res, 200, { ok: true })
          }

          if (route !== '/' && route !== '') return send(res, 404, { error: 'unknown' })

          const body = await readBody(req)
          if (!body.length) return send(res, 400, { error: 'empty recording' })
          fs.mkdirSync(FOLDER, { recursive: true })
          let name = `ouroboros-${stamp()}.mp4`
          for (let n = 2; fs.existsSync(path.join(FOLDER, name)); n++) name = `ouroboros-${stamp()}-${n}.mp4`
          const out = path.join(FOLDER, name)
          const raw = path.join(FOLDER, `.incoming-${process.pid}-${Date.now()}.mp4`)
          fs.writeFileSync(raw, body)

          const query = new URL(req.url, 'http://localhost').searchParams
          const num = (k, d) => { const v = Number(query.get(k)); return Number.isFinite(v) && v >= 0 ? v : d }
          const start = num('start', 0)
          // up to 180 s: the longest the record button offers (src/lib/recording-options.js)
          const length = Math.min(num('length', 30), 180)
          const w = Math.round(num('width', 0))
          const h = Math.round(num('height', 0))
          const sizeText = w > 0 && h > 0 && w <= 8192 && h <= 8192 ? `${w}x${h}` : 'this size'

          const ffmpeg = await findFfmpeg()
          let warning = null
          if (ffmpeg) {
            try {
              // the chosen length after the countdown, re-encoded: H.264 High at a steady 60 fps
              // (Chrome's file has a variable frame rate) and AAC sound
              await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw,
                '-ss', start.toFixed(3), '-t', length.toFixed(3),
                '-map', '0:v:0', '-map', '0:a?',
                '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                '-crf', '17', '-maxrate', '20M', '-bufsize', '40M', '-fps_mode', 'cfr', '-r', '60',
                '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
              // did the picture keep going? (a hidden window stops Chrome capturing it)
              try {
                const at = await firstFreeze(raw, start, length)
                if (at !== null) {
                  warning = `the picture freezes at ${at.toFixed(1)} s. Either the recording window was covered or minimized, or the patch was too heavy for the GPU at ${sizeText}`
                }
              } catch (e) {}
              fs.unlinkSync(raw)
            } catch (e) {
              fs.renameSync(raw, out)
              warning = `ffmpeg couldn't convert it, so this is Chrome's original file (${String(e.stderr || e.message).trim().split('\n')[0]})`
            }
          } else {
            fs.renameSync(raw, out)
            warning = "ffmpeg wasn't found, so this is Chrome's original file"
          }
          return send(res, 200, { name, path: out, folder: FOLDER, bytes: fs.statSync(out).size, warning })
        } catch (e) {
          return send(res, 500, { error: e.message })
        }
      })
    }
  }
}
