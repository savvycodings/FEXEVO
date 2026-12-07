import * as THREE from 'three'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { resolveStrokeWindow, type StrokeWindow } from './smart3dBones'
import { alignPoseFrame, type AlignedPose, type AlignOpts } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Vision-style ease for temporal blend between analysis frames. */
function ease(t: number) {
  return t * t * (3 - 2 * t)
}

/** Defaults match AXEVO-360-Vision when no rig calib is available. */
const DEFAULT_LEN = {
  thigh: 0.456,
  shin: 0.47,
  upperArm: 0.272,
  forearm: 0.284,
}

export type PrimitiveLengths = {
  thigh: number
  shin: number
  upperArm: number
  forearm: number
}

export type PrimitivePoseOpts = AlignOpts & {
  lengths?: Partial<PrimitiveLengths> | null
  /** Soften mid-joint snaps after length enforcement (0..1). */
  midBlend?: number
}

function lengthsFrom(calib: RigCalibration | null | undefined, override?: Partial<PrimitiveLengths> | null): PrimitiveLengths {
  return {
    thigh: override?.thigh ?? calib?.thighLen ?? DEFAULT_LEN.thigh,
    shin: override?.shin ?? calib?.shinLen ?? DEFAULT_LEN.shin,
    upperArm: override?.upperArm ?? calib?.upperArmLen ?? DEFAULT_LEN.upperArm,
    forearm: override?.forearm ?? calib?.forearmLen ?? DEFAULT_LEN.forearm,
  }
}

/**
 * Analytical two-bone mid joint (Vision `knee`): fixed segment lengths, pole bent off the hip→ankle line.
 */
export function solveTwoBoneMid(
  root: THREE.Vector3,
  end: THREE.Vector3,
  pole: THREE.Vector3 | null,
  len1: number,
  len2: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const line = end.clone().sub(root)
  const dist = Math.min(line.length(), len1 + len2 - 1e-4)
  if (dist < 1e-6) return out.copy(root)
  const axis = line.normalize()
  const run = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist)
  let bend: THREE.Vector3
  if (pole) {
    bend = pole.clone().sub(root)
    bend.addScaledVector(axis, -bend.dot(axis))
    if (bend.lengthSq() < 1e-8) {
      bend.set(0, 0, 1).addScaledVector(axis, -axis.z)
      if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0)
    }
  } else {
    bend = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z)
    if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0)
  }
  bend.normalize()
  const rise = Math.sqrt(Math.max(0, len1 * len1 - run * run))
  return out.copy(root).addScaledVector(axis, run).addScaledVector(bend, rise)
}

function setJoint(pose: AlignedPose, name: string, v: THREE.Vector3) {
  const existing = pose.joints.get(name)
  if (existing) existing.copy(v)
  else pose.joints.set(name, v.clone())
}

/**
 * Rebuild elbows/knees to fixed anthropometric lengths so limbs never rubber-band.
 */
export function enforceLimbLengths(pose: AlignedPose, lens: PrimitiveLengths, midBlend = 0.85): AlignedPose {
  const sides: Array<'LEFT' | 'RIGHT'> = ['LEFT', 'RIGHT']
  for (const side of sides) {
    const hip = pose.joints.get(`${side}_HIP`)
    const ankle = pose.joints.get(`${side}_ANKLE`)
    const knee = pose.joints.get(`${side}_KNEE`)
    if (hip && ankle) {
      const mid = solveTwoBoneMid(hip, ankle, knee ?? null, lens.thigh, lens.shin)
      if (knee && midBlend < 1) mid.lerp(knee, 1 - midBlend)
      setJoint(pose, `${side}_KNEE`, mid)
    }
    const sh = pose.joints.get(`${side}_SHOULDER`)
    const wr = pose.joints.get(`${side}_WRIST`)
    const el = pose.joints.get(`${side}_ELBOW`)
    if (sh && wr) {
      const mid = solveTwoBoneMid(sh, wr, el ?? null, lens.upperArm, lens.forearm)
      if (el && midBlend < 1) mid.lerp(el, 1 - midBlend)
      setJoint(pose, `${side}_ELBOW`, mid)
    }
  }
  return pose
}

