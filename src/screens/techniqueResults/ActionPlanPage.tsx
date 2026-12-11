import { useContext, useMemo, useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { useTranslation } from 'react-i18next'
import { LinearGradient } from 'expo-linear-gradient'
import { ResizeMode, Video } from 'expo-av'
import { ThemeContext } from '../../context'
import { CoachTabOrb } from '../../components/CoachCharacterAvatar'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'
import { useContactJoints, type ContactJoint, type JointReading } from '../../lib/jointsApi'
import { poseAngle, type PoseAngleJoint } from '../../lib/poseJointAngles'
import { nearestPoseByFrame, type PoseFrameRow } from '../../lib/techniquePose'
import { BodyPartGlyph } from './bodyPartGlyphs'
import type { BodyPartId } from './jointIcons'
import { dominantSide } from './movementTimeline'
import { actionPlanFixes, type PriorityFix } from './priorityFixes'
import { personFocusPoint } from './ViewAnglesPage'

/** Mild zoom so the person fills the thumb without a harsh centre crop. */
const PERSON_THUMB_ZOOM = 1.28
/** Default cover aspect (height/width) until Image onLoad reports the real size. */
const DEFAULT_ASPECT = 16 / 9

type Props = {
  shotLabel: string | null
  errors: string[]
  analysisId?: string | null
  /** Still of this shot (home card / Cloudinary), when available. */
  thumbUri?: string | null
  /** Uploaded video — shown paused in the thumb box when `thumbUri` is missing. */
  videoUri?: string | null
  /** Pose frames — fill missing /joints angles the same way Smart 3D does. */
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  onOpenFix: (id: BodyPartId) => void
  onSeeCorrectMovement: (firstId: BodyPartId) => void
}

const GOOD = '#11DF97'
const HIGH = '#E53C3C'
const MUTED = 'rgba(255,255,255,0.75)'

const ICON_CHEVRON = require('../../../assets/aicoach/analysis/action-plan/icon-chevron.svg')
const ICON_PLAY = require('../../../assets/aicoach/analysis/action-plan/icon-play.svg')
const ICON_ARROW = require('../../../assets/aicoach/analysis/action-plan/icon-arrow.svg')
const ICON_BULB = require('../../../assets/aicoach/analysis/action-plan/icon-coaching-bulb.png')

const TITLE_KEY: Record<BodyPartId, string> = {
  head: 'analysis.mistakeHead',
  shoulder: 'analysis.mistakeShoulder',
  elbow: 'analysis.mistakeElbow',
  wrist: 'analysis.mistakeWrist',
  torso: 'analysis.mistakeTorso',
  knee: 'analysis.mistakeKnee',
  feet: 'analysis.mistakeFoot',
  racket: 'analysis.mistakeRacket',
}

const BODY_KEY: Record<BodyPartId, string> = {
  head: 'analysis.mistakeHeadBody',
  shoulder: 'analysis.mistakeShoulderBody',
  elbow: 'analysis.mistakeElbowBody',
  wrist: 'analysis.mistakeWristBody',
  torso: 'analysis.mistakeTorsoBody',
  knee: 'analysis.mistakeKneeBody',
  feet: 'analysis.mistakeFootBody',
  racket: 'analysis.mistakeRacketBody',
}

const WHY_KEY: Record<BodyPartId, string> = {
  head: 'analysis.mistakeHeadWhy',
  shoulder: 'analysis.mistakeShoulderWhy',
  elbow: 'analysis.mistakeElbowWhy',
  wrist: 'analysis.mistakeWristWhy',
  torso: 'analysis.mistakeTorsoWhy',
  knee: 'analysis.mistakeKneeWhy',
  feet: 'analysis.mistakeFootWhy',
  racket: 'analysis.mistakeRacketWhy',
}

const SERVED_JOINT_FOR: Partial<Record<BodyPartId, ContactJoint>> = {
  shoulder: 'shoulder',
  elbow: 'elbow',
  wrist: 'wrist',
  torso: 'torso',
  knee: 'knee',
}

function metricParts(reading: JointReading | null) {
  const you = reading?.you != null ? Math.round(reading.you) : null
  const target =
    reading?.pro != null
      ? Math.round(reading.pro)
      : reading?.idealMin != null && reading?.idealMax != null
        ? Math.round((reading.idealMin + reading.idealMax) / 2)
        : null
  const diff =
    reading?.deltaDeg != null
      ? Math.round(reading.deltaDeg)
      : you != null && target != null
        ? you - target
        : null
  return { you, target, diff }
}

/**
 * Priority-card still: pans/zooms the contact still so the *person* (pose bbox) sits in frame.
 * Pose is already loaded for the analysis — only a few landmark averages + a GPU transform.
 */
function PriorityJointThumb({
  thumbUri,
  videoUri,
  focus,
}: {
  thumbUri?: string | null
  videoUri?: string | null
  focus: { x: number; y: number }
}) {
  const [box, setBox] = useState({ w: 0, h: 0 })
  /** height / width of the still (or video fallback). Wrong aspect put people in the corner. */
  const [aspect, setAspect] = useState(DEFAULT_ASPECT)
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout
    if (w <= 0 || h <= 0) return
    setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
  }
  const onStillLoad = (e: { nativeEvent: { source?: { width?: number; height?: number } } }) => {
    const w = e.nativeEvent.source?.width
    const h = e.nativeEvent.source?.height
    if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
      const next = h / w
      setAspect((prev) => (Math.abs(prev - next) < 0.01 ? prev : next))
    }
  }

  const zoom = PERSON_THUMB_ZOOM
  // Cover the thumb box with a panel matching the still's aspect, then pan to `focus`.
  const coverSide = Math.max(box.w, box.h)
  let panelW = 0
  let panelH = 0
  if (coverSide > 0 && box.w > 0 && box.h > 0) {
    // Smallest panel that still covers the box at this aspect (same idea as resizeMode cover).
    panelW = Math.max(box.w, box.h / aspect)
    panelH = panelW * aspect
    if (panelH < box.h) {
      panelH = box.h
      panelW = panelH / aspect
    }
  }
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
  const tx =
    box.w > 0 && panelW > 0
      ? clamp(
          box.w / 2 - panelW / 2 - (focus.x * panelW - panelW / 2) * zoom,
          box.w - (panelW / 2) * (1 + zoom),
          (panelW / 2) * (zoom - 1),
        )
      : 0
  const ty =
    box.h > 0 && panelH > 0
      ? clamp(
          box.h / 2 - panelH / 2 - (focus.y * panelH - panelH / 2) * zoom,
          box.h - (panelH / 2) * (1 + zoom),
          (panelH / 2) * (zoom - 1),
        )
      : 0

  return (
    <View style={styles.priorityThumb} onLayout={onLayout}>
      {panelW > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: panelW,
            height: panelH,
            transform: [{ translateX: tx }, { translateY: ty }, { scale: zoom }],
          }}
        >
          {thumbUri ? (
            <Image
              source={{ uri: thumbUri }}
              style={styles.thumbImg}
              resizeMode="cover"
              onLoad={onStillLoad}
            />
          ) : videoUri ? (
            <Video
              source={{ uri: videoUri }}
              style={styles.thumbImg}
              resizeMode={ResizeMode.COVER}
              useNativeControls={false}
              isLooping={false}
              shouldPlay={false}
            />
          ) : null}
        </View>
      ) : thumbUri ? (
        <Image
          source={{ uri: thumbUri }}
          style={styles.thumbImg}
          resizeMode="cover"
          onLoad={onStillLoad}
        />
      ) : videoUri ? (
        <Video
          source={{ uri: videoUri }}
          style={styles.thumbImg}
          resizeMode={ResizeMode.COVER}
          useNativeControls={false}
          isLooping={false}
          shouldPlay={false}
        />
      ) : null}
    </View>
  )
}

