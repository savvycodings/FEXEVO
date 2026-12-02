import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'
import { V13_HINGES } from './smart3dRigProfile'

const _parentQ = new THREE.Quaternion()
const _parentInv = new THREE.Quaternion()
const _boneW = new THREE.Quaternion()
const _bindW = new THREE.Quaternion()
const _restW = new THREE.Vector3()
const _toTarget = new THREE.Vector3()
const _pole = new THREE.Vector3()
const _hinge = new THREE.Vector3()
const _planar = new THREE.Vector3()
const _axis = new THREE.Vector3()
const _delta = new THREE.Quaternion()
const _tmp = new THREE.Vector3()
const _hipsW = new THREE.Vector3()
const _midA = new THREE.Vector3()
const _midB = new THREE.Vector3()
const _rootPos = new THREE.Vector3()

function setBoneWorldAim(
  bone: THREE.Bone,
  bindQ: THREE.Quaternion,
  restLocal: THREE.Vector3,
  targetWorldDir: THREE.Vector3,
  weight: number
) {
  bone.quaternion.copy(bindQ)
  bone.updateMatrix()
  bone.updateWorldMatrix(true, false)
  const parent = bone.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.getWorldQuaternion(_boneW)
  _restW.copy(restLocal).applyQuaternion(_boneW).normalize()
  _delta.setFromUnitVectors(_restW, targetWorldDir)
  const aimedWorld = _delta.clone().multiply(_boneW)
  _parentInv.copy(_parentQ).invert()
  const localAimed = _parentInv.clone().multiply(aimedWorld)
  if (weight >= 0.999) bone.quaternion.copy(localAimed)
  else bone.quaternion.copy(bindQ).slerp(localAimed, weight)
  bone.updateMatrix()
  bone.updateWorldMatrix(false, false)
}

/**
 * Analytical two-bone IK. rootPos must be the live upper-bone world position.
 */
function solveTwoBone(
  upper: THREE.Bone,
  lower: THREE.Bone,
  bindU: THREE.Quaternion,
  bindL: THREE.Quaternion,
  restU: THREE.Vector3,
  restL: THREE.Vector3,
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  len1: number,
  len2: number,
  hingeLocal: [number, number, number],
  poleHint: THREE.Vector3 | null,
  weight: number
) {
  const maxReach = len1 + len2 - 1e-4
  const minReach = Math.abs(len1 - len2) + 1e-4
  _toTarget.copy(targetPos).sub(rootPos)
  let dist = _toTarget.length()
  dist = Math.max(minReach, Math.min(maxReach, dist))
  const dir = _toTarget.normalize()

  const cosKnee = (len1 * len1 + len2 * len2 - dist * dist) / (2 * len1 * len2)
  const kneeFlex = Math.PI - Math.acos(THREE.MathUtils.clamp(cosKnee, -1, 1))

  if (poleHint) {
    _pole.copy(poleHint).sub(rootPos)
  } else {
    upper.quaternion.copy(bindU)
    upper.updateWorldMatrix(true, false)
    upper.getWorldQuaternion(_bindW)
    _hinge.set(hingeLocal[0], hingeLocal[1], hingeLocal[2]).applyQuaternion(_bindW).normalize()
    _pole.copy(_hinge)
  }
  _tmp.copy(_pole).addScaledVector(dir, -_pole.dot(dir))
  if (_tmp.lengthSq() < 1e-8) {
    _tmp.set(0, 1, 0).addScaledVector(dir, -dir.y)
    if (_tmp.lengthSq() < 1e-8) _tmp.set(1, 0, 0)
  }
  _tmp.normalize()

  const cosHip = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)
  const hipOff = Math.acos(THREE.MathUtils.clamp(cosHip, -1, 1))
  _axis.copy(dir).cross(_tmp).normalize()
  if (_axis.lengthSq() < 1e-8) _axis.set(0, 0, 1)
  _planar.copy(dir).applyAxisAngle(_axis, hipOff).normalize()

  setBoneWorldAim(upper, bindU, restU, _planar, weight)

  upper.updateWorldMatrix(true, false)
  lower.updateWorldMatrix(true, false)
  const kneePos = new THREE.Vector3()
  kneePos.copy(rootPos).addScaledVector(_planar, len1)
  const lowerDir = targetPos.clone().sub(kneePos)
  if (lowerDir.lengthSq() > 1e-10) {
    lowerDir.normalize()
    setBoneWorldAim(lower, bindL, restL, lowerDir, weight)
  }

  void kneeFlex
}

