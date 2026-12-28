import React, { useCallback, useContext, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  TouchableOpacity,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native'
import { Video, ResizeMode } from 'expo-av'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Polygon } from 'react-native-svg'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import type { MyCoachTabStackParamList } from '../navigation/types'
import { MyCoachScoreRing } from './myCoach/ScoreRing'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { UI } from '../components/ui'
import { EntranceView, usePageFocusKey } from '../components/PageEntrance'
import { useTranslation } from 'react-i18next'
import { profileImageSource } from '../lib/defaultProfilePicture'
import { fetchPendingCoachReviewIdForStudent } from '../lib/coachStudentPendingReview'
import { fetchStudentUploadsForCoach, type StudentUploadRow } from '../lib/coachStudentUploadsApi'
import { getMainStackNavigation } from '../lib/mainStackNavigation'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import { DOMAIN } from '../../constants'

const BG = '#030A17'
const MUTED = '#86A7D2'
const WRONG = '#FF005D'
const GOOD = '#00FFC3'
const NEWVIDEO_SVG = require('../../assets/mystudents/newvid.svg')
const MESSAGE_SVG = require('../../assets/mystudents/msg.svg')
const MESSAGE_PLAIN_SVG = require('../../assets/mystudents/student-message.svg')
const UPLOAD_ICON_SVG = require('../../assets/mystudents/upload.svg')
const PLAY_BUTTON_SVG = require('../../assets/mystudents/playbutton.svg')
const GOOD_COMMENT_ICON = require('../../assets/videoanalysis/good.svg')
const BAD_COMMENT_ICON = require('../../assets/videoanalysis/bad.svg')
const MIXED_COMMENT_ICON = require('../../assets/videoanalysis/comments.svg')

const ACTUAL_SCORE = '#2AB4FF'
const LAST_SCORE = '#3D58FF'
const TILE_BG = '#001435'
const TILE_BORDER = '#062C7B'

type Nav = NativeStackNavigationProp<MyCoachTabStackParamList, 'StudentProfile'>
type R = RouteProp<MyCoachTabStackParamList, 'StudentProfile'>

type ScheduleDay = {
  key: string
  label: string
  time?: string
  active?: boolean
}

type UploadItem = {
  id: string
  reviewId: string | null
  techniqueAnalysisId: string | null
  videoPath: string
  title: string
  subtitle?: string | 'coach'
  score: number | null
  lastScore?: number
  comments?: number
  commentTone?: 'good' | 'bad' | 'both'
  status: 'good' | 'bad' | 'both' | 'coach'
}

function deriveCommentTone(
  goodCount: number,
  badCount: number
): UploadItem['commentTone'] {
  if (goodCount <= 0 && badCount <= 0) return undefined
  if (goodCount > 0 && badCount > 0) return 'both'
  if (badCount > 0) return 'bad'
  return 'good'
}

function mapUploadRow(row: {
  id: string
  kind: string
  reviewId: string | null
  techniqueAnalysisId?: string | null
  videoPath: string
  title: string
  subtitle: string | null
  score: number | null
  lastScore: number | null
  commentCount: number
  goodCommentCount: number
  badCommentCount: number
}): UploadItem {
  const comments = row.commentCount > 0 ? row.commentCount : undefined
  const commentTone = deriveCommentTone(row.goodCommentCount, row.badCommentCount)
  let status: UploadItem['status'] = 'good'
  if (row.kind === 'coach_sent' || row.subtitle === 'coach') {
    status = 'coach'
  } else if (commentTone === 'both') {
    status = 'both'
  } else if (commentTone === 'bad') {
    status = 'bad'
  } else if (commentTone === 'good') {
    status = 'good'
  }
  return {
    id: row.id,
    reviewId: row.reviewId,
    techniqueAnalysisId: row.techniqueAnalysisId ?? null,
    videoPath: row.videoPath,
    title: displayTrainShotTitle({ strokeLabel: row.title, strokeName: row.title }),
    subtitle: row.subtitle === 'coach' ? 'coach' : row.subtitle ?? undefined,
    score: row.score,
    lastScore: row.lastScore ?? undefined,
    comments,
    commentTone,
    status,
  }
}

