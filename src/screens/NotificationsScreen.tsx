import React, { useCallback, useContext, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { ThemeContext } from '../context'
import { Header } from '../components'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import { StudentConfirmModal } from '../components/StudentConfirmModal'
import type { MainStackParamList } from '../navigation/types'
import { authClient } from '../lib/auth-client'
import { navigateToActivityAnalysis } from '../lib/openActivityAnalysis'
import { useSessionData } from '../context/SessionDataContext'
import { useTranslation } from 'react-i18next'
import { markNotificationReadLocally, setUnreadFromNotifications } from '../lib/unreadNotifications'

const TICK_ICON = require('../../assets/coachs/tickicon.svg')
const MSG_ICON = require('../../assets/coachs/msgicon.svg')
const FOLLOWER_ICON = require('../../assets/coachs/followericon.svg')
const MAGIC_SHOT_ICON = require('../../assets/magicshot/notif-icon.svg')

const ICON_SIZE = 52

type ApiNotification = {
  id: string
  kind: string
  title: string
  body: string | null
  refType: string | null
  refId: string | null
  readAt: string | null
  createdAt: string
}

function formatNotiTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const month = d.toLocaleString('en-US', { month: 'short' }).toLowerCase()
  const day = d.getDate()
  const time = d
    .toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()
  return `${month} ${day} - ${time}`
}

type Nav = NativeStackNavigationProp<MainStackParamList>

/** The server writes English friend titles ("<name> sent you a friend request"); pull the name back out. */
const FRIEND_TITLE_PATTERNS: Record<string, RegExp> = {
  friend_request: /^(.*) sent you a friend request$/,
  friend_request_accepted: /^(.*) accepted your friend request$/,
  club_invite: /^(.*) invited you to join$/,
  club_join_approved: /^(.*) approved your request$/,
  coach_invite: /^(.*) wants to be your coach$/,
  coach_invite_accepted: /^(.*) accepted your coach invitation$/,
}

type CoachInvitePreview = {
  id: string
  status: string
  coachName: string
  currentCoachName: string | null
}

function friendActorName(n: ApiNotification): string | null {
  const re = FRIEND_TITLE_PATTERNS[n.kind]
  return re ? (n.title.match(re)?.[1]?.trim() ?? null) : null
}

