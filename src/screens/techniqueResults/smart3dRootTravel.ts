import type { LandmarkPoint, PoseFrameRow } from '../../lib/techniquePose'
import type { StrokeWindow } from './smart3dBones'

/** Image-normalized lateral → meters (figureH scaled). */
const ROOT_TRAVEL_GAIN = 1.6
/** Keep Compare figures from walking off the stage. */
const ROOT_TRAVEL_CLAMP_M = 0.45

function okImg(p: LandmarkPoint | undefined): p is LandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && (p!.visibility ?? 1) >= 0.25
}

/**
 * Raw image lateral root (normalized 0–1): mid-ankle when both visible, else mid-hip.
 * Prefer ankles so weight shifts read as footwork on the floor axis.
 */
export function imageRootX(row: PoseFrameRow | null | undefined): number | null {
  if (!row?.landmarks) return null
  const lm = row.landmarks
  const aL = lm.LEFT_ANKLE
  const aR = lm.RIGHT_ANKLE
  if (okImg(aL) && okImg(aR)) return 0.5 * (aL.x + aR.x)
  if (okImg(aL)) return aL.x
  if (okImg(aR)) return aR.x
  const hL = lm.LEFT_HIP
  const hR = lm.RIGHT_HIP
  if (okImg(hL) && okImg(hR)) return 0.5 * (hL.x + hR.x)
  if (okImg(hL)) return hL.x
  if (okImg(hR)) return hR.x
  return null
}

function nearestValidRootX(frames: PoseFrameRow[], targetFrame: number): number | null {
  if (!frames.length) return null
  let best: PoseFrameRow | null = null
  let bestDist = Infinity
  for (const row of frames) {
    const x = imageRootX(row)
    if (x == null) continue
    const d = Math.abs(row.frame - targetFrame)
    if (d < bestDist) {
      bestDist = d
      best = row
    }
  }
  return best ? imageRootX(best) : null
}

/**
 * Stroke-window reference X (stance): prefer startFrame, then contact, then first valid.
 */
export function strokeRootRef(
  frames: PoseFrameRow[] | undefined,
  stroke: Pick<StrokeWindow, 'startFrame' | 'contactFrame'> | null | undefined
): number | null {
  if (!frames?.length) return null
  if (stroke) {
    const atStart = nearestValidRootX(frames, stroke.startFrame)
    if (atStart != null) return atStart
    const atContact = nearestValidRootX(frames, stroke.contactFrame)
    if (atContact != null) return atContact
  }
  for (const row of frames) {
    const x = imageRootX(row)
    if (x != null) return x
  }
  return null
}

/**
 * Lateral travel in meters relative to stroke ref.
 * Positive = image-right; caller maps into stick X after facing flips.
 */
export function rootTravelMeters(
  row: PoseFrameRow | null | undefined,
  refX: number | null,
  figureH: number
): number {
  if (refX == null || !Number.isFinite(refX)) return 0
  const x = imageRootX(row)
  if (x == null) return 0
  const h = figureH > 1e-3 ? figureH : 1.8
  const meters = (x - refX) * h * ROOT_TRAVEL_GAIN
  if (!Number.isFinite(meters)) return 0
  return Math.max(-ROOT_TRAVEL_CLAMP_M, Math.min(ROOT_TRAVEL_CLAMP_M, meters))
}

/** Lerp travel between two pose rows (playhead between frames). */
export function lerpRootTravelMeters(
  a: PoseFrameRow,
  b: PoseFrameRow,
  alpha: number,
  refX: number | null,
  figureH: number
): number {
  const ta = rootTravelMeters(a, refX, figureH)
  const tb = rootTravelMeters(b, refX, figureH)
  const k = Math.max(0, Math.min(1, alpha))
  return ta + (tb - ta) * k
}
