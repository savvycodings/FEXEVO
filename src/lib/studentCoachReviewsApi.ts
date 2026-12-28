import { authClient } from './auth-client'

export type StudentCoachReviewRow = {
  reviewId: string
  status: string
  videoPath: string
  title: string
  score: number | null
  lastScore: number | null
  commentCount: number
  goodCommentCount: number
  badCommentCount: number
  createdAt: string
}

export async function fetchStudentCoachReviews(coachUserId?: string): Promise<StudentCoachReviewRow[]> {
  const trimmed = coachUserId?.trim()
  const path = trimmed
    ? `/coach/my-reviews?coachUserId=${encodeURIComponent(trimmed)}`
    : '/coach/my-reviews'
  const res = await authClient
    .$fetch(path, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)

  const body = ((res as { data?: unknown })?.data ?? res) as {
    reviews?: StudentCoachReviewRow[]
  }
  if (!Array.isArray(body?.reviews)) return []
  return body.reviews.map((row) => ({
    reviewId: row.reviewId,
    status: row.status ?? '',
    videoPath: row.videoPath,
    title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : 'Technique',
    score: typeof row.score === 'number' ? row.score : null,
    lastScore: typeof row.lastScore === 'number' ? row.lastScore : null,
    commentCount: Number(row.commentCount) || 0,
    goodCommentCount: Number(row.goodCommentCount) || 0,
    badCommentCount: Number(row.badCommentCount) || 0,
    createdAt: row.createdAt ?? new Date(0).toISOString(),
  }))
}
