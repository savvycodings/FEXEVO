import React, { useCallback, useContext, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
} from 'react-native'
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import { AnalysisLocalHeader } from '../components/AnalysisLocalHeader'
import {
  CoachReviewStar,
  CoachReviewStarsRow,
  COACH_REVIEW_STAR_ON,
} from '../components/CoachReviewStars'
import { GlowButton, UI } from '../components/ui'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'
import { useSessionData } from '../context/SessionDataContext'
import {
  emptyCoachProfileReviews,
  fetchCoachProfileReviews,
  formatReviewWhen,
  formatTrainedLabel,
  type CoachProfileReviewsPayload,
} from '../lib/coachProfileReviewsApi'
import type { MainStackParamList } from '../navigation/types'
import { MainTabBarChrome } from '../components/MainTabBarChrome'

const MUTED = '#86A7D2'
const CARD_BG = '#030A17'
const CARD_BORDER = '#07256D'
const CARD_SHADOW = '0px 0px 30px 0px #0048FF80 inset'
const PAGE_PAD = 16

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'CoachReviews'>

/** Student-facing coach Reviews page — live average, histogram, and review list. */
export function CoachReviewsScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { profileImageUri } = useSessionData()
  const coachUserId = route.params.coachId
  const coachName = route.params.coachName
  const coachImageUri = route.params.coachImageUri ?? null

  const [payload, setPayload] = useState<CoachProfileReviewsPayload>(() =>
    emptyCoachProfileReviews(coachUserId)
  )
  const [loading, setLoading] = useState(true)

  const fonts = useMemo(
    () => ({
      regular: theme.regularFont,
      medium: theme.mediumFont,
      semiBold: theme.semiBoldFont ?? theme.mediumFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const next = await fetchCoachProfileReviews(coachUserId)
      setPayload(next)
    } catch {
      setPayload(emptyCoachProfileReviews(coachUserId))
    } finally {
      setLoading(false)
    }
  }, [coachUserId])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  const onBack = useCallback(() => navigation.goBack(), [navigation])

  const onWriteReview = useCallback(() => {
    navigation.navigate('CoachWriteReview', {
      coachId: coachUserId,
      coachName,
      coachImageUri,
    })
  }, [navigation, coachUserId, coachName, coachImageUri])

  const averageRating = payload.averageRating
  const reviewCount = payload.reviewCount

  return (
    <View style={styles.screen}>
      <AnalysisLocalHeader
        title={t('coachProfile.reviewsPageTitle')}
        onBack={onBack}
        profileImageUri={profileImageUri}
        onProfilePress={() => navigation.navigate('ProfileSettings')}
      />

      {loading && payload.reviews.length === 0 ? (
        <View style={styles.loadingBody}>
          <ActivityIndicator color="#00BBFF" />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(24, insets.bottom + 88) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summaryCard}>
            <View style={styles.summaryLeft}>
              <Text allowFontScaling={false} style={[styles.avgScore, { fontFamily: fonts.semiBold }]}>
                {reviewCount > 0 ? averageRating.toFixed(1) : '0.0'}
              </Text>
              <CoachReviewStarsRow
                rating={reviewCount > 0 ? averageRating : 0}
                size={16}
                gap={4}
              />
            </View>

            <View style={styles.breakdownCol}>
              {payload.breakdown.map((row) => (
                <View key={`b-${row.stars}`} style={styles.breakdownRow}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.breakdownNum, { fontFamily: fonts.medium }]}
                  >
                    {row.stars}
                  </Text>
                  <CoachReviewStar size={11} filled />
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${Math.max(0, Math.min(100, row.percent))}%` },
                      ]}
                    />
                  </View>
                  <Text
                    allowFontScaling={false}
                    style={[styles.breakdownPct, { fontFamily: fonts.regular }]}
                  >
                    {row.percent}%
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <GlowButton
            label={t('coachProfile.writeReview')}
            variant="accent"
            radius={20}
            height={60}
            paddingX={35}
            onPress={onWriteReview}
            style={styles.writeBtn}
            accessibilityLabel={t('coachProfile.writeReview')}
          />

          <Text
            allowFontScaling={false}
            style={[styles.listHeading, { fontFamily: fonts.regular }]}
          >
            {t('coachProfile.reviewsTitle', { count: reviewCount })}
          </Text>

          {payload.reviews.length === 0 ? (
            <Text allowFontScaling={false} style={[styles.emptyList, { fontFamily: fonts.regular }]}>
              {t('coachProfile.noneForNow')}
            </Text>
          ) : (
            <View style={styles.list}>
              {payload.reviews.map((item) => {
                const trained = formatTrainedLabel(item.trainedAt, i18n.language)
                return (
                  <View key={item.id} style={styles.reviewCard}>
                    <View style={styles.reviewTop}>
                      <View style={styles.reviewAvatarRing}>
                        <Image
                          source={
                            item.authorImageUri
                              ? { uri: item.authorImageUri }
                              : DEFAULT_PROFILE_PICTURE
                          }
                          style={styles.reviewAvatar}
                          resizeMode="cover"
                        />
                      </View>
                      <View style={styles.reviewHeadText}>
                        <View style={styles.reviewNameWhen}>
                          <Text
                            allowFontScaling={false}
                            numberOfLines={1}
                            style={[styles.reviewAuthor, { fontFamily: fonts.semiBold }]}
                          >
                            {item.authorName}
                          </Text>
                          <Text
                            allowFontScaling={false}
                            style={[styles.reviewWhen, { fontFamily: fonts.regular }]}
                          >
                            {formatReviewWhen(item.createdAt, i18n.language)}
                          </Text>
                        </View>
                        <CoachReviewStarsRow rating={item.stars} size={12} gap={2} />
                      </View>
                    </View>

                    {trained || item.clubLabel ? (
                      <View style={styles.metaBlock}>
                        {trained ? (
                          <View style={styles.metaRow}>
                            <Ionicons name="calendar-outline" size={14} color={MUTED} />
                            <Text
                              allowFontScaling={false}
                              style={[styles.metaText, { fontFamily: fonts.regular }]}
                            >
                              {trained}
                            </Text>
                          </View>
                        ) : null}
                        {item.clubLabel ? (
                          <View style={styles.metaRow}>
                            <Ionicons name="location-outline" size={14} color={MUTED} />
                            <Text
                              allowFontScaling={false}
                              numberOfLines={1}
                              style={[styles.metaText, { fontFamily: fonts.regular }]}
                            >
                              {item.clubLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <Text
                      allowFontScaling={false}
                      style={[styles.reviewBody, { fontFamily: fonts.regular }]}
                    >
                      {item.body}
                    </Text>
                  </View>
                )
              })}
            </View>
          )}
        </ScrollView>
      )}

      <MainTabBarChrome />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: UI.pageBg,
  },
  loadingBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: PAGE_PAD,
    paddingTop: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },

  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: CARD_BG,
    boxShadow: CARD_SHADOW,
  },
  summaryLeft: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 72,
    paddingHorizontal: 4,
  },
  avgScore: {
    color: '#FFFFFF',
    fontSize: 40,
    lineHeight: 44,
  },
  breakdownCol: {
    flex: 1,
    gap: 6,
    minWidth: 0,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  breakdownNum: {
    color: '#FFFFFF',
    fontSize: 12,
    width: 10,
    textAlign: 'right',
  },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(7, 37, 109, 0.85)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: COACH_REVIEW_STAR_ON,
  },
  breakdownPct: {
    color: '#FFFFFF',
    fontSize: 12,
    minWidth: 32,
    textAlign: 'right',
  },

  writeBtn: {
    marginTop: 16,
    alignSelf: 'stretch',
    width: '100%',
  },

  listHeading: {
    marginTop: 20,
    marginBottom: 10,
    color: MUTED,
    fontSize: 13,
    textAlign: 'right',
  },
  emptyList: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
  },
  list: {
    gap: 12,
  },
  reviewCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: CARD_BG,
    padding: 16,
    gap: 12,
    boxShadow: CARD_SHADOW,
  },
  reviewTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  reviewAvatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#006FFF',
    overflow: 'hidden',
    backgroundColor: '#061428',
    boxShadow: '0px 0px 10px 0px #0048FF80',
  },
  reviewAvatar: {
    width: '100%',
    height: '100%',
  },
  reviewHeadText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  reviewNameWhen: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewAuthor: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 15,
  },
  reviewWhen: {
    color: MUTED,
    fontSize: 12,
  },
  metaBlock: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    flexShrink: 1,
    color: MUTED,
    fontSize: 13,
  },
  reviewBody: {
    color: 'rgba(241, 245, 249, 0.92)',
    fontSize: 14,
    lineHeight: 21,
  },
})
