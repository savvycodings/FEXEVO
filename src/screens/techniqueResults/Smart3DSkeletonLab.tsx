/**
 * TEMPORARY — skeleton vs model lab for Smart 3D debugging.
 * Left = MediaPipe stick (same overlay style as videos).
 * Right = skinned model driven by the source rig bones each frame
 * (no independent AnimationMixer on the mesh; no IK facing flip).
 */
import { Component, Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Smart3DDebugStick } from './smart3dDebugStick'
import { type AlignedPose } from './smart3dPoseAlign'
import { updateSkinnedMeshes } from './smart3dBones'

const SWING_GLB = require('../../../assets/smart3d/models/rigged-swing.glb')

const BG = '#030A17'
const FIGURE_H = 1.8
const SIDE_X = 1.35
const PLAY_SECONDS = 2.6

const MP_TO_BONE: Array<[string, string]> = [
  ['NOSE', 'Head'],
  ['LEFT_SHOULDER', 'LeftUpperArm'],
  ['RIGHT_SHOULDER', 'RightUpperArm'],
  ['LEFT_ELBOW', 'LeftLowerArm'],
  ['RIGHT_ELBOW', 'RightLowerArm'],
  ['LEFT_WRIST', 'LeftHand'],
  ['RIGHT_WRIST', 'RightHand'],
  ['LEFT_HIP', 'LeftUpperLeg'],
  ['RIGHT_HIP', 'RightUpperLeg'],
  ['LEFT_KNEE', 'LeftLowerLeg'],
  ['RIGHT_KNEE', 'RightLowerLeg'],
  ['LEFT_ANKLE', 'LeftFoot'],
  ['RIGHT_ANKLE', 'RightFoot'],
  ['LEFT_HEEL', 'LeftFoot'],
  ['RIGHT_HEEL', 'RightFoot'],
  ['LEFT_FOOT_INDEX', 'LeftToeBase'],
  ['RIGHT_FOOT_INDEX', 'RightToeBase'],
]

if (typeof performance !== 'undefined' && typeof performance.clearMeasures !== 'function') {
  ;(performance as { clearMeasures?: () => void }).clearMeasures = () => {}
}
if (typeof navigator !== 'undefined' && typeof navigator.userAgent !== 'string') {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

type Props = {
  onClose: () => void
  fontFamily?: string
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    if (__DEV__) console.warn('[smart3d-lab] scene failed', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function fitRoot(root: THREE.Object3D) {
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
  const stanceH = headY > hipsY ? (headY - box.min.y) * 1.08 : size.y
  const scale = FIGURE_H / Math.max(stanceH, 1e-3)
  root.scale.setScalar(scale)
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
  root.updateMatrixWorld(true)
}

function pickClip(animations: THREE.AnimationClip[], want: string) {
  const lower = want.toLowerCase()
  return (
    animations.find((c) => c.name.toLowerCase().includes(lower)) ??
    animations[0] ??
    null
  )
}

type LabFigure = {
  model: THREE.Object3D
  mixer: THREE.AnimationMixer | null
  bonesByName: Map<string, THREE.Bone>
  skinnedMeshes: THREE.SkinnedMesh[]
}

function makeFigure(
  gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] },
  opts: { hideMesh: boolean; playClip: boolean },
): LabFigure {
  const model = cloneSkinned(gltf.scene)
  fitRoot(model)
  const bonesByName = new Map<string, THREE.Bone>()
  const skinnedMeshes: THREE.SkinnedMesh[] = []
  model.traverse((o) => {
    const bone = o as THREE.Bone
    if (bone.isBone && bone.name) bonesByName.set(bone.name, bone)
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    if (mesh.isSkinnedMesh) {
      skinnedMeshes.push(mesh)
      mesh.frustumCulled = false
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = mat as THREE.Material & { skinning?: boolean }
        if ('skinning' in m) m.skinning = true
      }
    }
    mesh.visible = !opts.hideMesh
  })

  let mixer: THREE.AnimationMixer | null = null
  if (opts.playClip) {
    const clip = pickClip(gltf.animations, 'player')
    mixer = new THREE.AnimationMixer(model)
    if (clip) {
      const action = mixer.clipAction(clip)
      action.setLoop(THREE.LoopRepeat, Infinity)
      action.clampWhenFinished = false
      action.play()
    }
  }
  return { model, mixer, bonesByName, skinnedMeshes }
}

function fillMpPoseFromBones(
  bonesByName: Map<string, THREE.Bone>,
  space: THREE.Object3D,
  poseRef: MutableRefObject<AlignedPose | null>,
  scratch: THREE.Vector3,
) {
  const joints = new Map<string, THREE.Vector3>()
  for (const [mp, boneName] of MP_TO_BONE) {
    const bone = bonesByName.get(boneName)
    if (!bone) continue
    bone.getWorldPosition(scratch)
    space.worldToLocal(scratch)
    if (mp.endsWith('_HEEL')) scratch.z += 0.04
    if (mp === 'NOSE') scratch.y += 0.08
    const existing = joints.get(mp)
    if (existing) existing.copy(scratch)
    else joints.set(mp, scratch.clone())
  }
  const lHip = joints.get('LEFT_HIP')
  const rHip = joints.get('RIGHT_HIP')
  const hipY = lHip && rHip ? 0.5 * (lHip.y + rHip.y) : 0.9
  poseRef.current = {
    joints,
    hipHeight: hipY,
    standHipHeight: hipY,
    fromWorld: true,
    scale: 1,
  }
}

