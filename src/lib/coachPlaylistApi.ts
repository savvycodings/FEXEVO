import { authClient } from './auth-client'

export type CoachPlaylistVideo = {
  id: string
  videoPath: string
  shotLabel: string | null
  strokePreset: string | null
  difficulty: number
  createdAt: string
}

export type ReceivedCoachVideo = {
  id: string
  coachUserId: string
  coachName: string
  videoPath: string
  shotLabel: string
  difficulty: number | null
  viewed: boolean
  createdAt: string
}

async function request<T>(path: string, init?: { method: 'POST'; body: Record<string, unknown> }): Promise<T | null> {
  const res = await authClient
    .$fetch(path, {
      method: init?.method ?? 'GET',
      headers: { Accept: 'application/json' },
      ...(init ? { body: init.body } : {}),
    })
    .catch(() => null)
  return ((res as { data?: T | null } | null)?.data ?? null) as T | null
}

export async function fetchCoachPlaylist(): Promise<CoachPlaylistVideo[]> {
  const body = await request<{ videos?: CoachPlaylistVideo[] }>('/coach/playlist')
  return Array.isArray(body?.videos) ? body.videos : []
}

export async function fetchCoachPlaylistVideo(id: string): Promise<CoachPlaylistVideo | null> {
  const body = await request<{ video?: CoachPlaylistVideo }>(`/coach/playlist/${encodeURIComponent(id)}`)
  return body?.video ?? null
}

export async function saveCoachPlaylistDifficulty(id: string, difficulty: number): Promise<boolean> {
  const body = await request<{ ok?: boolean }>(`/coach/playlist/${encodeURIComponent(id)}/difficulty`, {
    method: 'POST',
    body: { difficulty: Math.round(difficulty) },
  })
  return !!body?.ok
}

export async function fetchReceivedCoachVideos(coachUserId?: string): Promise<ReceivedCoachVideo[]> {
  const id = coachUserId?.trim()
  const path = id ? `/coach/received-videos?coachUserId=${encodeURIComponent(id)}` : '/coach/received-videos'
  const body = await request<{ videos?: ReceivedCoachVideo[] }>(path)
  return Array.isArray(body?.videos) ? body.videos : []
}
