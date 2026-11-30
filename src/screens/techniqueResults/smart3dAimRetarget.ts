import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import { alignedDir } from './smart3dPoseAlign'
import { V13_HINGES } from './smart3dRigProfile'

type AimLink = {
  bone: string
  from: string
  to: string
  /** Optional hinge axis in bind/local space — projects aim onto this plane. */
  hinge?: [number, number, number]
  weight: number
}

/**
 * FK aim order: spine → hips → knees → feet → shoulders → elbows → hands.
 * Target directions come from hip-aligned MediaPipe segments (same space as debug stick).
 */
const AIM_CHAIN: AimLink[] = [
  // Mid-hip → mid-shoulder (special-cased in segmentDir)
  { bone: 'Spine', from: 'LEFT_HIP', to: 'LEFT_SHOULDER', weight: 0.9 },
  { bone: 'Chest', from: 'LEFT_HIP', to: 'LEFT_SHOULDER', weight: 0.35 },
  { bone: 'LeftUpperLeg', from: 'LEFT_HIP', to: 'LEFT_KNEE', hinge: [-1, 0, 0], weight: 1 },
  { bone: 'RightUpperLeg', from: 'RIGHT_HIP', to: 'RIGHT_KNEE', hinge: [-1, 0, 0], weight: 1 },
  { bone: 'LeftLowerLeg', from: 'LEFT_KNEE', to: 'LEFT_ANKLE', hinge: [1, 0, 0], weight: 1 },
  { bone: 'RightLowerLeg', from: 'RIGHT_KNEE', to: 'RIGHT_ANKLE', hinge: [1, 0, 0], weight: 1 },
  { bone: 'LeftFoot', from: 'LEFT_ANKLE', to: 'LEFT_FOOT_INDEX', hinge: [1, 0, 0], weight: 0.75 },
  { bone: 'RightFoot', from: 'RIGHT_ANKLE', to: 'RIGHT_FOOT_INDEX', hinge: [1, 0, 0], weight: 0.75 },
  { bone: 'LeftUpperArm', from: 'LEFT_SHOULDER', to: 'LEFT_ELBOW', hinge: [0, 0, -1], weight: 1 },
  { bone: 'RightUpperArm', from: 'RIGHT_SHOULDER', to: 'RIGHT_ELBOW', hinge: [0, 0, 1], weight: 1 },
  { bone: 'LeftLowerArm', from: 'LEFT_ELBOW', to: 'LEFT_WRIST', hinge: [0, 0, -1], weight: 1 },
  { bone: 'RightLowerArm', from: 'RIGHT_ELBOW', to: 'RIGHT_WRIST', hinge: [0, 0, 1], weight: 1 },
  { bone: 'LeftHand', from: 'LEFT_ELBOW', to: 'LEFT_WRIST', weight: 0.4 },
  { bone: 'RightHand', from: 'RIGHT_ELBOW', to: 'RIGHT_WRIST', weight: 0.4 },
]

// Spine uses mid-hip → mid-shoulder; override in apply.
const _midA = new THREE.Vector3()
const _midB = new THREE.Vector3()
const _target = new THREE.Vector3()
const _restW = new THREE.Vector3()
const _parentQ = new THREE.Quaternion()
const _parentInv = new THREE.Quaternion()
const _boneW = new THREE.Quaternion()
const _delta = new THREE.Quaternion()
const _aimed = new THREE.Quaternion()
const _hinge = new THREE.Vector3()
const _proj = new THREE.Vector3()
const _tmp = new THREE.Vector3()

function segmentDir(pose: AlignedPose, from: string, to: string): THREE.Vector3 | null {
  if (from === 'LEFT_HIP' && to === 'LEFT_SHOULDER') {
    const hL = pose.joints.get('LEFT_HIP')
    const hR = pose.joints.get('RIGHT_HIP')
    const sL = pose.joints.get('LEFT_SHOULDER')
    const sR = pose.joints.get('RIGHT_SHOULDER')
    if (!hL || !hR || !sL || !sR) return null
    _midA.copy(hL).add(hR).multiplyScalar(0.5)
    _midB.copy(sL).add(sR).multiplyScalar(0.5)
    _target.copy(_midB).sub(_midA)
    if (_target.lengthSq() < 1e-10) return null
    return _target.normalize().clone()
  }
  // Foot tip fallback to heel
  if (to.endsWith('FOOT_INDEX')) {
    return alignedDir(pose, from, to) ?? alignedDir(pose, from, to.replace('FOOT_INDEX', 'HEEL'))
  }
  return alignedDir(pose, from, to)
}

