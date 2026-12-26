/**
 * Grip geometry for the authored Ideal Form figure.
 * The reference build replaces the stored hands with this set and opens the
 * support hand from the per-frame weight. Display only.
 */
import { Asset } from 'expo-asset'
import * as THREE from 'three'

const HANDS = require('../../../assets/smart3d/ideal-authored/ideal-hands.bin') as number
const SHIRT = require('../../../assets/smart3d/ideal-authored/shirt-mark.png') as number

export type IdealGrip = 'continental' | 'forehand' | 'backhand'

type HandMesh = {
  pos: Float32Array
  norm: Float32Array
  tri: Uint16Array
  joints: Uint8Array
  weights: Float32Array
  uv?: Float32Array
  color?: Float32Array
}

export type IdealHands = {
  body: HandMesh
  cut: HandMesh
  palms: Record<IdealGrip, HandMesh>
  cuff: HandMesh
  edge: HandMesh
  support: {
    closed: Float32Array
    opened: Float32Array
    nail: Float32Array
    tri: Uint16Array
    joints: Uint8Array
    weights: Float32Array
    color: Float32Array
    pos: Float32Array
    norm: Float32Array
  }
}

type GripRig = {
  body: THREE.SkinnedMesh
  palm: THREE.SkinnedMesh
  support: THREE.SkinnedMesh
  hands: IdealHands
  grip: IdealGrip
  weight: number
  released: boolean | null
}

let handsPromise: Promise<IdealHands> | null = null
let shirtPromise: Promise<THREE.Texture> | null = null

function parseHands(bytes: ArrayBuffer): IdealHands {
  if (new DataView(bytes).getUint32(0, false) !== 0x41584831) throw new Error('Ideal grip asset version mismatch')
  let offset = 4
  const floats = (n: number) => {
    const v = new Float32Array(bytes, offset, n)
    offset += n * 4
    return v
  }
  const header = () => {
    const u = new Uint32Array(bytes, offset, 2)
    offset += 8
    return u
  }
  const indices = (n: number) => {
    const a = new Uint16Array(bytes, offset, n)
    offset = (offset + 2 * n + 3) & ~3
    return a
  }
  const mesh = (kind: string): HandMesh => {
    const [n, nt] = header()
    const pos = floats(n * 3)
    const norm = floats(n * 3)
    const joints = new Uint8Array(bytes, offset, n * 4)
    offset += 4 * n
    const weights = floats(n * 4)
    const uv = kind === 'body' ? floats(2 * n) : undefined
    const color = kind === 'palm' ? floats(4 * n) : undefined
    if (color) {
      floats(3 * n)
      floats(3 * n)
      floats(3 * n)
      floats(3 * n)
    }
    return { pos, norm, joints, weights, uv, color, tri: indices(nt) }
  }
  const body = mesh('body')
  const cutTri: number[] = []
  for (let i = 0; i < body.tri.length; i += 3) {
    const a = body.tri[i]!
    const b = body.tri[i + 1]!
    const c = body.tri[i + 2]!
    if (Math.min(body.pos[3 * a]!, body.pos[3 * b]!, body.pos[3 * c]!) >= -0.721) cutTri.push(a, b, c)
  }
  const cut = { ...body, tri: Uint16Array.from(cutTri) }
  const palm = mesh('palm')
  // Variants follow the palm header in the same order the reference build reads them.
  // mesh() already skipped them; read them again from a fresh walk below.
  const variants = readPalmVariants(bytes)
  const forehand = { ...palm, pos: variants.forehandPos, norm: variants.forehandNorm }
  const backhand = { ...palm, pos: variants.backhandPos, norm: variants.backhandNorm }
  const cuff = mesh('cuff')
  const edge = mesh('edge')
  const [n, nt] = header()
  const closed = floats(3 * n)
  const opened = floats(3 * n)
  const nail = floats(n)
  const tri = indices(nt)
  if (offset !== bytes.byteLength || body.pos.length !== 3 * 11048 || cut.tri.length >= body.tri.length || n !== 12400) {
    throw new Error('Incompatible Ideal Form hand geometry')
  }
  const joints = new Uint8Array(n * 4)
  const weights = new Float32Array(n * 4)
  const color = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    joints[i * 4] = 13
    weights[i * 4] = 1
    color.set([1 + 0.15 * nail[i]!, 1 + 0.3 * nail[i]!, 1 + 0.32 * nail[i]!, 1], i * 4)
  }
  return {
    body,
    cut,
    palms: { continental: palm, forehand, backhand },
    cuff,
    edge,
    support: {
      closed,
      opened,
      nail,
      tri,
      joints,
      weights,
      color,
      pos: new Float32Array(closed.length),
      norm: new Float32Array(closed.length),
    },
  }
}

