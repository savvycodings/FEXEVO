import { useCallback, useEffect, useMemo, useState } from 'react'
import { authClient } from './auth-client'
import { resolveTechniqueVideoUrl } from './mediaUrl'
import { DOMAIN } from '../../constants'

export type ReviewTone = 'good' | 'wrong'

export type StudentReviewComment = { text: string; tone: ReviewTone | null }

/** Everything the coach left at one point in the video. */
export type StudentReviewMoment = {
  timeMs: number
  imageUri: string | null
  tone: ReviewTone | 'both'
  comments: StudentReviewComment[]
}

export type StudentCoachReview = {
  id: string
  status: string
  reviewed: boolean
  videoUri: string | null
  analysisId: string | null
  shotLabel: string | null
  score: number | null
  feedback: string | null
  submittedAt: string | null
  moments: StudentReviewMoment[]
  goodCount: number
  badCount: number
}

type ApiReview = {
  id: string
  status: string
  videoPath: string
  techniqueAnalysisId?: string | null
  coachFeedbackText: string | null
  coachMarksJson: unknown
  submittedAt?: string | null
  aiSummary?: { score?: number | null; shotLabel?: string | null }
}

function imageUri(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(s) || /^https?:\/\//i.test(s)) return s
  if (/^\/uploads\//i.test(s)) return resolveTechniqueVideoUrl(`${DOMAIN.replace(/\/+$/, '')}${s}`)
  return null
}

export function groupReviewMoments(input: unknown): StudentReviewMoment[] {
  if (!Array.isArray(input)) return []
  const byTime = new Map<number, StudentReviewMoment & { tones: Set<ReviewTone> }>()
  for (const raw of input) {
    const row = (raw ?? {}) as Record<string, unknown>
    const image = imageUri(row.imageUri) ?? imageUri(row.cloudinaryUrl)
    const text = typeof row.comment === 'string' ? row.comment.trim() : ''
    if (!image && !text) continue
    const timeMs = typeof row.timeMs === 'number' && Number.isFinite(row.timeMs) ? Math.max(0, row.timeMs) : 0
    const tone: ReviewTone | null = row.tone === 'good' || row.tone === 'wrong' ? row.tone : null
    const moment = byTime.get(timeMs) ?? { timeMs, imageUri: null, tone: 'wrong', comments: [], tones: new Set() }
    moment.imageUri = moment.imageUri ?? image
    moment.tones.add(tone ?? 'wrong')
    if (text) moment.comments.push({ text, tone })
    byTime.set(timeMs, moment)
  }
  return Array.from(byTime.values())
    .sort((a, b) => a.timeMs - b.timeMs)
    .map(({ tones, ...m }) => ({
      ...m,
      tone: tones.size === 2 ? 'both' : tones.has('good') ? 'good' : 'wrong',
    }))
}

function toStudentReview(r: ApiReview): StudentCoachReview {
  const moments = groupReviewMoments(r.coachMarksJson)
  const comments = moments.flatMap((m) => m.comments)
  return {
    id: r.id,
    status: r.status,
    reviewed: r.status === 'completed' || r.status === 'submitted',
    videoUri: resolveTechniqueVideoUrl(r.videoPath),
    analysisId: r.techniqueAnalysisId ?? null,
    shotLabel: r.aiSummary?.shotLabel ?? null,
    score: typeof r.aiSummary?.score === 'number' ? r.aiSummary.score : null,
    feedback: r.coachFeedbackText?.trim() || null,
    submittedAt: r.submittedAt ?? null,
    moments,
    goodCount: comments.filter((c) => c.tone === 'good').length,
    badCount: comments.filter((c) => c.tone === 'wrong').length,
  }
}

export function useStudentCoachReview(reviewId: string) {
  const [review, setReview] = useState<StudentCoachReview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await authClient
      .$fetch(`/coach/review/${encodeURIComponent(reviewId)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
      .catch(() => null)
    const body = ((res as { data?: unknown } | null)?.data ?? res) as { review?: ApiReview; error?: string } | null
    if (body?.review) setReview(toStudentReview(body.review))
    else {
      const err = body?.error as unknown
      const text = typeof err === 'string' ? err : (err as { error?: unknown } | null)?.error
      setError(typeof text === 'string' ? text : '')
    }
    setLoading(false)
  }, [reviewId])

  useEffect(() => {
    void reload()
  }, [reload])

  return useMemo(() => ({ review, loading, error, reload }), [review, loading, error, reload])
}
