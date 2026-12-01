import AsyncStorage from '@react-native-async-storage/async-storage'

const KEY = 'axevo.coachCreateProfile.draft.v1'
const COMPLETED_KEY = 'axevo.coachCreateProfile.completed.v1'

/** Lightweight wizard draft so Leave can persist progress across the create-profile flow. */
export type CoachCreateProfileDraft = {
  updatedAt: string
  basic?: {
    fullName?: string
    areaLocation?: string | null
    availableOnline?: boolean
    avatarUri?: string | null
  }
  about?: {
    about?: string
    experience?: string | null
    specialties?: string[]
    certifications?: string[]
  }
  media?: {
    videos?: { uri: string; durationSec: number | null; thumbUri: string | null }[]
    photos?: { uri: string; thumbUri: string | null }[]
  }
  availability?: {
    slotsByDay?: Record<string, { id: string; startMin: number; endMin: number; enabled: boolean }[]>
    pricing?: { key: string; enabled: boolean; amount: number }[]
  }
}

export async function loadCoachCreateProfileDraft(): Promise<CoachCreateProfileDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (!raw) return null
    return JSON.parse(raw) as CoachCreateProfileDraft
  } catch {
    return null
  }
}

export async function saveCoachCreateProfileDraft(
  patch: Partial<Omit<CoachCreateProfileDraft, 'updatedAt'>>,
): Promise<void> {
  try {
    const prev = (await loadCoachCreateProfileDraft()) ?? { updatedAt: new Date().toISOString() }
    const next: CoachCreateProfileDraft = {
      ...prev,
      ...patch,
      basic: patch.basic ? { ...prev.basic, ...patch.basic } : prev.basic,
      about: patch.about ? { ...prev.about, ...patch.about } : prev.about,
      media: patch.media ? { ...prev.media, ...patch.media } : prev.media,
      availability: patch.availability
        ? { ...prev.availability, ...patch.availability }
        : prev.availability,
      updatedAt: new Date().toISOString(),
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Draft save is best-effort.
  }
}

export async function clearCoachCreateProfileDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

/** Whether the coach has finished / published create-profile (local until BE persists). */
export async function isCoachCreateProfileCompleted(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(COMPLETED_KEY)
    return raw === '1' || raw === 'true'
  } catch {
    return false
  }
}

export async function setCoachCreateProfileCompleted(value: boolean): Promise<void> {
  try {
    if (value) await AsyncStorage.setItem(COMPLETED_KEY, '1')
    else await AsyncStorage.removeItem(COMPLETED_KEY)
  } catch {
    // ignore
  }
}
