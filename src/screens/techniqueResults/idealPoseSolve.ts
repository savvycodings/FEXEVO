/**
 * Pose solve for the Compare Ideal Form figure. Kept free of app asset loading
 * so the same steps run on the device and in offline checks.
 */
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { LandmarkPoint, PoseFrameRow, WorldLandmarkPoint } from '../../lib/techniquePose'
import { applyIdealGrip, applyShirtMark, setIdealGripFrame, type IdealGrip, type IdealHands } from './idealAuthoredHands'
import {
  indexSkeleton,
  poseFramePairAtSwingT,
  resetBones,
  resolveStrokeWindow,
  type StrokeWindow,
} from './smart3dBones'
import { applyIkRetarget } from './smart3dIk'
import { refinePoseFrames } from './smart3dPoseRefine'
import { bodyYawFromStick, meanAngle } from './smart3dFacing'
import {
  alignPoseFrameHybrid,
  estimateClipAlignScale,
  estimateClipFacing,
  estimateClipLeanWeight,
  flipAlignedPoseY180,
  hermiteAlignedPose,
  type AlignedPose,
} from './smart3dPoseAlign'
import { measureRigCalibration, type RigCalibration } from './smart3dRigCalib'
import { lerpRootTravelMeters, strokeRootRef } from './smart3dRootTravel'

export const IDEAL_FIGURE_H = 1.8

function swapSideName(name: string): string {
  if (name.startsWith('LEFT_')) return `RIGHT_${name.slice(5)}`
  if (name.startsWith('RIGHT_')) return `LEFT_${name.slice(6)}`
  return name
}

function mirrorLandmarks(src: Record<string, LandmarkPoint>): Record<string, LandmarkPoint> {
  const out: Record<string, LandmarkPoint> = {}
  for (const [name, point] of Object.entries(src)) {
    out[swapSideName(name)] = { ...point, x: 1 - point.x }
  }
  return out
}

function mirrorWorld(
  src: Record<string, WorldLandmarkPoint> | null | undefined
): Record<string, WorldLandmarkPoint> | null | undefined {
  if (!src) return src
  const out: Record<string, WorldLandmarkPoint> = {}
  for (const [name, point] of Object.entries(src)) {
    out[swapSideName(name)] = { ...point, x: -point.x }
  }
  return out
}

/**
 * The stored Ideal model holds the racket in its left hand. The filmed ideal
 * forms are right-handed, so the pose is mirrored onto that rig and the figure
 * is mirrored back for display. Without both, the swing lands on the empty hand.
 */
export function mirrorIdealPose(frames: PoseFrameRow[]): PoseFrameRow[] {
  return frames.map((row) => ({
    ...row,
    landmarks: mirrorLandmarks(row.landmarks),
    world: mirrorWorld(row.world),
    racket_hand: row.racket_hand === 'left' ? 'right' : row.racket_hand === 'right' ? 'left' : row.racket_hand,
  }))
}

const _up = new THREE.Vector3(0, 1, 0)
const _faceAxis = new THREE.Vector3(0, 0, -1)
const _q = new THREE.Quaternion()
const _parentQ = new THREE.Quaternion()
const _worldQ = new THREE.Quaternion()
const HIP_FLEX_MIN = (-28 * Math.PI) / 180
const HIP_FLEX_MAX = (125 * Math.PI) / 180
const HIP_ABD_MIN = (-24 * Math.PI) / 180
const HIP_ABD_MAX = (46 * Math.PI) / 180

function boneWorld(bones: Map<string, THREE.Bone>, name: string): THREE.Vector3 | null {
  const bone = bones.get(name)
  return bone ? bone.getWorldPosition(new THREE.Vector3()) : null
}

export function chestForward(bones: Map<string, THREE.Bone>): THREE.Vector3 | null {
  const ls = boneWorld(bones, 'LeftUpperArm')
  const rs = boneWorld(bones, 'RightUpperArm')
  const hips = boneWorld(bones, 'Hips')
  if (!ls || !rs || !hips) return null
  const up = ls.clone().add(rs).multiplyScalar(0.5).sub(hips)
  const right = rs.clone().sub(ls)
  const fwd = new THREE.Vector3().crossVectors(up, right)
  if (fwd.lengthSq() < 1e-8) return null
  fwd.y = 0
  return fwd.lengthSq() > 1e-8 ? fwd.normalize() : null
}

