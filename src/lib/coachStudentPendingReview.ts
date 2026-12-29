import { authClient } from './auth-client'

export type CoachStudentSummary = {
  pendingCoachReviewId: string | null
  actualScore: number | null
  lastScore: number | null
}

function clampScore(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : null
}

/** Latest pending review and weekly scores for one of the coach's students. */
export async function fetchCoachStudentSummary(studentUserId: string): Promise<CoachStudentSummary> {
  const res = await authClient
    .$fetch('/profile/coach-students', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)
  const body = ((res as { data?: unknown })?.data ?? res) as {
    students?: {
      id: string
      pendingCoachReviewId?: string | null
      currentWeekScore?: number | null
      lastWeekScore?: number | null
    }[]
  }
  const student = body.students?.find((s) => s.id === studentUserId)
  const id = student?.pendingCoachReviewId
  return {
    pendingCoachReviewId: typeof id === 'string' && id.trim().length > 0 ? id.trim() : null,
    actualScore: clampScore(student?.currentWeekScore),
    lastScore: clampScore(student?.lastWeekScore),
  }
}

/** Pending student video the coach has not opened yet (drives “New video” badge). */
export async function fetchPendingCoachReviewIdForStudent(
  studentUserId: string
): Promise<string | null> {
  return (await fetchCoachStudentSummary(studentUserId)).pendingCoachReviewId
}
