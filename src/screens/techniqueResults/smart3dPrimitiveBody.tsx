import {
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Canvas, useFrame, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { subscribeFigureKick, type FigureView } from './Smart3DModels'
import type { StrokeWindow } from './smart3dBones'
import { primitivePoseAt } from './smart3dPrimitivePose'
import { flipAlignedPoseY180, mirrorAlignedPoseX, type AlignedPose } from './smart3dPoseAlign'
import { warpPlayTime } from './smart3dWarp'

const BG = '#030A17'
const FIGURE_H = 1.8
const SIDE_X = 1.2
const PLAY_SECONDS = 2.6
const STEP = Math.PI / 4

type Clock = { t: number; playing: boolean }

type Palette = { skin: string; shirt: string; shorts: string; accent: string; floor: string }

function palette(silver: boolean): Palette {
  if (silver) {
    return {
      skin: '#D3E3F5',
      shirt: '#A4B9D2',
      shorts: '#748BA8',
      accent: '#EFF6FF',
      floor: '#8FA3BC',
    }
  }
  return {
    skin: '#309FF5',
    shirt: '#196AC2',
    shorts: '#12426F',
    accent: '#75D6FF',
    floor: '#0048FF',
  }
}

const _up = new THREE.Vector3(0, 1, 0)
const _dir = new THREE.Vector3()
const _mid = new THREE.Vector3()
const _quat = new THREE.Quaternion()

/**
 * Vision `capsule()` — true r1→r2 taper, soft end bulbs, optional depth flatten.
 * Cylinder: radiusTop=r2 (toward b), radiusBottom=r1 (toward a); Y scaled to length.
 */
function LimbSeg({
  a,
  b,
  r1,
  r2,
  color,
  depthRatio = 1,
}: {
  a: THREE.Vector3
  b: THREE.Vector3
  r1: number
  r2: number
  color: string
  depthRatio?: number
}) {
  const mesh = useRef<THREE.Mesh>(null)
  const capA = useRef<THREE.Mesh>(null)
  const capB = useRef<THREE.Mesh>(null)
  // Soft bulbs ~ Vision ringR ends (0.26 / 0.2 of segment radii feel too tiny as spheres — use full r).
  const geo = useMemo(() => new THREE.CylinderGeometry(r2, r1, 1, 14, 1), [r1, r2])
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.42,
        metalness: 0.08,
        flatShading: false,
      }),
    [color]
  )

  useFrame(() => {
    const m = mesh.current
    if (!m) return
    _dir.copy(b).sub(a)
    const len = _dir.length()
    if (len < 1e-4) {
      m.visible = false
      if (capA.current) capA.current.visible = false
      if (capB.current) capB.current.visible = false
      return
    }
    m.visible = true
    _mid.copy(a).add(b).multiplyScalar(0.5)
    _quat.setFromUnitVectors(_up, _dir.normalize())
    m.position.copy(_mid)
    m.quaternion.copy(_quat)
    // Radii baked into geometry; Y = length; Z = Vision depthRatio flatten.
    m.scale.set(1, len, depthRatio)

    if (capA.current) {
      capA.current.visible = true
      capA.current.position.copy(a)
      capA.current.scale.set(r1, r1, r1 * depthRatio)
    }
    if (capB.current) {
      capB.current.visible = true
      capB.current.position.copy(b)
      capB.current.scale.set(r2, r2, r2 * depthRatio)
    }
  })

  return (
    <group>
      <mesh ref={mesh} geometry={geo} material={mat} />
      <mesh ref={capA} material={mat}>
        <sphereGeometry args={[1, 14, 12]} />
      </mesh>
      <mesh ref={capB} material={mat}>
        <sphereGeometry args={[1, 14, 12]} />
      </mesh>
    </group>
  )
}

function Ellipsoid({
  center,
  radii,
  color,
}: {
  center: THREE.Vector3
  radii: THREE.Vector3
  color: string
}) {
  const mesh = useRef<THREE.Mesh>(null)
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 }),
    [color]
  )
  useFrame(() => {
    const m = mesh.current
    if (!m) return
    m.position.copy(center)
    m.scale.copy(radii)
  })
  return (
    <mesh ref={mesh} material={mat}>
      <sphereGeometry args={[1, 14, 12]} />
    </mesh>
  )
}

