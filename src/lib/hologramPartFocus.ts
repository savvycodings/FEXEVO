import type { HologramKeypoints, HologramPartId } from './hologramJob'

type Pt = { x: number; y: number }

function kp(
  keypoints: HologramKeypoints | null | undefined,
  name: string
): Pt | null {
  const p = keypoints?.[name]
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
  if (p.score < 0.15) return null
  return { x: p.x, y: p.y }
}

function mid(a: Pt | null, b: Pt | null): Pt | null {
  if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return a ?? b
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

/**
 * Estimate pala tip past the striking wrist along the forearm, then clamp so the
 * focus never drops into the feet (common when the tip vector points down-court).
 */
function racketFocus(keypoints: HologramKeypoints, hit: 'left' | 'right'): Pt | null {
  const wrist = kp(keypoints, `${hit}_wrist`)
  const elbow = kp(keypoints, `${hit}_elbow`)
  const hips = mid(kp(keypoints, 'left_hip'), kp(keypoints, 'right_hip'))
  if (!wrist) return kp(keypoints, `${hit}_elbow`)

  let tip = wrist
  if (elbow) {
    tip = {
      x: clamp01(wrist.x + (wrist.x - elbow.x) * 1.05),
      y: clamp01(wrist.y + (wrist.y - elbow.y) * 1.05),
    }
  }
  // If the tip estimate falls below the hips, pull it back toward the wrist.
  if (hips && tip.y > hips.y + 0.06) {
    tip = {
      x: tip.x,
      y: clamp01(Math.min(tip.y, wrist.y + Math.max(0, hips.y - wrist.y) * 0.4)),
    }
  }
  // Midpoint wrist↔tip so handle + head of the pala both sit in frame.
  return { x: (wrist.x + tip.x) / 2, y: (wrist.y + tip.y) / 2 }
}

/**
 * Focus + zoom for Smart 3D joint tiles on the *full-body* hologram.
 *
 * Prefer this over pre-cropped part cells: those are tiny extracts upscaled to
 * 1024 and look soft on real phones. GPU translate+scale keeps the full still sharp.
 *
 * Zoom is image scale (higher = tighter). Racket/feet use a wider window on purpose.
 */
export function hologramPartView(
  keypoints: HologramKeypoints | null | undefined,
  part: HologramPartId | string,
  side: 'LEFT' | 'RIGHT'
): { focus: Pt; zoom: number } | null {
  if (!keypoints) return null
  const hit = side === 'LEFT' ? 'left' : 'right'

  switch (part) {
    case 'head': {
      const focus =
        kp(keypoints, 'nose') ??
        mid(kp(keypoints, 'left_eye'), kp(keypoints, 'right_eye')) ??
        mid(kp(keypoints, 'left_ear'), kp(keypoints, 'right_ear'))
      return focus ? { focus, zoom: 2.75 } : null
    }
    case 'shoulder': {
      const s =
        kp(keypoints, `${hit}_shoulder`) ??
        mid(kp(keypoints, 'left_shoulder'), kp(keypoints, 'right_shoulder'))
      // Same tightness class as head: joint fills the tile.
      return s ? { focus: s, zoom: 2.85 } : null
    }
    case 'elbow': {
      const e = kp(keypoints, `${hit}_elbow`)
      return e ? { focus: e, zoom: 2.8 } : null
    }
    case 'wrist': {
      const w = kp(keypoints, `${hit}_wrist`)
      return w ? { focus: w, zoom: 2.95 } : null
    }
    case 'torso': {
      const shoulders = mid(kp(keypoints, 'left_shoulder'), kp(keypoints, 'right_shoulder'))
      if (!shoulders) return null
      // Mid-shoulders centred; modest zoom so hips stay in the lower half.
      return { focus: shoulders, zoom: 2.25 }
    }
    case 'knee': {
      // Prefer the striking-side knee — mid(left,right) lands in the gap between legs.
      const k =
        kp(keypoints, `${hit}_knee`) ??
        mid(kp(keypoints, 'left_knee'), kp(keypoints, 'right_knee'))
      return k ? { focus: k, zoom: 2.55 } : null
    }
    case 'feet': {
      const focus =
        mid(kp(keypoints, 'left_ankle'), kp(keypoints, 'right_ankle')) ??
        mid(kp(keypoints, 'left_big_toe'), kp(keypoints, 'right_big_toe')) ??
        mid(kp(keypoints, 'left_heel'), kp(keypoints, 'right_heel')) ??
        kp(keypoints, `${hit}_ankle`)
      // Wide enough for both feet / stance, not a single toe crop.
      return focus ? { focus, zoom: 2.15 } : null
    }
    case 'racket': {
      const focus = racketFocus(keypoints, hit)
      // Wider than wrist: show full pala, not a wrist macro.
      return focus ? { focus, zoom: 1.95 } : null
    }
    default:
      return null
  }
}