function lerpAligned(a: AlignedPose, b: AlignedPose, t: number): AlignedPose {
  const k = ease(clamp(t, 0, 1))
  const joints = new Map<string, THREE.Vector3>()
  const names = new Set([...a.joints.keys(), ...b.joints.keys()])
  for (const name of names) {
    const pa = a.joints.get(name)
    const pb = b.joints.get(name)
    if (pa && pb) joints.set(name, pa.clone().lerp(pb, k))
    else if (pa) joints.set(name, pa.clone())
    else if (pb) joints.set(name, pb.clone())
  }
  return {
    joints,
    hipHeight: a.hipHeight + (b.hipHeight - a.hipHeight) * k,
    standHipHeight: a.standHipHeight,
    fromWorld: a.fromWorld && b.fromWorld,
    scale: a.scale + (b.scale - a.scale) * k,
  }
}

function framesInStroke(
  frames: PoseFrameRow[],
  stroke: StrokeWindow
): PoseFrameRow[] {
  const list = frames
    .filter((f) => f.frame >= stroke.startFrame && f.frame <= stroke.endFrame)
    .sort((a, b) => a.frame - b.frame)
  return list.length ? list : [...frames].sort((a, b) => a.frame - b.frame)
}

/**
 * Continuous PrimitivePose at swing-normalized playT.
 * Lerps between analysis frames (not nearest-only), then enforces fixed limb lengths.
 * Never uses Seedance orbit landmarks — analysis poseFrames only.
 */
export function primitivePoseAt(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  playT: number,
  side: 'LEFT' | 'RIGHT' = 'RIGHT',
  strokeOverride?: Partial<StrokeWindow> | null,
  opts: PrimitivePoseOpts = {}
): AlignedPose | null {
  if (!frames?.length) return null
  const stroke = resolveStrokeWindow(frames, impactFrame, fps, side, strokeOverride)
  const windowed = framesInStroke(frames, stroke)
  if (!windowed.length) return null

  const span = Math.max(1e-3, stroke.endFrame - stroke.startFrame)
  const target = stroke.startFrame + clamp(playT, 0, 1) * span

  let i1 = 0
  while (i1 < windowed.length - 1 && windowed[i1 + 1]!.frame <= target) i1++
  const i2 = Math.min(windowed.length - 1, i1 + 1)
  const f0 = windowed[i1]!
  const f1 = windowed[i2]!
  const tFrame =
    f1.frame > f0.frame ? clamp((target - f0.frame) / (f1.frame - f0.frame), 0, 1) : 0

  const alignOpts: AlignOpts = {
    figureH: opts.figureH,
    calib: opts.calib,
    mirrorXZ: opts.mirrorXZ,
  }
  const a0 = alignPoseFrame(f0, alignOpts)
  const a1 = alignPoseFrame(f1, alignOpts)
  if (!a0 && !a1) return null
  let blended: AlignedPose
  if (a0 && a1) blended = lerpAligned(a0, a1, tFrame)
  else blended = (a0 ?? a1)!

  const lens = lengthsFrom(opts.calib, opts.lengths)
  return enforceLimbLengths(blended, lens, opts.midBlend ?? 0.85)
}

/**
 * Stick + IK share one figure-local pose (no Ry(π) / mirrorXZ double flip).
 * `ik` is the same as `stick` so the GLB faces the MediaPipe dots.
 */
export function primitivePoseForIk(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  playT: number,
  side: 'LEFT' | 'RIGHT' = 'RIGHT',
  strokeOverride?: Partial<StrokeWindow> | null,
  opts: PrimitivePoseOpts = {}
): { stick: AlignedPose; ik: AlignedPose } | null {
  const stick = primitivePoseAt(frames, impactFrame, fps, playT, side, strokeOverride, {
    ...opts,
    mirrorXZ: false,
  })
  if (!stick) return null
  return { stick, ik: stick }
}
