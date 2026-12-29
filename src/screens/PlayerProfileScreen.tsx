import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { Header } from '../components/Header'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import {
  CoachPublicProfileContent,
  type PublicMediaThumb,
} from '../components/CoachPublicProfileContent'
import { GlowButton, UI } from '../components/ui'
import { authClient } from '../lib/auth-client'
import { DOMAIN } from '../../constants'
import { getDemoFriend, isDemoFriendId } from '../lib/demoFriends'
import {
  acceptRequest,
  cancelRequest,
  fetchFriendCount,
  fetchRelationship,
  sendFriendRequest,
  unfriend,
  type RelationshipStatus,
} from '../lib/friendsApi'
import { formatCount } from '../lib/formatCount'
import { fetchPublicPlayerProfile } from '../lib/leaderboardPlayerApi'
import { fetchPlayerProfileMedia } from '../lib/playerProfileMediaApi'
import { resolveUploadUrl } from '../lib/mediaUrl'
import type { MainStackParamList } from '../navigation/types'
import { useSessionData } from '../context/SessionDataContext'
import { CoachPlayerProfile } from './coachPlayer/CoachPlayerProfile'

type Nav = NativeStackNavigationProp<MainStackParamList, 'PlayerProfile'>
type Route = RouteProp<MainStackParamList, 'PlayerProfile'>

const API_ROOT = DOMAIN.replace(/\/+$/, '')

function videoUri(path: string): string {
  if (path.startsWith('http')) return path
  return `${API_ROOT}${path.startsWith('/') ? path : `/${path}`}`
}

export function PlayerProfileScreen() {
  const { viewerIsCoach } = useSessionData()
  const { userId } = useRoute<Route>().params
  const { data: session } = authClient.useSession()
  const viewerId = (session as { user?: { id?: string } } | null)?.user?.id ?? null
  if (viewerIsCoach && viewerId !== userId) return <CoachPlayerProfile />
  return <PublicPlayerProfile />
}

