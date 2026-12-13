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
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { useSessionData } from '../context/SessionDataContext'
import { SegmentedPills } from './progress/SegmentedPills'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import { authClient } from '../lib/auth-client'
import { getThumbnailAsync } from '../lib/videoThumbnails'
import { resolveUploadUrl } from '../lib/mediaUrl'
import {
  deletePlayerProfileMedia,
  fetchPlayerProfileMedia,
  uploadPlayerProfileMedia,
  type PlayerProfileMediaItem,
} from '../lib/playerProfileMediaApi'
import type { MainStackParamList } from '../navigation/types'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'

const ICON_UPLOAD = require('../../assets/coachs/create-profile/icon-upload.png')

const GAP = 10
const MEDIA_CAP = 30

type Nav = NativeStackNavigationProp<MainStackParamList, 'PlayerProfileMedia'>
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

function cellFromApi(item: PlayerProfileMediaItem): MediaCell {
  const mediaUri = resolveUploadUrl(item.mediaUrl) ?? item.mediaUrl
  const thumb = item.thumbUrl ? resolveUploadUrl(item.thumbUrl) : null
  return {
    id: item.id,
    kind: item.kind === 'video' ? 'video' : 'photo',
    uri: mediaUri,
    thumbUri: thumb ?? (item.kind === 'photo' ? mediaUri : null),
    durationSec: item.durationSec,
  }
}

