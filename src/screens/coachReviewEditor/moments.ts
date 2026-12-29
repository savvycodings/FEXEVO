export const C_GOOD = '#00FFC3'
export const C_WRONG = '#FF005D'
export const STROKE_WIDTH = 4
/** Marks made this close together belong to the same moment. */
export const MOMENT_SNAP_MS = 150

export type Tone = 'good' | 'wrong'
export type Point = { x: number; y: number }
export type Stroke = { id: string; points: Point[]; tone: Tone; width: number }
export type MomentComment = { id: string; text: string; tone: Tone | null; imageUri: string }

export type Moment = {
  timeMs: number
  strokes: Stroke[]
  undo: Stroke[][]
  redo: Stroke[][]
  comments: MomentComment[]
  /** Still image from a review that was submitted earlier. */
  savedImage: string
}

export type MarkerTone = Tone | 'both'

export function toneColor(tone: Tone | null | undefined): string {
  return tone === 'good' ? C_GOOD : C_WRONG
}

let seq = 0
export function nextId(): string {
  seq += 1
  return `${Date.now().toString(36)}-${seq}`
}

export function emptyMoment(timeMs: number): Moment {
  return { timeMs: Math.max(0, Math.round(timeMs)), strokes: [], undo: [], redo: [], comments: [], savedImage: '' }
}

export function findMoment(moments: Moment[], timeMs: number): Moment | undefined {
  let best: Moment | undefined
  let bestGap = MOMENT_SNAP_MS + 1
  for (const m of moments) {
    const gap = Math.abs(m.timeMs - timeMs)
    if (gap < bestGap) {
      best = m
      bestGap = gap
    }
  }
  return best
}

export function updateMoment(moments: Moment[], timeMs: number, fn: (m: Moment) => Moment): Moment[] {
  const existing = findMoment(moments, timeMs)
  if (!existing) return [...moments, fn(emptyMoment(timeMs))].sort((a, b) => a.timeMs - b.timeMs)
  return moments.map((m) => (m === existing ? fn(m) : m))
}

export function commitStrokes(m: Moment, strokes: Stroke[]): Moment {
  return { ...m, strokes, undo: [...m.undo, m.strokes], redo: [] }
}

export function undoStroke(m: Moment): Moment {
  if (!m.undo.length) return m
  return {
    ...m,
    strokes: m.undo[m.undo.length - 1]!,
    undo: m.undo.slice(0, -1),
    redo: [...m.redo, m.strokes],
  }
}

export function redoStroke(m: Moment): Moment {
  if (!m.redo.length) return m
  return {
    ...m,
    strokes: m.redo[m.redo.length - 1]!,
    redo: m.redo.slice(0, -1),
    undo: [...m.undo, m.strokes],
  }
}

export function markerTone(m: Moment): MarkerTone | null {
  const tones = new Set<Tone>()
  for (const s of m.strokes) tones.add(s.tone)
  for (const c of m.comments) tones.add(c.tone ?? 'wrong')
  if (tones.size === 2) return 'both'
  if (tones.has('good')) return 'good'
  if (tones.has('wrong')) return 'wrong'
  return null
}

export function pointsToPath(points: Point[]): string {
  if (!points.length) return ''
  const [first, ...rest] = points
  let d = `M${first!.x.toFixed(1)},${first!.y.toFixed(1)}`
  if (!rest.length) return `${d} L${(first!.x + 0.1).toFixed(1)},${first!.y.toFixed(1)}`
  for (const p of rest) d += ` L${p.x.toFixed(1)},${p.y.toFixed(1)}`
  return d
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Topmost stroke under `p`, within `slop` pixels. */
export function hitStroke(strokes: Stroke[], p: Point, slop: number): Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i]!
    const reach = slop + s.width / 2
    const pts = s.points
    if (pts.length === 1 && distToSegment(p, pts[0]!, pts[0]!) <= reach) return s
    for (let j = 1; j < pts.length; j++) {
      if (distToSegment(p, pts[j - 1]!, pts[j]!) <= reach) return s
    }
  }
  return null
}

export function formatClock(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100))
  const sec = Math.floor(tenths / 10)
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}.${tenths % 10}`
}
