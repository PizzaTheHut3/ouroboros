// hydra@home: picks the recording frame rate from how long each frame takes.
// Used by src/lib/recorder.js. Heavy patches at 1080x1920 (or another recording size) can take longer than
// a 60 fps frame (16.7 ms); then the recording used to skip frames and stall.
// This drops to 30 or 20 fps while a patch is too heavy and comes back up when
// there's room again, so the picture keeps moving instead of freezing.
//
// frame(costMs, now) is called once per drawn frame with how long that frame took
// (Hydra's draw + the capture copy, until the GPU had finished). It looks at the
// slowest frames of the last 30 (90th percentile), so a single hiccup doesn't
// change anything:
//   - step down when they use more than 90% of the current frame time
//   - step up when they'd use less than 70% of the faster rate's frame time for 2 s
// The gap between 90% and 70% keeps it from flipping back and forth.

export const FPS_LEVELS = [60, 30, 20]
const WINDOW = 30 // frames looked at
const MIN_FRAMES = 10 // frames before a decision
const DOWN_AT = 0.9
const UP_AT = 0.7
const UP_AFTER_MS = 2000

const p90 = (values) => {
  const s = values.slice().sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]
}

export function createFrameRateController ({ onChange = () => {} } = {}) {
  let level = 0
  let costs = []
  let sinceChange = 0
  let upOkSince = null

  const change = (to, now) => {
    level = to
    sinceChange = 0
    upOkSince = null
    onChange(FPS_LEVELS[level], now)
  }

  return {
    get fps () { return FPS_LEVELS[level] },
    // for when frame costs can't be measured: step down one rate (never back up)
    stepDown (now) { if (level < FPS_LEVELS.length - 1) change(level + 1, now) },
    get slowFrameMs () { return costs.length ? p90(costs) : 0 },
    frame (costMs, now) {
      if (!Number.isFinite(costMs) || costMs < 0) return
      costs.push(costMs)
      if (costs.length > WINDOW) costs.shift()
      sinceChange++
      if (costs.length < MIN_FRAMES) return
      const slow = p90(costs)
      const budget = 1000 / FPS_LEVELS[level]
      if (level < FPS_LEVELS.length - 1 && sinceChange >= MIN_FRAMES && slow > budget * DOWN_AT) {
        change(level + 1, now)
        return
      }
      if (level > 0) {
        const faster = 1000 / FPS_LEVELS[level - 1]
        if (slow < faster * UP_AT) {
          if (upOkSince === null) upOkSince = now
          if (now - upOkSince >= UP_AFTER_MS) change(level - 1, now)
        } else {
          upOkSince = null
        }
      }
    },
  }
}

// "recorded at 30 fps from 4.2 s to 12.0 s and 20 fps from 12.0 s to 30.0 s",
// or null when it was 60 fps throughout. segments: [{ fps, from, to }] in seconds.
export function describeFrameRates (segments, sizeText = '1080x1920') {
  const slow = segments.filter((s) => s.fps < FPS_LEVELS[0] && s.to - s.from >= 0.05)
  if (!slow.length) return null
  const total = segments.reduce((a, s) => a + (s.to - s.from), 0)
  const slowTime = slow.reduce((a, s) => a + (s.to - s.from), 0)
  const parts = slow.map((s) => `${s.fps} fps from ${s.from.toFixed(1)} s to ${s.to.toFixed(1)} s`)
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0]
  const whole = slowTime >= total - 0.1
  const lowest = Math.min(...slow.map((s) => s.fps))
  return whole && slow.length === 1
    ? `this patch was too heavy for 60 fps at ${sizeText}, so it recorded at ${lowest} fps the whole time (the MP4 is still 60 fps; frames are repeated, so motion is a little less smooth)`
    : `this patch was too heavy for 60 fps at times, so it recorded at ${list} (the MP4 is still 60 fps; frames are repeated in those parts)`
}
