/**
 * TEMPORARY — Ideal Form test lab (separate from baked Stick|Model lab).
 * Left = MediaPipe stick from Pro / world-ref pose.
 * Right = skinned model IK-retargeted from the same pose.
 */
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  LogBox,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { authClient } from '../../lib/auth-client'
import {
  normalizePoseData,
  poseFramesHaveWorld,
  type PoseFrameRow,
} from '../../lib/techniquePose'
import { Smart3DDebugStick } from './smart3dDebugStick'
import {
  indexSkeleton,
  poseFramePairAtSwingT,
  resetBones,
  resolveStrokeWindow,
  updateSkinnedMeshes,
} from './smart3dBones'
import { applyIkRetarget, sampleStickFromBones } from './smart3dIk'
import {
  alignPoseFrameHybrid,
  estimateClipAlignScale,
  fitAlignedPoseToRig,
  flipAlignedPoseY180,
  lerpAlignedPose,
  type AlignedPose,
} from './smart3dPoseAlign'
import { measureRigCalibration } from './smart3dRigCalib'

const RIGGED_PLAYER = require('../../../assets/smart3d/models/player-rigged-v13.glb')

const BG = '#030A17'
const FIGURE_H = 1.8
const SIDE_X = 1.35
/** Same as production Smart3D: flip into bind space, then yaw whole figure to camera. */
const FACE_CAM = Math.PI
/** Floor / ceiling so long clips stay readable and short clips aren't molasses. */
const MIN_PLAY_SECONDS = 2.2
const MAX_PLAY_SECONDS = 4.8
const ANALYSIS_PREFIX = 'analysis_'

if (typeof performance !== 'undefined' && typeof performance.clearMeasures !== 'function') {
  ;(performance as { clearMeasures?: () => void }).clearMeasures = () => {}
}
if (typeof navigator !== 'undefined' && typeof navigator.userAgent !== 'string') {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

LogBox.ignoreLogs(["EXGL: gl.pixelStorei() doesn't support this parameter yet!"])

type LabShot = {
  sampleId: string
  strokePreset: string
  label: string
  category: string
  viewProfile: string
  skillLevel: string
  poseFrameCount: number
  source?: 'pro' | 'world_ref'
  hasWorld?: boolean
}

type LabPosePayload = {
  sampleId: string
  strokeLabel: string
  strokePreset: string | null
  impactFrame: number | null
  fps: number
  frames: PoseFrameRow[]
  hasWorld: boolean
}

type Props = {
  onClose: () => void
  fontFamily?: string
}

class SceneBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; resetKey: string },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false })
    }
  }
  componentDidCatch(e: unknown) {
    if (__DEV__) console.warn('[ideal-form-lab] scene failed', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function prepareRig(gltf: { scene: THREE.Object3D }) {
  const root = cloneSkinned(gltf.scene)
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
  const baseScale = FIGURE_H / Math.max(stanceH, 1e-3)
  const basePos = new THREE.Vector3(-center.x * baseScale, -box.min.y * baseScale, -center.z * baseScale)
  root.scale.setScalar(baseScale)
  root.position.copy(basePos)
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    if (mesh.isSkinnedMesh) {
      mesh.frustumCulled = false
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = mat as THREE.Material & { skinning?: boolean }
        if ('skinning' in m) m.skinning = true
      }
    }
  })
  const { bonesByName, bind, bindPos, restDirs, skinnedMeshes } = indexSkeleton(root)
  resetBones(bonesByName, bind, bindPos)
  root.updateMatrixWorld(true)
  const calib = measureRigCalibration(bonesByName)
  return { root, bonesByName, bind, bindPos, restDirs, skinnedMeshes, calib, baseScale, basePos }
}

