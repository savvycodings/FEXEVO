/**
 * Ideal Form figure driven by the authored reference motion.
 * Used only on Compare, and only when the shot matches one of the nine swings.
 * Your Shot is not rendered by this component.
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber/native'
import { Asset } from 'expo-asset'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  AUTHORED_IDEAL_GLB,
  AUTHORED_JOINTS,
  loadAuthoredLibrary,
  type AuthoredClip,
} from './idealAuthoredMotion'
import {
  applyIdealGrip,
  applyShirtMark,
  bindIdealRacket,
  idealRacketFix,
  loadIdealHands,
  loadShirtMark,
  poseIdealRacket,
  setIdealGripFrame,
  type IdealHands,
} from './idealAuthoredHands'

type Clock = { t: number; playing: boolean }

const FIGURE_H = 1.8

let gltfPromise: Promise<THREE.Object3D> | null = null

function loadIdealScene(): Promise<THREE.Object3D> {
  if (!gltfPromise) {
    gltfPromise = (async () => {
      const asset = Asset.fromModule(AUTHORED_IDEAL_GLB)
      await asset.downloadAsync()
      if (!asset.localUri) throw new Error('Ideal model is missing')
      const res = await fetch(asset.localUri)
      if (!res.ok) throw new Error('Ideal model failed to load')
      const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '')
      return gltf.scene
    })().catch((err) => {
      gltfPromise = null
      throw err
    })
  }
  return gltfPromise
}

function applySkinMatrices(root: THREE.Object3D, matrices: Float32Array) {
  const skin = new THREE.Matrix4()
  const bind = new THREE.Matrix4()
  const world = new THREE.Matrix4()
  const parentWorld = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  // Authored matrices include scale and shear. Splitting them into position/quaternion/scale
  // drops that and the limbs drift. Write the bone matrix itself, in the model's own space,
  // then put the figure scale back on the root.
  const savedScale = root.scale.clone()
  const savedPos = root.position.clone()
  root.scale.set(1, 1, 1)
  root.position.set(0, 0, 0)
  // Ancestors carry the Compare offset. updateMatrixWorld does not refresh them,
  // and a stale parent leaves the skinned mesh drawn away from its floor.
  root.updateWorldMatrix(true, true)
  // Model-space bone worlds, then lifted by the figure root so the Compare offset,
  // mirror and scale stay outside the authored matrices.
  const place = root.matrixWorld.clone()
  const placed = new THREE.Matrix4()
  const posedBones = new Set<THREE.Bone>()
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    const skeleton = mesh.skeleton
    const byName = new Map<string, { bone: THREE.Bone; inverse: THREE.Matrix4 }>()
    skeleton.bones.forEach((bone, i) => {
      byName.set(bone.name, { bone, inverse: skeleton.boneInverses[i]! })
    })
    const posed = new Map<THREE.Bone, THREE.Matrix4>()
    AUTHORED_JOINTS.forEach((name, i) => {
      const slot = byName.get(name)
      if (!slot) return
      skin.fromArray(matrices, i * 16)
      bind.copy(slot.inverse).invert()
      world.multiplyMatrices(skin, bind)
      posed.set(slot.bone, world.clone())
    })
    // Parent-first, so each local matrix is taken from a parent that is already posed.
    const ordered = [...posed.keys()].sort((a, b) => depth(a) - depth(b))
    for (const bone of ordered) {
      if (posedBones.has(bone)) continue
      placed.multiplyMatrices(place, posed.get(bone)!)
      const parent = bone.parent
      if (parent) {
        parent.updateWorldMatrix(true, false)
        parentWorld.copy(parent.matrixWorld).invert()
        local.multiplyMatrices(parentWorld, placed)
      } else {
        local.copy(placed)
      }
      bone.matrix.copy(local)
      bone.matrixAutoUpdate = false
      bone.matrixWorldNeedsUpdate = true
      posedBones.add(bone)
    }
    root.updateWorldMatrix(true, true)
    skeleton.update()
  })
  root.scale.copy(savedScale)
  root.position.copy(savedPos)
  root.updateWorldMatrix(true, true)
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh) mesh.skeleton.update()
  })
}

function depth(obj: THREE.Object3D): number {
  let n = 0
  let cur: THREE.Object3D | null = obj
  while (cur?.parent) {
    n += 1
    cur = cur.parent
  }
  return n
}

export function IdealAuthoredFigure({
  clipName,
  x,
  clock,
  mapTime,
  view,
  onReady,
}: {
  clipName: string
  x: number
  clock: MutableRefObject<Clock>
  mapTime: (t: number) => number
  view: MutableRefObject<{ shown: number }>
  onReady: () => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const [clip, setClip] = useState<AuthoredClip | null>(null)
  const [scene, setScene] = useState<THREE.Object3D | null>(null)
  const [hands, setHands] = useState<IdealHands | null>(null)
  const [shirt, setShirt] = useState<THREE.Texture | null>(null)
  const readySent = useRef(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      loadIdealScene(),
      loadAuthoredLibrary(),
      loadIdealHands().catch((err) => {
        if (__DEV__) console.warn('[smart3d] ideal grip failed', err)
        return null
      }),
      loadShirtMark().catch((err) => {
        if (__DEV__) console.warn('[smart3d] ideal shirt mark failed', err)
        return null
      }),
    ])
      .then(([root, library, grip, mark]) => {
        if (cancelled) return
        setScene(root)
        setClip(library[clipName] ?? null)
        setHands(grip)
        setShirt(mark)
      })
      .catch((err) => {
        if (__DEV__) console.warn('[smart3d] authored ideal failed', err)
        if (!cancelled && !readySent.current) {
          readySent.current = true
          onReady()
        }
      })
    return () => {
      cancelled = true
    }
  }, [clipName])

  const turn = useRef<THREE.Group>(null)

  const figure = useMemo(() => {
    if (!scene) return null
    const root = cloneSkinned(scene)
    if (hands && clip) {
      try {
        applyIdealGrip(root, hands, clip.grip)
      } catch (err) {
        if (__DEV__) console.warn('[smart3d] ideal grip skipped', err)
      }
    }
    if (shirt) applyShirtMark(root, shirt)
    bindIdealRacket(root)
    root.updateMatrixWorld(true)
    let hipsY = 0
    let headY = 0
    root.traverse((o) => {
      if (!(o as THREE.Bone).isBone) return
      if (o.name === 'Hips') hipsY = o.getWorldPosition(new THREE.Vector3()).y
      if (o.name === 'Head') headY = o.getWorldPosition(new THREE.Vector3()).y
    })
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const stanceH = headY > hipsY ? headY - box.min.y : size.y
    const scale = FIGURE_H / Math.max(stanceH, 1e-3)
    root.scale.setScalar(scale)
    // Center in the model's own space. The mirror then flips a figure that is
    // already on the origin, so it stays on its floor.
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    return root
  }, [scene, hands, shirt, clip])

  useFrame(() => {
    if (!figure || !clip) return
    const t = mapTime(clock.current.t)
    const frame = Math.max(0, Math.min(clip.frames - 1, Math.round(t * (clip.frames - 1))))
    const pose = clip.bones.subarray(frame * 368, frame * 368 + 368)
    applySkinMatrices(figure, pose.subarray(0, 352))
    poseIdealRacket(figure, pose, idealRacketFix(clip.name, frame))
    setIdealGripFrame(figure, clip.grip, clip.weights[frame] ?? 1)
    // The reference model faces +Z, same as the Compare figures. Those figures add
    // π so the chest faces the stage camera. Use that same turn here, or Ideal
    // Form shows its back while Your Shot faces the camera.
    // The stored model is left-handed; the prototype mirrors it for display.
    if (turn.current) turn.current.rotation.y = Math.PI + view.current.shown
    if (!readySent.current) {
      readySent.current = true
      onReady()
    }
    invalidate()
  })

  if (!figure) return null
  return (
    <group ref={turn} position={[x, 0, 0]}>
      <group scale={[-1, 1, 1]}>
        <primitive object={figure} />
      </group>
    </group>
  )
}
