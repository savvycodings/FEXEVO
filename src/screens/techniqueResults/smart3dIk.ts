import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'
import { V13_HINGES } from './smart3dRigProfile'

const _parentQ = new THREE.Quaternion()
const _parentInv = new THREE.Quaternion()
const _boneW = new THREE.Quaternion()
const _restW = new THREE.Vector3()
const _toTarget = new THREE.Vector3()
const _delta = new THREE.Quaternion()
const _hipsW = new THREE.Vector3()
const _midA = new THREE.Vector3()
const _midB = new THREE.Vector3()
const _rootPos = new THREE.Vector3()
const _worldA = new THREE.Vector3()
const _worldB = new THREE.Vector3()
const _tmp = new THREE.Vector3()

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
  // Stronger chest so crouch / reach-down shoulder lift follows the stick torso.
  for (const [boneName, w] of [
    ['Spine', 1],
    ['Chest', 0.85],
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
 * Yaw the pelvis so the hip line follows the stick (natural coil / open hips).
 * Pitch/roll stay on bind — spine IK carries bend.
 */
function yawPelvisToStick(
  bonesByName: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>,
  pose: AlignedPose,
  space: THREE.Object3D | null
): boolean {
  const hips = bonesByName.get('Hips')
  const bindQ = bind.get('Hips')
  const lUp = bonesByName.get('LeftUpperLeg')
  const rUp = bonesByName.get('RightUpperLeg')
  const stickL = pose.joints.get('LEFT_HIP')
  const stickR = pose.joints.get('RIGHT_HIP')
  if (!hips || !bindQ || !lUp || !rUp || !stickL || !stickR) return false

  hips.quaternion.copy(bindQ)
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)

  stickWorld(stickL, space, _worldA)
  stickWorld(stickR, space, _worldB)
  _toTarget.copy(_worldB).sub(_worldA)
  _toTarget.y = 0
  if (_toTarget.lengthSq() < 1e-10) return false
  _toTarget.normalize()

  boneInSpace(lUp, space, _midA)
  boneInSpace(rUp, space, _midB)
  _restW.copy(_midB).sub(_midA)
  _restW.y = 0
  if (_restW.lengthSq() < 1e-10) return false
  _restW.normalize()

  const ang = Math.atan2(_toTarget.x, _toTarget.z) - Math.atan2(_restW.x, _restW.z)
  if (!Number.isFinite(ang) || Math.abs(ang) < 1e-4) return false

  const parent = hips.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  hips.getWorldQuaternion(_boneW)
  _delta.setFromAxisAngle(_tmp.set(0, 1, 0).applyQuaternion(_parentQ).normalize(), ang)
  const aimedWorld = _delta.clone().multiply(_boneW)
  _parentInv.copy(_parentQ).invert()
  hips.quaternion.copy(_parentInv.clone().multiply(aimedWorld))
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
  // Stick is already sole-fitted; only correct obvious float/sink so we don't
  // drag the mesh off the debug dots / shove thighs into a chair sit.
  if (Math.abs(deltaY) < 0.055) return false
  const dy = THREE.MathUtils.clamp(deltaY, -0.04, 0.05)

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
  if (yawPelvisToStick(bonesByName, bind, pose, spaceRoot)) aimed++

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
    const hip = pose.joints.get(`${leg.side}_HIP`)
    const ankle = pose.joints.get(`${leg.side}_ANKLE`)
    const knee = pose.joints.get(`${leg.side}_KNEE`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !hip) continue
    // RuView/MiKaPo: aim by segment *direction* (parent→child MP), not MP joint
    // positions — bone lengths stay on the character so elbows/knees don't chase dots.
    if (knee) {
      stickWorld(hip, spaceRoot, _worldA)
      stickWorld(knee, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        // Full-weight aim: PoseScrub (raw MP) and character must read the same motion.
        // Soft weights made the mesh lag/warp away from the stick the user trusts.
        setBoneWorldAim(upper, bindU, restU, d.normalize(), 1)
        aimed++
      }
      upper.updateWorldMatrix(true, true)
      lower.updateWorldMatrix(true, false)
    }
    if (knee && ankle) {
      stickWorld(knee, spaceRoot, _worldA)
      stickWorld(ankle, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(lower, bindL, restL, d.normalize(), 1)
        aimed++
      }
      lower.updateWorldMatrix(true, false)
    }

    // Rigid shoe: NEVER aim Foot at toe/heel (flat or 3D). That twist folds the
    // skinned sole into itself (see Compare t≈0.68 back foot). Keep Foot + Toe at
    // bind under the shin — ankle motion is LowerLeg only (knee→ankle).
    const foot = bonesByName.get(leg.foot)
    const bindF = bind.get(leg.foot)
    const posF = bindPos?.get(leg.foot)
    if (foot && bindF) {
      foot.quaternion.copy(bindF)
      if (posF) foot.position.copy(posF)
      foot.updateMatrix()
      foot.updateWorldMatrix(true, false)
      aimed++
    }
  }

  // Toe bones never articulate — hard lock bind (after Foot so hierarchy is stable).
  for (const toeName of ['LeftToeBase', 'RightToeBase'] as const) {
    const toe = bonesByName.get(toeName)
    const q = bind.get(toeName)
    const p = bindPos?.get(toeName)
    if (toe && q) {
      toe.quaternion.copy(q)
      if (p) toe.position.copy(p)
      toe.updateMatrix()
      aimed++
    }
  }

  // Soft ground plant only — stick was already sole-fitted; a hard plant drops the
  // mesh under the dots (ankles/knees look high on the stick).
  if (plantFeetToGround(bonesByName, spaceRoot, calib.soleY ?? 0)) aimed++

  const arms: Array<{
    side: 'LEFT' | 'RIGHT'
    upper: string
    lower: string
    hand: string
  }> = [
    { side: 'LEFT', upper: 'LeftUpperArm', lower: 'LeftLowerArm', hand: 'LeftHand' },
    { side: 'RIGHT', upper: 'RightUpperArm', lower: 'RightLowerArm', hand: 'RightHand' },
  ]

  for (const arm of arms) {
    const upper = bonesByName.get(arm.upper)
    const lower = bonesByName.get(arm.lower)
    const bindU = bind.get(arm.upper)
    const bindL = bind.get(arm.lower)
    const restU = restDirs.get(arm.upper)
    const restL = restDirs.get(arm.lower)
    const shoulder = pose.joints.get(`${arm.side}_SHOULDER`)
    const wrist = pose.joints.get(`${arm.side}_WRIST`)
    const elbow = pose.joints.get(`${arm.side}_ELBOW`)
    if (!upper || !lower || !bindU || !bindL || !restU || !restL || !shoulder) continue
    if (elbow) {
      stickWorld(shoulder, spaceRoot, _worldA)
      stickWorld(elbow, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(upper, bindU, restU, d.normalize(), 1)
        aimed++
      }
      upper.updateWorldMatrix(true, true)
      lower.updateWorldMatrix(true, false)
    }
    if (elbow && wrist) {
      stickWorld(elbow, spaceRoot, _worldA)
      stickWorld(wrist, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(lower, bindL, restL, d.normalize(), 1)
        aimed++
      }
      lower.updateWorldMatrix(true, false)
    }

    const hand = bonesByName.get(arm.hand)
    const bindH = bind.get(arm.hand)
    const restH = restDirs.get(arm.hand)
    if (hand && bindH && restH && elbow && wrist) {
      stickWorld(elbow, spaceRoot, _worldA)
      stickWorld(wrist, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(hand, bindH, restH, d.normalize(), 1)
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

/** MediaPipe joint name → v13 bone whose pivot is that joint. */
const STICK_BONE_JOINTS: Array<[string, string]> = [
  ['NOSE', 'Head'],
  ['LEFT_SHOULDER', 'LeftUpperArm'],
  ['RIGHT_SHOULDER', 'RightUpperArm'],
  ['LEFT_ELBOW', 'LeftLowerArm'],
  ['RIGHT_ELBOW', 'RightLowerArm'],
  ['LEFT_WRIST', 'LeftHand'],
  ['RIGHT_WRIST', 'RightHand'],
  ['LEFT_HIP', 'LeftUpperLeg'],
  ['RIGHT_HIP', 'RightUpperLeg'],
  ['LEFT_KNEE', 'LeftLowerLeg'],
  ['RIGHT_KNEE', 'RightLowerLeg'],
  ['LEFT_ANKLE', 'LeftFoot'],
  ['RIGHT_ANKLE', 'RightFoot'],
  ['LEFT_FOOT_INDEX', 'LeftFoot'],
  ['RIGHT_FOOT_INDEX', 'RightFoot'],
  ['LEFT_HEEL', 'LeftFoot'],
  ['RIGHT_HEEL', 'RightFoot'],
]

/**
 * Debug stick from the posed skeleton (figure-local). Working MediaPipe→character
 * pipelines drive by directions then show the character's joints — not raw MP dots —
 * so shoulders/elbows stay tethered through the swing.
 */
export function sampleStickFromBones(
  bonesByName: Map<string, THREE.Bone>,
  space: THREE.Object3D | null,
  base?: AlignedPose | null
): AlignedPose {
  const joints = new Map<string, THREE.Vector3>()
  for (const [joint, boneName] of STICK_BONE_JOINTS) {
    const bone = bonesByName.get(boneName)
    if (!bone) continue
    boneInSpace(bone, space, _tmp)
    // Toe/heel: nudge along foot rest forward when we only have the ankle bone.
    if (joint.endsWith('FOOT_INDEX') || joint.endsWith('HEEL')) {
      const ankle = joints.get(`${joint.startsWith('LEFT') ? 'LEFT' : 'RIGHT'}_ANKLE`)
      if (ankle) {
        const along = _tmp.clone().sub(ankle)
        if (along.lengthSq() < 1e-8) {
          along.set(0, 0, joint.endsWith('HEEL') ? -0.08 : 0.12)
        } else {
          along.normalize().multiplyScalar(joint.endsWith('HEEL') ? 0.06 : 0.1)
        }
        joints.set(joint, ankle.clone().add(along))
        continue
      }
    }
    joints.set(joint, _tmp.clone())
  }

  const hipL = joints.get('LEFT_HIP')
  const hipR = joints.get('RIGHT_HIP')
  const sole =
    joints.get('LEFT_HEEL')?.y ??
    joints.get('LEFT_ANKLE')?.y ??
    joints.get('RIGHT_ANKLE')?.y ??
    0
  const hipHeight =
    hipL && hipR ? 0.5 * (hipL.y + hipR.y) - sole : base?.hipHeight ?? 0.9

  return {
    joints,
    hipHeight,
    standHipHeight: base?.standHipHeight ?? hipHeight,
    fromWorld: base?.fromWorld ?? false,
    scale: base?.scale ?? 1,
  }
}
