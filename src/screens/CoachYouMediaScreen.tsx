import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
  ScrollView,
  useWindowDimensions,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { SegmentedPills } from './progress/SegmentedPills'
import {
  CoachReviewStarsRow,
  formatCoachRatingLabel,
} from '../components/CoachReviewStars'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'
import { getThumbnailAsync } from '../lib/videoThumbnails'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { fetchCoachProfileReviews } from '../lib/coachProfileReviewsApi'
import { authClient } from '../lib/auth-client'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_LOCATION = require('../../assets/coachs/create-profile/icon-location.png')
const ICON_UPLOAD = require('../../assets/coachs/create-profile/icon-upload.png')

const PRO_PILL_COLORS = ['#00BBFF', '#003CFF', '#0022FF'] as const
const PRO_PILL_LOCS = [0.0907, 0.7715, 0.9093] as const
const AVATAR_SIZE = 96
const GAP = 10
const MEDIA_CAP = 30

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachYouMedia'>
type R = RouteProp<YouTabStackParamList, 'CoachYouMedia'>
type MediaTab = 'all' | 'videos' | 'photos'
type PickKind = 'video' | 'photo'

type MediaCell = {
  id: string
  kind: 'video' | 'photo'
  uri: string
  thumbUri: string | null
  durationSec: number | null
}

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '0:00'
  const total = Math.max(0, Math.round(sec))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function cellsFromRoute(
  items: NonNullable<YouTabStackParamList['CoachYouMedia']>['items'] | undefined,
): MediaCell[] {
  if (!items?.length) return []
  return items
    .filter((it) => typeof it.uri === 'string' && it.uri.length > 0)
    .map((it, i) => ({
      id: it.id || `m-${i}`,
      kind: it.kind,
      uri: it.uri,
      thumbUri: it.thumbUri ?? null,
      durationSec: it.durationSec ?? null,
    }))
}

