import * as THREE from 'three'
import type { LandmarkPoint, PoseFrameRow, WorldLandmarkPoint } from '../../lib/techniquePose'
import { worldToChar } from './smart3dBones'
import type { RigCalibration } from './smart3dRigCalib'

const JOINTS = [
  'NOSE',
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
  'LEFT_HEEL',
  'RIGHT_HEEL',
  'LEFT_FOOT_INDEX',
  'RIGHT_FOOT_INDEX',
] as const

export type AlignedJointName = (typeof JOINTS)[number]

/**
 * MediaPipe pose mapped into v13 figure / meshFlip local space:
 * - Y up, +Z forward (after meshFlip the character faces this stick)
 * - Scale/offset registered to RigCalibration hips/feet
 */
export type AlignedPose = {
  joints: Map<string, THREE.Vector3>
  hipHeight: number
  standHipHeight: number
  fromWorld: boolean
  /** Uniform scale MP → rig meters. */
  scale: number
}

const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _fwd = new THREE.Vector3()
const _tmp = new THREE.Vector3()

function okWorld(p: WorldLandmarkPoint | undefined): p is WorldLandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && Number.isFinite(p!.z)
}

function okImg(p: LandmarkPoint | undefined): p is LandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && (p!.visibility ?? 1) >= 0.25
}

function gatherImage(row: PoseFrameRow): Map<string, THREE.Vector3> | null {
  const pts = new Map<string, THREE.Vector3>()
  for (const name of JOINTS) {
    const p = row.landmarks[name]
    if (!okImg(p)) continue
    // Image XY is the silhouette the student sees; mild MP z keeps elbows/knees from
    // collapsing into a flat cardboard cutout without inventing a jumping-jack depth.
    pts.set(name, new THREE.Vector3(-(p.x - 0.5) * 1.4, -(p.y - 0.55) * 2.0, (p.z ?? 0) * 0.45))
  }
  if (pts.has('LEFT_HIP') && pts.has('RIGHT_HIP') && pts.has('LEFT_SHOULDER') && pts.has('RIGHT_SHOULDER')) {
    return pts
  }
  return null
}

function gatherWorld(row: PoseFrameRow): Map<string, THREE.Vector3> | null {
  if (!row.world || Object.keys(row.world).length < 8) return null
  const pts = new Map<string, THREE.Vector3>()
  for (const name of JOINTS) {
    const w = row.world[name]
    if (!okWorld(w)) continue
    const [x, y, z] = worldToChar(w)
    pts.set(name, new THREE.Vector3(x, y, z))
  }
  if (pts.has('LEFT_HIP') && pts.has('RIGHT_HIP') && pts.has('LEFT_SHOULDER') && pts.has('RIGHT_SHOULDER')) {
    return pts
  }
  return null
}

function gatherRaw(
  row: PoseFrameRow,
  preferImage: boolean
): { pts: Map<string, THREE.Vector3>; fromWorld: boolean } | null {
  // Mesh retarget should follow the visible shot silhouette. Raw world landmarks on
  // single-camera padel clips often map a forward swing into a coronal "jumping jack".
  if (preferImage) {
    const image = gatherImage(row)
    if (image) return { pts: image, fromWorld: false }
    const world = gatherWorld(row)
    if (world) return { pts: world, fromWorld: true }
    return null
  }
  const world = gatherWorld(row)
  if (world) return { pts: world, fromWorld: true }
  const image = gatherImage(row)
  if (image) return { pts: image, fromWorld: false }
  return null
}

export type AlignOpts = {
  /** Fallback hip height if no calib. */
  figureH?: number
  calib?: RigCalibration | null
  /**
   * When the GLB is shown under Ry(180°), register stick XZ to the flipped hip
   * so the stick sits on the character instead of behind it.
   */
  mirrorXZ?: boolean
  /**
   * Prefer image landmarks for mesh IK (default true). World is fallback only.
   */
  preferImage?: boolean
}

const FOOT_JOINTS = [
  'LEFT_ANKLE',
  'RIGHT_ANKLE',
  'LEFT_HEEL',
  'RIGHT_HEEL',
  'LEFT_FOOT_INDEX',
  'RIGHT_FOOT_INDEX',
] as const

/**
 * Build hip-facing orthonormal basis and project into rig-registered space.
 */