/** Player Settings → Photos & Videos: manage curated profile gallery. */
export function PlayerProfileMediaScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const { profileName, profileImageUri, profileAreaLocation } = useSessionData()
  const styles = useMemo(() => getStyles(theme), [theme])
  const { data: session } = authClient.useSession()
  const myUserId = typeof session?.user?.id === 'string' ? session.user.id : null

  const [items, setItems] = useState<MediaCell[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<MediaTab>('all')
  const [preview, setPreview] = useState<MediaCell | null>(null)
  const [picking, setPicking] = useState(false)

  const reload = useCallback(async () => {
    if (!myUserId) {
      setItems([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const rows = await fetchPlayerProfileMedia(myUserId)
      setItems(rows.map(cellFromApi))
    } finally {
      setLoading(false)
    }
  }, [myUserId])

  useEffect(() => {
    void reload()
  }, [reload])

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
            t('inviteExtra.playerMediaCapTitle'),
            t('inviteExtra.playerMediaCapBody', { max: MEDIA_CAP })
          )
        }
        return
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (permission.status !== 'granted') {
        Alert.alert(
          t('coachCreateProfile.photoPermissionTitle'),
          t('coachCreateProfile.mediaPermissionBody')
        )
        return
      }

      setPicking(true)
      try {
        const remaining = MEDIA_CAP - items.length
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: kind === 'video' ? ['videos'] : ['images'],
          allowsMultipleSelection: true,
          selectionLimit: Math.min(remaining, 6),
          quality: 0.9,
          videoMaxDuration: 180,
        })
        if (result.canceled || !result.assets?.length) return

        for (const asset of result.assets) {
          if (!asset.uri) continue
          const uploaded = await uploadPlayerProfileMedia({
            uri: asset.uri,
            kind,
            mimeType: asset.mimeType ?? undefined,
            fileName: asset.fileName ?? undefined,
          })
          if (!uploaded) {
            Alert.alert(t('inviteExtra.playerMediaUploadFailed'))
            continue
          }
          let cellItem = cellFromApi(uploaded)
          if (kind === 'video' && !cellItem.thumbUri) {
            try {
              const thumb = await getThumbnailAsync(asset.uri, { time: 500 })
              cellItem = { ...cellItem, thumbUri: thumb.uri }
            } catch {
              /* keep null */
            }
          }
          setItems((prev) => [...prev, cellItem].slice(0, MEDIA_CAP))
        }
      } finally {
        setPicking(false)
      }
    },
    [atCap, items.length, picking, t]
  )

  const onAddNew = useCallback(() => {
    if (picking) return
    if (atCap) {
      Alert.alert(
        t('inviteExtra.playerMediaCapTitle'),
        t('inviteExtra.playerMediaCapBody', { max: MEDIA_CAP })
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
    Alert.alert(t('inviteExtra.playerMediaAddNew'), t('inviteExtra.playerMediaAddChoose'), [
      { text: t('coachProfile.mediaVideos'), onPress: () => void pickKind('video') },
      { text: t('coachProfile.mediaPhotos'), onPress: () => void pickKind('photo') },
      { text: t('common.cancel'), style: 'cancel' },
    ])
  }, [atCap, pickKind, picking, t, tab])

  const onDelete = useCallback(
    (item: MediaCell) => {
      Alert.alert(t('inviteExtra.playerMediaDeleteTitle'), t('inviteExtra.playerMediaDeleteBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await deletePlayerProfileMedia(item.id)
              if (!ok) {
                Alert.alert(t('inviteExtra.playerMediaUploadFailed'))
                return
              }
              setItems((prev) => prev.filter((x) => x.id !== item.id))
              setPreview(null)
            })()
          },
        },
      ])
    },
    [t]
  )

  const addLabel =
    tab === 'videos'
      ? t('coachProfile.mediaAddVideo')
      : tab === 'photos'
        ? t('coachProfile.mediaAddPhoto')
        : t('inviteExtra.playerMediaAddNew')

  const name = profileName?.trim() || t('inviteExtra.playerMediaFallbackName')
  const location = profileAreaLocation?.trim() || t('inviteExtra.playerMediaFallbackLocation')

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: Math.max(28, insets.bottom + 100),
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

        <Text
          allowFontScaling={false}
          style={[styles.pageTitle, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
        >
          {t('inviteExtra.playerMediaTitle')}
        </Text>

        <View style={styles.heroRow}>
          <View style={styles.avatarRing}>
            <Image
              source={profileImageUri ? { uri: profileImageUri } : DEFAULT_PROFILE_PICTURE}
              style={styles.avatar}
              resizeMode="cover"
            />
          </View>
          <View style={styles.heroText}>
            <Text
              style={[styles.name, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
              numberOfLines={1}
            >
              {name}
            </Text>
            <Text style={styles.locationText} numberOfLines={1}>
              {location}
            </Text>
          </View>
        </View>

        <SegmentedPills<MediaTab>
          variant="flat"
          options={[
            { key: 'all', label: t('coachProfile.mediaAll') },
            { key: 'videos', label: t('coachProfile.mediaVideos') },
            { key: 'photos', label: t('coachProfile.mediaPhotos') },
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

        {loading ? (
          <ActivityIndicator style={{ marginTop: 24 }} color="#00B8FF" />
        ) : filtered.length > 0 ? (
          <View style={[styles.grid, { gap: GAP }]}>
            {filtered.map((item) => {
              const src = item.thumbUri || item.uri
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setPreview(item)}
                  onLongPress={() => onDelete(item)}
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
        ) : (
          <Text style={styles.empty}>{t('inviteExtra.playerMediaEmpty')}</Text>
        )}
      </ScrollView>

      <Modal visible={preview != null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable style={styles.previewBackdrop} onPress={() => setPreview(null)}>
          {preview ? (
            <View style={styles.previewCard}>
              <Image
                source={{ uri: preview.thumbUri || preview.uri }}
                style={styles.previewImage}
                resizeMode="contain"
              />
              <Pressable style={styles.previewDelete} onPress={() => onDelete(preview)}>
                <Text style={styles.previewDeleteText}>{t('common.delete')}</Text>
              </Pressable>
            </View>
          ) : null}
        </Pressable>
      </Modal>

      <MainTabBarChrome activeTab="You" />
    </View>
  )
}

function getStyles(theme: { regularFont?: string; mediumFont?: string; semiBoldFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: '#050A18' },
    scroll: { flex: 1 },
    backBtn: { alignSelf: 'flex-start', marginBottom: 8, paddingVertical: 4 },
    pageTitle: { color: '#FFFFFF', fontSize: 28, marginBottom: 18 },
    heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
    avatarRing: {
      width: 72,
      height: 72,
      borderRadius: 36,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: '#1B3A7A',
    },
    avatar: { width: '100%', height: '100%' },
    heroText: { flex: 1, minWidth: 0 },
    name: { color: '#FFFFFF', fontSize: 20, marginBottom: 4 },
    locationText: { color: '#86A7D2', fontSize: 14 },
    segments: { marginBottom: 14 },
    addBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: '#1B3A7A',
      backgroundColor: '#0A1633',
      paddingVertical: 14,
      marginBottom: 16,
    },
    addIcon: { width: 22, height: 22 },
    addLabel: { color: '#FFFFFF', fontSize: 16 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: {
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: '#0A1633',
      borderWidth: 1,
      borderColor: '#132A5C',
    },
    cellImage: { width: '100%', height: '100%' },
    cellFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    playBadge: {
      position: 'absolute',
      top: 10,
      left: 10,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: 'rgba(0,0,0,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    durationPill: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(0,0,0,0.6)',
    },
    durationText: { color: '#FFFFFF', fontSize: 11 },
    empty: {
      color: '#86A7D2',
      fontSize: 14,
      textAlign: 'center',
      marginTop: 28,
      fontFamily: theme.regularFont,
    },
    previewBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.82)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    },
    previewCard: { width: '100%', maxWidth: 420, alignItems: 'center', gap: 14 },
    previewImage: { width: '100%', height: 360, borderRadius: 16 },
    previewDelete: {
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 999,
      backgroundColor: '#B42318',
    },
    previewDeleteText: { color: '#FFFFFF', fontSize: 15, fontFamily: theme.mediumFont },
  })
}

export default PlayerProfileMediaScreen