function readPalmVariants(bytes: ArrayBuffer) {
  let offset = 4
  const skipFloats = (n: number) => {
    offset += n * 4
  }
  const header = () => {
    const u = new Uint32Array(bytes, offset, 2)
    offset += 8
    return u
  }
  const skipIndices = (n: number) => {
    offset = (offset + 2 * n + 3) & ~3
  }
  const [bn, bt] = header()
  skipFloats(bn * 3 + bn * 3 + bn * 4 + bn * 2)
  offset += 4 * bn
  skipIndices(bt)
  const [n, nt] = header()
  skipFloats(n * 3 + n * 3 + n * 4 + n * 4)
  offset += 4 * n
  const forehandPos = new Float32Array(bytes, offset, 3 * n)
  offset += 3 * n * 4
  const forehandNorm = new Float32Array(bytes, offset, 3 * n)
  offset += 3 * n * 4
  const backhandPos = new Float32Array(bytes, offset, 3 * n)
  offset += 3 * n * 4
  const backhandNorm = new Float32Array(bytes, offset, 3 * n)
  offset += 3 * n * 4
  skipIndices(nt)
  return { forehandPos, forehandNorm, backhandPos, backhandNorm }
}

export function loadIdealHands(): Promise<IdealHands> {
  if (!handsPromise) {
    handsPromise = (async () => {
      const asset = Asset.fromModule(HANDS)
      await asset.downloadAsync()
      if (!asset.localUri) throw new Error('Ideal grip is missing')
      const res = await fetch(asset.localUri)
      if (!res.ok) throw new Error('Ideal grip failed to load')
      return parseHands(await res.arrayBuffer())
    })().catch((err) => {
      handsPromise = null
      throw err
    })
  }
  return handsPromise
}

export function loadShirtMark(): Promise<THREE.Texture> {
  if (!shirtPromise) {
    shirtPromise = (async () => {
      const asset = Asset.fromModule(SHIRT)
      await asset.downloadAsync()
      if (!asset.localUri) throw new Error('Ideal shirt mark is missing')
      const texture = await new THREE.TextureLoader().loadAsync(asset.localUri)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.flipY = false
      return texture
    })().catch((err) => {
      shirtPromise = null
      throw err
    })
  }
  return shirtPromise
}

function geometryOf(mesh: HandMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.pos.slice(), 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.norm.slice(), 3))
  if (mesh.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uv.slice(), 2))
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(mesh.joints.slice(), 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(mesh.weights.slice(), 4))
  if (mesh.color) geometry.setAttribute('color', new THREE.BufferAttribute(mesh.color.slice(), 4))
  geometry.setIndex(new THREE.BufferAttribute(mesh.tri.slice(), 1))
  return geometry
}

function skinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(obj as THREE.SkinnedMesh)
  })
  return meshes
}

function attachLike(source: THREE.SkinnedMesh, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.bind(source.skeleton, source.bindMatrix)
  mesh.bindMode = source.bindMode
  mesh.frustumCulled = false
  source.parent?.add(mesh)
  mesh.position.copy(source.position)
  mesh.quaternion.copy(source.quaternion)
  mesh.scale.copy(source.scale)
  return mesh
}

