/**
 * PrimitivePose: temporal lerp + fixed-length two-bone mid joints.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { enforceLimbLengths, solveTwoBoneMid } from './smart3dPrimitivePose'
import type { AlignedPose } from './smart3dPoseAlign'

test('solveTwoBoneMid keeps segment lengths', () => {
  const hip = new THREE.Vector3(0, 1, 0)
  const ankle = new THREE.Vector3(0.1, 0, 0.2)
  const thigh = 0.45
  const shin = 0.47
  const knee = solveTwoBoneMid(hip, ankle, new THREE.Vector3(0.2, 0.5, 1), thigh, shin)
  assert.ok(Math.abs(knee.distanceTo(hip) - thigh) < 1e-4)
  assert.ok(Math.abs(knee.distanceTo(ankle) - shin) < 1e-4)
})

test('enforceLimbLengths rewrites knees and elbows', () => {
  const joints = new Map<string, THREE.Vector3>([
    ['LEFT_HIP', new THREE.Vector3(0.1, 1, 0)],
    ['LEFT_KNEE', new THREE.Vector3(0.15, 0.9, 0.5)],
    ['LEFT_ANKLE', new THREE.Vector3(0.12, 0.05, 0.1)],
    ['LEFT_SHOULDER', new THREE.Vector3(0.2, 1.5, 0)],
    ['LEFT_ELBOW', new THREE.Vector3(0.5, 1.4, 0.3)],
    ['LEFT_WRIST', new THREE.Vector3(0.35, 1.2, 0.2)],
    ['RIGHT_HIP', new THREE.Vector3(-0.1, 1, 0)],
    ['RIGHT_KNEE', new THREE.Vector3(-0.15, 0.9, 0.5)],
    ['RIGHT_ANKLE', new THREE.Vector3(-0.12, 0.05, 0.1)],
    ['RIGHT_SHOULDER', new THREE.Vector3(-0.2, 1.5, 0)],
    ['RIGHT_ELBOW', new THREE.Vector3(-0.5, 1.4, 0.3)],
    ['RIGHT_WRIST', new THREE.Vector3(-0.35, 1.2, 0.2)],
  ])
  const pose: AlignedPose = {
    joints,
    hipHeight: 1,
    standHipHeight: 1,
    fromWorld: true,
    scale: 1,
  }
  const lens = { thigh: 0.45, shin: 0.47, upperArm: 0.27, forearm: 0.28 }
  enforceLimbLengths(pose, lens, 1)
  const kn = pose.joints.get('LEFT_KNEE')!
  const hip = pose.joints.get('LEFT_HIP')!
  const an = pose.joints.get('LEFT_ANKLE')!
  assert.ok(Math.abs(kn.distanceTo(hip) - lens.thigh) < 1e-3)
  assert.ok(Math.abs(kn.distanceTo(an) - lens.shin) < 1e-3)
})
