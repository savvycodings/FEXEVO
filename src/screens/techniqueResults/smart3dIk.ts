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
const _worldA = new THREE.Vector3()
const _worldB = new THREE.Vector3()

/** Stick joint (figure-group local) → world, for setBoneWorldAim. */
function stickWorld(local: THREE.Vector3, space: THREE.Object3D | null, out: THREE.Vector3) {
  out.copy(local)
  if (space) space.localToWorld(out)
  return out
}

function setBoneWorldAim(
  bone: THREE.Bone,
  bindQ: THREE.Quaternion,
  restLocal: THREE.Vector3,
  targetWorldDir: THREE.Vector3,
  weight: number
) {
  // Guard zero-length dirs — THREE.MathUtils.setFromUnitVectors throws otherwise
  // (lab lesson: uncaught call stacks mid-swing).
  if (restLocal.lengthSq() < 1e-12 || targetWorldDir.lengthSq() < 1e-12) return
  bone.quaternion.copy(bindQ)
  bone.updateMatrix()
  bone.updateWorldMatrix(true, false)
  const parent = bone.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.getWorldQuaternion(_boneW)
  _restW.copy(restLocal).applyQuaternion(_boneW)
  if (_restW.lengthSq() < 1e-12) return
  _restW.normalize()
  _toTarget.copy(targetWorldDir).normalize()
  if (_restW.dot(_toTarget) > 0.999999) return
  _delta.setFromUnitVectors(_restW, _toTarget)
  const aimedWorld = _delta.clone().multiply(_boneW)
  _parentInv.copy(_parentQ).invert()
  const localAimed = _parentInv.clone().multiply(aimedWorld)
  if (weight >= 0.999) bone.quaternion.copy(localAimed)
  else bone.quaternion.copy(bindQ).slerp(localAimed, weight)
  bone.updateMatrix()
  bone.updateWorldMatrix(false, false)
}

/** Aim a bone so its rest axis points at a world-space target (links mid-joints to stick). */
function aimBoneAtWorld(
  bone: THREE.Bone,
  bindQ: THREE.Quaternion,
  restLocal: THREE.Vector3,
  targetWorld: THREE.Vector3,
  weight: number
) {
  bone.getWorldPosition(_rootPos)
  _toTarget.copy(targetWorld).sub(_rootPos)
  if (_toTarget.lengthSq() < 1e-10) return false
  setBoneWorldAim(bone, bindQ, restLocal, _toTarget.normalize(), weight)
  return true
}

/**
 * How anatomical a stick shoulder→elbow→wrist triangle looks (0 = junk, 1 = fine).
 * Bad depth at swing start often puts the elbow inside-out; we then lean on hinge IK.
 */