/** Turn a bone around world up without changing its parent chain. */
function yawBoneWorld(bone: THREE.Bone, angle: number) {
  if (Math.abs(angle) < 1e-4) return
  bone.updateWorldMatrix(true, false)
  const parent = bone.parent
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.getWorldQuaternion(_worldQ)
  _q.setFromAxisAngle(_up, angle)
  bone.quaternion.copy(_parentQ.invert().multiply(_q.multiply(_worldQ)))
  bone.updateMatrix()
  bone.updateWorldMatrix(true, true)
}

/**
 * The Ideal head bind faces the opposite local axis from the shared head solver,
 * so a correct chest pose still leaves the face looking out the back of the skull.
 * Turn the head until it looks the same way as the chest.
 */
export function faceHeadWithChest(bones: Map<string, THREE.Bone>, overhead = false) {
  const neck = bones.get('Neck')
  const head = bones.get('Head')
  const fwd = chestForward(bones)
  if (!neck || !head || !fwd) return
  const face = _faceAxis.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()))
  face.y = 0
  if (face.lengthSq() < 1e-8) return
  face.normalize()
  if (face.dot(fwd) <= 0.25) {
    const faceYaw = Math.atan2(face.x, face.z)
    const chestYaw = Math.atan2(fwd.x, fwd.z)
    const delta = Math.atan2(Math.sin(chestYaw - faceYaw), Math.cos(chestYaw - faceYaw))
    yawBoneWorld(neck, delta)
  }
  levelHead(head, overhead ? bones.get('LeftHand') : undefined)
}

const HEAD_DOWN_MAX = (-22 * Math.PI) / 180
const HEAD_UP_MAX = (6 * Math.PI) / 180
const HEAD_UP_OVERHEAD = (42 * Math.PI) / 180

/**
 * The filmed pose has no reliable head depth, so the solved face tips back by
 * 15-35 degrees. Keep the face level; on overheads look up toward the racket
 * hand once it rises above the head, where the ball is struck.
 */
function levelHead(head: THREE.Bone, racketHand?: THREE.Bone) {
  const face = _faceAxis.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()))
  const flat = new THREE.Vector3(face.x, 0, face.z)
  if (flat.lengthSq() < 1e-8) return
  flat.normalize()
  const pitch = Math.asin(THREE.MathUtils.clamp(face.y, -1, 1))
  let target = THREE.MathUtils.clamp(pitch, HEAD_DOWN_MAX, HEAD_UP_MAX)
  if (racketHand) {
    const headPos = head.getWorldPosition(new THREE.Vector3())
    const to = racketHand.getWorldPosition(new THREE.Vector3()).sub(headPos)
    const rise = THREE.MathUtils.smoothstep(to.y, 0, 0.3)
    const reach = Math.hypot(to.x, to.z)
    const look = THREE.MathUtils.clamp(Math.atan2(to.y, Math.max(reach, 0.15)), 0, HEAD_UP_OVERHEAD)
    target += (look - target) * rise
  }
  if (Math.abs(target - pitch) < 1e-4) return
  const axis = new THREE.Vector3().crossVectors(flat, _up).normalize()
  const parent = head.parent
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  head.getWorldQuaternion(_worldQ)
  _q.setFromAxisAngle(axis, target - pitch)
  head.quaternion.copy(_parentQ.invert().multiply(_q.multiply(_worldQ)))
  head.updateMatrix()
  head.updateWorldMatrix(false, true)
}

const RACKET_HAND = ['LEFT_WRIST', 'LEFT_INDEX', 'LEFT_PINKY', 'LEFT_THUMB'] as const
const VOLLEY_HAND_AHEAD = 0.22

/**
 * A volley keeps the paddle in front of the chest. The filmed pose has no true
 * depth, so after contact the wrist can slide behind the body, which drops the
 * paddle behind the leg. Push the racket hand and elbow back in front.
 */
