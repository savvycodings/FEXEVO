import React, { useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av'
import { ThemeContext } from '../context'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { DifficultyBar } from '../components/DifficultyBar'
import { fetchCoachPlaylist, type CoachPlaylistVideo } from '../lib/coachPlaylistApi'
import { resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import type { MyCoachTabStackParamList } from '../navigation/types'
import { UI } from '../components/ui'
import { useTranslation } from 'react-i18next'
import { DOMAIN } from '../../constants'
import { fetchCoachSubmissions, type CoachSubmission } from '../lib/coachSubmissionsApi'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import { getMainStackNavigation } from '../lib/mainStackNavigation'
import { useSetShellHeaderOverride } from '../lib/shellHeaderOverride'

const PLAY_ICON = require('../../assets/playlist/playicon.svg')
const BIN_ICON = require('../../assets/playlist/binicon.svg')
const BANNER_ICON = require('../../assets/playlist/bannericon.svg')
const SEND_ICON = require('../../assets/playlist/sendicon.svg')
const UPLOAD_ICON = require('../../assets/mystudents/upload.svg')

const API_ROOT = DOMAIN.replace(/\/+$/, '')

function videoUri(path: string): string {
  return resolveTechniqueVideoUrl(path) ?? `${API_ROOT}${path}`
}

type PlaylistCardItem = {
  kind: 'review' | 'coach'
  id: string
  createdAt: string
  title: string
  subtitle: string
  score: number
  videoPath: string
}

function coachVideoToCardItem(video: CoachPlaylistVideo, subtitle: string): PlaylistCardItem {
  return {
    kind: 'coach',
    id: video.id,
    createdAt: video.createdAt,
    title: displayTrainShotTitle({ strokeLabel: video.shotLabel, strokePreset: video.strokePreset }),
    subtitle,
    score: video.difficulty,
    videoPath: video.videoPath,
  }
}

function submissionToCardItem(submission: CoachSubmission): PlaylistCardItem {
  return {
    kind: 'review',
    id: submission.reviewId,
    createdAt: submission.createdAt,
    title: displayTrainShotTitle({ strokeLabel: submission.shotLabel }),
    subtitle: submission.studentName,
    score:
      typeof submission.score === 'number'
        ? Math.max(0, Math.min(100, Math.round(submission.score)))
        : 0,
    videoPath: `/technique/video/${submission.techniqueVideoId}`,
  }
}

function PlaylistCard({
  item,
  cardWidth,
  fonts,
  scoreLabel,
  playing,
  playLabel,
  pauseLabel,
  onTogglePlay,
  onFinished,
  onOpen,
}: {
  item: PlaylistCardItem
  cardWidth: number
  fonts: { semiBoldFont: string; mediumFont: string; regularFont: string }
  scoreLabel: string
  playing: boolean
  playLabel: string
  pauseLabel: string
  onTogglePlay: () => void
  onFinished: () => void
  onOpen: () => void
}) {
  const thumbH = Math.round(cardWidth * 1.04)
  const videoRef = useRef<Video | null>(null)

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded || !status.didJustFinish) return
    onFinished()
    void videoRef.current?.setPositionAsync(0).catch(() => undefined)
  }

  return (
    <Pressable
      style={[styles.playlistCard, { width: cardWidth }]}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <View style={[styles.thumbWrap, { height: thumbH }]}>
        <View style={styles.thumbImg} pointerEvents="none">
          <Video
            ref={videoRef}
            source={{ uri: videoUri(item.videoPath) }}
            style={styles.thumbImg}
            resizeMode={ResizeMode.COVER}
            useNativeControls={false}
            isLooping={false}
            shouldPlay={playing}
            onPlaybackStatusUpdate={onStatus}
            onError={onFinished}
          />
        </View>
        <View style={[styles.playOverlay, playing && styles.playOverlayPlaying]} pointerEvents="box-none">
          <Pressable
            onPress={onTogglePlay}
            style={styles.playHit}
            accessibilityRole="button"
            accessibilityLabel={playing ? pauseLabel : playLabel}
          >
            {playing ? (
              <View style={styles.pauseIcon}>
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
            ) : (
              <LocalSvgAsset assetModule={PLAY_ICON} width={44} height={54} />
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.infoPanel}>
        <View style={styles.infoTopRow}>
          <View style={styles.titleCol}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.cardTitle, { fontFamily: fonts.semiBoldFont }]}
            >
              {item.title}
            </Text>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.cardSubtitle, { fontFamily: fonts.regularFont }]}
            >
              {item.subtitle}
            </Text>
          </View>
          <View style={styles.actionRow} pointerEvents="none">
            <LocalSvgAsset assetModule={BIN_ICON} width={24} height={24} />
            <LocalSvgAsset assetModule={BANNER_ICON} width={24} height={24} />
            <LocalSvgAsset assetModule={SEND_ICON} width={24} height={24} />
          </View>
        </View>

        <View style={styles.difficultySection}>
          <DifficultyBar value={item.score} label={scoreLabel} />
        </View>
      </View>
    </Pressable>
  )
}

