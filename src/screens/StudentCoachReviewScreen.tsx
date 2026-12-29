import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { Header } from '../components/Header'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import { authClient } from '../lib/auth-client'
import { markNotificationReadLocally } from '../lib/unreadNotifications'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import { useStudentCoachReview, type StudentReviewMoment } from '../lib/useStudentCoachReview'
import type { MainStackParamList } from '../navigation/types'
import { PlayBar, type TimelineMarker } from './coachReviewEditor/Timeline'
import { ToolGroup } from './coachReviewEditor/Tools'
import { StrokeLayer } from './coachReviewEditor/DrawingCanvas'
import { sampleStrokes, withSampleReview } from './coachReviewEditor/sampleStudentReview'
import { formatClock, MOMENT_SNAP_MS, toneColor } from './coachReviewEditor/moments'

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'StudentCoachReview'>

const BG = '#030A17'
const MUTED = '#86A7D2'
const PAD = 12
const SPEEDS = [0.25, 0.5, 1] as const
const SEEK = { toleranceMillisBefore: 0, toleranceMillisAfter: 0 }
const NO_MOMENTS: StudentReviewMoment[] = []

function nearestMoment(moments: StudentReviewMoment[], ms: number): StudentReviewMoment | undefined {
  let best: StudentReviewMoment | undefined
  let bestGap = MOMENT_SNAP_MS + 1
  for (const m of moments) {
    const gap = Math.abs(m.timeMs - ms)
    if (gap < bestGap) {
      best = m
      bestGap = gap
    }
  }
  return best
}