/** Put the reference grip on a cloned Ideal figure. The cached GLB is left unchanged. */
export function applyIdealGrip(root: THREE.Object3D, hands: IdealHands, grip: IdealGrip) {
  const meshes = skinnedMeshes(root)
  if (meshes.length !== 6) throw new Error('Ideal figure parts changed')
  const body = meshes[0]!
  const palm = meshes[1]!
  // The reference replaces the second racket part, the bumper, with the grip edge.
  const edge = meshes[3]!
  body.geometry = geometryOf(hands.cut)
  const palmMaterial = (palm.material as THREE.MeshStandardMaterial).clone()
  palmMaterial.vertexColors = true
  palmMaterial.color.setRGB(0.69, 0.215, 0.1)
  palm.material = palmMaterial
  palm.geometry = geometryOf(hands.palms[grip])
  edge.geometry = geometryOf(hands.edge)
  const cuffMaterial = palmMaterial.clone()
  cuffMaterial.vertexColors = false
  cuffMaterial.color.setRGB(0.011, 0.021, 0.061)
  attachLike(palm, geometryOf(hands.cuff), cuffMaterial)
  const supportGeometry = geometryOf({
    pos: hands.support.pos,
    norm: hands.support.norm,
    tri: hands.support.tri,
    joints: hands.support.joints,
    weights: hands.support.weights,
    color: hands.support.color,
  })
  const supportMaterial = palmMaterial.clone()
  supportMaterial.vertexColors = true
  supportMaterial.color.setRGB(0.69, 0.215, 0.1)
  const support = attachLike(palm, supportGeometry, supportMaterial)
  const rig: GripRig = { body, palm, support, hands, grip, weight: Number.NaN, released: null }
  root.userData.gripRig = rig
  setIdealGripFrame(root, grip, 1)
}

/** Racket rest points from the reference model. Used only to turn the blade in the hand. */
const RACKET_GRIP = new THREE.Vector3(0.737, 1.363, -0.052)
const RACKET_TIP = new THREE.Vector3(1.0196695780776346, 1.6456695780776345, -0.06599354346918983)
const RACKET_NORMAL = new THREE.Vector3(0.6298714839161798, -0.6058089494609091, 0.4860631959964664)

/** Shaft directions that match the ready poses in the reference recordings. */
const BACKHAND_LOB_READY: readonly [number, number, number] = [0.15, 0.82, 0.5]
const BACKHAND_LOB_FACE: readonly [number, number, number] = [0.35, -0.15, 0.8]
const FOREHAND_LOB_READY: readonly [number, number, number] = [0, 0.87, 0.45]
const FOREHAND_LOB_HOLD: readonly [number, number, number] = [0.35, 0.75, 0.5]
const FOREHAND_DRIVE_FOLLOW: readonly [number, number, number] = [0.4, 0.55, 0.55]
const FOREHAND_VOLLEY_HOLD: readonly [number, number, number] = [0.4, 0.55, 0.35]
const BACKHAND_VOLLEY_HOLD: readonly [number, number, number] = [0.1, 0.85, 0.4]
const SLICE_SERVE_READY: readonly [number, number, number] = [0.35, 0.55, 0.7]
const SLICE_SERVE_HOLD: readonly [number, number, number] = [0.35, 0.55, 0.7]
const SMASH_TROPHY: readonly [number, number, number] = [0.12, 0.9, 0.32]
const SMASH_FOLLOW: readonly [number, number, number] = [-0.25, 0.4, 0.7]
const BANDEJA_FOLLOW: readonly [number, number, number] = [0.35, 0.7, 0.45]

export type IdealRacketFix =
  | { kind: 'none' }
  | { kind: 'flip'; angle: number }
  | { kind: 'aim'; target: readonly [number, number, number]; amount: number }

function isRacketMesh(mesh: THREE.SkinnedMesh) {
  const name = (mesh.material as THREE.Material | undefined)?.name ?? ''
  return /Racket|Overgrip/.test(name)
}

/**
 * The racket shares the hand joint in the reference rig. Give those meshes their
 * own skeleton so the blade can be turned without moving the palm.
 */