export function CoachPlaylistScreen() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<NativeStackNavigationProp<MyCoachTabStackParamList>>()
  const { width: winW } = useWindowDimensions()
  const setShellHeaderOverride = useSetShellHeaderOverride()

  const [submissions, setSubmissions] = useState<CoachSubmission[]>([])
  const [coachVideos, setCoachVideos] = useState<CoachPlaylistVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [playingKey, setPlayingKey] = useState<string | null>(null)

  const horizontalPad = Math.max(20, insets.left, insets.right)
  const cardW = winW - horizontalPad * 2

  const fonts = useMemo(
    () => ({
      semiBoldFont: theme.semiBoldFont,
      mediumFont: theme.mediumFont,
      regularFont: theme.regularFont,
    }),
    [theme.semiBoldFont, theme.mediumFont, theme.regularFont]
  )

  const cardItems = useMemo(
    () =>
      [
        ...coachVideos.map((v) => coachVideoToCardItem(v, t('playlist.yourVideo'))),
        ...submissions.map((s) => submissionToCardItem(s)),
      ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [coachVideos, submissions, t]
  )

  const loadSubmissions = useCallback(async () => {
    setLoading(true)
    try {
      const [rows, own] = await Promise.all([fetchCoachSubmissions(), fetchCoachPlaylist()])
      setSubmissions(rows)
      setCoachVideos(own)
    } finally {
      setLoading(false)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void loadSubmissions()
      return () => setPlayingKey(null)
    }, [loadSubmissions])
  )

  // Page-local shell only: back + “My Students” title (same AnalysisLocalHeader used elsewhere).
  useFocusEffect(
    useCallback(() => {
      if (!navigation.canGoBack()) {
        setShellHeaderOverride(null)
        return () => setShellHeaderOverride(null)
      }
      setShellHeaderOverride({
        title: t('tabs.myStudents'),
        onBack: () => {
          setShellHeaderOverride(null)
          navigation.goBack()
        },
      })
      return () => setShellHeaderOverride(null)
    }, [navigation, setShellHeaderOverride, t])
  )

  const openCard = useCallback(
    (item: PlaylistCardItem) => {
      setPlayingKey(null)
      const stack = getMainStackNavigation(navigation as never)
      if (item.kind === 'coach') stack?.navigate('CoachPlaylistVideo', { videoId: item.id })
      else stack?.navigate('CoachReviewEditor', { reviewId: item.id })
    },
    [navigation]
  )

  const onUpload = useCallback(() => {
    navigation.navigate('StudentShotCategory', { flow: 'coach-playlist' })
  }, [navigation])

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: horizontalPad,
          paddingTop: 20,
          paddingBottom: 32 + insets.bottom + 74,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Text
            allowFontScaling={false}
            numberOfLines={2}
            style={[styles.pageTitle, { fontFamily: theme.semiBoldFont }]}
          >
            {t('playlist.title')}
          </Text>
          <TouchableOpacity
            onPress={onUpload}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel={t('studentProfile.uploadNewVideo')}
          >
            <LinearGradient
              colors={[...UI.btnPrimaryGradient]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.uploadBtn}
            >
              <LocalSvgAsset assetModule={UPLOAD_ICON} width={16} height={16} />
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[styles.uploadBtnText, { fontFamily: theme.mediumFont }]}
              >
                {t('studentProfile.uploadNewVideo')}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="small" color="#00B8FF" />
          </View>
        ) : (
          cardItems.map((item) => {
            const key = `${item.kind}-${item.id}`
            return (
              <PlaylistCard
                key={key}
                item={item}
                cardWidth={cardW}
                fonts={fonts}
                scoreLabel={t(item.kind === 'coach' ? 'playlist.difficulty' : 'playlist.score')}
                playing={playingKey === key}
                playLabel={t('coachReview.play')}
                pauseLabel={t('coachReview.pause')}
                onTogglePlay={() => setPlayingKey((cur) => (cur === key ? null : key))}
                onFinished={() => setPlayingKey((cur) => (cur === key ? null : cur))}
                onOpen={() => openCard(item)}
              />
            )
          })
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050A18',
  },
  scroll: {
    flex: 1,
  },
  loadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  pageTitle: {
    flex: 1,
    fontSize: 22,
    color: '#FFFFFF',
    lineHeight: 28,
  },
  uploadBtn: {
    width: 203,
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    flexShrink: 0,
  },
  uploadBtnText: {
    flexShrink: 1,
    fontSize: 14,
    color: UI.btnPrimaryText,
    lineHeight: 17,
  },
  playlistCard: {
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#041641',
  },
  thumbWrap: {
    width: '100%',
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  playOverlayPlaying: {
    backgroundColor: 'transparent',
  },
  playHit: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseIcon: {
    flexDirection: 'row',
    gap: 10,
    opacity: 0.7,
  },
  pauseBar: {
    width: 12,
    height: 44,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  infoPanel: {
    backgroundColor: '#041641',
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 22,
  },
  infoTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 16,
    color: '#FFFFFF',
    lineHeight: 20,
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: 13,
    color: '#86A7D2',
    lineHeight: 17,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 4,
  },
  difficultySection: {
    marginTop: 14,
    overflow: 'visible',
  },
})
