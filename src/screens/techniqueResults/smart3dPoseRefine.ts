import type { PoseFrameRow, WorldLandmarkPoint } from '../../lib/techniquePose'

/**
 * Clip-level clean-up of MediaPipe tracks BEFORE they drive the mesh. Everything here is
 * measured from the clip itself (no per-shot constants), so it works for any video:
 *
 * 1. Confidence per joint = landmark visibility × "does this limb still have its real
 *    length?" (a bone's length cannot change, so frames where it does are tracker errors,
 *    typically motion blur / occlusion during the swing).
 * 2. Zero-lag, confidence-weighted Gaussian smoothing over neighbouring frames — shaky or
 *    wrong samples are filled from confident neighbours instead of being drawn as jitter.
 * 3. Limb direction refinement: the 2D image is far more accurate than the estimated world
 *    x/y for visible limbs, while world gives depth. So the arm's on-screen direction is
 *    pulled toward the image (aspect ratio is recovered from the clip itself) and the
 *    depth / foreshortening is kept from world. This stops the occluded arm from
 *    swinging out toward the camera when the video shows it staying in.
 */

type Vec3 = { x: number; y: number; z: number }

/** Parent → child links whose on-screen direction is taken from the image (processed in order). */
const LIMB_LINKS: Array<[string, string]> = [
  ['LEFT_SHOULDER', 'LEFT_ELBOW'],
  ['LEFT_ELBOW', 'LEFT_WRIST'],
  ['RIGHT_SHOULDER', 'RIGHT_ELBOW'],
  ['RIGHT_ELBOW', 'RIGHT_WRIST'],
  ['LEFT_HIP', 'LEFT_KNEE'],
  ['LEFT_KNEE', 'LEFT_ANKLE'],
  ['LEFT_ANKLE', 'LEFT_HEEL'],
  ['LEFT_ANKLE', 'LEFT_FOOT_INDEX'],
  ['RIGHT_HIP', 'RIGHT_KNEE'],
  ['RIGHT_KNEE', 'RIGHT_ANKLE'],
  ['RIGHT_ANKLE', 'RIGHT_HEEL'],
  ['RIGHT_ANKLE', 'RIGHT_FOOT_INDEX'],
]
/** Bone segments whose length must stay constant (parent, child). */
const RIGID_SEGMENTS: Array<[string, string]> = [
  ['LEFT_SHOULDER', 'LEFT_ELBOW'],
  ['LEFT_ELBOW', 'LEFT_WRIST'],
  ['RIGHT_SHOULDER', 'RIGHT_ELBOW'],
  ['RIGHT_ELBOW', 'RIGHT_WRIST'],
  ['LEFT_HIP', 'LEFT_KNEE'],
  ['LEFT_KNEE', 'LEFT_ANKLE'],
  ['RIGHT_HIP', 'RIGHT_KNEE'],
  ['RIGHT_KNEE', 'RIGHT_ANKLE'],
]

const SMOOTH_SIGMA_STEPS = 1.6
/**
 * Clips with no metric world joints (image-only) carry far more frame-to-frame noise: a small
 * pixel error is amplified into limb depth / knee angle. Smooth those harder (still well under
 * a swing's duration, so contact and follow-through keep their shape).
 */
const SMOOTH_SIGMA_STEPS_IMAGE_ONLY = 2.5
const MIN_CONF = 0.02

function median(values: number[]): number {
  if (!values.length) return NaN
  const a = [...values].sort((x, y) => x - y)
  const mid = a.length >> 1
  return a.length % 2 ? a[mid]! : 0.5 * (a[mid - 1]! + a[mid]!)
}

