import { Platform } from 'react-native'
import { authClient } from './auth-client'
import {
  loadCoachCreateProfileDraft,
  type CoachCreateProfileDraft,
} from './coachCreateProfileDraft'
import { createCoachProfileSection, fetchCoachProfileSections } from './coachProfileSectionsApi'
import { uploadCoachGalleryPhotos } from './coachGalleryApi'
import { isCoachSpecialtyKey, saveCoachSpecialties, sortSpecialties } from './coachSpecialties'

function unwrap(res: unknown): Record<string, unknown> {
  return ((res as { data?: unknown })?.data ?? res) as Record<string, unknown>
}

function isRemoteUri(uri: string): boolean {
  const s = uri.trim().toLowerCase()
  return s.startsWith('http://') || s.startsWith('https://') || s.startsWith('/uploads/')
}

async function uploadAvatarIfLocal(uri: string | null | undefined): Promise<void> {
  const trimmed = typeof uri === 'string' ? uri.trim() : ''
  if (!trimmed || isRemoteUri(trimmed)) return

  const form = new FormData()
  if (Platform.OS === 'web') {
    const r = await fetch(trimmed)
    const blob = await r.blob()
    form.append('avatar', new File([blob], 'avatar.jpg', { type: blob.type || 'image/jpeg' }))
  } else {
    form.append('avatar', {
      uri: trimmed,
      name: 'avatar.jpg',
      type: 'image/jpeg',
    } as unknown as Blob)
  }
  const res = await authClient.$fetch('/profile/avatar', { method: 'POST', body: form })
  const body = unwrap(res)
  if (body.error) throw new Error(String(body.error))
}

async function saveBasicFromDraft(draft: CoachCreateProfileDraft): Promise<void> {
  const meRes = await authClient.$fetch('/profile/me', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
  const me = unwrap(meRes)
  if (me.error) throw new Error(String(me.error))

  const profile = (me.profile ?? null) as Record<string, unknown> | null
  const user = (me.user ?? null) as Record<string, unknown> | null
  const username =
    (typeof profile?.username === 'string' && profile.username.trim()) ||
    (typeof user?.name === 'string' && user.name.trim()) ||
    'coach'
  const name =
    draft.basic?.fullName?.trim() ||
    (typeof user?.name === 'string' ? user.name.trim() : '') ||
    username
  const areaLocation =
    typeof draft.basic?.areaLocation === 'string' && draft.basic.areaLocation.trim()
      ? draft.basic.areaLocation.trim()
      : null

  const res = await authClient.$fetch('/profile/basic', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      username,
      gender: typeof profile?.gender === 'string' ? profile.gender : null,
      areaLocation,
    }),
  })
  const body = unwrap(res)
  if (body.error) throw new Error(String(body.error))
}

async function ensureAboutSection(about: string, coachUserId: string): Promise<void> {
  const text = about.trim()
  if (!text) return
  const existing = await fetchCoachProfileSections(coachUserId)
  const hasAbout = existing.some(
    (s) => s.heading.trim().toLowerCase() === 'about' || s.body.trim() === text
  )
  if (hasAbout) return
  await createCoachProfileSection({ heading: 'About', body: text })
}

async function saveCreateProfileExtras(draft: CoachCreateProfileDraft): Promise<void> {
  const experience =
    typeof draft.about?.experience === 'string' && draft.about.experience.trim()
      ? draft.about.experience.trim()
      : null
  const certifications = (draft.about?.certifications ?? [])
    .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    .map((c) => c.trim())
  const availableOnline = draft.basic?.availableOnline ?? true

  const res = await authClient
    .$fetch('/coach/create-profile-extras', {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coachExperienceKey: experience,
        coachCertifications: certifications,
        coachAvailableOnline: availableOnline,
      }),
    })
    .catch(() => null)

  // Extras require columns from migration 0054 / ensure helper — don't fail the whole publish.
  if (!res) return
  const body = unwrap(res)
  if (body.error) {
    console.warn('[publishCoachCreateProfile] extras skipped:', body.error)
  }
}

/**
 * Push the local create-profile draft to the live APIs so other users can see it
 * on CoachDetail (name/location/avatar/about/specialties/photos + experience after migrate).
 */
export async function publishCoachCreateProfile(opts?: {
  coachUserId?: string | null
}): Promise<void> {
  const draft = await loadCoachCreateProfileDraft()
  if (!draft) return

  await saveBasicFromDraft(draft)
  await uploadAvatarIfLocal(draft.basic?.avatarUri)

  const meRes = await authClient.$fetch('/profile/me', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
  const me = unwrap(meRes)
  const coachUserId =
    opts?.coachUserId?.trim() ||
    (typeof (me.user as { id?: unknown } | null)?.id === 'string'
      ? ((me.user as { id: string }).id)
      : '')

  if (draft.about?.about?.trim() && coachUserId) {
    await ensureAboutSection(draft.about.about, coachUserId)
  }

  const specialtyKeys = sortSpecialties(
    (draft.about?.specialties ?? []).filter(isCoachSpecialtyKey)
  )
  if (specialtyKeys.length > 0) {
    try {
      await saveCoachSpecialties(specialtyKeys)
    } catch (e) {
      console.warn('[publishCoachCreateProfile] specialties skipped:', e)
    }
  }

  const localPhotos = (draft.media?.photos ?? [])
    .map((p) => p.uri)
    .filter((uri): uri is string => typeof uri === 'string' && uri.trim().length > 0 && !isRemoteUri(uri))
  if (localPhotos.length > 0) {
    try {
      await uploadCoachGalleryPhotos(localPhotos)
    } catch (e) {
      console.warn('[publishCoachCreateProfile] gallery skipped:', e)
    }
  }

  await saveCreateProfileExtras(draft)
}
