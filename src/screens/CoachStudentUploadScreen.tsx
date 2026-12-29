import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import type { MyCoachTabStackParamList } from '../navigation/types'
import { MyCoachScoreRing } from './myCoach/ScoreRing'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { PrimaryFill } from '../components/ui'
import { profileImageSource } from '../lib/defaultProfilePicture'
import { authClient } from '../lib/auth-client'
import { useContactJoints, type JointReading } from '../lib/jointsApi'
import { pickCoachAnalysisLocale } from '../lib/coachLocaleAnalysis'
import { normalizePoseData, resolveTotalFrames, type PoseFrameRow } from '../lib/techniquePose'
import { poseAngle, TORSO_ANGLE_ID, type PoseAngleJoint } from '../lib/poseJointAngles'
import { headlineScoreFromAnalysis } from '../lib/techniqueScoreDisplay'
import { getMainStackNavigation } from '../lib/mainStackNavigation'
import { nearestPoseByFrame } from '../lib/techniquePose'
import { actionPlanFixes, type PriorityFix } from './techniqueResults/priorityFixes'
import { BodyPartGlyph } from './techniqueResults/bodyPartGlyphs'
import type { BodyPartId } from './techniqueResults/jointIcons'
import { dominantSide } from './techniqueResults/movementTimeline'
import {
  TechniqueAnalysisVideoPanel,
  type TechniqueAnalysisVideoPanelHandle,
} from '../components/TechniqueAnalysisVideoPanel'
import { DOMAIN } from '../../constants'

const BG = '#030A17'
const GOOD = '#11DF97'
const HIGH = '#E53C3C'
const MUTED = 'rgba(255,255,255,0.75)'
const SPEEDS = [0.25, 0.5, 1] as const

const NEWVIDEO_SVG = require('../../assets/mystudents/newvideo.svg')
const STUDENT_MESSAGE_ICON = require('../../assets/mystudents/student-message.svg')
const ICON_CHEVRON = require('../../assets/aicoach/analysis/action-plan/icon-chevron.svg')
const ICON_BULB = require('../../assets/aicoach/analysis/action-plan/icon-coaching-bulb.png')
const ICON_PENCIL = require('../../assets/aicoach/analysis/action-plan/edit-pencil-btn.png')
const VIDEO_HEIGHT = 420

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

const SERVED_JOINT_FOR: Partial<Record<BodyPartId, 'shoulder' | 'elbow' | 'wrist' | 'torso' | 'knee'>> = {
  shoulder: 'shoulder',
  elbow: 'elbow',
  wrist: 'wrist',
  torso: 'torso',
  knee: 'knee',
}

type Nav = NativeStackNavigationProp<MyCoachTabStackParamList, 'CoachStudentUpload'>
type R = RouteProp<MyCoachTabStackParamList, 'CoachStudentUpload'>

