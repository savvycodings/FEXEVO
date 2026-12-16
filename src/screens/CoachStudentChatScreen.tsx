import React, { useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Alert,
  Platform,
  Modal,
  Pressable,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import * as ImagePicker from 'expo-image-picker'
import { Video, ResizeMode } from 'expo-av'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import { Header } from '../components/Header'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import type {
  CoachStudentChatParams,
  MainStackParamList,
  MyCoachTabStackParamList,
} from '../navigation/types'
import { authClient } from '../lib/auth-client'
import { getCachedProfile } from '../lib/profile-cache'
import { useTranslation } from 'react-i18next'
import Svg, { Path } from 'react-native-svg'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { profileImageSource } from '../lib/defaultProfilePicture'
import { fetchPendingCoachReviewIdForStudent } from '../lib/coachStudentPendingReview'
import { resolveUploadUrl } from '../lib/mediaUrl'
import { getThumbnailAsync } from '../lib/videoThumbnails'

const BG = '#030A17'
const MUTED = '#86A7D2'
/** Match Header / tab-bar hairline. */
const SECTION_STROKE = 'rgba(0, 102, 255, 0.3)'
const PEER_HEADER_V_PAD = 10
const SEND_ICON_COLOR = '#FFFFFF'
const BUBBLE_MINE_GRAD = ['#00BBFF', '#003CFF', '#0022FF'] as const
const BUBBLE_MINE_LOCS = [0.0907, 0.7715, 0.9093] as const
/** Figma composer stroke: 92.8° blue fade band. */
const COMPOSER_GRAD = ['#006EFF', 'rgba(0, 110, 255, 0)', '#006EFF', 'rgba(0, 110, 255, 0)'] as const
const COMPOSER_LOCS = [0, 0.33, 0.66, 1] as const
const COMPOSER_GRAD_START = { x: 0.001, y: 0.476 }
const COMPOSER_GRAD_END = { x: 0.999, y: 0.524 }
const INPUT_LINE_H = 20
const INPUT_MIN_H = 28
const INPUT_MAX_H = INPUT_LINE_H * 6
const ATTACH_BTN_SIZE = 28

const ICON_CALL = require('../../assets/coachsignup/call.svg')
const ICON_CAMERA = require('../../assets/coachsignup/camra.svg')
const ICON_MIC = require('../../assets/coachsignup/mic.svg')
const NEWVIDEO_SVG = require('../../assets/chat/newvideo.svg')
const NEWVIDEO_ROW_H = 16
const NEWVIDEO_ROW_W = Math.round((72 / 13) * NEWVIDEO_ROW_H)

type ChatStackNav = NativeStackNavigationProp<MyCoachTabStackParamList>
type CoachChatRoute = RouteProp<MyCoachTabStackParamList, 'CoachStudentChat'>
type FriendChatRoute = RouteProp<MainStackParamList, 'FriendChat'>
type R = CoachChatRoute | FriendChatRoute

function ChatSendIcon({ size = 22, color = SEND_ICON_COLOR }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21.0477 3.05293C18.8697 0.707361 2.48648 6.4532 2.50001 8.551C2.51535 10.9299 8.89809 11.6617 10.6672 12.1581C11.7311 12.4565 12.016 12.7625 12.2613 13.8781C13.3723 18.9305 13.9301 21.4435 15.2014 21.4996C17.2278 21.5892 23.1733 5.342 21.0477 3.05293Z"
        stroke={color}
        strokeWidth={1.5}
      />
      <Path d="M11.5 12.5L15 9" stroke={color} strokeWidth={1.5} />
    </Svg>
  )
}

type ChatMediaType = 'image' | 'video'

type ChatRow = {
  id: string
  senderUserId: string
  body: string
  kind: 'text' | ChatMediaType | string
  mediaUrl: string | null
  mediaType: ChatMediaType | null
  createdAt: string
}

type PendingAttachment = {
  localUri: string
  mediaType: ChatMediaType
  mimeType: string
  fileName: string
  thumbUri: string | null
}

function unwrapFetchBody(res: unknown): Record<string, unknown> {
  return ((res as { data?: unknown })?.data ?? res) as Record<string, unknown>
}

/**
 * Readable text for a failed fetch, or null when the response is fine.
 * The auth client hands back failures as `{ data: null, error: { status, statusText, error } }`
 * (an object), so `String(body.error)` printed "[object Object]". A 403 / "Not friends" from the
 * friend-chat API means the friend request hasn't been accepted yet.
 */
