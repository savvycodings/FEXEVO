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

/**
 * Focus + zoom for Smart 3D joint tiles that must match head-style framing.
 * Shoulder / torso board cells often show arm / legs — frame the full hologram instead.
 */
export function hologramPartView(
  keypoints: HologramKeypoints | null | undefined,
  part: HologramPartId | string,
  side: 'LEFT' | 'RIGHT'
): { focus: Pt; zoom: number } | null {
  if (!keypoints) return null
  const hit = side === 'LEFT' ? 'left' : 'right'
  if (part === 'shoulder') {
    const s =
      kp(keypoints, `${hit}_shoulder`) ?? mid(kp(keypoints, 'left_shoulder'), kp(keypoints, 'right_shoulder'))
    if (!s) return null
    // Same tightness class as head: joint fills the tile.
    return { focus: s, zoom: 2.85 }
  }
  if (part === 'torso') {
    const shoulders = mid(kp(keypoints, 'left_shoulder'), kp(keypoints, 'right_shoulder'))
    if (!shoulders) return null
    // Mid-shoulders centred; modest zoom so hips stay in the lower half.
    return { focus: shoulders, zoom: 2.25 }
  }
  return null
}
