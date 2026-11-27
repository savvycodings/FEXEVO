import type { LandmarkPoint, PoseFrameRow } from '../../lib/techniquePose'

/**
 * Whole-body pose of a Smart 3D figure at one moment. The GLB figures have no skeleton, so
 * the swing is carried by turning, leaning and dropping the whole body.
 */
export type MotionSample = {
  /** Turn about the vertical axis, radians (0 = facing the camera). */
  yaw: number
  /** Sideways lean in the camera plane, radians. */
  tilt: number
  /** How far the body sinks, as a share of its height. */
  drop: number
}

/** Evenly spaced samples over the clip; `contactAt` is ball contact as a share of it. */
export type MotionTrack = { samples: MotionSample[]; contactAt: number }

const SAMPLES = 60
const DEG = Math.PI / 180
/** Swing window around contact, seconds. */
const BEFORE_CONTACT_S = 0.9
const AFTER_CONTACT_S = 0.5
const MIN_VIS = 0.4
const DEFAULT_CONTACT_AT = 0.65

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function ok(p: LandmarkPoint | undefined): p is LandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && (p!.visibility ?? 1) >= MIN_VIS
}

function mid(a: LandmarkPoint, b: LandmarkPoint) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function smooth(values: number[]): number[] {
  return values.map((_, i) => {
    const a = values[Math.max(0, i - 1)]!
    const b = values[i]!
    const c = values[Math.min(values.length - 1, i + 1)]!
    return (a + 2 * b + c) / 4
  })
}

function resample(times: number[], values: number[], count: number): number[] {
  const out: number[] = []
  const start = times[0]!
  const end = times[times.length - 1]!
  let j = 0
  for (let i = 0; i < count; i++) {
    const t = start + ((end - start) * i) / (count - 1)
    while (j < times.length - 2 && times[j + 1]! < t) j++
    const t0 = times[j]!
    const t1 = times[j + 1] ?? t0
    const k = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0
    out.push(values[j]! + ((values[j + 1] ?? values[j]!) - values[j]!) * k)
  }
  return out
}

/** Pose of the track at `t` (0..1), interpolated between samples. */
export function sampleTrack(track: MotionTrack, t: number): MotionSample {
  const { samples } = track
  const f = clamp(t, 0, 1) * (samples.length - 1)
  const i = Math.floor(f)
  const a = samples[i]!
  const b = samples[Math.min(samples.length - 1, i + 1)]!
  const k = f - i
  return {
    yaw: a.yaw + (b.yaw - a.yaw) * k,
    tilt: a.tilt + (b.tilt - a.tilt) * k,
    drop: a.drop + (b.drop - a.drop) * k,
  }
}

/**
 * The player's own swing from the MediaPipe frames: shoulder/hip line turn, torso lean and
 * hip drop, starting square to the camera. Null when too few frames see the torso.
 */
