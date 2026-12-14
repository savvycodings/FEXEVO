import * as THREE from 'three'
import type { LandmarkPoint, PoseFrameRow, WorldLandmarkPoint } from '../../lib/techniquePose'
import { sampleTrack, type MotionSample, type MotionTrack } from './smart3dMotion'
import { V13_DRIVEN_BONES, V13_HINGES, V13_STRESS_DEG, type BioJoints } from './smart3dRigProfile'

/**
 * One Play sample: root assist + MediaPipe-derived joint flexions for calibrated hinges.
 */
export type BoneSample = {
  root: MotionSample
  joints: BioJoints
  /** True when flexions came from world landmarks. */
  fromWorld: boolean
}

export type StrokeWindow = {
  startFrame: number
  contactFrame: number
  endFrame: number
}

export type BoneTrack = {
  samples: BoneSample[]
  contactAt: number
  usedWorld: boolean
  stroke: StrokeWindow
}

/** @deprecated transitional. */
export type BonePose = Record<string, [number, number, number, number]>

const SAMPLES = 60
const BEFORE_CONTACT_S = 0.9
/** Lob finishes peak late — keep enough post-contact for the high arm to read. */
const AFTER_CONTACT_S = 0.85
const MIN_VIS = 0.25
const DEFAULT_CONTACT_AT = 0.65
const DEG = Math.PI / 180

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function okImg(p: LandmarkPoint | undefined): p is LandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && (p!.visibility ?? 1) >= MIN_VIS
}

function okWorld(p: WorldLandmarkPoint | undefined): p is WorldLandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && Number.isFinite(p!.z)
}

function midImg(a: LandmarkPoint, b: LandmarkPoint) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 }
}

