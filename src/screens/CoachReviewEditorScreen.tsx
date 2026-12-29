import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  PixelRatio,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, useRoute, type NavigationAction, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av'
import { captureRef } from 'react-native-view-shot'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import type { MainStackParamList } from '../navigation/types'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import { GlowButton } from '../components/ui'
import { StudentConfirmModal } from '../components/StudentConfirmModal'
import { TEST_IDS } from '../lib/testIds'
import { resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import { getThumbnailAsync } from '../lib/videoThumbnails'
import {
  clampZoom,
  DrawingCanvas,
  StrokeLayer,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEPS,
  type Tool,
  type Zoom,
} from './coachReviewEditor/DrawingCanvas'
import { PlayBar, ProgressWedge, type TimelineMarker } from './coachReviewEditor/Timeline'
import { ColorDot, TOOL_ICONS, ToolButton, ToolGroup, ToolToggle } from './coachReviewEditor/Tools'
import {
  C_GOOD,
  C_WRONG,
  commitStrokes,
  findMoment,
  formatClock,
  markerTone,
  nextId,
  redoStroke,
  toneColor,
  undoStroke,
  updateMoment,
  type Moment,
  type Stroke,
  type Tone,
} from './coachReviewEditor/moments'
import {
  displayUri,
  fetchReview,
  momentsFromReview,
  submitReview,
  type ReviewPayload,
  type SubmitAnnotation,
} from './coachReviewEditor/reviewApi'
import { clearReviewDraft, draftSignature, loadReviewDraft, saveReviewDraft } from './coachReviewEditor/draft'

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'CoachReviewEditor'>

const PRO_BADGE = require('../../assets/pro.svg')
const BG = '#030A17'
const MUTED = '#86A7D2'
const NO_STROKES: Stroke[] = []
const CAPTURE_MAX_PX = 960
const SEEK = { toleranceMillisBefore: 0, toleranceMillisAfter: 0 }

type Capture = { key: number; uri: string; strokes: Stroke[] }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function CoachReviewEditorScreen() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { width: winW, height: winH } = useWindowDimensions()
  const { reviewId } = route.params

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [review, setReview] = useState<ReviewPayload | null>(null)
  const [moments, setMoments] = useState<Moment[]>([])
  const momentsRef = useRef<Moment[]>([])

  const videoRef = useRef<Video | null>(null)
  const [videoReady, setVideoReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  const [positionMs, setPositionMs] = useState(0)
  const positionRef = useRef(0)
  const [durationMs, setDurationMs] = useState(0)
  const scrubbingRef = useRef(false)
  const lastSeekAt = useRef(0)

  const [tool, setTool] = useState<Tool>(null)
  const [tone, setTone] = useState<Tone>('wrong')
  const [zoom, setZoom] = useState<Zoom>({ scale: 1, x: 0, y: 0 })
  const [gesturing, setGesturing] = useState(false)
  const [goodDraft, setGoodDraft] = useState('')
  const [badDraft, setBadDraft] = useState('')

  const captureView = useRef<View | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const captureLoaded = useRef<(() => void) | null>(null)

  const canvasW = winW
  const canvasH = Math.round(Math.min(winW * 1.5, winH * 0.62))
  const canvasSize = useRef({ w: canvasW, h: canvasH })
  canvasSize.current = { w: canvasW, h: canvasH }

  const [discardId, setDiscardId] = useState<string | null>(null)
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const baseline = useRef(draftSignature([], '', ''))
  const allowLeave = useRef(false)
  const restoreAt = useRef<number | null>(null)

  const videoUri = useMemo(() => resolveTechniqueVideoUrl(review?.videoPath), [review?.videoPath])

  const changeMoments = useCallback((fn: (prev: Moment[]) => Moment[]) => {
    momentsRef.current = fn(momentsRef.current)
    setMoments(momentsRef.current)
  }, [])

  const setPosition = useCallback((ms: number) => {
    positionRef.current = ms
    setPositionMs(ms)
  }, [])

  const setIsPlaying = useCallback((value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const body = await fetchReview(reviewId)
      if (cancelled) return
      if (!body.review) {
        Alert.alert(t('commonAlerts.unavailable'), body.error || t('coachFlow.couldNotLoadReview'))
        navigation.goBack()
        return
      }
      const draft = await loadReviewDraft(
        reviewId,
        body.review.submittedAt ?? null,
        canvasSize.current.w,
        canvasSize.current.h
      )
      if (cancelled) return
      setReview(body.review)
      if (draft) {
        changeMoments(() => draft.moments)
        setGoodDraft(draft.goodDraft ?? '')
        setBadDraft(draft.badDraft ?? '')
        restoreAt.current = draft.positionMs ?? 0
        setPosition(draft.positionMs ?? 0)
        baseline.current = draftSignature(draft.moments, draft.goodDraft ?? '', draft.badDraft ?? '')
      } else {
        const initial = momentsFromReview(body.review.coachMarksJson)
        changeMoments(() => initial)
        baseline.current = draftSignature(initial, '', '')
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [changeMoments, navigation, reviewId, setPosition, t])

  const dirty = draftSignature(moments, goodDraft, badDraft) !== baseline.current
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const requestLeave = useCallback((proceed: () => void) => {
    if (!dirtyRef.current || allowLeave.current) {
      proceed()
      return
    }
    Keyboard.dismiss()
    setLeaveAction(() => proceed)
  }, [])

  useEffect(() => {
    return navigation.addListener('beforeRemove', (e) => {
      if (!dirtyRef.current || allowLeave.current) return
      e.preventDefault()
      const action: NavigationAction = e.data.action
      requestLeave(() => navigation.dispatch(action))
    })
  }, [navigation, requestLeave])

  const leaveAndSave = useCallback(async () => {
    if (!leaveAction) return
    setSavingDraft(true)
    try {
      await saveReviewDraft(reviewId, {
        submittedAt: review?.submittedAt ?? null,
        width: canvasSize.current.w,
        height: canvasSize.current.h,
        positionMs: positionRef.current,
        moments: momentsRef.current,
        goodDraft,
        badDraft,
      })
      baseline.current = draftSignature(momentsRef.current, goodDraft, badDraft)
      dirtyRef.current = false
      setLeaveAction(null)
      leaveAction()
    } catch (e) {
      console.warn('[CoachReview] draft save failed', e)
      Alert.alert(t('coachReview.draftFailed'))
    } finally {
      setSavingDraft(false)
    }
  }, [badDraft, goodDraft, leaveAction, review?.submittedAt, reviewId, t])

  const seek = useCallback(
    async (ms: number) => {
      const target = Math.max(0, Math.min(durationMs || 0, Math.round(ms)))
      setPosition(target)
      await videoRef.current?.setPositionAsync(target, SEEK).catch(() => undefined)
    },
    [durationMs, setPosition]
  )

  /** Pauses and returns the exact time on screen, snapped onto a nearby marked moment. */
  const pause = useCallback(async (): Promise<number> => {
    const player = videoRef.current
    if (player && playingRef.current) {
      setIsPlaying(false)
      const status = await player.pauseAsync().catch(() => null)
      if (status?.isLoaded) setPosition(status.positionMillis ?? positionRef.current)
    }
    const near = findMoment(momentsRef.current, positionRef.current)
    if (near && near.timeMs !== positionRef.current) await seek(near.timeMs)
    return positionRef.current
  }, [seek, setIsPlaying, setPosition])

  const togglePlay = useCallback(async () => {
    const player = videoRef.current
    if (!player) return
    if (playingRef.current) {
      await pause()
      return
    }
    Keyboard.dismiss()
    setTool(null)
    if (durationMs > 0 && positionRef.current >= durationMs - 60) await seek(0)
    setIsPlaying(true)
    await player.playAsync().catch(() => setIsPlaying(false))
  }, [durationMs, pause, seek, setIsPlaying])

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
      const near = findMoment(momentsRef.current, ms)
      void seek(near ? near.timeMs : ms)
    },
    [seek]
  )

  const current = playing ? undefined : findMoment(moments, positionMs)

  const markers = useMemo<TimelineMarker[]>(
    () =>
      moments.flatMap((m) => {
        const marker = markerTone(m)
        return marker ? [{ timeMs: m.timeMs, tone: marker }] : []
      }),
    [moments]
  )

  const selectTool = useCallback(
    async (next: Exclude<Tool, null>) => {
      if (tool === next) {
        setTool(null)
        return
      }
      Keyboard.dismiss()
      await pause()
      setTool(next)
    },
    [pause, tool]
  )

  const selectTone = useCallback(
    async (next: Tone) => {
      setTone(next)
      if (tool !== 'pencil') {
        await pause()
        setTool('pencil')
      }
    },
    [pause, tool]
  )

  const editCurrent = useCallback(
    (fn: (m: Moment) => Moment) => {
      changeMoments((prev) => updateMoment(prev, positionRef.current, fn))
    },
    [changeMoments]
  )

  const addStroke = useCallback(
    (stroke: Stroke) => editCurrent((m) => commitStrokes(m, [...m.strokes, stroke])),
    [editCurrent]
  )
  const eraseStroke = useCallback(
    (id: string) =>
      editCurrent((m) =>
        m.strokes.some((s) => s.id === id)
          ? commitStrokes(
              m,
              m.strokes.filter((s) => s.id !== id)
            )
          : m
      ),
    [editCurrent]
  )

  const stepZoom = useCallback(
    (dir: 1 | -1) => {
      setZoom((z) => {
        const scale =
          dir > 0
            ? (ZOOM_STEPS.find((s) => s > z.scale + 0.01) ?? ZOOM_MAX)
            : ([...ZOOM_STEPS].reverse().find((s) => s < z.scale - 0.01) ?? ZOOM_MIN)
        const k = scale / z.scale
        return clampZoom({ scale, x: z.x * k, y: z.y * k }, canvasW, canvasH)
      })
    },
    [canvasH, canvasW]
  )

  const addComment = useCallback(
    (at: number, text: string, commentTone: Tone) => {
      changeMoments((prev) =>
        updateMoment(prev, at, (m) => ({
          ...m,
          comments: [...m.comments, { id: nextId(), text, tone: commentTone, imageUri: '' }],
        }))
      )
    },
    [changeMoments]
  )

  const sendComment = useCallback(
    async (commentTone: Tone) => {
      const text = (commentTone === 'good' ? goodDraft : badDraft).trim()
      if (!text) return
      if (commentTone === 'good') setGoodDraft('')
      else setBadDraft('')
      Keyboard.dismiss()
      addComment(await pause(), text, commentTone)
    },
    [addComment, badDraft, goodDraft, pause]
  )

  const discardComment = useCallback(() => {
    if (!discardId) return
    changeMoments((prev) =>
      prev.map((m) => {
        const target = m.comments.find((c) => c.id === discardId)
        if (!target) return m
        const comments = m.comments.filter((c) => c.id !== discardId)
        // Keep a previously submitted drawing even when its comment goes.
        if (target.imageUri) {
          comments.push({ id: nextId(), text: '', tone: target.tone, imageUri: target.imageUri })
        }
        return { ...m, comments }
      })
    )
    setDiscardId(null)
  }, [changeMoments, discardId])

  const captureMoment = useCallback(
    async (m: Moment): Promise<string> => {
      let uri = m.savedImage ? displayUri(m.savedImage) : ''
      if (!uri && videoUri) {
        const time = durationMs > 0 ? Math.min(m.timeMs, Math.max(0, durationMs - 50)) : m.timeMs
        uri = (await getThumbnailAsync(videoUri, { time, quality: 0.9 })).uri
      }
      if (!uri) throw new Error('missing-frame')
      const loaded = new Promise<void>((resolve) => {
        captureLoaded.current = resolve
      })
      setCapture({ key: m.timeMs, uri, strokes: m.strokes })
      await Promise.race([loaded, wait(4000)])
      captureLoaded.current = null
      await wait(120)
      const { w, h } = canvasSize.current
      // view-shot sizes Android captures in pixels and iOS captures in points.
      const unit = Platform.OS === 'ios' ? PixelRatio.get() : 1
      const scale = Math.min(PixelRatio.get(), CAPTURE_MAX_PX / Math.max(w, h)) / unit
      const base64 = await captureRef(captureView, {
        format: 'jpg',
        quality: 0.7,
        result: 'base64',
        width: Math.round(w * scale),
        height: Math.round(h * scale),
      })
      if (!base64) throw new Error('capture-failed')
      return base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`
    },
    [durationMs, videoUri]
  )

  const submit = useCallback(async () => {
    if (submitting) return
    Keyboard.dismiss()
    setSubmitting(true)
    setTool(null)
    try {
      const at = await pause()
      if (goodDraft.trim()) {
        addComment(at, goodDraft.trim(), 'good')
        setGoodDraft('')
      }
      if (badDraft.trim()) {
        addComment(at, badDraft.trim(), 'wrong')
        setBadDraft('')
      }

      const annotations: SubmitAnnotation[] = []
      for (const m of momentsRef.current) {
        if (!m.strokes.length) {
          for (const c of m.comments) {
            annotations.push({ imageUri: c.imageUri, comment: c.text, timeMs: m.timeMs, tone: c.tone })
          }
          continue
        }
        const imageUri = await captureMoment(m)
        const texts = m.comments.filter((c) => c.text)
        if (!texts.length) {
          const marker = markerTone(m)
          annotations.push({
            imageUri,
            comment: '',
            timeMs: m.timeMs,
            tone: marker === 'good' ? 'good' : 'wrong',
          })
          continue
        }
        texts.forEach((c, i) =>
          annotations.push({ imageUri: i === 0 ? imageUri : '', comment: c.text, timeMs: m.timeMs, tone: c.tone })
        )
      }
      setCapture(null)

      if (!annotations.length && !review?.coachFeedbackText?.trim()) {
        Alert.alert(t('coachReview.emptyTitle'), t('coachReview.emptyBody'))
        return
      }

      const body = await submitReview(reviewId, (review?.coachFeedbackText ?? '').trim(), annotations)
      if (!body?.ok) {
        Alert.alert(t('coachFlow.submitFailed'), body?.error || t('coachFlow.submitFailed'))
        return
      }
      allowLeave.current = true
      await clearReviewDraft(reviewId)
      Alert.alert(t('coachFlow.reviewSent'), t('coachFlow.reviewSentBody'), [
        { text: t('commonAlerts.ok'), onPress: () => navigation.goBack() },
      ])
    } catch (e) {
      console.warn('[CoachReview] submit failed', e)
      Alert.alert(t('coachFlow.submitFailed'), t('coachReview.captureFailed'))
    } finally {
      setCapture(null)
      setSubmitting(false)
    }
  }, [addComment, badDraft, captureMoment, goodDraft, navigation, pause, review?.coachFeedbackText, reviewId, submitting, t])

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t('coachReview.backToStudent')}
      >
        <Ionicons name="chevron-back" size={24} color={MUTED} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => navigation.navigate('ProSubscription')}
        activeOpacity={0.7}
        accessibilityLabel="Open Pro subscription"
      >
        <LocalSvgAsset assetModule={PRO_BADGE} width={65} height={24} scopeIds />
      </TouchableOpacity>
    </View>
  )

  if (loading || !review) {
    return (
      <View style={styles.root}>
        {topBar}
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#00BBFF" />
        </View>
        <MainTabBarChrome activeTab="MyCoach" />
      </View>
    )
  }

  const scrub = { positionMs, durationMs, onScrub, onScrubEnd }
  const shownComments = current?.comments.filter((c) => c.text) ?? []
  const shownTime = current?.timeMs ?? positionMs

  const commentField = (fieldTone: Tone) => {
    const good = fieldTone === 'good'
    return (
      <View style={styles.field}>
        <TextInput
          value={good ? goodDraft : badDraft}
          onChangeText={good ? setGoodDraft : setBadDraft}
          onFocus={() => void pause()}
          placeholder={t(good ? 'coachReview.goodComments' : 'coachReview.badComments')}
          placeholderTextColor={MUTED}
          testID={good ? TEST_IDS.coachReviewGood : TEST_IDS.coachReviewBad}
          multiline
          scrollEnabled={false}
          maxLength={1200}
          style={[styles.input, { fontFamily: theme.regularFont }]}
        />
        <TouchableOpacity
          onPress={() => void sendComment(fieldTone)}
          testID={good ? TEST_IDS.coachReviewSendGood : TEST_IDS.coachReviewSendBad}
          activeOpacity={0.85}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t(good ? 'coachReview.sendGoodComment' : 'coachReview.sendBadComment')}
        >
          <LocalSvgAsset
            assetModule={good ? TOOL_ICONS.saveGood : TOOL_ICONS.saveBad}
            width={32}
            height={32}
            scopeIds
          />
        </TouchableOpacity>
      </View>
    )
  }

  return (
    <View style={styles.root}>
      {topBar}
      <KeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEnabled={!gesturing && !submitting}
        bottomOffset={insets.bottom + 12}
      >
        <View style={{ width: canvasW, height: canvasH }}>
          <DrawingCanvas
            width={canvasW}
            height={canvasH}
            savedImage={current?.savedImage ? displayUri(current.savedImage) : null}
            strokes={current?.strokes ?? NO_STROKES}
            tool={tool}
            tone={tone}
            zoom={zoom}
            onZoom={setZoom}
            onAddStroke={addStroke}
            onEraseStroke={eraseStroke}
            onGesture={setGesturing}
          >
            {videoUri ? (
              <Video
                ref={videoRef}
                source={{ uri: videoUri }}
                style={StyleSheet.absoluteFill}
                resizeMode={ResizeMode.COVER}
                shouldPlay={false}
                isLooping={false}
                progressUpdateIntervalMillis={50}
                onLoad={(status) => {
                  if (!status.isLoaded) return
                  setVideoReady(true)
                  if (status.durationMillis) setDurationMs(status.durationMillis)
                  if (restoreAt.current != null) {
                    const at = Math.min(restoreAt.current, status.durationMillis ?? restoreAt.current)
                    restoreAt.current = null
                    setPosition(at)
                    void videoRef.current?.setPositionAsync(at, SEEK).catch(() => undefined)
                  }
                }}
                onReadyForDisplay={() => setVideoReady(true)}
                onError={() => setVideoReady(true)}
                onPlaybackStatusUpdate={onStatus}
              />
            ) : null}
          </DrawingCanvas>

          {!videoReady ? (
            <View style={styles.videoCover} pointerEvents="none">
              <ActivityIndicator color="#00BBFF" size="large" />
            </View>
          ) : null}

          <View style={styles.overlay} pointerEvents="box-none">
            <View style={styles.toolbar} pointerEvents="box-none">
              <ToolGroup>
                <ToolButton
                  icon={TOOL_ICONS.undo}
                  label={t('coachReview.undo')}
                  disabled={!current?.undo.length}
                  onPress={() => editCurrent(undoStroke)}
                />
                <ToolButton
                  icon={TOOL_ICONS.redo}
                  label={t('coachReview.redo')}
                  disabled={!current?.redo.length}
                  onPress={() => editCurrent(redoStroke)}
                />
              </ToolGroup>
              <ToolGroup>
                <ToolButton
                  icon={TOOL_ICONS.zoomOut}
                  label={t('coachReview.zoomOut')}
                  onPress={() => stepZoom(-1)}
                />
                <ToolButton
                  icon={TOOL_ICONS.zoomIn}
                  label={t('coachReview.zoomIn')}
                  onPress={() => stepZoom(1)}
                />
                <ToolToggle
                  kind="pencil"
                  active={tool === 'pencil'}
                  label={t('coachReview.draw')}
                  onPress={() => void selectTool('pencil')}
                />
                <ToolToggle
                  kind="eraser"
                  active={tool === 'eraser'}
                  label={t('coachReview.erase')}
                  onPress={() => void selectTool('eraser')}
                />
              </ToolGroup>
            </View>
            <PlayBar
              {...scrub}
              playing={playing}
              onTogglePlay={() => void togglePlay()}
              markers={markers}
              playLabel={t('coachReview.play')}
              pauseLabel={t('coachReview.pause')}
            />
          </View>

          {capture ? (
            <View style={StyleSheet.absoluteFill}>
              <View
                ref={captureView}
                collapsable={false}
                style={[styles.captureFrame, { width: canvasW, height: canvasH }]}
              >
                <Image
                  key={capture.key}
                  source={{ uri: capture.uri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  fadeDuration={0}
                  onLoad={() => captureLoaded.current?.()}
                  onError={() => captureLoaded.current?.()}
                />
                <StrokeLayer strokes={capture.strokes} width={canvasW} height={canvasH} />
              </View>
              <View style={[styles.videoCover, styles.captureCover]}>
                <ActivityIndicator color="#00BBFF" size="large" />
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <View style={styles.commentAt}>
              <Text allowFontScaling={false} style={[styles.commentAtLabel, { fontFamily: theme.regularFont }]}>
                {t('coachReview.commentAt')}
              </Text>
              <Text allowFontScaling={false} style={[styles.commentAtTime, { fontFamily: theme.mediumFont }]}>
                {formatClock(shownTime)}
              </Text>
            </View>
            <ProgressWedge {...scrub} />
            <View style={styles.colors}>
              <ColorDot
                color={C_GOOD}
                selected={tone === 'good'}
                label={t('coachReview.good')}
                onPress={() => void selectTone('good')}
              />
              <ColorDot
                color={C_WRONG}
                selected={tone === 'wrong'}
                label={t('coachReview.wrong')}
                onPress={() => void selectTone('wrong')}
              />
            </View>
          </View>

          {commentField('good')}
          {commentField('wrong')}

          {shownComments.length ? (
            <Text allowFontScaling={false} style={[styles.commentsHeading, { fontFamily: theme.mediumFont }]}>
              {t('coachReview.comments')}
            </Text>
          ) : null}
          {shownComments.map((c) => (
            <View key={c.id} style={[styles.savedComment, { borderColor: toneColor(c.tone) }]}>
              <Text allowFontScaling={false} style={[styles.commentText, { fontFamily: theme.regularFont }]}>
                {c.text}
              </Text>
              <TouchableOpacity
                onPress={() => setDiscardId(c.id)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('coachReview.discard')}
              >
                <LocalSvgAsset assetModule={TOOL_ICONS.bin} width={20} height={20} />
              </TouchableOpacity>
            </View>
          ))}

          <GlowButton
            label={t('coachReview.submitReviews')}
            onPress={() => void submit()}
            testID={TEST_IDS.coachReviewSubmit}
            loading={submitting}
            arrow
            height={56}
            radius={28}
            style={styles.submit}
          />
        </View>
      </KeyboardAwareScrollView>
      <MainTabBarChrome activeTab="MyCoach" onBeforeLeave={requestLeave} />
      <StudentConfirmModal
        visible={discardId != null}
        title={t('coachReview.discardTitle')}
        body={t('coachReview.discardBody')}
        cancelLabel={t('coachReview.back')}
        confirmLabel={t('coachReview.discard')}
        onCancel={() => setDiscardId(null)}
        onConfirm={discardComment}
        fitLabels
      />
      <StudentConfirmModal
        visible={leaveAction != null}
        title={t('coachReview.leaveTitle')}
        body={t('coachReview.leaveBody')}
        cancelLabel={t('coachReview.leaveStay')}
        confirmLabel={t('coachReview.leaveSave')}
        confirming={savingDraft}
        onCancel={() => {
          if (!savingDraft) setLeaveAction(null)
        }}
        onConfirm={() => void leaveAndSave()}
        fitLabels
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 20 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#04102A',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 102, 255, 0.3)',
  },
  videoCover: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  captureFrame: { backgroundColor: '#000000', overflow: 'hidden' },
  captureCover: { backgroundColor: 'rgba(3,10,23,0.75)' },
  overlay: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 10 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between' },
  body: { paddingHorizontal: 12, paddingTop: 14, gap: 10 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  commentAt: { minWidth: 72 },
  commentAtLabel: { color: MUTED, fontSize: 12 },
  commentAtTime: { color: '#FFFFFF', fontSize: 16, marginTop: 2 },
  colors: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  commentsHeading: { color: '#FFFFFF', fontSize: 14, marginTop: 4 },
  savedComment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: '#04102A',
  },
  commentText: { flex: 1, color: '#E8F0FF', fontSize: 13, lineHeight: 18 },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(0, 119, 255, 0.45)',
    borderRadius: 16,
    backgroundColor: '#04102A',
  },
  input: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 18,
    minHeight: 32,
    paddingTop: 7,
    paddingBottom: 7,
    textAlignVertical: 'top',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : {}),
  },
  submit: { marginTop: 6 },
})