function mid(pose: AlignedPose, a: string, b: string): THREE.Vector3 | null {
  const pa = pose.joints.get(a)
  const pb = pose.joints.get(b)
  if (!pa || !pb) return null
  return pa.clone().add(pb).multiplyScalar(0.5)
}

function aimSpine(
  bonesByName: Map<string, THREE.Bone>,
  restDirs: Map<string, THREE.Vector3>,
  bind: Map<string, THREE.Quaternion>,
  pose: AlignedPose
) {
  const h = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  const s = mid(pose, 'LEFT_SHOULDER', 'RIGHT_SHOULDER')
  if (!h || !s) return 0
  const dir = s.clone().sub(h)
  if (dir.lengthSq() < 1e-10) return 0
  dir.normalize()
  let n = 0
  for (const [boneName, w] of [
    ['Spine', 0.9],
    ['Chest', 0.4],
  ] as const) {
    const bone = bonesByName.get(boneName)
    const bq = bind.get(boneName)
    const rest = restDirs.get(boneName)
    if (!bone || !bq || !rest) continue
    setBoneWorldAim(bone, bq, rest, dir, w)
    n++
  }
  return n
}

/** Bone world → figure-group local (stick / IK target space). */
function boneInSpace(bone: THREE.Bone, space: THREE.Object3D | null, out: THREE.Vector3) {
  bone.getWorldPosition(out)
  if (space) space.worldToLocal(out)
  return out
}

/**
 * Translate Hips so anatomical mid-hip (upper-leg joints) matches the stick mid-hip.
 * Call after bind reset, before spine/limb IK. Stick + bones compared in figure-group space
 * while meshFlip is identity (axes align with world; only translation may differ).
 */
function placePelvis(
  bonesByName: Map<string, THREE.Bone>,
  bindPos: Map<string, THREE.Vector3>,
  pose: AlignedPose,
  space: THREE.Object3D | null
): boolean {
  const hips = bonesByName.get('Hips')
  const lUp = bonesByName.get('LeftUpperLeg')
  const rUp = bonesByName.get('RightUpperLeg')
  const stickMid = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  if (!hips || !lUp || !rUp || !stickMid) return false

  const bindHips = bindPos.get('Hips')
  if (bindHips) hips.position.copy(bindHips)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)

  boneInSpace(lUp, space, _midA)
  boneInSpace(rUp, space, _midB)
  const currentMid = _midA.clone().add(_midB).multiplyScalar(0.5)
  const delta = stickMid.clone().sub(currentMid)
  if (delta.lengthSq() < 1e-12) return true

  // No rotation on space during IK → local delta == world delta.
  hips.getWorldPosition(_hipsW)
  _hipsW.add(delta)
  if (hips.parent) {
    hips.parent.updateWorldMatrix(true, false)
    hips.parent.worldToLocal(_hipsW)
  }
  hips.position.copy(_hipsW)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)
  return true
}

/**
 * After leg IK, translate Hips so the lowest foot bone sits on the sole plane
 * (anti-sink / anti-float). Axes match world while meshFlip is identity.
 */
