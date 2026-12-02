import { authClient } from './auth-client'
import { resolveUploadUrl } from './mediaUrl'

export type CoachReviewBreakdownRow = {
  stars: number
  count: number
  percent: number
}

export type CoachProfileReview = {
  id: string
  stars: number
  body: string
  trainedAt: string | null
  clubLabel: string | null
  createdAt: string
  authorUserId: string
  authorName: string
  authorImageUri: string | null
}

export type CoachProfileReviewsPayload = {
  coachUserId: string
  averageRating: number
  reviewCount: number
  breakdown: CoachReviewBreakdownRow[]
  reviews: CoachProfileReview[]
}

function unwrap(res: unknown): Record<string, unknown> {
  return ((res as { data?: unknown })?.data ?? res) as Record<string, unknown>
}

function emptyBreakdown(): CoachReviewBreakdownRow[] {
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, percent: 0 }))
}

export function emptyCoachProfileReviews(coachUserId: string): CoachProfileReviewsPayload {
  return {
    coachUserId,
    averageRating: 0,
    reviewCount: 0,
    breakdown: emptyBreakdown(),
    reviews: [],
  }
}

function normalizeReview(raw: Record<string, unknown>): CoachProfileReview | null {
  const id = typeof raw.id === 'string' ? raw.id : null
  const body = typeof raw.body === 'string' ? raw.body : null
  const stars = typeof raw.stars === 'number' ? raw.stars : Number(raw.stars)
  const authorUserId = typeof raw.authorUserId === 'string' ? raw.authorUserId : null
  const authorName = typeof raw.authorName === 'string' ? raw.authorName : 'Player'
  if (!id || body == null || !authorUserId || !Number.isFinite(stars)) return null
  return {
    id,
    stars: Math.max(1, Math.min(5, Math.round(stars))),
    body,
    trainedAt: typeof raw.trainedAt === 'string' ? raw.trainedAt : null,
    clubLabel: typeof raw.clubLabel === 'string' ? raw.clubLabel : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    authorUserId,
    authorName,
    authorImageUri: resolveUploadUrl(
      typeof raw.authorImageUri === 'string' ? raw.authorImageUri : null
    ),
  }
}

export async function fetchCoachProfileReviews(
  coachUserId: string
): Promise<CoachProfileReviewsPayload> {
  const trimmed = coachUserId.trim()
  if (!trimmed) return emptyCoachProfileReviews('')

  const res = await authClient
    .$fetch(`/coach/${encodeURIComponent(trimmed)}/profile-reviews`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)

  const body = unwrap(res)
  if (body.error) {
    throw new Error(String(body.error))
  }

  const reviewCount =
    typeof body.reviewCount === 'number' ? body.reviewCount : Number(body.reviewCount) || 0
  const averageRating =
    typeof body.averageRating === 'number'
      ? body.averageRating
      : Number(body.averageRating) || 0

  const breakdownRaw = Array.isArray(body.breakdown) ? body.breakdown : []
  const breakdown: CoachReviewBreakdownRow[] = [5, 4, 3, 2, 1].map((stars) => {
    const row = breakdownRaw.find(
      (r) => r && typeof r === 'object' && Number((r as { stars?: unknown }).stars) === stars
    ) as { count?: unknown; percent?: unknown } | undefined
    return {
      stars,
      count: typeof row?.count === 'number' ? row.count : Number(row?.count) || 0,
      percent: typeof row?.percent === 'number' ? row.percent : Number(row?.percent) || 0,
    }
  })

  const reviews: CoachProfileReview[] = []
  if (Array.isArray(body.reviews)) {
    for (const item of body.reviews) {
      if (item && typeof item === 'object') {
        const n = normalizeReview(item as Record<string, unknown>)
        if (n) reviews.push(n)
      }
    }
  }

  return {
    coachUserId: trimmed,
    averageRating,
    reviewCount,
    breakdown,
    reviews,
  }
}

export async function submitCoachProfileReview(opts: {
  coachUserId: string
  stars: number
  body: string
  clubLabel?: string | null
  trainedAt?: string | null
}): Promise<CoachProfileReview> {
  const coachUserId = opts.coachUserId.trim()
  const res = await authClient.$fetch(`/coach/${encodeURIComponent(coachUserId)}/profile-reviews`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stars: opts.stars,
      body: opts.body,
      clubLabel: opts.clubLabel ?? null,
      trainedAt: opts.trainedAt ?? null,
    }),
  })
  const body = unwrap(res)
  if (body.error) throw new Error(String(body.error))
  const reviewRaw = body.review
  if (!reviewRaw || typeof reviewRaw !== 'object') {
    throw new Error('Invalid server response')
  }
  const n = normalizeReview(reviewRaw as Record<string, unknown>)
  if (!n) throw new Error('Invalid review payload')
  return n
}

/** Relative “2 weeks ago” style label for review cards. */
export function formatReviewWhen(iso: string, locale: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const diffMs = Date.now() - d.getTime()
  const sec = Math.max(0, Math.floor(diffMs / 1000))
  const min = Math.floor(sec / 60)
  const hr = Math.floor(min / 60)
  const day = Math.floor(hr / 24)
  if (day >= 60) {
    const months = Math.floor(day / 30)
    return months <= 1 ? '1 month ago' : `${months} months ago`
  }
  if (day >= 14) {
    const weeks = Math.floor(day / 7)
    return weeks <= 1 ? '1 week ago' : `${weeks} weeks ago`
  }
  if (day >= 1) return day === 1 ? '1 day ago' : `${day} days ago`
  if (hr >= 1) return hr === 1 ? '1 hour ago' : `${hr} hours ago`
  if (min >= 1) return min === 1 ? '1 minute ago' : `${min} minutes ago`
  return 'Just now'
}

export function formatTrainedLabel(iso: string | null, locale: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const date = d.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `Trained: ${date}`
}
