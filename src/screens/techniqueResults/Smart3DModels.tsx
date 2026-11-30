import { Component, Suspense, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { sampleTrack, type MotionTrack } from './smart3dMotion'
import {
  applyLandmarkPose,
  formatPoseMatchQa,
  indexSkeleton,
  poseFrameAtSwingT,
  resetBones,
  sampleBoneTrack,
  updateSkinnedMeshes,
  type BoneTrack,
  type StrokeWindow,
} from './smart3dBones'
import { formatBiomechQa, measureBiomech } from './smart3dBiomechMetrics'
import { applyIkRetarget } from './smart3dIk'
import { Smart3DDebugStick } from './smart3dDebugStick'
import { alignPoseFrame, flipAlignedPoseY180, type AlignedPose } from './smart3dPoseAlign'
import { measureRigCalibration, type RigCalibration } from './smart3dRigCalib'
import { Smart3DRacket } from './smart3dRacket'
import { warpPlayTime } from './smart3dWarp'

// Fiber's bundled dev reconciler logs render timings with performance.clearMeasures,
// which React Native's performance object does not have.
if (typeof performance !== 'undefined' && typeof performance.clearMeasures !== 'function') {
  ;(performance as { clearMeasures?: () => void }).clearMeasures = () => {}
}
// GLTFLoader sniffs navigator.userAgent for Safari/Firefox; React Native leaves it unset.
if (typeof navigator !== 'undefined' && typeof navigator.userAgent !== 'string') {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

/**
 * Rigged Meshy padel player (v13 CLEAN): 22-joint skinned humanoid. Designer shipped male only
 * for now — Ideal Form + player (and female profiles) share this mesh until silver/female land.
 */
const RIGGED_PLAYER = require('../../../assets/smart3d/models/player-rigged-v13.glb')

const MODELS = {
  male: {
    ideal: RIGGED_PLAYER,
    player: RIGGED_PLAYER,
  },
  female: {
    ideal: RIGGED_PLAYER,
    player: RIGGED_PLAYER,
  },
} as const

export type FigureGender = keyof typeof MODELS

/** Male unless the profile says Female (Other / Prefer not to say / unset use male). */
export function figureGender(profileGender: string | null | undefined): FigureGender {
  return profileGender?.trim().toLowerCase() === 'female' ? 'female' : 'male'
}

/**
 * Base turn shared by both figures; `target` is set by drag / buttons, `shown` eases toward it.
 * The scene only draws on demand, so call `kick` after changing `target`.
 */
export type FigureView = { target: number; shown: number; kick?: () => void }

const BG = '#030A17'
/** Both figures are scaled to this height so they line up when stacked. */
const FIGURE_H = 1.8
/** Arms-out width of the figures at that height, paddle included. */
const FIGURE_W = 2.5
/** Centre of each figure from the middle in the side-by-side view. */
const SIDE_X = 1.3
const PLAY_SECONDS = 2.6
const STEP = Math.PI / 4
const REST_ROOT = { yaw: 0, tilt: 0, drop: 0 }

type Clock = { t: number; playing: boolean }

function Figure({
  asset,
  x,
  ghost,
  silver,
  track,
  boneTrack,
  clock,
  view,
  onReady,
  /** Map shared Play t → this figure's sample t (Ideal uses contact warp). */
  mapTime,
  poseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  showDebugStick = false,
  showRacket = true,
}: {
  asset: number
  x: number
  ghost: boolean
  /** Cool silver look for Ideal Form until a dedicated silver GLB ships. */
  silver?: boolean
  track: MotionTrack | null
  boneTrack: BoneTrack | null
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  onReady: () => void
  mapTime?: (t: number) => number
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  showDebugStick?: boolean
  showRacket?: boolean
}) {
  // Bundled module ids resolve through expo-asset in fiber's native loader polyfill.
  const gltf = useLoader(GLTFLoader, asset as unknown as string)
  const prepared = useMemo(() => {
    // Skinned meshes need SkeletonUtils.clone so each figure gets its own skeleton.
    const root = cloneSkinned(gltf.scene)
    // Prefer hip→head height so A-pose arm span doesn't skew framing / perceived mass.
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
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const src = mesh.material
      const list = (Array.isArray(src) ? src : [src]).map((m) => {
        const material = m.clone()
        if (ghost) {
          material.transparent = true
          material.opacity = 0.55
          material.depthWrite = false
        } else if (silver) {
          const std = material as THREE.MeshStandardMaterial
          if (std.color) std.color.lerp(new THREE.Color('#C8D0DC'), 0.45)
          if ('metalness' in std) std.metalness = Math.max(std.metalness ?? 0, 0.35)
          if ('roughness' in std) std.roughness = Math.min(std.roughness ?? 1, 0.55)
        }
        return material
      })
      mesh.material = Array.isArray(src) ? list : list[0]!
      mesh.renderOrder = ghost ? 2 : 1
      const skinned = mesh as THREE.SkinnedMesh
      if (skinned.isSkinnedMesh) {
        skinned.frustumCulled = false
        // expo-gl / older three paths still read material.skinning for the shader define.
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
    if (__DEV__) {
      const driven = ['LeftUpperArm', 'LeftLowerArm', 'RightUpperArm', 'RightLowerArm', 'LeftUpperLeg', 'RightUpperLeg']
      const hit = driven.filter((n) => bonesByName.has(n)).length
      console.log(
        `[smart3d] rig bones=${bonesByName.size} skinned=${skinnedMeshes.length} drivenMatch=${hit}/${driven.length} hipH=${calib.hipHeight.toFixed(3)} thigh=${calib.thighLen.toFixed(3)}`
      )
    }
    return { root, bonesByName, bind, bindPos, restDirs, skinnedMeshes, calib }
  }, [gltf, ghost, silver])
  const group = useRef<THREE.Group>(null)
  const meshFlip = useRef<THREE.Group>(null)
  const loggedTrack = useRef(false)
  const qaBucket = useRef(-1)
  const stickPoseRef = useRef<AlignedPose | null>(null)
  /** GLB bind faces −Z; Ry(π) turns the character to face the MP stick (+Z). */
  const MESH_YAW = Math.PI

  useEffect(() => {
    onReady()
    // Demand frameloop: kick a draw so the first landmark pose isn't stuck on bind.
    view.current.kick?.()
  }, [prepared, view])

  useEffect(() => {
    loggedTrack.current = false
    qaBucket.current = -1
    view.current.kick?.()
  }, [boneTrack, poseFrames, view])

  useFrame(() => {
    const g = group.current
    const flip = meshFlip.current
    if (!g) return
    const t = mapTime ? mapTime(clock.current.t) : clock.current.t
    const sample = boneTrack ? sampleBoneTrack(boneTrack, t) : null
    const row =
      poseFrames?.length
        ? poseFrameAtSwingT(poseFrames, impactFrame, fps, t, racketSide, strokeOverride)
        : null
    const calib: RigCalibration = prepared.calib
    // Stick = +Z MP facing. GLB bind is −Z; Ry(π) after IK so both face the same way.
    // mirrorXZ registers the stick onto the yaw-flipped mesh hips (not the bind-side ghost).
    const aligned = row
      ? alignPoseFrame(row, { figureH: FIGURE_H, calib, mirrorXZ: true })
      : null
    const ikPose = aligned ? flipAlignedPoseY180(aligned) : null
    stickPoseRef.current = showDebugStick ? aligned : null

    g.rotation.set(0, 0, 0)
    g.position.set(x, 0, 0)
    // Solve IK in unflipped bind space, then yaw the mesh to face the stick.
    if (flip) flip.rotation.set(0, 0, 0)
    g.updateWorldMatrix(true, true)

    let aimed = 0
    if (aligned && ikPose) {
      aimed = applyIkRetarget(
        prepared.bonesByName,
        prepared.restDirs,
        prepared.bind,
        ikPose,
        calib,
        prepared.bindPos,
        g
      )
      updateSkinnedMeshes(prepared.skinnedMeshes)
      if (flip) flip.rotation.set(0, MESH_YAW, 0)
      g.updateWorldMatrix(true, true)
      // Pelvis already follows stick Y — do not also apply stick-crouch group drop.
      if (__DEV__) {
        const bucket = Math.round(t * 10)
        if (qaBucket.current !== bucket) {
          qaBucket.current = bucket
          // After meshFlip, bone world matches stick in group space.
          const report = measureBiomech(
            prepared.bonesByName,
            aligned,
            t,
            aimed,
            sample,
            g
          )
          console.log(formatBiomechQa(report))
          if (sample) console.log(formatPoseMatchQa(sample, t))
        }
      }
      g.rotation.set(0, view.current.shown + (sample?.root.yaw ?? 0) * 0.5, 0)
      g.position.set(x, 0, 0)
      return
    }

    if (boneTrack && sample) {
      resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
      aimed = applyLandmarkPose(prepared.bonesByName, prepared.restDirs, prepared.bind, sample)
      updateSkinnedMeshes(prepared.skinnedMeshes)
      if (flip) flip.rotation.set(0, MESH_YAW, 0)
      if (__DEV__ && !loggedTrack.current) {
        loggedTrack.current = true
        console.log(formatPoseMatchQa(sample, t), `hingeFallback bones=${aimed}`)
      }
      g.rotation.set(
        sample.joints.spinePitch * 0.35,
        view.current.shown + sample.root.yaw * 0.85,
        sample.root.tilt * 0.55
      )
      g.position.set(x, -sample.root.drop * FIGURE_H, 0)
      return
    }

    if (__DEV__ && !loggedTrack.current) {
      loggedTrack.current = true
      console.log('[smart3d] no boneTrack — torso yaw only (T/A-pose limbs)')
    }
    const pose = track ? sampleTrack(track, t) : REST_ROOT
    resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
    updateSkinnedMeshes(prepared.skinnedMeshes)
    if (flip) flip.rotation.set(0, MESH_YAW, 0)
    g.rotation.set(0, view.current.shown + pose.yaw, pose.tilt)
    g.position.set(x, -pose.drop * FIGURE_H, 0)
  })

  const handBone =
    prepared.bonesByName.get(racketSide === 'LEFT' ? 'LeftHand' : 'RightHand') ?? null

  return (
    <group ref={group}>
      <group ref={meshFlip} rotation={[0, MESH_YAW, 0]}>
        <primitive object={prepared.root} />
      </group>
      {showRacket ? <Smart3DRacket handBone={handBone} silver={silver} /> : null}
      {showDebugStick ? <Smart3DDebugStick poseRef={stickPoseRef} /> : null}
    </group>
  )
}

function Floor({ x }: { x: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, 0.002, 0]}>
      <circleGeometry args={[0.75, 48]} />
      <meshBasicMaterial color="#0048FF" transparent opacity={0.22} />
    </mesh>
  )
}

/** Advances the swing and eases the turn; runs before the figures read them. */
function Driver({
  clock,
  view,
  onEnd,
  onPlayTime,
}: {
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  onEnd: () => void
  onPlayTime?: (t: number, playing: boolean) => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const lastEmit = useRef(-1)
  useEffect(() => {
    const v = view.current
    v.kick = invalidate
    return () => {
      if (v.kick === invalidate) v.kick = undefined
    }
  }, [view, invalidate])
  useFrame((_, delta) => {
    const v = view.current
    // Long gaps between on-demand frames must not jump the swing or the turn.
    const step = Math.min(delta, 1 / 20)
    v.shown += (v.target - v.shown) * (1 - Math.exp(-step * 10))
    if (Math.abs(v.target - v.shown) < 1e-4) v.shown = v.target
    const c = clock.current
    if (c.playing) {
      c.t = Math.min(1, c.t + step / PLAY_SECONDS)
      if (c.t >= 1) {
        c.playing = false
        onEnd()
      }
    }
    if (onPlayTime && (c.playing || Math.abs(c.t - lastEmit.current) > 0.01)) {
      lastEmit.current = c.t
      onPlayTime(c.t, c.playing)
    }
    if (c.playing || v.shown !== v.target) invalidate()
  })
  return null
}

/** Pulls the camera back until the figures fit the canvas, whatever its shape. */
function CameraRig({ span }: { span: number }) {
  const { camera, size } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / Math.max(size.height, 1)
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const dist = Math.max((FIGURE_H * 1.2) / 2 / half, span / 2 / (half * aspect))
    cam.position.set(0, FIGURE_H * 0.55, dist)
    cam.lookAt(0, FIGURE_H * 0.5, 0)
    cam.updateProjectionMatrix()
  }, [camera, size, span])
  return null
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    if (__DEV__) console.warn('[smart3d] GLB scene failed', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

type Props = {
  /** `side`: Ideal Form left, player right. `stack`: both on one spot. */
  arrangement: 'side' | 'stack'
  gender: FigureGender
  playerTrack: MotionTrack | null
  idealTrack: MotionTrack
  /** Skinned limb tracks; when set, Play bends elbows/knees instead of T-pose. */
  playerBoneTrack?: BoneTrack | null
  idealBoneTrack?: BoneTrack | null
  view: MutableRefObject<FigureView>
  style?: StyleProp<ViewStyle>
  /** Grow to the parent's height instead of the canvas style's. */
  fill?: boolean
  /** Hide the built-in rotate / play row (parent chrome owns playback). */
  hideControls?: boolean
  /** Drawn over the canvas (labels, view presets). */
  children?: ReactNode
  /** Shared Play clock (0..1) for MediaPipe scrub / QA. */
  onPlayTime?: (t: number, playing: boolean) => void
  /** Your Shot MediaPipe frames (aim retarget + debug stick). */
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  /** Ideal Form MediaPipe frames (aim retarget). */
  idealPoseFrames?: PoseFrameRow[]
  idealImpactFrame?: number | null
  idealFps?: number | null
  idealStrokeOverride?: Partial<StrokeWindow> | null
  /** Show MediaPipe stick parented to Your Shot figure (DEV / QA). */
  showDebugStick?: boolean
  /** Attach padel racket proxy to the striking hand. */
  showRacket?: boolean
  testID?: string
}

/**
 * Ideal Form and the player as GLB figures. Dragging sideways or the arrow buttons turn both
 * together; Play runs both through the swing to contact and the follow-through.
 */
export function Smart3DModels({
  arrangement,
  gender,
  playerTrack,
  idealTrack,
  playerBoneTrack = null,
  idealBoneTrack = null,
  view,
  style,
  fill = false,
  hideControls = false,
  children,
  onPlayTime,
  poseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  idealPoseFrames,
  idealImpactFrame = null,
  idealFps = null,
  idealStrokeOverride = null,
  showDebugStick = false,
  showRacket = true,
  testID,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const clock = useRef<Clock>({ t: 0, playing: false })
  const [playing, setPlaying] = useState(false)
  const [playT, setPlayT] = useState(0)
  const [ready, setReady] = useState(0)
  const width = useRef(1)
  const scrubW = useRef(1)
  const grant = useRef(0)
  const onPlayTimeRef = useRef(onPlayTime)
  onPlayTimeRef.current = onPlayTime
  const models = MODELS[gender]
  const side = arrangement === 'side'

  useEffect(() => {
    setReady(0)
  }, [gender])

  useEffect(() => {
    onPlayTimeRef.current?.(clock.current.t, clock.current.playing)
    setPlayT(clock.current.t)
  }, [])

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        // Capture so a sideways drag wins over the canvas and the Compare scroll view.
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          grant.current = view.current.target
        },
        onPanResponderMove: (_, g) => {
          view.current.target = grant.current + (g.dx / Math.max(width.current, 1)) * Math.PI * 1.5
          view.current.kick?.()
        },
      }),
    [view]
  )

  const setPlayClock = (t: number, isPlaying = false) => {
    const c = clock.current
    c.t = Math.max(0, Math.min(1, t))
    c.playing = isPlaying
    setPlaying(isPlaying)
    setPlayT(c.t)
    onPlayTimeRef.current?.(c.t, isPlaying)
    view.current.kick?.()
  }

  const togglePlay = () => {
    const c = clock.current
    if (c.playing) {
      setPlayClock(c.t, false)
      return
    }
    if (c.t >= 1) c.t = 0
    setPlayClock(c.t, true)
  }

  const scrubTo = (locationX: number) => {
    const w = Math.max(1, scrubW.current)
    setPlayClock(locationX / w, false)
  }

  const turn = (dir: 1 | -1) => {
    view.current.target += dir * STEP
    view.current.kick?.()
  }

  const loading = ready < 2
  const span = side ? SIDE_X * 2 + FIGURE_W : FIGURE_W
  const playerX = side ? SIDE_X : 0

  /** Ideal samples contact-warped time so both figures hit on the same Play beat. */
  const idealMapTime = useMemo(() => {
    if (!playerBoneTrack || !idealBoneTrack) return undefined
    const player = {
      contactAt: playerBoneTrack.contactAt,
      startAt: 0,
      endAt: 1,
    }
    const ideal = {
      contactAt: idealBoneTrack.contactAt,
      startAt: 0,
      endAt: 1,
    }
    return (t: number) => warpPlayTime(t, player, ideal)
  }, [playerBoneTrack, idealBoneTrack])

  return (
    <View style={[styles.wrap, fill && styles.grow]} testID={testID}>
      <View
        style={[styles.canvasBox, style, fill && styles.grow]}
        onLayout={(e) => {
          width.current = e.nativeEvent.layout.width
        }}
        {...pan.panHandlers}
      >
        <SceneBoundary
          fallback={
            <View style={styles.center}>
              <Text allowFontScaling={false} style={[styles.note, { fontFamily: theme.mediumFont }]}>
                {t('analysis.smart3dOrbitFailed')}
              </Text>
            </View>
          }
        >
          <Canvas
            key={gender}
            style={StyleSheet.absoluteFillObject}
            frameloop="demand"
            camera={{ fov: 30, near: 0.1, far: 100 }}
            onCreated={({ gl }) => gl.setClearColor(BG, 1)}
          >
            <Driver
              clock={clock}
              view={view}
              onEnd={() => {
                setPlaying(false)
                setPlayT(clock.current.t)
              }}
              onPlayTime={(t, isPlaying) => {
                setPlayT(t)
                onPlayTimeRef.current?.(t, isPlaying)
              }}
            />
            <CameraRig span={span} />
            <ambientLight intensity={1.1} />
            <directionalLight position={[2, 4, 5]} intensity={2.2} />
            <directionalLight position={[-3, 2, -4]} intensity={1.2} color="#7AB8FF" />
            {side ? (
              <>
                <Floor x={-SIDE_X} />
                <Floor x={SIDE_X} />
              </>
            ) : (
              <Floor x={0} />
            )}
            <Suspense fallback={null}>
              <Figure
                asset={models.ideal}
                x={side ? -SIDE_X : 0}
                ghost={false}
                silver
                track={idealTrack}
                boneTrack={idealBoneTrack}
                clock={clock}
                view={view}
                mapTime={idealMapTime}
                poseFrames={idealPoseFrames}
                impactFrame={idealImpactFrame}
                fps={idealFps}
                racketSide={racketSide}
                strokeOverride={idealStrokeOverride}
                showRacket={showRacket}
                onReady={() => setReady((n) => n + 1)}
              />
              <Figure
                asset={models.player}
                x={playerX}
                ghost={!side}
                track={playerTrack}
                boneTrack={playerBoneTrack}
                clock={clock}
                view={view}
                poseFrames={poseFrames}
                impactFrame={impactFrame}
                fps={fps}
                racketSide={racketSide}
                strokeOverride={strokeOverride}
                showDebugStick={showDebugStick}
                showRacket={showRacket}
                onReady={() => setReady((n) => n + 1)}
              />
            </Suspense>
          </Canvas>
        </SceneBoundary>
        {loading ? (
          <View pointerEvents="none" style={styles.center}>
            <ActivityIndicator size="small" color="#7AECFF" />
          </View>
        ) : null}
        {children}
      </View>
      {hideControls ? null : (
        <>
          <View
            style={styles.scrubWrap}
            onLayout={(e) => {
              scrubW.current = e.nativeEvent.layout.width
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => scrubTo(e.nativeEvent.locationX)}
            onResponderMove={(e) => scrubTo(e.nativeEvent.locationX)}
            testID={testID ? `${testID}-scrubber` : undefined}
          >
            <View style={styles.scrubTrack}>
              <View style={[styles.scrubFill, { width: `${Math.round(playT * 100)}%` as `${number}%` }]} />
              <View style={[styles.scrubThumb, { left: `${Math.round(playT * 100)}%` as `${number}%` }]} />
            </View>
            <Text allowFontScaling={false} style={[styles.scrubLabel, { fontFamily: theme.mediumFont }]}>
              {`t=${playT.toFixed(2)}`}
            </Text>
          </View>
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rotate left"
              testID={testID ? `${testID}-rotate-left` : undefined}
              onPress={() => turn(-1)}
              style={styles.ctrl}
            >
              <MaterialCommunityIcons name="rotate-left" size={22} color={UI.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
              testID={testID ? `${testID}-play` : undefined}
              onPress={togglePlay}
              disabled={loading}
              style={[styles.ctrl, styles.play, loading && styles.ctrlOff]}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#FFFFFF" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rotate right"
              testID={testID ? `${testID}-rotate-right` : undefined}
              onPress={() => turn(1)}
              style={styles.ctrl}
            >
              <MaterialCommunityIcons name="rotate-right" size={22} color={UI.text} />
            </Pressable>
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  grow: { flex: 1, minHeight: 0 },
  canvasBox: { overflow: 'hidden', backgroundColor: BG },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  note: { color: '#BFE6FF', fontSize: 13, textAlign: 'center' },
  scrubWrap: { paddingHorizontal: 8, gap: 4 },
  scrubTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(122, 236, 255, 0.18)',
    overflow: 'visible',
    justifyContent: 'center',
  },
  scrubFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 5,
    backgroundColor: 'rgba(0, 72, 255, 0.85)',
  },
  scrubThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: '#7AECFF',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  scrubLabel: { color: '#7AECFF', fontSize: 11, alignSelf: 'flex-end' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  ctrl: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(91, 108, 255, 0.55)',
    backgroundColor: 'rgba(5, 14, 40, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: { width: 56, height: 56, borderRadius: 28, borderColor: '#7AECFF', backgroundColor: '#0048FF' },
  ctrlOff: { opacity: 0.5 },
})
