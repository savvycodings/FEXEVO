import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'
import { V13_HINGES } from './smart3dRigProfile'
import { balancePlayerFeet, clearPlayerArm } from './smart3dYourShot'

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
const _fore = new THREE.Vector3()
const _finger = new THREE.Vector3()
const _racketW = new THREE.Vector3()
const _projA = new THREE.Vector3()
const _projB = new THREE.Vector3()
const _racketTarget = new THREE.Vector3()
const _spin = new THREE.Quaternion()
/** Racket long axis in the striking hand's local frame, measured from the player GLBs. */
const _racketAxis = new THREE.Vector3(0, 1, 0)
/** Wrist flexion, extension, and deviation together. A ready hold stays near straight; a stroke may cock this far. */
const WRIST_LIMIT = THREE.MathUtils.degToRad(38)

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

function rotateBoneAroundAxis(bone: THREE.Bone, axis: THREE.Vector3, angle: number) {
  if (axis.lengthSq() < 1e-10 || Math.abs(angle) < 1e-5) return
  bone.updateWorldMatrix(true, false)
  const parent = bone.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.getWorldQuaternion(_boneW)
  _spin.setFromAxisAngle(_tmp.copy(axis).normalize(), angle)
  _spin.multiply(_boneW)
  _parentInv.copy(_parentQ).invert()
  bone.quaternion.copy(_parentInv.multiply(_spin))
  bone.updateMatrix()
  bone.updateWorldMatrix(false, false)
}

/**
 * Keep the wrist near straight and follow the tracked racket head.
 * The hand starts with the fingers continuing the forearm. Pronation rolls the
 * racket toward the tracked direction. The wrist then cocks only as far as a
 * natural bend, so the head can still rise or drop when the image does that.
 */