export function bindIdealRacket(root: THREE.Object3D) {
  if (root.userData.racketMeshes) return
  const meshes = skinnedMeshes(root).filter(isRacketMesh)
  if (!meshes.length) return
  const source = meshes[0]!
  const index = source.skeleton.bones.findIndex((bone) => bone.name === 'LeftHand')
  if (index < 0) return
  const hand = source.skeleton.bones[index]!
  if (!hand.parent) return
  // Skeleton.clone keeps the same bones. A separate hand bone lets the blade
  // turn while the palm stays on the authored wrist.
  const racketHand = hand.clone(false)
  racketHand.name = 'LeftHand'
  hand.parent.add(racketHand)
  root.userData.racketInverse = source.skeleton.boneInverses[index]!.clone()
  root.userData.racketMeshes = meshes.map((mesh) => {
    const handIndex = mesh.skeleton.bones.findIndex((bone) => bone.name === 'LeftHand')
    const bones = mesh.skeleton.bones.slice()
    if (handIndex >= 0) bones[handIndex] = racketHand
    const inverses = mesh.skeleton.boneInverses.map((matrix) => matrix.clone())
    mesh.bind(new THREE.Skeleton(bones, inverses), mesh.bindMatrix)
    mesh.frustumCulled = false
    return mesh
  })
}

/**
 * A few authored frames carry the racket the wrong way. A face flip stands an
 * inverted head back up. A ready pose that lies flat needs the shaft aimed up
 * instead, because a face flip leaves it flat. Each turn eases out only after
 * the authored racket is already held the right way.
 */
export function idealRacketFix(clipName: string, frame: number): IdealRacketFix {
  const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t))
    return x * x * (3 - 2 * x)
  }
  const aim = (target: readonly [number, number, number], amount: number): IdealRacketFix =>
    amount < 1e-4 ? { kind: 'none' } : { kind: 'aim', target, amount }
  const flip = (angle: number): IdealRacketFix =>
    angle < 1e-4 ? { kind: 'none' } : { kind: 'flip', angle }

  if (clipName === 'Backhand lob') {
    if (frame <= 48) return aim(BACKHAND_LOB_READY, 1)
    if (frame < 56) return aim(BACKHAND_LOB_READY, 1 - ease((frame - 48) / 8))
    // Two frames after contact turn the blade into a flat stick. The authored
    // face is already back on the next frame, so the open hold snaps off there.
    if (frame === 88 || frame === 89) return aim(BACKHAND_LOB_FACE, 1)
    return { kind: 'none' }
  }
  if (clipName === 'Forehand lob') {
    if (frame <= 32) return aim(FOREHAND_LOB_READY, 1)
    if (frame < 38) return aim(FOREHAND_LOB_READY, 1 - ease((frame - 32) / 6))
    // The recovery turns edge-on, then the head hangs. A half aim reads as a
    // thin stick, so the hold starts only once the authored face is already turning.
    if (frame <= 164) return { kind: 'none' }
    return aim(FOREHAND_LOB_HOLD, 1)
  }
  if (clipName === 'Forehand drive') {
    // The follow-through stands the racket up as a thin stick. Hold the face
    // open, then snap back once the authored blade is already showing again.
    if (frame < 248 || frame > 268) return { kind: 'none' }
    return aim(FOREHAND_DRIVE_FOLLOW, 1)
  }
  if (clipName === 'Backhand volley') {
    if (frame <= 128) return { kind: 'none' }
    if (frame < 136) return flip(Math.PI * ease((frame - 128) / 8))
    // Easing the flip off hangs the head. Hold the flip, then stand the
    // recovery up once the authored face is already coming back.
    if (frame <= 161) return flip(Math.PI)
    return aim(BACKHAND_VOLLEY_HOLD, 1)
  }
  if (clipName === 'Forehand volley') {
    if (frame <= 160) return { kind: 'none' }
    if (frame <= 187) return aim(FOREHAND_VOLLEY_HOLD, 1)
    return { kind: 'none' }
  }
  if (clipName === 'Slice serve') {
    if (frame <= 4) return aim(SLICE_SERVE_READY, 1)
    if (frame < 12) return aim(SLICE_SERVE_READY, 1 - ease((frame - 4) / 8))
    // Contact turns edge-on, and a half aim stays a stick. The face is back
    // on the authored pose by the follow-through, so the hold snaps off there.
    if (frame <= 82) return { kind: 'none' }
    if (frame <= 87) return aim(SLICE_SERVE_HOLD, 1)
    return { kind: 'none' }
  }
  if (clipName === 'Smash') {
    // Half aim on the trophy wind-up still reads as a thin stick, so the
    // upright hold starts only once the authored racket is already flat.
    if (frame <= 54) return { kind: 'none' }
    if (frame <= 76) return aim(SMASH_TROPHY, 1)
    if (frame < 80) return aim(SMASH_TROPHY, 1 - ease((frame - 76) / 4))
    if (frame <= 105) return { kind: 'none' }
    if (frame <= 154) return aim(SMASH_FOLLOW, 1)
    if (frame >= 160) return { kind: 'none' }
    return aim(SMASH_FOLLOW, 1 - ease((frame - 154) / 6))
  }
  if (clipName === 'Bandeja') {
    // A face flip turns the follow-through into a thin stick. Aim the shaft
    // instead, and drop the aim once the authored face is already showing.
    // Easing the aim off reads as a stick, so it snaps back to the authored pose.
    if (frame <= 166) return { kind: 'none' }
    if (frame === 167) return aim(BANDEJA_FOLLOW, 0.5)
    if (frame <= 172) return aim(BANDEJA_FOLLOW, 1)
    return { kind: 'none' }
  }
  return { kind: 'none' }
}