/**
 * Your analysis → Action Plan tab (Figma reference).
 * Priority 01 card + Improve Next tiles with per-fix coaching cues.
 */
export function ActionPlanPage({
  shotLabel,
  errors,
  analysisId = null,
  thumbUri = null,
  videoUri = null,
  poseFrames,
  impactFrame = null,
  onOpenFix,
  onSeeCorrectMovement,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const contact = useContactJoints(analysisId)

  const ordered = useMemo(() => {
    const list: PriorityFix[] = actionPlanFixes(contact, errors)
    const fallback: PriorityFix = { id: 'elbow', tone: 'high' }
    return { first: list[0] ?? fallback, rest: list.slice(1) }
  }, [contact, errors])

  const contactPose = useMemo(() => {
    if (!poseFrames?.length) return null
    const last = poseFrames.reduce((max, row) => Math.max(max, row.frame), 0)
    const frame = impactFrame != null && impactFrame >= 0 ? impactFrame : Math.round(last * 0.6)
    return nearestPoseByFrame(poseFrames, frame)
  }, [poseFrames, impactFrame])

  const side = contact?.side ?? (poseFrames?.length ? dominantSide(poseFrames) : 'RIGHT')

  const shotName = shotLabel?.trim() || t('analysis.viewAnglesPage.shotFallback')
  const reading = (id: BodyPartId): JointReading | null => {
    const joint = SERVED_JOINT_FOR[id] ?? null
    const served = joint ? (contact?.joints[joint] ?? null) : null
    // /joints can lag or miss a landmark, and head/feet/racket are pose-derived. Fill `you` from pose.
    if (served?.you != null) return served
    const you = contactPose ? poseAngle(contactPose, id as PoseAngleJoint, side) : null
    if (you == null) return served
    const rounded = Math.round(you)
    const pro = served?.pro ?? null
    return {
      ...(served ?? {
        pro: null,
        idealMin: null,
        idealMax: null,
        deltaDeg: null,
        status: null,
        direction: null,
        messageKey: null,
      }),
      you: rounded,
      deltaDeg: pro != null ? rounded - pro : served?.deltaDeg ?? null,
    }
  }

  function coachingCue(id: BodyPartId, r: JointReading | null): string | null {
    const deg = r?.deltaDeg != null ? Math.abs(Math.round(r.deltaDeg)) : 0
    if (r?.messageKey) {
      const key = `analysis.${r.messageKey}`
      const translated = t(key, { deg })
      if (translated && translated !== key) return translated
    }
    return t(WHY_KEY[id])
  }

  const firstReading = reading(ordered.first.id)
  const firstCue = coachingCue(ordered.first.id, firstReading)
  const firstMetrics = metricParts(firstReading)
  // Frame the person (pose bbox), not frame-centre / a single joint — keeps off-centre shots readable.
  const firstFocus = useMemo(() => personFocusPoint(contactPose), [contactPose])

  return (
    <View style={styles.page} testID="action-plan">
      <View style={styles.planCard}>
        <View style={styles.mascot} accessibilityElementsHidden>
          <CoachTabOrb ring ballSize={32} />
        </View>
        <View style={styles.planCopy}>
          <Text allowFontScaling={false} style={[styles.planTitle, { fontFamily: theme.mediumFont }]}>
            {t('analysis.yourCoachingPlan')}
          </Text>
          <Text allowFontScaling={false} style={[styles.planBody, { fontFamily: theme.mediumFont }]}>
            {t('analysis.yourCoachingPlanBody', { shot: shotName.toLowerCase() })}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={() => onOpenFix(ordered.first.id)}
        accessibilityRole="button"
        style={styles.priorityPress}
        testID="action-plan-priority"
      >
        {/*
          Box fill stays #030A17. Only the left red edge is Figma:
          border-image → bright #FF0005 on the left fading out;
          soft wash uses #E53D3D → transparent so the card body does not turn red.
        */}
        <LinearGradient
          colors={['#FF0005', 'rgba(255, 0, 5, 0.35)', 'rgba(255, 0, 5, 0)']}
          locations={[0, 0.12, 0.55]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.priorityBorder}
        >
          <View style={styles.priorityInner}>
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(229, 61, 61, 0.28)', 'rgba(229, 61, 61, 0.08)', 'transparent']}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.priorityEdgeGlow}
            />
            <Text allowFontScaling={false} style={[styles.priorityEyebrow, { fontFamily: theme.mediumFont }]}>
              {t('analysis.priority01FixFirst')}
            </Text>
            <View style={styles.priorityTitleRow}>
              <BodyPartGlyph
                id={ordered.first.id}
                size={22}
                severity={ordered.first.tone === 'high' ? 'high' : 'medium'}
              />
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.priorityTitle, { fontFamily: theme.mediumFont }]}>
                {t(TITLE_KEY[ordered.first.id])}
              </Text>
            </View>

            <View style={styles.priorityMetrics}>
              <PriorityJointThumb thumbUri={thumbUri} videoUri={videoUri} focus={firstFocus} />

              <View style={styles.metricsAndCue}>
                <View style={styles.metricCols}>
                  <View style={styles.metricCol}>
                    <Text allowFontScaling={false} style={[styles.metricLabel, { fontFamily: theme.mediumFont }]}>
                      {t('analysis.yourAngle')}
                    </Text>
                    <Text allowFontScaling={false} style={[styles.metricValue, { color: '#FFFFFF', fontFamily: theme.semiBoldFont }]}>
                      {firstMetrics.you != null ? `${firstMetrics.you}°` : '—'}
                    </Text>
                  </View>
                  <View style={styles.metricDivider} />
                  <View style={styles.metricCol}>
                    <Text allowFontScaling={false} style={[styles.metricLabel, { fontFamily: theme.mediumFont }]}>
                      {t('analysis.viewAnglesPage.target').replace(/:\s*$/, '')}
                    </Text>
                    <Text allowFontScaling={false} style={[styles.metricValue, { color: GOOD, fontFamily: theme.semiBoldFont }]}>
                      {firstMetrics.target != null ? `${firstMetrics.target}°` : '—'}
                    </Text>
                  </View>
                  <View style={styles.metricDivider} />
                  <View style={styles.metricCol}>
                    <Text allowFontScaling={false} style={[styles.metricLabel, { fontFamily: theme.mediumFont }]}>
                      {t('analysis.difference')}
                    </Text>
                    <Text allowFontScaling={false} style={[styles.metricValue, { color: HIGH, fontFamily: theme.semiBoldFont }]}>
                      {firstMetrics.diff != null
                        ? `${firstMetrics.diff > 0 ? '+' : ''}${firstMetrics.diff}°`
                        : '—'}
                    </Text>
                  </View>
                </View>

                {firstCue ? (
                  <View style={styles.cueBox}>
                    <Image source={ICON_BULB} style={styles.cueBulb} resizeMode="contain" />
                    <View style={styles.cueCopy}>
                      <Text allowFontScaling={false} style={[styles.cueTitle, { fontFamily: theme.semiBoldFont }]}>
                        {t('analysis.coachingCue')}
                      </Text>
                      <Text allowFontScaling={false} style={[styles.cueBody, { fontFamily: theme.regularFont }]}>
                        {firstCue}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </LinearGradient>
      </Pressable>

      {ordered.rest.length ? (
        <View style={styles.improveBlock}>
          <Text allowFontScaling={false} style={[styles.improveTitle, { fontFamily: theme.mediumFont }]}>
            {t('analysis.improveNext')}
          </Text>
          {ordered.rest.map((item, i) => {
            const { id, tone } = item
            const r = reading(id)
            const { you, target } = metricParts(r)
            return (
              <Pressable
                key={id}
                onPress={() => onOpenFix(id)}
                accessibilityRole="button"
                style={styles.secondaryCard}
                testID={`action-plan-secondary-${id}`}
              >
                <View pointerEvents="none" style={styles.secondaryInset} />
                <View style={styles.secondaryBadge}>
                  <Text allowFontScaling={false} style={[styles.secondaryBadgeText, { fontFamily: theme.boldFont ?? theme.semiBoldFont }]}>
                    {String(i + 2).padStart(2, '0')}
                  </Text>
                </View>
                <BodyPartGlyph id={id} size={22} severity={tone === 'high' ? 'high' : 'medium'} />
                <View style={styles.secondaryCopy}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.secondaryTitle, { fontFamily: theme.mediumFont }]}>
                    {t(TITLE_KEY[id])}
                  </Text>
                  <Text allowFontScaling={false} numberOfLines={2} style={[styles.secondaryBody, { fontFamily: theme.regularFont }]}>
                    {t(BODY_KEY[id])}
                  </Text>
                </View>
                <View style={styles.secondaryPill}>
                  <Text allowFontScaling={false} style={[styles.pillYou, { fontFamily: theme.mediumFont }]}>
                    {you != null ? `${you}°` : '—'}
                  </Text>
                  <Text allowFontScaling={false} style={styles.pillArrow}>
                    →
                  </Text>
                  <Text allowFontScaling={false} style={[styles.pillTarget, { fontFamily: theme.mediumFont }]}>
                    {target != null ? `${target}°` : '—'}
                  </Text>
                </View>
                <LocalSvgAsset assetModule={ICON_CHEVRON} width={16} height={32} />
              </Pressable>
            )
          })}
        </View>
      ) : null}

      <Pressable
        onPress={() => onSeeCorrectMovement(ordered.first.id)}
        accessibilityRole="button"
        style={styles.cta}
        testID="action-plan-correct-movement"
      >
        <LinearGradient
          colors={['#A9D8FF', '#4DA6FF']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={['#00BBFF', '#0022FF']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[StyleSheet.absoluteFillObject, { opacity: 0.55 }]}
        />
        <LocalSvgAsset assetModule={ICON_PLAY} width={28} height={28} />
        <Text allowFontScaling={false} style={[styles.ctaLabel, { fontFamily: theme.semiBoldFont }]}>
          {t('analysis.seeCorrectMovement')}
        </Text>
        <View style={styles.ctaArrow}>
          <LocalSvgAsset assetModule={ICON_ARROW} width={28} height={28} />
        </View>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { alignSelf: 'stretch', gap: 12, paddingVertical: 8, paddingBottom: 4 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#00B8FF',
    backgroundColor: 'rgba(0, 72, 255, 0.2)',
    padding: 8,
    boxShadow: 'inset 0px 0px 20px 0px #0048FF',
  },
  mascot: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  planCopy: { flex: 1, minWidth: 0, gap: 3 },
  planTitle: { color: '#FFFFFF', fontSize: 15 },
  planBody: { color: MUTED, fontSize: 10, lineHeight: 13 },

  priorityPress: { alignSelf: 'stretch' },
  /** Thin left-weighted red ring only — does not recolor the card body. */
  priorityBorder: {
    borderRadius: 16,
    padding: 1.5,
  },
  priorityInner: {
    borderRadius: 14.5,
    backgroundColor: '#030A17',
    paddingTop: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 8,
    overflow: 'hidden',
    boxShadow: 'inset 0px 0px 28px 0px rgba(0, 72, 255, 0.4)',
  },
  /** Soft red wash along the left edge only. */
  priorityEdgeGlow: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 88,
  },
  priorityEyebrow: {
    color: HIGH,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginLeft: 4,
  },
  priorityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 4,
  },
  priorityTitle: { color: '#FFFFFF', fontSize: 16, flexShrink: 1 },
  /** Row: thumb fills remaining height; right column stacks metrics + cue. */
  priorityMetrics: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginLeft: 4,
  },
  /** Thumb: fixed width, stretches to match right column height. */
  priorityThumb: {
    width: 125,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#030A17',
  },
  thumbImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  /** Right column: metrics on top, coaching cue below. */
  metricsAndCue: {
    flex: 1,
    gap: 8,
  },
  /** Three metric columns with pipe dividers — fixed height content only. */
  metricCols: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricCol: { flex: 1, alignItems: 'center', gap: 3 },
  /** Thin vertical pipe between metric columns — fixed height so it matches text only. */
  metricDivider: {
    width: 1,
    height: 44,
    backgroundColor: 'rgba(91, 108, 255, 0.55)',
  },
  metricLabel: { color: MUTED, fontSize: 9, textAlign: 'center' },
  metricValue: { fontSize: 18, lineHeight: 22, textAlign: 'center' },

  /** Figma: 201×65, radius 20, pad/gap 10, bg #0048FF33, border #00B8FF, inset #0048FF. */
  cueBox: {
    flex: 1,
    minHeight: 65,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#00B8FF',
    backgroundColor: '#0048FF33',
    padding: 10,
    boxShadow: '0px 0px 20px 0px #0048FF inset',
  },
  // Layout footprint stays ~20 so the cue copy does not shift; scale draws it larger.
  cueBulb: { width: 20, height: 20, marginTop: 6, transform: [{ scale: 1.55 }] },
  cueCopy: { flex: 1, minWidth: 0, gap: 2 },
  cueTitle: { color: '#FFFFFF', fontSize: 12 },
  cueBody: { color: MUTED, fontSize: 10, lineHeight: 13 },

  improveBlock: { gap: 10, alignSelf: 'stretch' },
  improveTitle: { color: '#FFFFFF', fontSize: 15 },
  secondaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#032C91',
    backgroundColor: '#030A17',
    paddingVertical: 10,
    paddingHorizontal: 10,
    minHeight: 68,
    overflow: 'hidden',
  },
  secondaryInset: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
    boxShadow: 'inset 0px 0px 28px 0px rgba(0, 72, 255, 0.45)',
  },
  /** Orange outline badge: border + low-opacity fill, matching the reference. */
  secondaryBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 128, 0, 0.18)',
    borderWidth: 1.5,
    borderColor: '#FF8000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBadgeText: { color: '#FFFFFF', fontSize: 11 },
  secondaryCopy: { flex: 1, minWidth: 0, gap: 1 },
  secondaryTitle: { color: '#FFFFFF', fontSize: 13 },
  secondaryBody: { color: MUTED, fontSize: 10, lineHeight: 13 },
  secondaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0, 184, 255, 0.55)',
    backgroundColor: 'rgba(0, 72, 255, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    boxShadow: 'inset 0px 0px 10px 0px rgba(0, 72, 255, 0.35)',
  },
  pillYou: { color: '#FFFFFF', fontSize: 11 },
  pillArrow: { color: MUTED, fontSize: 11 },
  pillTarget: { color: GOOD, fontSize: 11 },

  cta: {
    height: 52,
    borderRadius: 100,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  ctaLabel: { color: '#07256D', fontSize: 16 },
  ctaArrow: { transform: [{ rotate: '-90deg' }] },
})
