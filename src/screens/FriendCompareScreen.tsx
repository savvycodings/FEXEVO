import React, { useContext, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { useSessionData } from '../context/SessionDataContext'
import { Header } from '../components/Header'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import { ProfileHeroScoreBlock } from '../components/ProfileHeroScoreBlock'
import { mapApiToMetrics, ProfileRatingDashboard } from '../components/ProfileRatingDashboard'
import { ScoreRing } from './progress/ScoreRing'
import { ProgressLineChart } from './progress/ProgressLineChart'
import { UI } from '../components/ui'
import { authClient } from '../lib/auth-client'
import { getDemoFriend, isDemoFriendId } from '../lib/demoFriends'
import {
  fetchPlayerOverallScore,
  fetchPlayerRatingCategories,
} from '../lib/leaderboardPlayerApi'
import type { MainStackParamList } from '../navigation/types'

type Nav = NativeStackNavigationProp<MainStackParamList, 'FriendCompare'>
type Route = RouteProp<MainStackParamList, 'FriendCompare'>

const TREND_LABELS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7']

export function FriendCompareScreen() {
  const { t } = useTranslation()
  const navigation = useNavigation<Nav>()
  const route = useRoute<Route>()
  const { theme } = useContext(ThemeContext)
  const { width: winW } = useWindowDimensions()
  const styles = useMemo(() => getStyles(theme), [theme])
  const {
    profileName,
    profileImageUri,
    profileAreaLocation,
    overallPillarScore,
    ratingCategories,
  } = useSessionData()
  const { data: session } = authClient.useSession()
  const viewerId = (session as { user?: { id?: string } } | null)?.user?.id ?? null

  const { friendUserId, friendName, friendImageUri, friendAreaLocation } = route.params
  const demo = isDemoFriendId(friendUserId) ? getDemoFriend(friendUserId) : undefined

  const [myFetchedScore, setMyFetchedScore] = useState<number | null>(null)
  const myScore = myFetchedScore ?? overallPillarScore
  const myMetrics = useMemo(
    () => mapApiToMetrics(ratingCategories ?? []),
    [ratingCategories],
  )
  const myTrend = useMemo(() => {
    const end = myScore ?? 0
    const base = Math.max(20, end - 18)
    return [0, 1, 2, 3, 4, 5, 6].map((i) => Math.round(base + ((end - base) * i) / 6))
  }, [myScore])

  const [theirScore, setTheirScore] = useState<number | null>(demo?.scores.overall ?? null)
  const [theirMetrics, setTheirMetrics] = useState(() =>
    mapApiToMetrics(demo?.scores.categories ?? []),
  )
  const [theirTrend, setTheirTrend] = useState<number[]>(demo?.scores.trend ?? [])
  const [loading, setLoading] = useState(!demo)

  useEffect(() => {
    if (!viewerId) return
    let cancelled = false
    void fetchPlayerOverallScore(viewerId).then((score) => {
      if (!cancelled) setMyFetchedScore(score)
    })
    return () => {
      cancelled = true
    }
  }, [viewerId])

  useEffect(() => {
    if (demo) {
      setTheirScore(demo.scores.overall)
      setTheirMetrics(mapApiToMetrics(demo.scores.categories))
      setTheirTrend(demo.scores.trend)
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const [overall, cats] = await Promise.all([
          fetchPlayerOverallScore(friendUserId),
          fetchPlayerRatingCategories(friendUserId),
        ])
        if (cancelled) return
        setTheirScore(overall)
        setTheirMetrics(mapApiToMetrics(cats))
        const end = overall ?? 0
        const start = Math.max(20, end - 16)
        setTheirTrend([0, 1, 2, 3, 4, 5, 6].map((i) => Math.round(start + ((end - start) * i) / 6)))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [demo, friendUserId])

  const theirDisplay = theirScore ?? 0
  const myDisplay = myScore ?? 0
  const delta = theirDisplay - myDisplay
  const chartW = Math.max(280, winW - 40)

  return (
    <View style={[styles.root, { backgroundColor: theme.backgroundColor ?? UI.pageBg }]}>
      <StatusBar style="light" />
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text allowFontScaling={false} style={[styles.pageTitle, { fontFamily: theme.semiBoldFont }]}>
          {t('inviteExtra.compareTitle')}
        </Text>
        <Text allowFontScaling={false} style={[styles.pageSub, { fontFamily: theme.regularFont }]}>
          {t('inviteExtra.compareSubtitle', { name: friendName.split(' ')[0] })}
        </Text>

        {loading ? (
          <ActivityIndicator style={{ marginVertical: 24 }} color={UI.accent} />
        ) : (
          <>
            <Text allowFontScaling={false} style={[styles.sectionLabel, { fontFamily: theme.mediumFont }]}>
              {friendName}
            </Text>
            <ProfileHeroScoreBlock
              playerOverride={{
                name: friendName,
                imageUri: friendImageUri,
                areaLocation: friendAreaLocation,
                score: theirDisplay,
                userId: friendUserId,
              }}
              ratingUserId={demo ? undefined : friendUserId}
              showScoreCard
              marginBottom={12}
            />

            <View style={styles.vsCard}>
              <View style={styles.vsCol}>
                <ScoreRing
                  score={theirDisplay}
                  size={96}
                  numberFont={theme.semiBoldFont}
                  labelFont={theme.regularFont}
                  outOfLabel={t('progress.outOf100')}
                />
                <Text allowFontScaling={false} style={[styles.vsName, { fontFamily: theme.mediumFont }]} numberOfLines={1}>
                  {friendName.split(' ')[0]}
                </Text>
              </View>
              <View style={styles.vsMid}>
                <Text allowFontScaling={false} style={[styles.vsLabel, { fontFamily: theme.mediumFont }]}>
                  {t('inviteExtra.compareGap')}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.vsDelta,
                    { fontFamily: theme.semiBoldFont, color: delta >= 0 ? '#FF8A7A' : '#5BF5B0' },
                  ]}
                >
                  {delta >= 0 ? `+${Math.round(delta)}` : Math.round(delta)}
                </Text>
              </View>
              <View style={styles.vsCol}>
                <ScoreRing
                  score={myDisplay}
                  size={96}
                  numberFont={theme.semiBoldFont}
                  labelFont={theme.regularFont}
                  outOfLabel={t('progress.outOf100')}
                />
                <Text allowFontScaling={false} style={[styles.vsName, { fontFamily: theme.mediumFont }]} numberOfLines={1}>
                  {t('inviteExtra.friendsSpillYou')}
                </Text>
              </View>
            </View>

            <Text allowFontScaling={false} style={[styles.sectionLabel, { fontFamily: theme.mediumFont }]}>
              {profileName?.trim() || t('inviteExtra.friendsSpillYou')}
            </Text>
            <ProfileHeroScoreBlock
              playerOverride={{
                name: profileName?.trim() || t('inviteExtra.friendsSpillYou'),
                imageUri: profileImageUri,
                areaLocation: profileAreaLocation,
                score: myDisplay,
                userId: viewerId,
              }}
              ratingUserId={viewerId ?? undefined}
              showScoreCard
              marginBottom={16}
            />

            <Text allowFontScaling={false} style={[styles.sectionLabel, { fontFamily: theme.mediumFont }]}>
              {t('inviteExtra.compareTrend')}
            </Text>
            <View style={styles.chartCard}>
              <Text allowFontScaling={false} style={[styles.chartCaption, { fontFamily: theme.regularFont }]}>
                {t('inviteExtra.compareTrendTheirs', { name: friendName.split(' ')[0] })}
              </Text>
              <ProgressLineChart width={chartW - 24} height={140} series={theirTrend} labels={TREND_LABELS} />
              <Text
                allowFontScaling={false}
                style={[styles.chartCaption, { fontFamily: theme.regularFont, marginTop: 12 }]}
              >
                {t('inviteExtra.compareTrendYours')}
              </Text>
              <ProgressLineChart width={chartW - 24} height={140} series={myTrend} labels={TREND_LABELS} />
            </View>

            <Text allowFontScaling={false} style={[styles.sectionLabel, { fontFamily: theme.mediumFont }]}>
              {t('inviteExtra.comparePillarsTheirs', { name: friendName.split(' ')[0] })}
            </Text>
            <ProfileRatingDashboard metrics={theirMetrics} framed />

            <Text
              allowFontScaling={false}
              style={[styles.sectionLabel, { fontFamily: theme.mediumFont, marginTop: 16 }]}
            >
              {t('inviteExtra.comparePillarsYours')}
            </Text>
            <ProfileRatingDashboard metrics={myMetrics.length ? myMetrics : mapApiToMetrics([])} framed />
          </>
        )}
      </ScrollView>
      <MainTabBarChrome />
    </View>
  )
}

function getStyles(theme: { mediumFont?: string; regularFont?: string; semiBoldFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1 },
    scroll: { flex: 1 },
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28 },
    pageTitle: { color: '#FFFFFF', fontSize: 22, marginBottom: 4 },
    pageSub: { color: UI.textMuted, fontSize: 14, marginBottom: 14 },
    sectionLabel: { color: UI.textMuted, fontSize: 13, marginBottom: 8, marginTop: 4 },
    vsCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: UI.radiusCard,
      borderWidth: 1,
      borderColor: UI.cardBorder,
      backgroundColor: UI.cardBg,
      paddingVertical: 16,
      paddingHorizontal: 10,
      marginBottom: 18,
    },
    vsCol: { flex: 1, alignItems: 'center', gap: 8 },
    vsMid: { alignItems: 'center', paddingHorizontal: 6, minWidth: 72 },
    vsLabel: { color: UI.textMuted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 },
    vsDelta: { fontSize: 28, marginTop: 4 },
    vsName: { color: '#FFFFFF', fontSize: 13, maxWidth: 96, textAlign: 'center' },
    chartCard: {
      borderRadius: UI.radiusCard,
      borderWidth: 1,
      borderColor: UI.cardBorder,
      backgroundColor: UI.cardBg,
      padding: 12,
      marginBottom: 18,
    },
    chartCaption: { color: UI.textMuted, fontSize: 12, marginBottom: 6 },
  })
}
