import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Moment } from './moments'

export type ReviewDraft = {
  /** `submittedAt` of the review when the draft was saved, so a newer submission wins. */
  submittedAt: string | null
  width: number
  height: number
  positionMs: number
  moments: Moment[]
  goodDraft: string
  badDraft: string
}

const key = (reviewId: string) => `coach_review_draft_v1:${reviewId}`

/** Comparable snapshot of the work in the editor, ignoring undo history. */
export function draftSignature(moments: Moment[], goodDraft: string, badDraft: string): string {
  return JSON.stringify([
    moments
      .filter((m) => m.strokes.length || m.comments.length)
      .map((m) => [m.timeMs, m.strokes.map((s) => s.id), m.comments.map((c) => c.id)]),
    goodDraft.trim(),
    badDraft.trim(),
  ])
}

export async function saveReviewDraft(reviewId: string, draft: ReviewDraft): Promise<void> {
  const moments = draft.moments
    .filter((m) => m.strokes.length || m.comments.length)
    .map((m) => ({ ...m, undo: [], redo: [] }))
  await AsyncStorage.setItem(key(reviewId), JSON.stringify({ ...draft, moments }))
}

export async function loadReviewDraft(
  reviewId: string,
  submittedAt: string | null,
  width: number,
  height: number
): Promise<ReviewDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(key(reviewId))
    if (!raw) return null
    const draft = JSON.parse(raw) as ReviewDraft
    if (!Array.isArray(draft?.moments) || (draft.submittedAt ?? null) !== submittedAt) {
      await clearReviewDraft(reviewId)
      return null
    }
    const sx = draft.width > 0 ? width / draft.width : 1
    const sy = draft.height > 0 ? height / draft.height : 1
    return {
      ...draft,
      moments: draft.moments.map((m) => ({
        ...m,
        undo: [],
        redo: [],
        strokes: m.strokes.map((s) => ({
          ...s,
          width: s.width * sx,
          points: s.points.map((p) => ({ x: p.x * sx, y: p.y * sy })),
        })),
      })),
    }
  } catch {
    return null
  }
}

export async function clearReviewDraft(reviewId: string): Promise<void> {
  await AsyncStorage.removeItem(key(reviewId)).catch(() => undefined)
}