function keepVolleyHandAhead(aligned: AlignedPose): AlignedPose {
  const j = aligned.joints
  const ls = j.get('LEFT_SHOULDER')
  const rs = j.get('RIGHT_SHOULDER')
  const lh = j.get('LEFT_HIP')
  const rh = j.get('RIGHT_HIP')
  const wrist = j.get('LEFT_WRIST')
  if (!ls || !rs || !lh || !rh || !wrist) return aligned
  const shoulders = ls.clone().add(rs).multiplyScalar(0.5)
  const up = shoulders.clone().sub(lh.clone().add(rh).multiplyScalar(0.5))
  const fwd = new THREE.Vector3().crossVectors(up, rs.clone().sub(ls))
  fwd.y = 0
  if (fwd.lengthSq() < 1e-8) return aligned
  fwd.normalize()
  const ahead = wrist.clone().sub(shoulders).dot(fwd)
  if (ahead >= VOLLEY_HAND_AHEAD) return aligned
  const push = fwd.clone().multiplyScalar(VOLLEY_HAND_AHEAD - ahead)
  const joints = new Map(j)
  for (const name of RACKET_HAND) {
    const p = j.get(name)
    if (p) joints.set(name, p.clone().add(push))
  }
  const elbow = j.get('LEFT_ELBOW')
  if (elbow) joints.set('LEFT_ELBOW', elbow.clone().addScaledVector(push, 0.5))
  return { ...aligned, joints }
}

export function isOverheadShot(shotName: string): boolean {
  return /smash|bandeja|serve|vibora|víbora|overhead/i.test(shotName)
}

export type FootAxes = { toeLocal: THREE.Vector3; upLocal: THREE.Vector3 }

/**
 * Bind axes of the visible shoe. The toe bone does not run along the shoe, so
 * planting from the bone leaves the sole pitched and the toe off the chest line.
 */
export function measureFootAxes(bones: Map<string, THREE.Bone>, meshes: THREE.SkinnedMesh[]): Map<string, FootAxes> {
  const axes = new Map<string, FootAxes>()
  const vertex = new THREE.Vector3()
  for (const [footName, toeName] of [
    ['LeftFoot', 'LeftToeBase'],
    ['RightFoot', 'RightToeBase'],
  ] as const) {
    const foot = bones.get(footName)
    const toe = bones.get(toeName)
    if (!foot || !toe) continue
    foot.updateWorldMatrix(true, false)
    const footP = foot.getWorldPosition(new THREE.Vector3())
    const along = toe.getWorldPosition(new THREE.Vector3()).sub(footP)
    along.y = 0
    if (along.lengthSq() < 1e-8) continue
    along.normalize()
    const pts: THREE.Vector3[] = []
    for (const mesh of meshes) {
      mesh.skeleton.update()
      const pos = mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        mesh.getVertexPosition(i, vertex)
        mesh.localToWorld(vertex)
        if (vertex.distanceTo(footP) < 0.32) pts.push(vertex.clone())
      }
    }
    if (pts.length < 12) continue
    const floor = Math.min(...pts.map((p) => p.y))
    const sole = pts.filter((p) => p.y <= floor + 0.02)
    if (sole.length < 8) continue
    let tip = sole[0]!
    let heel = sole[0]!
    let tipD = -Infinity
    let heelD = Infinity
    for (const p of sole) {
      const d = p.clone().sub(footP).dot(along)
      if (d > tipD) {
        tipD = d
        tip = p
      }
      if (d < heelD) {
        heelD = d
        heel = p
      }
    }
    const meshFwd = tip.clone().sub(heel)
    meshFwd.y = 0
    if (meshFwd.lengthSq() < 1e-8) continue
    meshFwd.normalize()
    const q = foot.getWorldQuaternion(new THREE.Quaternion()).invert()
    const toeLocal = meshFwd.clone().applyQuaternion(q).normalize()
    const upLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
    upLocal.addScaledVector(toeLocal, -upLocal.dot(toeLocal))
    if (upLocal.lengthSq() < 1e-8) continue
    axes.set(footName, { toeLocal, upLocal: upLocal.normalize() })
  }
  return axes
}

function setFootFlat(foot: THREE.Bone, axes: FootAxes, forward: THREE.Vector3) {
  const toe = axes.toeLocal
  const up = axes.upLocal
  const right = new THREE.Vector3().crossVectors(up, toe).normalize()
  const src = new THREE.Matrix4().makeBasis(right, toe, up)
  const dstRight = new THREE.Vector3().crossVectors(_up, forward).normalize()
  const dstUp = new THREE.Vector3().crossVectors(forward, dstRight).normalize()
  const dst = new THREE.Matrix4().makeBasis(dstRight, forward, dstUp)
  const worldQ = new THREE.Quaternion().setFromRotationMatrix(dst.multiply(src.invert()))
  const parent = foot.parent
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  foot.quaternion.copy(_parentQ.invert().multiply(worldQ))
  foot.updateMatrix()
  foot.updateWorldMatrix(true, true)
}