function armStickTrust(
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3
): number {
  const upper = elbow.clone().sub(shoulder)
  const lower = wrist.clone().sub(elbow)
  const uLen = upper.length()
  const lLen = lower.length()
  if (uLen < 1e-4 || lLen < 1e-4) return 0
  const reach = wrist.distanceTo(shoulder)
  const maxReach = uLen + lLen
  // Overstretched / collapsed segments → don't trust free chain.
  let trust = 1
  if (reach > maxReach * 1.12) trust *= 0.35
  if (reach < Math.abs(uLen - lLen) + 0.02) trust *= 0.4
  const ratio = uLen / lLen
  if (ratio < 0.55 || ratio > 1.85) trust *= 0.45
  upper.normalize()
  lower.normalize()
  const cos = upper.dot(lower)
  // Elbow only folds one way; cos < 0 means hyperextended / inverted fold.
  if (cos < -0.05) trust *= 0.2
  else if (cos < 0.15) trust *= 0.55
  return THREE.MathUtils.clamp(trust, 0, 1)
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
  pose: AlignedPose,
  space: THREE.Object3D | null
) {
  const h = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  const s = mid(pose, 'LEFT_SHOULDER', 'RIGHT_SHOULDER')
  if (!h || !s) return 0
  stickWorld(h, space, _worldA)
  stickWorld(s, space, _worldB)
  const dir = _worldB.sub(_worldA)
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
  // stickMid + boneInSpace are figure-group local — apply delta in that frame,
  // then convert back through world so a yawed group does not shear the hips.
  const delta = stickMid.clone().sub(currentMid)
  if (delta.lengthSq() < 1e-12) return true

  boneInSpace(hips, space, _hipsW)
  _hipsW.add(delta)
  if (space) space.localToWorld(_hipsW)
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

  // Limb aims use WORLD dirs (setBoneWorldAim). Stick joints are figure-local —
  // convert every target through space.localToWorld so FACE_CAM yaw cannot shear IK.
  aimed += aimSpine(bonesByName, restDirs, bind, pose, spaceRoot)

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
    // Chain-link: thigh → knee dot, shin → ankle dot (avoids two-bone elbow/knee flips).
    if (knee) {
      stickWorld(knee, spaceRoot, _worldB)
      if (aimBoneAtWorld(upper, bindU, restU, _worldB, 1)) aimed++
      upper.updateWorldMatrix(true, true)
      lower.updateWorldMatrix(true, false)
    }
    stickWorld(ankle, spaceRoot, _worldA)
    if (aimBoneAtWorld(lower, bindL, restL, _worldA, 1)) aimed++
    lower.updateWorldMatrix(true, false)

    const foot = bonesByName.get(leg.foot)
    const bindF = bind.get(leg.foot)
    const restF = restDirs.get(leg.foot)
    const tip =
      pose.joints.get(`${leg.side}_FOOT_INDEX`) ?? pose.joints.get(`${leg.side}_HEEL`)
    if (foot && bindF && restF && tip) {
      stickWorld(tip, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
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
    hinge: [number, number, number]
  }> = [
    {
      side: 'LEFT',
      upper: 'LeftUpperArm',
      lower: 'LeftLowerArm',
      hand: 'LeftHand',
      hinge: [0, 0, -1],
    },
    {
      side: 'RIGHT',
      upper: 'RightUpperArm',
      lower: 'RightLowerArm',
      hand: 'RightHand',
      hinge: [0, 0, 1],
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
    const shoulder = pose.joints.get(`${arm.side}_SHOULDER`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !wrist) continue
    upper.updateWorldMatrix(true, false)
    upper.getWorldPosition(_rootPos)
    stickWorld(wrist, spaceRoot, _worldA)

    // Strict anatomical arms: hinged two-bone to the wrist. Free chain-aim at a
    // noisy early elbow is what contorts then "morphs" as depth improves.
    const trust =
      shoulder && elbow ? armStickTrust(shoulder, elbow, wrist) : 0.4
    const elbowW =
      elbow && trust >= 0.55 ? stickWorld(elbow, spaceRoot, _worldB.clone()) : null
    const w = THREE.MathUtils.clamp(0.55 + 0.45 * trust, 0.55, 1)
    solveTwoBone(
      upper,
      lower,
      bindU,
      bindL,
      restU,
      restL,
      _rootPos.clone(),
      _worldA.clone(),
      calib.upperArmLen,
      calib.forearmLen,
      arm.hinge,
      elbowW,
      w
    )
    aimed += 2
    upper.updateWorldMatrix(true, true)
    lower.updateWorldMatrix(true, false)

    const hand = bonesByName.get(arm.hand)
    const bindH = bind.get(arm.hand)
    const restH = restDirs.get(arm.hand)
    if (hand && bindH && restH) {
      lower.getWorldPosition(_midA)
      const d = _worldA.clone().sub(_midA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(hand, bindH, restH, d.normalize(), 0.35 * w)
        aimed++
      }
    }
  }

  // Mesh neck/head only (stick unchanged). Aiming BOTH Neck and Head at NOSE
  // double-folds the chain (chin tuck / "broken neck"). Keep Head on bind;
  // soft-aim Neck once toward ear mid / cranial up so the skull stays upright.
  const nose = pose.joints.get('NOSE')
  const earL = pose.joints.get('LEFT_EAR')
  const earR = pose.joints.get('RIGHT_EAR')
  const shL = pose.joints.get('LEFT_SHOULDER')
  const shR = pose.joints.get('RIGHT_SHOULDER')
  const neck = bonesByName.get('Neck')
  const head = bonesByName.get('Head')
  const bindN = bind.get('Neck')
  const restN = restDirs.get('Neck')
  const bindH = bind.get('Head')

  let skullTarget: THREE.Vector3 | null = null
  if (earL && earR) {
    skullTarget = earL.clone().add(earR).multiplyScalar(0.5)
  } else if (nose) {
    skullTarget = nose.clone()
    if (shL && shR) {
      const shMidY = 0.5 * (shL.y + shR.y)
      // Lift aim above the face so rest +Y doesn't pitch into the nose.
      skullTarget.y = Math.max(skullTarget.y, shMidY + 0.18)
    }
  }

  if (neck && bindN && restN && skullTarget) {
    stickWorld(skullTarget, spaceRoot, _worldA)
    neck.getWorldPosition(_rootPos)
    const neckDir = _worldA.sub(_rootPos)
    if (neckDir.lengthSq() > 1e-10) {
      setBoneWorldAim(neck, bindN, restN, neckDir.normalize(), 0.28)
      aimed++
    }
  }
  // Head stays on bind (already reset above) — rides under Neck without a second fold.
  if (head && bindH) {
    head.quaternion.copy(bindH)
    head.updateMatrix()
    aimed++
  }

  return aimed
}