function vis(row: PoseFrameRow, name: string): number {
  const p = row.landmarks[name]
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return 0
  return Math.max(0, Math.min(1, p.visibility ?? 1))
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function medianFrameStep(frames: PoseFrameRow[]): number {
  const steps: number[] = []
  for (let i = 1; i < frames.length; i++) {
    const d = frames[i]!.frame - frames[i - 1]!.frame
    if (d > 0) steps.push(d)
  }
  const m = median(steps)
  return Number.isFinite(m) && m > 0 ? m : 1
}

/** Per-frame, per-joint trust in [MIN_CONF, 1]. */
function buildConfidence(frames: PoseFrameRow[]): Array<Map<string, number>> {
  const conf = frames.map((row) => {
    const m = new Map<string, number>()
    for (const name of Object.keys(row.landmarks)) {
      const v = vis(row, name)
      m.set(name, Math.max(MIN_CONF, v * v))
    }
    return m
  })

  for (const [parent, child] of RIGID_SEGMENTS) {
    const lens: number[] = []
    for (const row of frames) {
      const a = row.world?.[parent]
      const b = row.world?.[child]
      if (a && b && vis(row, parent) > 0.5 && vis(row, child) > 0.5) lens.push(dist3(a, b))
    }
    if (lens.length < 5) continue
    const ref = median(lens)
    if (!(ref > 1e-4)) continue
    frames.forEach((row, i) => {
      const a = row.world?.[parent]
      const b = row.world?.[child]
      if (!a || !b) return
      const dev = Math.abs(dist3(a, b) / ref - 1)
      // 0 error → 1, 20 % off → ~0.37, 40 % off → ~0.02
      const validity = Math.exp(-Math.pow(dev / 0.2, 2))
      const prev = conf[i]!.get(child) ?? 1
      conf[i]!.set(child, Math.max(MIN_CONF, prev * validity))
    })
  }
  return conf
}

function smoothTracks(
  frames: PoseFrameRow[],
  conf: Array<Map<string, number>>,
  sigmaSteps: number = SMOOTH_SIGMA_STEPS
): PoseFrameRow[] {
  // Capped in source frames: a clip sampled every Nth frame must not be blurred over N frames
  // (that would flatten the swing itself).
  const sigma = sigmaSteps * Math.min(2, medianFrameStep(frames))
  const reach = sigma * 2.6
  return frames.map((row, i) => {
    const landmarks: PoseFrameRow['landmarks'] = {}
    for (const [name, p] of Object.entries(row.landmarks)) {
      let sw = 0
      let sx = 0
      let sy = 0
      let sz = 0
      let hasZ = false
      // Gaussian mass of CONFIDENT neighbouring samples (excluding this frame): a joint the
      // tracker lost for a frame or two is rebuilt from them, so it must not be dropped later.
      let goodMass = 0
      let vSum = 0
      let vW = 0
      for (let j = i; j >= 0; j--) {
        const dj = row.frame - frames[j]!.frame
        if (dj > reach) break
        const q = frames[j]!.landmarks[name]
        if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) continue
        const w = Math.exp(-0.5 * (dj / sigma) ** 2) * (conf[j]!.get(name) ?? MIN_CONF)
        if (j !== i && (q.visibility ?? 1) >= 0.5) goodMass += Math.exp(-0.5 * (dj / sigma) ** 2)
        const g0 = Math.exp(-0.5 * (dj / sigma) ** 2); vSum += g0 * (q.visibility ?? 1); vW += g0
        sw += w
        sx += w * q.x
        sy += w * q.y
        if (typeof q.z === 'number' && Number.isFinite(q.z)) {
          sz += w * q.z
          hasZ = true
        }
      }
      for (let j = i + 1; j < frames.length; j++) {
        const dj = frames[j]!.frame - row.frame
        if (dj > reach) break
        const q = frames[j]!.landmarks[name]
        if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) continue
        const w = Math.exp(-0.5 * (dj / sigma) ** 2) * (conf[j]!.get(name) ?? MIN_CONF)
        if ((q.visibility ?? 1) >= 0.5) goodMass += Math.exp(-0.5 * (dj / sigma) ** 2)
        const g0 = Math.exp(-0.5 * (dj / sigma) ** 2); vSum += g0 * (q.visibility ?? 1); vW += g0
        sw += w
        sx += w * q.x
        sy += w * q.y
        if (typeof q.z === 'number' && Number.isFinite(q.z)) {
          sz += w * q.z
          hasZ = true
        }
      }
      const ownVis = p.visibility ?? 1
      landmarks[name] =
        sw > 1e-9
          ? {
              ...p,
              x: sx / sw,
              y: sy / sw,
              ...(hasZ ? { z: sz / sw } : {}),
              ...(vW > 0 ? { visibility: Math.max(ownVis < 0.3 && goodMass >= 0.6 ? 0.3 : 0, vSum / vW) } : {}),
            }
          : p
    }

    let world: PoseFrameRow['world'] = row.world ?? null
    if (row.world) {
      const out: Record<string, WorldLandmarkPoint> = {}
      for (const [name, p] of Object.entries(row.world)) {
        let sw = 0
        let sx = 0
        let sy = 0
        let sz = 0
        for (let j = i; j >= 0; j--) {
          const dj = row.frame - frames[j]!.frame
          if (dj > reach) break
          const q = frames[j]!.world?.[name]
          if (!q) continue
          const w = Math.exp(-0.5 * (dj / sigma) ** 2) * (conf[j]!.get(name) ?? MIN_CONF)
          sw += w
          sx += w * q.x
          sy += w * q.y
          sz += w * q.z
        }
        for (let j = i + 1; j < frames.length; j++) {
          const dj = frames[j]!.frame - row.frame
          if (dj > reach) break
          const q = frames[j]!.world?.[name]
          if (!q) continue
          const w = Math.exp(-0.5 * (dj / sigma) ** 2) * (conf[j]!.get(name) ?? MIN_CONF)
          sw += w
          sx += w * q.x
          sy += w * q.y
          sz += w * q.z
        }
        out[name] = sw > 1e-9 ? { x: sx / sw, y: sy / sw, z: sz / sw } : p
      }
      world = out
    }
    return { ...row, landmarks, world }
  })
}

