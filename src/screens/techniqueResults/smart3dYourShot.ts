import * as THREE from 'three'
import type { PoseFrameRow } from '../../lib/techniquePose'
import type { AlignedPose } from './smart3dPoseAlign'
import type { RigCalibration } from './smart3dRigCalib'
import { meanAngle } from './smart3dFacing'
import type { StrokeWindow } from './smart3dBones'

const UP = new THREE.Vector3(0, 1, 0)
const sides = ['LEFT','RIGHT'] as const
const wrap = (a: number) => Math.atan2(Math.sin(a),Math.cos(a))

function hipHeading(row: PoseFrameRow) {
  const l = row.world?.LEFT_HIP, r = row.world?.RIGHT_HIP
  if (!l || !r || Math.hypot(l.x-r.x,l.z-r.z) < 1e-6) return null
  return Math.atan2(l.z-r.z,l.x-r.x)
}

export function openingHeading(samples: PoseFrameRow[]) {
  const angles = samples.map(hipHeading).filter((a): a is number => a != null)
  return angles.length ? meanAngle(angles) : null
}

function trackedTorso(row:PoseFrameRow) {
  return ['LEFT_HIP','RIGHT_HIP','LEFT_SHOULDER','RIGHT_SHOULDER'].every(n=>{
    const p = row.landmarks[n]
    return p && (p.visibility ?? 1) >= 0.15
  })
}

/** A one-row gap between two valid hybrid solves should not switch the
 * reference frame for a single exposure. Keep the row for time and travel,
 * bridge only the derived pose. Longer gaps use the image-only path. */
export function playerNeighbours(rows:PoseFrameRow[]) {
  const hybrid = rows.map(r=>trackedTorso(r) && r.world && Object.keys(r.world).length >= 8 &&
    sides.every(side=>['HIP','SHOULDER','KNEE','ANKLE'].every(n=>r.world?.[side+'_'+n])))
  const gaps = new Map<number,[PoseFrameRow,PoseFrameRow]>()
  for (let i=1; i<rows.length-1; ++i) {
    if (!hybrid[i] && hybrid[i-1] && hybrid[i+1])
      gaps.set(rows[i]!.frame,[rows[i-1]!,rows[i+1]!])
  }
  return {gaps,trackedTorso}
}

function percentile(list: number[], fraction: number) {
  list.sort((a,b)=>a-b)
  return list[Math.floor((list.length-1)*fraction)]
}

/** Estimate each shoe's support interval in the picture. Per-foot floor
 * heights avoid interpreting perspective as a permanently lifted foot. */