type LiveJoints = {
  pelvis: THREE.Vector3
  chest: THREE.Vector3
  neck: THREE.Vector3
  head: THREE.Vector3
  rs: THREE.Vector3
  re: THREE.Vector3
  rw: THREE.Vector3
  ls: THREE.Vector3
  le: THREE.Vector3
  lw: THREE.Vector3
  rh: THREE.Vector3
  rk: THREE.Vector3
  ra: THREE.Vector3
  lh: THREE.Vector3
  lk: THREE.Vector3
  la: THREE.Vector3
  rToe: THREE.Vector3
  lToe: THREE.Vector3
}

function makeLive(): LiveJoints {
  const v = () => new THREE.Vector3()
  return {
    pelvis: v(),
    chest: v(),
    neck: v(),
    head: v(),
    rs: v(),
    re: v(),
    rw: v(),
    ls: v(),
    le: v(),
    lw: v(),
    rh: v(),
    rk: v(),
    ra: v(),
    lh: v(),
    lk: v(),
    la: v(),
    rToe: v(),
    lToe: v(),
  }
}

function copyOr(live: THREE.Vector3, pose: AlignedPose, name: string, fallback: THREE.Vector3) {
  const p = pose.joints.get(name)
  if (p) live.copy(p)
  else live.copy(fallback)
}

/** Fill Vision-like joint set from MediaPipe AlignedPose (fixed-length already enforced upstream). */
function fillLiveFromPose(pose: AlignedPose, live: LiveJoints) {
  copyOr(live.rh, pose, 'RIGHT_HIP', live.pelvis)
  copyOr(live.lh, pose, 'LEFT_HIP', live.pelvis)
  live.pelvis.copy(live.rh).add(live.lh).multiplyScalar(0.5)

  copyOr(live.rs, pose, 'RIGHT_SHOULDER', live.pelvis)
  copyOr(live.ls, pose, 'LEFT_SHOULDER', live.pelvis)
  live.chest.copy(live.rs).add(live.ls).multiplyScalar(0.5)

  copyOr(live.re, pose, 'RIGHT_ELBOW', live.rs)
  copyOr(live.rw, pose, 'RIGHT_WRIST', live.re)
  copyOr(live.le, pose, 'LEFT_ELBOW', live.ls)
  copyOr(live.lw, pose, 'LEFT_WRIST', live.le)
  copyOr(live.rk, pose, 'RIGHT_KNEE', live.rh)
  copyOr(live.ra, pose, 'RIGHT_ANKLE', live.rk)
  copyOr(live.lk, pose, 'LEFT_KNEE', live.lh)
  copyOr(live.la, pose, 'LEFT_ANKLE', live.lk)

  const nose = pose.joints.get('NOSE')
  if (nose) live.head.copy(nose)
  else live.head.copy(live.chest).add(new THREE.Vector3(0, 0.28, 0.02))

  live.neck.copy(live.chest).lerp(live.head, 0.35)

  const rFoot = pose.joints.get('RIGHT_FOOT_INDEX') ?? pose.joints.get('RIGHT_HEEL')
  const lFoot = pose.joints.get('LEFT_FOOT_INDEX') ?? pose.joints.get('LEFT_HEEL')
  if (rFoot) live.rToe.copy(rFoot)
  else live.rToe.copy(live.ra).add(new THREE.Vector3(0, -0.02, 0.06))
  if (lFoot) live.lToe.copy(lFoot)
  else live.lToe.copy(live.la).add(new THREE.Vector3(0, -0.02, 0.06))
}

const _tmp = new THREE.Vector3()
const _footR = new THREE.Vector3(0.067, 0.052, 0.137)
const _headR = new THREE.Vector3(0.112, 0.15, 0.108)
const _hatR = new THREE.Vector3(0.116, 0.089, 0.105)
const _noseR = new THREE.Vector3(0.027, 0.031, 0.031)
const _bladeR = new THREE.Vector3(0.085, 0.11, 0.018)

