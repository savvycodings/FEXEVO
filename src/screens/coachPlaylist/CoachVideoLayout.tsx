import { useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { Header } from '../../components/Header'
import { MainTabBarChrome } from '../../components/MainTabBarChrome'
import type { MainStackParamList, MainTabParamList } from '../../navigation/types'
import { PlayBar, type TimelineMarker } from '../coachReviewEditor/Timeline'

const BG = '#030A17'
const PAD = 12
const NO_MARKERS: TimelineMarker[] = []
const SEEK = { toleranceMillisBefore: 0, toleranceMillisAfter: 0 }

export function CoachVideoLayout({
  tab,
  loading,
  title,
  subtitle,
  videoUri,
  children,
}: {
  tab: keyof MainTabParamList
  loading: boolean
  title: string
  subtitle?: string | null
  videoUri: string | null
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>()
  const { width: winW, height: winH } = useWindowDimensions()
  const videoW = winW - PAD * 2
  const videoH = Math.round(Math.min(videoW * 1.4, winH * 0.56))

  const videoRef = useRef<Video | null>(null)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  const [positionMs, setPositionMs] = useState(0)
  const [durationMs, setDurationMs] = useState(0)
  const scrubbing = useRef(false)
  const lastSeek = useRef(0)

  const setIsPlaying = useCallback((value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }, [])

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

  const togglePlay = async () => {
    const player = videoRef.current
    if (!player) return
    if (playingRef.current) {
      setIsPlaying(false)
      await player.pauseAsync().catch(() => undefined)
      return
    }
    if (durationMs > 0 && positionMs >= durationMs - 60) {
      setPositionMs(0)
      await player.setPositionAsync(0, SEEK).catch(() => undefined)
    }
    setIsPlaying(true)
    await player.playAsync().catch(() => setIsPlaying(false))
  }

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) return
    if (status.durationMillis) setDurationMs(status.durationMillis)
    if (scrubbing.current || !playingRef.current) return
    const atEnd =
      !status.isPlaying &&
      !status.shouldPlay &&
      !!status.durationMillis &&
      (status.positionMillis ?? 0) >= status.durationMillis - 60
    if (status.didJustFinish || atEnd) {
      setIsPlaying(false)
      setPositionMs(status.durationMillis ?? status.positionMillis ?? 0)
      return
    }
    if (status.isPlaying) setPositionMs(status.positionMillis ?? 0)
  }

  const onScrub = (ms: number) => {
    if (!scrubbing.current) {
      scrubbing.current = true
      if (playingRef.current) {
        setIsPlaying(false)
        void videoRef.current?.pauseAsync().catch(() => undefined)
      }
    }
    setPositionMs(ms)
    const now = Date.now()
    if (now - lastSeek.current < 60) return
    lastSeek.current = now
    void videoRef.current?.setPositionAsync(ms, SEEK).catch(() => undefined)
  }

  const onScrubEnd = (ms: number) => {
    scrubbing.current = false
    setPositionMs(ms)
    void videoRef.current?.setPositionAsync(ms, SEEK).catch(() => undefined)
  }

  return (
    <View style={styles.root}>
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#00BBFF" />
        </View>
      ) : (
        <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text allowFontScaling={false} numberOfLines={2} style={[styles.title, { fontFamily: theme.mediumFont }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text allowFontScaling={false} style={[styles.subtitle, { fontFamily: theme.regularFont }]}>
              {subtitle}
            </Text>
          ) : null}
          {videoUri ? (
            <View style={[styles.video, { width: videoW, height: videoH }]}>
              <Video
                ref={videoRef}
                source={{ uri: videoUri }}
                style={StyleSheet.absoluteFill}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={false}
                progressUpdateIntervalMillis={100}
                onLoad={(status) => {
                  setReady(true)
                  if (status.isLoaded && status.durationMillis) setDurationMs(status.durationMillis)
                }}
                onReadyForDisplay={() => setReady(true)}
                onError={() => setReady(true)}
                onPlaybackStatusUpdate={onStatus}
              />
              {!ready ? (
                <View style={styles.cover} pointerEvents="none">
                  <ActivityIndicator color="#00BBFF" size="large" />
                </View>
              ) : null}
              <View style={styles.playBar}>
                <PlayBar
                  playing={playing}
                  onTogglePlay={() => void togglePlay()}
                  positionMs={positionMs}
                  durationMs={durationMs}
                  onScrub={onScrub}
                  onScrubEnd={onScrubEnd}
                  markers={NO_MARKERS}
                  playLabel={t('coachReview.play')}
                  pauseLabel={t('coachReview.pause')}
                />
              </View>
            </View>
          ) : null}
          <View style={styles.body}>{children}</View>
        </ScrollView>
      )}
      <MainTabBarChrome activeTab={tab} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: PAD, paddingTop: 18, paddingBottom: 24 },
  title: { color: '#FFFFFF', fontSize: 22 },
  subtitle: { color: '#86A7D2', fontSize: 13, marginTop: 4 },
  video: { marginTop: 16, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000' },
  cover: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  playBar: { position: 'absolute', left: 14, right: 14, bottom: 14, zIndex: 20, elevation: 20 },
  body: { paddingTop: 16, gap: 12 },
})
