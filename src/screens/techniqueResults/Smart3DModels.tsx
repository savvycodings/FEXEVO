import { Component, Suspense, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'
import { sampleTrack, type MotionTrack } from './smart3dMotion'

// Fiber's bundled dev reconciler logs render timings with performance.clearMeasures,
// which React Native's performance object does not have.
if (typeof performance !== 'undefined' && typeof performance.clearMeasures !== 'function') {
  ;(performance as { clearMeasures?: () => void }).clearMeasures = () => {}
}
// GLTFLoader sniffs navigator.userAgent for Safari/Firefox; React Native leaves it unset.
if (typeof navigator !== 'undefined' && typeof navigator.userAgent !== 'string') {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

const MODELS = {
  male: {
    ideal: require('../../../assets/smart3d/models/ideal-male.glb'),
    player: require('../../../assets/smart3d/models/player-male.glb'),
  },
  female: {
    ideal: require('../../../assets/smart3d/models/ideal-female.glb'),
    player: require('../../../assets/smart3d/models/player-female.glb'),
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
const REST = { yaw: 0, tilt: 0, drop: 0 }

type Clock = { t: number; playing: boolean }

function Figure({
  asset,
  x,
  ghost,
  track,
  clock,
  view,
  onReady,
}: {
  asset: number
  x: number
  ghost: boolean
  track: MotionTrack | null
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  onReady: () => void
}) {
  // Bundled module ids resolve through expo-asset in fiber's native loader polyfill.
  const gltf = useLoader(GLTFLoader, asset as unknown as string)
  const model = useMemo(() => {
    const root = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const scale = FIGURE_H / Math.max(size.y, 1e-3)
    root.scale.setScalar(scale)
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.Material).clone()
      if (ghost) {
        material.transparent = true
        material.opacity = 0.55
        material.depthWrite = false
      }
      mesh.material = material
      mesh.renderOrder = ghost ? 2 : 1
    })
    return root
  }, [gltf, ghost])
  const group = useRef<THREE.Group>(null)

  useEffect(() => {
    onReady()
  }, [model])

  useFrame(() => {
    const g = group.current
    if (!g) return
    const pose = track ? sampleTrack(track, clock.current.t) : REST
    g.rotation.set(0, view.current.shown + pose.yaw, pose.tilt)
    g.position.set(x, -pose.drop * FIGURE_H, 0)
  })

  return (
    <group ref={group}>
      <primitive object={model} />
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
function Driver({ clock, view, onEnd }: { clock: MutableRefObject<Clock>; view: MutableRefObject<FigureView>; onEnd: () => void }) {
  const invalidate = useThree((s) => s.invalidate)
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
  view: MutableRefObject<FigureView>
  style?: StyleProp<ViewStyle>
  /** Grow to the parent's height instead of the canvas style's. */
  fill?: boolean
  /** Hide the built-in rotate / play row (parent chrome owns playback). */
  hideControls?: boolean
  /** Drawn over the canvas (labels, view presets). */
  children?: ReactNode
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
  view,
  style,
  fill = false,
  hideControls = false,
  children,
  testID,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const clock = useRef<Clock>({ t: 0, playing: false })
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(0)
  const width = useRef(1)
  const grant = useRef(0)
  const models = MODELS[gender]
  const side = arrangement === 'side'

  useEffect(() => {
    setReady(0)
  }, [gender])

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

  const togglePlay = () => {
    const c = clock.current
    if (c.playing) {
      c.playing = false
      setPlaying(false)
      return
    }
    if (c.t >= 1) c.t = 0
    c.playing = true
    setPlaying(true)
    view.current.kick?.()
  }

  const turn = (dir: 1 | -1) => {
    view.current.target += dir * STEP
    view.current.kick?.()
  }

  const loading = ready < 2
  const span = side ? SIDE_X * 2 + FIGURE_W : FIGURE_W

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
              onEnd={() => setPlaying(false)}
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
                track={idealTrack}
                clock={clock}
                view={view}
                onReady={() => setReady((n) => n + 1)}
              />
              <Figure
                asset={models.player}
                x={side ? SIDE_X : 0}
                ghost={!side}
                track={playerTrack}
                clock={clock}
                view={view}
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