export function alignPoseFrame(row: PoseFrameRow, opts: AlignOpts | number = {}): AlignedPose | null {
  const options: AlignOpts = typeof opts === 'number' ? { figureH: opts } : opts
  const figureH = options.figureH ?? 1.8
  const calib = options.calib ?? null
  const mirrorXZ = options.mirrorXZ === true
  const preferImage = options.preferImage !== false

  const raw = gatherRaw(row, preferImage)
  if (!raw) return null
  const { pts, fromWorld } = raw

  const hipL = pts.get('LEFT_HIP')!
  const hipR = pts.get('RIGHT_HIP')!
  const shL = pts.get('LEFT_SHOULDER')!
  const shR = pts.get('RIGHT_SHOULDER')!

  const hipMid = _tmp.copy(hipL).add(hipR).multiplyScalar(0.5).clone()
  const shMid = shL.clone().add(shR).multiplyScalar(0.5)

  _right.copy(hipR).sub(hipL).normalize()
  _up.copy(shMid).sub(hipMid).normalize()
  _fwd.copy(_right).cross(_up)
  if (_fwd.lengthSq() < 1e-8) {
    _fwd.set(0, 0, 1)
  } else {
    _fwd.normalize()
  }
  _up.copy(_fwd).cross(_right).normalize()
  _right.copy(_up).cross(_fwd).normalize()

  const aligned = new Map<string, THREE.Vector3>()
  let minY = Infinity
  for (const [name, p] of pts) {
    const d = p.clone().sub(hipMid)
    const v = new THREE.Vector3(d.dot(_right), d.dot(_up), d.dot(_fwd))
    aligned.set(name, v)
    minY = Math.min(minY, v.y)
  }

  const aHipL = aligned.get('LEFT_HIP')!
  const aHipR = aligned.get('RIGHT_HIP')!
  const aHipMid = aHipL.clone().add(aHipR).multiplyScalar(0.5)
  const anL = aligned.get('LEFT_ANKLE')
  const anR = aligned.get('RIGHT_ANKLE')
  // Floor from heels/toes when present so ankles aren't planted while heels hang below the soles.
  let mpFloorY = minY
  let footN = 0
  for (const name of FOOT_JOINTS) {
    const p = aligned.get(name)
    if (!p) continue
    footN++
    mpFloorY = Math.min(mpFloorY, p.y)
  }
  if (footN === 0 && anL && anR) mpFloorY = 0.5 * (anL.y + anR.y)
  const mpHipH = Math.max(0.15, aHipMid.y - mpFloorY)

  const targetHipH = calib?.hipHeight ?? figureH * 0.52
  const targetSoleY = calib?.soleY ?? 0
  const targetHeadY = calib?.headY ?? figureH * 0.95
  const scale = targetHipH / mpHipH

  let limbScale = scale
  if (calib && anL && anR) {
    const knL = aligned.get('LEFT_KNEE')
    const knR = aligned.get('RIGHT_KNEE')
    if (knL && knR) {
      const mpThigh = 0.5 * (aHipL.distanceTo(knL) + aHipR.distanceTo(knR))
      const mpShin = 0.5 * (knL.distanceTo(anL) + knR.distanceTo(anR))
      const mpLeg = Math.max(1e-3, mpThigh + mpShin)
      const rigLeg = calib.thighLen + calib.shinLen
      limbScale = 0.5 * scale + 0.5 * (rigLeg / mpLeg)
    }
  }

  // Prefer head height so the stick skull sits inside the mesh head (not floating above).
  const aNose = aligned.get('NOSE')
  if (aNose) {
    const mpHeadH = Math.max(0.2, aNose.y - mpFloorY)
    const targetHeadH = Math.max(0.2, targetHeadY - targetSoleY)
    const headScale = targetHeadH / mpHeadH
    // Head-weighted: hip-only left the stick short; head-only can overshoot — bias head.
    limbScale = 0.35 * limbScale + 0.65 * headScale
  }

  const out = new Map<string, THREE.Vector3>()
  for (const [name, v] of aligned) {
    out.set(
      name,
      new THREE.Vector3(
        (v.x - aHipMid.x) * limbScale,
        (v.y - mpFloorY) * limbScale + targetSoleY,
        (v.z - aHipMid.z) * limbScale
      )
    )
  }

  // Keep the lowest foot marker on the sole plane (heels often sit below ankles).
  let outFloor = Infinity
  for (const name of FOOT_JOINTS) {
    const p = out.get(name)
    if (p) outFloor = Math.min(outFloor, p.y)
  }
  if (Number.isFinite(outFloor)) {
    const lift = targetSoleY - outFloor
    if (Math.abs(lift) > 1e-5) {
      for (const p of out.values()) p.y += lift
      outFloor = targetSoleY
    }
  }

  // Final anatomical fit: feet on sole, nose on Head bone (mid-skull for the stick circle).
  const outNose = out.get('NOSE')
  const outHipL = out.get('LEFT_HIP')
  const outHipR = out.get('RIGHT_HIP')
  if (outNose && outHipL && outHipR && Number.isFinite(outFloor)) {
    const span = outNose.y - outFloor
    const targetSpan = Math.max(0.2, targetHeadY - targetSoleY)
    if (span > 1e-3 && Math.abs(span - targetSpan) > 1e-3) {
      const s = targetSpan / span
      const hipX = 0.5 * (outHipL.x + outHipR.x)
      const hipZ = 0.5 * (outHipL.z + outHipR.z)
      for (const p of out.values()) {
        p.y = (p.y - outFloor) * s + targetSoleY
        p.x = hipX + (p.x - hipX) * s
        p.z = hipZ + (p.z - hipZ) * s
      }
    }
  }

  // Shift mid-hip XZ onto the skeleton. With mesh Ry(180°), use flipped hip mid.
  if (calib) {
    const oL = out.get('LEFT_HIP')!
    const oR = out.get('RIGHT_HIP')!
    const oMid = oL.clone().add(oR).multiplyScalar(0.5)
    const tx = mirrorXZ ? -calib.hipMid.x : calib.hipMid.x
    const tz = mirrorXZ ? -calib.hipMid.z : calib.hipMid.z
    const dx = tx - oMid.x
    const dz = tz - oMid.z
    for (const p of out.values()) {
      p.x += dx
      p.z += dz
    }
  }

  const oL = out.get('LEFT_HIP')!
  const oR = out.get('RIGHT_HIP')!
  const hipHeight = 0.5 * (oL.y + oR.y) - targetSoleY

  return {
    joints: out,
    hipHeight,
    standHipHeight: targetHipH,
    fromWorld,
    scale: limbScale,
  }
}

