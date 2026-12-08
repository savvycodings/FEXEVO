import type { PoseFrameRow } from './techniquePose'

/**
 * Normalize profile / API dominant-hand strings to left | right.
 * Accepts: left, right, left-handed, right-handed, LH, RH, etc.
 */
export function parseDominantHand(value: unknown): 'left' | 'right' | null {
  if (value == null) return null
  const raw = String(value).trim().toLowerCase()
  if (!raw) return null
  if (raw === 'left' || raw === 'l' || raw === 'lh' || raw === 'left-handed' || raw === 'lefthanded') {
    return 'left'
  }
  if (raw === 'right' || raw === 'r' || raw === 'rh' || raw === 'right-handed' || raw === 'righthanded') {
    return 'right'
  }
  if (raw.includes('left')) return 'left'
  if (raw.includes('right')) return 'right'
  return null
}

export function strikingSideFromProfile(
  profileHand: unknown,
  fallback: 'LEFT' | 'RIGHT' = 'RIGHT'
): 'LEFT' | 'RIGHT' {
  const hand = parseDominantHand(profileHand)
  if (hand === 'left') return 'LEFT'
  if (hand === 'right') return 'RIGHT'
  return fallback
}

function racketCenter(frame: PoseFrameRow): { x: number; y: number } | null {
  const bb = frame.racket_bbox
  if (!bb || bb.length !== 4) return null
  const [x1, y1, x2, y2] = bb
  if (![x1, y1, x2, y2].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  if (!(x2 > x1 && y2 > y1)) return null
  return { x: 0.5 * (x1 + x2), y: 0.5 * (y1 + y2) }
}

function wristDistToRacket(frame: PoseFrameRow, side: 'left' | 'right'): number | null {
  const c = racketCenter(frame)
  if (!c) return null
  const key = side === 'left' ? 'LEFT_WRIST' : 'RIGHT_WRIST'
  const w = frame.landmarks?.[key]
  if (!w || typeof w.x !== 'number' || typeof w.y !== 'number') return null
  return Math.hypot(w.x - c.x, w.y - c.y)
}

function impactWeight(frame: PoseFrameRow, impactFrame?: number | null): number {
  const dist =
    impactFrame != null && Number.isFinite(impactFrame) ? Math.abs(frame.frame - impactFrame) : 12
  return 1 + Math.exp(-dist / 8)
}

/**
 * Which hand holds the racket **in this shot**:
 * 1) YOLO `racket_hand` votes (strongest)
 * 2) closer wrist to racket bbox (only one side scores per frame)
 * 3) profile dominant hand
 * 4) fallback
 */
export function strikingSideFromShot(
  frames: PoseFrameRow[] | undefined,
  impactFrame?: number | null,
  profileHand?: unknown,
  fallback: 'LEFT' | 'RIGHT' = 'RIGHT'
): 'LEFT' | 'RIGHT' {
  const list = frames ?? []

  let labelL = 0
  let labelR = 0
  for (const f of list) {
    const w = impactWeight(f, impactFrame)
    if (f.racket_hand === 'left') labelL += w
    if (f.racket_hand === 'right') labelR += w
  }
  if (labelL + labelR > 0) {
    return labelR >= labelL ? 'RIGHT' : 'LEFT'
  }

  let geoL = 0
  let geoR = 0
  for (const f of list) {
    const w = impactWeight(f, impactFrame)
    const dL = wristDistToRacket(f, 'left')
    const dR = wristDistToRacket(f, 'right')
    if (dL == null && dR == null) continue
    if (dL != null && (dR == null || dL <= dR)) geoL += w
    else if (dR != null) geoR += w
  }
  if (geoL + geoR > 0) {
    return geoR >= geoL ? 'RIGHT' : 'LEFT'
  }

  return strikingSideFromProfile(profileHand, fallback)
}
