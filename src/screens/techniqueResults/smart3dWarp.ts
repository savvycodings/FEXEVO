/**
 * Contact-anchored time warp for Smart 3D Compare (same idea as poseCorrection warpTime).
 * Maps player Play t ∈ [0,1] onto Ideal track t so both hit on the same beat.
 */

export type StrokeAnchors = {
  /** Contact as a share of the track (0..1). */
  contactAt: number
  /** Prep start share (usually 0). */
  startAt?: number
  /** Follow-through end share (usually 1). */
  endAt?: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * Piecewise-linear warp: player [start→contact] ↔ ideal [start→contact],
 * [contact→end] ↔ [contact→end]. Returns Ideal sample time in 0..1.
 */
export function warpPlayTime(playerT: number, player: StrokeAnchors, ideal: StrokeAnchors): number {
  const t = clamp(playerT, 0, 1)
  const p0 = player.startAt ?? 0
  const pC = clamp(player.contactAt, 0.05, 0.95)
  const p1 = player.endAt ?? 1
  const i0 = ideal.startAt ?? 0
  const iC = clamp(ideal.contactAt, 0.05, 0.95)
  const i1 = ideal.endAt ?? 1

  const seg = (x: number, a0: number, a1: number, b0: number, b1: number) =>
    a1 - a0 > 1e-6 ? b0 + ((x - a0) * (b1 - b0)) / (a1 - a0) : b0

  if (t <= pC) return clamp(seg(t, p0, pC, i0, iC), 0, 1)
  return clamp(seg(t, pC, p1, iC, i1), 0, 1)
}