export function playerStance(rows: PoseFrameRow[], stroke: StrokeWindow, rig: RigCalibration,
  scale: number, heading: number, lean: number, startYaw: number) {
  const frontal = 1 - THREE.MathUtils.smoothstep(lean,0.25,0.65)
  if (!frontal) return null
  const window = rows.filter(r => r.frame >= stroke.startFrame && r.frame <= stroke.endFrame)
  const foot = (r: PoseFrameRow, side: string) => {
    const lm = r.landmarks, world = r.world
    const ankle = lm[side+'_ANKLE'], heel = lm[side+'_HEEL'], toe = lm[side+'_FOOT_INDEX']
    const a = world?.[side+'_ANKLE'], k = world?.[side+'_KNEE']
    if (!ankle || !heel || !toe || (ankle.visibility ?? 1)<0.25 ||
      Math.max(heel.visibility ?? 1,toe.visibility ?? 1)<0.25) return null
    if (r.image_calib && lm.LEFT_HIP && lm.RIGHT_HIP) {
      const {aspect,zGain} = r.image_calib
      const xScale = 2*aspect*scale
      const z0 = ((lm.LEFT_HIP.z ?? 0) + (lm.RIGHT_HIP.z ?? 0)) / 2
      const facing = Math.sign(Math.cos(heading))
      return {x:ankle.x,y:Math.max(heel.y,toe.y),
        z:((ankle.z ?? z0)-z0)*xScale*zGain*facing, lateral:ankle.x*xScale*facing}
    }
    if (!a || !k) return null
    const shin = Math.hypot(a.x-k.x,a.y-k.y,a.z-k.z)
    if (shin < 1e-6) return null
    const ratio = THREE.MathUtils.clamp(rig.shinLen/shin,0.6,1.6)
    return {x:ankle.x,y:Math.max(heel.y,toe.y),z:(a.z*Math.cos(heading)-a.x*Math.sin(heading))*ratio,
      lateral:(a.x*Math.cos(heading)+a.z*Math.sin(heading))*ratio}
  }
  const floors = sides.map(s=>percentile(window.flatMap(r=>foot(r,s)?.y ?? []),0.85))
  const widths = window.flatMap(row=>{
    const l = foot(row,'LEFT'), r = foot(row,'RIGHT')
    if (!l || !r || Math.abs(l.x-r.x) < 1e-6) return []
    return [(l.lateral-r.lateral)/(l.x-r.x)]
  })
  const gain = percentile(widths,0.5)
  if (!gain || !Number.isFinite(gain) || floors.some(v=>v==null) || widths.length<5) return null
  const lift = (y:number,i:number)=>Math.max(0,(floors[i]!-y)*2*scale)
  const depth = sides.map((s,i)=>percentile(window.flatMap(row=>{
    const a = foot(row,s)
    return a && lift(a.y,i) <= 0.06*rig.shinLen ? [a.z] : []
  }),0.5))
  if (depth.some(v=>v==null)) return null
  return (pose:AlignedPose,row:PoseFrameRow) => {
    const l = foot(row,'LEFT'), r = foot(row,'RIGHT')
    if (!l || !r) return
    const j = pose.joints
    const mid = j.get('LEFT_HIP')!.clone().lerp(j.get('RIGHT_HIP')!,0.5)
    const chains = sides.map((side,i)=>{
      const hip = j.get(side+'_HIP')!, knee = j.get(side+'_KNEE'), ankle = j.get(side+'_ANKLE')
      if (!knee || !ankle) return null
      const p = i ? r : l
      const height = lift(p.y,i)
      const plant = 1-THREE.MathUtils.smoothstep(height,0.06*rig.shinLen,0.34*rig.shinLen)
      const z = THREE.MathUtils.lerp(p.z,depth[i]!,plant)
      const end = new THREE.Vector3(((l.x+r.x)*0.5-p.x)*gain,0,z)
        .applyAxisAngle(UP,startYaw).add(mid)
      end.y = rig.footY + height * THREE.MathUtils.smoothstep(height,0.06*rig.shinLen,0.2*rig.shinLen)
      const target = ankle.clone().lerp(end,frontal)
      const span = Math.hypot(target.x-hip.x,target.z-hip.z)
      const reach = hip.distanceTo(ankle)
      if (span >= reach) return null
      return {side,hip,knee,ankle,target,dy:target.y+Math.sqrt(reach*reach-span*span)-hip.y}
    })
    const [a,b] = chains
    if (!a || !b) return
    const dy = Math.min(a.dy,b.dy)
    for (const p of j.values()) p.y+=dy
    for (const {side,hip,knee,ankle,target} of [a,b]) {
      // Two-link triangle with the observed knee as pole. The rig solver
      // still owns hip limits, the hinge, ankle limits and the final sole.
      const bend = kneeAt(hip,knee,target,rig)
      if (!bend) continue
      knee.copy(bend)
      const shift = target.clone().sub(ankle)
      ankle.copy(target)
      j.get(side+'_HEEL')?.add(shift)
      j.get(side+'_FOOT_INDEX')?.add(shift)
    }
    pose.hipHeight += dy
  }
}

function kneeAt(hip: THREE.Vector3, knee: THREE.Vector3, target: THREE.Vector3, rig: RigCalibration) {
  const axis = target.clone().sub(hip)
  const d = axis.length()
  if (d < 1e-6) return null
  axis.divideScalar(d)
  const pole = knee.clone().sub(hip)
  pole.addScaledVector(axis,-pole.dot(axis))
  if (pole.lengthSq() < 1e-10) return null
  const along = (rig.thighLen**2 - rig.shinLen**2 + d*d)/(2*d)
  const height = Math.sqrt(Math.max(0,rig.thighLen**2 - along*along))
  return hip.clone().addScaledVector(axis,along).addScaledVector(pole.normalize(),height)
}