function plantFeetToGround(
  bonesByName: Map<string, THREE.Bone>,
  space: THREE.Object3D | null,
  soleY: number
): boolean {
  const hips = bonesByName.get('Hips')
  const lFoot = bonesByName.get('LeftFoot')
  const rFoot = bonesByName.get('RightFoot')
  if (!hips || (!lFoot && !rFoot)) return false

  let minY = Infinity
  if (lFoot) {
    boneInSpace(lFoot, space, _midA)
    minY = Math.min(minY, _midA.y)
  }
  if (rFoot) {
    boneInSpace(rFoot, space, _midB)
    minY = Math.min(minY, _midB.y)
  }
  if (!Number.isFinite(minY)) return false

  const deltaY = soleY - minY
  // Ignore sub-centimetre jitter; allow small float for toe-off.
  if (Math.abs(deltaY) < 0.012) return false
  // Cap so a bad IK frame cannot launch the character.
  const dy = THREE.MathUtils.clamp(deltaY, -0.12, 0.18)

  hips.getWorldPosition(_hipsW)
  _hipsW.y += dy
  if (hips.parent) {
    hips.parent.updateWorldMatrix(true, false)
    hips.parent.worldToLocal(_hipsW)
  }
  hips.position.copy(_hipsW)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)
  return true
}

/**
 * Full-body retarget: pelvis first, then spine + two-bone IK from live bone origins.
 * `space` is the figure group — stick joints and bone roots are compared in that local frame.
 */