/** Coach You-tab Photos & Videos gallery: hero + flat tabs + Add new + real uploads only. */
export function CoachYouMediaScreen() {
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])

  const name = route.params?.name?.trim() || t('coachCreateProfile.reviewNameFallback')
  const location = route.params?.location?.trim() || t('coachProfile.demoLocation')
  const imageUri = route.params?.imageUri ?? null

  const { data: session } = authClient.useSession()
  const myUserId = typeof session?.user?.id === 'string' ? session.user.id : null

  const [items, setItems] = useState<MediaCell[]>(() => cellsFromRoute(route.params?.items))
  const [tab, setTab] = useState<MediaTab>('all')
  const [preview, setPreview] = useState<MediaCell | null>(null)
  const [picking, setPicking] = useState(false)
  const [averageRating, setAverageRating] = useState<number | null>(null)
  const [reviewCount, setReviewCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled) return
      const next: MediaCell[] = []
      let i = 0
      for (const v of draft?.media?.videos ?? []) {
        if (!v.uri) continue
        next.push({
          id: `draft-v-${i++}`,
          kind: 'video',
          uri: v.uri,
          thumbUri: v.thumbUri,
          durationSec: v.durationSec,
        })
      }
      for (const p of draft?.media?.photos ?? []) {
        if (!p.uri) continue
        next.push({
          id: `draft-p-${i++}`,
          kind: 'photo',
          uri: p.uri,
          thumbUri: p.thumbUri,
          durationSec: null,
        })
      }
      // Prefer draft when it has media; otherwise keep route-passed items (e.g. gallery).
      if (next.length > 0) setItems(next)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!myUserId) return
    let cancelled = false
    void fetchCoachProfileReviews(myUserId)
      .then((reviews) => {
        if (cancelled) return
        setReviewCount(reviews.reviewCount)
        setAverageRating(reviews.reviewCount > 0 ? reviews.averageRating : null)
      })
      .catch(() => {
        if (cancelled) return
        setReviewCount(0)
        setAverageRating(null)
      })
    return () => {
      cancelled = true
    }
  }, [myUserId])

  const persist = useCallback(async (next: MediaCell[]) => {
    await saveCoachCreateProfileDraft({
      media: {
        videos: next
          .filter((m) => m.kind === 'video')
          .map((v) => ({
            uri: v.uri,
            durationSec: v.durationSec,
            thumbUri: v.thumbUri,
          })),
        photos: next
          .filter((m) => m.kind === 'photo')
          .map((p) => ({
            uri: p.uri,
            thumbUri: p.thumbUri,
          })),
      },
    })
  }, [])

  const filtered = useMemo(() => {
    if (tab === 'videos') return items.filter((i) => i.kind === 'video')
    if (tab === 'photos') return items.filter((i) => i.kind === 'photo')
    return items
  }, [items, tab])

  const atCap = items.length >= MEDIA_CAP
  const pad = 20
  const cell = (width - pad * 2 - GAP) / 2

  const pickKind = useCallback(
    async (kind: PickKind) => {
      if (picking || atCap) {
        if (atCap) {
          Alert.alert(
            t('coachCreateProfile.mediaCapTitle'),
            t('coachCreateProfile.mediaCapBody', { max: MEDIA_CAP }),
          )
        }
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

      setPicking(true)
      try {
        const remaining = MEDIA_CAP - items.length
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: kind === 'video' ? ['videos'] : ['images'],
          allowsMultipleSelection: true,
          selectionLimit: remaining,
          quality: 0.9,
          videoMaxDuration: 180,
        })
        if (result.canceled || !result.assets?.length) return

        const nextAdds: MediaCell[] = []
        for (const asset of result.assets) {
          if (!asset.uri) continue
          let thumbUri: string | null = asset.uri
          let durationSec: number | null = null
          if (kind === 'video') {
            durationSec =
              typeof asset.duration === 'number'
                ? asset.duration > 1000
                  ? asset.duration / 1000
                  : asset.duration
                : null
            try {
              const thumb = await getThumbnailAsync(asset.uri, { time: 500 })
              thumbUri = thumb.uri
            } catch {
              thumbUri = null
            }
          }
          nextAdds.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            kind,
            uri: asset.uri,
            thumbUri,
            durationSec,
          })
        }
        if (nextAdds.length === 0) return

        setItems((prev) => {
          const merged = [...prev, ...nextAdds].slice(0, MEDIA_CAP)
          void persist(merged)
          return merged
        })
      } finally {
        setPicking(false)
      }
    },
    [atCap, items.length, picking, persist, t],
  )

  const onAddNew = useCallback(() => {
    if (picking) return
    if (atCap) {
      Alert.alert(
        t('coachCreateProfile.mediaCapTitle'),
        t('coachCreateProfile.mediaCapBody', { max: MEDIA_CAP }),
      )
      return
    }
    if (tab === 'videos') {
      void pickKind('video')
      return
    }
    if (tab === 'photos') {
      void pickKind('photo')
      return
    }
    Alert.alert(t('coachProfile.mediaAddNew'), t('coachProfile.mediaAddChoose'), [
      { text: t('coachProfile.mediaVideos'), onPress: () => void pickKind('video') },
      { text: t('coachProfile.mediaPhotos'), onPress: () => void pickKind('photo') },
      { text: t('common.cancel'), style: 'cancel' },
    ])
  }, [atCap, pickKind, picking, t, tab])

  const addLabel =
    tab === 'videos'
      ? t('coachProfile.mediaAddVideo')
      : tab === 'photos'
        ? t('coachProfile.mediaAddPhoto')
        : t('coachProfile.mediaAddNew')

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: Math.max(28, insets.bottom + 24),
          paddingTop: 8,
        }}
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

        <View style={styles.heroRow}>
          <View style={styles.avatarRing}>
            <Image
              source={imageUri ? { uri: imageUri } : DEFAULT_PROFILE_PICTURE}
              style={styles.avatar}
              resizeMode="cover"
            />
          </View>
          <View style={styles.heroText}>
            <View style={styles.nameRow}>
              <Text
                style={[styles.name, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                numberOfLines={1}
              >
                {name}
              </Text>
              <View style={styles.proPill} accessibilityLabel="PRO">
                <LinearGradient
                  colors={[...PRO_PILL_COLORS]}
                  locations={[...PRO_PILL_LOCS]}
                  start={{ x: 0.05, y: 0.15 }}
                  end={{ x: 0.95, y: 0.85 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <Text
                  allowFontScaling={false}
                  style={[styles.proPillText, { fontFamily: theme.oswaldMedium }]}
                >
                  PRO
                </Text>
              </View>
            </View>
            <Text style={styles.role}>{t('coachCreateProfile.reviewRole')}</Text>
            <View style={styles.locationRow}>
              <Image source={ICON_LOCATION} style={styles.locationIcon} resizeMode="contain" />
              <Text style={styles.locationText} numberOfLines={1}>
                {location}
              </Text>
            </View>
            <View style={styles.ratingRow}>
              <CoachReviewStarsRow
                rating={reviewCount > 0 && averageRating != null ? averageRating : 0}
                size={14}
                gap={3}
              />
              <Text style={styles.ratingText}>
                {formatCoachRatingLabel(
                  averageRating,
                  reviewCount,
                  t('coachCreateProfile.reviewRatingEmpty')
                )}
              </Text>
            </View>
          </View>
        </View>

        <SegmentedPills<MediaTab>
          variant="flat"
          options={[
            { key: 'all', label: t('coachProfile.mediaAll'), testID: 'coach-you-media-all' },
            { key: 'videos', label: t('coachProfile.mediaVideos'), testID: 'coach-you-media-videos' },
            { key: 'photos', label: t('coachProfile.mediaPhotos'), testID: 'coach-you-media-photos' },
          ]}
          value={tab}
          onChange={setTab}
          fontFamily={theme.mediumFont}
          activeFontFamily={theme.semiBoldFont}
          style={styles.segments}
        />

        <Pressable
          onPress={onAddNew}
          disabled={picking}
          style={styles.addBtn}
          accessibilityRole="button"
          accessibilityLabel={addLabel}
          testID="coach-you-media-add"
        >
          {picking ? (
            <ActivityIndicator size="small" color="#00B8FF" />
          ) : (
            <Image source={ICON_UPLOAD} style={styles.addIcon} resizeMode="contain" />
          )}
          <Text
            allowFontScaling={false}
            style={[styles.addLabel, { fontFamily: theme.mediumFont ?? theme.regularFont }]}
          >
            {addLabel}
          </Text>
        </Pressable>

        {filtered.length > 0 ? (
          <View style={[styles.grid, { gap: GAP }]}>
            {filtered.map((item) => {
              const src = item.thumbUri || item.uri
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setPreview(item)}
                  style={[styles.cell, { width: cell, height: cell * 1.15 }]}
                  accessibilityRole="button"
                >
                  {src ? (
                    <Image source={{ uri: src }} style={styles.cellImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.cellFallback}>
                      <Ionicons name="videocam" size={28} color="#86A7D2" />
                    </View>
                  )}
                  {item.kind === 'video' ? (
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
              )
            })}
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={preview != null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.previewRoot}>
          <Pressable style={styles.previewBackdrop} onPress={() => setPreview(null)} />
          <View style={[styles.previewSheet, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
            {preview ? (
              <Image
                source={{ uri: preview.thumbUri || preview.uri }}
                style={styles.previewImage}
                resizeMode="contain"
              />
            ) : null}
            <Pressable onPress={() => setPreview(null)} style={styles.previewClose}>
              <Text style={styles.previewCloseText}>{t('common.dismiss')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  )
}

function getStyles(theme: {
  regularFont?: string
  mediumFont?: string
  semiBoldFont?: string
  oswaldMedium?: string
}) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: '#030A17' },
    scroll: { flex: 1 },
    backBtn: { alignSelf: 'flex-start', marginBottom: 8, marginLeft: -4 },
    heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginBottom: 18 },
    avatarRing: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      borderWidth: 2,
      borderColor: '#07256D',
      overflow: 'hidden',
      backgroundColor: '#061428',
      boxShadow: '0px 0px 10px 0px #0048FF80',
    },
    avatar: { width: '100%', height: '100%' },
    heroText: { flex: 1, minWidth: 0, gap: 4, paddingTop: 2 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    name: { flexShrink: 1, color: '#FFFFFF', fontSize: 22, lineHeight: 28 },
    proPill: {
      height: 26,
      minWidth: 48,
      paddingHorizontal: 10,
      borderRadius: 999,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0px 0px 16px 0px #35C7FF inset, 0px 0px 15px 0px #0015D4',
    },
    proPillText: { zIndex: 1, color: '#FFFFFF', fontSize: 11, letterSpacing: 1.1 },
    role: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
      lineHeight: 18,
    },
    locationRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    locationIcon: { width: 16, height: 16 },
    locationText: {
      flexShrink: 1,
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
    },
    ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    star: { width: 16, height: 16 },
    ratingText: {
      marginLeft: 6,
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 13,
    },
    segments: { alignSelf: 'stretch', marginBottom: 14 },
    addBtn: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 48,
      marginBottom: 16,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      boxShadow: '0px 0px 24px 0px #0048FF66 inset',
    },
    addIcon: { width: 22, height: 22 },
    addLabel: {
      color: '#00B8FF',
      fontSize: 15,
      lineHeight: 20,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: {
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: '#041028',
      borderWidth: 1,
      borderColor: '#07256D',
    },
    cellImage: { width: '100%', height: '100%' },
    cellFallback: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#041028',
    },
    playBadge: {
      position: 'absolute',
      left: 10,
      bottom: 10,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: 'rgba(0,0,0,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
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
    durationText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
    previewRoot: { flex: 1, justifyContent: 'flex-end' },
    previewBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.65)' },
    previewSheet: {
      backgroundColor: '#030A17',
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderWidth: 1,
      borderColor: '#07256D',
      padding: 16,
      alignItems: 'center',
    },
    previewImage: { width: '100%', height: 320, borderRadius: 12 },
    previewClose: { marginTop: 14, paddingVertical: 10 },
    previewCloseText: {
      color: '#86A7D2',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 15,
    },
  })
}
