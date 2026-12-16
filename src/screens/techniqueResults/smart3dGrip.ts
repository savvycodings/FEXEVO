import * as THREE from 'three'

/**
 * Racket grip — closes the fingers of the hand that carries the racket so the handle sits in
 * a loose, slightly open fist instead of resting on a flat palm.
 *
 * Everything is derived from the loaded rig at bind pose (nothing per-shot):
 *  - the carrying hand is whichever Hand bone the racket node hangs under,
 *  - the palm side is the side of the hand the racket sits on,
 *  - fingers flex about the axis that turns the finger direction toward the palm,
 *  - the curl is tightened until the fingers just reach the handle surface (never into it),
 *    then stops short of a full fist.
 * The curl is baked into the bind quaternions, so every per-frame `resetBones` restores it
 * and the arm IK / smoothing never has to know about it.
 */

type Finger = 'Index' | 'Mid' | 'Ring' | 'Pinky'

/** Flexion (degrees) for proximal / middle / distal joints at scale 1 — short of a full fist. */
const CURL_DEG: Record<Finger, [number, number, number]> = {
  Index: [44, 52, 30],
  Mid: [50, 58, 34],
  Ring: [54, 62, 36],
  Pinky: [56, 64, 38],
}
const THUMB_DEG: [number, number, number] = [10, 24, 22]
const FINGERS: Finger[] = ['Index', 'Mid', 'Ring', 'Pinky']
/** Skin sits about this far outside a joint centre; keep joint centres this far off the handle. */
const FINGER_CLEARANCE = 0.011
const MIN_SCALE = 0.35
const MAX_SCALE = 1.5

export type GripInfo = {
  hand: 'left' | 'right'
  scale: number
  palmNormal: THREE.Vector3
  curlAxis: THREE.Vector3
}

function racketNode(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null
  root.traverse((o) => {
    if (!found && /racket|racquet/i.test(o.name)) found = o
  })
  return found
}

function handAncestor(node: THREE.Object3D): 'L' | 'R' | null {
  let p: THREE.Object3D | null = node.parent
  while (p) {
    if (p.name === 'LeftHand') return 'L'
    if (p.name === 'RightHand') return 'R'
    p = p.parent
  }
  return null
}

/** World-space vertices of the racket (decimated). */
function racketPoints(node: THREE.Object3D): THREE.Vector3[] {
  const pts: THREE.Vector3[] = []
  node.updateWorldMatrix(true, true)
  node.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return
    const pos = mesh.geometry?.getAttribute('position')
    if (!pos) return
    const step = Math.max(1, Math.floor(pos.count / 6000))
    for (let i = 0; i < pos.count; i += step) {
      pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld))
    }
  })
  return pts
}

/** Handle axis (PCA of racket verts near the palm) + radius. */
function handleAxis(points: THREE.Vector3[], palm: THREE.Vector3) {
  const near = points.filter((p) => p.distanceTo(palm) < 0.07)
  if (near.length < 20) return null
  const c = near.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / near.length)
  let ax = new THREE.Vector3(0.2, 1, 0.1).normalize()
  for (let it = 0; it < 40; it++) {
    const n = new THREE.Vector3()
    for (const p of near) {
      const d = p.clone().sub(c)
      n.addScaledVector(d, d.dot(ax))
    }
    if (n.lengthSq() < 1e-14) break
    ax = n.normalize()
  }
  const dist = (p: THREE.Vector3) => {
    const d = p.clone().sub(c)
    return d.sub(ax.clone().multiplyScalar(d.dot(ax))).length()
  }
  const radius = near.reduce((s, p) => s + dist(p), 0) / near.length
  return { c, ax, radius, dist }
}

/**
 * Bake a loose racket grip into `bind`. Call at bind pose (after resetBones + matrix update).
 * Returns null when the rig has no racket in a hand or lacks finger bones.
 */