/**
 * Width/height of the source video, recovered from the clip: the aspect for which the
 * image-plane direction of well-tracked limbs best agrees with the metric world x/y.
 */
function estimateImageAspect(frames: PoseFrameRow[], paired?: ReturnType<typeof pairedOffsets>): number | null {
  const samples: Array<[number, number, number, number]> = [] // ix, iy, wx, wy
  for (const [i,row] of frames.entries()) {
    if (!row.world) continue
    for (const [parent, child] of RIGID_SEGMENTS) {
      const la = row.landmarks[parent]
      const lb = row.landmarks[child]
      const wa = row.world[parent]
      const wb = row.world[child]
      if (!la || !lb || !wa || !wb) continue
      if (vis(row, parent) < 0.7 || vis(row, child) < 0.7) continue
      const link = paired?.(i,parent,child)
      const wx = link?.x ?? wb.x - wa.x
      const wy = link?.y ?? wb.y - wa.y
      if (Math.hypot(wx, wy) < 0.08) continue
      const ix = link?.ix ?? lb.x - la.x
      const iy = link?.iy ?? lb.y - la.y
      if (Math.hypot(ix, iy) < 0.03) continue
      samples.push([ix, iy, wx, wy])
    }
  }
  if (samples.length < 24) return null
  let best = Infinity
  let bestA = NaN
  for (let a = 0.3; a <= 2.8001; a += 0.05) {
    const errs = samples.map(([ix, iy, wx, wy]) => {
      const px = ix * a
      const c = (px * wx + iy * wy) / (Math.hypot(px, iy) * Math.hypot(wx, wy))
      return Math.acos(Math.max(-1, Math.min(1, c)))
    })
    const e = median(errs)
    if (e < best) {
      best = e
      bestA = a
    }
  }
  // World x/y must agree with the picture, otherwise its axes are not camera-aligned and
  // image-guided refinement would do more harm than good.
  return best < (25 * Math.PI) / 180 ? bestA : null
}

/** Segments of constant length used to self-calibrate an image-only clip. */
const CALIB_SEGMENTS: Array<[string, string]> = [
  ...RIGID_SEGMENTS,
  ['LEFT_SHOULDER', 'LEFT_HIP'],
  ['RIGHT_SHOULDER', 'RIGHT_HIP'],
  ['LEFT_SHOULDER', 'RIGHT_SHOULDER'],
  ['LEFT_HIP', 'RIGHT_HIP'],
]
/** Common video aspect ratios (width ÷ height), portrait → landscape. */
const ASPECT_CANDIDATES = [0.5625, 0.65, 0.75, 0.875, 1, 1.15, 1.3333, 1.55, 1.7778]

/**
 * Clips without world data (e.g. pro-library sequences) only have image x/y plus a damped,
 * noisy image-z. Two unknowns decide whether legs/arms look right: the frame aspect (how wide
 * a normalised x-unit is next to a y-unit) and how much of image-z is real depth. A bone never
 * changes length, so the pair (aspect, zGain) that keeps every bone's 3D length most constant
 * across the clip is the right one. Measured from the clip, so it adapts to any video.
 */
