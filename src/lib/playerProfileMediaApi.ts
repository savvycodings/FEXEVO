import { Platform } from 'react-native'
import { authClient } from './auth-client'

export type PlayerProfileMediaKind = 'photo' | 'video'

export type PlayerProfileMediaItem = {
  id: string
  userId: string
  kind: PlayerProfileMediaKind
  mediaUrl: string
  thumbUrl: string | null
  durationSec: number | null
  sortOrder: number
  createdAt: string
}

function unwrap<T>(res: unknown): T {
  return ((res as { data?: unknown })?.data ?? res) as T
}

export async function fetchPlayerProfileMedia(
  userId: string
): Promise<PlayerProfileMediaItem[]> {
  const res = await authClient
    .$fetch<{ items?: PlayerProfileMediaItem[]; error?: string }>(
      `/profile/users/${encodeURIComponent(userId)}/media`,
      { method: 'GET', headers: { Accept: 'application/json' } }
    )
    .catch(() => null)
  if (res == null) return []
  const body = unwrap<{ items?: PlayerProfileMediaItem[]; error?: string }>(res)
  if (body?.error || !Array.isArray(body.items)) return []
  return body.items
}

export async function uploadPlayerProfileMedia(opts: {
  uri: string
  kind: PlayerProfileMediaKind
  fileName?: string
  mimeType?: string
}): Promise<PlayerProfileMediaItem | null> {
  const form = new FormData()
  const name =
    opts.fileName ||
    (opts.kind === 'video' ? `clip-${Date.now()}.mp4` : `photo-${Date.now()}.jpg`)
  const type =
    opts.mimeType || (opts.kind === 'video' ? 'video/mp4' : 'image/jpeg')

  if (Platform.OS === 'web') {
    const r = await fetch(opts.uri)
    const blob = await r.blob()
    form.append('files', new File([blob], name, { type: blob.type || type }))
  } else {
    form.append('files', { uri: opts.uri, name, type } as unknown as Blob)
  }

  const res = await authClient
    .$fetch<{ ok?: boolean; items?: PlayerProfileMediaItem[]; error?: string }>(
      '/profile/media',
      { method: 'POST', body: form }
    )
    .catch(() => null)
  if (res == null) return null
  const body = unwrap<{ ok?: boolean; items?: PlayerProfileMediaItem[]; error?: string }>(res)
  if (!body?.ok || body.error || !body.items?.[0]) return null
  return body.items[0]
}

export async function deletePlayerProfileMedia(mediaId: string): Promise<boolean> {
  const res = await authClient
    .$fetch<{ ok?: boolean; error?: string }>(
      `/profile/media/${encodeURIComponent(mediaId)}`,
      { method: 'DELETE' }
    )
    .catch(() => null)
  if (res == null) return false
  const body = unwrap<{ ok?: boolean; error?: string }>(res)
  return Boolean(body?.ok) && !body?.error
}