function videoUri(path: string): string {
  const base = DOMAIN.replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base}${p}`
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

export function CoachStudentUploadScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const {
    peerName,
    peerLocation,
    peerImageUri,
    showNewVideoBadge,
    hasUnreadMessage,
    shotTitle,
    videoPath,
    analysisId,
    reviewId,
    shotScore: initialShotScore,
    shotLastScore,
  } = route.params
  const [shotScore, setShotScore] = useState<number | null>(initialShotScore ?? null)

  const videoRef = useRef<Video>(null)
  const overlayRef = useRef<TechniqueAnalysisVideoPanelHandle>(null)
  const [playing, setPlaying] = useState(false)
  const [selectedRate, setSelectedRate] = useState<(typeof SPEEDS)[number] | null>(null)
  const rate = selectedRate ?? 1
  const [showAngles, setShowAngles] = useState(false)
  const [videoWidth, setVideoWidth] = useState(0)
  const [loading, setLoading] = useState(!!analysisId)
  const [errors, setErrors] = useState<string[]>([])
  const [poseFrames, setPoseFrames] = useState<PoseFrameRow[]>([])
  const [totalFrames, setTotalFrames] = useState<number | null>(null)
  const [impactFrame, setImpactFrame] = useState<number | null>(null)

  const contact = useContactJoints(analysisId)
  const clipUri = videoUri(videoPath)

  useEffect(() => {
    if (!analysisId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const [res, overlayRes] = await Promise.all([
          authClient.$fetch(`/technique/analysis/${analysisId}`, { method: 'GET' }).catch(() => null),
          authClient
            .$fetch(`/technique/analysis/${analysisId}/pose-overlay`, { method: 'GET' })
            .catch(() => null),
        ])
        if (cancelled) return
        const body = ((res as { data?: unknown } | null)?.data ?? res) as {
          metrics?: Record<string, unknown>
          error?: string
        } | null
        const overlay = ((overlayRes as { data?: unknown } | null)?.data ?? overlayRes) as {
          pose_data?: unknown
          total_frames?: unknown
          video_duration_ms?: unknown
          error?: string
        } | null
        if (body?.error) {
          setErrors([])
          setPoseFrames([])
          return
        }
        const metrics = body?.metrics
        const ai = metrics?.ai_analysis as Record<string, unknown> | undefined
        const score = headlineScoreFromAnalysis(ai)
        if (score != null && Number.isFinite(score)) setShotScore((prev) => prev ?? Math.round(score))
        const locale = pickCoachAnalysisLocale(ai, i18n.language)
        const technical = Array.isArray(locale?.technical_errors)
          ? locale.technical_errors.filter((line): line is string => typeof line === 'string')
          : []
        setErrors(technical)
        const rows = normalizePoseData(
          overlay && !overlay.error ? overlay.pose_data ?? metrics?.pose_data : metrics?.pose_data
        )
        setPoseFrames(rows)
        setTotalFrames(
          resolveTotalFrames(
            {
              total_frames: overlay?.total_frames ?? metrics?.total_frames,
              video_duration_ms: overlay?.video_duration_ms ?? metrics?.video_duration_ms,
            },
            rows
          )
        )
        const biomech = metrics?.biomechanics_summary as
          | { timing?: { impact_frame?: number } }
          | undefined
        setImpactFrame(
          typeof metrics?.impact_frame_resolved === 'number'
            ? metrics.impact_frame_resolved
            : typeof biomech?.timing?.impact_frame === 'number'
              ? biomech.timing.impact_frame
              : null
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [analysisId, i18n.language])

  const ordered = useMemo(() => {
    const list: PriorityFix[] = actionPlanFixes(contact, errors)
    const fallback: PriorityFix = { id: 'elbow', tone: 'high' }
    return { first: list[0] ?? fallback, rest: list.slice(1) }
  }, [contact, errors])

  const contactPose = useMemo(() => {
    if (!poseFrames.length) return null
    const last = poseFrames.reduce((max, row) => Math.max(max, row.frame), 0)
    const frame = impactFrame != null && impactFrame >= 0 ? impactFrame : Math.round(last * 0.6)
    return nearestPoseByFrame(poseFrames, frame)
  }, [poseFrames, impactFrame])

  const side = contact?.side ?? (poseFrames.length ? dominantSide(poseFrames) : 'RIGHT')
  const angleIds = useMemo(
    () => [
      `${side}_SHOULDER`,
      `${side}_ELBOW`,
      `${side}_WRIST`,
      TORSO_ANGLE_ID,
      'LEFT_KNEE',
      'RIGHT_KNEE',
    ],
    [side]
  )

  const reading = (id: BodyPartId): JointReading | null => {
    const joint = SERVED_JOINT_FOR[id] ?? null
    const served = joint ? (contact?.joints[joint] ?? null) : null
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

  const pausePlayers = useCallback(async () => {
    await videoRef.current?.pauseAsync().catch(() => undefined)
    await overlayRef.current?.pauseAsync().catch(() => undefined)
    setPlaying(false)
  }, [])

  const togglePlay = useCallback(async () => {
    if (showAngles) {
      const player = overlayRef.current
      if (!player) return
      if (playing) {
        await player.pauseAsync()
        setPlaying(false)
        return
      }
      await player.setRateAsync(rate)
      await player.playAsync()
      setPlaying(true)
      return
    }
    const player = videoRef.current
    if (!player) return
    if (playing) {
      await player.pauseAsync()
      setPlaying(false)
      return
    }
    await player.setRateAsync(rate, true)
    await player.playAsync()
    setPlaying(true)
  }, [playing, rate, showAngles])

  const toggleAngles = useCallback(async () => {
    await pausePlayers()
    setShowAngles((prev) => !prev)
  }, [pausePlayers])

  const onRate = useCallback(
    async (tapped: (typeof SPEEDS)[number]) => {
      const selection = selectedRate === tapped ? null : tapped
      const next = selection ?? 1
      setSelectedRate(selection)
      if (showAngles) {
        await overlayRef.current?.setRateAsync(next)
        if (playing) await overlayRef.current?.playAsync()
        return
      }
      const player = videoRef.current
      if (!player) return
      await player.setRateAsync(next, true)
    },
    [selectedRate, showAngles, playing]
  )

  const openReviewEditor = useCallback(async () => {
    if (!reviewId) return
    await pausePlayers()
    getMainStackNavigation(navigation)?.navigate('CoachReviewEditor', { reviewId })
  }, [navigation, pausePlayers, reviewId])

  const onStatus = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded) return
    setPlaying(status.isPlaying)
  }, [])

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 28 + insets.bottom + 74, paddingHorizontal: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backRow}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="chevron-back" size={22} color="#86A7D2" />
          <Text allowFontScaling={false} style={[styles.backLabel, { fontFamily: theme.regularFont }]}>
            {peerName}
          </Text>
        </TouchableOpacity>

        <View style={styles.studentCard}>
          <View style={styles.avatarRing}>
            <Image source={profileImageSource(peerImageUri)} style={styles.avatar} resizeMode="cover" />
          </View>
          <View style={styles.studentInfo}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.studentName, { fontFamily: theme.semiBoldFont }]}>
              {peerName}
            </Text>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.studentLocation, { fontFamily: theme.regularFont }]}>
              {peerLocation}
            </Text>
            <View style={styles.badgeRow}>
              {hasUnreadMessage ? (
                <LocalSvgAsset assetModule={STUDENT_MESSAGE_ICON} width={13} height={13} />
              ) : null}
              {showNewVideoBadge ? (
                <View style={styles.newVideoGroup}>
                  <LocalSvgAsset assetModule={NEWVIDEO_SVG} width={12} height={12} />
                  <Text allowFontScaling={false} style={[styles.newVideoText, { fontFamily: theme.regularFont }]}>
                    {t('myCoach.newVideo')}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {shotScore != null ? (
            <MyCoachScoreRing
              actualScore={Math.round(shotScore)}
              lastScore={shotLastScore != null ? Math.round(shotLastScore) : null}
              semiBoldFont={theme.semiBoldFont}
              size={52}
            />
          ) : null}
        </View>

        <Text allowFontScaling={false} style={[styles.shotTitle, { fontFamily: theme.semiBoldFont }]}>
          {shotTitle}
        </Text>

        {loading ? <ActivityIndicator color="#00BBFF" style={{ marginVertical: 24 }} /> : null}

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
                  <View style={styles.priorityTitleLeft}>
                    <BodyPartGlyph
                      id={ordered.first.id}
                      size={22}
                      severity={ordered.first.tone === 'high' ? 'high' : 'medium'}
                    />
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.priorityTitle, { fontFamily: theme.mediumFont }]}
                    >
                      {t(TITLE_KEY[ordered.first.id])}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void toggleAngles()}
                    accessibilityRole="button"
                    accessibilityLabel={showAngles ? t('analysis.viewVideo') : t('analysis.viewAngles')}
                  >
                    <View style={styles.viewAnglesBtn}>
                      <PrimaryFill radius={20} />
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.viewAnglesText, { fontFamily: theme.mediumFont }]}
                      >
                        {showAngles ? t('analysis.viewVideo') : t('analysis.viewAngles')}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>

                <View
                  style={styles.videoBox}
                  onLayout={(e) => {
                    const next = Math.round(e.nativeEvent.layout.width)
                    if (next > 0) setVideoWidth((prev) => (prev === next ? prev : next))
                  }}
                >
                  {showAngles && videoWidth > 0 && !loading ? (
                    <TechniqueAnalysisVideoPanel
                      ref={overlayRef}
                      videoUri={clipUri}
                      videoKey={`${analysisId ?? videoPath}-angles`}
                      width={videoWidth}
                      frameHeight={VIDEO_HEIGHT}
                      poseFrames={poseFrames}
                      totalVidFrames={totalFrames && totalFrames > 0 ? totalFrames : 1}
                      showLegend={false}
                      showDetailedPoseOverlay
                      detailedChrome="none"
                      showJointAngles
                      jointAngleIds={angleIds}
                      showDetections={false}
                      showPlaybackControls={false}
                      isLooping
                      playbackRate={rate}
                      autoPlay
                      onPlayingChange={setPlaying}
                    />
                  ) : (
                    <Video
                      ref={videoRef}
                      source={{ uri: clipUri }}
                      style={styles.video}
                      resizeMode={ResizeMode.COVER}
                      shouldPlay={false}
                      isLooping
                      rate={rate}
                      onPlaybackStatusUpdate={onStatus}
                    />
                  )}
                  <View style={styles.videoControls} pointerEvents="box-none">
                    <TouchableOpacity onPress={() => void togglePlay()} style={styles.playBtn}>
                      <Ionicons name={playing ? 'pause' : 'play'} size={16} color="#FFFFFF" />
                    </TouchableOpacity>
                    <View style={styles.speedCluster}>
                      {SPEEDS.map((speed) => (
                        <TouchableOpacity
                          key={speed}
                          onPress={() => void onRate(speed)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: selectedRate === speed }}
                          style={[styles.speedBtn, selectedRate === speed && styles.speedBtnSelected]}
                        >
                          <Text allowFontScaling={false} style={[styles.speedText, { fontFamily: theme.mediumFont }]}>
                            {speed}x
                          </Text>
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity
                        onPress={() => void openReviewEditor()}
                        disabled={!reviewId}
                        accessibilityRole="button"
                        accessibilityLabel={t('coachReview.openDrawingTools')}
                      >
                        <Image source={ICON_PENCIL} style={styles.pencilBtn} resizeMode="contain" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>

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
            </LinearGradient>

            {ordered.rest.length ? (
              <View style={styles.improveBlock}>
                <Text allowFontScaling={false} style={[styles.improveTitle, { fontFamily: theme.mediumFont }]}>
                  {t('analysis.improveNext')}
                </Text>
                {ordered.rest.map((item, i) => {
                  const r = reading(item.id)
                  const { you, target } = metricParts(r)
                  return (
                    <Pressable
                      key={item.id}
                      style={styles.secondaryCard}
                      onPress={() => {
                        if (!showAngles) void toggleAngles()
                      }}
                    >
                      <View pointerEvents="none" style={styles.secondaryInset} />
                      <View style={styles.secondaryBadge}>
                        <Text
                          allowFontScaling={false}
                          style={[styles.secondaryBadgeText, { fontFamily: theme.semiBoldFont }]}
                        >
                          {String(i + 2).padStart(2, '0')}
                        </Text>
                      </View>
                      <BodyPartGlyph id={item.id} size={22} severity={item.tone === 'high' ? 'high' : 'medium'} />
                      <View style={styles.secondaryCopy}>
                        <Text
                          allowFontScaling={false}
                          numberOfLines={1}
                          style={[styles.secondaryTitle, { fontFamily: theme.mediumFont }]}
                        >
                          {t(TITLE_KEY[item.id])}
                        </Text>
                        <Text
                          allowFontScaling={false}
                          numberOfLines={2}
                          style={[styles.secondaryBody, { fontFamily: theme.regularFont }]}
                        >
                          {t(BODY_KEY[item.id])}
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
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 28,
    paddingBottom: 10,
  },
  backLabel: { color: '#86A7D2', fontSize: 14 },
  studentCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#001435',
    borderWidth: 2,
    borderColor: '#062C7B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 90,
    marginBottom: 16,
    boxShadow: '0px 0px 20px 0px #0048FF80 inset',
  },
  avatarRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#00BBFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  studentInfo: { flex: 1, minWidth: 0 },
  studentName: { color: '#FFFFFF', fontSize: 16 },
  studentLocation: { color: '#8FA6CC', fontSize: 12, marginTop: 1 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, minHeight: 16 },
  newVideoGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newVideoText: { color: '#C5D4EE', fontSize: 12 },
  shotTitle: { color: '#FFFFFF', fontSize: 22, marginBottom: 12 },
  priorityBorder: { borderRadius: 16, padding: 1.5 },
  priorityInner: {
    borderRadius: 14.5,
    backgroundColor: '#030A17',
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 10,
    overflow: 'hidden',
    boxShadow: 'inset 0px 0px 28px 0px rgba(0, 72, 255, 0.4)',
  },
  priorityEdgeGlow: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 88 },
  priorityEyebrow: {
    color: HIGH,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  priorityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  priorityTitleLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  priorityTitle: { color: '#FFFFFF', fontSize: 16, flexShrink: 1 },
  viewAnglesBtn: {
    width: 119,
    height: 42,
    borderRadius: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  viewAnglesText: { color: '#07256D', fontSize: 13 },
  videoBox: {
    height: VIDEO_HEIGHT,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  video: { width: '100%', height: '100%' },
  videoControls: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
    elevation: 20,
  },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedCluster: {
    minWidth: 188,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 10,
    backgroundColor: '#030A17',
    padding: 8,
  },
  speedBtn: {
    width: 40,
    height: 32,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#041641',
  },
  speedBtnSelected: { borderColor: '#2AB4FF' },
  speedText: { color: '#86A7D2', fontSize: 11 },
  pencilBtn: {
    width: 32,
    height: 32,
  },
  metricCols: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  metricCol: { flex: 1, alignItems: 'center', gap: 3 },
  metricDivider: { width: 1, height: 44, backgroundColor: 'rgba(91, 108, 255, 0.55)' },
  metricLabel: { color: MUTED, fontSize: 11, textAlign: 'center' },
  metricValue: { fontSize: 22, lineHeight: 26, textAlign: 'center' },
  cueBox: {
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
  cueBulb: { width: 20, height: 20, marginTop: 6, transform: [{ scale: 1.55 }] },
  cueCopy: { flex: 1, minWidth: 0, gap: 2 },
  cueTitle: { color: '#FFFFFF', fontSize: 12 },
  cueBody: { color: MUTED, fontSize: 12, lineHeight: 16 },
  improveBlock: { gap: 10, marginTop: 18 },
  improveTitle: { color: '#FFFFFF', fontSize: 16 },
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
  },
  pillYou: { color: '#FFFFFF', fontSize: 11 },
  pillArrow: { color: MUTED, fontSize: 11 },
  pillTarget: { color: GOOD, fontSize: 11 },
})
