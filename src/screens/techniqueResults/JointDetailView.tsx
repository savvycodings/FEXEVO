import { useContext, useEffect, useRef, useState } from 'react'
import { BackHandler, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullscreenSafeArea } from '../../components/FullscreenSafeArea'
import { ResizeMode, Video } from 'expo-av'
import { useTranslation } from 'react-i18next'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { LinearGradient } from 'expo-linear-gradient'
import { ThemeContext } from '../../context'
import { ResultSectionPill } from '../../components/ResultSectionPill'
import { CARD_GLOW, SELECTED_GLOW, UI } from '../../components/ui'
import type { DetailJoint, JointReading } from '../../lib/jointsApi'
import { BodyPartIcon } from './BodyPartRail'
import type { SegmentTiming } from '../../lib/kineticChain'
import type { HologramKeypoints, HologramOrbitFrame } from '../../lib/hologramJob'
import { ChainLegend, KineticChainTimingView, TimingCard } from './KineticChainTiming'
import { orbitFraction, type OrbitPreset } from './orbitPresets'

type Layer = 'player' | 'pro' | 'overlay'
type ViewPreset = OrbitPreset

export type OrbitClip = {
  image: string | null
  video: string | null
  durationMs: number | null
  frameCount: number | null
  frames: HologramOrbitFrame[] | null
  keypoints: HologramKeypoints | null
}

type Props = {
  joint: DetailJoint
  reading: JointReading | null
  shotLabel: string | null
  hologramImage: string | null
  /**
   * Holographic close-up for this body part (from the 3×3 Nano Banana board).
   * Falls back to the placeholder when the grid cell is not ready yet.
   */
  partImage?: string | null
  /**
   * When set, zooms the full hologram onto this joint (sharp on phones vs pre-cropped cells).
   */
  partFocus?: { x: number; y: number } | null
  /** Scale applied with `partFocus` (≈1.9 racket … ≈2.9 wrist — not a soft 4× blow-up). */
  partFocusZoom?: number
  /** Ideal Form hologram, shown beside the player's on the Ideal Form tab. */
  proHologramImage?: string | null
  /** Ideal Form close-up for this body part when the Ideal Form board was sliced. */
  proPartImage?: string | null
  proPartFocus?: { x: number; y: number } | null
  proPartFocusZoom?: number
  /** Orbit clips, so View 1 / 2 / 3 seek the turn instead of doing nothing. */
  playerOrbit?: OrbitClip | null
  proOrbit?: OrbitClip | null
  /** Camera the shot was filmed from, so View 2 / 3 land on those sides of the turn. */
  viewId?: string | null
  /** Open on the same Smart 3D layer the person was looking at (Player / Ideal Form / Overlay). */
  initialLayer?: Layer
  /** Kinetic chain timing from the player's pose, for the Ideal Form tab. */
  timing?: SegmentTiming[] | null
  /** Back to the full-body stage ("3D View" goes there too). */
  onClose: () => void
}

/** Your Shot (Figma blue). */
const YOU = '#5B6CFF'
/** Ideal Form — white to match the hologram figure (was mint green). */
const PRO = '#FFFFFF'
/** Off-target values and the degrees called out in a warning. */
const BAD = '#E5482B'
const GOOD = '#7BE495'
const DIFF = '#F2B33D'
/** Stand-in close-up until the joint renders exist. */
const PLACEHOLDER = require('../../../assets/smart3d/joint-placeholder.jpg')
const BODY = require('../../../assets/smart3d/body.webp')
const VIEW_ICONS: Record<ViewPreset, keyof typeof MaterialCommunityIcons.glyphMap> = {
  view: 'cube-outline',
  front: 'account-outline',
  side: 'head-outline',
}
const MAX_ZOOM = 4
const MESSAGE = {
  good: { colors: ['#06291E', '#0B3A2A'], border: '#1E9E6A', icon: 'checkmark', iconColor: '#34C759' },
  bad: { colors: ['#2A0B10', '#4A1408'], border: '#7A2A1A', icon: 'warning', iconColor: '#E5482B' },
  info: { colors: ['#071A3F', '#0A1550'], border: '#1F3FC0', icon: 'information-circle-outline', iconColor: UI.accent },
} as const

