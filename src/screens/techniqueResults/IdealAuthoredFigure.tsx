/**
 * Ideal Form figure for Compare.
 * The clean authored model is kept. Its swing comes from the matched ideal-form
 * pose, not from the authored AI motion clip. Your Shot is not rendered here.
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber/native'
import { Asset } from 'expo-asset'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { AUTHORED_IDEAL_GLB } from './idealAuthoredMotion'
import { loadIdealHands, loadShirtMark, type IdealHands } from './idealAuthoredHands'
import { updateSkinnedMeshes, type StrokeWindow } from './smart3dBones'
import { lerpAlignedPose, type AlignedPose } from './smart3dPoseAlign'
import { buildIdealFigure, prepareIdealClip, solveIdealPose } from './idealPoseSolve'

type Clock = { t: number; playing: boolean }

const FACE_CAM = Math.PI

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

export function IdealAuthoredFigure({
  shotName,
  poseFrames: rawPoseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  x,
  clock,
  mapTime,
  view,
  onReady,
}: {
  shotName: string
  poseFrames: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  x: number
  clock: MutableRefObject<Clock>
  mapTime: (t: number) => number
  view: MutableRefObject<{ shown: number; kick?: () => void }>
  onReady: () => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const [scene, setScene] = useState<THREE.Object3D | null>(null)
  const [hands, setHands] = useState<IdealHands | null>(null)
  const [shirt, setShirt] = useState<THREE.Texture | null>(null)
  const readySent = useRef(false)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  useEffect(() => {
    let cancelled = false
    Promise.all([
      loadIdealScene(),
      loadIdealHands().catch((err) => {
        if (__DEV__) console.warn('[smart3d] ideal grip failed', err)
        return null
      }),
      loadShirtMark().catch((err) => {
        if (__DEV__) console.warn('[smart3d] ideal shirt mark failed', err)
        return null
      }),
    ])
      .then(([root, gripHands, mark]) => {
        if (cancelled) return
        setScene(root)
        setHands(gripHands)
        setShirt(mark)
      })
      .catch((err) => {
        if (__DEV__) console.warn('[smart3d] ideal model failed', err)
        if (!cancelled && !readySent.current) {
          readySent.current = true
          onReadyRef.current()
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const figure = useMemo(() => {
    if (!scene) return null
    return buildIdealFigure(scene, hands, shirt, shotName, (err) => {
      if (__DEV__) console.warn('[smart3d] ideal grip skipped', err)
    })
  }, [scene, hands, shirt, shotName])

  const clip = useMemo(() => {
    if (!figure || !rawPoseFrames.length) return null
    return prepareIdealClip(rawPoseFrames, figure, impactFrame ?? null, fps ?? null, racketSide, strokeOverride)
  }, [rawPoseFrames, figure, impactFrame, fps, racketSide, strokeOverride])

  const group = useRef<THREE.Group>(null)
  const mirror = useRef<THREE.Group>(null)
  const smoothPose = useRef<Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>>(new Map())
  const smoothStick = useRef<AlignedPose | null>(null)
  const lastSampleT = useRef(0)

  useEffect(() => {
    smoothPose.current.clear()
    smoothStick.current = null
    lastSampleT.current = 0
    view.current.kick?.()
  }, [clip, view])

  useEffect(() => {
    if (!figure || readySent.current) return
    // Show the figure as soon as the model is built. Waiting for the first pose
    // left Compare on the spinner whenever a frame failed to align.
    readySent.current = true
    onReadyRef.current()
    view.current.kick?.()
  }, [figure, view])

  const softenBones = (delta: number, sampleT: number) => {
    if (!figure) return
    const jumped = Math.abs(sampleT - lastSampleT.current) > 0.07
    lastSampleT.current = sampleT
    const step = Math.min(Math.max(delta, 0), 1 / 20)
    for (const [name, bone] of figure.bonesByName) {
      if (/Toe/.test(name)) continue
      const rate = /Arm|Hand/.test(name) ? 40 : 48
      const alpha = jumped ? 1 : 1 - Math.exp(-step * rate)
      let slot = smoothPose.current.get(name)
      if (!slot) {
        slot = { q: bone.quaternion.clone(), p: bone.position.clone() }
        smoothPose.current.set(name, slot)
      }
      if (jumped) {
        slot.q.copy(bone.quaternion)
        slot.p.copy(bone.position)
      } else {
        slot.q.slerp(bone.quaternion, alpha)
        slot.p.lerp(bone.position, alpha)
      }
      bone.quaternion.copy(slot.q)
      bone.position.copy(slot.p)
      bone.updateMatrix()
    }
  }

  useFrame((_, delta) => {
    const g = group.current
    const space = mirror.current
    if (!g || !space || !figure || !clip) return
    const t = mapTime(clock.current.t)
    let aligned = clip.sample(t)
    if (aligned) {
      const jumped = Math.abs(t - lastSampleT.current) > 0.07
      const prevStick = smoothStick.current
      if (prevStick && !jumped) {
        let patched: Map<string, THREE.Vector3> | null = null
        for (const [name, point] of prevStick.joints) {
          if (aligned.joints.has(name)) continue
          if (!patched) patched = new Map(aligned.joints)
          patched.set(name, point.clone())
        }
        if (patched) aligned = { ...aligned, joints: patched }
      }
      if (!jumped && prevStick) {
        let move = 0
        let count = 0
        for (const [name, point] of aligned.joints) {
          const prev = prevStick.joints.get(name)
          if (!prev) continue
          move += point.distanceTo(prev)
          count++
        }
        const step = count ? move / count : 0
        const pace = Math.min(1, Math.max(0, (step - 0.004) / 0.03))
        aligned = lerpAlignedPose(prevStick, aligned, 0.5 + 0.46 * pace)
      }
      smoothStick.current = aligned
    }

    if (!aligned) return

    try {
      g.rotation.set(0, 0, 0)
      g.position.set(x, 0, 0)
      // The pose is already mirrored onto this left-handed rig; the display
      // mirror is applied only after the solve.
      space.scale.set(1, 1, 1)
      solveIdealPose(figure, aligned, space, () => softenBones(delta, t))
      space.scale.set(-1, 1, 1)
      g.rotation.set(0, FACE_CAM + view.current.shown - clip.startFaceYaw, 0)
      g.position.set(x, 0, 0)
      g.updateWorldMatrix(true, true)
      updateSkinnedMeshes(figure.skinnedMeshes)
      invalidate()
    } catch (err) {
      if (__DEV__) console.warn('[smart3d] ideal pose frame failed', err)
    }
  })

  if (!figure) return null
  return (
    <group ref={group} position={[x, 0, 0]}>
      <group ref={mirror} scale={[-1, 1, 1]}>
        <primitive object={figure.root} />
      </group>
    </group>
  )
}