export function alignedDir(pose: AlignedPose, a: string, b: string): THREE.Vector3 | null {
  const pa = pose.joints.get(a)
  const pb = pose.joints.get(b)
  if (!pa || !pb) return null
  const d = pb.clone().sub(pa)
  if (d.lengthSq() < 1e-10) return null
  return d.normalize()
}

export function alignedMid(pose: AlignedPose, a: string, b: string): THREE.Vector3 | null {
  const pa = pose.joints.get(a)
  const pb = pose.joints.get(b)
  if (!pa || !pb) return null
  return pa.clone().add(pb).multiplyScalar(0.5)
}

/**
 * Map stick/IK targets into meshFlip space (Ry 180°) so they register on the
 * yaw-flipped GLB while the stick stays a sibling of meshFlip under the figure group.
 */
export function flipAlignedPoseY180(pose: AlignedPose): AlignedPose {
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, v] of pose.joints) {
    joints.set(name, new THREE.Vector3(-v.x, v.y, -v.z))
  }
  return { ...pose, joints }
}

/**
 * Blend two stick poses in rig space. Used so Play/scrub sample continuously between
 * MediaPipe frames the way the Sample swing samples continuously along a baked clip.
 */
export function lerpAlignedPose(a: AlignedPose, b: AlignedPose, k: number): AlignedPose {
  const t = Math.max(0, Math.min(1, k))
  if (t <= 1e-6) return a
  if (t >= 1 - 1e-6) return b
  const joints = new Map<string, THREE.Vector3>()
  const names = new Set<string>([...a.joints.keys(), ...b.joints.keys()])
  for (const name of names) {
    const pa = a.joints.get(name)
    const pb = b.joints.get(name)
    if (pa && pb) joints.set(name, pa.clone().lerp(pb, t))
    else if (pa) joints.set(name, pa.clone())
    else if (pb) joints.set(name, pb.clone())
  }
  return {
    joints,
    hipHeight: a.hipHeight + (b.hipHeight - a.hipHeight) * t,
    standHipHeight: a.standHipHeight + (b.standHipHeight - a.standHipHeight) * t,
    fromWorld: a.fromWorld && b.fromWorld,
    scale: a.scale + (b.scale - a.scale) * t,
  }
}

export const ALIGN_JOINT_NAMES = JOINTS