export function playerMotionTrack(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  side: 'LEFT' | 'RIGHT'
): MotionTrack | null {
  if (!frames?.length) return null
  const rate = fps && fps > 0 ? fps : 30
  const contact = impactFrame ?? frames[Math.floor(frames.length * DEFAULT_CONTACT_AT)]!.frame
  const from = contact - BEFORE_CONTACT_S * rate
  const to = contact + AFTER_CONTACT_S * rate
  const rows = frames.filter((f) => {
    if (f.frame < from || f.frame > to) return false
    const l = f.landmarks
    return ok(l.LEFT_SHOULDER) && ok(l.RIGHT_SHOULDER) && ok(l.LEFT_HIP) && ok(l.RIGHT_HIP)
  })
  if (rows.length < 6) return null

  const hasDepth = rows.every((f) => Number.isFinite(f.landmarks.LEFT_SHOULDER!.z) && Number.isFinite(f.landmarks.RIGHT_SHOULDER!.z))
  const torsoLen = (f: PoseFrameRow) => {
    const l = f.landmarks
    const s = mid(l.LEFT_SHOULDER!, l.RIGHT_SHOULDER!)
    const h = mid(l.LEFT_HIP!, l.RIGHT_HIP!)
    return Math.max(1e-3, Math.hypot(s.x - h.x, s.y - h.y))
  }
  // Without depth the turn is read from how narrow the shoulders/hips look.
  const widest = (a: string, b: string) =>
    Math.max(...rows.map((f) => Math.abs(f.landmarks[a]!.x - f.landmarks[b]!.x) / torsoLen(f)), 1e-3)
  const shoulderMax = widest('LEFT_SHOULDER', 'RIGHT_SHOULDER')
  const hipMax = widest('LEFT_HIP', 'RIGHT_HIP')
  const turnSign = side === 'LEFT' ? -1 : 1

  const lineYaw = (f: PoseFrameRow, a: string, b: string, max: number) => {
    const L = f.landmarks[a]!
    const R = f.landmarks[b]!
    if (hasDepth && Number.isFinite(L.z) && Number.isFinite(R.z)) return Math.atan2(L.z! - R.z!, L.x - R.x)
    const width = Math.abs(L.x - R.x) / torsoLen(f)
    const angle = Math.acos(clamp(width / max, 0, 1))
    // Coiled away from the ball before contact, unwound through it after.
    return (f.frame < contact ? -1 : 1) * turnSign * angle
  }

  const times = rows.map((f) => f.frame)
  const yaw = rows.map((f) => 0.6 * lineYaw(f, 'LEFT_SHOULDER', 'RIGHT_SHOULDER', shoulderMax) + 0.4 * lineYaw(f, 'LEFT_HIP', 'RIGHT_HIP', hipMax))
  const tilt = rows.map((f) => {
    const l = f.landmarks
    const s = mid(l.LEFT_SHOULDER!, l.RIGHT_SHOULDER!)
    const h = mid(l.LEFT_HIP!, l.RIGHT_HIP!)
    return Math.atan2(s.x - h.x, h.y - s.y)
  })
  const hipY = rows.map((f) => mid(f.landmarks.LEFT_HIP!, f.landmarks.RIGHT_HIP!).y)
  const topHip = Math.min(...hipY)
  // Torso is roughly 0.3 of standing height.
  const drop = rows.map((f, i) => ((hipY[i]! - topHip) / torsoLen(f)) * 0.3)

  const yaw0 = yaw[0]!
  const tilt0 = tilt[0]!
  const y = resample(times, smooth(smooth(yaw.map((v) => clamp(v - yaw0, -100 * DEG, 100 * DEG)))), SAMPLES)
  const tl = resample(times, smooth(smooth(tilt.map((v) => clamp(v - tilt0, -35 * DEG, 35 * DEG)))), SAMPLES)
  const dr = resample(times, smooth(drop.map((v) => clamp(v, 0, 0.12))), SAMPLES)
  const start = times[0]!
  const end = times[times.length - 1]!
  return {
    samples: y.map((v, i) => ({ yaw: v, tilt: tl[i]!, drop: dr[i]! })),
    contactAt: end > start ? clamp((contact - start) / (end - start), 0.05, 0.95) : DEFAULT_CONTACT_AT,
  }
}

const ease = (k: number) => k * k * (3 - 2 * k)

function phase(t: number, keys: [number, number][]): number {
  if (t <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!
    const [t0, v0] = keys[i - 1]!
    if (t <= t1) return v0 + (v1 - v0) * ease((t - t0) / Math.max(1e-6, t1 - t0))
  }
  return keys[keys.length - 1]![1]
}

/**
 * Ideal Form swing: unit turn back, then through contact into the follow-through, with
 * contact on the same beat as the player's so both figures hit together.
 */
export function idealMotionTrack(side: 'LEFT' | 'RIGHT', contactAt = DEFAULT_CONTACT_AT): MotionTrack {
  const s = side === 'LEFT' ? -1 : 1
  const c = clamp(contactAt, 0.2, 0.9)
  const back = c * 0.6
  const samples: MotionSample[] = []
  for (let i = 0; i < SAMPLES; i++) {
    const t = i / (SAMPLES - 1)
    samples.push({
      yaw: s * DEG * phase(t, [[0, 0], [back, -45], [c, 10], [1, 55]]),
      tilt: s * DEG * phase(t, [[0, 0], [back, -4], [c, 3], [1, 7]]),
      drop: phase(t, [[0, 0], [back, 0.025], [c, 0.035], [1, 0.012]]),
    })
  }
  return { samples, contactAt: c }
}