/** Aim a bone so its bind rest axis points along a world direction. */
function aimBoneWorld(
  bone: THREE.Bone,
  bindQ: THREE.Quaternion,
  restLocal: THREE.Vector3,
  targetWorld: THREE.Vector3
) {
  if (restLocal.lengthSq() < 1e-12 || targetWorld.lengthSq() < 1e-12) return
  bone.quaternion.copy(bindQ)
  bone.updateMatrix()
  bone.updateWorldMatrix(true, false)
  const parent = bone.parent
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.getWorldQuaternion(_worldQ)
  const restWorld = restLocal.clone().applyQuaternion(_worldQ).normalize()
  const target = targetWorld.clone().normalize()
  if (restWorld.dot(target) > 0.999999) return
  const delta = new THREE.Quaternion().setFromUnitVectors(restWorld, target)
  const aimedWorld = delta.multiply(_worldQ)
  bone.quaternion.copy(_parentQ.invert().multiply(aimedWorld))
  bone.updateMatrix()
  bone.updateWorldMatrix(true, true)
}

/**
 * The Ideal hips bone is bound facing backward, so the shared leg solve reads a
 * forward crouch as hip extension and straightens the knees through the swing.
 * Re-aim the thighs and shins from the pose, measured off the hip line.
 */
export function followIdealLegs(
  bones: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>,
  restDirs: Map<string, THREE.Vector3>,
  pose: AlignedPose,
  space: THREE.Object3D
) {
  const leftHip = bones.get('LeftUpperLeg')
  const rightHip = bones.get('RightUpperLeg')
  if (!leftHip || !rightHip) return
  const left = leftHip.getWorldPosition(new THREE.Vector3())
  const right = rightHip.getWorldPosition(new THREE.Vector3())
  const rightAxis = right.sub(left)
  rightAxis.y = 0
  if (rightAxis.lengthSq() < 1e-8) return
  rightAxis.normalize()
  const fwd = new THREE.Vector3().crossVectors(_up, rightAxis).normalize()
  const basisQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rightAxis, _up, fwd))
  const basisInv = basisQ.clone().invert()

  for (const side of ['LEFT', 'RIGHT'] as const) {
    const upperName = side === 'LEFT' ? 'LeftUpperLeg' : 'RightUpperLeg'
    const lowerName = side === 'LEFT' ? 'LeftLowerLeg' : 'RightLowerLeg'
    const upper = bones.get(upperName)
    const lower = bones.get(lowerName)
    const bindU = bind.get(upperName)
    const bindL = bind.get(lowerName)
    const restU = restDirs.get(upperName)
    const restL = restDirs.get(lowerName)
    const hip = pose.joints.get(`${side}_HIP`)
    const knee = pose.joints.get(`${side}_KNEE`)
    const ankle = pose.joints.get(`${side}_ANKLE`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !hip || !knee) continue

    const hipW = hip.clone()
    const kneeW = knee.clone()
    space.localToWorld(hipW)
    space.localToWorld(kneeW)
    const thigh = kneeW.sub(hipW)
    if (thigh.lengthSq() < 1e-10) continue
    thigh.normalize()
    const local = thigh.clone().applyQuaternion(basisInv)
    const sideSign = side === 'LEFT' ? 1 : -1
    const flex = THREE.MathUtils.clamp(Math.atan2(local.z, -local.y), HIP_FLEX_MIN, HIP_FLEX_MAX)
    const abd = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(sideSign * local.x, -1, 1)),
      HIP_ABD_MIN,
      HIP_ABD_MAX
    )
    const aimed = new THREE.Vector3(
      sideSign * Math.sin(abd),
      -Math.cos(abd) * Math.cos(flex),
      Math.cos(abd) * Math.sin(flex)
    ).applyQuaternion(basisQ)
    aimBoneWorld(upper, bindU, restU, aimed)
    if (!ankle) continue
    const ankleW = ankle.clone()
    space.localToWorld(ankleW)
    const kneeNow = knee.clone()
    space.localToWorld(kneeNow)
    const shin = ankleW.sub(kneeNow)
    if (shin.lengthSq() < 1e-10) continue
    aimBoneWorld(lower, bindL, restL, shin)
  }
}

