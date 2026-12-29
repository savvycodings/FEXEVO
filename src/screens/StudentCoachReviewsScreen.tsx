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
  Modal,
  useWindowDimensions,
} from 'react-native'
import { Video, ResizeMode } from 'expo-av'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Polygon } from 'react-native-svg'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import type { AICoachTabStackParamList } from '../navigation/types'
import { getMainStackNavigation } from '../lib/mainStackNavigation'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { ProLibraryGradientFrame } from '../components/ProLibraryGradientFrame'
import { CARD, CARD_GLOW, SELECTED_GLOW, UI } from '../components/ui'
import { EntranceView, usePageFocusKey } from '../components/PageEntrance'
import { useTranslation } from 'react-i18next'
import { AICoachCoachReviewBanner } from '../components/AICoachCoachReviewBanner'
import { authClient } from '../lib/auth-client'
import { fetchStudentCoachReviews, type StudentCoachReviewRow } from '../lib/studentCoachReviewsApi'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import { fetchReceivedCoachVideos, type ReceivedCoachVideo } from '../lib/coachPlaylistApi'
import { DifficultyBar } from '../components/DifficultyBar'
import { resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import { DOMAIN } from '../../constants'

const BG = '#030A17'
const MUTED = '#86A7D2'
const WRONG = '#FF005D'
const GOOD = '#00FFC3'
const ACTUAL_SCORE = '#2AB4FF'
const LAST_SCORE = '#3D58FF'
const TILE_BG = '#001435'
const TILE_BORDER = '#062C7B'
const FILTER_BG = '#041641'
const UPLOAD_ICON_SVG = require('../../assets/mystudents/upload.svg')
const PLAY_BUTTON_SVG = require('../../assets/mystudents/playbutton.svg')
const GOOD_COMMENT_ICON = require('../../assets/videoanalysis/good.svg')
const BAD_COMMENT_ICON = require('../../assets/videoanalysis/bad.svg')
const MIXED_COMMENT_ICON = require('../../assets/videoanalysis/comments.svg')
const DATE_ICON = require('../../assets/aicoach/coach-review/date.png')
const SHOT_ICON = require('../../assets/aicoach/coach-review/shot.png')
const COMMENTS_ICON = require('../../assets/aicoach/coach-review/comments.png')

const UPLOAD_ROW_H = 112
const UPLOAD_BTN_W = 203
const UPLOAD_BTN_H = 40

/** Temporary preview rows so the revisions list can be designed before real coach sends exist. */
const PREVIEW_COACH_REVIEWS = true

function previewCoachReviews(videoPath: string): StudentCoachReviewRow[] {
  return [
    {
      reviewId: 'preview-vibora',
      status: 'completed',
      videoPath,
      title: 'Vibora',
      score: 92,
      lastScore: 78,
      commentCount: 4,
      goodCommentCount: 2,
      badCommentCount: 2,
      createdAt: '2026-01-24T12:00:00.000Z',
    },
    {
      reviewId: 'preview-bandeja',
      status: 'completed',
      videoPath,
      title: 'Bandeja',
      score: 92,
      lastScore: 84,
      commentCount: 16,
      goodCommentCount: 9,
      badCommentCount: 7,
      createdAt: '2026-01-16T12:00:00.000Z',
    },
    {
      reviewId: 'preview-smash',
      status: 'completed',
      videoPath,
      title: 'Smash',
      score: 92,
      lastScore: 70,
      commentCount: 8,
      goodCommentCount: 3,
      badCommentCount: 5,
      createdAt: '2025-12-30T12:00:00.000Z',
    },
  ]
}

async function fetchPreviewVideoPath(): Promise<string> {
  const res = await authClient
    .$fetch('/technique/activities', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)
  const raw = (res as { data?: unknown } | null)?.data ?? res
  const items = (raw as { items?: Array<{ videoPath?: string | null }> } | null)?.items
  const path = Array.isArray(items)
    ? items.find((item) => typeof item.videoPath === 'string' && item.videoPath.trim())?.videoPath
    : null
  return typeof path === 'string' && path.trim() ? path.trim() : ''
}

type Nav = NativeStackNavigationProp<AICoachTabStackParamList, 'StudentCoachReviews'>
type R = RouteProp<AICoachTabStackParamList, 'StudentCoachReviews'>
type SortKey = 'date' | 'shot' | 'comments'
type CommentTone = 'good' | 'bad' | 'both'

type AssignedCoach = {
  id: string
  name: string
  imageUri: string | null
}

function videoUri(path: string): string {
  const base = DOMAIN.replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base}${p}`
}

function clampScore(n: number) {
  return Math.max(0, Math.min(100, n))
}

function deriveCommentTone(goodCount: number, badCount: number): CommentTone | undefined {
  if (goodCount <= 0 && badCount <= 0) return undefined
  if (goodCount > 0 && badCount > 0) return 'both'
  if (badCount > 0) return 'bad'
  return 'good'
}

function formatReviewDate(iso: string, locale: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
}

function CommentIcon({ tone }: { tone: CommentTone }) {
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
    <View pointerEvents="none" style={[styles.scoreTriangle, { left: `${pct}%` }]}>
      <Svg width={8} height={6}>
        <Polygon points="0,0 8,0 4,6" fill={color} />
      </Svg>
    </View>
  )
}

function ScoreBar({
  score,
  lastScore,
  label,
  labelFont,
}: {
  score: number
  lastScore?: number | null
  label: string
  labelFont: string
}) {
  const actual = clampScore(score)
  const last = typeof lastScore === 'number' ? clampScore(lastScore) : null
  const lastIsHigher = last != null && last > actual
  return (
    <View style={styles.scoreWrap}>
      <View style={styles.scoreMarkers}>
        {lastIsHigher ? <ScoreTriangle pct={last} color={LAST_SCORE} /> : null}
        <ScoreTriangle pct={actual} color={ACTUAL_SCORE} />
      </View>
      <View style={styles.scoreTrack}>
        {lastIsHigher ? <View style={[styles.scoreFillLast, { width: `${last}%` }]} /> : null}
        <View style={[styles.scoreFillActual, { width: `${actual}%` }]} />
      </View>
      <Text allowFontScaling={false} style={[styles.scoreLabel, { fontFamily: labelFont }]}>
        {label}
      </Text>
    </View>
  )
}

function RevisionCard({
  item,
  cardWidth,
  fonts,
  locale,
  t,
  onPress,
}: {
  item: StudentCoachReviewRow
  cardWidth: number
  fonts: { semiBoldFont: string; mediumFont: string; regularFont: string }
  locale: string
  t: (key: string, opts?: Record<string, unknown>) => string
  onPress: () => void
}) {
  const thumbW = Math.max(92, Math.round(cardWidth * 0.32))
  const hasScore = typeof item.score === 'number'
  const tone = deriveCommentTone(item.goodCommentCount, item.badCommentCount)
  const pending = item.status !== 'completed' && item.status !== 'submitted' && item.commentCount <= 0
  const title = displayTrainShotTitle({ strokeLabel: item.title, strokeName: item.title })

  return (
    <Pressable
      style={[styles.revisionCard, { width: cardWidth }]}
      onPress={onPress}
      android_ripple={{ color: 'rgba(255,255,255,0.08)' }}
    >
      <View style={[styles.thumbCol, { width: thumbW, minHeight: UPLOAD_ROW_H }]}>
        {item.videoPath ? (
          <Video
            source={{ uri: videoUri(item.videoPath) }}
            style={styles.thumb}
            resizeMode={ResizeMode.COVER}
            useNativeControls={false}
            isLooping={false}
            shouldPlay={false}
          />
        ) : null}
        <View style={styles.playOverlay} pointerEvents="none">
          <LocalSvgAsset assetModule={PLAY_BUTTON_SVG} width={24} height={28} />
        </View>
      </View>
      <View style={[styles.panel, { minHeight: UPLOAD_ROW_H }]}>
        <View style={styles.topRow}>
          <View style={styles.titleCol}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.title, { fontFamily: fonts.semiBoldFont }]}
            >
              {title}
            </Text>
            <View style={styles.commentsRow}>
              {pending ? null : <CommentIcon tone={tone ?? 'both'} />}
              <Text allowFontScaling={false} style={[styles.commentsTxt, { fontFamily: fonts.regularFont }]}>
                {pending
                  ? t('coachReviewPage.notReviewedYet')
                  : t('studentProfile.comments', { count: item.commentCount })}
              </Text>
            </View>
          </View>
          <Text allowFontScaling={false} style={[styles.dateTxt, { fontFamily: fonts.regularFont }]}>
            {formatReviewDate(item.createdAt, locale)}
          </Text>
        </View>
        <View style={styles.scoreSection}>
          <View style={styles.scoreBarRow}>
            {hasScore ? (
              <ScoreBar
                score={item.score!}
                lastScore={item.lastScore}
                label={t('playlist.score')}
                labelFont={fonts.regularFont}
              />
            ) : (
              <View style={styles.scoreWrap}>
                <View style={[styles.scoreTrack, { justifyContent: 'center' }]}>
                  <Text allowFontScaling={false} style={[styles.scorePending, { fontFamily: fonts.semiBoldFont }]}>
                    —
                  </Text>
                </View>
                <Text allowFontScaling={false} style={[styles.scoreLabel, { fontFamily: fonts.regularFont }]}>
                  {t('playlist.score')}
                </Text>
              </View>
            )}
            <Text allowFontScaling={false} style={[styles.scoreNum, { fontFamily: fonts.semiBoldFont }]}>
              {hasScore ? String(Math.round(item.score!)) : '—'}
            </Text>
          </View>
        </View>
      </View>
      <View pointerEvents="none" style={styles.cardInset} />
    </Pressable>
  )
}

function CoachVideoCard({
  item,
  cardWidth,
  fonts,
  locale,
  difficultyLabel,
  newLabel,
  onPress,
}: {
  item: ReceivedCoachVideo
  cardWidth: number
  fonts: { semiBoldFont: string; mediumFont: string; regularFont: string }
  locale: string
  difficultyLabel: string
  newLabel: string
  onPress: () => void
}) {
  const thumbW = Math.max(92, Math.round(cardWidth * 0.32))
  const title = displayTrainShotTitle({ strokeLabel: item.shotLabel, strokeName: item.shotLabel })
  return (
    <Pressable
      style={[styles.revisionCard, { width: cardWidth }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      android_ripple={{ color: 'rgba(255,255,255,0.08)' }}
    >
      <View style={[styles.thumbCol, { width: thumbW, minHeight: UPLOAD_ROW_H }]}>
        <Video
          source={{ uri: resolveTechniqueVideoUrl(item.videoPath) ?? videoUri(item.videoPath) }}
          style={styles.thumb}
          resizeMode={ResizeMode.COVER}
          useNativeControls={false}
          isLooping={false}
          shouldPlay={false}
        />
        <View style={styles.playOverlay} pointerEvents="none">
          <LocalSvgAsset assetModule={PLAY_BUTTON_SVG} width={24} height={28} />
        </View>
      </View>
      <View style={[styles.panel, { minHeight: UPLOAD_ROW_H }]}>
        <View style={styles.topRow}>
          <View style={styles.titleCol}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.title, { fontFamily: fonts.semiBoldFont }]}>
              {title}
            </Text>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.coachName, { fontFamily: fonts.regularFont }]}>
              {item.viewed ? item.coachName : `${newLabel} · ${item.coachName}`}
            </Text>
          </View>
          <Text allowFontScaling={false} style={[styles.dateTxt, { fontFamily: fonts.regularFont }]}>
            {formatReviewDate(item.createdAt, locale)}
          </Text>
        </View>
        {item.difficulty != null ? (
          <View style={styles.scoreSection}>
            <DifficultyBar value={item.difficulty} label={difficultyLabel} />
          </View>
        ) : null}
      </View>
      <View pointerEvents="none" style={styles.cardInset} />
    </Pressable>
  )
}

function ShotOptionTile({
  label,
  selected,
  font,
  onPress,
}: {
  label: string
  selected: boolean
  font: string
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.shotTile, selected && styles.shotTileOn]}
    >
      <Text allowFontScaling={false} style={[styles.modalOptionTxt, { fontFamily: font }]}>
        {label}
      </Text>
    </Pressable>
  )
}

function FilterTile({
  label,
  icon,
  active,
  wide,
  font,
  onPress,
}: {
  label: string
  icon: number
  active: boolean
  wide?: boolean
  font: string
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.filterTile, wide && styles.filterTileWide, active && styles.filterTileOn]}
    >
      <Text allowFontScaling={false} style={[styles.filterLabel, { fontFamily: font }]}>
        {label}
      </Text>
      <Image source={icon} style={styles.filterIcon} resizeMode="contain" />
    </Pressable>
  )
}

export function StudentCoachReviewsScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const { width: winW } = useWindowDimensions()
  const focusKey = usePageFocusKey()

  const fonts = useMemo(
    () => ({
      regularFont: theme.regularFont,
      mediumFont: theme.mediumFont,
      semiBoldFont: theme.semiBoldFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const horizontalPad = 20
  const cardWidth = winW - horizontalPad * 2
  const [coach, setCoach] = useState<AssignedCoach | null>(() => {
    const id = route.params?.coachId?.trim()
    if (!id) return null
    return {
      id,
      name: route.params?.coachName?.trim() || t('myCoach.yourCoach'),
      imageUri: route.params?.coachImageUri ?? null,
    }
  })
  const [reviews, setReviews] = useState<StudentCoachReviewRow[]>([])
  const [coachVideos, setCoachVideos] = useState<ReceivedCoachVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [sortKey, setSortKey] = useState<SortKey | null>(null)
  const [dateNewest, setDateNewest] = useState(true)
  const [shotFilter, setShotFilter] = useState<string | null>(null)
  const [shotPickerOpen, setShotPickerOpen] = useState(false)

  const loadCoach = useCallback(async () => {
    if (route.params?.coachId?.trim()) {
      setCoach({
        id: route.params.coachId.trim(),
        name: route.params.coachName?.trim() || t('myCoach.yourCoach'),
        imageUri: route.params.coachImageUri ?? null,
      })
      return
    }
    const res = await authClient
      .$fetch('/profile/student-coaches', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
      .catch(() => null)
    const raw = (res as { data?: unknown } | null)?.data ?? res
    const list = (raw as { coaches?: Array<{ id: string; name: string; image: string | null }> } | null)
      ?.coaches
    const first = Array.isArray(list) ? list[0] : null
    if (!first?.id) {
      setCoach(null)
      return
    }
    setCoach({
      id: first.id,
      name: first.name?.trim() || t('myCoach.yourCoach'),
      imageUri: first.image ?? null,
    })
  }, [route.params?.coachId, route.params?.coachImageUri, route.params?.coachName, t])

  const loadReviews = useCallback(async () => {
    setLoading(true)
    try {
      const coachId = route.params?.coachId || coach?.id
      const [rows, received] = await Promise.all([
        fetchStudentCoachReviews(coachId),
        fetchReceivedCoachVideos(coachId),
      ])
      setCoachVideos(received)
      if (rows.length > 0 || received.length > 0 || !PREVIEW_COACH_REVIEWS) {
        setReviews(rows)
      } else {
        const videoPath = await fetchPreviewVideoPath()
        setReviews(previewCoachReviews(videoPath))
      }
    } finally {
      setLoading(false)
    }
  }, [coach?.id, route.params?.coachId])

  useFocusEffect(
    useCallback(() => {
      void loadCoach()
      void loadReviews()
    }, [loadCoach, loadReviews])
  )

  const shotOptions = useMemo(() => {
    const titles = new Set<string>()
    for (const row of reviews) {
      const title = displayTrainShotTitle({ strokeLabel: row.title, strokeName: row.title })
      if (title) titles.add(title)
    }
    return Array.from(titles).sort((a, b) => a.localeCompare(b))
  }, [reviews])

  const visibleReviews = useMemo(() => {
    const sent = reviews.filter((row) => {
      const title = displayTrainShotTitle({ strokeLabel: row.title, strokeName: row.title })
      const untitled = !title || title === 'Technique'
      return !(untitled && row.score == null && row.commentCount <= 0)
    })
    const filtered = shotFilter
      ? sent.filter(
          (row) => displayTrainShotTitle({ strokeLabel: row.title, strokeName: row.title }) === shotFilter
        )
      : sent
    const next = [...filtered]
    if (sortKey === 'comments') {
      next.sort(
        (a, b) =>
          (Number(b.commentCount) || 0) - (Number(a.commentCount) || 0) ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt)
      )
    } else if (sortKey === 'shot') {
      next.sort((a, b) => {
        const left = displayTrainShotTitle({ strokeLabel: a.title, strokeName: a.title })
        const right = displayTrainShotTitle({ strokeLabel: b.title, strokeName: b.title })
        return left.localeCompare(right) || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      })
    } else {
      next.sort((a, b) => {
        const delta = Date.parse(b.createdAt) - Date.parse(a.createdAt)
        return sortKey === 'date' && !dateNewest ? -delta : delta
      })
    }
    return next
  }, [dateNewest, reviews, shotFilter, sortKey])

  const clearFilters = useCallback(() => {
    setSortKey(null)
    setShotFilter(null)
    setDateNewest(true)
    setShotPickerOpen(false)
  }, [])

  const onOpenCoach = useCallback(() => {
    if (!coach) return
    const stack = getMainStackNavigation(navigation)
    stack?.navigate('CoachDetail', {
      coachId: coach.id,
      coachName: coach.name,
      coachImageUri: coach.imageUri,
    })
  }, [coach, navigation])

  const onUploadVideo = useCallback(() => {
    navigation.navigate('AICoachMain', { startCoachUpload: Date.now() })
  }, [navigation])

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        <EntranceView
          index={0}
          replayKey={focusKey}
          style={[styles.topBar, { paddingHorizontal: horizontalPad }]}
        >
          <View />
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={onUploadVideo}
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

        {coach ? (
          <EntranceView index={1} replayKey={focusKey} style={{ paddingHorizontal: horizontalPad, marginBottom: 18 }}>
            <AICoachCoachReviewBanner
              assignedCoach={coach}
              fonts={fonts}
              showSendToggle={false}
              sendVideoToCoach={false}
              onSendVideoToCoachChange={() => {}}
              onPressCoach={onOpenCoach}
            />
          </EntranceView>
        ) : null}

        {!loading && coachVideos.length > 0 ? (
          <EntranceView index={2} replayKey={focusKey} style={[styles.coachVideos, { paddingHorizontal: horizontalPad }]}>
            <Text allowFontScaling={false} style={[styles.revisionsTitle, styles.coachVideosTitle, { fontFamily: fonts.semiBoldFont }]}>
              {t('coachReviewPage.fromYourCoach')}
            </Text>
            {coachVideos.map((item) => (
              <CoachVideoCard
                key={item.id}
                item={item}
                cardWidth={cardWidth}
                fonts={fonts}
                locale={i18n.language}
                difficultyLabel={t('playlist.difficulty')}
                newLabel={t('coachReviewPage.newVideo')}
                onPress={() => getMainStackNavigation(navigation)?.navigate('StudentSentVideo', { sentVideoId: item.id })}
              />
            ))}
          </EntranceView>
        ) : null}

        <EntranceView index={2} replayKey={focusKey} style={[styles.sortRow, { paddingHorizontal: horizontalPad }]}>
          <Text allowFontScaling={false} style={[styles.sortBy, { fontFamily: fonts.regularFont }]}>
            {t('coachReviewPage.sortBy')}
          </Text>
          <View style={styles.sortTiles}>
            <FilterTile
              label={t('coachReviewPage.date')}
              icon={DATE_ICON}
              active={sortKey === 'date'}
              font={fonts.mediumFont}
              onPress={() => {
                if (sortKey === 'date') {
                  clearFilters()
                  return
                }
                setShotFilter(null)
                setDateNewest(true)
                setSortKey('date')
              }}
            />
            <FilterTile
              label={t('coachReviewPage.shot')}
              icon={SHOT_ICON}
              active={sortKey === 'shot' || shotFilter != null}
              font={fonts.mediumFont}
              onPress={() => {
                if (sortKey === 'shot' || shotFilter != null) {
                  clearFilters()
                  return
                }
                setShotPickerOpen(true)
              }}
            />
            <FilterTile
              label={t('coachReviewPage.comments')}
              icon={COMMENTS_ICON}
              active={sortKey === 'comments'}
              wide
              font={fonts.mediumFont}
              onPress={() => {
                if (sortKey === 'comments') {
                  clearFilters()
                  return
                }
                setShotFilter(null)
                setSortKey('comments')
              }}
            />
          </View>
        </EntranceView>

        <EntranceView index={3} replayKey={focusKey} style={{ paddingHorizontal: horizontalPad }}>
          <View style={styles.revisionsHead}>
            <Text allowFontScaling={false} style={[styles.revisionsTitle, { fontFamily: fonts.semiBoldFont }]}>
              {t('coachReviewPage.revisions')}
            </Text>
            <View style={styles.legendRight}>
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

          {loading ? (
            <ActivityIndicator color="#00BBFF" style={{ marginVertical: 20 }} />
          ) : visibleReviews.length === 0 ? (
            <Text allowFontScaling={false} style={[styles.empty, { fontFamily: fonts.regularFont }]}>
              {t('coachReviewPage.noRevisions')}
            </Text>
          ) : (
            visibleReviews.map((item) => (
              <RevisionCard
                key={item.reviewId}
                item={item}
                cardWidth={cardWidth}
                fonts={fonts}
                locale={i18n.language}
                t={t}
                onPress={() => {
                  if (item.reviewId.startsWith('preview-')) return
                  const stack = getMainStackNavigation(navigation)
                  stack?.navigate('StudentCoachReview', { reviewId: item.reviewId })
                }}
              />
            ))
          )}
        </EntranceView>
      </ScrollView>

      <Modal visible={shotPickerOpen} transparent animationType="fade" onRequestClose={() => setShotPickerOpen(false)}>
        <Pressable style={styles.modalScrim} onPress={() => setShotPickerOpen(false)}>
          <Pressable onPress={() => {}}>
            <ProLibraryGradientFrame
              style={styles.modalFrame}
              borderRadius={16}
              innerBorderRadius={15}
              strokeWidth={1.25}
              innerShadow={false}
            >
              <View style={styles.modalCard}>
                <Text allowFontScaling={false} style={[styles.modalTitle, { fontFamily: fonts.semiBoldFont }]}>
                  {t('coachReviewPage.chooseShot')}
                </Text>
                <ShotOptionTile
                  label={t('coachReviewPage.allShots')}
                  selected={shotFilter == null && sortKey === 'shot'}
                  font={fonts.mediumFont}
                  onPress={() => {
                    setShotFilter(null)
                    setSortKey('shot')
                    setShotPickerOpen(false)
                  }}
                />
                {shotOptions.map((shot) => (
                  <ShotOptionTile
                    key={shot}
                    label={shot}
                    selected={shotFilter === shot}
                    font={fonts.mediumFont}
                    onPress={() => {
                      setShotFilter(shot)
                      setSortKey('shot')
                      setShotPickerOpen(false)
                    }}
                  />
                ))}
              </View>
            </ProLibraryGradientFrame>
          </Pressable>
        </Pressable>
      </Modal>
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
    paddingTop: 12,
    paddingBottom: 16,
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
  coachVideos: { marginBottom: 14 },
  coachVideosTitle: { marginBottom: 14 },
  coachName: { color: MUTED, fontSize: 11, lineHeight: 13, marginTop: 4 },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginBottom: 22,
  },
  sortBy: {
    color: MUTED,
    fontSize: 13,
    flexShrink: 0,
  },
  sortTiles: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  filterTile: {
    minWidth: 84,
    height: 40,
    paddingTop: 8,
    paddingRight: 10,
    paddingBottom: 8,
    paddingLeft: 10,
    gap: 6,
    borderRadius: 6,
    backgroundColor: FILTER_BG,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTileWide: {
    minWidth: 118,
  },
  filterTileOn: {
    borderWidth: 1,
    borderColor: '#2AB4FF',
  },
  filterLabel: {
    color: '#86A7D2',
    fontSize: 13,
    lineHeight: 16,
  },
  filterIcon: {
    width: 22,
    height: 22,
  },
  revisionsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  revisionsTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 26,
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
  empty: {
    color: 'rgba(232,240,255,0.55)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  revisionCard: {
    flexDirection: 'row',
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 12,
    backgroundColor: TILE_BG,
    borderWidth: 2,
    borderColor: TILE_BORDER,
    alignItems: 'stretch',
  },
  cardInset: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 18,
    boxShadow: '0px 0px 20px 0px #0048FF80 inset',
  },
  thumbCol: {
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  thumb: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  panel: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'transparent',
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 22,
  },
  commentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  commentsTxt: {
    color: MUTED,
    fontSize: 11,
    lineHeight: 13,
  },
  dateTxt: {
    color: '#5B9DFF',
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 0,
    marginTop: 2,
  },
  scoreSection: {
    marginTop: 12,
    paddingRight: 4,
    paddingBottom: 2,
  },
  scoreBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  scoreWrap: {
    flex: 1,
    minWidth: 0,
  },
  scoreMarkers: {
    height: 8,
    position: 'relative',
    marginBottom: 2,
  },
  scoreTriangle: {
    position: 'absolute',
    top: 0,
    marginLeft: -4,
    width: 8,
    height: 6,
  },
  scoreTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2A3348',
    overflow: 'hidden',
    position: 'relative',
  },
  scoreFillLast: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: LAST_SCORE,
    borderRadius: 4,
  },
  scoreFillActual: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: ACTUAL_SCORE,
    borderRadius: 4,
  },
  scoreLabel: {
    marginTop: 2,
    color: MUTED,
    fontSize: 11,
    lineHeight: 13,
    alignSelf: 'flex-start',
  },
  scoreNum: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 28,
    minWidth: 36,
    textAlign: 'right',
    marginRight: 4,
  },
  scorePending: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
  },
  modalScrim: {
    flex: 1,
    backgroundColor: 'rgba(3,10,23,0.72)',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalFrame: {
    width: '100%',
  },
  modalCard: {
    paddingVertical: 16,
    paddingHorizontal: 14,
    gap: 10,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    marginBottom: 4,
  },
  shotTile: {
    ...CARD,
    ...CARD_GLOW,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 16,
  },
  shotTileOn: {
    ...SELECTED_GLOW,
    borderColor: '#00B8FF',
  },
  modalOptionTxt: {
    color: '#FFFFFF',
    fontSize: 15,
  },
})
