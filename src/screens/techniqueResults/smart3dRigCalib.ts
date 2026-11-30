import * as THREE from 'three'

/**
 * Bind-pose metrics of the prepared v13 figure (figure / meshFlip local meters).
 * Used to register MediaPipe stick scale and drive anthropometric IK.
 */
export type RigCalibration = {
  hipHeight: number
  /** Ankle/foot-bone height (meters). */
  footY: number
  /** Ground plane under the soles after figure plant (usually ~0). */
  soleY: number
  /** Head bone height — used to keep stick nose/head from sitting in the chest. */
  headY: number
  hipMid: THREE.Vector3
  thighLen: number
  shinLen: number
  upperArmLen: number
  forearmLen: number
  /** Bind bone positions in the same space as stick/IK targets. */
  bones: {
    hips: THREE.Vector3
    leftUpperLeg: THREE.Vector3
    rightUpperLeg: THREE.Vector3
    leftLowerLeg: THREE.Vector3
    rightLowerLeg: THREE.Vector3
    leftFoot: THREE.Vector3
    rightFoot: THREE.Vector3
    leftUpperArm: THREE.Vector3
    rightUpperArm: THREE.Vector3
    leftLowerArm: THREE.Vector3
    rightLowerArm: THREE.Vector3
    leftHand: THREE.Vector3
    rightHand: THREE.Vector3
  }
}

function bonePos(bones: Map<string, THREE.Bone>, name: string, out: THREE.Vector3): THREE.Vector3 {
  const b = bones.get(name)
  if (!b) return out.set(0, 0, 0)
  b.getWorldPosition(out)
  return out
}

function dist(a: THREE.Vector3, b: THREE.Vector3) {
  return a.distanceTo(b)
}

/**
 * Measure scaled GLB bind skeleton. Call while `prepared.root` matrixWorld is up to date
 * and the root sits under the same parent the stick will use (meshFlip).
 */
export function measureRigCalibration(bonesByName: Map<string, THREE.Bone>): RigCalibration {
  const hips = new THREE.Vector3()
  const lUp = new THREE.Vector3()
  const rUp = new THREE.Vector3()
  const lLo = new THREE.Vector3()
  const rLo = new THREE.Vector3()
  const lFt = new THREE.Vector3()
  const rFt = new THREE.Vector3()
  const lUA = new THREE.Vector3()
  const rUA = new THREE.Vector3()
  const lLA = new THREE.Vector3()
  const rLA = new THREE.Vector3()
  const lHd = new THREE.Vector3()
  const rHd = new THREE.Vector3()

  bonePos(bonesByName, 'Hips', hips)
  bonePos(bonesByName, 'LeftUpperLeg', lUp)
  bonePos(bonesByName, 'RightUpperLeg', rUp)
  bonePos(bonesByName, 'LeftLowerLeg', lLo)
  bonePos(bonesByName, 'RightLowerLeg', rLo)
  bonePos(bonesByName, 'LeftFoot', lFt)
  bonePos(bonesByName, 'RightFoot', rFt)
  bonePos(bonesByName, 'LeftUpperArm', lUA)
  bonePos(bonesByName, 'RightUpperArm', rUA)
  bonePos(bonesByName, 'LeftLowerArm', lLA)
  bonePos(bonesByName, 'RightLowerArm', rLA)
  bonePos(bonesByName, 'LeftHand', lHd)
  bonePos(bonesByName, 'RightHand', rHd)
  const head = new THREE.Vector3()
  bonePos(bonesByName, 'Head', head)

  const hipMid = lUp.clone().add(rUp).multiplyScalar(0.5)
  if (hipMid.lengthSq() < 1e-8) hipMid.copy(hips)
  const footY = 0.5 * (lFt.y + rFt.y)
  // Figure root is planted so mesh bbox min Y = 0; soles sit on that plane.
  const soleY = 0
  const headY = head.y > hipMid.y ? head.y : hipMid.y + hipMid.y - footY
  const hipHeight = Math.max(0.2, hipMid.y - footY)

  const thighLen = 0.5 * (dist(lUp, lLo) + dist(rUp, rLo))
  const shinLen = 0.5 * (dist(lLo, lFt) + dist(rLo, rFt))
  const upperArmLen = 0.5 * (dist(lUA, lLA) + dist(rUA, rLA))
  const forearmLen = 0.5 * (dist(lLA, lHd) + dist(rLA, rHd))

  return {
    hipHeight,
    footY,
    soleY,
    headY,
    hipMid: hipMid.clone(),
    thighLen: Math.max(0.05, thighLen),
    shinLen: Math.max(0.05, shinLen),
    upperArmLen: Math.max(0.05, upperArmLen),
    forearmLen: Math.max(0.05, forearmLen),
    bones: {
      hips: hips.clone(),
      leftUpperLeg: lUp.clone(),
      rightUpperLeg: rUp.clone(),
      leftLowerLeg: lLo.clone(),
      rightLowerLeg: rLo.clone(),
      leftFoot: lFt.clone(),
      rightFoot: rFt.clone(),
      leftUpperArm: lUA.clone(),
      rightUpperArm: rUA.clone(),
      leftLowerArm: lLA.clone(),
      rightLowerArm: rLA.clone(),
      leftHand: lHd.clone(),
      rightHand: rHd.clone(),
    },
  }
}