/**
 * A grounded crouch can leave the Ideal hips above the pose, so the shoes hover.
 * Drop the hips onto the pose ankles. A jump, where both ankles leave the floor, stays up.
 */
export function settleIdealHips(
  bones: Map<string, THREE.Bone>,
  pose: AlignedPose,
  calib: RigCalibration,
  space: THREE.Object3D
) {
  const hips = bones.get('Hips')
  const leftFoot = bones.get('LeftFoot')
  const rightFoot = bones.get('RightFoot')
  const leftAnkle = pose.joints.get('LEFT_ANKLE')
  const rightAnkle = pose.joints.get('RIGHT_ANKLE')
  if (!hips || !leftFoot || !rightFoot || !leftAnkle || !rightAnkle) return
  const stickLow = Math.min(leftAnkle.y, rightAnkle.y)
  if (stickLow > calib.footY + 0.08) return
  const boneLow = Math.min(
    leftFoot.getWorldPosition(new THREE.Vector3()).y,
    rightFoot.getWorldPosition(new THREE.Vector3()).y
  )
  const delta = stickLow - boneLow
  if (Math.abs(delta) < 0.008) return
  const world = hips.getWorldPosition(new THREE.Vector3())
  world.y += delta
  if (hips.parent) {
    hips.parent.updateWorldMatrix(true, false)
    hips.parent.worldToLocal(world)
  }
  hips.position.copy(world)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)
  space.updateWorldMatrix(true, true)
}

/**
 * Solved Ideal shoes twist outward and point behind the body. Planted feet stay
 * in line with the chest and flat on the floor. A lifted foot is left alone.
 */
export function standIdealFeet(
  bones: Map<string, THREE.Bone>,
  calib: RigCalibration,
  footAxes: Map<string, FootAxes>
) {
  const fwd = chestForward(bones)
  const hips = bones.get('Hips')
  if (!fwd || !hips) return
  const soleDrop = Math.max(0.04, calib.footY - (calib.soleY ?? 0))
  const chestYaw = Math.atan2(fwd.x, fwd.z)
  for (const footName of ['LeftFoot', 'RightFoot'] as const) {
    const foot = bones.get(footName)
    const axes = footAxes.get(footName)
    if (!foot || !axes) continue
    // Level every shoe, including a foot the pose has lifted. Skipping the raised
    // foot left it pitched toe-down, so the step looked broken and off the stance.
    const yaw = chestYaw
    setFootFlat(foot, axes, new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)))
  }

  let lowest = Infinity
  for (const name of ['LeftFoot', 'RightFoot'] as const) {
    const foot = boneWorld(bones, name)
    if (foot) lowest = Math.min(lowest, foot.y - soleDrop)
  }
  if (!Number.isFinite(lowest)) return
  // Only correct a grounded stance. A real jump stays off the floor.
  if (lowest > 0.16 || Math.abs(lowest - (calib.soleY ?? 0)) < 0.008) return
  const lift = (calib.soleY ?? 0) - lowest
  hips.getWorldPosition(_worldA)
  _worldA.y += lift
  if (hips.parent) {
    hips.parent.updateWorldMatrix(true, false)
    hips.parent.worldToLocal(_worldA)
  }
  hips.position.copy(_worldA)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)
}

const _worldA = new THREE.Vector3()

export function gripForShot(shotName: string): IdealGrip {
  const name = shotName.toLowerCase()
  if (name.includes('backhand')) return 'backhand'
  if (name.includes('volley') || isOverheadShot(name)) return 'continental'
  return 'forehand'
}

export type IdealFigure = ReturnType<typeof buildIdealFigure>