// An ankle at its limit can point the toe down far enough to lever the
// opposite shoe off the floor. Let the knee take up that difference once.
export function balancePlayerFeet(pose: AlignedPose, rig: RigCalibration, soles: number[]) {
  const ankles = sides.map(s=>pose.joints.get(s+'_ANKLE'))
  const [l,r] = ankles
  if (!l || !r || !soles.every(Number.isFinite)) return null
  const error = (soles[0]! - soles[1]!) - (l.y - r.y)
  const side = error < 0 ? 'LEFT' : 'RIGHT'
  const ankle = error < 0 ? l : r
  const hip = pose.joints.get(side+'_HIP'), knee = pose.joints.get(side+'_KNEE')
  if (!hip || !knee || Math.abs(error)<1e-6) return null
  const target = ankle.clone()
  target.y += Math.min(0.2 * rig.shinLen, Math.abs(error))
  const bend = kneeAt(hip,knee,target,rig)
  if (!bend) return null
  const joints = new Map(pose.joints)
  joints.set(side+'_KNEE',bend)
  joints.set(side+'_ANKLE',target)
  return {side, pose:{...pose,joints}}
}

/** Restore the turn lost when every row is expressed in its own hip frame.
 * Start normalization belongs to the torso. A foreshortened forearm should
 * not swing through the camera axis just because the chest starts coiled.
 * Called once per cached pose, before root travel and the bind-facing turn. */
export function preservePlayerTurn(pose: AlignedPose, row: PoseFrameRow, opening: number | null,
  startFaceYaw: number, leanWeight: number, aspect: number, homeYaw: number): AlignedPose {
  if (row.image_calib && opening == null) opening = Math.PI - homeYaw
  const measured = row.image_calib ? opening : hipHeading(row)
  if (opening == null || measured == null) return pose
  const joints = pose.joints
  const l = joints.get('LEFT_HIP'), r = joints.get('RIGHT_HIP')
  if (!l || !r) return pose
  const mid = l.clone().lerp(r,0.5)
  const turn = wrap(measured - opening)
  const frontal = 1 - THREE.MathUtils.smoothstep(leanWeight, 0.25, 0.65)
  const cameraOffset = wrap(opening - (Math.PI - homeYaw))
  const agreement = 1 - THREE.MathUtils.smoothstep(Math.abs(cameraOffset),
    THREE.MathUtils.degToRad(70), THREE.MathUtils.degToRad(130))
  for (const p of joints.values()) p.sub(mid).applyAxisAngle(UP, turn).add(mid)
  // The front-view pitch gate is unchanged. Preserve only the visible
  // sideways displacement of the shoulders relative to the hips.
  const ls = joints.get('LEFT_SHOULDER'), rs = joints.get('RIGHT_SHOULDER')
  const lm = row.landmarks
  if (ls && rs && frontal && lm.LEFT_SHOULDER && lm.RIGHT_SHOULDER && lm.LEFT_HIP && lm.RIGHT_HIP) {
    const dx = (lm.LEFT_HIP.x + lm.RIGHT_HIP.x - lm.LEFT_SHOULDER.x - lm.RIGHT_SHOULDER.x) * aspect
    const dy = lm.LEFT_HIP.y + lm.RIGHT_HIP.y - lm.LEFT_SHOULDER.y - lm.RIGHT_SHOULDER.y
    const limit = THREE.MathUtils.degToRad(55)
    const angle = THREE.MathUtils.clamp(Math.atan2(dx,dy),-limit,limit)
    const trunk = ls.clone().lerp(rs,0.5).sub(mid)
    const target = new THREE.Vector3(Math.sin(angle)*Math.sign(Math.cos(opening)), Math.cos(angle),0)
      .multiplyScalar(trunk.length()).applyAxisAngle(UP, startFaceYaw)
    const delta = target.sub(trunk).multiplyScalar(frontal)
    for (const [name,p] of joints) if (/SHOULDER|ELBOW|WRIST|NOSE|EAR/.test(name)) p.add(delta)
  }
  for (const side of sides) {
    const rotate = (anchor: string, children: string[]) => {
      const base = joints.get(side + '_' + anchor)
      if (!base) return
      for (const joint of children) {
        const v = joints.get(side + '_' + joint)
        const yaw = anchor === 'SHOULDER' ? startFaceYaw + cameraOffset*agreement : startFaceYaw
        v?.sub(base).applyAxisAngle(UP, yaw * frontal).add(base)
      }
    }
    rotate('SHOULDER',['ELBOW','WRIST'])
    rotate('HIP',['KNEE','ANKLE','HEEL','FOOT_INDEX'])
  }
  return pose
}