function aimRacketHand(
  hand: THREE.Bone,
  lower: THREE.Bone,
  bindH: THREE.Quaternion,
  targetWorld: THREE.Vector3
) {
  _racketTarget.copy(targetWorld)
  if (_racketTarget.lengthSq() < 1e-10) return
  _racketTarget.normalize()

  hand.quaternion.copy(bindH)
  hand.updateMatrix()
  hand.updateWorldMatrix(true, false)
  lower.getWorldPosition(_worldA)
  hand.getWorldPosition(_worldB)
  _fore.copy(_worldB).sub(_worldA)
  if (_fore.lengthSq() < 1e-10) return
  _fore.normalize()

  hand.getWorldQuaternion(_boneW)
  _finger.copy(_fore).applyQuaternion(_parentInv.copy(_boneW).invert()).normalize()
  _racketW.copy(_racketAxis).applyQuaternion(_boneW).normalize()

  // Straight-wrist roll: swing the racket around the forearm toward the tracked head.
  _projA.copy(_racketW).addScaledVector(_fore, -_racketW.dot(_fore))
  _projB.copy(_racketTarget).addScaledVector(_fore, -_racketTarget.dot(_fore))
  if (_projA.lengthSq() > 1e-8 && _projB.lengthSq() > 1e-8) {
    _projA.normalize()
    _projB.normalize()
    const sin = _midA.crossVectors(_projA, _projB).dot(_fore)
    const cos = THREE.MathUtils.clamp(_projA.dot(_projB), -1, 1)
    rotateBoneAroundAxis(hand, _fore, Math.atan2(sin, cos))
  }

  hand.updateWorldMatrix(true, false)
  hand.getWorldQuaternion(_boneW)
  _racketW.copy(_racketAxis).applyQuaternion(_boneW).normalize()
  const off = Math.acos(THREE.MathUtils.clamp(_racketW.dot(_racketTarget), -1, 1))
  if (off > 1e-4) {
    _tmp.crossVectors(_racketW, _racketTarget)
    if (_tmp.lengthSq() < 1e-10) {
      // Opposite the tracked head: cock around the finger axis so the wrist stays the hinge.
      _projA.copy(_finger).applyQuaternion(_boneW).normalize()
      _tmp.crossVectors(_racketW, _projA)
    }
    if (_tmp.lengthSq() >= 1e-10) {
      rotateBoneAroundAxis(hand, _tmp, Math.min(off, WRIST_LIMIT))
    }
  }

  // A cock past the limit would fold the hand off the forearm. Ease it back.
  hand.getWorldQuaternion(_boneW)
  _projA.copy(_finger).applyQuaternion(_boneW).normalize()
  const wrist = Math.acos(THREE.MathUtils.clamp(_projA.dot(_fore), -1, 1))
  if (wrist > WRIST_LIMIT) {
    _tmp.crossVectors(_projA, _fore)
    if (_tmp.lengthSq() >= 1e-10) rotateBoneAroundAxis(hand, _tmp, wrist - WRIST_LIMIT)
  }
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

// ───────────────────────────── anatomical leg solver ─────────────────────────────

const D2R = Math.PI / 180
const NOSE_EAR_PITCH = 20 * D2R
/** Hip: flexion forward / extension back, abduction out / adduction across (pelvis frame). */
const HIP_FLEX_MIN = -28 * D2R
const HIP_FLEX_MAX = 125 * D2R
const HIP_ABD_MIN = -24 * D2R
const HIP_ABD_MAX = 46 * D2R
/** Knee only flexes: tiny hyperextension tolerance, deep flexion for squats / lunges. */
const KNEE_FLEX_SLACK = -4 * D2R
const KNEE_FLEX_MAX = 152 * D2R
/** Ankle (relative to the shin): dorsiflexion (−) / plantarflexion (+), toe-in/out, inversion. */
const ANKLE_PITCH_MIN = -32 * D2R
const ANKLE_PITCH_MAX = 52 * D2R
const ANKLE_YAW_LIM = 28 * D2R
const ANKLE_ROLL_LIM = 10 * D2R

const _v1 = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _v3 = new THREE.Vector3()
const _q1 = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _hipsQ = new THREE.Quaternion()
const _hipsInv = new THREE.Quaternion()
const _eul = new THREE.Euler()
const _m4 = new THREE.Matrix4()

function signedAngleAbout(from: THREE.Vector3, to: THREE.Vector3, axis: THREE.Vector3): number {
  _v3.crossVectors(from, to)
  return Math.atan2(_v3.dot(axis), from.dot(to))
}

function basisQuat(fwd: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const z = fwd.clone().normalize()
  let x = new THREE.Vector3().crossVectors(up, z)
  if (x.lengthSq() < 1e-8) x = new THREE.Vector3(1, 0, 0)
  x.normalize()
  const y = new THREE.Vector3().crossVectors(z, x).normalize()
  _m4.makeBasis(x, y, z)
  return out.setFromRotationMatrix(_m4)
}

type LegBones = {
  side: 'LEFT' | 'RIGHT'
  upper: string
  lower: string
  foot: string
}

/**
 * One human leg: hip limits → thigh aim → thigh roll into the knee's bend plane →
 * pure-hinge knee → level / dorsi-plantar ankle. Keeps knees from folding sideways or
 * backwards and keeps shoes flat on the floor like a person standing.
 */
function solveLeg(
  leg: LegBones,
  bonesByName: Map<string, THREE.Bone>,
  restDirs: Map<string, THREE.Vector3>,
  bind: Map<string, THREE.Quaternion>,
  bindPos: Map<string, THREE.Vector3> | undefined,
  pose: AlignedPose,
  calib: RigCalibration,
  space: THREE.Object3D | null
): number {
  const upper = bonesByName.get(leg.upper)
  const lower = bonesByName.get(leg.lower)
  const foot = bonesByName.get(leg.foot)
  const hips = bonesByName.get('Hips')
  const bindU = bind.get(leg.upper)
  const bindL = bind.get(leg.lower)
  const bindF = bind.get(leg.foot)
  const restU = restDirs.get(leg.upper)
  const restL = restDirs.get(leg.lower)
  const hip = pose.joints.get(`${leg.side}_HIP`)
  const knee = pose.joints.get(`${leg.side}_KNEE`)
  const ankle = pose.joints.get(`${leg.side}_ANKLE`)
  if (!upper || !lower || !hips || !bindU || !bindL || !restU || !restL || !hip || !knee) return 0

  const side = leg.side === 'LEFT' ? 1 : -1
  let aimed = 0

  // ── hip: clamp the thigh direction to a human range in the pelvis frame ──
  hips.updateWorldMatrix(true, false)
  hips.getWorldQuaternion(_hipsQ)
  _hipsInv.copy(_hipsQ).invert()
  stickWorld(hip, space, _worldA)
  stickWorld(knee, space, _worldB)
  const thighTarget = _worldB.clone().sub(_worldA)
  if (thighTarget.lengthSq() < 1e-10) return 0
  thighTarget.normalize()
  const tl = thighTarget.clone().applyQuaternion(_hipsInv)
  const flex = THREE.MathUtils.clamp(Math.atan2(tl.z, -tl.y), HIP_FLEX_MIN, HIP_FLEX_MAX)
  const abd = THREE.MathUtils.clamp(
    Math.asin(THREE.MathUtils.clamp(side * tl.x, -1, 1)),
    HIP_ABD_MIN,
    HIP_ABD_MAX
  )
  tl.set(side * Math.sin(abd), -Math.cos(abd) * Math.cos(flex), Math.cos(abd) * Math.sin(flex))
  const thighDir = tl.applyQuaternion(_hipsQ).normalize().clone()
  setBoneWorldAim(upper, bindU, restU, thighDir, 1)
  aimed++
  upper.updateWorldMatrix(true, true)

  // ── knee: roll the thigh so its hinge axis is the real bend-plane normal ──
  let shinDir: THREE.Vector3 | null = null
  if (ankle) {
    stickWorld(knee, space, _worldA)
    stickWorld(ankle, space, _worldB)
    const s = _worldB.clone().sub(_worldA)
    if (s.lengthSq() > 1e-10) shinDir = s.normalize().clone()
  }

  const kneeBind = Math.atan2(_v1.crossVectors(restU, restL).x, restU.dot(restL)) // rig's own "straight"
  let hinge = new THREE.Vector3(1, 0, 0)
  if (shinDir) {
    upper.getWorldQuaternion(_q1)
    const axisNow = restU.clone().applyQuaternion(_q1).normalize()
    const bend = axisNow.angleTo(shinDir)
    const planeN = new THREE.Vector3().crossVectors(axisNow, shinDir)
    const h = new THREE.Vector3(1, 0, 0).applyQuaternion(_q1)
    h.addScaledVector(axisNow, -h.dot(axisNow)).normalize()
    if (planeN.lengthSq() > 1e-8) {
      planeN.normalize()
      if (planeN.dot(h) < 0) planeN.negate() // hyperextension: keep the same hinge sign
      const w = THREE.MathUtils.smoothstep(bend, 7 * D2R, 28 * D2R)
      const roll = THREE.MathUtils.clamp(signedAngleAbout(h, planeN, axisNow), -50 * D2R, 50 * D2R) * w
      if (Math.abs(roll) > 1e-4) {
        _q2.setFromAxisAngle(axisNow, roll)
        const aimedW = _q2.clone().multiply(_q1)
        const parent = upper.parent as THREE.Object3D | null
        if (parent) parent.getWorldQuaternion(_parentQ)
        else _parentQ.identity()
        upper.quaternion.copy(_parentQ.clone().invert().multiply(aimedW))
        upper.updateMatrix()
        upper.updateWorldMatrix(true, true)
      }
    }
    upper.getWorldQuaternion(_q1)
    const axis2 = restU.clone().applyQuaternion(_q1).normalize()
    hinge = new THREE.Vector3(1, 0, 0).applyQuaternion(_q1)
    hinge.addScaledVector(axis2, -hinge.dot(axis2)).normalize()

    // pure hinge: shin stays in the plane ⟂ hinge, flexion only
    const sp = shinDir.clone().addScaledVector(hinge, -shinDir.dot(hinge))
    if (sp.lengthSq() < 1e-8) sp.copy(axis2)
    sp.normalize()
    let kappa = signedAngleAbout(axis2, sp, hinge)
    kappa = THREE.MathUtils.clamp(kappa, kneeBind + KNEE_FLEX_SLACK, KNEE_FLEX_MAX)
    const shinAim = axis2.clone().applyAxisAngle(hinge, kappa)
    setBoneWorldAim(lower, bindL, restL, shinAim, 1)
    aimed++
    lower.updateWorldMatrix(true, true)
  }

  // ── ankle: shoe level when planted, follows the toe when lifted, human limits ──
  if (foot && bindF) {
    const posF = bindPos?.get(leg.foot)
    foot.quaternion.copy(bindF)
    if (posF) foot.position.copy(posF)
    foot.updateMatrix()
    foot.updateWorldMatrix(true, false)
    aimed++

    const heel = pose.joints.get(`${leg.side}_HEEL`)
    const toe = pose.joints.get(`${leg.side}_FOOT_INDEX`)
    const restF = restDirs.get(leg.foot)
    if (ankle && heel && toe && restF) {
      const mp = toe.clone().sub(heel)
      stickWorld(toe, space, _worldA)
      stickWorld(heel, space, _worldB)
      mp.copy(_worldA).sub(_worldB)
      if (mp.lengthSq() > 1e-8) {
        mp.normalize()
        const flat = _v1.set(mp.x, 0, mp.z)
        if (flat.lengthSq() < 1e-6) {
          flat.set(0, 0, 1).applyQuaternion(_hipsQ)
          flat.y = 0
        }
        flat.normalize()
        const elev = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(mp.y, -1, 1)), -50 * D2R, 50 * D2R)
        const mpC = new THREE.Vector3(flat.x * Math.cos(elev), Math.sin(elev), flat.z * Math.cos(elev))
        // Planted ⇢ flat; lifted ⇢ follow the tracked toe.
        const lift = ankle.y - (calib.footY + (calib.soleY ?? 0))
        const plant =
          1 - THREE.MathUtils.smoothstep(lift, 0.06 * calib.shinLen, 0.34 * calib.shinLen)
        const fDir = mpC.lerp(flat.clone(), plant).normalize()

        const fwdLocal = new THREE.Vector3(restF.x, 0, restF.z)
        if (fwdLocal.lengthSq() < 1e-8) fwdLocal.set(0, 0, 1)
        fwdLocal.normalize()
        const up = new THREE.Vector3(0, 1, 0)
        const qLocal = basisQuat(fwdLocal, up, new THREE.Quaternion())
        const qWorld = basisQuat(fDir, up, new THREE.Quaternion())
        const desired = qWorld.multiply(qLocal.invert())

        lower.getWorldQuaternion(_q1)
        const rel = _q1.clone().invert().multiply(desired) // desired foot, in shin frame
        const dev = rel.multiply(bindF.clone().invert()) // deviation from rig bind
        _eul.setFromQuaternion(dev, 'YXZ')
        _eul.x = THREE.MathUtils.clamp(_eul.x, ANKLE_PITCH_MIN, ANKLE_PITCH_MAX)
        _eul.y = THREE.MathUtils.clamp(_eul.y, -ANKLE_YAW_LIM, ANKLE_YAW_LIM)
        _eul.z = THREE.MathUtils.clamp(_eul.z, -ANKLE_ROLL_LIM, ANKLE_ROLL_LIM)
        const clamped = new THREE.Quaternion().setFromEuler(_eul).multiply(bindF)
        foot.quaternion.copy(bindF).slerp(clamped, 0.88)
        foot.updateMatrix()
        foot.updateWorldMatrix(true, false)
      }
    }
  }
  return aimed
}