function PrimitiveFigure({
  x,
  silver,
  clock,
  view,
  mapTime,
  poseFrames,
  impactFrame,
  fps,
  racketSide,
  strokeOverride,
  landmarkMirrorX = false,
  poseFlipY180 = false,
  onReady,
}: {
  x: number
  silver: boolean
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  mapTime?: (t: number) => number
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  landmarkMirrorX?: boolean
  poseFlipY180?: boolean
  onReady: () => void
}) {
  const group = useRef<THREE.Group>(null)
  const live = useMemo(() => makeLive(), [])
  const chestBot = useMemo(() => new THREE.Vector3(), [])
  const chestTop = useMemo(() => new THREE.Vector3(), [])
  const neckTop = useMemo(() => new THREE.Vector3(), [])
  const rUpperShirt = useMemo(() => new THREE.Vector3(), [])
  const rUpperSkin = useMemo(() => new THREE.Vector3(), [])
  const lUpperShirt = useMemo(() => new THREE.Vector3(), [])
  const lUpperSkin = useMemo(() => new THREE.Vector3(), [])
  const rHand = useMemo(() => new THREE.Vector3(), [])
  const lHand = useMemo(() => new THREE.Vector3(), [])
  const rThigh = useMemo(() => new THREE.Vector3(), [])
  const rThighSkin = useMemo(() => new THREE.Vector3(), [])
  const rShinAccent = useMemo(() => new THREE.Vector3(), [])
  const lThigh = useMemo(() => new THREE.Vector3(), [])
  const lThighSkin = useMemo(() => new THREE.Vector3(), [])
  const lShinAccent = useMemo(() => new THREE.Vector3(), [])
  const hatC = useMemo(() => new THREE.Vector3(), [])
  const noseC = useMemo(() => new THREE.Vector3(), [])
  const footCR = useMemo(() => new THREE.Vector3(), [])
  const footCL = useMemo(() => new THREE.Vector3(), [])
  const racketGripA = useMemo(() => new THREE.Vector3(), [])
  const racketGripB = useMemo(() => new THREE.Vector3(), [])
  const racketBlade = useMemo(() => new THREE.Vector3(), [])
  const visible = useRef(false)
  const c = palette(silver)
  const racketOnRight = racketSide !== 'LEFT'

  useEffect(() => {
    onReady()
    view.current.kick?.()
  }, [onReady, view])

  useFrame(() => {
    const g = group.current
    if (!g) return
    const t = mapTime ? mapTime(clock.current.t) : clock.current.t
    let pose = primitivePoseAt(
      poseFrames,
      impactFrame ?? null,
      fps ?? null,
      t,
      racketSide,
      strokeOverride,
      { figureH: FIGURE_H, mirrorXZ: false }
    )
    if (pose && landmarkMirrorX) pose = mirrorAlignedPoseX(pose)
    if (pose && poseFlipY180) pose = flipAlignedPoseY180(pose)
    g.rotation.set(0, view.current.shown, 0)
    g.position.set(x, 0, 0)
    if (!pose) {
      g.visible = false
      visible.current = false
      return
    }
    g.visible = true
    visible.current = true
    fillLiveFromPose(pose, live)

    chestBot.copy(live.pelvis).lerp(live.chest, 0.17)
    chestTop.copy(live.chest).add(new THREE.Vector3(0, 0.16, 0))
    neckTop.copy(live.neck).add(new THREE.Vector3(0, 0.1, 0))
    hatC.copy(live.head).add(new THREE.Vector3(0, 0.075, -0.012))
    noseC.copy(live.head).add(new THREE.Vector3(0, 0.008, 0.108))

    rUpperShirt.copy(live.rs).lerp(live.re, 0.35)
    rUpperSkin.copy(live.rs).lerp(live.re, 0.2)
    lUpperShirt.copy(live.ls).lerp(live.le, 0.35)
    lUpperSkin.copy(live.ls).lerp(live.le, 0.2)
    rHand.copy(live.rw).add(_tmp.copy(live.rw).sub(live.re).normalize().multiplyScalar(0.095))
    lHand.copy(live.lw).add(_tmp.copy(live.lw).sub(live.le).normalize().multiplyScalar(0.095))

    rThigh.copy(live.rh).lerp(live.rk, 0.55)
    rThighSkin.copy(live.rh).lerp(live.rk, 0.44)
    rShinAccent.copy(live.rk).lerp(live.ra, 0.8)
    lThigh.copy(live.lh).lerp(live.lk, 0.55)
    lThighSkin.copy(live.lh).lerp(live.lk, 0.44)
    lShinAccent.copy(live.lk).lerp(live.la, 0.8)
    footCR.copy(live.ra).add(new THREE.Vector3(0, -0.045, 0.055))
    footCL.copy(live.la).add(new THREE.Vector3(0, -0.045, 0.055))

    // Vision grip→tip along dominant forearm, slight outboard.
    const wr = racketOnRight ? live.rw : live.lw
    const el = racketOnRight ? live.re : live.le
    _tmp.copy(wr).sub(el)
    if (_tmp.lengthSq() < 1e-8) _tmp.set(0, 0, 1)
    else _tmp.normalize()
    racketGripA.copy(wr).addScaledVector(_tmp, -0.02)
    racketGripB.copy(wr).addScaledVector(_tmp, 0.13)
    racketBlade.copy(wr).addScaledVector(_tmp, 0.32)
  })

  return (
    <group ref={group}>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.62, 48]} />
        <meshBasicMaterial color={c.floor} transparent opacity={0.22} />
      </mesh>

      <LimbSeg a={chestBot} b={chestTop} r1={0.155} r2={0.235} color={c.shirt} depthRatio={0.61} />
      <LimbSeg a={live.ls} b={live.rs} r1={0.078} r2={0.078} color={c.shirt} />
      <LimbSeg a={live.neck} b={neckTop} r1={0.057} r2={0.052} color={c.skin} />
      <Ellipsoid center={live.head} radii={_headR} color={c.skin} />
      <Ellipsoid center={hatC} radii={_hatR} color={c.shirt} />
      <Ellipsoid center={noseC} radii={_noseR} color={c.skin} />

      <LimbSeg a={live.rs} b={rUpperShirt} r1={0.089} r2={0.078} color={c.shirt} />
      <LimbSeg a={rUpperSkin} b={live.re} r1={0.075} r2={0.057} color={c.skin} />
      <LimbSeg a={live.re} b={live.rw} r1={0.065} r2={0.038} color={c.skin} />
      <LimbSeg a={live.rw} b={rHand} r1={0.04} r2={0.027} color={c.accent} depthRatio={0.65} />

      <LimbSeg a={live.ls} b={lUpperShirt} r1={0.089} r2={0.078} color={c.shirt} />
      <LimbSeg a={lUpperSkin} b={live.le} r1={0.075} r2={0.057} color={c.skin} />
      <LimbSeg a={live.le} b={live.lw} r1={0.065} r2={0.038} color={c.skin} />
      <LimbSeg a={live.lw} b={lHand} r1={0.04} r2={0.027} color={c.accent} depthRatio={0.65} />

      <LimbSeg a={live.rh} b={rThigh} r1={0.122} r2={0.097} color={c.shorts} />
      <LimbSeg a={rThighSkin} b={live.rk} r1={0.088} r2={0.068} color={c.skin} />
      <LimbSeg a={live.rk} b={live.ra} r1={0.076} r2={0.043} color={c.skin} />
      <LimbSeg a={rShinAccent} b={live.ra} r1={0.046} r2={0.045} color={c.accent} />
      <Ellipsoid center={footCR} radii={_footR} color={c.accent} />

      <LimbSeg a={live.lh} b={lThigh} r1={0.122} r2={0.097} color={c.shorts} />
      <LimbSeg a={lThighSkin} b={live.lk} r1={0.088} r2={0.068} color={c.skin} />
      <LimbSeg a={live.lk} b={live.la} r1={0.076} r2={0.043} color={c.skin} />
      <LimbSeg a={lShinAccent} b={live.la} r1={0.046} r2={0.045} color={c.accent} />
      <Ellipsoid center={footCL} radii={_footR} color={c.accent} />

      <LimbSeg a={racketGripA} b={racketGripB} r1={0.019} r2={0.021} color={c.accent} />
      <Ellipsoid center={racketBlade} radii={_bladeR} color={c.shirt} />
    </group>
  )
}