export function buildIdealFigure(
  scene: THREE.Object3D,
  hands: IdealHands | null,
  shirt: THREE.Texture | null,
  shotName: string,
  onGripError?: (err: unknown) => void
) {
  const grip = gripForShot(shotName)
  const overhead = isOverheadShot(shotName)
  const root = cloneSkinned(scene)
  if (hands) {
    try {
      applyIdealGrip(root, hands, grip)
    } catch (err) {
      onGripError?.(err)
    }
  }
  if (shirt) applyShirtMark(root, shirt)
  root.updateMatrixWorld(true)
  let hipsY = 0
  let headY = 0
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return
    if (o.name === 'Hips') hipsY = o.getWorldPosition(new THREE.Vector3()).y
    if (o.name === 'Head') headY = o.getWorldPosition(new THREE.Vector3()).y
  })
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const stanceH = headY > hipsY ? headY - box.min.y : size.y
  const baseScale = IDEAL_FIGURE_H / Math.max(stanceH, 1e-3)
  const basePos = new THREE.Vector3(-center.x * baseScale, -box.min.y * baseScale, -center.z * baseScale)
  root.scale.setScalar(baseScale)
  root.position.copy(basePos)
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh) mesh.frustumCulled = false
  })
  const skeleton = indexSkeleton(root)
  resetBones(skeleton.bonesByName, skeleton.bind, skeleton.bindPos)
  root.updateMatrixWorld(true)
  const calib = measureRigCalibration(skeleton.bonesByName)
  const footAxes = measureFootAxes(skeleton.bonesByName, skeleton.skinnedMeshes)
  const volley = /volley/i.test(shotName)
  return { root, ...skeleton, calib, footAxes, baseScale, basePos, grip, overhead, volley }
}

const TORSO = ['LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_HIP', 'RIGHT_HIP'] as const
const ARM_POINTS = ['WRIST', 'ELBOW', 'INDEX', 'PINKY', 'THUMB'].flatMap((n) => [`LEFT_${n}`, `RIGHT_${n}`])

function torsoCenter(row: PoseFrameRow): { x: number; y: number } | null {
  let x = 0
  let y = 0
  for (const name of TORSO) {
    const p = row.landmarks[name]
    if (!p) return null
    x += p.x / TORSO.length
    y += p.y / TORSO.length
  }
  return { x, y }
}

/** How far b sits off the a→c path, and how far a→c itself moves. */
function spikeOf(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) {
  const dev = Math.hypot(b.x - (a.x + c.x) / 2, b.y - (a.y + c.y) / 2)
  return { dev, span: Math.hypot(c.x - a.x, c.y - a.y) }
}

const ARM_LOST_VIS = 0.3
const ARM_STRETCH = 1.35
const ARM_GAP_MAX = 12

function dist2d(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * Arm points the tracker lost: near-zero confidence, or an arm far longer than
 * the same arm elsewhere in the clip. Rebuilt from the nearest good frames.
 */
function bridgeLostArms(rows: PoseFrameRow[]): PoseFrameRow[] {
  const out = rows.map((row) => ({ ...row, landmarks: { ...row.landmarks }, world: row.world ? { ...row.world } : row.world }))
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const names = ['WRIST', 'ELBOW', 'INDEX', 'PINKY', 'THUMB'].map((n) => `${side}_${n}`)
    const armLen = (row: PoseFrameRow): number | null => {
      const s = row.landmarks[`${side}_SHOULDER`]
      const e = row.landmarks[`${side}_ELBOW`]
      const w = row.landmarks[`${side}_WRIST`]
      const ls = row.landmarks.LEFT_SHOULDER
      const rs = row.landmarks.RIGHT_SHOULDER
      const lh = row.landmarks.LEFT_HIP
      const rh = row.landmarks.RIGHT_HIP
      if (!s || !e || !w || !ls || !rs || !lh || !rh) return null
      const torso = dist2d({ x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 }, { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 })
      return torso > 1e-4 ? Math.max(dist2d(s, e), dist2d(e, w)) / torso : null
    }
    const lens = rows.map(armLen)
    const known = lens.filter((n): n is number => n != null).sort((a, b) => a - b)
    if (known.length < 6) continue
    const typical = known[Math.floor(known.length * 0.5)]!
    const lost = rows.map((row, i) => {
      const w = row.landmarks[`${side}_WRIST`]
      if (!w) return true
      if ((w.visibility ?? 1) < ARM_LOST_VIS) return true
      const len = lens[i]
      return len != null && len > typical * ARM_STRETCH
    })
    let i = 0
    while (i < rows.length) {
      if (!lost[i]) {
        i++
        continue
      }
      let j = i
      while (j < rows.length && lost[j]) j++
      const before = i - 1
      const after = j
      if (before >= 0 && after < rows.length && j - i <= ARM_GAP_MAX) {
        const a = rows[before]!
        const b = rows[after]!
        for (let k = i; k < j; k++) {
          const u = (rows[k]!.frame - a.frame) / Math.max(1e-6, b.frame - a.frame)
          for (const name of names) {
            const pa = a.landmarks[name]
            const pb = b.landmarks[name]
            if (pa && pb) {
              out[k]!.landmarks[name] = {
                ...pa,
                x: pa.x + (pb.x - pa.x) * u,
                y: pa.y + (pb.y - pa.y) * u,
                ...(pa.z != null && pb.z != null ? { z: pa.z + (pb.z - pa.z) * u } : {}),
                visibility: Math.min(pa.visibility ?? 1, pb.visibility ?? 1),
              }
            }
            const wa = a.world?.[name]
            const wb = b.world?.[name]
            if (wa && wb && out[k]!.world) {
              out[k]!.world![name] = {
                ...wa,
                x: wa.x + (wb.x - wa.x) * u,
                y: wa.y + (wb.y - wa.y) * u,
                z: wa.z + (wb.z - wa.z) * u,
              }
            }
          }
        }
      }
      i = j
    }
  }
  return out
}