/** Message with the degrees picked out in red, as in the design. */
function Highlighted({ text, mark, style }: { text: string; mark: string | null; style: object }) {
  const at = mark ? text.indexOf(mark) : -1
  if (!mark || at < 0) return <Text style={style}>{text}</Text>
  return (
    <Text style={style}>
      {text.slice(0, at)}
      <Text style={{ color: BAD }}>{mark}</Text>
      {text.slice(at + mark.length)}
    </Text>
  )
}

function ViewPresets({
  value,
  onChange,
  row = false,
}: {
  value: ViewPreset
  onChange: (v: ViewPreset) => void
  /** Horizontal row under the image (Ideal Form); default stacks for Overlay. */
  row?: boolean
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  return (
    <View style={[styles.presets, row ? styles.presetsRow : null]}>
      {(Object.keys(VIEW_ICONS) as ViewPreset[]).map((id) => {
        const on = id === value
        return (
          <Pressable
            key={id}
            testID={`joint-view-${id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(id)}
            style={[styles.preset, row ? styles.presetRowItem : null, on && styles.presetOn]}
          >
            <MaterialCommunityIcons name={VIEW_ICONS[id]} size={row ? 18 : 22} color={UI.text} />
            <Text allowFontScaling={false} style={[styles.presetLabel, { fontFamily: theme.regularFont }]}>
              {t(`analysis.smart3dViews.${id}`)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function ControlButton({
  icon,
  label,
  on,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  on?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={[styles.control, on && styles.presetOn]}
    >
      <Ionicons name={icon} size={22} color={UI.text} />
    </Pressable>
  )
}

/**
 * Joint close-up. Prefer the full-body hologram + `focus`/`focusZoom` (sharp on phones);
 * fall back to a pre-cropped part cell / placeholder when keypoints are missing.
 */
function JointStage({
  tag,
  controls,
  imageUri,
  focus = null,
  focusZoom = 2.5,
  onFullscreen,
}: {
  tag: string | null
  controls: boolean
  imageUri?: string | null
  focus?: { x: number; y: number } | null
  focusZoom?: number
  onFullscreen: () => void
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const [layout, setLayout] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState(focus ? focusZoom : 1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [moving, setMoving] = useState(false)
  const start = useRef({ x: 0, y: 0 })
  const offsetRef = useRef(offset)
  offsetRef.current = offset
  const movingRef = useRef(moving)
  movingRef.current = moving
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => movingRef.current,
      onMoveShouldSetPanResponder: () => movingRef.current,
      onPanResponderGrant: () => {
        start.current = offsetRef.current
      },
      onPanResponderMove: (_, g) => setOffset({ x: start.current.x + g.dx, y: start.current.y + g.dy }),
    })
  ).current

  useEffect(() => {
    if (controls) return
    setZoom(focus ? focusZoom : 1)
    setOffset({ x: 0, y: 0 })
    setMoving(false)
  }, [controls, focus?.x, focus?.y, focusZoom])

  const focusTx = focus && layout.w > 0 ? (0.5 - focus.x) * layout.w : 0
  const focusTy = focus && layout.h > 0 ? (0.5 - focus.y) * layout.h : 0

  return (
    <View
      testID="joint-stage"
      style={[styles.stage, styles.stageSquare, controls && styles.stageTall]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        if (width !== layout.w || height !== layout.h) setLayout({ w: width, h: height })
      }}
    >
      <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} {...pan.panHandlers}>
        <Image
          source={imageUri ? { uri: imageUri } : PLACEHOLDER}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={imageUri ?? 'joint-placeholder'}
          style={[
            styles.fill,
            {
              transform: [
                { translateX: focusTx },
                { translateY: focusTy },
                { scale: zoom },
                { translateX: offset.x },
                { translateY: offset.y },
              ],
            },
          ]}
        />
      </View>
      {tag && !controls ? (
        <View pointerEvents="none" style={styles.tag}>
          <Text allowFontScaling={false} style={[styles.tagText, { fontFamily: theme.mediumFont }]}>
            {tag}
          </Text>
        </View>
      ) : null}
      {controls ? (
        <>
          <View style={styles.controlColumn}>
            <ControlButton
              icon="refresh"
              label={t('analysis.smart3dControls.reset')}
              onPress={() => {
                setZoom(focus ? focusZoom : 1)
                setOffset({ x: 0, y: 0 })
              }}
            />
            <ControlButton
              icon="add-circle-outline"
              label={t('analysis.smart3dControls.zoomIn')}
              onPress={() => setZoom((z) => Math.min(MAX_ZOOM, z + 0.25))}
            />
            <ControlButton
              icon="remove-circle-outline"
              label={t('analysis.smart3dControls.zoomOut')}
              onPress={() => setZoom((z) => Math.max(focus ? focusZoom : 1, z - 0.25))}
            />
            <ControlButton
              icon="move"
              label={t('analysis.smart3dControls.move')}
              on={moving}
              onPress={() => setMoving((m) => !m)}
            />
          </View>
        </>
      ) : null}
      <Pressable
        testID="joint-fullscreen"
        accessibilityRole="button"
        accessibilityLabel={t('analysis.fullscreen')}
        hitSlop={8}
        onPress={onFullscreen}
        style={styles.fullscreenBtn}
      >
        <MaterialCommunityIcons name="arrow-expand-all" size={16} color={UI.text} />
      </Pressable>
    </View>
  )
}

/** Paused orbit frame. Seeking is what View 1 / 2 / 3 actually do. */
function HeldOrbit({ uri, fraction, durationMs }: { uri: string; fraction: number; durationMs: number | null }) {
  const ref = useRef<Video>(null)
  const seek = () => {
    const length = durationMs && durationMs > 0 ? durationMs : 4000
    void ref.current?.setStatusAsync({
      shouldPlay: false,
      positionMillis: Math.round(length * fraction),
      seekMillisToleranceBefore: 0,
      seekMillisToleranceAfter: 0,
    })
  }
  useEffect(() => {
    seek()
  }, [fraction, durationMs, uri])
  return (
    <Video
      ref={ref}
      source={{ uri }}
      style={styles.fill}
      resizeMode={ResizeMode.COVER}
      isMuted
      onLoad={seek}
      onReadyForDisplay={seek}
    />
  )
}

function ClipPicture({ clip, fraction }: { clip: OrbitClip | null | undefined; fraction: number }) {
  // Prefer the holographic orbit video; otherwise the Nano Banana still — never the stock body art.
  if (clip?.video) return <HeldOrbit uri={clip.video} fraction={fraction} durationMs={clip.durationMs} />
  if (clip?.image) return <Image source={{ uri: clip.image }} contentFit="cover" style={styles.fill} />
  return <Image source={BODY} contentFit="cover" style={styles.fill} />
}

/**
 * Joint Ideal Form: side-by-side holographics (Your Shot left, Ideal Form right).
 * View 1/2/3 are allowed here (joint only) so both figures share an angle —
 * full-body Smart 3D still keeps Views on Overlay only.
 */
function ChainStage({
  player,
  pro,
  viewId,
  expanded = false,
  onFullscreen,
}: {
  player: OrbitClip | null
  pro: OrbitClip | null
  viewId: string | null
  expanded?: boolean
  onFullscreen: () => void
}) {
  const { t } = useTranslation()
  const [preset, setPreset] = useState<ViewPreset>('view')
  const fraction = orbitFraction(preset, viewId)
  return (
    <View testID="chain-stage" style={styles.chainWrap}>
      <View style={[styles.stage, expanded ? styles.stageFill : styles.stageTall]}>
        <View style={styles.pair}>
          <View style={styles.pairHalf}>
            <ClipPicture clip={player} fraction={fraction} />
          </View>
          <View style={styles.pairHalf}>
            <ClipPicture clip={pro} fraction={fraction} />
          </View>
        </View>
        {expanded ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('analysis.fullscreen')}
            hitSlop={8}
            onPress={onFullscreen}
            style={styles.fullscreenBtn}
          >
            <MaterialCommunityIcons name="arrow-expand-all" size={16} color={UI.text} />
          </Pressable>
        )}
      </View>
      <View style={styles.presetBelow}>
        <ViewPresets value={preset} onChange={setPreset} row />
      </View>
    </View>
  )
}

/** Overlay: dual holographics at View 1 / 2 / 3 — no MediaPipe points. */
function OverlayStage({
  player,
  pro,
  viewId,
  expanded = false,
  onFullscreen,
}: {
  player: OrbitClip | null
  pro: OrbitClip | null
  viewId: string | null
  expanded?: boolean
  onFullscreen: () => void
}) {
  const { t } = useTranslation()
  const [preset, setPreset] = useState<ViewPreset>('view')
  const fraction = orbitFraction(preset, viewId)
  return (
    <View testID="joint-overlay" style={[styles.stage, expanded ? styles.stageFill : styles.stageTall]}>
      <ClipPicture clip={player} fraction={fraction} />
      {pro?.video || pro?.image ? (
        <View pointerEvents="none" style={[styles.fill, { opacity: 0.48 }]}>
          <ClipPicture clip={pro} fraction={fraction} />
        </View>
      ) : null}
      <View style={styles.presetColumnRight}>
        <ViewPresets value={preset} onChange={setPreset} />
      </View>
      {expanded ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('analysis.fullscreen')}
          hitSlop={8}
          onPress={onFullscreen}
          style={styles.fullscreenBtn}
        >
          <MaterialCommunityIcons name="arrow-expand-all" size={16} color={UI.text} />
        </Pressable>
      )}
    </View>
  )
}

export function JointDetailView({
  joint,
  reading,
  shotLabel,
  hologramImage,
  partImage = null,
  partFocus = null,
  partFocusZoom = 2.5,
  proHologramImage = null,
  proPartImage = null,
  proPartFocus = null,
  proPartFocusZoom = 2.5,
  playerOrbit = null,
  proOrbit = null,
  viewId = null,
  initialLayer = 'player',
  timing = null,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const insets = useSafeAreaInsets()
  const [layer, setLayer] = useState<Layer>(initialLayer)
  const [fullscreen, setFullscreen] = useState(false)
  const [chainOpen, setChainOpen] = useState(false)

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (fullscreen) setFullscreen(false)
      else if (chainOpen) setChainOpen(false)
      else onClose()
      return true
    })
    return () => sub.remove()
  }, [onClose, chainOpen, fullscreen])

  if (chainOpen) return <KineticChainTimingView timing={timing} onClose={() => setChainOpen(false)} />

  const jointName = t(`analysis.jointName.${joint}`)
  const title = layer === 'pro' ? t('analysis.kineticChain') : t('analysis.jointAngleTitle', { joint: jointName })
  const good = reading?.status === 'good'
  const highPriority = reading?.status === 'bad'
  /** Ideal Form exists when its library clip is on the phone or the joint has an ideal angle. */
  const hasProRef = Boolean(proHologramImage || proOrbit?.image || proOrbit?.video || reading?.pro != null)
  /** No Ideal Form to compare against: say so plainly, not as a warning. */
  const tone: 'good' | 'bad' | 'info' = good ? 'good' : reading?.messageKey ? 'bad' : 'info'
  const deg = reading?.deltaDeg != null ? Math.abs(Math.round(reading.deltaDeg)) : null
  const message =
    reading?.messageKey != null
      ? t(`analysis.${reading.messageKey}`, { deg: deg ?? 0 })
      : reading?.you != null && reading?.pro == null && !hasProRef
        ? t('analysis.jointNoPro')
        : null
  const you = reading?.you != null ? `${Math.round(reading.you)}°` : null
  const ideal = reading?.pro != null ? `${Math.round(reading.pro)}°` : null
  const diff =
    reading?.deltaDeg != null
      ? reading.deltaDeg
      : reading?.you != null && reading.pro != null
        ? reading.you - reading.pro
        : null
  const tabs = [
    { id: 'player' as const, label: t('analysis.smart3dPlayer') },
    { id: 'pro' as const, label: t('analysis.proReference') },
    { id: 'overlay' as const, label: t('analysis.smart3dOverlay') },
  ]

  return (
    <ScrollView
      testID="joint-detail"
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: 96 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <ResultSectionPill tabs={tabs} value={layer} onChange={setLayer} />

      <View style={styles.header}>
        <View style={[styles.badge, SELECTED_GLOW]}>
          {layer === 'pro' ? (
            <MaterialCommunityIcons name="link-variant" size={30} color={UI.text} />
          ) : (
            <BodyPartIcon id={joint} size={30} severity={highPriority ? 'high' : null} />
          )}
        </View>
        <View style={styles.headerText}>
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.title, { fontFamily: theme.regularFont }]}>
            {title}
          </Text>
          <Text allowFontScaling={false} style={[styles.subtitle, { fontFamily: theme.regularFont }]}>
            {shotLabel ? `${shotLabel} | ` : ''}
            {t('analysis.contactPhase')}
          </Text>
          {highPriority ? (
            <View testID="joint-high-priority" style={styles.priority}>
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.priorityText, { fontFamily: theme.regularFont }]}>
                {t('analysis.mistakeHighPriority')}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable testID="joint-view3d" accessibilityRole="button" onPress={onClose} style={[styles.view3d, CARD_GLOW]}>
          <MaterialCommunityIcons name="cube-outline" size={22} color={UI.text} />
          <Text allowFontScaling={false} style={[styles.view3dLabel, { fontFamily: theme.regularFont }]}>
            {t('analysis.view3d')}
          </Text>
        </Pressable>
      </View>

      {layer === 'pro' ? (
        <>
          <ChainLegend />
          <ChainStage
            player={playerOrbit ?? { image: hologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
            pro={proOrbit ?? { image: proHologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
            viewId={viewId}
            onFullscreen={() => setFullscreen(true)}
          />
          <TimingCard timing={timing} onPress={() => setChainOpen(true)} />
        </>
      ) : (
        <>
          <View style={styles.legendRow}>
            {[
              { color: YOU, label: t('analysis.yourMovement') },
              { color: PRO, label: t('analysis.proReference') },
            ].map((item) => (
              <View key={item.label} style={styles.legend}>
                <View style={[styles.dot, { backgroundColor: item.color }]} />
                <Text allowFontScaling={false} style={[styles.legendLabel, { fontFamily: theme.regularFont }]}>
                  {item.label}
                </Text>
              </View>
            ))}
          </View>

          {layer === 'overlay' ? (
            <OverlayStage
              player={playerOrbit ?? { image: hologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
              pro={proOrbit ?? { image: proHologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
              viewId={viewId}
              onFullscreen={() => setFullscreen(true)}
            />
          ) : (
            <JointStage
              tag={you}
              controls={false}
              imageUri={partImage ?? hologramImage}
              focus={layer === 'player' ? partFocus : proPartFocus}
              focusZoom={layer === 'player' ? partFocusZoom : proPartFocusZoom}
              onFullscreen={() => setFullscreen(true)}
            />
          )}

          <View testID="joint-metrics" style={[styles.metricCard, CARD_GLOW]}>
            <View style={styles.badgeSmall}>
              <BodyPartIcon id={joint} size={26} severity={highPriority ? 'high' : null} />
            </View>
            <View style={styles.metricCol}>
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.metricLabel, { fontFamily: theme.regularFont }]}>
                {t('analysis.jointAngleTitle', { joint: jointName })}
              </Text>
              <Text allowFontScaling={false} style={[styles.metricValue, { color: good ? GOOD : BAD, fontFamily: theme.semiBoldFont }]}>
                {you ?? '—'}
              </Text>
              <Text allowFontScaling={false} style={[styles.metricSub, { color: good ? GOOD : BAD, fontFamily: theme.regularFont }]}>
                {t('analysis.yourAngle')}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricCol}>
              <Text allowFontScaling={false} style={[styles.metricValue, { color: GOOD, fontFamily: theme.semiBoldFont }]}>
                {ideal ?? '—'}
              </Text>
              <Text allowFontScaling={false} style={[styles.metricSub, { color: GOOD, fontFamily: theme.regularFont }]}>
                {t('analysis.idealRange')}
              </Text>
            </View>
            {layer === 'overlay' ? (
              <>
                <View style={styles.metricDivider} />
                <View style={styles.metricCol}>
                  <Text allowFontScaling={false} style={[styles.metricValue, { color: DIFF, fontFamily: theme.semiBoldFont }]}>
                    {diff != null ? `${diff > 0 ? '+' : ''}${Math.round(diff)}°` : '—'}
                  </Text>
                  <Text allowFontScaling={false} style={[styles.metricSub, { color: DIFF, fontFamily: theme.regularFont }]}>
                    {t('analysis.difference')}
                  </Text>
                </View>
              </>
            ) : null}
          </View>

          {message ? (
            <LinearGradient
              testID="joint-message"
              colors={MESSAGE[tone].colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.messageCard, { borderColor: MESSAGE[tone].border }]}
            >
              <View style={styles.messageIcon}>
                <Ionicons name={MESSAGE[tone].icon} size={20} color={MESSAGE[tone].iconColor} />
              </View>
              <Highlighted
                text={message}
                mark={tone === 'bad' && deg != null ? `${deg}°` : null}
                style={[styles.messageText, { fontFamily: theme.regularFont }]}
              />
            </LinearGradient>
          ) : null}
        </>
      )}

      <Modal visible={fullscreen} animationType="fade" onRequestClose={() => setFullscreen(false)} supportedOrientations={['portrait']}>
        <FullscreenSafeArea style={styles.fullscreen}>
          <View style={styles.fullBar}>
            <Pressable
              testID="joint-fullscreen-close"
              accessibilityRole="button"
              accessibilityLabel={t('analysis.back')}
              onPress={() => setFullscreen(false)}
              hitSlop={12}
              style={styles.fullBack}
            >
              <Ionicons name="chevron-back" size={26} color={UI.text} />
              <Text allowFontScaling={false} style={[styles.fullBackLabel, { fontFamily: theme.semiBoldFont }]}>
                {t('analysis.back')}
              </Text>
            </Pressable>
          </View>
          <View style={styles.fullStage}>
            {layer === 'pro' ? (
              <ChainStage
                player={playerOrbit ?? { image: hologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
                pro={proOrbit ?? { image: proHologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
                viewId={viewId}
                expanded
                onFullscreen={() => setFullscreen(false)}
              />
            ) : layer === 'overlay' ? (
              <OverlayStage
                player={playerOrbit ?? { image: hologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
                pro={proOrbit ?? { image: proHologramImage, video: null, durationMs: null, frameCount: null, frames: null, keypoints: null }}
                viewId={viewId}
                expanded
                onFullscreen={() => setFullscreen(false)}
              />
            ) : (
              <JointStage
                tag={null}
                controls
                imageUri={
                  layer === 'player' ? partImage ?? hologramImage : proPartImage ?? proHologramImage
                }
                focus={layer === 'player' ? partFocus : proPartFocus}
                focusZoom={layer === 'player' ? partFocusZoom : proPartFocusZoom}
                onFullscreen={() => setFullscreen(false)}
              />
            )}
          </View>
        </FullscreenSafeArea>
      </Modal>
    </ScrollView>
  )
}

const STAGE_BORDER = '#1F4BFF'

const styles = StyleSheet.create({
  /** absoluteFill alone leaves a bundled image at its natural size on web. */
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#5B6CFF',
    backgroundColor: UI.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  title: { color: UI.text, fontSize: 20 },
  subtitle: { color: UI.accent, fontSize: 13, marginTop: 2 },
  priority: {
    alignSelf: 'flex-start',
    marginTop: 6,
    borderRadius: UI.radiusPill,
    borderWidth: 1.5,
    borderColor: BAD,
    backgroundColor: 'rgba(229, 72, 43, 0.22)',
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  priorityText: { color: '#FF8A70', fontSize: 12 },
  view3d: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#5B6CFF',
    backgroundColor: '#1B2AA8',
  },
  view3dLabel: { color: UI.text, fontSize: 15 },
  legendRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  legendLabel: { color: UI.text, fontSize: 13 },
  stage: {
    width: '100%',
    minHeight: 280,
    aspectRatio: 3 / 4,
    borderRadius: UI.radiusCard,
    borderWidth: 2,
    borderColor: STAGE_BORDER,
    backgroundColor: '#000814',
    overflow: 'hidden',
  },
  /** Player joint close-up: hologram part cells are square. */
  stageSquare: { aspectRatio: 1, minHeight: 0 },
  stageTall: { minHeight: 360, aspectRatio: 3 / 4 },
  stageFill: { flex: 1, width: '100%', minHeight: 360, aspectRatio: undefined },
  tag: {
    position: 'absolute',
    // Inset from the expand control (top-right) so degrees stay on the photo.
    top: 14,
    right: 48,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: YOU,
    backgroundColor: 'rgba(8, 12, 48, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    zIndex: 2,
  },
  tagText: { color: YOU, fontSize: 20 },
  fullscreenBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.text,
    backgroundColor: 'rgba(0, 20, 53, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlColumn: { position: 'absolute', left: 12, top: 54, gap: 8 },
  control: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#5B6CFF',
    backgroundColor: 'rgba(5, 11, 40, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetColumnRight: { position: 'absolute', right: 10, top: 50 },
  chainWrap: { gap: 10 },
  presetBelow: { alignItems: 'center', justifyContent: 'center' },
  presets: { gap: 6 },
  presetsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  preset: {
    width: 62,
    height: 58,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#5B6CFF',
    backgroundColor: 'rgba(5, 11, 40, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  presetRowItem: { width: 72, height: 52 },
  presetOn: { borderColor: UI.text, backgroundColor: 'rgba(47, 107, 255, 0.45)' },
  presetLabel: { color: UI.text, fontSize: 12 },
  pair: { flex: 1, flexDirection: 'row' },
  pairFull: { paddingLeft: 0 },
  pairHalf: { flex: 1 },
  metricCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: UI.radiusCard,
    borderWidth: 2,
    borderColor: '#1F3FC0',
    backgroundColor: '#0A1550',
  },
  badgeSmall: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: '#5B6CFF',
    backgroundColor: UI.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricCol: { flex: 1, alignItems: 'center' },
  metricLabel: { color: UI.text, fontSize: 13 },
  metricValue: { fontSize: 32, lineHeight: 40 },
  metricSub: { fontSize: 12 },
  metricDivider: { width: 1.5, alignSelf: 'stretch', marginVertical: 8, backgroundColor: '#5B6CFF' },
  messageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  messageIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageText: { flex: 1, color: UI.text, fontSize: 12, lineHeight: 16 },
  fullscreen: { flex: 1, backgroundColor: '#000' },
  fullBar: { height: 52, justifyContent: 'center', paddingHorizontal: 8 },
  fullBack: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 16 },
  fullBackLabel: { color: UI.text, fontSize: 17 },
  fullStage: { flex: 1 },
  fullscreenClose: { position: 'absolute', top: 16, right: 16, zIndex: 2, padding: 6 },
  fullscreenImage: { width: '100%', flex: 1 },
})