function PublicPlayerProfile() {
  const { t } = useTranslation()
  const navigation = useNavigation<Nav>()
  const route = useRoute<Route>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { width: winW } = useWindowDimensions()
  const styles = useMemo(() => getStyles(theme), [theme])
  const { data: session } = authClient.useSession()
  const viewerId = (session as { user?: { id?: string } } | null)?.user?.id ?? null

  const { userId, name: paramName, imageUri: paramImage, areaLocation: paramArea } = route.params
  const isDemo = isDemoFriendId(userId)
  const demo = isDemo ? getDemoFriend(userId) : undefined
  const isSelf = viewerId != null && viewerId === userId

  const [loading, setLoading] = useState(!isDemo)
  const [displayName, setDisplayName] = useState(paramName ?? demo?.name ?? 'Player')
  const [imageUri, setImageUri] = useState(paramImage ?? demo?.imageUri ?? null)
  const [areaLocation, setAreaLocation] = useState(paramArea ?? demo?.areaLocation ?? null)
  const [headline, setHeadline] = useState(demo ? 'Player' : 'Player')
  const [level, setLevel] = useState<string | null>(demo ? String(demo.scores.overall) : null)
  const [about, setAbout] = useState<string | null>(
    demo ? t('inviteExtra.demoAbout', { name: demo.name.split(' ')[0] }) : null,
  )
  const [totalXp, setTotalXp] = useState(0)
  const [media, setMedia] = useState<PublicMediaThumb[]>([])
  const [friendStatus, setFriendStatus] = useState<RelationshipStatus | null>(isDemo ? 'none' : null)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [friendCount, setFriendCount] = useState(0)
  const friendPending = useRef(false)
  const [toast, setToast] = useState<string | null>(null)

  const horizontalPad = Math.max(20, insets.left, insets.right)
  const contentWidth = Math.max(280, winW - horizontalPad * 2)

  const loadFriendship = useCallback(async () => {
    if (isDemo) {
      setFriendCount(0)
      return
    }
    const [rel, count] = await Promise.all([
      isSelf ? Promise.resolve(null) : fetchRelationship(userId).catch(() => null),
      fetchFriendCount(userId),
    ])
    if (rel) {
      setFriendStatus(rel.status)
      setRequestId(rel.requestId)
    } else if (!isSelf) {
      setFriendStatus('none')
    }
    setFriendCount(count)
  }, [isDemo, isSelf, userId])

  useEffect(() => {
    if (isDemo) {
      setFriendCount(0)
      setFriendStatus('none')
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const [profile, gallery] = await Promise.all([
          fetchPublicPlayerProfile(userId),
          fetchPlayerProfileMedia(userId),
        ])
        if (cancelled) return
        if (profile) {
          setDisplayName(profile.user.name || paramName || 'Player')
          setImageUri(resolveUploadUrl(profile.user.image) ?? paramImage ?? null)
          setAreaLocation(profile.profile.areaLocation?.trim() || paramArea || null)
          setHeadline(profile.profile.headline || 'Player')
          setLevel(profile.profile.level?.trim() || null)
          setAbout(profile.profile.about?.trim() || null)
          setTotalXp(profile.totalXp ?? 0)
        }
        setMedia(
          gallery.slice(0, 6).map((item) => ({
            id: item.id,
            uri:
              resolveUploadUrl(item.thumbUrl || item.mediaUrl) ??
              videoUri(item.thumbUrl || item.mediaUrl),
            kind: item.kind === 'video' ? ('video' as const) : ('photo' as const),
          })),
        )
        await loadFriendship()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isDemo, loadFriendship, paramArea, paramImage, paramName, userId])

  useFocusEffect(
    useCallback(() => {
      if (!isDemo) void loadFriendship()
    }, [isDemo, loadFriendship]),
  )

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2800)
  }, [])

  const onFollowPress = useCallback(async () => {
    if (isSelf) return
    if (isDemo) {
      showToast(t('inviteExtra.demoFollowHint'))
      setFriendStatus((s) => (s === 'friends' ? 'none' : 'friends'))
      return
    }
    if (friendPending.current || friendStatus == null) return
    const run = async (fn: () => Promise<void>) => {
      friendPending.current = true
      try {
        await fn()
        await loadFriendship()
      } catch {
        showToast(t('inviteExtra.friendActionFailed'))
        await loadFriendship()
      } finally {
        friendPending.current = false
      }
    }
    if (friendStatus === 'none') {
      await run(async () => {
        const r = await sendFriendRequest(userId)
        setRequestId(r.requestId)
        setFriendStatus(r.status === 'accepted' ? 'friends' : 'outgoing_pending')
      })
      return
    }
    if (friendStatus === 'incoming_pending' && requestId) {
      await run(() => acceptRequest(requestId))
      return
    }
    if (friendStatus === 'outgoing_pending' && requestId) {
      Alert.alert(t('friends.cancelTitle'), t('friends.cancelBody', { name: displayName }), [
        { text: t('friends.keep'), style: 'cancel' },
        {
          text: t('friends.cancelConfirm'),
          style: 'destructive',
          onPress: () => void run(() => cancelRequest(requestId)),
        },
      ])
      return
    }
    if (friendStatus === 'friends') {
      Alert.alert(t('friends.removeTitle'), t('friends.removeBody', { name: displayName }), [
        { text: t('friends.keep'), style: 'cancel' },
        {
          text: t('friends.removeConfirm'),
          style: 'destructive',
          onPress: () => void run(() => unfriend(userId)),
        },
      ])
    }
  }, [displayName, friendStatus, isDemo, isSelf, loadFriendship, requestId, showToast, t, userId])

  const onMessagePress = useCallback(() => {
    if (isSelf) return
    if (isDemo || !userId) {
      showToast(t('inviteExtra.messageNeedFriend'))
      return
    }
    // Open even if relationship is still loading — the chat API enforces friendship.
    navigation.navigate('FriendChat', {
      peerUserId: userId,
      peerName: displayName,
      peerLocation: areaLocation ?? undefined,
      peerImageUri: imageUri ?? null,
    })
  }, [areaLocation, displayName, imageUri, isDemo, isSelf, navigation, showToast, t, userId])

  const screenBg = theme.backgroundColor ?? UI.pageBg

  return (
    <View style={[styles.root, { backgroundColor: screenBg }]}>
      <StatusBar style="light" />
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={UI.accent} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingHorizontal: horizontalPad }]}
          showsVerticalScrollIndicator={false}
        >
          <CoachPublicProfileContent
            variant="player"
            name={displayName}
            roleLabel={headline}
            location={areaLocation}
            imageUri={imageUri}
            yearsExp={level ?? (totalXp > 0 ? String(totalXp) : '—')}
            yearsExpLabel={level ? t('inviteExtra.playerLevelStat') : t('inviteExtra.playerXpStat')}
            followerCountLabel={formatCount(friendCount)}
            followingCountLabel="0"
            ratingLabel=""
            about={about}
            media={media}
            reviewCount={0}
            averageRating={null}
            latestReview={null}
            following={friendStatus === 'friends'}
            friendStatus={friendStatus}
            hideSocialActions={isSelf}
            onFollowPress={() => void onFollowPress()}
            onMessagePress={onMessagePress}
            onBookPress={() => undefined}
            contentWidth={contentWidth}
          />

          {!isSelf ? (
            <View style={styles.compareWrap}>
              <GlowButton
                label={t('inviteExtra.compareScoresCta')}
                onPress={() =>
                  navigation.navigate('FriendCompare', {
                    friendUserId: userId,
                    friendName: displayName,
                    friendImageUri: imageUri,
                    friendAreaLocation: areaLocation,
                  })
                }
                arrow
                variant="accent"
                radius={UI.radiusCard}
              />
            </View>
          ) : null}
        </ScrollView>
      )}
      {toast ? (
        <View style={styles.toast} accessibilityRole="alert">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
      <MainTabBarChrome />
    </View>
  )
}

function getStyles(theme: { semiBoldFont?: string; regularFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1 },
    loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { flex: 1 },
    content: { paddingTop: 8, paddingBottom: 28 },
    compareWrap: { marginTop: 16 },
    toast: {
      position: 'absolute',
      left: 20,
      right: 20,
      bottom: 110,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: UI.cardBg,
      borderWidth: 1,
      borderColor: UI.cardBorder,
    },
    toastText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontFamily: theme.regularFont,
      textAlign: 'center',
    },
  })
}