/** Temporary: show the coach-sent video as if the student uploaded it, so the scored tile can be designed. */
const PREVIEW_STUDENT_UPLOAD_TILES = true

function previewStudentUploadTile(
  row: StudentUploadRow,
  variant: 'current-higher' | 'last-higher'
): UploadItem {
  const currentHigher = variant === 'current-higher'
  return {
    id: `preview-${variant}-${row.id}`,
    reviewId: null,
    techniqueAnalysisId: row.techniqueAnalysisId ?? null,
    videoPath: row.videoPath,
    title: displayTrainShotTitle({
      strokeLabel: currentHigher ? row.title : 'Overhead Volley',
      strokeName: currentHigher ? row.title : 'Overhead Volley',
    }),
    score: currentHigher ? 92 : 36,
    lastScore: currentHigher ? 78 : 70,
    comments: currentHigher ? 16 : 2,
    commentTone: currentHigher ? 'both' : 'good',
    status: currentHigher ? 'both' : 'good',
  }
}

function videoUri(path: string): string {
  const base = DOMAIN.replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base}${p}`
}

const WEEKDAY_BASE: Pick<ScheduleDay, 'key' | 'label'>[] = [
  { key: 'm', label: 'M' },
  { key: 'tu', label: 'T' },
  { key: 'w', label: 'W' },
  { key: 'th', label: 'T' },
  { key: 'f', label: 'F' },
  { key: 'sa', label: 'S' },
  { key: 'su', label: 'S' },
]

function mondayLocal(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const day = x.getDay()
  const diff = day === 0 ? -6 : 1 - day
  x.setDate(x.getDate() + diff)
  x.setHours(0, 0, 0, 0)
  return x
}

function formatScheduleTime(d: Date): string {
  const h = d.getHours()
  const m = d.getMinutes()
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Mon=0 … Sun=6 — highlight days with student uploads in the current calendar week. */
function buildWeeklyScheduleFromUploads(rows: StudentUploadRow[]): ScheduleDay[] {
  const mon = mondayLocal(new Date())
  const next = new Date(mon)
  next.setDate(mon.getDate() + 7)

  const latestByDay = new Map<number, Date>()
  for (const row of rows) {
    if (row.kind !== 'student_upload') continue
    const d = new Date(row.createdAt)
    if (Number.isNaN(d.getTime())) continue
    const t = d.getTime()
    if (t < mon.getTime() || t >= next.getTime()) continue
    const idx = (d.getDay() + 6) % 7
    const existing = latestByDay.get(idx)
    if (!existing || d > existing) latestByDay.set(idx, d)
  }

  return WEEKDAY_BASE.map((day, idx) => {
    const uploadAt = latestByDay.get(idx)
    return {
      ...day,
      active: !!uploadAt,
      time: uploadAt ? formatScheduleTime(uploadAt) : undefined,
    }
  })
}

const NEWVIDEO_ROW_H = 13
const NEWVIDEO_ROW_W = 72
const MESSAGE_ICON = 14

const UPLOAD_ROW_H = 112
const PROFILE_AVATAR_SIZE = 72
const UPLOAD_BTN_W = 203
const UPLOAD_BTN_H = 40

function clampScore(n: number) {
  return Math.max(0, Math.min(100, n))
}

function UploadCommentIcon({ tone }: { tone: NonNullable<UploadItem['commentTone']> }) {
  if (tone === 'both') {
    return <LocalSvgAsset assetModule={MIXED_COMMENT_ICON} width={12} height={8} />
  }
  if (tone === 'bad') {
    return <LocalSvgAsset assetModule={BAD_COMMENT_ICON} width={8} height={8} />
  }
  return <LocalSvgAsset assetModule={GOOD_COMMENT_ICON} width={8} height={8} />
}

function ScoreTriangle({ pct, color }: { pct: number; color: string }) {
  return (
    <View pointerEvents="none" style={[styles.uploadScoreTriangle, { left: `${pct}%` }]}>
      <Svg width={8} height={6}>
        <Polygon points="0,0 8,0 4,6" fill={color} />
      </Svg>
    </View>
  )
}

function UploadScoreBar({
  score,
  lastScore,
  label,
  labelFont,
}: {
  score: number
  lastScore?: number
  label: string
  labelFont: string
}) {
  const actual = clampScore(score)
  const last = typeof lastScore === 'number' ? clampScore(lastScore) : null
  const lastIsHigher = last != null && last > actual
  return (
    <View style={styles.uploadScoreWrap}>
      <View style={styles.uploadScoreMarkers}>
        {lastIsHigher ? <ScoreTriangle pct={last} color={LAST_SCORE} /> : null}
        <ScoreTriangle pct={actual} color={ACTUAL_SCORE} />
      </View>
      <View style={styles.uploadScoreTrack}>
        {lastIsHigher ? <View style={[styles.uploadScoreFillLast, { width: `${last}%` }]} /> : null}
        <View style={[styles.uploadScoreFillActual, { width: `${actual}%` }]} />
      </View>
      <Text allowFontScaling={false} style={[styles.uploadScoreLabel, { fontFamily: labelFont }]}>
        {label}
      </Text>
    </View>
  )
}

function UploadCard({
  item,
  cardWidth,
  fonts,
  t,
  onPress,
}: {
  item: UploadItem
  cardWidth: number
  fonts: { semiBoldFont: string; mediumFont: string; regularFont: string }
  t: (key: string, opts?: Record<string, unknown>) => string
  onPress?: () => void
}) {
  const thumbW = Math.max(92, Math.round(cardWidth * 0.32))
  const hasScore = typeof item.score === 'number'
  const coachSent = item.status === 'coach'

  return (
    <Pressable
      style={[styles.uploadCard, { width: cardWidth }]}
      onPress={onPress}
      disabled={!onPress}
      android_ripple={{ color: 'rgba(255,255,255,0.08)' }}
    >
      <View style={[styles.uploadThumbCol, { width: thumbW, minHeight: UPLOAD_ROW_H }]}>
        <Video
          source={{ uri: videoUri(item.videoPath) }}
          style={styles.uploadThumb}
          resizeMode={ResizeMode.COVER}
          useNativeControls={false}
          isLooping={false}
          shouldPlay={false}
        />
        <View style={styles.uploadPlayOverlay} pointerEvents="none">
          <LocalSvgAsset assetModule={PLAY_BUTTON_SVG} width={24} height={28} />
        </View>
      </View>
      <View style={[styles.uploadPanel, { minHeight: UPLOAD_ROW_H }, coachSent && styles.uploadPanelCoach]}>
        <View style={styles.uploadTopRow}>
          <View style={styles.uploadTitleCol}>
            <Text
              allowFontScaling={false}
              numberOfLines={2}
              style={[styles.uploadTitle, { fontFamily: fonts.semiBoldFont }]}
            >
              {item.title}
            </Text>
            {item.subtitle === 'coach' ? (
              <View style={styles.uploadCoachRow}>
                <Ionicons name="person-circle-outline" size={13} color="#5B9DFF" />
                <Text allowFontScaling={false} style={[styles.uploadCoachTxt, { fontFamily: fonts.regularFont }]}>
                  {t('studentProfile.uploadByCoach')}
                </Text>
              </View>
            ) : item.subtitle ? (
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.uploadSubtitle, { fontFamily: fonts.regularFont }]}>
                {item.subtitle}
              </Text>
            ) : null}
          </View>
          {item.comments != null && item.comments > 0 && item.commentTone ? (
            <View style={styles.uploadCommentsPill}>
              <UploadCommentIcon tone={item.commentTone} />
              <Text allowFontScaling={false} style={[styles.uploadComments, { fontFamily: fonts.mediumFont }]}>
                {t('studentProfile.comments', { count: item.comments })}
              </Text>
            </View>
          ) : null}
        </View>
        {coachSent ? null : (
          <View style={styles.uploadScoreSection}>
            <View style={styles.uploadScoreBarRow}>
              {hasScore ? (
                <UploadScoreBar
                  score={item.score!}
                  lastScore={item.lastScore}
                  label={t('playlist.score')}
                  labelFont={fonts.regularFont}
                />
              ) : (
                <View style={styles.uploadScoreWrap}>
                  <View style={[styles.uploadScoreTrack, { justifyContent: 'center' }]}>
                    <Text allowFontScaling={false} style={[styles.uploadScorePending, { fontFamily: fonts.semiBoldFont }]}>
                      —
                    </Text>
                  </View>
                  <Text allowFontScaling={false} style={[styles.uploadScoreLabel, { fontFamily: fonts.regularFont }]}>
                    {t('playlist.score')}
                  </Text>
                </View>
              )}
              <Text allowFontScaling={false} style={[styles.uploadScoreNum, { fontFamily: fonts.semiBoldFont }]}>
                {hasScore ? String(Math.round(item.score!)) : '—'}
              </Text>
            </View>
          </View>
        )}
      </View>
      <View pointerEvents="none" style={styles.uploadCardInset} />
    </Pressable>
  )
}

export function StudentProfileScreen() {
  const { t } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const { width: winW } = useWindowDimensions()

  const {
    peerUserId,
    peerName,
    peerLocation,
    actualScore,
    lastScore,
    peerImageUri,
    pendingCoachReviewId: initialPendingCoachReviewId,
    showNewVideoBadge: _showNewVideoBadge,
    hasUnreadMessage,
  } = route.params

  const [pendingCoachReviewId, setPendingCoachReviewId] = useState<string | null>(
    typeof initialPendingCoachReviewId === 'string' && initialPendingCoachReviewId.trim().length > 0
      ? initialPendingCoachReviewId.trim()
      : null
  )
  const [uploadRows, setUploadRows] = useState<StudentUploadRow[]>([])
  const [uploadsLoading, setUploadsLoading] = useState(true)

  const uploads = useMemo(() => {
    const mapped = uploadRows.map(mapUploadRow)
    if (!PREVIEW_STUDENT_UPLOAD_TILES) return mapped
    const coachVideos = uploadRows.filter((row) => row.kind === 'coach_sent')
    if (coachVideos.length === 0) return mapped
    const source = coachVideos[0]
    return [
      previewStudentUploadTile(source, 'current-higher'),
      previewStudentUploadTile(source, 'last-higher'),
      ...mapped.filter((item) => item.status !== 'coach'),
    ]
  }, [uploadRows])
  const weeklySchedule = useMemo(() => buildWeeklyScheduleFromUploads(uploadRows), [uploadRows])

  const loadUploads = useCallback(async () => {
    setUploadsLoading(true)
    try {
      const rows = await fetchStudentUploadsForCoach(peerUserId)
      setUploadRows(rows)
    } finally {
      setUploadsLoading(false)
    }
  }, [peerUserId])

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      void fetchPendingCoachReviewIdForStudent(peerUserId).then((id) => {
        if (!cancelled) setPendingCoachReviewId(id)
      })
      void loadUploads()
      return () => {
        cancelled = true
      }
    }, [peerUserId, loadUploads])
  )

  const showUnreadMessage = hasUnreadMessage === true

  const focusKey = usePageFocusKey()

  const fonts = useMemo(
    () => ({
      regularFont: theme.regularFont,
      mediumFont: theme.mediumFont,
      semiBoldFont: theme.semiBoldFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const peerAvatarSource = profileImageSource(peerImageUri)
  const horizontalPad = 20
  const cardWidth = winW - horizontalPad * 2

  const onUploadVideo = useCallback(() => {
    navigation.navigate('StudentShotCategory', {
      peerUserId,
      peerName,
      peerLocation,
      actualScore,
      lastScore,
      peerImageUri,
      pendingCoachReviewId,
      showNewVideoBadge: !!pendingCoachReviewId,
    })
  }, [
    navigation,
    peerUserId,
    peerName,
    peerLocation,
    actualScore,
    lastScore,
    peerImageUri,
    pendingCoachReviewId,
  ])

  const onOpenUpload = useCallback(
    (item: UploadItem) => {
      if (item.status !== 'coach') {
        const analyzedFallback = uploadRows.find(
          (row) => row.kind === 'student_upload' && !!row.techniqueAnalysisId
        )
        const fallback = !item.techniqueAnalysisId ? analyzedFallback : undefined
        navigation.navigate('CoachStudentUpload', {
          peerUserId,
          peerName,
          peerLocation,
          actualScore,
          lastScore,
          peerImageUri,
          pendingCoachReviewId,
          showNewVideoBadge: !!pendingCoachReviewId,
          hasUnreadMessage: showUnreadMessage,
          shotTitle: fallback
            ? displayTrainShotTitle({
                strokeLabel: fallback.title,
                strokeName: fallback.title,
              })
            : item.title,
          videoPath: fallback ? fallback.videoPath : item.videoPath,
          analysisId: item.techniqueAnalysisId ?? fallback?.techniqueAnalysisId ?? null,
        })
        return
      }
      if (!item.reviewId) return
      const stack = getMainStackNavigation(navigation)
      if (stack) {
        stack.navigate('CoachReviewEditor', { reviewId: item.reviewId })
      }
    },
    [
      navigation,
      uploadRows,
      peerUserId,
      peerName,
      peerLocation,
      actualScore,
      lastScore,
      peerImageUri,
      pendingCoachReviewId,
      showUnreadMessage,
    ]
  )

  const onOpenChat = useCallback(() => {
    navigation.navigate('CoachStudentChat', {
      peerUserId,
      peerName,
      peerLocation,
      actualScore,
      lastScore,
      peerImageUri,
      pendingCoachReviewId,
      showNewVideoBadge: !!pendingCoachReviewId,
      hasUnreadMessage: showUnreadMessage,
    })
  }, [
    navigation,
    peerUserId,
    peerName,
    peerLocation,
    actualScore,
    lastScore,
    peerImageUri,
    pendingCoachReviewId,
    showUnreadMessage,
  ])

  const onOpenNewVideo = useCallback(() => {
    if (!pendingCoachReviewId) return
    const stack = getMainStackNavigation(navigation)
    if (stack) {
      stack.navigate('CoachReviewEditor', { reviewId: pendingCoachReviewId })
    }
  }, [navigation, pendingCoachReviewId])

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 32 + insets.bottom + 74 }}
        showsVerticalScrollIndicator={false}
      >
        <EntranceView index={0} replayKey={focusKey} style={[styles.topBar, { paddingHorizontal: horizontalPad }]}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            activeOpacity={0.85}
            style={styles.backRow}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel={t('coachChat.backToStudents')}
          >
            <Ionicons name="chevron-back" size={22} color={MUTED} />
            <Text allowFontScaling={false} style={[styles.backLabel, { fontFamily: fonts.regularFont }]}>
              {t('coachChat.backToStudents')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => void onUploadVideo()}
            accessibilityRole="button"
            accessibilityLabel={t('studentProfile.uploadNewVideo')}
          >
            <LinearGradient
              colors={[...UI.btnPrimaryGradient]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.uploadBtn}
            >
              <LocalSvgAsset assetModule={UPLOAD_ICON_SVG} width={16} height={16} />
              <Text allowFontScaling={false} style={[styles.uploadBtnTxt, { fontFamily: fonts.mediumFont }]}>
                {t('studentProfile.uploadNewVideo')}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </EntranceView>

        <EntranceView index={1} replayKey={focusKey} style={[styles.legendBar, { paddingHorizontal: horizontalPad }]}>
          <Text allowFontScaling={false} style={[styles.studentLabel, { fontFamily: fonts.regularFont }]}>
            {t('coachChat.student')}
          </Text>
          <View style={styles.legendRight}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#2AB4FF' }]} />
              <Text allowFontScaling={false} style={[styles.mutedLabel, { fontFamily: fonts.regularFont }]}>
                {t('myCoach.actualScore')}
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#3D58FF' }]} />
              <Text allowFontScaling={false} style={[styles.mutedLabel, { fontFamily: fonts.regularFont }]}>
                {t('myCoach.lastScore')}
              </Text>
            </View>
          </View>
        </EntranceView>

        <EntranceView index={2} replayKey={focusKey} style={[styles.studentCard, { paddingHorizontal: horizontalPad }]}>
          <Image source={peerAvatarSource} style={styles.studentAvatar} resizeMode="cover" />
          <View style={styles.studentInfo}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.studentName, { fontFamily: fonts.semiBoldFont }]}>
              {peerName}
            </Text>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.studentLocation, { fontFamily: fonts.regularFont }]}>
              {peerLocation}
            </Text>
            <View style={styles.studentMetaRow}>
              <TouchableOpacity
                onPress={onOpenChat}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={t('myCoach.swipeMessage')}
              >
                <LocalSvgAsset
                  assetModule={showUnreadMessage ? MESSAGE_SVG : MESSAGE_PLAIN_SVG}
                  width={MESSAGE_ICON}
                  height={MESSAGE_ICON}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onOpenNewVideo}
                activeOpacity={0.85}
                disabled={!pendingCoachReviewId}
                accessibilityRole={pendingCoachReviewId ? 'button' : undefined}
                accessibilityLabel={t('myCoach.newVideo')}
                style={styles.newVideoAssetWrap}
              >
                <LocalSvgAsset assetModule={NEWVIDEO_SVG} width={NEWVIDEO_ROW_W} height={NEWVIDEO_ROW_H} />
              </TouchableOpacity>
            </View>
          </View>
          <MyCoachScoreRing
            actualScore={actualScore}
            lastScore={lastScore}
            semiBoldFont={fonts.semiBoldFont}
            size={PROFILE_AVATAR_SIZE}
          />
        </EntranceView>

        <EntranceView index={3} replayKey={focusKey} style={[styles.section, { paddingHorizontal: horizontalPad }]}>
          <Text allowFontScaling={false} style={[styles.sectionTitleMuted, { fontFamily: fonts.semiBoldFont }]}>
            {t('studentProfile.weeklySchedule')}
          </Text>
          <View style={styles.scheduleRow}>
            {weeklySchedule.map((day) => (
              <View key={day.key} style={styles.scheduleCol}>
                <View style={[styles.scheduleDayBubble, day.active && styles.scheduleDayBubbleOn]}>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.scheduleDayLabel,
                      { fontFamily: fonts.mediumFont },
                      day.active && styles.scheduleDayLabelOn,
                    ]}
                  >
                    {day.label}
                  </Text>
                </View>
                <Text allowFontScaling={false} style={[styles.scheduleTime, { fontFamily: fonts.regularFont }]}>
                  {day.time ?? ' '}
                </Text>
              </View>
            ))}
          </View>
        </EntranceView>

        <EntranceView index={4} replayKey={focusKey} style={[styles.section, { paddingHorizontal: horizontalPad }]}>
          <View style={styles.uploadsHead}>
            <Text allowFontScaling={false} style={[styles.sectionTitle, { fontFamily: fonts.semiBoldFont }]}>
              {t('studentProfile.uploads')}
            </Text>
            <View style={styles.uploadsLegend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: WRONG }]} />
                <Text allowFontScaling={false} style={[styles.legendText, { fontFamily: fonts.regularFont }]}>
                  {t('studentProfile.wrong')}
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: GOOD }]} />
                <Text allowFontScaling={false} style={[styles.legendText, { fontFamily: fonts.regularFont }]}>
                  {t('studentProfile.good')}
                </Text>
              </View>
            </View>
          </View>
          {uploadsLoading ? (
            <ActivityIndicator color="#00BBFF" style={{ marginVertical: 20 }} />
          ) : uploads.length === 0 ? (
            <Text allowFontScaling={false} style={[styles.emptyUploads, { fontFamily: fonts.regularFont }]}>
              {t('studentProfile.noUploadsYet')}
            </Text>
          ) : (
            uploads.map((item) => (
              <UploadCard
                key={item.id}
                item={item}
                cardWidth={cardWidth}
                fonts={fonts}
                t={t}
                onPress={
                  item.status !== 'coach' || item.reviewId ? () => onOpenUpload(item) : undefined
                }
              />
            ))
          )}
        </EntranceView>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: BG,
  },
  scroll: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 44,
    paddingTop: 28,
    paddingBottom: 12,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  backLabel: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 22,
    includeFontPadding: false,
  },
  uploadBtn: {
    width: UPLOAD_BTN_W,
    height: UPLOAD_BTN_H,
    borderRadius: 20,
    paddingLeft: 20,
    paddingRight: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    flexShrink: 0,
  },
  uploadBtnTxt: {
    color: UI.btnPrimaryText,
    fontSize: 14,
    lineHeight: 17,
  },
  legendBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    marginBottom: 24,
  },
  studentLabel: {
    color: MUTED,
    fontSize: 13,
  },
  mutedLabel: {
    color: MUTED,
    fontSize: 11,
  },
  legendRight: {
    flexDirection: 'row',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: 'rgba(200,220,255,0.9)',
    fontSize: 11,
  },
  studentCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 22,
  },
  studentAvatar: {
    width: PROFILE_AVATAR_SIZE,
    height: PROFILE_AVATAR_SIZE,
    borderRadius: PROFILE_AVATAR_SIZE / 2,
    borderWidth: 2,
    borderColor: '#2AB4FF',
  },
  studentInfo: {
    flex: 1,
    minWidth: 0,
  },
  studentName: {
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 26,
  },
  studentLocation: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 16,
    marginTop: 0,
  },
  studentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  newVideoAssetWrap: {
    alignSelf: 'flex-start',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 22,
    marginBottom: 14,
  },
  sectionTitleMuted: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 18,
    marginBottom: 10,
  },
  scheduleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  scheduleCol: {
    alignItems: 'center',
    flex: 1,
  },
  scheduleDayBubble: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  scheduleDayBubbleOn: {
    backgroundColor: ACTUAL_SCORE,
  },
  scheduleDayLabel: {
    color: 'rgba(148,163,184,0.9)',
    fontSize: 11,
  },
  scheduleDayLabelOn: {
    color: '#FFFFFF',
  },
  scheduleTime: {
    marginTop: 5,
    minHeight: 12,
    color: 'rgba(200,220,255,0.85)',
    fontSize: 8,
    textAlign: 'center',
  },
  uploadsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  uploadsLegend: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyUploads: {
    color: 'rgba(232,240,255,0.55)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  uploadCard: {
    flexDirection: 'row',
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 12,
    backgroundColor: TILE_BG,
    borderWidth: 2,
    borderColor: TILE_BORDER,
    alignItems: 'stretch',
  },
  uploadCardInset: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 18,
    boxShadow: '0px 0px 20px 0px #0048FF80 inset',
  },
  uploadThumbCol: {
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  uploadThumb: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  uploadPlayOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  uploadPanel: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'transparent',
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
  },
  uploadPanelCoach: {
    justifyContent: 'center',
  },
  uploadTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  uploadTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  uploadTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 22,
  },
  uploadSubtitle: {
    color: MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  uploadCoachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  uploadCoachTxt: {
    color: '#5B9DFF',
    fontSize: 10,
  },
  uploadCommentsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
    marginTop: 1,
  },
  uploadComments: {
    color: '#FFFFFF',
    fontSize: 11,
    lineHeight: 13,
  },
  uploadScoreSection: {
    marginTop: 12,
    paddingRight: 4,
    paddingBottom: 2,
  },
  uploadScoreBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  uploadScoreWrap: {
    flex: 1,
    minWidth: 0,
  },
  uploadScoreMarkers: {
    height: 8,
    position: 'relative',
    marginBottom: 2,
  },
  uploadScoreTriangle: {
    position: 'absolute',
    top: 0,
    marginLeft: -4,
    width: 8,
    height: 6,
  },
  uploadScoreTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2A3348',
    overflow: 'hidden',
    position: 'relative',
  },
  uploadScoreFillLast: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: LAST_SCORE,
    borderRadius: 4,
  },
  uploadScoreFillActual: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: ACTUAL_SCORE,
    borderRadius: 4,
  },
  uploadScoreLabel: {
    marginTop: 2,
    color: MUTED,
    fontSize: 11,
    lineHeight: 13,
    alignSelf: 'flex-start',
  },
  uploadScoreNum: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 28,
    minWidth: 36,
    textAlign: 'right',
    marginRight: 4,
  },
  uploadScorePending: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
  },
})