/** Keep an inward-moving upper arm in front of the chest. Use the posed
 * shoulder line and rig span, never a tracked length or a wrist-box target. */
export function clearPlayerArm(direction: THREE.Vector3, side: 'RIGHT' | 'LEFT',
  bones: Map<string, THREE.Bone>, calib: RigCalibration) {
  const l = bones.get('LeftUpperArm'), r = bones.get('RightUpperArm'), hips = bones.get('Hips')
  if (!l || !r || !hips) return
  const left = l.getWorldPosition(new THREE.Vector3()), right = r.getWorldPosition(new THREE.Vector3())
  const across = left.clone().sub(right).normalize()
  const up = left.lerp(right,0.5).sub(hips.getWorldPosition(new THREE.Vector3())).normalize()
  const forward = across.clone().cross(up).normalize()
  const half = calib.bones.leftUpperArm.distanceTo(calib.bones.rightUpperArm) / 2
  const inward = direction.dot(across) * (side === 'RIGHT' ? 1 : -1) * calib.upperArmLen
  const hipHalf = calib.bones.leftUpperLeg.distanceTo(calib.bones.rightUpperLeg) / 2
  if (half <= 0 || inward <= hipHalf-half) return
  const clearance = half * THREE.MathUtils.smoothstep(inward,hipHalf-half,hipHalf)
  const depth = direction.dot(forward)
  const min = Math.min(1,clearance/calib.upperArmLen)
  if (depth >= min) return
  const weight = THREE.MathUtils.smoothstep(depth,-0.2,0) *
    (1 - THREE.MathUtils.smoothstep(direction.dot(up),0,1))
  const target = THREE.MathUtils.lerp(depth,min,weight)
  if (weight > 0) direction.addScaledVector(forward,-depth).setLength(Math.sqrt(1-target*target)).addScaledVector(forward,target)
}

/** The Foot pivot is the ankle. Measure support on the actual skinned shoes.
 * Cache extremal bind vertices, then skin only this small set after easing. */
export function measurePlayerSoles(meshes: THREE.SkinnedMesh[], calib: RigCalibration) {
  const p = new THREE.Vector3()
  const samples: Array<{mesh:THREE.SkinnedMesh, index:number, foot:number}> = []
  for (const mesh of meshes) {
    const {position,skinIndex} = mesh.geometry.attributes
    if (!position || !skinIndex) continue
    const feet = mesh.skeleton.bones.map(b => /^(Left|Right)(Foot|ToeBase)$/.test(b.name))
    const best = new Map<number,{d:number,index:number}>()
    for (let i=0; i<position.count; ++i) {
      if (!feet[skinIndex.getX(i)]) continue
      p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld)
      if (p.y > calib.footY) continue
      // Each support direction selects one vertex on each shoe.
      let key = p.x < calib.hipMid.x ? 0 : 25
      for (let x=-1; x<=1; x+=0.5) for (let z=-1; z<=1; z+=0.5,++key) {
        const d = p.y + x*p.x + z*p.z
        if (d < (best.get(key)?.d ?? Infinity)) best.set(key,{d,index:i})
      }
    }
    for (const index of new Set([...best.values()].map(v=>v.index))) {
      p.fromBufferAttribute(position,index).applyMatrix4(mesh.matrixWorld)
      samples.push({mesh,index,foot:p.x < calib.hipMid.x ? 1 : 0})
    }
  }
  const heights = (root: THREE.Object3D) => {
    // SkinnedMesh updates bindMatrixInverse in updateMatrixWorld, not updateWorldMatrix.
    root.updateMatrixWorld(true)
    const y = [Infinity, Infinity]
    for (const {mesh,index,foot} of samples) {
      mesh.getVertexPosition(index,p).applyMatrix4(mesh.matrixWorld)
      y[foot] = Math.min(y[foot]!,p.y)
    }
    return y
  }
  const plant = (root: THREE.Object3D) => {
    const min = Math.min(...heights(root))
    if (Number.isFinite(min)) root.position.y += calib.soleY - min
  }
  return {heights,plant}
}
