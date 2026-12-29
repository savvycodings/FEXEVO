import * as THREE from 'three'
import type { PoseFrameRow } from '../../lib/techniquePose'

/**
 * Your Shot racket aim. The mesh racket is a child of the striking hand, and its long
 * axis is the hand's local +Y. Direction comes from the tracked racket box so the head
 * follows the image. A short box beside the hand is not treated as a steep downward
 * hold, and a real downward box is kept when the head is clearly below the wrist.
 */

export type RacketImageDir = { dx: number; dy: number }

const UP = new THREE.Vector3(0, 1, 0)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function hipHeading(row: PoseFrameRow) {
  const l = row.world?.LEFT_HIP
  const r = row.world?.RIGHT_HIP
  if (!l || !r || Math.hypot(l.x - r.x, l.z - r.z) < 1e-6) return null
  return Math.atan2(l.z - r.z, l.x - r.x)
}

function wristOf(row: PoseFrameRow, side: 'LEFT' | 'RIGHT') {
  const p = row.landmarks[side + '_WRIST']
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
  return p
}

function boxOf(row: PoseFrameRow): [number, number, number, number] | null {
  const b = row.racket_bbox
  if (!b || b.length !== 4 || b.some((n) => !Number.isFinite(n))) return null
  if (b[2] <= b[0] || b[3] <= b[1]) return null
  return b
}

function distToBox(x: number, y: number, box: [number, number, number, number]) {
  const cx = Math.min(box[2], Math.max(box[0], x))
  const cy = Math.min(box[3], Math.max(box[1], y))
  return Math.hypot(x - cx, y - cy)
}

/**
 * Image direction from the striking wrist toward the racket head.
 * The head is the far end of the box. A short box only shows the face: if that
 * face sits above the hand the racket follows it up, and if it sits under the
 * hand the reading stays level instead of inventing a downward hold.
 * A long box with the head clearly below the wrist is a real downward hold.
 */
function sampleDir(row: PoseFrameRow, side: 'LEFT' | 'RIGHT'): RacketImageDir | null {
  const wrist = wristOf(row, side)
  const box = boxOf(row)
  if (!wrist || !box) return null
  const conf = row.racket_conf ?? 0
  const w = box[2] - box[0]
  const h = box[3] - box[1]
  if (w > 0.34 || h > 0.34 || w * h > 0.1) return null
  if (distToBox(wrist.x, wrist.y, box) > 0.14) return null

  const above = wrist.y - box[1]
  const below = box[3] - wrist.y
  const span = Math.max(w, h)
  const clearHead = above >= 0.045 || (below >= 0.1 && span >= 0.095)
  if (conf < 0.08 && !clearHead) return null
  if (conf < 0.04) return null

  const midX = (box[0] + box[2]) / 2
  const midY = (box[1] + box[3]) / 2
  let hx = midX
  let hy = midY
  if (above >= 0.03 && above + 0.01 >= below) {
    hy = box[1]
  } else if (below >= 0.1 && span >= 0.095 && box[1] >= wrist.y - 0.02) {
    hy = box[3]
  } else if (w >= h) {
    hx = Math.abs(box[0] - wrist.x) >= Math.abs(box[2] - wrist.x) ? box[0] : box[2]
    hy = midY
  } else if (below > above) {
    hy = box[3]
  } else {
    hy = box[1]
  }

  // A short face can still show the head sitting above the hand. Use that rise.
  // It does not show a hanging shaft, so a face under the hand is not aimed down
  // unless the box is long enough to be the racket itself below the wrist.
  const shortFace = span < 0.095 && below < 0.1
  if (shortFace && above > below && above >= 0.012) hy = box[1]

  let dx = hx - wrist.x
  let dy = hy - wrist.y
  if (shortFace && dy > 0) dy = 0
  if (Math.hypot(dx, dy) < 0.016) return null
  return { dx, dy }
}

function lerpDir(a: RacketImageDir, b: RacketImageDir, t: number): RacketImageDir {
  return { dx: a.dx + (b.dx - a.dx) * t, dy: a.dy + (b.dy - a.dy) * t }
}

/**
 * Per-frame image directions. Missing boxes blend between the nearest readings
 * that actually show the head, so the racket follows the image instead of
 * locking to one upright hold.
 */
