import { useCallback, useContext, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { LinearGradient } from 'expo-linear-gradient'
import { Video, ResizeMode } from 'expo-av'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { Header } from '../../components/Header'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'
import { MainTabBarChrome } from '../../components/MainTabBarChrome'
import {
  fetchCoachPlayerView,
  sendCoachInvitation,
  type CoachInviteStatus,
} from '../../lib/coachPlayerViewApi'
import { getDemoFriend, isDemoFriendId } from '../../lib/demoFriends'
import { formatCount } from '../../lib/formatCount'
import { fetchFriendCount, fetchRelationship, type RelationshipStatus } from '../../lib/friendsApi'
import { fetchPlayerOverallScore, fetchPublicPlayerProfile } from '../../lib/leaderboardPlayerApi'
import { resolveUploadUrl } from '../../lib/mediaUrl'
import { fetchPlayerProfileMedia } from '../../lib/playerProfileMediaApi'
import type { MainStackParamList } from '../../navigation/types'
import { BronzePlayerShield } from './BronzePlayerShield'
import { InvitationSentModal } from './InvitationSentModal'

const RING = require('../../../assets/coach-player/scorering.png')
const INVITE_ICON = require('../../../assets/coach-player/invite-x.svg')
const SHARE_ICON = require('../../../assets/youpage/shareicon.svg')
const MESSAGE_ICON = require('../../../assets/mystudents/student-message.svg')
const PLAY_ICON = require('../../../assets/playlist/playicon.svg')

const BG = '#030A17'
const BLUE = '#1F6CD0'
const CYAN = '#00B8FF'
const MUTED = '#86A7D2'
const PAD = 16

/** Visible artwork inside the 194×162 ring image, centered on the circle. */
const RING_CROP = { x: 22, y: 28, w: 140, h: 102 }

type Post = { id: string; uri: string; thumb: string | null; video: boolean }

function PostTile({ post, width, playing, onToggle }: { post: Post; width: number; playing: boolean; onToggle: () => void }) {
  const box = { width, height: width }
  if (!post.video) {
    return <Image source={{ uri: post.uri }} style={[styles.post, box]} resizeMode="cover" />
  }
  return (
    <Pressable style={[styles.post, box]} onPress={onToggle} accessibilityRole="button">
      {playing || !post.thumb ? (
        <Video
          source={{ uri: post.uri }}
          style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.COVER}
          shouldPlay={playing}
          isLooping
        />
      ) : (
        <Image source={{ uri: post.thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      )}
      {playing ? null : (
        <View style={styles.postPlay} pointerEvents="none">
          <LocalSvgAsset assetModule={PLAY_ICON} width={36} height={44} />
        </View>
      )}
    </Pressable>
  )
}

export function CoachPlayerProfile() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>()
  const { userId, name: paramName, imageUri: paramImage, areaLocation: paramArea } =
    useRoute<RouteProp<MainStackParamList, 'PlayerProfile'>>().params
  const { width: winW } = useWindowDimensions()
  const demo = isDemoFriendId(userId) ? getDemoFriend(userId) : undefined

  const [loading, setLoading] = useState(!demo)
  const [name, setName] = useState(paramName || demo?.name || '')
  const [imageUri, setImageUri] = useState<string | null>(paramImage ?? demo?.imageUri ?? null)
  const [area, setArea] = useState<string | null>(paramArea ?? demo?.areaLocation ?? null)
  const [score, setScore] = useState<number | null>(demo?.scores.overall ?? null)
  const [following, setFollowing] = useState(0)
  const [friends, setFriends] = useState(0)
  const [friendStatus, setFriendStatus] = useState<RelationshipStatus>('none')
  const [invite, setInvite] = useState<CoachInviteStatus>('none')
  const [posts, setPosts] = useState<Post[]>([])
  const [sending, setSending] = useState(false)
  const [sentOpen, setSentOpen] = useState(false)
  const [playingPost, setPlayingPost] = useState<string | null>(null)
  const inviteBusy = useRef(false)

  useFocusEffect(
    useCallback(() => {
      if (demo) return
      let cancelled = false
      void (async () => {
        const [profile, media, view, friendCount, rel] = await Promise.all([
          fetchPublicPlayerProfile(userId),
          fetchPlayerProfileMedia(userId),
          fetchCoachPlayerView(userId),
          fetchFriendCount(userId),
          fetchRelationship(userId).catch(() => null),
        ])
        const average = view ? view.averageScore : await fetchPlayerOverallScore(userId)
        if (cancelled) return
        if (profile) {
          setName(profile.user.name || paramName || '')
          setImageUri(resolveUploadUrl(profile.user.image) ?? paramImage ?? null)
          setArea(profile.profile.areaLocation?.trim() || paramArea || null)
        }
        setScore(average)
        setFollowing(view?.followingCount ?? 0)
        if (view && !inviteBusy.current) setInvite(view.inviteStatus)
        setFriends(friendCount)
        setFriendStatus(rel?.status ?? 'none')
        setPosts(
          media.flatMap((m) => {
            const uri = resolveUploadUrl(m.mediaUrl)
            return uri
              ? [{ id: m.id, uri, thumb: resolveUploadUrl(m.thumbUrl), video: m.kind === 'video' }]
              : []
          })
        )
        setLoading(false)
      })()
      return () => {
        cancelled = true
        setPlayingPost(null)
      }
    }, [demo, paramArea, paramImage, paramName, userId])
  )

  const onInvite = async () => {
    if (invite !== 'none' || inviteBusy.current) return
    inviteBusy.current = true
    setSending(true)
    const next = demo ? 'pending' : await sendCoachInvitation(userId)
    inviteBusy.current = false
    setSending(false)
    if (!next) {
      Alert.alert(t('coachFlow.couldNotAddStudent'), t('coachPlayer.inviteFailed'))
      return
    }
    setInvite(next)
    if (next === 'pending') setSentOpen(true)
  }

  const onMessage = () => {
    if (invite === 'student') {
      navigation.navigate('CoachStudentChat', {
        peerUserId: userId,
        peerName: name,
        peerLocation: area ?? '',
        actualScore: score ?? 0,
        lastScore: 0,
        peerImageUri: imageUri,
        peerRole: 'student',
      })
      return
    }
    if (!demo && friendStatus === 'friends') {
      navigation.navigate('FriendChat', {
        peerUserId: userId,
        peerName: name,
        peerLocation: area ?? undefined,
        peerImageUri: imageUri,
      })
      return
    }
    Alert.alert(t('coachProfile.message'), t('coachPlayer.messageLocked'))
  }

  const onShare = () => {
    void Share.share({ message: `${name} · ${t('common.score')} ${score ?? '—'} · Xevo` }).catch(() => undefined)
  }

  const contentW = winW - PAD * 2
  const shieldW = Math.round(Math.min(150, contentW * 0.36))
  const ringW = Math.round(Math.min(170, contentW - shieldW - 70))
  const ringK = ringW / RING_CROP.w
  const ringH = Math.round(RING_CROP.h * ringK)
  const btnW = Math.min(161, Math.floor((contentW - 12) / 2))
  const bold = theme.boldFont ?? theme.semiBoldFont
  const sent = invite !== 'none'
  const inviteLabel = t(
    invite === 'student' ? 'coachPlayer.yourStudent' : invite === 'pending' ? 'coachPlayer.invitationSent' : 'coachPlayer.sendInvitation'
  )
  const labelFit = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } as const

  const inviteContent = (
    <>
      {sending ? (
        <ActivityIndicator size="small" color={BLUE} style={styles.icon} />
      ) : (
        <LocalSvgAsset assetModule={INVITE_ICON} width={16} height={16} fillColor={sent ? CYAN : BLUE} />
      )}
      <Text
        allowFontScaling={false}
        {...labelFit}
        style={[styles.btnLabel, { fontFamily: theme.regularFont, color: sent ? CYAN : BLUE }]}
      >
        {inviteLabel}
      </Text>
    </>
  )

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={CYAN} />
        </View>
      ) : (
        <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <BronzePlayerShield
              width={shieldW}
              name={name}
              imageUri={imageUri}
              flagCode={area}
              score={score}
              scoreLabel={t('common.score')}
            />
            <View style={styles.heroRight}>
              <View style={styles.nameRow}>
                <View style={styles.nameCol}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.name, { fontFamily: theme.regularFont }]}>
                    {name}
                  </Text>
                  <Text allowFontScaling={false} style={[styles.premium, { fontFamily: theme.mediumFont }]}>
                    {t('common.premium')}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={onShare}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('profileSettingsUi.shareProfile')}
                >
                  <LocalSvgAsset assetModule={SHARE_ICON} width={32} height={32} />
                </TouchableOpacity>
              </View>

              <View style={styles.scoreCol}>
                <View style={{ width: ringW, height: ringH, overflow: 'hidden' }}>
                  <Image
                    source={RING}
                    style={{
                      position: 'absolute',
                      left: -RING_CROP.x * ringK,
                      top: -RING_CROP.y * ringK,
                      width: 194 * ringK,
                      height: 162 * ringK,
                    }}
                  />
                  <View style={styles.ringCenter}>
                    <Text
                      allowFontScaling={false}
                      style={[styles.ringScore, { fontFamily: bold, fontSize: 32 * ringK, lineHeight: 36 * ringK }]}
                    >
                      {score ?? '—'}
                    </Text>
                    <Text allowFontScaling={false} style={[styles.ringLabel, { fontFamily: theme.mediumFont }]}>
                      {t('common.score')}
                    </Text>
                  </View>
                </View>
                <View style={styles.stats}>
                  {[
                    [following, t('common.following')],
                    [friends, t('friends.friends')],
                  ].map(([n, label]) => (
                    <View key={String(label)} style={styles.stat}>
                      <Text allowFontScaling={false} style={[styles.statNum, { fontFamily: theme.mediumFont }]}>
                        {formatCount(Number(n))}
                      </Text>
                      <Text allowFontScaling={false} style={[styles.statLabel, { fontFamily: theme.regularFont }]}>
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>

          <View style={styles.actions}>
            {sent ? (
              <View
                style={[styles.sentFrame, { width: Math.min(158, btnW) }]}
                accessible
                accessibilityRole="button"
                accessibilityState={{ disabled: true }}
                accessibilityLabel={inviteLabel}
              >
                <LinearGradient
                  colors={['#006EFF', 'rgba(0, 110, 255, 0)', '#006EFF', 'rgba(0, 110, 255, 0)']}
                  locations={[0, 0.33, 0.66, 1]}
                  start={{ x: 0, y: 0.48 }}
                  end={{ x: 1, y: 0.52 }}
                  style={styles.sentBorder}
                >
                  <View style={styles.sentFill}>{inviteContent}</View>
                </LinearGradient>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => void onInvite()}
                disabled={sending}
                style={[styles.btn, { width: btnW }]}
                accessibilityRole="button"
                accessibilityLabel={inviteLabel}
              >
                {inviteContent}
              </TouchableOpacity>
            )}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onMessage}
              style={[styles.btn, { width: btnW }]}
              accessibilityRole="button"
              accessibilityLabel={t('coachProfile.message')}
            >
              <LocalSvgAsset assetModule={MESSAGE_ICON} width={16} height={16} strokeColor={BLUE} />
              <Text allowFontScaling={false} {...labelFit} style={[styles.btnLabel, { fontFamily: theme.regularFont }]}>
                {t('coachProfile.message')}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.posts}>
            {posts.length === 0 ? (
              <Text allowFontScaling={false} style={[styles.empty, { fontFamily: theme.regularFont }]}>
                {t('coachPlayer.noPosts')}
              </Text>
            ) : (
              posts.map((p) => (
                <PostTile
                  key={p.id}
                  post={p}
                  width={contentW}
                  playing={playingPost === p.id}
                  onToggle={() => setPlayingPost((cur) => (cur === p.id ? null : p.id))}
                />
              ))
            )}
          </View>
        </ScrollView>
      )}
      <MainTabBarChrome />
      <InvitationSentModal visible={sentOpen} onDone={() => setSentOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: PAD, paddingTop: 20, paddingBottom: 24 },
  hero: { flexDirection: 'row', alignItems: 'flex-start' },
  heroRight: { flex: 1, minWidth: 0, paddingLeft: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start' },
  nameCol: { flex: 1, minWidth: 0, alignItems: 'center', paddingLeft: 8 },
  name: { color: '#FFFFFF', fontSize: 16, lineHeight: 20 },
  premium: { color: CYAN, fontSize: 11, lineHeight: 14 },
  scoreCol: { alignItems: 'center', marginTop: 6, paddingRight: 20 },
  ringCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  ringScore: { color: '#FFFFFF' },
  ringLabel: { color: CYAN, fontSize: 11, lineHeight: 13, marginTop: -2 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 6 },
  stat: { alignItems: 'center' },
  statNum: { color: '#FFFFFF', fontSize: 15, lineHeight: 18 },
  statLabel: { color: MUTED, fontSize: 11, lineHeight: 14 },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 28 },
  btn: {
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#1848BA80',
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sentFrame: { height: 40, borderRadius: 20, backgroundColor: 'rgba(24, 72, 186, 0.5)' },
  sentBorder: { flex: 1, borderRadius: 20, padding: 2 },
  sentFill: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: '#041641',
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  icon: { width: 16, height: 16 },
  btnLabel: { flexShrink: 1, color: BLUE, fontSize: 14 },
  posts: { marginTop: 28, gap: 6 },
  post: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#041641' },
  postPlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  empty: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 40 },
})
