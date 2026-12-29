import { authClient } from '../../lib/auth-client'
import { DOMAIN } from '../../../constants'
import { nextId, updateMoment, type Moment, type Tone } from './moments'

export type ReviewPayload = {
  id: string
  status: string
  videoPath: string
  coachFeedbackText: string | null
  coachMarksJson: unknown | null
  submittedAt?: string | null
}

export type SubmitAnnotation = { imageUri: string; comment: string; timeMs: number; tone: Tone | null }

function isSafeImageUri(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const s = value.trim()
  if (!s) return false
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(s) || /^https?:\/\//i.test(s) || /^\/uploads\//i.test(s)
}

export function displayUri(raw: string): string {
  return raw.startsWith('/') ? `${DOMAIN.replace(/\/+$/, '')}${raw}` : raw
}

export function momentsFromReview(input: unknown): Moment[] {
  if (!Array.isArray(input)) return []
  let moments: Moment[] = []
  for (const r of input) {
    const row = (r ?? {}) as Record<string, unknown>
    const imageUri = isSafeImageUri(row.imageUri)
      ? row.imageUri.trim()
      : isSafeImageUri(row.cloudinaryUrl)
        ? row.cloudinaryUrl.trim()
        : ''
    const text = typeof row.comment === 'string' ? row.comment.trim() : ''
    if (!imageUri && !text) continue
    const timeMs = typeof row.timeMs === 'number' && Number.isFinite(row.timeMs) ? row.timeMs : 0
    const tone: Tone | null = row.tone === 'good' || row.tone === 'wrong' ? row.tone : null
    moments = updateMoment(moments, timeMs, (m) => ({
      ...m,
      savedImage: m.savedImage || imageUri,
      comments: [...m.comments, { id: nextId(), text, tone, imageUri }],
    }))
  }
  return moments
}

/** better-fetch reports failures as an object; Alert needs a plain string. */
function reviewErrorText(error: unknown): string | undefined {
  if (typeof error === 'string') return error.trim() || undefined
  if (!error || typeof error !== 'object') return undefined
  const e = error as { error?: unknown; message?: unknown }
  if (typeof e.error === 'string' && e.error.trim()) return e.error.trim()
  if (typeof e.message === 'string' && e.message.trim()) return e.message.trim()
  return undefined
}

function unwrapReviewResponse<T extends { error?: string }>(res: unknown): T {
  const r = (res ?? {}) as { data?: unknown; error?: unknown }
  const body = (r.data && typeof r.data === 'object' ? r.data : r) as T
  return { ...body, error: reviewErrorText(body.error) }
}

export async function fetchReview(reviewId: string): Promise<{ review?: ReviewPayload; error?: string }> {
  const res = await authClient
    .$fetch(`/coach/review/${encodeURIComponent(reviewId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)
  return unwrapReviewResponse<{ review?: ReviewPayload; error?: string }>(res)
}

export async function submitReview(
  reviewId: string,
  coachFeedbackText: string,
  annotations: SubmitAnnotation[]
): Promise<{ ok?: boolean; error?: string }> {
  const res = await authClient
    .$fetch<{ ok?: boolean; error?: string }>(`/coach/review/${encodeURIComponent(reviewId)}/submit`, {
      method: 'POST',
      body: {
        coachFeedbackText,
        coachMarksJson: annotations.length ? annotations : null,
      } as Record<string, unknown>,
    })
    .catch((e) => ({ error: e?.message || 'Request failed' }))
  return unwrapReviewResponse<{ ok?: boolean; error?: string }>(res)
}