function estimateImageCalib(frames: PoseFrameRow[]): { aspect: number; zGain: number } | null {
  const step = Math.max(1, Math.floor(frames.length / 80))
  const sample = frames.filter((_, i) => i % step === 0)
  const tracks = CALIB_SEGMENTS.map(([p, c]) => {
    const v: number[][] = []
    for (const row of sample) {
      const a = row.landmarks[p]
      const b = row.landmarks[c]
      if (!a || !b || vis(row, p) < 0.5 || vis(row, c) < 0.5) continue
      v.push([b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0)])
    }
    return v
  }).filter((v) => v.length >= 8)
  if (tracks.length < 5) return null

  let best = Infinity
  let bestA = NaN
  let bestG = NaN
  for (const a of ASPECT_CANDIDATES) {
    for (let g = 0; g <= 1.2001; g += 0.1) {
      let total = 0
      for (const v of tracks) {
        const lens = v.map(([dx, dy, dz]) => Math.hypot(dx! * a, dy!, dz! * a * g))
        const m = median(lens)
        if (!(m > 1e-6)) {
          total += 1
          continue
        }
        total += (1.4826 * median(lens.map((l) => Math.abs(l - m)))) / m
      }
      // Tiny pull toward "no depth" so noise is not rewarded with a made-up gain.
      const cost = total / tracks.length + 0.004 * g
      if (cost < best) {
        best = cost
        bestA = a
        bestG = g
      }
    }
  }
  return Number.isFinite(bestA) ? { aspect: bestA, zGain: bestG } : null
}

type Offset = { x: number; y: number; z: number; ix: number; iy: number }

function refineLimbDirections(frames: PoseFrameRow[], aspect: number,
  offsets?: (i: number, parent: string, child: string) => Offset | null
): PoseFrameRow[] {
  return frames.map((row, i) => {
    if (!row.world) return row
    const world: Record<string, WorldLandmarkPoint> = { ...row.world }
    const moved = new Map<string, Vec3>()
    for (const [parentName, childName] of LIMB_LINKS) {
      const parentOld = row.world[parentName]
      const childOld = row.world[childName]
      if (!parentOld || !childOld) continue
      const parentNew = moved.get(parentName) ?? parentOld
      const paired = offsets?.(i, parentName, childName)
      const dw = paired ?? { x: childOld.x - parentOld.x, y: childOld.y - parentOld.y, z: childOld.z - parentOld.z }
      const mag = Math.hypot(dw.x, dw.y)
      const la = row.landmarks[parentName]
      const lb = row.landmarks[childName]
      let ox = dw.x
      let oy = dw.y
      if (la && lb && mag > 1e-3) {
        const ix = (paired?.ix ?? (lb.x - la.x)) * aspect
        const iy = paired?.iy ?? (lb.y - la.y)
        const im = Math.hypot(ix, iy)
        const k =
          Math.max(0, Math.min(1, (Math.min(vis(row, parentName), vis(row, childName)) - 0.35) / 0.45)) * 0.85
        if (im > 1e-3 && k > 0) {
          const wxn = dw.x / mag
          const wyn = dw.y / mag
          const ixn = ix / im
          const iyn = iy / im
          let dx = wxn * (1 - k) + ixn * k
          let dy = wyn * (1 - k) + iyn * k
          let dm = Math.hypot(dx, dy)
          if (dm < 1e-3) {
            dx = ixn
            dy = iyn
            dm = 1
          }
          ox = (dx / dm) * mag
          oy = (dy / dm) * mag
        }
      }
      const childNew = { x: parentNew.x + ox, y: parentNew.y + oy, z: parentNew.z + dw.z }
      moved.set(childName, childNew)
      world[childName] = childNew
    }
    return { ...row, world }
  })
}
/** Limb chains filled when a joint is lost (parent → child). */
const LEG_FILL_LINKS: Array<[string, string]> = [
  ['LEFT_HIP', 'LEFT_KNEE'],
  ['LEFT_KNEE', 'LEFT_ANKLE'],
  ['LEFT_ANKLE', 'LEFT_HEEL'],
  ['LEFT_ANKLE', 'LEFT_FOOT_INDEX'],
  ['RIGHT_HIP', 'RIGHT_KNEE'],
  ['RIGHT_KNEE', 'RIGHT_ANKLE'],
  ['RIGHT_ANKLE', 'RIGHT_HEEL'],
  ['RIGHT_ANKLE', 'RIGHT_FOOT_INDEX'],
  ['LEFT_SHOULDER', 'LEFT_ELBOW'],
  ['LEFT_ELBOW', 'LEFT_WRIST'],
  ['RIGHT_SHOULDER', 'RIGHT_ELBOW'],
  ['RIGHT_ELBOW', 'RIGHT_WRIST'],
]

