import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Modal,
  Alert,
  useWindowDimensions,
  Platform,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import * as ImagePicker from 'expo-image-picker'
import { Video, ResizeMode } from 'expo-av'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, TextButton, UI } from '../components/ui'
import { CoachCreateProfileProgress } from '../components/CoachCreateProfileProgress'
import { getThumbnailAsync } from '../lib/videoThumbnails'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_UPLOAD = require('../../assets/coachs/create-profile/icon-upload.png')
const MEDIA_CAP = 15

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileMedia'>
type MediaTab = 'video' | 'photos'

type MediaItem = {
  id: string
  uri: string
  /** Video duration in seconds (ImagePicker); null for photos. */
  durationSec: number | null
  thumbUri: string | null
}

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '0:00'
  const totalSec = Math.max(0, Math.round(sec))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Coach create-profile step 3 / 5 — Media (videos & photos). */
export function CoachCreateProfileMediaScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])

  const [tab, setTab] = useState<MediaTab>('video')
  const [videos, setVideos] = useState<MediaItem[]>([])
  const [photos, setPhotos] = useState<MediaItem[]>([])
  const [preview, setPreview] = useState<MediaItem | null>(null)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled) return
      const m = draft?.media
      if (m) {
        if (m.videos?.length) {
          setVideos(
            m.videos.map((v, i) => ({
              id: `draft-v-${i}`,
              uri: v.uri,
              durationSec: v.durationSec,
              thumbUri: v.thumbUri,
            })),
          )
        }
        if (m.photos?.length) {
          setPhotos(
            m.photos.map((p, i) => ({
              id: `draft-p-${i}`,
              uri: p.uri,
              durationSec: null,
              thumbUri: p.thumbUri,
            })),
          )
        }
      }
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(async () => {
    await saveCoachCreateProfileDraft({
      media: {
        videos: videos.map((v) => ({
          uri: v.uri,
          durationSec: v.durationSec,
          thumbUri: v.thumbUri,
        })),
        photos: photos.map((p) => ({
          uri: p.uri,
          thumbUri: p.thumbUri,
        })),
      },
    })
  }, [photos, videos])

  const dirty = videos.length > 0 || photos.length > 0
  useCoachCreateProfileLeaveGuard({ dirty: hydrated && dirty, onSaveDraft: saveDraft })

  const items = tab === 'video' ? videos : photos
  const count = items.length
  const atCap = count >= MEDIA_CAP
  const gap = 12
  const pad = 20
  const cell = (width - pad * 2 - gap) / 2

  const onContinue = useCallback(() => {
    void saveDraft().then(() => navigation.navigate('CoachCreateProfileAvailability'))
  }, [navigation, saveDraft])

  const pickMedia = useCallback(async () => {
    if (atCap) {
      Alert.alert(t('coachCreateProfile.mediaCapTitle'), t('coachCreateProfile.mediaCapBody', { max: MEDIA_CAP }))
      return
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (permission.status !== 'granted') {
      Alert.alert(
        t('coachCreateProfile.photoPermissionTitle'),
        t('coachCreateProfile.mediaPermissionBody'),
      )
      return
    }

    const remaining = MEDIA_CAP - count
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: tab === 'video' ? ['videos'] : ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.9,
      videoMaxDuration: 180,
    })
    if (result.canceled || !result.assets?.length) return

    const next: MediaItem[] = []
    for (const asset of result.assets) {
      if (!asset.uri) continue
      let thumbUri: string | null = asset.uri
      let durationSec: number | null = null
      if (tab === 'video') {
        durationSec = typeof asset.duration === 'number' ? asset.duration : null
        try {
          const thumb = await getThumbnailAsync(asset.uri, { time: 500 })
          thumbUri = thumb.uri
        } catch {
          thumbUri = null
        }
      }
      next.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        uri: asset.uri,
        durationSec,
        thumbUri,
      })
    }
    if (next.length === 0) return

    if (tab === 'video') {
      setVideos((prev) => [...prev, ...next].slice(0, MEDIA_CAP))
    } else {
      setPhotos((prev) => [...prev, ...next].slice(0, MEDIA_CAP))
    }
  }, [atCap, count, t, tab])

  const removeItem = useCallback(
    (id: string) => {
      if (tab === 'video') setVideos((prev) => prev.filter((m) => m.id !== id))
      else setPhotos((prev) => prev.filter((m) => m.id !== id))
      setPreview((p) => (p?.id === id ? null : p))
    },
    [tab],
  )

  const canContinue = videos.length + photos.length > 0

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollInner, { paddingBottom: Math.max(28, insets.bottom + 24) }]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.goBack')}
        >
          <Ionicons name="chevron-back" size={28} color="#86A7D2" />
        </Pressable>

        <Text
          allowFontScaling={false}
          style={[styles.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
        >
          {t('coachCreateProfile.mediaTitle')}
        </Text>

        <CoachCreateProfileProgress step={3} style={styles.progress} />

        <View style={styles.pillTrack}>
          <PillTab
            label={t('coachCreateProfile.mediaVideo')}
            count={videos.length}
            selected={tab === 'video'}
            onPress={() => setTab('video')}
            theme={theme}
          />
          <PillTab
            label={t('coachCreateProfile.mediaPhotos')}
            count={photos.length}
            selected={tab === 'photos'}
            onPress={() => setTab('photos')}
            theme={theme}
          />
        </View>

        {items.length > 0 ? (
          <ScrollView
            style={[styles.gridViewport, { maxHeight: cell * 2 + gap }]}
            contentContainerStyle={[styles.grid, { gap }]}
            showsVerticalScrollIndicator={items.length > 4}
            nestedScrollEnabled
            bounces={items.length > 4}
          >
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setPreview(item)}
                onLongPress={() => removeItem(item.id)}
                style={[styles.cell, { width: cell, height: cell }]}
                accessibilityRole="button"
                accessibilityLabel={
                  tab === 'video'
                    ? t('coachCreateProfile.playVideo')
                    : t('coachCreateProfile.viewPhoto')
                }
              >
                {item.thumbUri || (tab === 'photos' ? item.uri : null) ? (
                  <Image
                    source={{ uri: item.thumbUri ?? item.uri }}
                    style={styles.cellImage}
                  />
                ) : (
                  <View style={styles.cellFallback}>
                    <Ionicons name="videocam" size={28} color="#86A7D2" />
                  </View>
                )}
                {tab === 'video' ? (
                  <>
                    <View style={styles.playBadge}>
                      <Ionicons name="play" size={14} color="#FFFFFF" style={{ marginLeft: 2 }} />
                    </View>
                    <View style={styles.durationPill}>
                      <Text allowFontScaling={false} style={styles.durationText}>
                        {formatDuration(item.durationSec)}
                      </Text>
                    </View>
                  </>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {!atCap ? (
          <Pressable
            onPress={() => void pickMedia()}
            style={styles.uploadCard}
            accessibilityRole="button"
            accessibilityLabel={t('coachCreateProfile.uploadMedia')}
            testID="coach-create-profile-upload-media"
          >
            <Image source={ICON_UPLOAD} style={styles.uploadIcon} resizeMode="contain" />
            <Text
              allowFontScaling={false}
              style={[styles.uploadTitle, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
            >
              {t('coachCreateProfile.uploadMedia')}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.uploadSub, { fontFamily: theme.regularFont }]}
            >
              {t('coachCreateProfile.uploadMediaSub')}
            </Text>
          </Pressable>
        ) : null}

        <GlowButton
          label={t('coachCreateProfile.continue')}
          variant="accent"
          onPress={onContinue}
          disabled={!canContinue}
          style={styles.continue}
          testID="coach-create-profile-media-continue"
        />
        {/* TEMP: remove before ship */}
        <TextButton
          label={t('coachCreateProfile.skipDev')}
          onPress={onContinue}
          testID="coach-create-profile-media-skip"
          style={styles.skip}
        />
      </ScrollView>

      <Modal
        visible={preview != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreview(null)}
      >
        <View style={styles.previewRoot}>
          <Pressable style={styles.previewBackdrop} onPress={() => setPreview(null)} />
          <View style={[styles.previewSheet, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
            <View style={styles.previewHeader}>
              <Pressable onPress={() => setPreview(null)} hitSlop={10}>
                <Ionicons name="close" size={28} color="#FFFFFF" />
              </Pressable>
              {preview ? (
                <Pressable onPress={() => removeItem(preview.id)} hitSlop={10}>
                  <Text allowFontScaling={false} style={styles.removeText}>
                    {t('coachCreateProfile.removeMedia')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {preview && tab === 'video' ? (
              <Video
                source={{ uri: preview.uri }}
                style={styles.previewMedia}
                useNativeControls
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay
              />
            ) : preview ? (
              <Image source={{ uri: preview.uri }} style={styles.previewMedia} resizeMode="contain" />
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  )
}

function PillTab({
  label,
  count,
  selected,
  onPress,
  theme,
}: {
  label: string
  count: number
  selected: boolean
  onPress: () => void
  theme: { mediumFont?: string }
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[stylesShared.pill, selected ? stylesShared.pillOn : stylesShared.pillOff]}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
    >
      <Text
        allowFontScaling={false}
        style={[
          stylesShared.pillLabel,
          selected ? stylesShared.pillLabelOn : stylesShared.pillLabelOff,
          { fontFamily: theme.mediumFont },
        ]}
      >
        {label}
      </Text>
      <View style={stylesShared.badge}>
        <Text
          allowFontScaling={false}
          style={[
            stylesShared.badgeText,
            { color: selected ? '#07256D' : '#00B8FF', fontFamily: theme.mediumFont },
          ]}
        >
          {count}
        </Text>
      </View>
    </Pressable>
  )
}

const stylesShared = StyleSheet.create({
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillOn: {
    backgroundColor: '#2CA3FF',
    borderColor: '#2FBDFF80',
    boxShadow: '0px 0px 20px 0px #FFFFFF inset, 0px 0px 20px 0px #0048FF',
  },
  pillOff: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  pillLabel: { fontSize: 15 },
  pillLabelOn: { color: '#07256D' },
  pillLabelOff: { color: '#FFFFFF' },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0066FF40',
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
})

function getStyles(theme: {
  backgroundColor?: string
  mediumFont?: string
  regularFont?: string
  semiBoldFont?: string
}) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.backgroundColor ?? UI.pageBg,
    },
    scroll: { flex: 1 },
    scrollInner: {
      paddingHorizontal: 20,
      paddingTop: 4,
    },
    backBtn: {
      alignSelf: 'flex-start',
      marginBottom: 4,
      marginLeft: -4,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 26,
      lineHeight: 32,
      textAlign: 'center',
      marginBottom: 14,
    },
    progress: {
      marginBottom: 18,
    },
    pillTrack: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      padding: 4,
      borderRadius: 999,
      backgroundColor: '#041641',
      borderWidth: 1,
      borderColor: '#0048FF80',
      boxShadow: '0px 0px 20px 0px #0048FF80, 0px 0px 20px 0px #0048FF80 inset',
      marginBottom: 16,
    },
    /** Clips to a 2×2 page; scroll for the rest. */
    gridViewport: {
      marginBottom: 14,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    cell: {
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: '#0A1E4D',
    },
    cellImage: {
      width: '100%',
      height: '100%',
    },
    cellFallback: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#0A1E4D',
    },
    playBadge: {
      position: 'absolute',
      left: 10,
      bottom: 10,
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.25)',
    },
    durationPill: {
      position: 'absolute',
      right: 10,
      bottom: 10,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(0,0,0,0.55)',
    },
    durationText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '600',
    },
    uploadCard: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 22,
      paddingHorizontal: 16,
      borderRadius: 20,
      backgroundColor: '#030A17',
      borderWidth: 1,
      borderColor: '#07256D',
      boxShadow: '0px 0px 30px 0px #0048FF80 inset',
      marginBottom: 28,
    },
    uploadIcon: {
      width: 28,
      height: 28,
    },
    uploadTitle: {
      color: '#FFFFFF',
      fontSize: 16,
      marginTop: 4,
    },
    uploadSub: {
      color: '#86A7D2',
      fontSize: 13,
      textAlign: 'center',
    },
    continue: {
      alignSelf: 'stretch',
    },
    skip: {
      marginTop: 10,
      alignSelf: 'stretch',
    },
    previewRoot: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.82)',
    },
    previewBackdrop: {
      ...StyleSheet.absoluteFillObject,
    },
    previewSheet: {
      marginHorizontal: 16,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: '#030A17',
      borderWidth: 1,
      borderColor: '#07256D',
    },
    previewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingTop: Platform.OS === 'ios' ? 14 : 12,
      paddingBottom: 8,
    },
    removeText: {
      color: '#FF6B7A',
      fontSize: 15,
      fontWeight: '600',
    },
    previewMedia: {
      width: '100%',
      aspectRatio: 1,
      backgroundColor: '#000',
    },
  })
}