/** Half-angle corrective bones (CC share bones) so knees / elbows keep their volume. */
function driveShareBone(
  bonesByName: Map<string, THREE.Bone>,
  shareName: string,
  parentBoneName: string,
  childBoneName: string,
  bind: Map<string, THREE.Quaternion>
): boolean {
  const share = bonesByName.get(shareName)
  const a = bonesByName.get(parentBoneName)
  const b = bonesByName.get(childBoneName)
  const bq = bind.get(shareName)
  if (!share || !a || !b || !bq) return false
  b.updateWorldMatrix(true, false)
  a.getWorldQuaternion(_q1)
  b.getWorldQuaternion(_q2)
  const mid = _q1.clone().slerp(_q2, 0.5)
  _q2.invert() // child (share parent) world → local
  share.quaternion.copy(_q2.multiply(mid))
  // keep any authored bind offset on top
  share.quaternion.multiply(bq)
  share.updateMatrix()
  share.updateWorldMatrix(false, false)
  return true
}

/**
 * Let the pelvis take a share of the torso lean so crouches / lunges bend through hips
 * and spine together instead of folding the lower back.
 */
function tiltPelvisWithTorso(
  bonesByName: Map<string, THREE.Bone>,
  pose: AlignedPose,
  space: THREE.Object3D | null,
  share: number
): boolean {
  const hips = bonesByName.get('Hips')
  const h = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  const s = mid(pose, 'LEFT_SHOULDER', 'RIGHT_SHOULDER')
  if (!hips || !h || !s) return false
  stickWorld(h, space, _worldA)
  stickWorld(s, space, _worldB)
  const dir = _worldB.sub(_worldA)
  if (dir.lengthSq() < 1e-10) return false
  dir.normalize()
  const up = _v1.set(0, 1, 0)
  _q1.setFromUnitVectors(up, dir)
  _q2.identity().slerp(_q1, share)
  // limit pelvis tilt to a plausible range (≈ 28°)
  const ang = 2 * Math.acos(Math.min(1, Math.abs(_q2.w)))
  if (ang > 28 * D2R) _q2.identity().slerp(_q2, (28 * D2R) / ang)
  hips.getWorldQuaternion(_boneW)
  const aimedWorld = _q2.clone().multiply(_boneW)
  const parent = hips.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  hips.quaternion.copy(_parentQ.clone().invert().multiply(aimedWorld))
  hips.updateMatrix()
  hips.updateWorldMatrix(true, true)
  return true
}