export function applyRacketGrip(
  root: THREE.Object3D,
  bonesByName: Map<string, THREE.Bone>,
  bind: Map<string, THREE.Quaternion>
): GripInfo | null {
  const racket = racketNode(root)
  if (!racket) return null
  const S = handAncestor(racket)
  if (!S) return null
  const bone = (n: string) => bonesByName.get(`CC_Base_${S}_${n}`)
  const mid1 = bone('Mid1')
  const mid3 = bone('Mid3')
  const idx1 = bone('Index1')
  const pinky1 = bone('Pinky1')
  if (!mid1 || !mid3 || !idx1 || !pinky1) return null
  root.updateMatrixWorld(true)
  const points = racketPoints(racket)
  if (!points.length) return null
  const centroid = points.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length)

  const m1 = mid1.getWorldPosition(new THREE.Vector3())
  const finger = mid3.getWorldPosition(new THREE.Vector3()).sub(m1).normalize()
  const knuckle = pinky1
    .getWorldPosition(new THREE.Vector3())
    .sub(idx1.getWorldPosition(new THREE.Vector3()))
    .normalize()
  // Palm normal: perpendicular to finger + knuckle line, on the side the racket sits.
  const palmNormal = new THREE.Vector3().crossVectors(finger, knuckle).normalize()
  if (centroid.clone().sub(m1).dot(palmNormal) < 0) palmNormal.negate()
  // Rotating `finger` toward `palmNormal` is a rotation about finger × palmNormal.
  const curlAxis = new THREE.Vector3().crossVectors(finger, palmNormal).normalize()

  type Joint = { name: string; bone: THREE.Bone; q0: THREE.Quaternion; axisLocal: THREE.Vector3; deg: number; group: string }
  const joints: Joint[] = []
  const add = (name: string, axisWorld: THREE.Vector3, deg: number, group: string) => {
    const b = bonesByName.get(name)
    const q0 = bind.get(name)
    if (!b || !q0 || !b.parent) return
    const parentQ = b.parent.getWorldQuaternion(new THREE.Quaternion())
    joints.push({ name, bone: b, q0: q0.clone(), axisLocal: axisWorld.clone().applyQuaternion(parentQ.invert()).normalize(), deg, group })
  }
  for (const f of FINGERS) CURL_DEG[f].forEach((deg, i) => add(`CC_Base_${S}_${f}${i + 1}`, curlAxis, deg, f))
  const t2 = bone('Thumb2')
  const t3 = bone('Thumb3')
  if (t2 && t3) {
    const tdir = t3.getWorldPosition(new THREE.Vector3()).sub(t2.getWorldPosition(new THREE.Vector3())).normalize()
    const thumbAxis = new THREE.Vector3().crossVectors(tdir, palmNormal)
    if (thumbAxis.lengthSq() > 1e-8) {
      thumbAxis.normalize()
      THUMB_DEG.forEach((deg, i) => add(`CC_Base_${S}_Thumb${i + 1}`, thumbAxis, deg, 'Thumb'))
    }
  }

  const scales: Record<string, number> = { Index: 1, Mid: 1, Ring: 1, Pinky: 1, Thumb: 1 }
  const poseQ = (j: Joint) =>
    new THREE.Quaternion()
      .setFromAxisAngle(j.axisLocal, THREE.MathUtils.degToRad(j.deg) * (scales[j.group] ?? 1))
      .multiply(j.q0)
  const applyScales = () => {
    for (const j of joints) j.bone.quaternion.copy(poseQ(j))
    root.updateMatrixWorld(true)
  }

  // Fit each finger on its own: close until it reaches the handle (clearance), never past it.
  const handle = handleAxis(points, m1)
  const fingerClearance = (f: Finger, s: number) => {
    scales[f] = s
    applyScales()
    const b2 = bonesByName.get(`CC_Base_${S}_${f}2`)
    const b3 = bonesByName.get(`CC_Base_${S}_${f}3`)
    if (!handle || !b2 || !b3) return Infinity
    const p2 = b2.getWorldPosition(new THREE.Vector3())
    const p3 = b3.getWorldPosition(new THREE.Vector3())
    const tip = p3.clone().add(p3.clone().sub(p2).normalize().multiplyScalar(0.022))
    return Math.min(...[p2, p3, tip].map((p) => handle.dist(p) - handle.radius))
  }
  const fitted: Record<string, number> = {}
  if (handle) {
    for (const f of FINGERS) {
      let best = MIN_SCALE
      if (fingerClearance(f, MAX_SCALE) >= FINGER_CLEARANCE) best = MAX_SCALE
      else {
        let lo = MIN_SCALE
        let hi = MAX_SCALE
        for (let i = 0; i < 14; i++) {
          const mid = 0.5 * (lo + hi)
          if (fingerClearance(f, mid) >= FINGER_CLEARANCE) lo = mid
          else hi = mid
        }
        best = lo
      }
      fitted[f] = best
      scales[f] = best
    }
  }

  // Bake into bind and restore the live bones.
  for (const j of joints) {
    bind.set(j.name, poseQ(j))
    j.bone.quaternion.copy(j.q0)
  }
  root.updateMatrixWorld(true)
  const scale = FINGERS.reduce((s, f) => s + (fitted[f] ?? 1), 0) / FINGERS.length
  return { hand: S === 'L' ? 'left' : 'right', scale, palmNormal, curlAxis }
}