/**
 * The ideal-form videos have frames where the tracker jumps to another body or
 * throws one hand across the image for a single frame. Played back, these flick
 * the paddle and twist the figure. Drop whole-body jumps and bridge hand spikes.
 */
function dropTrackingSpikes(frames: PoseFrameRow[]): PoseFrameRow[] {
  let rows = [...frames].sort((a, b) => a.frame - b.frame)
  for (let pass = 0; pass < 3 && rows.length > 6; pass++) {
    const keep = rows.filter((row, i) => {
      if (i === 0 || i === rows.length - 1) return true
      const a = torsoCenter(rows[i - 1]!)
      const b = torsoCenter(row)
      const c = torsoCenter(rows[i + 1]!)
      if (!a || !b || !c) return true
      const { dev, span } = spikeOf(a, b, c)
      return !(dev > 0.04 && dev > 1.5 * span)
    })
    if (keep.length === rows.length) break
    rows = keep
  }
  rows = bridgeLostArms(rows)
  return rows.map((row, i) => {
    if (i === 0 || i === rows.length - 1) return row
    const prev = rows[i - 1]!
    const next = rows[i + 1]!
    let landmarks: Record<string, LandmarkPoint> | null = null
    let world: Record<string, WorldLandmarkPoint> | null | undefined = row.world
    for (const name of ARM_POINTS) {
      const a = prev.landmarks[name]
      const b = row.landmarks[name]
      const c = next.landmarks[name]
      if (!a || !b || !c) continue
      const { dev, span } = spikeOf(a, b, c)
      if (!(dev > 0.05 && dev > 1.5 * span)) continue
      if (!landmarks) landmarks = { ...row.landmarks }
      landmarks[name] = { ...b, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }
      const wa = prev.world?.[name]
      const wc = next.world?.[name]
      const wb = row.world?.[name]
      if (wa && wc && wb) {
        if (world === row.world) world = { ...row.world }
        world![name] = { ...wb, x: (wa.x + wc.x) / 2, y: (wa.y + wc.y) / 2, z: (wa.z + wc.z) / 2 }
      }
    }
    return landmarks ? { ...row, landmarks, world } : row
  })
}

export type IdealClip = ReturnType<typeof prepareIdealClip>

