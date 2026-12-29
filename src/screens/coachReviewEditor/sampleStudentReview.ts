import type { StudentCoachReview, StudentReviewMoment } from '../../lib/useStudentCoachReview'
import { STROKE_WIDTH, type Stroke, type Tone } from './moments'

/** Temporary dev-only sample so the student review page can be checked before a coach submits. */
const SAMPLE_REVIEW_ID = 'ffa4f192-4665-4410-82df-4f7996706a47'

const SAMPLE_MOMENTS: StudentReviewMoment[] = [
  {
    timeMs: 300,
    imageUri: null,
    tone: 'good',
    comments: [{ text: 'Nice early turn here. Your shoulders are set before the ball arrives.', tone: 'good' }],
  },
  {
    timeMs: 900,
    imageUri: null,
    tone: 'both',
    comments: [
      { text: 'Bring the racket up a little higher so you can hit down through the ball.', tone: 'wrong' },
      { text: 'Good use of your free arm to track the ball.', tone: 'good' },
    ],
  },
  {
    timeMs: 1500,
    imageUri: null,
    tone: 'wrong',
    comments: [
      { text: 'Contact is a bit too far behind you. Step in and meet the ball in front of your body.', tone: 'wrong' },
      { text: 'Keep your knees bent through the shot.', tone: 'wrong' },
    ],
  },
  {
    timeMs: 2200,
    imageUri: null,
    tone: 'good',
    comments: [{ text: 'Smooth follow-through and a quick recovery back to the net.', tone: 'good' }],
  },
]

const SAMPLE_STROKES: Record<number, Array<{ tone: Tone; points: Array<[number, number]> }>> = {
  300: [{ tone: 'good', points: [[0.35, 0.35], [0.45, 0.33], [0.55, 0.32], [0.65, 0.31]] }],
  900: [
    { tone: 'wrong', points: [[0.3, 0.2], [0.34, 0.28], [0.4, 0.35]] },
    { tone: 'good', points: [[0.62, 0.3], [0.66, 0.38], [0.64, 0.46]] },
  ],
  1500: [{ tone: 'wrong', points: [[0.45, 0.5], [0.5, 0.58], [0.48, 0.66], [0.52, 0.72]] }],
  2200: [{ tone: 'good', points: [[0.6, 0.25], [0.55, 0.32], [0.48, 0.38], [0.4, 0.42]] }],
}

export function withSampleReview(review: StudentCoachReview | null): StudentCoachReview | null {
  if (!__DEV__ || !review || review.id !== SAMPLE_REVIEW_ID) return review
  if (review.reviewed || review.moments.length || review.feedback) return review
  return { ...review, reviewed: true, moments: SAMPLE_MOMENTS }
}

export function sampleStrokes(moment: StudentReviewMoment | undefined, w: number, h: number): Stroke[] {
  if (!moment || !SAMPLE_MOMENTS.includes(moment)) return []
  return (SAMPLE_STROKES[moment.timeMs] ?? []).map((s, i) => ({
    id: `sample-${moment.timeMs}-${i}`,
    tone: s.tone,
    width: STROKE_WIDTH,
    points: s.points.map(([x, y]) => ({ x: x * w, y: y * h })),
  }))
}
