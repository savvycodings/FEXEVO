import * as THREE from 'three'
import type { AlignedPose } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'

/**
 * How far the tracked body is turned away from the rig's bind facing, in radians about the
 * vertical axis. Hips and shoulders are read the same way the pelvis yaw is applied
 * (right − left, flattened), so subtracting this from the figure's yaw makes the figure
 * face the camera at that moment. Measured purely from the pose and the rig — nothing
 * shot-specific.
 */
export function bodyYawFromStick(pose: AlignedPose, calib: RigCalibration): number | null {
  const j = pose.joints
  const lh = j.get('LEFT_HIP')
  const rh = j.get('RIGHT_HIP')
  const ls = j.get('LEFT_SHOULDER')
  const rs = j.get('RIGHT_SHOULDER')
  if (!lh || !rh) return null
  const flat = (v: THREE.Vector3) => {
    const o = v.clone()
    o.y = 0
    return o.lengthSq() > 1e-10 ? o.normalize() : null
  }
  const stickHip = flat(rh.clone().sub(lh))
  const restHip = flat(calib.bones.rightUpperLeg.clone().sub(calib.bones.leftUpperLeg))
  if (!stickHip || !restHip) return null
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const hipYaw = wrap(Math.atan2(stickHip.x, stickHip.z) - Math.atan2(restHip.x, restHip.z))
  if (!ls || !rs) return hipYaw
  const stickSh = flat(rs.clone().sub(ls))
  const restSh = flat(calib.bones.rightUpperArm.clone().sub(calib.bones.leftUpperArm))
  if (!stickSh || !restSh) return hipYaw
  const shYaw = wrap(Math.atan2(stickSh.x, stickSh.z) - Math.atan2(restSh.x, restSh.z))
  // Circular mean of hips and shoulders (the chest is what reads as "facing" on screen).
  const x = Math.cos(hipYaw) * 0.4 + Math.cos(shYaw) * 0.6
  const z = Math.sin(hipYaw) * 0.4 + Math.sin(shYaw) * 0.6
  return Math.atan2(z, x)
}

/** Circular mean of angles. */
export function meanAngle(angles: number[]): number {
  if (!angles.length) return 0
  let x = 0
  let z = 0
  for (const a of angles) {
    x += Math.cos(a)
    z += Math.sin(a)
  }
  return Math.atan2(z, x)
}