/** Mirror, refine and align the matched ideal pose for one figure. */
export function prepareIdealClip(
  rawFrames: PoseFrameRow[],
  figure: IdealFigure,
  impactFrame: number | null,
  fps: number | null,
  racketSide: 'LEFT' | 'RIGHT',
  strokeOverride: Partial<StrokeWindow> | null
) {
  const frames = rawFrames.length ? refinePoseFrames(mirrorIdealPose(dropTrackingSpikes(rawFrames))) : rawFrames
  const calib = figure.calib
  const alignScale = frames.length ? estimateClipAlignScale(frames, calib, true) : null
  const leanWeight = frames.length ? estimateClipLeanWeight(frames) : 0
  const facing = frames.length ? estimateClipFacing(frames) : 0
  const cache = new Map<number, AlignedPose | null>()
  const strokeWindow = frames.length
    ? resolveStrokeWindow(frames, impactFrame, fps, racketSide, strokeOverride)
    : null
  const rootRefX = strokeRootRef(frames, strokeWindow)
  const align = (row: PoseFrameRow): AlignedPose | null => {
    const hit = cache.get(row.frame)
    if (hit !== undefined) return hit
    const value = alignPoseFrameHybrid(row, {
      figureH: IDEAL_FIGURE_H,
      calib,
      mirrorXZ: false,
      lockedScale: alignScale ?? undefined,
      leanWeight,
      facingSign: facing,
    })
    if (cache.size > 400) cache.clear()
    cache.set(row.frame, value)
    return value
  }

  /** Aligned pose at swing time t, before any playback smoothing. */
  const sample = (t: number): AlignedPose | null => {
    const pair = poseFramePairAtSwingT(frames, impactFrame, fps, t, racketSide, strokeOverride)
    if (!pair) return null
    const a = align(pair.a)
    const b = align(pair.b)
    let aligned: AlignedPose | null
    if (a && b && pair.a.frame !== pair.b.frame) {
      let prevRow: PoseFrameRow | null = null
      let nextRow: PoseFrameRow | null = null
      for (const row of frames) {
        if (row.frame < pair.a.frame && (!prevRow || row.frame > prevRow.frame)) prevRow = row
        if (row.frame > pair.b.frame && (!nextRow || row.frame < nextRow.frame)) nextRow = row
      }
      aligned = hermiteAlignedPose(
        prevRow ? align(prevRow) : null,
        a,
        b,
        nextRow ? align(nextRow) : null,
        prevRow?.frame ?? pair.a.frame,
        pair.a.frame,
        pair.b.frame,
        nextRow?.frame ?? pair.b.frame,
        pair.alpha
      )
    } else aligned = a ?? b
    if (aligned && rootRefX != null) {
      const rootX = lerpRootTravelMeters(pair.a, pair.b, pair.alpha, rootRefX, IDEAL_FIGURE_H)
      if (Math.abs(rootX) > 1e-5) {
        const joints = new Map<string, THREE.Vector3>()
        for (const [name, point] of aligned.joints) {
          joints.set(name, point.clone().add(new THREE.Vector3(rootX, 0, 0)))
        }
        aligned = { ...aligned, joints }
      }
    }
    if (!aligned) return null
    aligned = flipAlignedPoseY180(aligned)
    return figure.volley ? keepVolleyHandAhead(aligned) : aligned
  }

  const yaws: number[] = []
  for (const t of [0, 0.03, 0.06, 0.09]) {
    const pair = poseFramePairAtSwingT(frames, impactFrame, fps, t, racketSide, strokeOverride)
    if (!pair) continue
    const aligned = align(pair.a)
    if (!aligned) continue
    const yaw = bodyYawFromStick(flipAlignedPoseY180(aligned), calib)
    if (yaw != null && Number.isFinite(yaw)) yaws.push(yaw)
  }
  const startFaceYaw = yaws.length ? meanAngle(yaws) : 0
  return { frames, sample, startFaceYaw }
}

/**
 * Pose the figure from one aligned frame. Solve runs on the unmirrored rig: a
 * negative parent scale is a reflection, and the bone aim uses world
 * quaternions, which cannot represent that. The caller mirrors for display.
 */
export function solveIdealPose(
  figure: IdealFigure,
  aligned: AlignedPose,
  space: THREE.Object3D,
  soften?: () => void
) {
  resetBones(figure.bonesByName, figure.bind, figure.bindPos)
  figure.root.scale.setScalar(figure.baseScale)
  figure.root.position.copy(figure.basePos)
  space.updateWorldMatrix(true, true)
  applyIkRetarget(figure.bonesByName, figure.restDirs, figure.bind, aligned, figure.calib, figure.bindPos, space)
  followIdealLegs(figure.bonesByName, figure.bind, figure.restDirs, aligned, space)
  settleIdealHips(figure.bonesByName, aligned, figure.calib, space)
  soften?.()
  faceHeadWithChest(figure.bonesByName, figure.overhead)
  standIdealFeet(figure.bonesByName, figure.calib, figure.footAxes)
  setIdealGripFrame(figure.root, figure.grip, 1)
  figure.root.updateWorldMatrix(true, true)
}