export function applyIkRetarget(
  bonesByName: Map<string, THREE.Bone>,
  restDirs: Map<string, THREE.Vector3>,
  bind: Map<string, THREE.Quaternion>,
  pose: AlignedPose,
  calib: RigCalibration,
  bindPos?: Map<string, THREE.Vector3>,
  space?: THREE.Object3D | null
): number {
  const spaceRoot = space ?? null
  const driven = new Set([
    'Spine',
    'Chest',
    'Neck',
    'Head',
    'LeftUpperLeg',
    'RightUpperLeg',
    'LeftLowerLeg',
    'RightLowerLeg',
    'LeftFoot',
    'RightFoot',
    'LeftUpperArm',
    'RightUpperArm',
    'LeftLowerArm',
    'RightLowerArm',
    'LeftHand',
    'RightHand',
  ])
  for (const h of V13_HINGES) driven.add(h.bone)
  for (const name of driven) {
    const bone = bonesByName.get(name)
    const q = bind.get(name)
    if (bone && q) bone.quaternion.copy(q)
  }

  const positions = bindPos ?? new Map<string, THREE.Vector3>()
  const placed = placePelvis(bonesByName, positions, pose, spaceRoot)
  let aimed = placed ? 1 : 0

  aimed += aimSpine(bonesByName, restDirs, bind, pose)

  const hips = bonesByName.get('Hips')
  if (hips) hips.updateWorldMatrix(true, true)

  const legs: Array<{
    side: 'LEFT' | 'RIGHT'
    upper: string
    lower: string
    foot: string
    hinge: [number, number, number]
  }> = [
    {
      side: 'LEFT',
      upper: 'LeftUpperLeg',
      lower: 'LeftLowerLeg',
      foot: 'LeftFoot',
      hinge: [-1, 0, 0],
    },
    {
      side: 'RIGHT',
      upper: 'RightUpperLeg',
      lower: 'RightLowerLeg',
      foot: 'RightFoot',
      hinge: [-1, 0, 0],
    },
  ]

  for (const leg of legs) {
    const upper = bonesByName.get(leg.upper)
    const lower = bonesByName.get(leg.lower)
    const bindU = bind.get(leg.upper)
    const bindL = bind.get(leg.lower)
    const restU = restDirs.get(leg.upper)
    const restL = restDirs.get(leg.lower)
    const ankle = pose.joints.get(`${leg.side}_ANKLE`)
    const knee = pose.joints.get(`${leg.side}_KNEE`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !ankle) continue
    boneInSpace(upper, spaceRoot, _rootPos)
    solveTwoBone(
      upper,
      lower,
      bindU,
      bindL,
      restU,
      restL,
      _rootPos.clone(),
      ankle,
      calib.thighLen,
      calib.shinLen,
      leg.hinge,
      knee ?? null,
      1
    )
    aimed += 2

    const foot = bonesByName.get(leg.foot)
    const bindF = bind.get(leg.foot)
    const restF = restDirs.get(leg.foot)
    const tip =
      pose.joints.get(`${leg.side}_FOOT_INDEX`) ?? pose.joints.get(`${leg.side}_HEEL`)
    if (foot && bindF && restF && tip) {
      const d = tip.clone().sub(ankle)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(foot, bindF, restF, d.normalize(), 0.75)
        aimed++
      }
    }
  }

  // Ground plant: after limb IK, nudge hips so the lowest foot sits on the sole plane.
  if (plantFeetToGround(bonesByName, spaceRoot, calib.soleY ?? 0)) aimed++

  const arms: Array<{
    side: 'LEFT' | 'RIGHT'
    upper: string
    lower: string
    hand: string
    hingeL: [number, number, number]
  }> = [
    {
      side: 'LEFT',
      upper: 'LeftUpperArm',
      lower: 'LeftLowerArm',
      hand: 'LeftHand',
      hingeL: [0, 0, -1],
    },
    {
      side: 'RIGHT',
      upper: 'RightUpperArm',
      lower: 'RightLowerArm',
      hand: 'RightHand',
      hingeL: [0, 0, 1],
    },
  ]

  for (const arm of arms) {
    const upper = bonesByName.get(arm.upper)
    const lower = bonesByName.get(arm.lower)
    const bindU = bind.get(arm.upper)
    const bindL = bind.get(arm.lower)
    const restU = restDirs.get(arm.upper)
    const restL = restDirs.get(arm.lower)
    const wrist = pose.joints.get(`${arm.side}_WRIST`)
    const elbow = pose.joints.get(`${arm.side}_ELBOW`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !wrist) continue
    upper.updateWorldMatrix(true, false)
    boneInSpace(upper, spaceRoot, _rootPos)
    solveTwoBone(
      upper,
      lower,
      bindU,
      bindL,
      restU,
      restL,
      _rootPos.clone(),
      wrist,
      calib.upperArmLen,
      calib.forearmLen,
      arm.hingeL,
      elbow ?? null,
      1
    )
    aimed += 2

    const hand = bonesByName.get(arm.hand)
    const bindH = bind.get(arm.hand)
    const restH = restDirs.get(arm.hand)
    if (hand && bindH && restH && elbow) {
      const d = wrist.clone().sub(elbow)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(hand, bindH, restH, d.normalize(), 0.45)
        aimed++
      }
    }
  }

  // Head / neck: aim toward the nose so the skull stays on the stick instead of
  // lagging in bind while the chest turns through the swing.
  const nose = pose.joints.get('NOSE')
  const neck = bonesByName.get('Neck')
  const head = bonesByName.get('Head')
  if (nose && neck) {
    boneInSpace(neck, spaceRoot, _rootPos)
    const neckDir = nose.clone().sub(_rootPos)
    const bindN = bind.get('Neck')
    const restN = restDirs.get('Neck')
    if (bindN && restN && neckDir.lengthSq() > 1e-10) {
      setBoneWorldAim(neck, bindN, restN, neckDir.normalize(), 0.65)
      aimed++
    }
  }
  if (nose && head) {
    boneInSpace(head, spaceRoot, _rootPos)
    const headDir = nose.clone().sub(_rootPos)
    const bindH = bind.get('Head')
    const restH = restDirs.get('Head')
    if (bindH && restH && headDir.lengthSq() > 1e-10) {
      setBoneWorldAim(head, bindH, restH, headDir.normalize(), 0.55)
      aimed++
    }
  }

  return aimed
}