export function NotificationsScreen({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<Nav>()
  const styles = useMemo(() => getStyles(theme), [theme])

  const { invalidate: invalidateSessionData } = useSessionData()
  const [notifications, setNotifications] = useState<ApiNotification[]>([])
  const [notiLoading, setNotiLoading] = useState(true)
  const [coachInvite, setCoachInvite] = useState<CoachInvitePreview | null>(null)
  const [acceptingInvite, setAcceptingInvite] = useState(false)

  const loadNotifications = useCallback(async () => {
    setNotiLoading(true)
    try {
      const res = await authClient
        .$fetch('/profile/notifications', { method: 'GET', headers: { Accept: 'application/json' } })
        .catch(() => null)
      const body = ((res as { data?: unknown })?.data ?? res) as {
        notifications?: ApiNotification[]
        error?: string
      }
      if (Array.isArray(body?.notifications)) {
        setNotifications(body.notifications)
        setUnreadFromNotifications(body.notifications)
      } else {
        setNotifications([])
      }
    } finally {
      setNotiLoading(false)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void loadNotifications()
    }, [loadNotifications])
  )

  function navigateMainTab(screen: 'AICoach' | 'You') {
    if (screen === 'You') {
      navigation.navigate('Main', {
        screen: 'You',
        params: { screen: 'YouMain' },
      })
    } else {
      navigation.navigate('Main', { screen: 'AICoach' })
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.backgroundColor }]}>
      <Header
        flatOverlay
        onBackPress={onClose}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollInner,
          { paddingBottom: 28 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text allowFontScaling={false} style={styles.screenTitle}>
            {t('notifications.title')}
          </Text>
        </View>
        <View style={styles.divider} />
        {notiLoading ? (
          <ActivityIndicator color="#00BBFF" style={{ marginVertical: 24 }} />
        ) : notifications.length === 0 ? (
          <Text allowFontScaling={false} style={[styles.empty, { fontFamily: theme.regularFont }]}>
            {t('notifications.empty')}
          </Text>
        ) : (
          notifications.map((n) => {
            const isMagicShot = n.kind === 'correction_videos_ready'
            const icon =
              n.kind === 'coach_review_ready' && n.refType === 'coach_video_review'
                ? TICK_ICON
                : (n.kind === 'coach_video_sent' || n.kind === 'coach_playlist_video') &&
                    n.refType === 'coach_sent_video'
                  ? TICK_ICON
                  : n.kind === 'correction_images_ready'
                    ? TICK_ICON
                    : n.kind === 'friend_request_accepted' ||
                        n.kind === 'club_join_approved' ||
                        n.kind === 'coach_invite_accepted'
                      ? TICK_ICON
                    : n.kind.includes('message')
                      ? MSG_ICON
                      : FOLLOWER_ICON
            return (
              <View key={n.id}>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => {
                    void (async () => {
                      markNotificationReadLocally(n.id)
                      try {
                        await authClient.$fetch(`/profile/notifications/${n.id}/read`, {
                          method: 'POST',
                        })
                      } catch {
                        /* best-effort */
                      }
                      if (
                        n.kind === 'coach_review_ready' &&
                        n.refType === 'coach_video_review' &&
                        n.refId
                      ) {
                        navigation.replace('StudentCoachReview', {
                          reviewId: n.refId,
                          notificationId: n.id,
                        })
                        return
                      }
                      if (
                        (n.kind === 'coach_video_sent' || n.kind === 'coach_playlist_video') &&
                        n.refType === 'coach_sent_video' &&
                        n.refId
                      ) {
                        navigation.replace('StudentSentVideo', {
                          sentVideoId: n.refId,
                          notificationId: n.id,
                        })
                        return
                      }
                      if (n.kind === 'coach_invite' && n.refType === 'coach_student_invite' && n.refId) {
                        const res = await authClient
                          .$fetch(`/profile/coach-student-invites/${encodeURIComponent(n.refId)}`, {
                            method: 'GET',
                            headers: { Accept: 'application/json' },
                          })
                          .catch(() => null)
                        const body = ((res as { data?: unknown } | null)?.data ?? res) as {
                          invite?: CoachInvitePreview
                          error?: string
                        } | null
                        const invite = body?.invite
                        if (!invite || invite.status !== 'pending') {
                          Alert.alert(t('myCoach.inviteTitle'), t('myCoach.inviteGone'))
                          return
                        }
                        setCoachInvite(invite)
                        return
                      }
                      if (n.kind === 'coach_invite_accepted') {
                        navigation.navigate('Main', {
                          screen: 'MyCoach',
                          params: { screen: 'MyCoachMain' },
                        })
                        return
                      }
                      if (n.kind === 'friend_request' && n.refType === 'friendship' && n.refId) {
                        // The detail screen falls back to the Requests list if it's no longer pending.
                        navigation.navigate('FriendRequestDetail', { requestId: n.refId })
                        return
                      }
                      if (n.kind === 'friend_request_accepted' && n.refType === 'user' && n.refId) {
                        navigation.navigate('PlayerProfile', {
                          userId: n.refId,
                          name: friendActorName(n) ?? '',
                          imageUri: null,
                          areaLocation: null,
                        })
                        return
                      }
                      if (n.kind === 'club_invite') {
                        navigation.navigate('InviteSearch', { friendsView: 'requests' })
                        return
                      }
                      if (n.kind === 'club_join_approved' && n.refType === 'club' && n.refId) {
                        navigation.navigate('ClubDetail', { clubId: n.refId })
                        return
                      }
                      if (
                        (n.kind === 'correction_images_ready' || isMagicShot) &&
                        n.refType === 'technique_analysis' &&
                        n.refId
                      ) {
                        invalidateSessionData()
                        navigateToActivityAnalysis(navigation, n.refId)
                        return
                      }
                    })()
                  }}
                  style={styles.row}
                >
                  <View style={styles.iconWrap}>
                    {isMagicShot ? (
                      <LocalSvgAsset assetModule={MAGIC_SHOT_ICON} width={24} height={24} />
                    ) : (
                      <LocalSvgAsset assetModule={icon} width={ICON_SIZE} height={ICON_SIZE} />
                    )}
                  </View>
                  {isMagicShot ? (
                    <View style={[styles.textCol, styles.magicTextCol]}>
                      <Text allowFontScaling={false} style={styles.magicTitle} numberOfLines={2}>
                        <Text style={styles.magicBrand}>{t('technique.magicShot.brand')}</Text>
                        {t('technique.magicShot.notificationRowSuffix')}
                      </Text>
                      <Text allowFontScaling={false} style={[styles.rowTime, styles.magicTime]}>
                        {formatNotiTime(n.createdAt)}
                        {n.readAt ? t('notifications.readSuffix') : ''}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.textCol}>
                      <Text allowFontScaling={false} style={styles.rowTitle} numberOfLines={2}>
                        {(() => {
                          if (n.kind === 'coach_review_ready') return t('notifications.coachReviewed')
                          if (n.kind === 'coach_playlist_video') return t('notifications.coachUploaded')
                          const actor = friendActorName(n)
                          if (actor == null) return n.title
                          if (n.kind === 'club_invite') return t('clubMembership.notifInvite', { club: actor })
                          if (n.kind === 'club_join_approved') return t('clubMembership.notifApproved', { club: actor })
                          if (n.kind === 'coach_invite') return t('myCoach.inviteNotif', { name: actor })
                          if (n.kind === 'coach_invite_accepted') return t('myCoach.inviteAcceptedNotif', { name: actor })
                          return n.kind === 'friend_request'
                            ? t('friends.notifRequest', { name: actor })
                            : t('friends.notifAccepted', { name: actor })
                        })()}
                      </Text>
                      {n.body ? (
                        <Text allowFontScaling={false} style={styles.rowBody} numberOfLines={2}>
                          {n.body}
                        </Text>
                      ) : null}
                      <Text allowFontScaling={false} style={styles.rowTime}>
                        {formatNotiTime(n.createdAt)}
                        {n.readAt ? t('notifications.readSuffix') : ''}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
                <View style={styles.rowDivider} />
              </View>
            )
          })
        )}
      </ScrollView>
      <StudentConfirmModal
        visible={coachInvite != null}
        title={t('myCoach.inviteTitle')}
        body={
          coachInvite?.currentCoachName
            ? t('myCoach.inviteSwitchBody', {
                current: coachInvite.currentCoachName,
                coach: coachInvite.coachName,
              })
            : t('myCoach.inviteBody', { name: coachInvite?.coachName ?? '' })
        }
        cancelLabel={t('myCoach.confirmCancel')}
        confirmLabel={t('myCoach.confirmOk')}
        confirming={acceptingInvite}
        onCancel={() => {
          if (!acceptingInvite) setCoachInvite(null)
        }}
        onConfirm={() => {
          void (async () => {
            if (!coachInvite || acceptingInvite) return
            setAcceptingInvite(true)
            try {
              const res = await authClient
                .$fetch(`/profile/coach-student-invites/${encodeURIComponent(coachInvite.id)}/accept`, {
                  method: 'POST',
                })
                .catch((err) => ({ error: err?.message || 'Request failed' }))
              const body = ((res as { data?: unknown })?.data ?? res) as {
                ok?: boolean
                error?: string
              }
              if (!body?.ok) {
                Alert.alert(t('myCoach.couldNotAcceptInvite'), body?.error || t('myCoach.couldNotAcceptInvite'))
                return
              }
              invalidateSessionData()
              setCoachInvite(null)
            } finally {
              setAcceptingInvite(false)
            }
          })()
        }}
      />
    </View>
  )
}

function getStyles(theme: any) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    scroll: {
      flex: 1,
    },
    scrollInner: {
      paddingHorizontal: 20,
      paddingTop: 8,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
    },
    screenTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 20,
      color: theme.textColor,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(255,255,255,0.12)',
      marginBottom: 8,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 18,
      gap: 16,
    },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(255,255,255,0.08)',
      marginLeft: ICON_SIZE + 16,
    },
    iconWrap: {
      width: ICON_SIZE,
      height: ICON_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textCol: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: theme.textColor,
      lineHeight: 20,
    },
    rowTime: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: '#86A7D2',
      marginTop: 6,
      ...Platform.select({
        android: { includeFontPadding: false },
        default: {},
      }),
    },
    magicTextCol: { gap: 4 },
    magicTitle: { fontFamily: theme.regularFont, fontSize: 16, color: '#FFFFFF' },
    magicBrand: { fontFamily: theme.blackFont },
    magicTime: { marginTop: 0 },
    rowBody: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: 'rgba(232,240,255,0.65)',
      marginTop: 4,
      lineHeight: 18,
    },
    empty: {
      textAlign: 'center',
      color: 'rgba(232,240,255,0.5)',
      marginVertical: 28,
      fontSize: 14,
    },
  })
}