function angleAt(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number {
  const v1x = ax - bx
  const v1y = ay - by
  const v1z = az - bz
  const v2x = cx - bx
  const v2y = cy - by
  const v2z = cz - bz
  const d1 = Math.hypot(v1x, v1y, v1z) || 1e-6
  const d2 = Math.hypot(v2x, v2y, v2z) || 1e-6
  return Math.acos(clamp((v1x * v2x + v1y * v2y + v1z * v2z) / (d1 * d2), -1, 1))
}

function flexionFromHinge(hingeRad: number, maxDeg: number): number {
  return clamp(Math.PI - hingeRad, 0, maxDeg * DEG)
}

/** MediaPipe world → character (Y-up, +Z forward). */
export function worldToChar(p: WorldLandmarkPoint): [number, number, number] {
  return [-p.x, -p.y, -p.z]
}

function sub(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function len(v: [number, number, number]) {
  return Math.hypot(v[0], v[1], v[2]) || 1e-6
}

/** Athletic crouch ceiling — foreshortened image thighs must not chair-fold the hinge. */
const IMAGE_HIP_FLEX_CAP = 60 * DEG

/** Thigh pitch from straight −Y (standing). Uses sagittal preference (Y/Z). */
function hipFlexFromSegment(
  hip: [number, number, number],
  kn: [number, number, number],
  maxRad = V13_STRESS_DEG.hip * DEG
): number {
  const t = sub(kn, hip)
  const n = len(t)
  // Angle from −Y in the sagittal-ish plane (ignore lateral for hinge).
  const pitch = Math.atan2(t[2], -t[1])
  const fromVert = Math.acos(clamp(-t[1] / n, -1, 1))
  // Prefer forward crouch pitch when present; else full 3D angle from vertical.
  const flex = Math.abs(pitch) > 0.08 ? Math.max(fromVert, Math.abs(pitch)) : fromVert
  return clamp(flex, 0, maxRad)
}

/** Forward torso fold: trunk pitch from +Y toward +Z. */
function spinePitchFromTrunk(hipMid: [number, number, number], shMid: [number, number, number]): number {
  const t = sub(shMid, hipMid)
  const pitch = Math.atan2(t[2], Math.max(1e-3, t[1]))
  return clamp(pitch, 0, V13_STRESS_DEG.spinePitch * DEG)
}

function spineLeanFromTrunk(hipMid: [number, number, number], shMid: [number, number, number]): number {
  const t = sub(shMid, hipMid)
  return clamp(Math.atan2(t[0], Math.max(1e-3, t[1])), -V13_STRESS_DEG.spineLean * DEG, V13_STRESS_DEG.spineLean * DEG)
}

function footFlexFrom(
  kn: [number, number, number],
  an: [number, number, number],
  tip: [number, number, number] | null
): number {
  if (!tip) return 0
  const ankle = angleAt(kn[0], kn[1], kn[2], an[0], an[1], an[2], tip[0], tip[1], tip[2])
  return clamp(ankle - Math.PI / 2, 0, V13_STRESS_DEG.foot * DEG)
}

function wristFlexFrom(el: [number, number, number], wr: [number, number, number]): number {
  const dx = wr[0] - el[0]
  const dy = wr[1] - el[1]
  const dz = wr[2] - el[2]
  const horiz = Math.hypot(dx, dz) || 1e-6
  return clamp(Math.abs(Math.atan2(dy, horiz)), 0, V13_STRESS_DEG.wrist * DEG)
}

/** Shoulder elevation from A-pose horizontal using upper-arm world segment. */
function shoulderElevFrom(sh: [number, number, number], el: [number, number, number]): number {
  const t = sub(el, sh)
  const horiz = Math.hypot(t[0], t[2]) || 1e-6
  // A-pose arm is roughly horizontal; drop below horizontal is elevation toward side.
  return clamp(Math.atan2(-t[1], horiz), 0, V13_STRESS_DEG.shoulder * DEG)
}

/**
 * Hip-centered world: vertical ankle extent shrinks as hips drop into a crouch.
 * Returns drop as a fraction of figure height (0..~0.4).
 */
function crouchDropFromAnkles(
  anL: [number, number, number],
  anR: [number, number, number],
  standingAnkleY: number
): number {
  const cur = 0.5 * (Math.abs(anL[1]) + Math.abs(anR[1]))
  const stand = Math.max(standingAnkleY, 0.35)
  return clamp(1 - cur / stand, 0, 0.42)
}

function crouchDropFromFlex(joints: BioJoints): number {
  const knee = (joints.kneeL + joints.kneeR) * 0.5
  const hip = (joints.hipFlexL + joints.hipFlexR) * 0.5
  const pitch = joints.spinePitch
  // Geometric squat: knees + hips + torso fold must move COM down visibly.
  const fromKnee = (knee / (100 * DEG)) * 0.22
  const fromHip = (hip / (90 * DEG)) * 0.18
  const fromPitch = (pitch / (55 * DEG)) * 0.08
  return clamp(fromKnee + fromHip + fromPitch, 0, 0.42)
}

function jointsFromWorld(
  w: Record<string, WorldLandmarkPoint>,
  standingAnkleY?: number
): { joints: BioJoints; ankleY: number } | null {
  const need = [
    'LEFT_SHOULDER',
    'RIGHT_SHOULDER',
    'LEFT_ELBOW',
    'RIGHT_ELBOW',
    'LEFT_WRIST',
    'RIGHT_WRIST',
    'LEFT_HIP',
    'RIGHT_HIP',
    'LEFT_KNEE',
    'RIGHT_KNEE',
    'LEFT_ANKLE',
    'RIGHT_ANKLE',
  ] as const
  for (const k of need) if (!okWorld(w[k])) return null

  const L = (name: string) => worldToChar(w[name]!)
  const tip = (name: string): [number, number, number] | null => (okWorld(w[name]) ? L(name) : null)
  const shL = L('LEFT_SHOULDER')
  const shR = L('RIGHT_SHOULDER')
  const elL = L('LEFT_ELBOW')
  const elR = L('RIGHT_ELBOW')
  const wrL = L('LEFT_WRIST')
  const wrR = L('RIGHT_WRIST')
  const hipL = L('LEFT_HIP')
  const hipR = L('RIGHT_HIP')
  const knL = L('LEFT_KNEE')
  const knR = L('RIGHT_KNEE')
  const anL = L('LEFT_ANKLE')
  const anR = L('RIGHT_ANKLE')
  const ftL = tip('LEFT_FOOT_INDEX') ?? tip('LEFT_HEEL')
  const ftR = tip('RIGHT_FOOT_INDEX') ?? tip('RIGHT_HEEL')

  const shMid: [number, number, number] = [
    (shL[0] + shR[0]) / 2,
    (shL[1] + shR[1]) / 2,
    (shL[2] + shR[2]) / 2,
  ]
  const hipMid: [number, number, number] = [
    (hipL[0] + hipR[0]) / 2,
    (hipL[1] + hipR[1]) / 2,
    (hipL[2] + hipR[2]) / 2,
  ]

  const joints: BioJoints = {
    elbowL: flexionFromHinge(
      angleAt(shL[0], shL[1], shL[2], elL[0], elL[1], elL[2], wrL[0], wrL[1], wrL[2]),
      V13_STRESS_DEG.elbow
    ),
    elbowR: flexionFromHinge(
      angleAt(shR[0], shR[1], shR[2], elR[0], elR[1], elR[2], wrR[0], wrR[1], wrR[2]),
      V13_STRESS_DEG.elbow
    ),
    kneeL: flexionFromHinge(
      angleAt(hipL[0], hipL[1], hipL[2], knL[0], knL[1], knL[2], anL[0], anL[1], anL[2]),
      V13_STRESS_DEG.knee
    ),
    kneeR: flexionFromHinge(
      angleAt(hipR[0], hipR[1], hipR[2], knR[0], knR[1], knR[2], anR[0], anR[1], anR[2]),
      V13_STRESS_DEG.knee
    ),
    shoulderElevL: shoulderElevFrom(shL, elL),
    shoulderElevR: shoulderElevFrom(shR, elR),
    hipFlexL: hipFlexFromSegment(hipL, knL),
    hipFlexR: hipFlexFromSegment(hipR, knR),
    footFlexL: footFlexFrom(knL, anL, ftL),
    footFlexR: footFlexFrom(knR, anR, ftR),
    wristFlexL: wristFlexFrom(elL, wrL),
    wristFlexR: wristFlexFrom(elR, wrR),
    torsoTwist: clamp(
      Math.atan2(shR[2] - shL[2], shR[0] - shL[0]),
      -V13_STRESS_DEG.torsoTwist * DEG,
      V13_STRESS_DEG.torsoTwist * DEG
    ),
    spineLean: spineLeanFromTrunk(hipMid, shMid),
    spinePitch: spinePitchFromTrunk(hipMid, shMid),
  }

  const ankleY = 0.5 * (Math.abs(anL[1]) + Math.abs(anR[1]))
  void standingAnkleY
  return { joints, ankleY }
}

function jointsFromImage(l: Record<string, LandmarkPoint>): BioJoints | null {
  if (!okImg(l.LEFT_HIP) || !okImg(l.RIGHT_HIP) || !okImg(l.LEFT_SHOULDER) || !okImg(l.RIGHT_SHOULDER)) return null
  const z = (p: LandmarkPoint) => (p.z ?? 0) * 0.35
  const ang2 = (a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint) =>
    angleAt(a.x, a.y, z(a), b.x, b.y, z(b), c.x, c.y, z(c))
  const pt = (p: LandmarkPoint): [number, number, number] => [-(p.x), -(p.y), z(p)]

  const elbowL =
    okImg(l.LEFT_ELBOW) && okImg(l.LEFT_WRIST)
      ? flexionFromHinge(ang2(l.LEFT_SHOULDER, l.LEFT_ELBOW, l.LEFT_WRIST), V13_STRESS_DEG.elbow)
      : 0.25
  const elbowR =
    okImg(l.RIGHT_ELBOW) && okImg(l.RIGHT_WRIST)
      ? flexionFromHinge(ang2(l.RIGHT_SHOULDER, l.RIGHT_ELBOW, l.RIGHT_WRIST), V13_STRESS_DEG.elbow)
      : 0.25
  const kneeL =
    okImg(l.LEFT_KNEE) && okImg(l.LEFT_ANKLE)
      ? flexionFromHinge(ang2(l.LEFT_HIP, l.LEFT_KNEE, l.LEFT_ANKLE), V13_STRESS_DEG.knee)
      : 0.55
  const kneeR =
    okImg(l.RIGHT_KNEE) && okImg(l.RIGHT_ANKLE)
      ? flexionFromHinge(ang2(l.RIGHT_HIP, l.RIGHT_KNEE, l.RIGHT_ANKLE), V13_STRESS_DEG.knee)
      : 0.55

  const elevImg = (sh: LandmarkPoint, el: LandmarkPoint) => {
    const dx = -(el.x - sh.x)
    const dy = -(el.y - sh.y)
    return clamp(Math.atan2(-dy, Math.abs(dx) + 1e-6), 0, V13_STRESS_DEG.shoulder * DEG)
  }
  const hipImg = (hip: LandmarkPoint, kn: LandmarkPoint) =>
    hipFlexFromSegment(pt(hip), pt(kn), IMAGE_HIP_FLEX_CAP)

  const sh = midImg(l.LEFT_SHOULDER, l.RIGHT_SHOULDER)
  const hip = midImg(l.LEFT_HIP, l.RIGHT_HIP)
  // Image Y-down: forward lean ≈ shoulders lower / shifted; use dy + mild z.
  const trunk: [number, number, number] = [-(sh.x - hip.x), -(sh.y - hip.y), z(sh) - z(hip)]
  // In image, crouch often has larger hip-shoulder vertical; pitch from depth + lean.
  const spinePitch = clamp(Math.atan2(Math.abs(trunk[2]) + Math.max(0, -trunk[1]) * 0.35, Math.max(0.05, Math.abs(trunk[1]))), 0, V13_STRESS_DEG.spinePitch * DEG)
  const spineLean = clamp(Math.atan2(sh.x - hip.x, Math.max(1e-3, hip.y - sh.y)), -V13_STRESS_DEG.spineLean * DEG, V13_STRESS_DEG.spineLean * DEG)

  return {
    elbowL,
    elbowR,
    kneeL,
    kneeR,
    shoulderElevL: okImg(l.LEFT_ELBOW) ? elevImg(l.LEFT_SHOULDER, l.LEFT_ELBOW) : 0.2,
    shoulderElevR: okImg(l.RIGHT_ELBOW) ? elevImg(l.RIGHT_SHOULDER, l.RIGHT_ELBOW) : 0.2,
    hipFlexL: okImg(l.LEFT_KNEE) ? hipImg(l.LEFT_HIP, l.LEFT_KNEE) : 0.35,
    hipFlexR: okImg(l.RIGHT_KNEE) ? hipImg(l.RIGHT_HIP, l.RIGHT_KNEE) : 0.35,
    footFlexL:
      okImg(l.LEFT_KNEE) && okImg(l.LEFT_ANKLE)
        ? footFlexFrom(pt(l.LEFT_KNEE), pt(l.LEFT_ANKLE), okImg(l.LEFT_FOOT_INDEX) ? pt(l.LEFT_FOOT_INDEX) : okImg(l.LEFT_HEEL) ? pt(l.LEFT_HEEL) : null)
        : 0,
    footFlexR:
      okImg(l.RIGHT_KNEE) && okImg(l.RIGHT_ANKLE)
        ? footFlexFrom(pt(l.RIGHT_KNEE), pt(l.RIGHT_ANKLE), okImg(l.RIGHT_FOOT_INDEX) ? pt(l.RIGHT_FOOT_INDEX) : okImg(l.RIGHT_HEEL) ? pt(l.RIGHT_HEEL) : null)
        : 0,
    wristFlexL: okImg(l.LEFT_ELBOW) && okImg(l.LEFT_WRIST) ? wristFlexFrom(pt(l.LEFT_ELBOW), pt(l.LEFT_WRIST)) : 0,
    wristFlexR: okImg(l.RIGHT_ELBOW) && okImg(l.RIGHT_WRIST) ? wristFlexFrom(pt(l.RIGHT_ELBOW), pt(l.RIGHT_WRIST)) : 0,
    torsoTwist: clamp(
      Math.atan2((l.LEFT_SHOULDER.z ?? 0) - (l.RIGHT_SHOULDER.z ?? 0), l.LEFT_SHOULDER.x - l.RIGHT_SHOULDER.x),
      -V13_STRESS_DEG.torsoTwist * DEG,
      V13_STRESS_DEG.torsoTwist * DEG
    ),
    spineLean,
    spinePitch,
  }
}

function rootFromJoints(
  joints: BioJoints,
  rootTrack: MotionTrack | null,
  u: number,
  worldDrop: number | null
): MotionSample {
  const fromTrack = rootTrack ? sampleTrack(rootTrack, u) : { yaw: 0, tilt: 0, drop: 0 }
  // When world ankle drop is available, do not also stack image flexDrop (double-sit).
  const drop =
    worldDrop != null && worldDrop > 1e-4
      ? clamp(Math.max(fromTrack.drop * 0.25, worldDrop), 0, 0.42)
      : Math.max(fromTrack.drop * 0.35, crouchDropFromFlex(joints))
  return {
    yaw: fromTrack.yaw,
    // Forward crouch: tip whole figure with spine pitch (sagittal).
    tilt: clamp(fromTrack.tilt * 0.25 + joints.spineLean * 0.4, -0.5, 0.5),
    drop,
  }
}

const REST_JOINTS: BioJoints = {
  elbowL: 0.2,
  elbowR: 0.2,
  kneeL: 0.25,
  kneeR: 0.25,
  shoulderElevL: 0.15,
  shoulderElevR: 0.15,
  hipFlexL: 0.1,
  hipFlexR: 0.1,
  footFlexL: 0,
  footFlexR: 0,
  wristFlexL: 0,
  wristFlexR: 0,
  torsoTwist: 0,
  spineLean: 0,
  spinePitch: 0,
}

function lerpJoints(a: BioJoints, b: BioJoints, k: number): BioJoints {
  const L = (x: number, y: number) => x + (y - x) * k
  return {
    elbowL: L(a.elbowL, b.elbowL),
    elbowR: L(a.elbowR, b.elbowR),
    kneeL: L(a.kneeL, b.kneeL),
    kneeR: L(a.kneeR, b.kneeR),
    shoulderElevL: L(a.shoulderElevL, b.shoulderElevL),
    shoulderElevR: L(a.shoulderElevR, b.shoulderElevR),
    hipFlexL: L(a.hipFlexL, b.hipFlexL),
    hipFlexR: L(a.hipFlexR, b.hipFlexR),
    footFlexL: L(a.footFlexL, b.footFlexL),
    footFlexR: L(a.footFlexR, b.footFlexR),
    wristFlexL: L(a.wristFlexL, b.wristFlexL),
    wristFlexR: L(a.wristFlexR, b.wristFlexR),
    torsoTwist: L(a.torsoTwist, b.torsoTwist),
    spineLean: L(a.spineLean, b.spineLean),
    spinePitch: L(a.spinePitch, b.spinePitch),
  }
}

function lerpSample(a: BoneSample, b: BoneSample, k: number): BoneSample {
  return {
    root: {
      yaw: a.root.yaw + (b.root.yaw - a.root.yaw) * k,
      tilt: a.root.tilt + (b.root.tilt - a.root.tilt) * k,
      drop: a.root.drop + (b.root.drop - a.root.drop) * k,
    },
    joints: lerpJoints(a.joints, b.joints, k),
    fromWorld: a.fromWorld && b.fromWorld,
  }
}

function smoothSamples(samples: BoneSample[]): BoneSample[] {
  if (samples.length < 3) return samples
  return samples.map((_, i) => {
    const a = samples[Math.max(0, i - 1)]!
    const b = samples[i]!
    const c = samples[Math.min(samples.length - 1, i + 1)]!
    return lerpSample(lerpSample(a, c, 0.5), b, 0.5)
  })
}

function resample(times: number[], samples: BoneSample[], count: number): BoneSample[] {
  if (!samples.length) return []
  const out: BoneSample[] = []
  const start = times[0]!
  const end = times[times.length - 1]!
  let j = 0
  for (let i = 0; i < count; i++) {
    const t = start + ((end - start) * i) / Math.max(1, count - 1)
    while (j < times.length - 2 && times[j + 1]! < t) j++
    const t0 = times[j]!
    const t1 = times[j + 1] ?? t0
    const k = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0
    out.push(lerpSample(samples[j]!, samples[Math.min(samples.length - 1, j + 1)]!, k))
  }
  return out
}

export function resolveStrokeWindow(
  frames: PoseFrameRow[],
  impactFrame: number | null,
  fps: number | null,
  side: 'LEFT' | 'RIGHT',
  override?: Partial<StrokeWindow> | null
): StrokeWindow {
  const rate = fps && fps > 0 ? fps : 30
  const fallbackContact = impactFrame ?? frames[Math.floor(frames.length * DEFAULT_CONTACT_AT)]!.frame
  if (override?.startFrame != null && override?.endFrame != null && override?.contactFrame != null) {
    return {
      startFrame: override.startFrame,
      contactFrame: override.contactFrame,
      endFrame: override.endFrame,
    }
  }

  const wristKey = side === 'LEFT' ? 'LEFT_WRIST' : 'RIGHT_WRIST'
  const speeds: { frame: number; v: number }[] = []
  for (let i = 0; i < frames.length; i++) {
    const a = frames[Math.max(0, i - 1)]!
    const b = frames[Math.min(frames.length - 1, i + 1)]!
    const pa = a.landmarks[wristKey]
    const pb = b.landmarks[wristKey]
    if (!okImg(pa) || !okImg(pb)) {
      speeds.push({ frame: frames[i]!.frame, v: 0 })
      continue
    }
    const span = Math.max(1, b.frame - a.frame)
    const v = (Math.hypot(pb.x - pa.x, pb.y - pa.y) * rate) / span
    speeds.push({ frame: frames[i]!.frame, v })
  }

  let contact = fallbackContact
  if (speeds.length >= 6) {
    let peak = speeds[0]!
    for (const s of speeds) if (s.v > peak.v) peak = s
    if (peak.v > 1e-4) contact = peak.frame
  }
  if (impactFrame != null) contact = impactFrame

  const peakV = Math.max(...speeds.map((s) => s.v), 0)
  const floor = peakV * 0.1
  let start = contact
  let end = contact
  if (peakV > 1e-4) {
    const byFrame = new Map(speeds.map((s) => [s.frame, s.v]))
    const sorted = [...frames].sort((a, b) => a.frame - b.frame)
    const idx = sorted.findIndex((f) => f.frame >= contact)
    const at = idx >= 0 ? idx : Math.floor(sorted.length / 2)
    let i = at
    while (i > 0 && (byFrame.get(sorted[i - 1]!.frame) ?? 0) >= floor) i--
    start = sorted[i]!.frame
    i = at
    while (i < sorted.length - 1 && (byFrame.get(sorted[i + 1]!.frame) ?? 0) >= floor) i++
    end = sorted[i]!.frame
  } else {
    start = contact - BEFORE_CONTACT_S * rate
    end = contact + AFTER_CONTACT_S * rate
  }

  start = Math.min(start, contact - 0.15 * rate)
  end = Math.max(end, contact + 0.2 * rate)

  // Lob / high finish: wrist often peaks after speed drops. Extend the window through
  // the highest post-contact wrist so Play doesn't freeze the arm in the air mid-finish.
  const sorted = [...frames].sort((a, b) => a.frame - b.frame)
  let peakWristY = Infinity
  let peakWristFrame = contact
  for (const row of sorted) {
    if (row.frame < contact || row.frame > contact + 1.2 * rate) continue
    const w = row.landmarks[wristKey]
    if (!okImg(w)) continue
    if (w.y < peakWristY) {
      peakWristY = w.y
      peakWristFrame = row.frame
    }
  }
  if (peakWristFrame > end) {
    end = Math.min(sorted[sorted.length - 1]!.frame, peakWristFrame + 0.15 * rate)
  }

  return { startFrame: start, contactFrame: contact, endFrame: end }
}

export function playerBoneTrack(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  side: 'LEFT' | 'RIGHT',
  rootTrack: MotionTrack | null,
  strokeOverride?: Partial<StrokeWindow> | null
): BoneTrack | null {
  if (!frames?.length) return null
  const stroke = resolveStrokeWindow(frames, impactFrame, fps, side, strokeOverride)
  const from = stroke.startFrame
  const to = stroke.endFrame
  const contact = stroke.contactFrame

  // Standing ankle baseline (max vertical extent in window) for COM drop.
  let standingAnkleY = 0
  for (const row of frames) {
    if (row.frame < from || row.frame > to || !row.world) continue
    const got = jointsFromWorld(row.world)
    if (got) standingAnkleY = Math.max(standingAnkleY, got.ankleY)
  }

  const built: { t: number; sample: BoneSample }[] = []
  let imageCount = 0

  for (const row of frames) {
    if (row.frame < from || row.frame > to) continue
    let joints: BioJoints | null = null
    let fromWorld = false
    let worldDrop: number | null = null
    // Image flexions first — they follow the visible swing. World 3D on side-on
    // padel clips often reads elbows/shoulders nearly straight (jumping-jack A-pose).
    joints = jointsFromImage(row.landmarks)
    if (joints) imageCount++
    if (row.world) {
      const got = jointsFromWorld(row.world, standingAnkleY)
      if (got) {
        if (standingAnkleY > 0.2) {
          const anL = worldToChar(row.world.LEFT_ANKLE!)
          const anR = worldToChar(row.world.RIGHT_ANKLE!)
          worldDrop = crouchDropFromAnkles(anL, anR, standingAnkleY)
        }
        if (!joints) {
          joints = got.joints
          fromWorld = true
        }
      }
    }
    if (!joints) continue
    const u = clamp((row.frame - from) / Math.max(1e-3, to - from), 0, 1)
    built.push({
      t: row.frame,
      sample: {
        root: rootFromJoints(joints, rootTrack, u, worldDrop),
        joints,
        fromWorld,
      },
    })
  }
  if (built.length < 6) return null

  const times = built.map((b) => b.t)
  const samples = resample(times, smoothSamples(built.map((b) => b.sample)), SAMPLES)
  const y0 = samples[0]!.root.yaw
  for (const s of samples) {
    s.root.yaw -= y0
    // Keep absolute tilt/drop — crouch must not be zeroed by first-frame subtract.
  }
  const start = times[0]!
  const end = times[times.length - 1]!
  const usedWorld = imageCount / built.length < 0.5
  if (__DEV__ && !usedWorld) {
    console.warn('[smart3d] bone track using image landmarks for mesh swing')
  }
  return {
    samples,
    contactAt: end > start ? clamp((contact - start) / (end - start), 0.05, 0.95) : DEFAULT_CONTACT_AT,
    usedWorld,
    stroke: { startFrame: start, contactFrame: contact, endFrame: end },
  }
}

export function idealBoneTrackFromFrames(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  side: 'LEFT' | 'RIGHT',
  rootTrack: MotionTrack | null,
  strokeOverride?: Partial<StrokeWindow> | null
): BoneTrack | null {
  return playerBoneTrack(frames, impactFrame, fps, side, rootTrack, strokeOverride)
}

export function sampleBoneTrack(track: BoneTrack, t: number): BoneSample {
  const { samples } = track
  if (!samples.length) {
    return { root: { yaw: 0, tilt: 0, drop: 0 }, joints: { ...REST_JOINTS }, fromWorld: false }
  }
  const f = clamp(t, 0, 1) * (samples.length - 1)
  const i = Math.floor(f)
  return lerpSample(samples[i]!, samples[Math.min(samples.length - 1, i + 1)]!, f - i)
}

export function poseFrameAtSwingT(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  playT: number,
  side: 'LEFT' | 'RIGHT' = 'RIGHT',
  strokeOverride?: Partial<StrokeWindow> | null
): PoseFrameRow | null {
  const pair = poseFramePairAtSwingT(frames, impactFrame, fps, playT, side, strokeOverride)
  if (!pair) return null
  return pair.alpha < 0.5 ? pair.a : pair.b
}

/**
 * Two MediaPipe rows that bracket the swing playhead, plus blend weight in [0,1].
 * Continuous sampling between frames is what keeps the skinned figures fluid on Play.
 */
export function poseFramePairAtSwingT(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null,
  fps: number | null,
  playT: number,
  side: 'LEFT' | 'RIGHT' = 'RIGHT',
  strokeOverride?: Partial<StrokeWindow> | null
): { a: PoseFrameRow; b: PoseFrameRow; alpha: number; targetFrame: number } | null {
  if (!frames?.length) return null
  const stroke = resolveStrokeWindow(frames, impactFrame, fps, side, strokeOverride)
  const span = Math.max(1e-3, stroke.endFrame - stroke.startFrame)
  const target = stroke.startFrame + clamp(playT, 0, 1) * span

  // Closest frame at-or-before and at-or-after the playhead (order-independent).
  let lo: PoseFrameRow | null = null
  let hi: PoseFrameRow | null = null
  for (const row of frames) {
    if (row.frame <= target && (!lo || row.frame > lo.frame)) lo = row
    if (row.frame >= target && (!hi || row.frame < hi.frame)) hi = row
  }
  if (!lo && !hi) return null
  if (!lo) lo = hi!
  if (!hi) hi = lo!
  if (lo.frame === hi.frame) {
    return { a: lo, b: hi, alpha: 0, targetFrame: target }
  }
  const alpha = clamp((target - lo.frame) / Math.max(1e-3, hi.frame - lo.frame), 0, 1)
  return { a: lo, b: hi, alpha, targetFrame: target }
}

/** DEV freeze-frame QA line for Compare scrub. */
export function formatPoseMatchQa(sample: BoneSample, playT: number): string {
  const j = sample.joints
  const deg = (r: number) => ((r * 180) / Math.PI).toFixed(0)
  return `[smart3d:qa] t=${playT.toFixed(2)} world=${sample.fromWorld} knee=${deg(j.kneeL)}/${deg(j.kneeR)} hip=${deg(j.hipFlexL)}/${deg(j.hipFlexR)} pitch=${deg(j.spinePitch)} lean=${deg(j.spineLean)} drop=${sample.root.drop.toFixed(3)} elbow=${deg(j.elbowL)}/${deg(j.elbowR)}`
}

const _axis = new THREE.Vector3()
const _delta = new THREE.Quaternion()
const _aimed = new THREE.Quaternion()

/**
 * Apply calibrated hinges. Multiple hinges on the same bone accumulate
 * (Spine pitch then lean) instead of each resetting from bind.
 */
export function applyLandmarkPose(
  bonesByName: Map<string, THREE.Bone>,
  _restDirs: Map<string, THREE.Vector3>,
  bind: Map<string, THREE.Quaternion>,
  sample: BoneSample | null | undefined
): number {
  const joints = sample?.joints ?? REST_JOINTS

  for (const name of V13_DRIVEN_BONES) {
    const bone = bonesByName.get(name)
    const q = bind.get(name)
    if (bone && q) bone.quaternion.copy(q)
  }

  const started = new Set<string>()
  let aimed = 0
  for (const h of V13_HINGES) {
    const bone = bonesByName.get(h.bone)
    const bindQ = bind.get(h.bone)
    if (!bone || !bindQ) continue
    const raw = joints[h.joint]
    // spineLean can be signed; others are flex ≥ 0
    const flex =
      h.joint === 'spineLean' || h.joint === 'torsoTwist'
        ? clamp(raw, -h.maxRad, h.maxRad)
        : clamp(raw, 0, h.maxRad)
    if (Math.abs(flex) < 1e-4) continue
    if (!started.has(h.bone)) {
      bone.quaternion.copy(bindQ)
      started.add(h.bone)
    }
    _axis.set(h.axis[0], h.axis[1], h.axis[2])
    _delta.setFromAxisAngle(_axis, flex)
    if (h.weight >= 0.999) {
      bone.quaternion.multiply(_delta)
    } else {
      _aimed.copy(bone.quaternion).multiply(_delta)
      bone.quaternion.slerp(_aimed, h.weight)
    }
    bone.updateMatrix()
    bone.updateWorldMatrix(false, false)
    aimed++
  }
  return aimed
}

export function updateSkinnedMeshes(meshes: THREE.SkinnedMesh[]) {
  for (const mesh of meshes) {
    mesh.skeleton?.update()
  }
}

export function resetBones(
  bonesByName: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>,
  bindPos?: Map<string, THREE.Vector3>
) {
  for (const [name, bone] of bonesByName) {
    const q = bind.get(name)
    if (q) bone.quaternion.copy(q)
    const p = bindPos?.get(name)
    if (p) bone.position.copy(p)
  }
}

/** @deprecated */
export function applyBonePose(
  bonesByName: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>,
  _pose: BonePose
) {
  resetBones(bonesByName, bind)
}

export function indexSkeleton(root: THREE.Object3D): {
  bonesByName: Map<string, THREE.Bone>
  bind: Map<string, THREE.Quaternion>
  bindPos: Map<string, THREE.Vector3>
  restDirs: Map<string, THREE.Vector3>
  skinnedMeshes: THREE.SkinnedMesh[]
} {
  const bonesByName = new Map<string, THREE.Bone>()
  const bind = new Map<string, THREE.Quaternion>()
  const bindPos = new Map<string, THREE.Vector3>()
  const restDirs = new Map<string, THREE.Vector3>()
  const skinnedMeshes: THREE.SkinnedMesh[] = []

  root.traverse((o) => {
    const skinned = o as THREE.SkinnedMesh
    if (skinned.isSkinnedMesh) {
      skinned.frustumCulled = false
      skinned.matrixAutoUpdate = true
      skinnedMeshes.push(skinned)
    }
  })

  for (const mesh of skinnedMeshes) {
    for (const bone of mesh.skeleton?.bones ?? []) {
      if (!bone?.name) continue
      bone.matrixAutoUpdate = true
      bonesByName.set(bone.name, bone)
      if (!bind.has(bone.name)) {
        bind.set(bone.name, bone.quaternion.clone())
        bindPos.set(bone.name, bone.position.clone())
      }
    }
  }

  if (!bonesByName.size) {
    root.traverse((o) => {
      const bone = o as THREE.Bone
      if (!bone.isBone || !bone.name) return
      bonesByName.set(bone.name, bone)
      bind.set(bone.name, bone.quaternion.clone())
      bindPos.set(bone.name, bone.position.clone())
    })
  }

  root.updateMatrixWorld(true)
  const wPos = (n: string): THREE.Vector3 | null => {
    const b = bonesByName.get(n)
    return b ? b.getWorldPosition(new THREE.Vector3()) : null
  }
  const wQInv = new THREE.Quaternion()
  /** World-space vector → the bone's own bind-local frame (what restDirs stores). */
  const toLocal = (bone: THREE.Bone, v: THREE.Vector3) => {
    bone.getWorldQuaternion(wQInv).invert()
    return v.clone().applyQuaternion(wQInv)
  }
  /** Anatomical hip-mid → shoulder-mid axis at bind (spine/chest aim reference). */
  const hipMid = (() => {
    const a = wPos('LeftUpperLeg')
    const b = wPos('RightUpperLeg')
    return a && b ? a.clone().add(b).multiplyScalar(0.5) : null
  })()
  const shoulderMid = (() => {
    const a = wPos('LeftUpperArm')
    const b = wPos('RightUpperArm')
    return a && b ? a.clone().add(b).multiplyScalar(0.5) : null
  })()

  for (const [name, bone] of bonesByName) {
    if (!bindPos.has(name)) bindPos.set(name, bone.position.clone())
    let dir: THREE.Vector3 | null = null

    // 1) Rigs with many helper bones (twist / share / finger / racket) can't rely on
    //    "first child": pick the intended anatomical target explicitly.
    const me = bone.getWorldPosition(new THREE.Vector3())
    if ((name === 'Spine' || name === 'Chest') && hipMid && shoulderMid) {
      dir = toLocal(bone, shoulderMid.clone().sub(hipMid))
    } else if (name in REST_TARGET) {
      const target = REST_TARGET[name]!
      const tp = target ? wPos(target) : null
      if (tp) dir = toLocal(bone, tp.clone().sub(me))
      else if (!target) {
        // Aim along the incoming segment (parent → bone), i.e. extend the limb.
        const parent = bone.parent as THREE.Bone | null
        if (parent?.isBone) {
          dir = toLocal(bone, me.clone().sub(parent.getWorldPosition(new THREE.Vector3())))
        }
      }
    }

    // 2) Generic fallback: first real bone child with length (never racket / mesh nodes).
    if (!dir || dir.lengthSq() < 1e-10) {
      dir = null
      for (const child of bone.children) {
        if (!(child as THREE.Bone).isBone) continue
        const d = child.position.clone()
        if (d.lengthSq() > 1e-8) {
          dir = d
          break
        }
      }
    }
    if (!dir || dir.lengthSq() < 1e-8) {
      if (name.includes('Leg') || name.includes('Foot')) dir = new THREE.Vector3(0, -1, 0)
      else if (name.startsWith('Right')) dir = new THREE.Vector3(-1, 0, 0)
      else if (name === 'Head') dir = new THREE.Vector3(0, 1, 0)
      else dir = new THREE.Vector3(1, 0, 0)
    }
    restDirs.set(name, dir.normalize())
  }

  return { bonesByName, bind, bindPos, restDirs, skinnedMeshes }
}

/**
 * Intended rest-axis target per driven bone. `null` = extend the incoming segment.
 * CC-style rigs hang twist/share/finger/racket nodes off the same bones, so the old
 * "first child" rule pointed hands at the pinky and the chest at the neck offset.
 */
const REST_TARGET: Record<string, string | null> = {
  Hips: 'Spine',
  Spine1: 'Chest',
  Neck: 'Head',
  Head: null,
  LeftShoulder: 'LeftUpperArm',
  RightShoulder: 'RightUpperArm',
  LeftUpperArm: 'LeftLowerArm',
  RightUpperArm: 'RightLowerArm',
  LeftLowerArm: 'LeftHand',
  RightLowerArm: 'RightHand',
  LeftHand: null,
  RightHand: null,
  LeftUpperLeg: 'LeftLowerLeg',
  RightUpperLeg: 'RightLowerLeg',
  LeftLowerLeg: 'LeftFoot',
  RightLowerLeg: 'RightFoot',
  LeftFoot: 'LeftToeBase',
  RightFoot: 'RightToeBase',
}