/** Copy local bone TRS from source → driven so the mesh follows the same skeleton. */
function copyBoneLocals(from: Map<string, THREE.Bone>, to: Map<string, THREE.Bone>) {
  for (const [name, src] of from) {
    const dst = to.get(name)
    if (!dst) continue
    dst.position.copy(src.position)
    dst.quaternion.copy(src.quaternion)
    dst.scale.copy(src.scale)
    dst.updateMatrix()
  }
}

function LabFigures() {
  const gltf = useLoader(GLTFLoader, SWING_GLB as unknown as string)
  const leftGroup = useRef<THREE.Group>(null)
  const poseRef = useRef<AlignedPose | null>(null)
  const scratch = useMemo(() => new THREE.Vector3(), [])

  const prepared = useMemo(
    () => ({
      // Hidden mesh + mixer — motion source for stick AND model.
      source: makeFigure(gltf, { hideMesh: true, playClip: true }),
      // Visible mesh, no mixer — posed by copying source bones each frame.
      driven: makeFigure(gltf, { hideMesh: false, playClip: false }),
    }),
    [gltf],
  )

  useEffect(() => {
    return () => {
      prepared.source.mixer?.stopAllAction()
    }
  }, [prepared])

  useFrame((_, delta) => {
    try {
      const step = Math.min(delta, 1 / 20)
      prepared.source.mixer?.update(step)
      prepared.source.model.updateMatrixWorld(true)

      const left = leftGroup.current
      if (left) {
        left.updateWorldMatrix(true, true)
        fillMpPoseFromBones(prepared.source.bonesByName, left, poseRef, scratch)
      }

      // Model follows the same skeleton locals as the stick source (no IK / no facing flip).
      copyBoneLocals(prepared.source.bonesByName, prepared.driven.bonesByName)
      prepared.driven.model.updateMatrixWorld(true)
      updateSkinnedMeshes(prepared.driven.skinnedMeshes)
    } catch (e) {
      if (__DEV__) console.warn('[smart3d-lab] frame failed', e)
    }
  })

  return (
    <>
      <group ref={leftGroup} position={[-SIDE_X, 0, 0]}>
        <primitive object={prepared.source.model} />
        <Smart3DDebugStick poseRef={poseRef} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]}>
          <circleGeometry args={[0.75, 48]} />
          <meshBasicMaterial color="#3DDC97" transparent opacity={0.22} />
        </mesh>
      </group>
      <group position={[SIDE_X, 0, 0]}>
        <primitive object={prepared.driven.model} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]}>
          <circleGeometry args={[0.75, 48]} />
          <meshBasicMaterial color="#0048FF" transparent opacity={0.22} />
        </mesh>
      </group>
    </>
  )
}

function CameraFit() {
  const { camera, size } = useThree()
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    const cam = camera as THREE.PerspectiveCamera
    cam.aspect = size.width / size.height
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const span = SIDE_X * 2 + 2.5
    const dist = Math.max((FIGURE_H * 1.25) / 2 / half, span / 2 / (half * cam.aspect))
    cam.position.set(0, FIGURE_H * 0.55, dist)
    cam.lookAt(0, FIGURE_H * 0.45, 0)
    cam.updateProjectionMatrix()
  }, [camera, size.width, size.height])
  return null
}

export function Smart3DSkeletonLab({ onClose, fontFamily }: Props) {
  const insets = useSafeAreaInsets()
  const [ready, setReady] = useState(false)
  const font = fontFamily ? { fontFamily } : undefined

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Text accessibilityRole="header" style={[styles.heading, font]}>
          TEMP · Stick | Model
        </Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
          <Text style={[styles.label, font]}>Close</Text>
        </Pressable>
      </View>
      <View style={styles.labels}>
        <Text style={[styles.sideLabel, font]}>MediaPipe stick</Text>
        <Text style={[styles.sideLabel, font]}>Model (follows skeleton)</Text>
      </View>
      <View style={styles.canvasBox}>
        <SceneBoundary
          fallback={
            <View style={styles.center}>
              <Text style={[styles.hint, font]}>Lab scene failed — close and reopen.</Text>
            </View>
          }
        >
          <Canvas
            style={StyleSheet.absoluteFillObject}
            frameloop="always"
            camera={{ fov: 30, near: 0.1, far: 100 }}
            onCreated={({ gl }) => {
              gl.setClearColor(BG, 1)
              setReady(true)
            }}
          >
            <CameraFit />
            <ambientLight intensity={1.1} />
            <directionalLight position={[2, 4, 5]} intensity={2.2} />
            <directionalLight position={[-3, 2, -4]} intensity={1.2} color="#7AB8FF" />
            <Suspense fallback={null}>
              <LabFigures />
            </Suspense>
          </Canvas>
        </SceneBoundary>
        {!ready ? (
          <View style={styles.center} pointerEvents="none">
            <ActivityIndicator color="#7AECFF" />
            <Text style={[styles.hint, font]}>Loading sample swing…</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.footer, font]}>
        Model copies source bone locals · no IK facing flip · temp · {PLAY_SECONDS}s
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  bar: {
    minHeight: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#020A1C',
    borderBottomColor: '#0066FF',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  button: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0048FF',
  },
  label: { color: '#FFFFFF', fontWeight: '600' },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  sideLabel: { color: '#7AECFF', fontWeight: '600', fontSize: 13, flex: 1, textAlign: 'center' },
  canvasBox: { flex: 1, backgroundColor: BG },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  hint: { color: '#BFE6FF', fontSize: 13 },
  footer: {
    color: '#86A7D2',
    fontSize: 11,
    textAlign: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
})
