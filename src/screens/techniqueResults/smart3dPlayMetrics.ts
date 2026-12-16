import { poseAngle, type PoseAngleJoint } from '../../lib/poseJointAngles'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { poseFrameAtSwingT, resolveStrokeWindow, type StrokeWindow } from './smart3dBones'
import { warpPlayTime } from './smart3dWarp'

export type PlayMetricId = 'knee' | 'elbow' | 'torso'

export type PlayMetricRow = {
  id: PlayMetricId
  labelKey: string
  you: number | null
  ideal: number | null
  diff: number | null
}

const METRICS: Array<{ id: PlayMetricId; joint: PoseAngleJoint; labelKey: string }> = [
  { id: 'knee', joint: 'knee', labelKey: 'analysis.smart3dKnee' },
  { id: 'elbow', joint: 'elbow', labelKey: 'analysis.smart3dElbow' },
  { id: 'torso', joint: 'torso', labelKey: 'analysis.smart3dTorso' },
]

/**
 * Ideal vs You joint angles at the shared Compare Play clock (Ideal time contact-warped).
 */
export function playSyncedBiomech(
  playT: number,
  youFrames: PoseFrameRow[] | undefined,
  idealFrames: PoseFrameRow[] | undefined,
  opts: {
    youImpact: number | null
    idealImpact: number | null
    youFps: number | null
    idealFps: number | null
    side: 'LEFT' | 'RIGHT'
    youStroke?: Partial<StrokeWindow> | null
    idealStroke?: Partial<StrokeWindow> | null
    youContactAt?: number
    idealContactAt?: number
    /** Ideal's own 0..1 when each swing plays at its real speed (skips the contact warp). */
    idealT?: number
  }
): PlayMetricRow[] {
  if (!youFrames?.length) return []
  const t = Math.max(0, Math.min(1, playT))
  const idealT =
    opts.idealT != null
      ? Math.max(0, Math.min(1, opts.idealT))
      : opts.youContactAt != null && opts.idealContactAt != null
      ? warpPlayTime(
          t,
          { contactAt: opts.youContactAt },
          { contactAt: opts.idealContactAt }
        )
      : t

  const youRow = poseFrameAtSwingT(
    youFrames,
    opts.youImpact,
    opts.youFps,
    t,
    opts.side,
    opts.youStroke
  )
  const idealRow =
    idealFrames?.length
      ? poseFrameAtSwingT(
          idealFrames,
          opts.idealImpact,
          opts.idealFps,
          idealT,
          opts.side,
          opts.idealStroke
        )
      : null

  return METRICS.map(({ id, joint, labelKey }) => {
    const you = poseAngle(youRow, joint, opts.side)
    const ideal = poseAngle(idealRow, joint, opts.side)
    const diff = you != null && ideal != null ? you - ideal : null
    return { id, labelKey, you, ideal, diff }
  })
}

/** Resolve the player stroke once so boneTrack + IK share the same window. */
export function resolvePlayerStroke(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  side: 'LEFT' | 'RIGHT'
): StrokeWindow | null {
  if (!frames?.length) return null
  return resolveStrokeWindow(frames, impactFrame, fps, side)
}

/** Phase A / DEV checklist: is this clip ready for reincarnation QA? */
export function reincarnationQaSummary(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null
): {
  frameCount: number
  worldCount: number
  worldOk: boolean
  hasImpact: boolean
  racketCount: number
} {
  const list = frames ?? []
  let worldCount = 0
  let racketCount = 0
  for (const f of list) {
    if (f.world && Object.keys(f.world).length >= 8) worldCount++
    if (Array.isArray(f.racket_bbox) && f.racket_bbox.length === 4) racketCount++
  }
  return {
    frameCount: list.length,
    worldCount,
    worldOk: worldCount >= Math.max(8, Math.floor(list.length * 0.25)),
    hasImpact: impactFrame != null && Number.isFinite(impactFrame),
    racketCount,
  }
}