// ───────────────────────────── torso twist + head ─────────────────────────────

/**
 * Orthonormal frame from a lateral (right) axis and a forward axis: x = right, y = up,
 * z = backward (right-handed), so Euler yaw/pitch/roll read as turn / nod / tilt.
 */
function frameQuat(right: THREE.Vector3, fwd: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion | null {
  const x = right.clone()
  if (x.lengthSq() < 1e-10) return null
  x.normalize()
  const f = fwd.clone().addScaledVector(x, -fwd.dot(x))
  if (f.lengthSq() < 1e-10) return null
  f.normalize()
  const y = new THREE.Vector3().crossVectors(x, f).normalize() // right × forward = up
  const z = new THREE.Vector3().crossVectors(x, y).normalize()
  _m4.makeBasis(x, y, z)
  return out.setFromRotationMatrix(_m4)
}
/** Rotate a bone by a WORLD-space delta (children follow). */
function rotateBoneWorld(bone: THREE.Bone, delta: THREE.Quaternion) {
  bone.updateWorldMatrix(true, false)
  bone.getWorldQuaternion(_boneW)
  const aimedWorld = delta.clone().multiply(_boneW)
  const parent = bone.parent as THREE.Object3D | null
  if (parent) parent.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  bone.quaternion.copy(_parentQ.clone().invert().multiply(aimedWorld))
  bone.updateMatrix()
  bone.updateWorldMatrix(true, true)
}

/**
 * Shoulder-line rotation about the spine axis (trunk twist). The spine aim only carries
 * the lean; without this the chest never turns against the pelvis, which is most of what a
 * swing looks like. Twist is spread up the spine (lower bones turn less).
 */
function twistTorso(
  bonesByName: Map<string, THREE.Bone>,
  pose: AlignedPose,
  space: THREE.Object3D | null
): boolean {
  const lSh = pose.joints.get('LEFT_SHOULDER')
  const rSh = pose.joints.get('RIGHT_SHOULDER')
  const h = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  const s = mid(pose, 'LEFT_SHOULDER', 'RIGHT_SHOULDER')
  const armL = bonesByName.get('LeftUpperArm')
  const armR = bonesByName.get('RightUpperArm')
  if (!lSh || !rSh || !h || !s || !armL || !armR) return false

  const axis = stickWorld(s, space, new THREE.Vector3()).sub(stickWorld(h, space, new THREE.Vector3()))
  if (axis.lengthSq() < 1e-10) return false
  axis.normalize()
  const target = stickWorld(rSh, space, new THREE.Vector3()).sub(stickWorld(lSh, space, new THREE.Vector3()))
  target.addScaledVector(axis, -target.dot(axis))
  if (target.lengthSq() < 1e-10) return false
  target.normalize()

  const chain = ['Spine', 'Spine1', 'Chest']
    .map((n) => bonesByName.get(n))
    .filter((b): b is THREE.Bone => !!b)
  if (!chain.length) return false

  const remaining = (): number => {
    const a = armL.getWorldPosition(new THREE.Vector3())
    const b = armR.getWorldPosition(new THREE.Vector3())
    const cur = b.sub(a)
    cur.addScaledVector(axis, -cur.dot(axis))
    if (cur.lengthSq() < 1e-10) return 0
    cur.normalize()
    return Math.atan2(new THREE.Vector3().crossVectors(cur, target).dot(axis), cur.dot(target))
  }

  const limit = 85 * D2R
  for (let i = 0; i < chain.length; i++) {
    const a = THREE.MathUtils.clamp(remaining(), -limit, limit)
    if (Math.abs(a) < 1e-4) break
    const f = i === chain.length - 1 ? 1 : 0.3
    rotateBoneWorld(chain[i]!, _q1.setFromAxisAngle(axis, a * f).clone())
  }
  return true
}

/**
 * Head + neck from the stick's ears / nose. Head turn (yaw), nod (pitch) and tilt (roll)
 * are measured against gravity, not against the leaning torso — a player keeps their head
 * level while the trunk bends. The neck blends between the chest and the head so a lean
 * becomes a gentle neck extension instead of the skull tipping back with the shoulders.
 */
function orientHead(
  bonesByName: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>,
  pose: AlignedPose,
  calib: RigCalibration,
  space: THREE.Object3D | null,
  yourShot: boolean
): boolean {
  const neck = bonesByName.get('Neck')
  const head = bonesByName.get('Head')
  const bindN = bind.get('Neck')
  const bindH = bind.get('Head')
  const nose = pose.joints.get('NOSE')
  const eL = pose.joints.get('LEFT_EAR')
  const eR = pose.joints.get('RIGHT_EAR')
  const lSh = pose.joints.get('LEFT_SHOULDER')
  const rSh = pose.joints.get('RIGHT_SHOULDER')
  const h = mid(pose, 'LEFT_HIP', 'RIGHT_HIP')
  if (!neck || !head || !bindN || !bindH || !nose || !eL || !eR || !lSh || !rSh || !h) return false

  const W = (v: THREE.Vector3) => stickWorld(v, space, new THREE.Vector3())
  const upS = W(lSh).add(W(rSh)).multiplyScalar(0.5).sub(W(h)).normalize()
  const rightS = W(rSh).sub(W(lSh))
  const fwdS = new THREE.Vector3().crossVectors(upS, rightS) // true forward
  const earMid = W(eL).add(W(eR)).multiplyScalar(0.5)
  const earVec = W(eR).sub(W(eL))
  const earLen = earVec.length()
  // The ear line is only a usable head-roll cue when it looks like one: about a head wide and
  // roughly level. From the side one ear is hidden and the tracker parks it anywhere, which
  // read as a big sideways head tilt (a head can't be 25 cm "taller" on one side).
  const earsOk = earLen > 0.05 && Math.abs(earVec.y) / earLen < 0.45
  const headFwd = W(nose).sub(earMid)
  if (earsOk) {
    if (headFwd.lengthSq() < 1e-8) return false
    // Nose behind the chest ⇒ depth sign unreliable this frame: leave the head on the torso.
    if (fwdS.clone().normalize().dot(headFwd.clone().normalize()) < -0.2) return false
  }

  const qTorsoStick = frameQuat(rightS, fwdS, new THREE.Quaternion())
  const qHeadStick = earsOk ? frameQuat(earVec, headFwd, new THREE.Quaternion()) : qTorsoStick
  // Rig's own facing at bind (same builder ⇒ same conventions as the stick frames).
  const rightB = calib.bones.rightUpperArm.clone().sub(calib.bones.leftUpperArm)
  const upB = calib.bones.leftUpperArm.clone().add(calib.bones.rightUpperArm).multiplyScalar(0.5).sub(calib.hipMid)
  const qRef = frameQuat(rightB, new THREE.Vector3().crossVectors(upB, rightB), new THREE.Quaternion())
  if (!qTorsoStick || !qHeadStick || !qRef) return false
  const refInv = qRef.clone().invert()

  const eulHead = new THREE.Euler().setFromQuaternion(qHeadStick.clone().multiply(refInv), 'YXZ')
  const eulTorso = new THREE.Euler().setFromQuaternion(qTorsoStick.clone().multiply(refInv), 'YXZ')
  if (!earsOk) {
    // No trustworthy head cue: look the way the chest faces, level, no tilt.
    eulHead.set(-0.6 * NOSE_EAR_PITCH, eulTorso.y, 0, 'YXZ')
  }

  // Turn: free up to what a neck allows relative to the shoulders.
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const trust = yourShot && earsOk
    ? (1 - THREE.MathUtils.smoothstep(Math.abs(earVec.y) / earLen, 0, 0.45)) *
      THREE.MathUtils.smoothstep(earLen, 0.05, 0.1)
    : 1
  const yaw = eulTorso.y + trust * THREE.MathUtils.clamp(wrap(eulHead.y - eulTorso.y), -70 * D2R, 70 * D2R)
  // Nod: nose sits below the ear line even when looking straight ahead (anatomy).
  const pitch = THREE.MathUtils.lerp(0.4 * NOSE_EAR_PITCH,
    THREE.MathUtils.clamp(eulHead.x + NOSE_EAR_PITCH, -35 * D2R, 38 * D2R), trust)
  // Tilt: a padel player keeps the head level; take only a small share of what the ears say.
  const roll = trust * THREE.MathUtils.clamp(eulHead.z * 0.3, -7 * D2R, 7 * D2R)
  const headWorld = new THREE.Quaternion().setFromEuler(_eul.set(pitch, yaw, roll, 'YXZ'))

  // Neck: blend from "riding the chest" toward the head's orientation.
  const np = neck.parent as THREE.Object3D | null
  if (np) np.getWorldQuaternion(_parentQ)
  else _parentQ.identity()
  const neckRiding = _parentQ.clone().multiply(bindN)
  const neckWorld = neckRiding.clone().slerp(headWorld, 0.45)
  neck.quaternion.copy(_parentQ.clone().invert().multiply(neckWorld))
  neck.updateMatrix()
  neck.updateWorldMatrix(true, true)

  // Head: whatever remains to reach the desired world orientation.
  neck.getWorldQuaternion(_boneW)
  head.quaternion.copy(_boneW.clone().invert().multiply(headWorld))
  head.updateMatrix()
  head.updateWorldMatrix(true, true)
  return true
}
function hipMidFromBones(bonesByName: Map<string, THREE.Bone>, calib: RigCalibration): THREE.Vector3 {
  const l = bonesByName.get('LeftUpperLeg')
  const r = bonesByName.get('RightUpperLeg')
  if (!l || !r) return calib.hipMid.clone()
  return l.getWorldPosition(new THREE.Vector3()).add(r.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5)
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
  space?: THREE.Object3D | null,
  yourShot = false,
  shoeHeights?: () => number[],
  racketSide: 'LEFT' | 'RIGHT' = 'RIGHT'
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
  // Pelvis shares the torso lean (then re-seat the hips on the stick mid-hip).
  if (tiltPelvisWithTorso(bonesByName, pose, spaceRoot, 0.32)) {
    placePelvis(bonesByName, positions, pose, spaceRoot)
    aimed++
  }

  // Limb aims use WORLD dirs (setBoneWorldAim). Stick joints are figure-local —
  // convert every target through space.localToWorld so FACE_CAM yaw cannot shear IK.
  aimed += aimSpine(bonesByName, restDirs, bind, pose, spaceRoot)
  // Trunk twist: turn the chest so the shoulder line follows the stick (not just the lean).
  if (twistTorso(bonesByName, pose, spaceRoot)) aimed++

  const hips = bonesByName.get('Hips')
  if (hips) hips.updateWorldMatrix(true, true)

  const legs: LegBones[] = [
    { side: 'LEFT', upper: 'LeftUpperLeg', lower: 'LeftLowerLeg', foot: 'LeftFoot' },
    { side: 'RIGHT', upper: 'RightUpperLeg', lower: 'RightLowerLeg', foot: 'RightFoot' },
  ]
  for (const leg of legs) {
    aimed += solveLeg(leg, bonesByName, restDirs, bind, bindPos, pose, calib, spaceRoot)
  }
  if (yourShot && shoeHeights) {
    const adjust = balancePlayerFeet(pose,calib,shoeHeights())
    const leg = adjust && legs.find(l=>l.side === adjust.side)
    if (adjust && leg) aimed += solveLeg(leg,bonesByName,restDirs,bind,bindPos,adjust.pose,calib,spaceRoot)
  }
  // Corrective half-angle bone at the knee (no-op on rigs without it).
  if (driveShareBone(bonesByName, 'CC_Base_L_KneeShareBone', 'LeftUpperLeg', 'LeftLowerLeg', bind)) aimed++
  if (driveShareBone(bonesByName, 'CC_Base_R_KneeShareBone', 'RightUpperLeg', 'RightLowerLeg', bind)) aimed++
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
        d.normalize()
        if (yourShot) clearPlayerArm(d, arm.side, bonesByName, calib)
        setBoneWorldAim(upper, bindU, restU, d, 1)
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
      // The racket rides on the hand's local +Y, which is not the forearm. On Your Shot,
      // aim that axis at the tracked racket so a downward forearm cannot point the head down.
      if (yourShot && pose.racketDir && arm.side === racketSide && pose.racketDir.lengthSq() > 1e-8) {
        _toTarget.copy(pose.racketDir)
        if (spaceRoot) _toTarget.transformDirection(spaceRoot.matrixWorld)
        if (_toTarget.lengthSq() > 1e-10) {
          aimRacketHand(hand, lower, bindH, _toTarget)
          aimed++
          continue
        }
      }
      stickWorld(elbow, spaceRoot, _worldA)
      stickWorld(wrist, spaceRoot, _worldB)
      const d = _worldB.sub(_worldA)
      if (d.lengthSq() > 1e-10) {
        setBoneWorldAim(hand, bindH, restH, d.normalize(), 1)
        aimed++
      }
    }
  }

  // Corrective half-angle bone at the elbow (no-op on rigs without it).
  if (driveShareBone(bonesByName, 'CC_Base_L_ElbowShareBone', 'LeftUpperArm', 'LeftLowerArm', bind)) aimed++
  if (driveShareBone(bonesByName, 'CC_Base_R_ElbowShareBone', 'RightUpperArm', 'RightLowerArm', bind)) aimed++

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

  const headDone = orientHead(bonesByName, bind, pose, calib, spaceRoot, yourShot)
  if (headDone) aimed++
  if (!headDone && neck && bindN && restN && skullTarget) {
    stickWorld(skullTarget, spaceRoot, _worldA)
    neck.getWorldPosition(_rootPos)
    const neckDir = _worldA.sub(_rootPos)
    if (neckDir.lengthSq() > 1e-10) {
      setBoneWorldAim(neck, bindN, restN, neckDir.normalize(), 0.28)
      aimed++
    }
  }
  // Head stays on bind (already reset above) — rides under Neck without a second fold.
  if (!headDone && head && bindH) {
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