export function buildRacketAimTrack(
  frames: PoseFrameRow[],
  side: 'LEFT' | 'RIGHT'
): Map<number, RacketImageDir> {
  const ordered = [...frames].sort((a, b) => a.frame - b.frame)
  const raw = ordered.map((row) => sampleDir(row, side))
  const known: number[] = []
  for (let i = 0; i < raw.length; i++) if (raw[i]) known.push(i)

  const filled: Array<RacketImageDir | null> = raw.slice()
  if (known.length) {
    for (let i = 0; i < filled.length; i++) {
      if (filled[i]) continue
      let prev = -1
      let next = -1
      for (let k = known.length - 1; k >= 0; k--) {
        if (known[k]! < i) {
          prev = known[k]!
          break
        }
      }
      for (const k of known) {
        if (k > i) {
          next = k
          break
        }
      }
      if (prev < 0 && next >= 0) filled[i] = { ...raw[next]! }
      else if (next < 0 && prev >= 0) filled[i] = { ...raw[prev]! }
      else if (prev >= 0 && next >= 0) {
        const span = ordered[next]!.frame - ordered[prev]!.frame
        const t = span > 0 ? (ordered[i]!.frame - ordered[prev]!.frame) / span : 0
        filled[i] = lerpDir(raw[prev]!, raw[next]!, t)
      }
    }
  }

  const out = new Map<number, RacketImageDir>()
  for (let i = 0; i < ordered.length; i++) {
    const dir = filled[i]
    if (!dir) continue
    const prev = filled[Math.max(0, i - 1)] ?? dir
    const next = filled[Math.min(filled.length - 1, i + 1)] ?? dir
    const aspect = ordered[i]!.image_calib?.aspect ?? 0.56
    const dx = (prev.dx * 0.25 + dir.dx * 0.5 + next.dx * 0.25) * aspect
    const dy = prev.dy * 0.25 + dir.dy * 0.5 + next.dy * 0.25
    const len = Math.hypot(dx, dy) || 1
    out.set(ordered[i]!.frame, { dx: dx / len, dy: dy / len })
  }
  return out
}

function imagePoint(row: PoseFrameRow, name: string, xScale: number) {
  const p = row.landmarks[name]
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.visibility ?? 1) < 0.15) return null
  return new THREE.Vector3(-(p.x - 0.5) * xScale, -(p.y - 0.55) * 2, 0)
}

/** Racket direction in the pre-flip aligned stick, matching the image silhouette. */
export function racketDirInAlignedSpace(
  row: PoseFrameRow,
  dir: RacketImageDir,
  turn: {
    opening: number | null
    startFaceYaw: number
    leanWeight: number
    homeYaw: number
    aspect: number | null
  }
): THREE.Vector3 | null {
  const xScale = row.image_calib ? 2 * row.image_calib.aspect : 1.4
  const hipL = imagePoint(row, 'LEFT_HIP', xScale)
  const hipR = imagePoint(row, 'RIGHT_HIP', xScale)
  const shL = imagePoint(row, 'LEFT_SHOULDER', xScale)
  const shR = imagePoint(row, 'RIGHT_SHOULDER', xScale)
  // Track directions are already aspect-corrected, in the same x/y units as the image gather.
  const raw = new THREE.Vector3(-dir.dx * 2, -dir.dy * 2, 0)
  if (raw.lengthSq() < 1e-10) return null

  let aligned = raw.clone()
  if (hipL && hipR && shL && shR) {
    const hipMid = hipL.clone().add(hipR).multiplyScalar(0.5)
    const shMid = shL.clone().add(shR).multiplyScalar(0.5)
    const right = hipR.clone().sub(hipL).normalize()
    let up = shMid.sub(hipMid).normalize()
    const fwd = right.clone().cross(up)
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1)
    else fwd.normalize()
    up = fwd.clone().cross(right).normalize()
    right.copy(up).cross(fwd).normalize()
    aligned = new THREE.Vector3(raw.dot(right), raw.dot(up), raw.dot(fwd))
  }
  if (aligned.lengthSq() < 1e-10) return null
  aligned.normalize()

  if (turn.aspect != null) {
    let opening = turn.opening
    if (row.image_calib && opening == null) opening = Math.PI - turn.homeYaw
    const measured = row.image_calib ? opening : hipHeading(row)
    if (opening != null && measured != null) {
      const yawTurn = wrap(measured - opening)
      aligned.applyAxisAngle(UP, yawTurn)
      const frontal = 1 - THREE.MathUtils.smoothstep(turn.leanWeight, 0.25, 0.65)
      const cameraOffset = wrap(opening - (Math.PI - turn.homeYaw))
      const agreement =
        1 -
        THREE.MathUtils.smoothstep(
          Math.abs(cameraOffset),
          THREE.MathUtils.degToRad(70),
          THREE.MathUtils.degToRad(130)
        )
      const yaw = (turn.startFaceYaw + cameraOffset * agreement) * frontal
      aligned.applyAxisAngle(UP, yaw)
    }
  }
  return aligned.normalize()
}

