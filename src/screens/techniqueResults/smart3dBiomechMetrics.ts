import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import type { BoneSample } from './smart3dBones'

/** Stick joint → bone name for position error. */
export const BIOMECH_JOINT_PAIRS: Array<[string, string]> = [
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

const REGISTER_PAIRS: Array<[string, string]> = [
  ['LEFT_HIP', 'LeftUpperLeg'],
  ['RIGHT_HIP', 'RightUpperLeg'],
  ['LEFT_ANKLE', 'LeftFoot'],
  ['RIGHT_ANKLE', 'RightFoot'],
]

const HIP_PAIRS: Array<[string, string]> = [
  ['LEFT_HIP', 'LeftUpperLeg'],
  ['RIGHT_HIP', 'RightUpperLeg'],
]

const ANKLE_PAIRS: Array<[string, string]> = [
  ['LEFT_ANKLE', 'LeftFoot'],
  ['RIGHT_ANKLE', 'RightFoot'],
]

export type BiomechReport = {
  playT: number
  fromWorld: boolean
  meanPosErrM: number
  registerErrM: number
  hipErrM: number
  ankleErrM: number
  registerOk: boolean
  kneeFlexDeg: { l: number; r: number }
  hipFlexDeg: { l: number; r: number }
  elbowFlexDeg: { l: number; r: number }
  bonesAimed: number
}

const REGISTER_GATE_M = 0.05 // 5 cm

function deg(rad: number) {
  return (rad * 180) / Math.PI
}

function meanPairError(
  bonesByName: Map<string, THREE.Bone>,
  pose: AlignedPose,
  pairs: Array<[string, string]>,
  /** Convert bone world → stick local (meshFlip). */
  localParent: THREE.Object3D | null
): number {
  let sum = 0
  let n = 0
  const bp = new THREE.Vector3()
  for (const [joint, boneName] of pairs) {
    const j = pose.joints.get(joint)
    const bone = bonesByName.get(boneName)
    if (!j || !bone) continue
    bone.getWorldPosition(bp)
    if (localParent) localParent.worldToLocal(bp)
    sum += bp.distanceTo(j)
    n++
  }
  return n ? sum / n : 0
}

export function measureBiomech(
  bonesByName: Map<string, THREE.Bone>,
  pose: AlignedPose,
  playT: number,
  bonesAimed: number,
  sample: BoneSample | null,
  localParent: THREE.Object3D | null
): BiomechReport {
  const meanPosErrM = meanPairError(bonesByName, pose, BIOMECH_JOINT_PAIRS, localParent)
  const registerErrM = meanPairError(bonesByName, pose, REGISTER_PAIRS, localParent)
  const hipErrM = meanPairError(bonesByName, pose, HIP_PAIRS, localParent)
  const ankleErrM = meanPairError(bonesByName, pose, ANKLE_PAIRS, localParent)
  const j = sample?.joints
  return {
    playT,
    fromWorld: pose.fromWorld,
    meanPosErrM,
    registerErrM,
    hipErrM,
    ankleErrM,
    registerOk: registerErrM <= REGISTER_GATE_M,
    kneeFlexDeg: { l: deg(j?.kneeL ?? 0), r: deg(j?.kneeR ?? 0) },
    hipFlexDeg: { l: deg(j?.hipFlexL ?? 0), r: deg(j?.hipFlexR ?? 0) },
    elbowFlexDeg: { l: deg(j?.elbowL ?? 0), r: deg(j?.elbowR ?? 0) },
    bonesAimed,
  }
}

export function formatBiomechQa(r: BiomechReport): string {
  return (
    `[smart3d:biomech] t=${r.playT.toFixed(2)} world=${r.fromWorld} ` +
    `reg=${(r.registerErrM * 100).toFixed(1)}cm${r.registerOk ? ' OK' : ' FAIL'} ` +
    `hip=${(r.hipErrM * 100).toFixed(1)}cm ankle=${(r.ankleErrM * 100).toFixed(1)}cm ` +
    `pos=${(r.meanPosErrM * 100).toFixed(1)}cm bones=${r.bonesAimed} ` +
    `knee=${r.kneeFlexDeg.l.toFixed(0)}/${r.kneeFlexDeg.r.toFixed(0)} ` +
    `hipFlex=${r.hipFlexDeg.l.toFixed(0)}/${r.hipFlexDeg.r.toFixed(0)} ` +
    `elbow=${r.elbowFlexDeg.l.toFixed(0)}/${r.elbowFlexDeg.r.toFixed(0)}`
  )
}

export { REGISTER_GATE_M }