/**
 * Project `dir` onto the plane perpendicular to hinge (keeps 1-DOF).
 */
function hingeProject(dir: THREE.Vector3, hingeLocal: [number, number, number], parentWorldQ: THREE.Quaternion): THREE.Vector3 {
  _hinge.set(hingeLocal[0], hingeLocal[1], hingeLocal[2]).applyQuaternion(parentWorldQ).normalize()
  _proj.copy(dir).addScaledVector(_hinge, -dir.dot(_hinge))
  if (_proj.lengthSq() < 1e-8) return dir.clone()
  return _proj.normalize().clone()
}

/**
 * Aim each driven bone's rest child axis at the MediaPipe segment (hip-aligned space =
 * figure group local space). Hinge bones stay on their QA axis.
 */
export function applyAimRetarget(
  bonesByName: Map<string, THREE.Bone>,
  restDirs: Map<string, THREE.Vector3>,
  bind: Map<string, THREE.Quaternion>,
  pose: AlignedPose
): number {
  // Reset driven bones to bind.
  const driven = new Set(AIM_CHAIN.map((l) => l.bone))
  for (const h of V13_HINGES) driven.add(h.bone)
  for (const name of driven) {
    const bone = bonesByName.get(name)
    const q = bind.get(name)
    if (bone && q) bone.quaternion.copy(q)
  }

  let aimed = 0
  for (const link of AIM_CHAIN) {
    const bone = bonesByName.get(link.bone)
    const bindQ = bind.get(link.bone)
    const rest = restDirs.get(link.bone)
    if (!bone || !bindQ || !rest) continue

    let target = segmentDir(pose, link.from, link.to)
    if (!target) continue

    // Rest direction in world from bind pose
    bone.quaternion.copy(bindQ)
    bone.updateMatrix()
    bone.updateWorldMatrix(true, false)
    const parent = bone.parent as THREE.Object3D | null
    if (parent) parent.getWorldQuaternion(_parentQ)
    else _parentQ.identity()
    bone.getWorldQuaternion(_boneW)
    _restW.copy(rest).applyQuaternion(_boneW).normalize()

    // Hinge axis is bone-local (QA); lift to world via bind bone quat
    if (link.hinge) {
      target = hingeProject(target, link.hinge, _boneW)
    }

    // Target is figure-local ≈ world while group rotation is identity during solve.
    _delta.setFromUnitVectors(_restW, target)
    _aimed.copy(_delta).multiply(_boneW)
    _parentInv.copy(_parentQ).invert()
    const localAimed = _parentInv.clone().multiply(_aimed)

    if (link.weight >= 0.999) {
      bone.quaternion.copy(localAimed)
    } else {
      bone.quaternion.copy(bindQ).slerp(localAimed, link.weight)
    }
    bone.updateMatrix()
    bone.updateWorldMatrix(false, false)
    aimed++
  }
  return aimed
}

/** Mean distance (m) between aligned MP joints and matching skeleton bones (figure-local). */
export function jointErrorMeters(
  bonesByName: Map<string, THREE.Bone>,
  pose: AlignedPose,
  pairs: Array<[string, string]>
): number {
  let sum = 0
  let n = 0
  const bp = new THREE.Vector3()
  for (const [joint, boneName] of pairs) {
    const j = pose.joints.get(joint)
    const bone = bonesByName.get(boneName)
    if (!j || !bone) continue
    bone.getWorldPosition(bp)
    // World here is still under figure group if called before group rot — caller must use local.
    sum += bp.distanceTo(j)
    n++
  }
  return n ? sum / n : 0
}

export const QA_JOINT_BONE_PAIRS: Array<[string, string]> = [
  ['LEFT_HIP', 'LeftUpperLeg'],
  ['RIGHT_HIP', 'RightUpperLeg'],
  ['LEFT_KNEE', 'LeftLowerLeg'],
  ['RIGHT_KNEE', 'RightLowerLeg'],
  ['LEFT_ANKLE', 'LeftFoot'],
  ['RIGHT_ANKLE', 'RightFoot'],
  ['LEFT_SHOULDER', 'LeftUpperArm'],
  ['RIGHT_SHOULDER', 'RightUpperArm'],
  ['LEFT_ELBOW', 'LeftLowerArm'],
  ['RIGHT_ELBOW', 'RightLowerArm'],
  ['LEFT_WRIST', 'LeftHand'],
  ['RIGHT_WRIST', 'RightHand'],
]