function LabPoseFigures({
  poseFrames,
  impactFrame,
  fps,
}: {
  poseFrames: PoseFrameRow[]
  impactFrame: number | null
  fps: number
}) {
  const gltf = useLoader(GLTFLoader, RIGGED_PLAYER as unknown as string)
  const stickPoseRef = useRef<AlignedPose | null>(null)
  const smoothStick = useRef<AlignedPose | null>(null)
  const smoothBones = useRef<Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>>(new Map())
  const lastT = useRef(0)
  const playT = useRef(0)
  const prepared = useMemo(() => prepareRig(gltf), [gltf])
  const clipAlignScale = useMemo(
    () => (poseFrames.length ? estimateClipAlignScale(poseFrames, prepared.calib, true) : null),
    [poseFrames, prepared.calib]
  )
  const playSeconds = useMemo(() => {
    if (!poseFrames.length) return 3.2
    const stroke = resolveStrokeWindow(poseFrames, impactFrame, fps, 'RIGHT', null)
    const spanFrames = Math.max(1, stroke.endFrame - stroke.startFrame)
    const rate = fps > 0 ? fps : 30
    const seconds = spanFrames / rate
    return Math.max(MIN_PLAY_SECONDS, Math.min(MAX_PLAY_SECONDS, seconds))
  }, [poseFrames, impactFrame, fps])
  const meshGroup = useRef<THREE.Group>(null)

  useEffect(() => {
    playT.current = 0
    lastT.current = 0
    smoothStick.current = null
    smoothBones.current.clear()
    prepared.root.scale.setScalar(prepared.baseScale)
    prepared.root.position.copy(prepared.basePos)
    resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
  }, [poseFrames, impactFrame, fps, prepared])

  useFrame((_, delta) => {
    try {
      const step = Math.min(delta, 1 / 20)
      playT.current = (playT.current + step / playSeconds) % 1
      const t = playT.current
      const jumped = Math.abs(t - lastT.current) > 0.07
      lastT.current = t

      const pair = poseFramePairAtSwingT(poseFrames, impactFrame, fps, t, 'RIGHT', null)
      let aligned: AlignedPose | null = null
      if (pair) {
        const a = alignPoseFrameHybrid(pair.a, {
          figureH: FIGURE_H,
          calib: prepared.calib,
          mirrorXZ: false,
          lockedScale: clipAlignScale ?? undefined,
        })
        const b = alignPoseFrameHybrid(pair.b, {
          figureH: FIGURE_H,
          calib: prepared.calib,
          mirrorXZ: false,
          lockedScale: clipAlignScale ?? undefined,
        })
        if (a && b) aligned = lerpAlignedPose(a, b, pair.alpha)
        else aligned = a ?? b
        // Match production Ideal Form: hybrid → Y180 into bind → fit bone lengths.
        if (aligned) aligned = flipAlignedPoseY180(aligned)
        if (aligned) aligned = fitAlignedPoseToRig(aligned, prepared.calib)
        if (aligned) {
          if (!jumped && smoothStick.current) {
            aligned = lerpAlignedPose(smoothStick.current, aligned, 0.2)
          }
          smoothStick.current = aligned
        }
      }

      const g = meshGroup.current
      if (!g || !aligned) {
        stickPoseRef.current = aligned
        return
      }
      resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
      prepared.root.scale.setScalar(prepared.baseScale)
      prepared.root.position.copy(prepared.basePos)
      g.rotation.set(0, 0, 0)
      g.position.set(SIDE_X, 0, 0)
      g.updateWorldMatrix(true, true)
      applyIkRetarget(
        prepared.bonesByName,
        prepared.restDirs,
        prepared.bind,
        aligned,
        prepared.calib,
        prepared.bindPos,
        g
      )

      // Soften bone locals toward the IK solve so limbs don't flash/jump.
      const armBone = /Arm|Hand/
      for (const [name, bone] of prepared.bonesByName) {
        const rate = armBone.test(name) ? 10 : 16
        const alpha = jumped ? 1 : 1 - Math.exp(-step * rate)
        let slot = smoothBones.current.get(name)
        if (!slot) {
          slot = { q: bone.quaternion.clone(), p: bone.position.clone() }
          smoothBones.current.set(name, slot)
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

      g.updateWorldMatrix(true, true)
      // Stick follows the smoothed mesh (same as production Compare), not jagged raw MP.
      stickPoseRef.current = sampleStickFromBones(prepared.bonesByName, g, aligned)
      g.rotation.set(0, FACE_CAM, 0)
      g.position.set(SIDE_X, 0, 0)
      g.updateWorldMatrix(true, true)
      updateSkinnedMeshes(prepared.skinnedMeshes)
    } catch (e) {
      if (__DEV__) console.warn('[ideal-form-lab] frame failed', e)
    }
  })

  return (
    <>
      <group position={[-SIDE_X, 0, 0]} rotation={[0, FACE_CAM, 0]}>
        <Smart3DDebugStick poseRef={stickPoseRef} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]}>
          <circleGeometry args={[0.75, 48]} />
          <meshBasicMaterial color="#3DDC97" transparent opacity={0.22} />
        </mesh>
      </group>
      <group ref={meshGroup} position={[SIDE_X, 0, 0]} rotation={[0, FACE_CAM, 0]}>
        <primitive object={prepared.root} />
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

export function Smart3DIdealFormLab({ onClose, fontFamily }: Props) {
  const insets = useSafeAreaInsets()
  const [ready, setReady] = useState(false)
  const [shots, setShots] = useState<LabShot[]>([])
  const [shotsError, setShotsError] = useState<string | null>(null)
  const [shotsLoading, setShotsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pose, setPose] = useState<LabPosePayload | null>(null)
  const [poseLoading, setPoseLoading] = useState(false)
  const [poseError, setPoseError] = useState<string | null>(null)
  const font = fontFamily ? { fontFamily } : undefined

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setShotsLoading(true)
      setShotsError(null)
      try {
        const res = await authClient
          .$fetch<{ shots?: LabShot[]; error?: string }>('/train/lab/skeleton-shots', {
            method: 'GET',
            headers: { Accept: 'application/json' },
          })
          .catch((err: unknown) => ({ error: err instanceof Error ? err.message : 'Request failed' }))
        const body = ((res as { data?: unknown })?.data ?? res) as {
          shots?: LabShot[]
          error?: string
        }
        if (cancelled) return
        if (body?.error || !Array.isArray(body?.shots)) {
          throw new Error(body?.error || 'Failed to load ideal-form shots')
        }
        setShots(body.shots)
        if (body.shots.length) setSelectedId(body.shots[0]!.sampleId)
      } catch (e) {
        if (!cancelled) {
          setShots([])
          setShotsError(e instanceof Error ? e.message : 'Failed to load shots')
        }
      } finally {
        if (!cancelled) setShotsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setPose(null)
      return
    }
    let cancelled = false
    ;(async () => {
      setPoseLoading(true)
      setPoseError(null)
      setReady(false)
      try {
        const res = await authClient
          .$fetch<{
            sampleId?: string
            strokeLabel?: string
            strokePreset?: string | null
            impactFrame?: number | null
            fps?: number
            hasWorld?: boolean
            frames?: unknown[]
            error?: string
          }>(`/train/lab/skeleton-shots/${encodeURIComponent(selectedId)}/pose`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
          })
          .catch((err: unknown) => ({ error: err instanceof Error ? err.message : 'Request failed' }))
        const body = ((res as { data?: unknown })?.data ?? res) as {
          sampleId?: string
          strokeLabel?: unknown
          strokePreset?: unknown
          impactFrame?: number | null
          fps?: number
          hasWorld?: boolean
          frames?: unknown[]
          error?: string
        }
        if (cancelled) return
        if (body?.error || !Array.isArray(body?.frames)) {
          throw new Error(body?.error || 'Failed to load pose')
        }
        const frames = normalizePoseData(body.frames)
        if (!frames.length) throw new Error('Pose had no usable frames')
        const strokeLabel =
          typeof body.strokeLabel === 'string' && body.strokeLabel.trim()
            ? body.strokeLabel.trim()
            : 'Ideal form shot'
        const strokePreset =
          typeof body.strokePreset === 'string' ? body.strokePreset : null
        setPose({
          sampleId: body.sampleId || selectedId,
          strokeLabel,
          strokePreset,
          impactFrame: typeof body.impactFrame === 'number' ? body.impactFrame : null,
          fps: typeof body.fps === 'number' && body.fps > 0 ? body.fps : 30,
          frames,
          hasWorld: body.hasWorld === true || poseFramesHaveWorld(frames),
        })
      } catch (e) {
        if (!cancelled) {
          setPose(null)
          setPoseError(e instanceof Error ? e.message : 'Failed to load pose')
        }
      } finally {
        if (!cancelled) setPoseLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [selectedId])

  const selectedShot = shots.find((s) => s.sampleId === selectedId) ?? null
  const titleLabel =
    (typeof selectedShot?.label === 'string' && selectedShot.label) ||
    pose?.strokeLabel ||
    'Ideal form shot'
  const viewLabel =
    typeof selectedShot?.viewProfile === 'string' ? selectedShot.viewProfile : ''

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Text accessibilityRole="header" style={[styles.heading, font]}>
          TEMP · Ideal Form test
        </Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
          <Text style={[styles.label, font]}>Close</Text>
        </Pressable>
      </View>
      <View style={styles.labels}>
        <Text style={[styles.sideLabel, font]}>MediaPipe stick</Text>
        <Text style={[styles.sideLabel, font]}>Model (follows skeleton)</Text>
      </View>
      <Text style={[styles.shotTitle, font]} numberOfLines={1}>
        {titleLabel}
        {viewLabel ? ` · ${viewLabel}` : ''}
      </Text>
      {pose && !pose.hasWorld ? (
        <Text style={[styles.depthBanner, font]}>
          Flat / limited depth — this clip has no 3D world joints yet.
        </Text>
      ) : null}
      <View style={styles.canvasBox}>
        <SceneBoundary
          resetKey={pose?.sampleId || selectedId || 'none'}
          fallback={
            <View style={styles.center}>
              <Text style={[styles.hint, font]}>Lab scene failed — pick another shot or reopen.</Text>
            </View>
          }
        >
          {pose?.frames?.length ? (
            <Canvas
              key={pose.sampleId}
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
                <LabPoseFigures
                  poseFrames={pose.frames}
                  impactFrame={pose.impactFrame}
                  fps={pose.fps}
                />
              </Suspense>
            </Canvas>
          ) : null}
        </SceneBoundary>
        {shotsLoading || poseLoading || (pose && !ready) ? (
          <View style={styles.center} pointerEvents="none">
            <ActivityIndicator color="#7AECFF" />
            <Text style={[styles.hint, font]}>
              {shotsLoading ? 'Loading ideal-form shots…' : 'Loading pose…'}
            </Text>
          </View>
        ) : null}
        {!shotsLoading && !poseLoading && (shotsError || poseError || !shots.length) ? (
          <View style={styles.center} pointerEvents="none">
            <Text style={[styles.hint, font]}>
              {shotsError || poseError || 'No ideal-form shots with saved pose yet.'}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.pickerWrap, { paddingBottom: Math.max(8, insets.bottom) }]}>
        <Text style={[styles.pickerLabel, font]}>
          DEV · green YOUR = your shot with 3D depth · other chips = Pro library (still flat)
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pickerRow}
        >
          {shots.map((shot) => {
            const active = shot.sampleId === selectedId
            const world = shot.source === 'world_ref' || shot.hasWorld === true
            const chipLabel = typeof shot.label === 'string' ? shot.label : 'Shot'
            return (
              <Pressable
                key={shot.sampleId}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setReady(false)
                  setSelectedId(shot.sampleId)
                }}
                style={[styles.chip, world && styles.chipWorld, active && styles.chipActive]}
                testID={`ideal-form-lab-shot-${shot.source || 'pro'}-${shot.strokePreset}`}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive, font]}
                  numberOfLines={1}
                >
                  {chipLabel}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>
    </View>
  )
}

/** Kept for callers/tests that need the analysis id prefix. */
export const IDEAL_FORM_LAB_ANALYSIS_PREFIX = ANALYSIS_PREFIX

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
  shotTitle: {
    color: '#86A7D2',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 4,
    paddingHorizontal: 12,
  },
  depthBanner: {
    color: '#FFB020',
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: 14,
    paddingBottom: 6,
    lineHeight: 15,
  },
  canvasBox: { flex: 1, backgroundColor: BG },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
  },
  hint: { color: '#BFE6FF', fontSize: 13, textAlign: 'center' },
  pickerWrap: {
    borderTopColor: '#07256D',
    borderTopWidth: StyleSheet.hairlineWidth,
    backgroundColor: '#020A1C',
    paddingTop: 8,
  },
  pickerLabel: {
    color: '#86A7D2',
    fontSize: 11,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  pickerRow: {
    paddingHorizontal: 10,
    gap: 8,
    paddingBottom: 4,
  },
  chip: {
    maxWidth: 180,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#07256D',
    backgroundColor: '#041641',
  },
  chipWorld: {
    borderColor: '#3DDC97',
    backgroundColor: '#042818',
  },
  chipActive: {
    borderColor: '#00B8FF',
    backgroundColor: '#07256D',
  },
  chipText: { color: '#BFE6FF', fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },
})