function placeIdealRacket(root: THREE.Object3D, meshes: THREE.SkinnedMesh[], inverse: THREE.Matrix4, corrected: THREE.Matrix4) {
  // Same placement as the authored bones: pose in the model's own space, then
  // put the figure scale back so the mirror and the floor stay outside it.
  const savedScale = root.scale.clone()
  const savedPos = root.position.clone()
  root.scale.set(1, 1, 1)
  root.position.set(0, 0, 0)
  root.updateWorldMatrix(true, true)
  const place = root.matrixWorld.clone()
  const world = corrected.clone().multiply(inverse.clone().invert())
  const placed = place.multiply(world)
  for (const mesh of meshes) {
    const bone = mesh.skeleton.bones.find((item) => item.name === 'LeftHand')
    const parent = bone?.parent
    if (!bone || !parent) continue
    parent.updateWorldMatrix(true, false)
    bone.matrix.copy(parent.matrixWorld).invert().multiply(placed)
    bone.matrixAutoUpdate = false
    bone.matrixWorldNeedsUpdate = true
  }
  root.scale.copy(savedScale)
  root.position.copy(savedPos)
  root.updateWorldMatrix(true, true)
  for (const mesh of meshes) mesh.skeleton.update()
}

export function poseIdealRacket(root: THREE.Object3D, frame: Float32Array, fix: IdealRacketFix) {
  const meshes = root.userData.racketMeshes as THREE.SkinnedMesh[] | undefined
  const inverse = root.userData.racketInverse as THREE.Matrix4 | undefined
  if (!meshes?.length || !inverse || fix.kind === 'none') return
  const blade = new THREE.Matrix4().fromArray(frame, 352)
  const grip = RACKET_GRIP.clone().applyMatrix4(blade)
  let turn: THREE.Matrix4
  if (fix.kind === 'flip') {
    const normal = RACKET_NORMAL.clone().transformDirection(blade).normalize()
    turn = new THREE.Matrix4().makeRotationAxis(normal, fix.angle)
  } else {
    const shaft = RACKET_TIP.clone().applyMatrix4(blade).sub(grip).normalize()
    const goal = new THREE.Vector3(fix.target[0], fix.target[1], fix.target[2]).normalize()
    const full = new THREE.Quaternion().setFromUnitVectors(shaft, goal)
    const aimed = new THREE.Quaternion().slerp(full, fix.amount)
    turn = new THREE.Matrix4().makeRotationFromQuaternion(aimed)
  }
  const corrected = new THREE.Matrix4()
    .makeTranslation(grip.x, grip.y, grip.z)
    .multiply(turn)
    .multiply(new THREE.Matrix4().makeTranslation(-grip.x, -grip.y, -grip.z))
    .multiply(blade)
  placeIdealRacket(root, meshes, inverse, corrected)
}