function Driver({
  clock,
  view,
  onEnd,
  onPlayTime,
  ownKick,
}: {
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  onEnd: () => void
  onPlayTime?: (t: number, playing: boolean) => void
  ownKick: boolean
}) {
  const invalidate = useThree((s) => s.invalidate)
  const lastEmit = useRef(-1)
  useEffect(() => subscribeFigureKick(view.current, invalidate), [view, invalidate])
  useFrame((_, delta) => {
    const v = view.current
    if (!ownKick) return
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
    if (c.playing || v.shown !== v.target) v.kick?.()
  })
  return null
}

function CameraRig() {
  const { camera, size } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / Math.max(size.height, 1)
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const dist = Math.max((FIGURE_H * 1.2) / 2 / half, 2.6 / 2 / (half * aspect))
    cam.position.set(0, FIGURE_H * 0.55, dist)
    cam.lookAt(0, FIGURE_H * 0.48, 0)
    cam.updateProjectionMatrix()
  }, [camera, size])
  return null
}

type Props = {
  view: MutableRefObject<FigureView>
  style?: StyleProp<ViewStyle>
  onPlayTime?: (t: number, playing: boolean) => void
  externalClock?: boolean
  playT?: number
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  idealPoseFrames?: PoseFrameRow[]
  idealImpactFrame?: number | null
  idealFps?: number | null
  idealStrokeOverride?: Partial<StrokeWindow> | null
  playerContactAt?: number
  idealContactAt?: number
  children?: ReactNode
  testID?: string
}

