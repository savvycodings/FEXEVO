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
 * Contact-anchored warp: player [start→contact→end] ↔ ideal [start→contact→end].
 * Hits the contact beat exactly, but the pace changes *smoothly* through it (monotone cubic
 * Hermite) instead of a hard kink — a piecewise-linear map made the Ideal figure suddenly
 * speed up / slow down at contact, which read as a jerk.
 */
export function warpPlayTime(playerT: number, player: StrokeAnchors, ideal: StrokeAnchors): number {
  const t = clamp(playerT, 0, 1)
  const p0 = player.startAt ?? 0
  const pC = clamp(player.contactAt, 0.05, 0.95)
  const p1 = player.endAt ?? 1
  const i0 = ideal.startAt ?? 0
  const iC = clamp(ideal.contactAt, 0.05, 0.95)
  const i1 = ideal.endAt ?? 1

  const dp1 = pC - p0
  const dp2 = p1 - pC
  if (dp1 < 1e-6 || dp2 < 1e-6) return clamp(t <= pC ? i0 : iC, 0, 1)
  const s1 = (iC - i0) / dp1
  const s2 = (i1 - iC) / dp2
  // Pace at contact: harmonic mean keeps the map monotone and close to both neighbours.
  const mC = s1 > 0 && s2 > 0 ? (2 * s1 * s2) / (s1 + s2) : 0

  const hermite = (x: number, x0: number, x1: number, y0: number, y1: number, m0: number, m1: number) => {
    const h = x1 - x0
    const u = (x - x0) / h
    const u2 = u * u
    const u3 = u2 * u
    return (
      (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * m1
    )
  }
  const v = t <= pC ? hermite(t, p0, pC, i0, iC, s1, mC) : hermite(t, pC, p1, iC, i1, mC, s2)
  return clamp(v, 0, 1)
}