export function setIdealGripFrame(root: THREE.Object3D, grip: IdealGrip, weight: number) {
  const rig = root.userData.gripRig as GripRig | undefined
  if (!rig) return
  const released = weight === -1
  if (rig.released !== released) {
    rig.body.geometry = geometryOf(released ? rig.hands.body : rig.hands.cut)
    rig.support.visible = !released
    rig.released = released
  }
  if (rig.grip !== grip) {
    rig.palm.geometry = geometryOf(rig.hands.palms[grip])
    rig.grip = grip
  }
  if (released || rig.weight === weight) return
  rig.weight = weight
  const support = rig.hands.support
  const pos = support.pos
  const closed = support.closed
  const opened = support.opened
  for (let i = 0; i < pos.length; i++) pos[i] = closed[i]! * weight + opened[i]! * (1 - weight)
  const norm = support.norm
  norm.fill(0)
  const tri = support.tri
  for (let i = 0; i < tri.length; i += 3) {
    const a = 3 * tri[i]!
    const b = 3 * tri[i + 1]!
    const c = 3 * tri[i + 2]!
    const x = pos[b]! - pos[a]!
    const y = pos[b + 1]! - pos[a + 1]!
    const z = pos[b + 2]! - pos[a + 2]!
    const u = pos[c]! - pos[a]!
    const v = pos[c + 1]! - pos[a + 1]!
    const w = pos[c + 2]! - pos[a + 2]!
    const X = y * w - z * v
    const Y = z * u - x * w
    const Z = x * v - y * u
    for (const t of [tri[i]!, tri[i + 1]!, tri[i + 2]!]) {
      const k = 3 * t
      norm[k] += X
      norm[k + 1] += Y
      norm[k + 2] += Z
    }
  }
  for (let i = 0; i < norm.length; i += 3) {
    const s = 1 / Math.hypot(norm[i]!, norm[i + 1]!, norm[i + 2]!) || 1
    norm[i] *= s
    norm[i + 1] *= s
    norm[i + 2] *= s
  }
  const geometry = rig.support.geometry
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
  ;(position.array as Float32Array).set(pos)
  ;(normal.array as Float32Array).set(norm)
  position.needsUpdate = true
  normal.needsUpdate = true
}

/**
 * The reference shirt prints the mark from the rest pose. The figure is mirrored
 * for display, so the mark is flipped with it and still reads left to right.
 */
export function applyShirtMark(root: THREE.Object3D, texture: THREE.Texture) {
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    const material = mesh.material as THREE.MeshStandardMaterial
    if (material?.name !== 'AXEVO | Ideal reference') return
    const marked = material.clone()
    marked.onBeforeCompile = (shader) => {
      shader.uniforms.uIdealBrand = { value: texture }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIdealRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIdealRest = transformed;')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vIdealRest;\nuniform sampler2D uIdealBrand;'
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  bool front = vIdealRest.z > -0.04;
  float width = front ? 0.239 : 0.252;
  float height = width * (96.0 / 227.0);
  float center = front ? 1.361 : 1.383;
  float side = front ? -1.0 : 1.0;
  vec2 uv = vec2(0.5 + side * vIdealRest.x / width, 0.5 + (center - vIdealRest.y) / height);
  vec4 brand = texture2D(uIdealBrand, uv);
  if (!(abs(vIdealRest.z + 0.04) < 0.085 || any(greaterThan(abs(uv - 0.5), vec2(0.5))))) {
    diffuseColor.rgb = mix(diffuseColor.rgb, brand.rgb * vec3(0.04, 0.25, 0.44) + vec3(0.001, 0.009, 0.024), brand.a);
  }
}`
        )
    }
    marked.customProgramCacheKey = () => 'ideal-shirt-mark'
    mesh.material = marked
  })
}