/**
 * Vision-grade capsule athlete for Compare — motion truth without GLB IK fights.
 */
export function Smart3DPrimitiveBody({
  view,
  style,
  onPlayTime,
  externalClock = false,
  playT = 0,
  poseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  idealPoseFrames,
  idealImpactFrame = null,
  idealFps = null,
  idealStrokeOverride = null,
  playerContactAt = 0.65,
  idealContactAt = 0.65,
  children,
  testID,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const clock = useRef<Clock>({ t: 0, playing: false })
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(0)
  const width = useRef(1)
  const scrubW = useRef(1)
  const onPlayTimeRef = useRef(onPlayTime)
  onPlayTimeRef.current = onPlayTime

  if (externalClock) {
    clock.current.t = playT
    clock.current.playing = false
  }
  useEffect(() => {
    if (!externalClock) return
    view.current.kick?.()
  }, [externalClock, playT, view])

  const mapIdeal = useMemo(
    () => (playerT: number) =>
      warpPlayTime(playerT, { contactAt: playerContactAt }, { contactAt: idealContactAt }),
    [playerContactAt, idealContactAt]
  )

  const loading = ready < 2
  const hasYou = Boolean(poseFrames?.length)
  const hasIdeal = Boolean(idealPoseFrames?.length)

  const scrubTo = (xPos: number) => {
    const w = scrubW.current || 1
    clock.current.t = Math.max(0, Math.min(1, xPos / w))
    clock.current.playing = false
    setPlaying(false)
    onPlayTimeRef.current?.(clock.current.t, false)
    view.current.kick?.()
  }

  const togglePlay = () => {
    const c = clock.current
    if (c.t >= 1) c.t = 0
    c.playing = !c.playing
    setPlaying(c.playing)
    onPlayTimeRef.current?.(c.t, c.playing)
    view.current.kick?.()
  }

  const turn = (dir: -1 | 1) => {
    view.current.target += dir * STEP
    view.current.kick?.()
  }

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_, g) => {
          view.current.target += (g.dx / Math.max(width.current, 1)) * 0.01
          view.current.kick?.()
        },
      }),
    [view]
  )

  return (
    <View style={[styles.wrap, style]} testID={testID}>
      <View
        style={styles.canvasBox}
        onLayout={(e) => {
          width.current = e.nativeEvent.layout.width
        }}
        {...pan.panHandlers}
      >
        <Canvas
          style={styles.canvas}
          frameloop="demand"
          gl={{ antialias: true }}
          onCreated={({ gl }) => {
            gl.setClearColor(BG)
          }}
        >
          <ambientLight intensity={0.75} />
          <directionalLight position={[2.5, 4.2, 3]} intensity={1.25} />
          <directionalLight position={[-2.2, 2.2, -1.2]} intensity={0.4} color="#9EC8FF" />
          <CameraRig />
          <Driver
            clock={clock}
            view={view}
            ownKick={!externalClock}
            onEnd={() => setPlaying(false)}
            onPlayTime={
              externalClock ? undefined : (tt, isPlaying) => onPlayTimeRef.current?.(tt, isPlaying)
            }
          />
          <Suspense fallback={null}>
            {hasIdeal ? (
              <PrimitiveFigure
                x={-SIDE_X}
                silver
                clock={clock}
                view={view}
                mapTime={mapIdeal}
                poseFrames={idealPoseFrames}
                impactFrame={idealImpactFrame}
                fps={idealFps ?? fps}
                racketSide={racketSide}
                strokeOverride={idealStrokeOverride}
                landmarkMirrorX={false}
                poseFlipY180
                onReady={() => setReady((n) => n + 1)}
              />
            ) : (
              <ReadyBump onReady={() => setReady((n) => n + 1)} />
            )}
            {hasYou ? (
              <PrimitiveFigure
                x={SIDE_X}
                silver={false}
                clock={clock}
                view={view}
                poseFrames={poseFrames}
                impactFrame={impactFrame}
                fps={fps}
                racketSide={racketSide}
                strokeOverride={strokeOverride}
                landmarkMirrorX
                poseFlipY180={false}
                onReady={() => setReady((n) => n + 1)}
              />
            ) : (
              <ReadyBump onReady={() => setReady((n) => n + 1)} />
            )}
          </Suspense>
        </Canvas>
        {loading ? (
          <View pointerEvents="none" style={styles.center}>
            <ActivityIndicator size="small" color="#7AECFF" />
          </View>
        ) : null}
        {children}
      </View>
      {externalClock ? null : (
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
          >
            <View style={styles.scrubTrack}>
              <View
                style={[styles.scrubFill, { width: `${Math.round(clock.current.t * 100)}%` as `${number}%` }]}
              />
            </View>
            <Text allowFontScaling={false} style={[styles.scrubLabel, { fontFamily: theme.mediumFont }]}>
              {t('analysis.smart3dMotionPrimitive')}
            </Text>
          </View>
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" onPress={() => turn(-1)} style={styles.ctrl}>
              <MaterialCommunityIcons name="rotate-left" size={22} color={UI.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={togglePlay}
              disabled={loading || (!hasYou && !hasIdeal)}
              style={[styles.ctrl, styles.play, (loading || (!hasYou && !hasIdeal)) && styles.ctrlOff]}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#FFFFFF" />
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => turn(1)} style={styles.ctrl}>
              <MaterialCommunityIcons name="rotate-right" size={22} color={UI.text} />
            </Pressable>
          </View>
        </>
      )}
    </View>
  )
}

function ReadyBump({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady()
  }, [onReady])
  return null
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  canvasBox: { height: 340, overflow: 'hidden', backgroundColor: BG, borderRadius: 16 },
  canvas: { flex: 1 },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubWrap: { paddingHorizontal: 8, gap: 4 },
  scrubTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(122, 236, 255, 0.18)',
    overflow: 'hidden',
  },
  scrubFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: 'rgba(0, 72, 255, 0.85)',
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
