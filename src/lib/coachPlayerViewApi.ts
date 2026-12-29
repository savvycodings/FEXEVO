import { authClient } from './auth-client'

export type CoachInviteStatus = 'none' | 'pending' | 'student'

export type CoachPlayerView = {
  averageScore: number | null
  followingCount: number
  inviteStatus: CoachInviteStatus
}

export async function fetchCoachPlayerView(userId: string): Promise<CoachPlayerView | null> {
  const res = await authClient
    .$fetch(`/profile/users/${encodeURIComponent(userId)}/coach-view`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)
  const body = (res as { data?: Partial<CoachPlayerView> | null } | null)?.data
  if (!body?.inviteStatus) return null
  return {
    averageScore: typeof body.averageScore === 'number' ? body.averageScore : null,
    followingCount: Number(body.followingCount) || 0,
    inviteStatus: body.inviteStatus,
  }
}

/** Sends a coach → student invitation. Returns the resulting status, or null on failure. */
export async function sendCoachInvitation(studentUserId: string): Promise<CoachInviteStatus | null> {
  const res = (await authClient
    .$fetch('/profile/coach-students', { method: 'POST', body: { studentUserId } })
    .catch(() => null)) as { data?: { ok?: boolean } | null; error?: { status?: number } | null } | null
  if (res?.data?.ok) return 'pending'
  if (res?.error?.status === 409) return 'student'
  return null
}
