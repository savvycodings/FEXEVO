import type { HologramKeypoints, HologramOrbitFrame } from './hologramJob'

/** Max frames to lerp across for short detection dropouts (matches server densify). */
const DENSIFY_MAX_GAP = 12
/**
 * Hide joint orbs when the nearest MP sample is farther than this from the scrub frame.
 * Prevents front-pose dots sticking on the holographic back while the video turns.
 */
const ORB_MAX_SEEK_GAP = 4

/**
 * Fill short detection dropouts so scrubbing does not blank for a few frames.
 * Large holes (orbit backs) stay empty — inventing a back pose from front samples would lie.
 */
export function densifyOrbitFrames(frames: HologramOrbitFrame[]): HologramOrbitFrame[] {
  if (frames.length < 2) return frames
  const sorted = [...frames].sort((a, b) => a.frame - b.frame)
  const byFrame = new Map<number, HologramKeypoints>()
  for (const row of sorted) byFrame.set(row.frame, row.keypoints)
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!
    const b = sorted[i + 1]!
    const gap = b.frame - a.frame
    if (gap <= 1 || gap > DENSIFY_MAX_GAP) continue
    for (let f = a.frame + 1; f < b.frame; f++) {
      if (byFrame.has(f)) continue
      const t = (f - a.frame) / gap
      const keys = new Set([...Object.keys(a.keypoints), ...Object.keys(b.keypoints)])
      const keypoints: HologramKeypoints = {}
      for (const name of keys) {
        const A = a.keypoints[name]
        const B = b.keypoints[name]
        if (!A || !B) continue
        keypoints[name] = {
          x: A.x + (B.x - A.x) * t,
          y: A.y + (B.y - A.y) * t,
          score: Math.min(A.score, B.score),
        }
      }
      if (Object.keys(keypoints).length) byFrame.set(f, keypoints)
    }
  }
  return [...byFrame.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([frame, keypoints]) => ({ frame, keypoints }))
}

/**
 * MediaPipe pose for a scrub index on an orbit clip.
 * Maps by absolute frame index (0..frameCount-1), not by stretching across sparse samples.
 * Returns null when the nearest sample is too far — caller must not fall back to contact still
 * while the orbit video is playing (that pins dots to impact while the camera turns).
 */
export function orbitKeypointsAt(
  frames: HologramOrbitFrame[] | null | undefined,
  index: number,
  frameCount: number
): HologramKeypoints | null {
  if (!frames?.length) return null
  const last = Math.max(frameCount - 1, 1)
  const target = Math.round(Math.max(0, Math.min(1, index / last)) * last)
  let best = frames[0]!
  let dist = Math.abs(best.frame - target)
  for (const row of frames) {
    const d = Math.abs(row.frame - target)
    if (d < dist) {
      best = row
      dist = d
    }
  }
  const maxGap = Math.max(ORB_MAX_SEEK_GAP, Math.round(last * 0.04))
  if (dist > maxGap) return null
  return best.keypoints
}

/** Same mapping for joint overlay presets that scrub by 0..1 fraction of the turn. */
export function orbitKeypointsAtFraction(
  frames: HologramOrbitFrame[] | null | undefined,
  fraction: number,
  frameCount: number | null | undefined
): HologramKeypoints | null {
  if (!frames?.length) return null
  const last = Math.max((frameCount ?? frames[frames.length - 1]!.frame) - 0, 1)
  const index = Math.round(Math.max(0, Math.min(1, fraction)) * last)
  return orbitKeypointsAt(frames, index, last + 1)
}