function fetchErrorText(body: Record<string, unknown>, notFriendsText: string | null): string | null {
  const err = body?.error
  if (err == null || err === false || err === '') return null
  let status: number | undefined
  let message = ''
  if (typeof err === 'string') {
    message = err
  } else if (typeof err === 'object') {
    const e = err as { status?: unknown; error?: unknown; message?: unknown; statusText?: unknown }
    if (typeof e.status === 'number') status = e.status
    const raw = [e.error, e.message, e.statusText].find((v) => typeof v === 'string' && v.trim())
    message = typeof raw === 'string' ? raw : ''
  }
  if (notFriendsText && (status === 403 || /not friends/i.test(message))) return notFriendsText
  return message.trim() || 'Something went wrong. Please try again.'
}

function normalizeMessage(raw: Record<string, unknown>): ChatRow | null {
  const id = typeof raw.id === 'string' ? raw.id : null
  const senderUserId = typeof raw.senderUserId === 'string' ? raw.senderUserId : null
  const body = typeof raw.body === 'string' ? raw.body : null
  if (!id || !senderUserId || body == null) return null
  let createdAt = ''
  const ca = raw.createdAt
  if (typeof ca === 'string') createdAt = ca
  else if (ca instanceof Date) createdAt = ca.toISOString()
  else if (ca != null) createdAt = String(ca)

  const kind = typeof raw.kind === 'string' && raw.kind.trim() ? raw.kind.trim() : 'text'
  const meta =
    raw.metadata && typeof raw.metadata === 'object'
      ? (raw.metadata as Record<string, unknown>)
      : null
  const mediaUrlRaw =
    typeof meta?.mediaUrl === 'string'
      ? meta.mediaUrl.trim()
      : typeof raw.mediaUrl === 'string'
        ? raw.mediaUrl.trim()
        : ''
  const mediaTypeRaw =
    typeof meta?.mediaType === 'string'
      ? meta.mediaType.trim().toLowerCase()
      : kind === 'video' || kind === 'image'
        ? kind
        : ''
  const mediaType: ChatMediaType | null =
    mediaTypeRaw === 'video' || mediaTypeRaw === 'image' ? mediaTypeRaw : null
  const mediaUrl = mediaUrlRaw ? resolveUploadUrl(mediaUrlRaw) ?? mediaUrlRaw : null

  return { id, senderUserId, body, kind, mediaUrl, mediaType, createdAt }
}

function guessMime(mediaType: ChatMediaType, fileName: string): string {
  const lower = fileName.toLowerCase()
  if (mediaType === 'video') {
    if (lower.endsWith('.mov')) return 'video/quicktime'
    if (lower.endsWith('.webm')) return 'video/webm'
    return 'video/mp4'
  }
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  return 'image/jpeg'
}

function formatMsgTime(iso: string, locale: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
}