/**
 * A limb joint the tracker has lost (a foot hidden behind the other leg, or a hand in motion
 * blur at full swing speed) is NOT drawn from its junk estimate and must not be dropped either (a missing ankle
 * moved the floor to the knee and sank the whole figure). It keeps the last good offset from
 * its parent joint, so it follows the leg instead of freezing or jumping.
 */
function fillLostLimbJoints(frames: PoseFrameRow[]): PoseFrameRow[] {
  const out = frames.map((r) => ({ ...r, landmarks: { ...r.landmarks } }))
  const visOf = (row: PoseFrameRow, n: string): number => {
    const p = row.landmarks[n]
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return 0
    return p.visibility ?? 1
  }
  for (const [parent, child] of LEG_FILL_LINKS) {
    for (let i = 0; i < out.length; i++) {
      const row = out[i]!
      if (visOf(row, child) >= 0.2) continue
      const P = row.landmarks[parent]
      if (!P || visOf(row, parent) < 0.15) continue
      let ref = -1
      for (let d = 1; d < out.length && ref < 0; d++) {
        for (const j of [i - d, i + d]) {
          const r = out[j]
          if (r && visOf(r, child) >= 0.4 && visOf(r, parent) >= 0.3) {
            ref = j
            break
          }
        }
      }
      if (ref < 0) continue
      const rp = out[ref]!.landmarks[parent]!
      const rc = out[ref]!.landmarks[child]!
      const C = row.landmarks[child]
      row.landmarks[child] = {
        ...(C ?? rc),
        x: P.x + (rc.x - rp.x),
        y: P.y + (rc.y - rp.y),
        ...(typeof rc.z === 'number' && typeof P.z === 'number' ? { z: P.z + (rc.z - (rp.z ?? 0)) } : {}),
        visibility: 0.2,
      }
    }
  }
  return out
}

/** Cache so the same clip is only refined once (Figure remounts / both figures). */
const cache = new WeakMap<PoseFrameRow[], PoseFrameRow[]>()

// Average simultaneous segment offsets. Differently weighted endpoints can otherwise
// subtract an elbow from a wrist several frames earlier in a fast swing.
function pairedOffsets(frames: PoseFrameRow[], confidence: Array<Map<string, number>>) {
  const sigma = SMOOTH_SIGMA_STEPS * Math.min(2, medianFrameStep(frames))
  const reach = sigma * 2.6
  return (i: number, parent: string, child: string): Offset | null => {
    let x = 0, y = 0, z = 0, ix = 0, iy = 0, mass = 0, imageMass = 0, length = 0
    const frame = frames[i]!.frame
    let lo = i
    while (lo && frame - frames[lo - 1]!.frame <= reach) --lo
    for (let j = lo; j < frames.length && frames[j]!.frame - frame <= reach; ++j) {
      const r = frames[j]!
      const a = r.world?.[parent], b = r.world?.[child]
      const p = r.landmarks[parent], q = r.landmarks[child]
      if (!a || !b || !p || !q) continue
      const c = confidence[j]!
      const g = Math.exp(-0.5 * ((r.frame - frame) / sigma) ** 2)
      const w = g * Math.min(c.get(parent) ?? MIN_CONF, c.get(child) ?? MIN_CONF)
      // A suspect world length need not invalidate a visible image direction.
      if (!w) continue
      const iw = g * Math.max(MIN_CONF, Math.min(vis(r, parent), vis(r, child)) ** 2)
      const len = dist3(a, b)
      if (len < 1e-6) continue
      x += (b.x - a.x) * w / len
      y += (b.y - a.y) * w / len
      z += (b.z - a.z) * w / len
      length += len * w
      ix += (q.x - p.x) * iw
      iy += (q.y - p.y) * iw
      imageMass += iw
      mass += w
    }
    const norm = Math.hypot(x,y,z)
    if (!mass || !imageMass || norm < 1e-6) return null
    const scale = length / (mass * norm)
    return {x:x*scale, y:y*scale, z:z*scale, ix:ix/imageMass, iy:iy/imageMass}
  }
}

