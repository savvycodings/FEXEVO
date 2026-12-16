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
import { mapApiToMetrics, ProfileRatingDashboard } from '../components/ProfileRatingDashboard'
import { authClient } from '../lib/auth-client'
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
import {
  fetchPlayerRatingCategories,
  fetchPublicPlayerProfile,
} from '../lib/leaderboardPlayerApi'
import { fetchPlayerProfileMedia } from '../lib/playerProfileMediaApi'
import { resolveUploadUrl } from '../lib/mediaUrl'
import { DOMAIN } from '../../constants'
import type { LeaderboardPlayerParams, MainStackParamList } from '../navigation/types'

const API_ROOT = DOMAIN.replace(/\/+$/, '')

function videoUri(path: string): string {
  if (path.startsWith('http')) return path
  return `${API_ROOT}${path.startsWith('/') ? path : `/${path}`}`
}

type Route = RouteProp<{ LeaderboardPlayer: LeaderboardPlayerParams }, 'LeaderboardPlayer'>
type Nav = NativeStackNavigationProp<MainStackParamList>

type StackNav = {
  getState?: () => { routeNames?: string[] }
  getParent?: () => StackNav | undefined
  navigate: (name: string, params?: object) => void
  goBack: () => void
}

function navigateOnAncestor(navigation: Nav, name: string, params?: object) {
  let nav: StackNav | undefined = navigation as unknown as StackNav
  while (nav) {
    if (nav.getState?.()?.routeNames?.includes(name)) {
      nav.navigate(name, params)
      return
    }
    nav = nav.getParent?.()
  }
}

/**
 * Ranking player page: public-profile chrome (no shield), Follow / Message, About,
 * photos, pillar rating rings, then Compare scores at the bottom.
 */
export function LeaderboardPlayerScreen() {
  const { t } = useTranslation()
  const navigation = useNavigation<Nav>()
  const route = useRoute<Route>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { width: winW } = useWindowDimensions()
  const styles = useMemo(() => getStyles(theme), [theme])
  const { data: session } = authClient.useSession()
  const viewerId = (session as { user?: { id?: string } } | null)?.user?.id ?? null

  const { userId, name: paramName, image: paramImage, areaLocation: paramArea, totalXp: paramXp } =
    route.params
  const isSelf = viewerId != null && viewerId === userId

  const [loading, setLoading] = useState(true)
  const [displayName, setDisplayName] = useState(paramName)
  const [imageUri, setImageUri] = useState(resolveUploadUrl(paramImage))
  const [areaLocation, setAreaLocation] = useState(paramArea?.trim() || null)
  const [headline, setHeadline] = useState('Player')
  const [level, setLevel] = useState<string | null>(null)
  const [about, setAbout] = useState<string | null>(null)
  const [totalXp, setTotalXp] = useState(paramXp)
  const [media, setMedia] = useState<PublicMediaThumb[]>([])
  const [ratingCategories, setRatingCategories] = useState<
    { id: string; thisWeek: number; lastWeek: number }[]
  >([])
  const [friendStatus, setFriendStatus] = useState<RelationshipStatus | null>(null)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [friendCount, setFriendCount] = useState(0)
  const friendPending = useRef(false)
  const [toast, setToast] = useState<string | null>(null)

  const horizontalPad = Math.max(20, insets.left, insets.right)
  const contentWidth = Math.max(280, winW - horizontalPad * 2)
  const ratingMetrics = useMemo(() => mapApiToMetrics(ratingCategories), [ratingCategories])

  const loadFriendship = useCallback(async () => {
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
  }, [isSelf, userId])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const [profile, gallery, categories] = await Promise.all([
          fetchPublicPlayerProfile(userId),
          fetchPlayerProfileMedia(userId),
          fetchPlayerRatingCategories(userId),
        ])
        if (cancelled) return
        if (profile) {
          setDisplayName(profile.user.name || paramName)
          setImageUri(resolveUploadUrl(profile.user.image ?? paramImage))
          setAreaLocation(profile.profile.areaLocation?.trim() || paramArea?.trim() || null)
          setHeadline(profile.profile.headline || 'Player')
          setLevel(profile.profile.level?.trim() || null)
          setAbout(profile.profile.about?.trim() || null)
          setTotalXp(profile.totalXp ?? paramXp)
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
        setRatingCategories(categories)
        await loadFriendship()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadFriendship, paramArea, paramImage, paramName, paramXp, userId])

  useFocusEffect(
    useCallback(() => {
      void loadFriendship()
    }, [loadFriendship]),
  )

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2800)
  }, [])

  const onFollowPress = useCallback(async () => {
    if (isSelf || friendPending.current || friendStatus == null) return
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
  }, [displayName, friendStatus, isSelf, loadFriendship, requestId, showToast, t, userId])

  const onMessagePress = useCallback(() => {
    if (isSelf || !userId) return
    navigateOnAncestor(navigation, 'FriendChat', {
      peerUserId: userId,
      peerName: displayName,
      peerLocation: areaLocation ?? undefined,
      peerImageUri: imageUri ?? null,
    })
  }, [areaLocation, displayName, imageUri, isSelf, navigation, userId])

  const screenBg = theme.backgroundColor ?? UI.pageBg

  return (
    <View style={[styles.root, { backgroundColor: screenBg }]}>
      <StatusBar style="light" />
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigateOnAncestor(navigation, 'ProSubscription')}
        onSettingsPress={() => navigateOnAncestor(navigation, 'ProfileSettings')}
        onNotificationsPress={() => navigateOnAncestor(navigation, 'Notifications')}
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

          <View style={styles.ratingWrap}>
            <ProfileRatingDashboard metrics={ratingMetrics} framed />
          </View>

          {!isSelf ? (
            <View style={styles.compareWrap}>
              <GlowButton
                label={t('inviteExtra.compareScoresCta')}
                onPress={() =>
                  navigateOnAncestor(navigation, 'FriendCompare', {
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

function getStyles(theme: { backgroundColor?: string; regularFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1 },
    loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { flex: 1 },
    content: { paddingTop: 8, paddingBottom: 28 },
    ratingWrap: { marginTop: 16 },
    compareWrap: { marginTop: 4, marginBottom: 8 },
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

/** Main-stack entry: same profile; Back returns to Friends › Ranking. */
export function MainStackLeaderboardPlayerScreen() {
  return <LeaderboardPlayerScreen />
}