export function CoachStudentChatScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const { data: session } = authClient.useSession()
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<ChatStackNav>()
  const route = useRoute<R>()
  const isFriendChat = route.name === 'FriendChat'
  const {
    peerUserId,
    peerName,
    peerLocation,
    peerImageUri,
    pendingCoachReviewId: initialPendingCoachReviewId,
    peerRole = 'student',
  } = route.params as CoachStudentChatParams & {
    pendingCoachReviewId?: string | null
    peerRole?: 'coach' | 'student'
  }

  const chatApiBase = isFriendChat ? '/friends/chat' : '/profile/coach-student-chat'

  /** Student is viewing their coach (peer is a coach), vs. coach viewing a student. */
  const peerIsCoach = !isFriendChat && peerRole === 'coach'
  const mainNav = navigation as unknown as NativeStackNavigationProp<MainStackParamList>

  const [pendingCoachReviewId, setPendingCoachReviewId] = useState<string | null>(
    typeof initialPendingCoachReviewId === 'string' && initialPendingCoachReviewId.trim().length > 0
      ? initialPendingCoachReviewId.trim()
      : null
  )

  useFocusEffect(
    useCallback(() => {
      if (isFriendChat || peerIsCoach) return
      let cancelled = false
      void fetchPendingCoachReviewIdForStudent(peerUserId).then((id) => {
        if (!cancelled) setPendingCoachReviewId(id)
      })
      return () => {
        cancelled = true
      }
    }, [peerUserId, peerIsCoach, isFriendChat])
  )

  const showNewVideoRow = !isFriendChat && !!pendingCoachReviewId

  const listRef = useRef<FlatList<ChatRow>>(null)
  const [myUserId, setMyUserId] = useState<string | null>(null)
  const [rows, setRows] = useState<ChatRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null)
  /** Peer's presence (what the header row shows). */
  const [peerOnline, setPeerOnline] = useState(true)
  /** Your presence (what the dropdown edits / peers see on their side). */
  const [myOnline, setMyOnline] = useState(true)
  const [presenceOpen, setPresenceOpen] = useState(false)
  const [savingPresence, setSavingPresence] = useState(false)
  /** Grows with typed lines instead of scrolling inside a fixed box. */
  const [inputHeight, setInputHeight] = useState(INPUT_MIN_H)

  const fonts = useMemo(
    () => ({
      regularFont: theme.regularFont,
      mediumFont: theme.mediumFont,
      semiBoldFont: theme.semiBoldFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const peerAvatarSource = profileImageSource(peerImageUri)

  const sessionUserId =
    typeof session?.user?.id === 'string' && session.user.id.length > 0 ? session.user.id : null
  const effectiveMyUserId = sessionUserId ?? myUserId

  const resolveSession = useCallback(async () => {
    const sessionResult = await authClient.getSession().catch(() => null)
    const sessionData: any = (sessionResult as any)?.data ?? sessionResult
    const uid = sessionData?.user?.id
    if (typeof uid === 'string' && uid.length > 0) setMyUserId(uid)
    else {
      const cached = await getCachedProfile().catch(() => null)
      const cid = (cached as any)?.user?.id
      if (typeof cid === 'string' && cid.length > 0) setMyUserId(cid)
    }
  }, [])

  const fetchMessages = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await authClient.$fetch(`${chatApiBase}/${peerUserId}/messages`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
      const body = unwrapFetchBody(res)
      const rawList = body.messages
      if (!Array.isArray(rawList)) {
        setRows([])
        setLoadError(typeof body.error === 'string' ? body.error : 'Could not load messages.')
        return
      }
      const next: ChatRow[] = []
      for (const item of rawList) {
        if (item && typeof item === 'object') {
          const n = normalizeMessage(item as Record<string, unknown>)
          if (n) next.push(n)
        }
      }
      setRows(next)
      if (typeof body.peerOnline === 'boolean') setPeerOnline(body.peerOnline)
      if (typeof body.myOnline === 'boolean') setMyOnline(body.myOnline)
    } catch {
      setLoadError('Could not load messages.')
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [chatApiBase, peerUserId])

  useFocusEffect(
    useCallback(() => {
      void resolveSession()
      void fetchMessages()
    }, [resolveSession, fetchMessages])
  )

  const onSetMyPresence = useCallback(
    async (online: boolean) => {
      if (savingPresence || online === myOnline) {
        setPresenceOpen(false)
        return
      }
      setSavingPresence(true)
      try {
        const res = await authClient.$fetch('/profile/coach-student-chat/presence', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ online }),
        })
        const body = unwrapFetchBody(res)
        // Your own status: friendship has nothing to do with it, so no "not friends" wording here.
        const presenceError = fetchErrorText(body, null)
        if (presenceError) {
          Alert.alert(t('coachChat.presenceFailed'), presenceError)
          return
        }
        setMyOnline(online)
        setPresenceOpen(false)
      } catch (e: any) {
        Alert.alert(t('coachChat.presenceFailed'), e?.message || t('coachFlow.networkError'))
      } finally {
        setSavingPresence(false)
      }
    },
    [savingPresence, myOnline, t]
  )

  const onAttach = useCallback(async () => {
    if (sending) return
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (permission.status !== 'granted') {
      Alert.alert(t('coachChat.photoPermissionTitle'), t('coachChat.photoPermissionBody'))
      return
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: false,
      quality: 0.9,
      videoMaxDuration: 180,
    })
    if (result.canceled || !result.assets?.length) return

    const asset = result.assets[0]
    if (!asset?.uri) return

    const typeHint = String(asset.type || '').toLowerCase()
    const mediaType: ChatMediaType =
      typeHint === 'video' || /\.(mp4|mov|m4v|webm)$/i.test(asset.uri) ? 'video' : 'image'
    const ext =
      mediaType === 'video'
        ? asset.uri.toLowerCase().includes('.mov')
          ? '.mov'
          : '.mp4'
        : asset.uri.toLowerCase().includes('.png')
          ? '.png'
          : '.jpg'
    const fileName = `chat-${Date.now()}${ext}`
    let thumbUri: string | null = mediaType === 'image' ? asset.uri : null
    if (mediaType === 'video') {
      try {
        const thumb = await getThumbnailAsync(asset.uri, { time: 400 })
        thumbUri = thumb.uri
      } catch {
        thumbUri = null
      }
    }

    setPendingAttachment({
      localUri: asset.uri,
      mediaType,
      mimeType: asset.mimeType || guessMime(mediaType, fileName),
      fileName,
      thumbUri,
    })
  }, [sending, t])

  const uploadPendingMedia = useCallback(
    async (attachment: PendingAttachment): Promise<{ url: string; mediaType: ChatMediaType }> => {
      const form = new FormData()
      if (Platform.OS === 'web') {
        const r = await fetch(attachment.localUri)
        const blob = await r.blob()
        form.append(
          'file',
          new File([blob], attachment.fileName, {
            type: blob.type || attachment.mimeType,
          })
        )
      } else {
        form.append('file', {
          uri: attachment.localUri,
          name: attachment.fileName,
          type: attachment.mimeType,
        } as unknown as Blob)
      }

      const res = await authClient.$fetch(`${chatApiBase}/${peerUserId}/media`, {
        method: 'POST',
        body: form,
      })
      const body = unwrapFetchBody(res)
      const uploadError = fetchErrorText(body, isFriendChat ? t('coachChat.notFriendsYet') : null)
      if (uploadError) throw new Error(uploadError)
      const url = typeof body.url === 'string' ? body.url.trim() : ''
      const mediaType =
        body.mediaType === 'video' || body.mediaType === 'image'
          ? body.mediaType
          : attachment.mediaType
      if (!url) throw new Error(t('coachChat.attachFailed'))
      return { url, mediaType }
    },
    [chatApiBase, peerUserId, isFriendChat, t]
  )

  const onSend = useCallback(async () => {
    const text = draft.trim()
    const attachment = pendingAttachment
    if ((!text && !attachment) || sending) return
    setSending(true)
    try {
      let mediaUrl: string | undefined
      let mediaType: ChatMediaType | undefined
      if (attachment) {
        const uploaded = await uploadPendingMedia(attachment)
        mediaUrl = uploaded.url
        mediaType = uploaded.mediaType
      }

      const res = await authClient.$fetch(`${chatApiBase}/${peerUserId}/messages`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: text,
          ...(mediaUrl && mediaType ? { mediaUrl, mediaType } : {}),
        }),
      })
      const body = unwrapFetchBody(res)
      const sendError = fetchErrorText(body, isFriendChat ? t('coachChat.notFriendsYet') : null)
      if (sendError) {
        Alert.alert(t('coachFlow.sendFailed'), sendError)
        return
      }
      const msgRaw = body.message
      if (msgRaw && typeof msgRaw === 'object') {
        const n = normalizeMessage(msgRaw as Record<string, unknown>)
        if (n) {
          setRows((prev) => [...prev, n])
          setDraft('')
          setPendingAttachment(null)
          setInputHeight(INPUT_MIN_H)
          requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }))
          return
        }
      }
      await fetchMessages()
      setDraft('')
      setPendingAttachment(null)
      setInputHeight(INPUT_MIN_H)
    } catch (e: any) {
      Alert.alert(t('coachFlow.sendFailed'), e?.message || t('coachFlow.networkError'))
    } finally {
      setSending(false)
    }
  }, [chatApiBase, draft, pendingAttachment, sending, peerUserId, isFriendChat, fetchMessages, uploadPendingMedia, t])

  const subtitle = isFriendChat
    ? peerLocation?.trim() || t('coachChat.friendPlayer')
    : peerIsCoach
      ? t('coachChat.professionalCoach')
      : peerLocation?.trim() || t('coachChat.student')

  const renderItem = useCallback(
    ({ item }: { item: ChatRow }) => {
      const mine = effectiveMyUserId != null && item.senderUserId === effectiveMyUserId
      const time = formatMsgTime(item.createdAt, i18n.language)
      const showCaption =
        item.body.trim().length > 0 &&
        item.body.trim() !== 'Photo' &&
        item.body.trim() !== 'Video'
      const bubbleInner = (
        <>
          {item.mediaUrl && item.mediaType === 'image' ? (
            <Image source={{ uri: item.mediaUrl }} style={styles.bubbleMedia} resizeMode="cover" />
          ) : null}
          {item.mediaUrl && item.mediaType === 'video' ? (
            <Video
              source={{ uri: item.mediaUrl }}
              style={styles.bubbleMedia}
              resizeMode={ResizeMode.COVER}
              useNativeControls
              shouldPlay={false}
            />
          ) : null}
          {showCaption || !item.mediaUrl ? (
            <Text
              allowFontScaling={false}
              style={[styles.bubbleText, mine && styles.bubbleTextMine, { fontFamily: fonts.regularFont }]}
            >
              {item.body}
            </Text>
          ) : null}
          {time ? (
            <Text
              allowFontScaling={false}
              style={[styles.bubbleTime, mine && styles.bubbleTimeMine, { fontFamily: fonts.regularFont }]}
            >
              {time}
            </Text>
          ) : null}
        </>
      )
      if (mine) {
        return (
          <View style={[styles.bubbleRow, styles.bubbleRowMine]}>
            <LinearGradient
              colors={[...BUBBLE_MINE_GRAD]}
              locations={[...BUBBLE_MINE_LOCS]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.bubble, styles.bubbleMine, item.mediaUrl ? styles.bubbleWithMedia : null]}
            >
              {bubbleInner}
            </LinearGradient>
          </View>
        )
      }
      return (
        <View style={[styles.bubbleRow, styles.bubbleRowTheirs]}>
          <View style={[styles.bubble, styles.bubbleTheirs, item.mediaUrl ? styles.bubbleWithMedia : null]}>
            {bubbleInner}
          </View>
        </View>
      )
    },
    [fonts.regularFont, effectiveMyUserId, i18n.language]
  )

  const hasDraft = draft.trim().length > 0 || pendingAttachment != null

  return (
    <View style={styles.screen}>
      {/* Root-stack entry (e.g. coach profile → message) has no shell Header — render one here. */}
      {peerIsCoach || isFriendChat ? (
        <Header
          onProPress={() => mainNav.navigate('ProSubscription')}
          onSettingsPress={() => mainNav.navigate('ProfileSettings')}
          onNotificationsPress={() => mainNav.navigate('Notifications')}
          contentPaddingBottom={PEER_HEADER_V_PAD}
        />
      ) : null}

      {/* Peer header — never re-apply safe-area top when the shell/nav Header is already above. */}
      <View style={styles.peerHeader}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel={
            isFriendChat
              ? t('coachChat.backToProfile')
              : peerIsCoach
                ? t('coachChat.backToCoach')
                : t('coachChat.backToStudents')
          }
        >
          <Ionicons name="chevron-back" size={26} color={MUTED} />
        </TouchableOpacity>

        <Image
          source={peerAvatarSource}
          style={styles.peerAvatar}
          resizeMode="cover"
          onError={() => {}}
        />

        <View style={styles.peerInfo}>
          <View style={styles.peerNameRow}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.peerName, { fontFamily: fonts.semiBoldFont }]}
            >
              {peerName}
            </Text>
            {peerIsCoach ? (
              <LinearGradient
                colors={[...BUBBLE_MINE_GRAD]}
                locations={[...BUBBLE_MINE_LOCS]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.proPill}
              >
                <Text allowFontScaling={false} style={[styles.proPillText, { fontFamily: fonts.semiBoldFont }]}>
                  {t('coachChat.proBadge')}
                </Text>
              </LinearGradient>
            ) : null}
          </View>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.peerSubtitle, { fontFamily: fonts.regularFont }]}
          >
            {subtitle}
          </Text>
          {showNewVideoRow ? (
            <View style={styles.newVideoAssetWrap}>
              <LocalSvgAsset assetModule={NEWVIDEO_SVG} width={NEWVIDEO_ROW_W} height={NEWVIDEO_ROW_H} />
            </View>
          ) : (
            <TouchableOpacity
              style={styles.onlineRow}
              activeOpacity={0.85}
              onPress={() => setPresenceOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('coachChat.yourStatus')}
            >
              <View style={[styles.onlineDot, !peerOnline && styles.onlineDotOffline]} />
              <Text
                allowFontScaling={false}
                style={[
                  styles.onlineText,
                  !peerOnline && styles.onlineTextOffline,
                  { fontFamily: fonts.regularFont },
                ]}
              >
                {peerOnline ? t('coachChat.onlineNow') : t('coachChat.offline')}
              </Text>
              <Ionicons
                name="chevron-down"
                size={14}
                color={peerOnline ? MUTED : 'rgba(134, 167, 210, 0.55)'}
              />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.peerActions}>
          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.85}
            accessibilityLabel={t('coachChat.videoCall')}
            onPress={() => {}}
          >
            <LocalSvgAsset assetModule={ICON_CAMERA} width={20} height={20} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.85}
            accessibilityLabel={t('coachChat.call')}
            onPress={() => {}}
          >
            <LocalSvgAsset assetModule={ICON_CALL} width={20} height={20} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior="padding"
        keyboardVerticalOffset={peerIsCoach || isFriendChat ? 8 : 0}
      >
        {loading ? (
          <ActivityIndicator color="#00BBFF" style={{ marginTop: 32 }} />
        ) : loadError ? (
          <Text allowFontScaling={false} style={[styles.errorText, { fontFamily: fonts.regularFont }]}>
            {loadError}
          </Text>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.messageList}
            data={rows}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListHeaderComponent={
              <Text allowFontScaling={false} style={[styles.dateSep, { fontFamily: fonts.regularFont }]}>
                {t('coachChat.today')}
              </Text>
            }
            ListEmptyComponent={
              <Text allowFontScaling={false} style={[styles.emptyChat, { fontFamily: fonts.regularFont }]}>
                {t('coachChat.emptyChat')}
              </Text>
            }
          />
        )}

        {/* Composer — rounded box (not a pill) with gradient stroke */}
        <View style={[styles.composer, { paddingBottom: Math.max(10, peerIsCoach ? 8 : insets.bottom + 8) }]}>
          {pendingAttachment ? (
            <View style={styles.attachPreviewRow}>
              <View style={styles.attachPreviewCard}>
                {pendingAttachment.thumbUri || pendingAttachment.mediaType === 'image' ? (
                  <Image
                    source={{ uri: pendingAttachment.thumbUri || pendingAttachment.localUri }}
                    style={styles.attachPreviewImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.attachPreviewImage, styles.attachPreviewFallback]}>
                    <Ionicons name="videocam" size={22} color="#86A7D2" />
                  </View>
                )}
                <Text
                  allowFontScaling={false}
                  style={[styles.attachPreviewLabel, { fontFamily: fonts.regularFont }]}
                >
                  {pendingAttachment.mediaType === 'video' ? t('coachChat.video') : t('coachChat.photo')}
                </Text>
                <TouchableOpacity
                  style={styles.attachPreviewRemove}
                  activeOpacity={0.85}
                  accessibilityLabel={t('coachChat.removeAttachment')}
                  disabled={sending}
                  onPress={() => setPendingAttachment(null)}
                >
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
          <LinearGradient
            colors={[...COMPOSER_GRAD]}
            locations={[...COMPOSER_LOCS]}
            start={COMPOSER_GRAD_START}
            end={COMPOSER_GRAD_END}
            style={styles.composerStroke}
          >
            <View style={styles.composerInner}>
              <TouchableOpacity
                style={styles.attachBtn}
                activeOpacity={0.85}
                accessibilityLabel={t('coachChat.attach')}
                disabled={sending}
                onPress={() => void onAttach()}
              >
                <Ionicons name="add" size={22} color="#006FFF" />
              </TouchableOpacity>
              <View style={styles.inputWrap}>
                <TextInput
                  value={draft}
                  onChangeText={(text) => {
                    setDraft(text)
                    if (!text.trim()) setInputHeight(INPUT_MIN_H)
                  }}
                  onContentSizeChange={(e) => {
                    const h = Math.ceil(e.nativeEvent.contentSize.height)
                    setInputHeight(Math.min(INPUT_MAX_H, Math.max(INPUT_MIN_H, h)))
                  }}
                  placeholder={t('coachChat.messagePlaceholder')}
                  placeholderTextColor="rgba(134, 167, 210, 0.75)"
                  style={[
                    styles.input,
                    {
                      fontFamily: fonts.regularFont,
                      height: inputHeight,
                      // Single line: center with the icons; multi-line: top-align as it grows.
                      textAlignVertical: inputHeight <= INPUT_MIN_H ? 'center' : 'top',
                    },
                  ]}
                  multiline
                  scrollEnabled={inputHeight >= INPUT_MAX_H}
                  maxLength={8000}
                  editable={!sending}
                  onSubmitEditing={() => void onSend()}
                />
              </View>
              {hasDraft || sending ? (
                <TouchableOpacity
                  onPress={() => void onSend()}
                  disabled={sending || !hasDraft}
                  activeOpacity={0.88}
                  style={styles.micBtn}
                  accessibilityLabel={t('coachChat.sendMessage')}
                >
                  {sending ? (
                    <ActivityIndicator color="#006FFF" size="small" />
                  ) : (
                    <ChatSendIcon size={22} color="#006FFF" />
                  )}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.micBtn}
                  activeOpacity={0.85}
                  accessibilityLabel={t('coachChat.sendMessage')}
                  onPress={() => {}}
                >
                  <LocalSvgAsset assetModule={ICON_MIC} width={22} height={22} />
                </TouchableOpacity>
              )}
            </View>
          </LinearGradient>
        </View>
      </KeyboardAvoidingView>

      {peerIsCoach || isFriendChat ? <MainTabBarChrome /> : null}

      <Modal
        visible={presenceOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPresenceOpen(false)}
      >
        <View style={styles.presenceRoot}>
          <Pressable
            style={styles.presenceBackdrop}
            onPress={() => setPresenceOpen(false)}
            accessibilityRole="button"
          />
          <View style={styles.presenceCardWrap}>
            <LinearGradient
              colors={['#006EFF', 'rgba(0, 110, 255, 0.15)', '#006EFF']}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.presenceCardStroke}
            >
              <View style={styles.presenceCard}>
                <Text
                  allowFontScaling={false}
                  style={[styles.presenceTitle, { fontFamily: fonts.semiBoldFont }]}
                >
                  {t('coachChat.yourStatus')}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[styles.presenceHint, { fontFamily: fonts.regularFont }]}
                >
                  {t('coachChat.yourStatusHint')}
                </Text>

                <Pressable
                  style={[styles.presenceOption, myOnline && styles.presenceOptionOn]}
                  disabled={savingPresence}
                  onPress={() => void onSetMyPresence(true)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: myOnline }}
                >
                  <View style={styles.presenceOptionLeft}>
                    <View style={styles.onlineDot} />
                    <Text
                      allowFontScaling={false}
                      style={[styles.presenceOptionLabel, { fontFamily: fonts.mediumFont }]}
                    >
                      {t('coachChat.online')}
                    </Text>
                  </View>
                  {myOnline ? (
                    <Ionicons name="checkmark-circle" size={22} color="#00B8FF" />
                  ) : (
                    <View style={styles.presenceRadioOff} />
                  )}
                </Pressable>

                <Pressable
                  style={[styles.presenceOption, !myOnline && styles.presenceOptionOn]}
                  disabled={savingPresence}
                  onPress={() => void onSetMyPresence(false)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !myOnline }}
                >
                  <View style={styles.presenceOptionLeft}>
                    <View style={[styles.onlineDot, styles.onlineDotOffline]} />
                    <Text
                      allowFontScaling={false}
                      style={[styles.presenceOptionLabel, { fontFamily: fonts.mediumFont }]}
                    >
                      {t('coachChat.offline')}
                    </Text>
                  </View>
                  {!myOnline ? (
                    <Ionicons name="checkmark-circle" size={22} color="#00B8FF" />
                  ) : (
                    <View style={styles.presenceRadioOff} />
                  )}
                </Pressable>

                {savingPresence ? (
                  <ActivityIndicator color="#00BBFF" style={{ marginTop: 8 }} />
                ) : null}
              </View>
            </LinearGradient>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: BG,
  },
  keyboardWrap: {
    flex: 1,
  },

  peerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: PEER_HEADER_V_PAD,
    paddingBottom: PEER_HEADER_V_PAD,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: SECTION_STROKE,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peerAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: '#006FFF',
  },
  peerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  peerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  peerName: {
    color: '#FFFFFF',
    fontSize: 17,
    flexShrink: 1,
  },
  proPill: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  proPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    letterSpacing: 0.4,
  },
  peerSubtitle: {
    color: MUTED,
    fontSize: 13,
  },
  onlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 2,
    paddingVertical: 2,
    paddingRight: 4,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#11DF97',
  },
  onlineDotOffline: {
    backgroundColor: 'rgba(134, 167, 210, 0.45)',
  },
  onlineText: {
    color: MUTED,
    fontSize: 12,
  },
  onlineTextOffline: {
    color: 'rgba(134, 167, 210, 0.65)',
  },
  presenceRoot: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  presenceBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  presenceCardWrap: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 340,
  },
  presenceCardStroke: {
    borderRadius: 18,
    padding: 1.5,
    boxShadow: '0px 0px 24px 0px #0048FF55',
  },
  presenceCard: {
    borderRadius: 16.5,
    backgroundColor: '#041641',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 10,
    boxShadow: '0px 0px 28px 0px #0048FF66 inset',
  },
  presenceTitle: {
    color: '#FFFFFF',
    fontSize: 17,
  },
  presenceHint: {
    color: MUTED,
    fontSize: 13,
    marginBottom: 2,
  },
  presenceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#0A1E4D',
    borderWidth: 1,
    borderColor: '#07256D',
  },
  presenceOptionOn: {
    borderColor: '#00B8FF',
    boxShadow: '0px 0px 16px 0px #0048FF66 inset',
  },
  presenceOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  presenceOptionLabel: {
    color: '#FFFFFF',
    fontSize: 15,
  },
  presenceRadioOff: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(134, 167, 210, 0.55)',
  },
  newVideoAssetWrap: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.25)',
  },
  peerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#041641',
    borderWidth: 1,
    borderColor: '#07256D',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 0px 16px 0px #0048FF40 inset, 0px 0px 15px 0px #0048FF40',
  },

  messageList: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    flexGrow: 1,
    paddingBottom: 12,
  },
  dateSep: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    marginVertical: 12,
  },
  emptyChat: {
    color: 'rgba(148,163,184,0.8)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 24,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 14,
    textAlign: 'center',
    marginVertical: 16,
    paddingHorizontal: 24,
  },

  bubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    width: '100%',
    marginBottom: 12,
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubbleRowTheirs: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  bubbleWithMedia: {
    paddingTop: 8,
    overflow: 'hidden',
  },
  bubbleMine: {
    borderBottomRightRadius: 6,
  },
  bubbleTheirs: {
    backgroundColor: '#0A1E5C',
    borderBottomLeftRadius: 6,
  },
  bubbleMedia: {
    width: 220,
    height: 160,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: '#041641',
  },
  bubbleText: {
    color: '#F1F5F9',
    fontSize: 15,
    lineHeight: 21,
  },
  bubbleTextMine: {
    color: '#FFFFFF',
  },
  bubbleTime: {
    marginTop: 6,
    fontSize: 11,
    color: 'rgba(134, 167, 210, 0.85)',
    alignSelf: 'flex-end',
  },
  bubbleTimeMine: {
    color: 'rgba(200, 230, 255, 0.9)',
  },

  composer: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  attachPreviewRow: {
    marginBottom: 8,
  },
  attachPreviewCard: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#041641',
    borderWidth: 1,
    borderColor: '#07256D',
    borderRadius: 12,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 10,
  },
  attachPreviewImage: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#0A1E4D',
  },
  attachPreviewFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachPreviewLabel: {
    color: '#86A7D2',
    fontSize: 13,
  },
  attachPreviewRemove: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 111, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerStroke: {
    borderRadius: 16,
    padding: 2,
    // Outer glow — box-shadow: 0px 0px 20px 0px #0048FF33
    boxShadow: '0px 0px 20px 0px #0048FF33',
  },
  composerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    backgroundColor: '#0A1E4D',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 48,
    gap: 8,
    // Inset glow — box-shadow: 0px 0px 30px 0px #0048FF80 inset
    boxShadow: 'inset 0px 0px 30px 0px #0048FF80',
  },
  attachBtn: {
    width: ATTACH_BTN_SIZE,
    height: ATTACH_BTN_SIZE,
    borderRadius: ATTACH_BTN_SIZE / 2,
    borderWidth: 1.5,
    borderColor: '#006FFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flex: 1,
    justifyContent: 'center',
    minHeight: ATTACH_BTN_SIZE,
  },
  input: {
    width: '100%',
    color: '#F1F5F9',
    fontSize: 15,
    lineHeight: INPUT_LINE_H,
    paddingTop: 0,
    paddingBottom: 0,
    margin: 0,
    textAlign: 'left',
    ...Platform.select({
      android: { includeFontPadding: false },
      default: {},
    }),
  },
  micBtn: {
    width: ATTACH_BTN_SIZE,
    height: ATTACH_BTN_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
