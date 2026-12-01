/**
 * Options for coach create-profile › About & Experience.
 * Specialties reuse `coachSpecialties.ts`; experience + certifications live here.
 */

export const COACH_EXPERIENCE_KEYS = [
  'under_1',
  '1_2',
  '3_5',
  '6_10',
  '10_12',
  '12_plus',
  '15_plus',
] as const
export type CoachExperienceKey = (typeof COACH_EXPERIENCE_KEYS)[number]

export const COACH_CERTIFICATION_KEYS = [
  'fip_certified',
  'fip_level_1',
  'fip_level_2',
  'fip_level_3',
  'national_federation',
  'ptr_padel',
  'first_aid',
  'safeguarding',
  'sports_science',
] as const
export type CoachCertificationKey = (typeof COACH_CERTIFICATION_KEYS)[number]

export function experienceI18nKey(key: CoachExperienceKey): string {
  return `coachCreateProfile.experienceOptions.${key}`
}

export function certificationI18nKey(key: CoachCertificationKey): string {
  return `coachCreateProfile.certificationOptions.${key}`
}

export function isCoachExperienceKey(key: unknown): key is CoachExperienceKey {
  return typeof key === 'string' && (COACH_EXPERIENCE_KEYS as readonly string[]).includes(key)
}

export function isCoachCertificationKey(key: unknown): key is CoachCertificationKey {
  return typeof key === 'string' && (COACH_CERTIFICATION_KEYS as readonly string[]).includes(key)
}

/** Catalog keys use i18n; free-text “Other” certs are stored as the typed label. */
export function certificationDisplayLabel(
  value: string,
  t: (key: string) => string,
): string {
  if (typeof value === 'string' && (COACH_CERTIFICATION_KEYS as readonly string[]).includes(value)) {
    return t(certificationI18nKey(value as CoachCertificationKey))
  }
  return value
}