export function StudentCoachReviewScreen() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const { width: winW, height: winH } = useWindowDimensions()
  const { reviewId, notificationId } = route.params
  const { review: loaded, loading, error } = useStudentCoachReview(reviewId)
  const review = useMemo(() => withSampleReview(loaded), [loaded])
  const moments = review?.moments ?? NO_MOMENTS
  const momentsRef = useRef(moments)
  momentsRef.current = moments

  const videoRef = useRef<Video | null>(null)
  const [videoReady, setVideoReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  const [positionMs, setPositionMs] = useState(0)
  const positionRef = useRef(0)
  const [durationMs, setDurationMs] = useState(0)
  const scrubbingRef = useRef(false)
  const lastSeekAt = useRef(0)
  const [selectedRate, setSelectedRate] = useState<(typeof SPEEDS)[number] | null>(null)
  const rate = selectedRate ?? 1

  const videoW = winW - PAD * 2
  const videoH = Math.round(Math.min(videoW * 1.7, winH * 0.68))

  const setPosition = useCallback((ms: number) => {
    positionRef.current = ms
    setPositionMs(ms)
  }, [])

  const setIsPlaying = useCallback((value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }, [])

  useEffect(() => {
    if (!notificationId) return
    markNotificationReadLocally(notificationId)
    void authClient
      .$fetch(`/profile/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'POST' })
      .catch(() => null)
  }, [notificationId])

  useEffect(() => {
    if (loading || error == null) return
    Alert.alert(t('commonAlerts.unavailable'), error || t('coachFlow.couldNotLoadReview'))
    navigation.goBack()
  }, [error, loading, navigation, t])

  // Open on the coach's first marked moment.
  useEffect(() => {
    const first = review?.moments[0]
    if (first) setPosition(first.timeMs)
    for (const m of review?.moments ?? NO_MOMENTS) {
      if (m.imageUri?.startsWith('http')) void Image.prefetch(m.imageUri).catch(() => undefined)
    }
  }, [review, setPosition])

  useFocusEffect(
    useCallback(
      () => () => {
        if (!playingRef.current) return
        setIsPlaying(false)
        void videoRef.current?.pauseAsync().catch(() => undefined)
      },
      [setIsPlaying]
    )
  )

  const seek = useCallback(
    async (ms: number) => {
      const target = Math.max(0, Math.round(durationMs > 0 ? Math.min(durationMs, ms) : ms))
      setPosition(target)
      await videoRef.current?.setPositionAsync(target, SEEK).catch(() => undefined)
    },
    [durationMs, setPosition]
  )

  const togglePlay = useCallback(async () => {
    const player = videoRef.current
    if (!player) return
    if (playingRef.current) {
      setIsPlaying(false)
      const status = await player.pauseAsync().catch(() => null)
      if (status?.isLoaded) setPosition(status.positionMillis ?? positionRef.current)
      const near = nearestMoment(momentsRef.current, positionRef.current)
      if (near) await seek(near.timeMs)
      return
    }
    if (durationMs > 0 && positionRef.current >= durationMs - 60) await seek(0)
    setIsPlaying(true)
    await player.setRateAsync(rate, true).catch(() => undefined)
    await player.playAsync().catch(() => setIsPlaying(false))
  }, [durationMs, rate, seek, setIsPlaying, setPosition])

  const onRate = useCallback(
    async (tapped: (typeof SPEEDS)[number]) => {
      const selection = selectedRate === tapped ? null : tapped
      setSelectedRate(selection)
      await videoRef.current?.setRateAsync(selection ?? 1, true).catch(() => undefined)
    },
    [selectedRate]
  )

  const onStatus = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return
      if (status.durationMillis && status.durationMillis > 0) setDurationMs(status.durationMillis)
      if (scrubbingRef.current || !playingRef.current) return
      const atEnd =
        !status.isPlaying &&
        !status.shouldPlay &&
        !!status.durationMillis &&
        (status.positionMillis ?? 0) >= status.durationMillis - 60
      if (status.didJustFinish || atEnd) {
        setIsPlaying(false)
        setPosition(status.durationMillis ?? status.positionMillis ?? 0)
        return
      }
      if (status.isPlaying) setPosition(status.positionMillis ?? 0)
    },
    [setIsPlaying, setPosition]
  )

  const onScrub = useCallback(
    (ms: number) => {
      if (!scrubbingRef.current) {
        scrubbingRef.current = true
        if (playingRef.current) {
          setIsPlaying(false)
          void videoRef.current?.pauseAsync().catch(() => undefined)
        }
      }
      setPosition(Math.round(ms))
      const now = Date.now()
      if (now - lastSeekAt.current < 60) return
      lastSeekAt.current = now
      void videoRef.current?.setPositionAsync(Math.round(ms), SEEK).catch(() => undefined)
    },
    [setIsPlaying, setPosition]
  )

  const onScrubEnd = useCallback(
    (ms: number) => {
      scrubbingRef.current = false
      const near = nearestMoment(momentsRef.current, ms)
      void seek(near ? near.timeMs : ms)
    },
    [seek]
  )

  const markers = useMemo<TimelineMarker[]>(
    () => moments.map((m) => ({ timeMs: m.timeMs, tone: m.tone })),
    [moments]
  )

  const header = (
    <Header
      flatOverlay
      onBackPress={() => navigation.goBack()}
      onProPress={() => navigation.navigate('ProSubscription')}
      onSettingsPress={() => navigation.navigate('ProfileSettings')}
      onNotificationsPress={() => navigation.navigate('Notifications')}
    />
  )

  if (loading || !review) {
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#00BBFF" />
        </View>
        <MainTabBarChrome activeTab="AICoach" />
      </View>
    )
  }

  const current = playing ? undefined : nearestMoment(moments, positionMs)
  // Between moments, keep showing the latest one the playhead has passed.
  let shown = current ?? moments[0]
  if (!current) {
    for (const m of moments) {
      if (m.timeMs <= positionMs) shown = m
    }
  }
  const title = review.shotLabel
    ? displayTrainShotTitle({ strokeLabel: review.shotLabel, strokeName: review.shotLabel })
    : t('coachReview.studentTitle')

  return (
    <View style={styles.root}>
      {header}
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.title, { fontFamily: theme.mediumFont }]}>
          {title}
        </Text>

        {review.videoUri ? (
          <View style={[styles.videoWrap, { width: videoW, height: videoH }]}>
            <Video
              ref={videoRef}
              source={{ uri: review.videoUri }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay={false}
              isLooping={false}
              rate={rate}
              shouldCorrectPitch
              progressUpdateIntervalMillis={50}
              onLoad={(status) => {
                if (!status.isLoaded) return
                setVideoReady(true)
                if (status.durationMillis) setDurationMs(status.durationMillis)
                if (positionRef.current > 0) {
                  void videoRef.current?.setPositionAsync(positionRef.current, SEEK).catch(() => undefined)
                }
              }}
              onReadyForDisplay={() => setVideoReady(true)}
              onError={() => setVideoReady(true)}
              onPlaybackStatusUpdate={onStatus}
            />

            {shown?.imageUri ? (
              <Image
                key={shown.timeMs}
                source={{ uri: shown.imageUri }}
                style={[StyleSheet.absoluteFill, { opacity: current === shown ? 1 : 0 }]}
                resizeMode="cover"
                fadeDuration={0}
              />
            ) : null}

            {current ? <StrokeLayer strokes={sampleStrokes(current, videoW, videoH)} width={videoW} height={videoH} /> : null}

            {!videoReady && !current?.imageUri ? (
              <View style={styles.videoCover} pointerEvents="none">
                <ActivityIndicator color="#00BBFF" size="large" />
              </View>
            ) : null}

            <View style={styles.overlay} pointerEvents="box-none">
              <View style={styles.speedRow} pointerEvents="box-none">
                <ToolGroup>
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
                </ToolGroup>
              </View>
              <PlayBar
                playing={playing}
                onTogglePlay={() => void togglePlay()}
                positionMs={positionMs}
                durationMs={durationMs}
                onScrub={onScrub}
                onScrubEnd={onScrubEnd}
                markers={markers}
                activeMarker={current?.tone ?? null}
                snapPx={18}
                playLabel={t('coachReview.play')}
                pauseLabel={t('coachReview.pause')}
              />
            </View>
          </View>
        ) : null}

        <View style={styles.comments}>
          {shown?.comments.map((c, i) => (
            <View key={`${shown!.timeMs}-${i}`} style={styles.comment}>
              <View style={styles.commentHead}>
                <Text allowFontScaling={false} style={[styles.commentLabel, { fontFamily: theme.regularFont }]}>
                  {t('coachReview.annotationComment')}
                </Text>
                <View style={styles.commentMeta}>
                  <View style={[styles.dot, { backgroundColor: toneColor(c.tone) }]} />
                  <Text allowFontScaling={false} style={[styles.commentTime, { fontFamily: theme.regularFont }]}>
                    {formatClock(shown!.timeMs)}
                  </Text>
                </View>
              </View>
              <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
                {c.text}
              </Text>
            </View>
          ))}

          {review.feedback ? (
            <View style={styles.comment}>
              <Text allowFontScaling={false} style={[styles.commentLabel, { fontFamily: theme.regularFont }]}>
                {t('coachReview.feedback')}
              </Text>
              <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
                {review.feedback}
              </Text>
            </View>
          ) : null}

          {moments.length === 0 && !review.feedback ? (
            <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
              {t(review.reviewed ? 'coachReview.noFeedback' : 'coachReview.waitingForCoach')}
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <MainTabBarChrome activeTab="AICoach" />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: PAD, paddingTop: 18, paddingBottom: 24 },
  title: { color: '#FFFFFF', fontSize: 22, marginBottom: 16 },
  videoWrap: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000' },
  videoCover: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  overlay: { position: 'absolute', left: 14, right: 14, bottom: 14, gap: 18, zIndex: 20, elevation: 20 },
  speedRow: { alignItems: 'flex-end' },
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
  speedText: { color: MUTED, fontSize: 11 },
  comments: { paddingTop: 18, gap: 20 },
  comment: { gap: 8 },
  commentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  commentLabel: { color: 'rgba(134, 167, 210, 0.7)', fontSize: 11 },
  commentMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  commentTime: { color: MUTED, fontSize: 12 },
  body: { color: '#C9D6EE', fontSize: 14, lineHeight: 20 },
})