const playerCache = new WeakMap<PoseFrameRow[], PoseFrameRow[]>()
const fitted = new WeakMap<PoseFrameRow[], number>()
export const playerCameraFit = (frames: PoseFrameRow[]) => fitted.get(frames)

// A whole torso can leave its neighbourhood and return within the Gaussian
// window (§0.10.15). Ignore such samples in the filter, never in frame lookup.
function downweightExcursions(frames: PoseFrameRow[], conf: Array<Map<string, number>>, sigma: number) {
  const reach = 2.6 * sigma * Math.min(2, medianFrameStep(frames))
  const centres = frames.map(row => {
    const l = row.landmarks
    if (!l.LEFT_SHOULDER || !l.RIGHT_SHOULDER || !l.LEFT_HIP || !l.RIGHT_HIP) return null
    const sx = (l.LEFT_SHOULDER.x + l.RIGHT_SHOULDER.x) / 2
    const sy = (l.LEFT_SHOULDER.y + l.RIGHT_SHOULDER.y) / 2
    const hx = (l.LEFT_HIP.x + l.RIGHT_HIP.x) / 2
    const hy = (l.LEFT_HIP.y + l.RIGHT_HIP.y) / 2
    return {sx,sy,hx,hy,span:Math.hypot(sx-hx,sy-hy)}
  })
  for (let i = 1; i+1 < frames.length; ++i) {
    const p = centres[i]
    if (!p) continue
    for (let d = 1; i >= d && i+d < frames.length; ++d) {
      if (Math.max(frames[i]!.frame-frames[i-d]!.frame,frames[i+d]!.frame-frames[i]!.frame) > reach) break
      const a = centres[i-d], b = centres[i+d]
      if (!a || !b) continue
      const span = Math.max(a.span,b.span)
      if (span <= 0 || Math.hypot(a.hx-b.hx,a.hy-b.hy) > span * 0.5) continue
      if ([a,b].every(q=>Math.hypot(p.hx-q.hx,p.hy-q.hy) > span &&
        Math.hypot(p.sx-q.sx,p.sy-q.sy) > span)) {
        for (const name of conf[i]!.keys()) conf[i]!.set(name,0)
        break
      }
    }
  }
}

export function refinePoseFrames(frames: PoseFrameRow[], yourShot = false): PoseFrameRow[] {
  if (frames.length < 3) return frames
  const memo = yourShot ? playerCache : cache
  const hit = memo.get(frames)
  if (hit) return hit
  let out = frames
  try {
    const sorted = [...frames].sort((a, b) => a.frame - b.frame)
    const worldRows = sorted.filter((r) => r.world && Object.keys(r.world).length >= 8).length
    const imageOnly = worldRows < sorted.length * 0.5
    const source = yourShot && imageOnly ? sorted.map(r => ({...r, world:null})) : sorted
    const conf = buildConfidence(source)
    if (yourShot) downweightExcursions(source, conf, imageOnly ? SMOOTH_SIGMA_STEPS_IMAGE_ONLY : SMOOTH_SIGMA_STEPS)
    out = smoothTracks(source, conf, imageOnly ? SMOOTH_SIGMA_STEPS_IMAGE_ONLY : SMOOTH_SIGMA_STEPS)
    out = fillLostLimbJoints(out)
    const paired = yourShot && !imageOnly ? pairedOffsets(source,conf) : undefined
    const aspect = estimateImageAspect(out, paired)
    if (aspect != null) {
      out = refineLimbDirections(out, aspect, paired)
      if (yourShot) fitted.set(out,aspect)
    }
    const withWorld = out.filter((r) => r.world && Object.keys(r.world).length >= 8).length
    if (withWorld < out.length * 0.5) {
      const calib = estimateImageCalib(out)
      if (calib) out = out.map((r) => ({ ...r, image_calib: calib }))
    }
  } catch {
    out = frames
  }
  memo.set(frames, out)
  return out
}

