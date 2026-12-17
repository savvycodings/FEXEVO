/**
 * One place that turns a shot's 0-100 technique score into the wording shown everywhere in the app
 * (score dial, metrics page, coach rating card, assistant chips). Keep the screens on this helper so
 * a given number always gets the same words.
 *
 *   0-49   Getting started
 *   50-69  Developing
 *   70-79  Solid foundation
 *   80-89  Strong technique
 *   90-100 Excellent technique
 */
export type TechniqueBand = 'gettingStarted' | 'developing' | 'solid' | 'strong' | 'excellent'

/** Lowest score (inclusive) of each band, highest first. */
const BAND_FLOORS: readonly [TechniqueBand, number][] = [
  ['excellent', 90],
  ['strong', 80],
  ['solid', 70],
  ['developing', 50],
  ['gettingStarted', 0],
]

/** The server's older 4-step rating, used only when a shot has no numeric score. */
const LEGACY_RATING_BAND: Record<string, TechniqueBand> = {
  excellent: 'excellent',
  good: 'solid',
  needs_improvement: 'developing',
  poor: 'gettingStarted',
}

export const TECHNIQUE_BAND_I18N_KEY: Record<TechniqueBand, string> = {
  gettingStarted: 'technique.metrics.bandGettingStarted',
  developing: 'technique.metrics.bandDeveloping',
  solid: 'technique.metrics.bandSolid',
  strong: 'technique.metrics.bandStrong',
  excellent: 'technique.metrics.bandExcellent',
}

/**
 * Band for a score. Rounds first so the word always matches the number on screen (49.6 shows as 50).
 * Falls back to the legacy rating string when there is no usable score; returns null if neither exists.
 */
export function techniqueBand(
  score: number | null | undefined,
  legacyRating?: string | null
): TechniqueBand | null {
  if (typeof score === 'number' && Number.isFinite(score)) {
    const rounded = Math.round(Math.min(100, Math.max(0, score)))
    return BAND_FLOORS.find(([, floor]) => rounded >= floor)?.[0] ?? 'gettingStarted'
  }
  const key = (legacyRating ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  return LEGACY_RATING_BAND[key] ?? null
}
