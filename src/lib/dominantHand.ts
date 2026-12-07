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
