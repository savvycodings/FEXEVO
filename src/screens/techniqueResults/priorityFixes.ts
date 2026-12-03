import type { ContactJoint, ContactJoints, JointReading } from '../../lib/jointsApi'
import type { BodyPartId } from './jointIcons'
import { mistakeFocusOrder, type MistakeId } from './BiggestMistakesView'

export type PriorityFix = {
  id: BodyPartId
  /** High = red pill; adjust = orange. */
  tone: 'high' | 'adjust'
}

const PART_ORDER: BodyPartId[] = [
  'head',
  'shoulder',
  'elbow',
  'wrist',
  'torso',
  'knee',
  'feet',
  'racket',
]

/** Joints measured directly by GET /technique/analysis/:id/joints (same set as View Angles). */
const SERVED_JOINT_FOR_PART: Partial<Record<BodyPartId, ContactJoint>> = {
  shoulder: 'shoulder',
  elbow: 'elbow',
  wrist: 'wrist',
  torso: 'torso',
  knee: 'knee',
}

const ERROR_WORDS: Record<BodyPartId, string[]> = {
  head: ['head', 'cabeza'],
  shoulder: ['shoulder', 'hombro'],
  elbow: ['elbow', 'codo'],
  wrist: ['wrist', 'muñeca'],
  torso: ['torso', 'rotation', 'rotación', 'hip', 'cadera'],
  knee: ['knee', 'rodilla'],
  feet: ['foot', 'feet', 'pie', 'base', 'stance'],
  racket: ['racket', 'raqueta', 'pala', 'face'],
}

type Ranked = PriorityFix & { weight: number; order: number }

function readingSeverity(reading: JointReading | undefined): 'high' | 'adjust' | null {
  if (reading?.status === 'bad') return 'high'
  if (reading?.status === 'warn') return 'adjust'
  const delta = reading?.deltaDeg
  if (delta != null && Number.isFinite(delta)) {
    const a = Math.abs(delta)
    if (a >= 15) return 'high'
    if (a > 5) return 'adjust'
  }
  return null
}

function errorSeverity(part: BodyPartId, errors: string[]): 'high' | null {
  const words = ERROR_WORDS[part]
  if (words.some((w) => errors.some((e) => e.toLowerCase().includes(w)))) return 'high'
  return null
}

function weightOf(reading: JointReading | undefined, tone: 'high' | 'adjust'): number {
  const delta = reading?.deltaDeg
  if (delta != null && Number.isFinite(delta)) return Math.abs(delta)
  // Coach-error-only joints (head, feet, racket) without a measured delta rank at the
  // high-severity threshold so larger measured joint deltas surface ahead of them.
  return tone === 'high' ? 15 : 6
}

function sortRanked(rows: Ranked[]): Ranked[] {
  return rows.sort((a, b) => {
    if (a.tone !== b.tone) return a.tone === 'high' ? -1 : 1
    if (b.weight !== a.weight) return b.weight - a.weight
    return a.order - b.order
  })
}

function fromMistakeOrder(errors: string[], limit: number): PriorityFix[] {
  const mapped: BodyPartId[] = mistakeFocusOrder(errors).map((id) =>
    id === 'foot' ? 'feet' : id
  )
  const uniq: BodyPartId[] = []
  for (const id of mapped) {
    if (!uniq.includes(id)) uniq.push(id)
  }
  return uniq.slice(0, limit).map((id, i) => ({
    id,
    tone: i === 0 ? 'high' : 'adjust',
  }))
}

/**
 * Rank every body part flagged as red (high) or orange (adjust) using the same
 * contact-joint + coach-error rules as View Angles.
 */
export function rankPriorityFixes(
  contact: ContactJoints | null,
  errors: string[]
): PriorityFix[] {
  const cleanErrors = errors.map((e) => e.trim()).filter(Boolean)
  const ranked: Ranked[] = []

  PART_ORDER.forEach((id, order) => {
    const joint = SERVED_JOINT_FOR_PART[id]
    const reading = joint && contact ? contact.joints[joint] : undefined
    const fromJoint = readingSeverity(reading)
    const fromError = errorSeverity(id, cleanErrors)

    const tone: 'high' | 'adjust' | null =
      fromJoint === 'high' || fromError === 'high'
        ? 'high'
        : fromJoint === 'adjust'
          ? 'adjust'
          : null
    if (!tone) return
    ranked.push({ id, tone, weight: weightOf(reading, tone), order })
  })

  return sortRanked(ranked).map(({ id, tone }) => ({ id, tone }))
}

function fallbackByDelta(contact: ContactJoints | null, limit: number): PriorityFix[] {
  if (!contact) return []
  const byDelta: Ranked[] = []
  PART_ORDER.forEach((id, order) => {
    const joint = SERVED_JOINT_FOR_PART[id]
    if (!joint) return
    const delta = contact.joints[joint]?.deltaDeg
    if (delta == null || !Number.isFinite(delta)) return
    const a = Math.abs(delta)
    byDelta.push({
      id,
      tone: a >= 15 ? 'high' : 'adjust',
      weight: a,
      order,
    })
  })
  return sortRanked(byDelta)
    .slice(0, limit)
    .map(({ id, tone }) => ({ id, tone }))
}

/**
 * Top Priority Fixes for Overview (max 3), matching the View Angles severity ranking.
 */
export function overviewPriorityFixes(
  contact: ContactJoints | null,
  errors: string[],
  limit = 3
): PriorityFix[] {
  const ranked = rankPriorityFixes(contact, errors)
  if (ranked.length) return ranked.slice(0, limit)

  const byDelta = fallbackByDelta(contact, limit)
  if (byDelta.length) return byDelta

  const cleanErrors = errors.map((e) => e.trim()).filter(Boolean)
  if (cleanErrors.length) return fromMistakeOrder(cleanErrors, limit)

  return fromMistakeOrder([], limit)
}

/**
 * Full ordered list of fixes for the Action Plan tab — every flagged red/orange body part
 * from View Angles, ordered highest priority first.
 */
export function actionPlanFixes(
  contact: ContactJoints | null,
  errors: string[]
): PriorityFix[] {
  const ranked = rankPriorityFixes(contact, errors)
  if (ranked.length) return ranked

  const byDelta = fallbackByDelta(contact, 5)
  if (byDelta.length) return byDelta

  return fromMistakeOrder(errors, 4)
}

/** Map a body-part priority into legacy 4-card MistakeId (kept for backwards compatibility). */
export function bodyPartToMistakeId(id: BodyPartId): MistakeId {
  if (id === 'feet' || id === 'knee') return 'foot'
  if (id === 'shoulder') return 'elbow'
  if (id === 'wrist' || id === 'racket') return 'racket'
  if (id === 'head') return 'torso'
  if (id === 'elbow' || id === 'torso') return id
  return 'elbow'
}

export function actionPlanFocusIds(
  contact: ContactJoints | null,
  errors: string[],
  limit = 3
): { id: MistakeId; tone: 'high' | 'adjust' }[] {
  const parts = overviewPriorityFixes(contact, errors, limit + 2)
  const out: { id: MistakeId; tone: 'high' | 'adjust' }[] = []
  for (const p of parts) {
    const id = bodyPartToMistakeId(p.id)
    if (out.some((row) => row.id === id)) continue
    out.push({ id, tone: p.tone })
    if (out.length >= limit) break
  }
  if (out.length) return out
  return mistakeFocusOrder(errors)
    .slice(0, limit)
    .map((id, i) => ({ id, tone: i === 0 ? 'high' : 'adjust' }))
}
