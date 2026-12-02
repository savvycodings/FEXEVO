import React, { useCallback, useContext, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  TouchableOpacity,
} from 'react-native'
import { CommonActions, useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import { Header } from '../components/Header'
import { GlowButton, UI } from '../components/ui'
import { useSessionData } from '../context/SessionDataContext'
import type { MainStackParamList } from '../navigation/types'
import { MainTabBarChrome } from '../components/MainTabBarChrome'

const SUCCESS_ICON = require('../../assets/coachsignup/sucsessreview.png')
const MUTED = '#86A7D2'
const ICON_BLUE = '#006FFF'
const CARD_BG = '#030A17'
const CARD_BORDER = '#07256D'
const CARD_SHADOW = '0px 0px 30px 0px #0048FF80 inset'
const BACK_BTN_BG = '#001950'
const BACK_BTN_TEXT = '#00B8FF'
const PAGE_PAD = 16

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'CoachReviewSubmitted'>

function splitCoachName(fullName: string): { first: string; surname: string | null } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { first: fullName.trim(), surname: null }
  if (parts.length === 1) return { first: parts[0]!, surname: null }
  return {
    first: parts[0]!,
    surname: parts.slice(1).join(' '),
  }
}

function formatTrainedDisplay(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const date = d.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `Trained: ${date}`
}

/** Post-submit confirmation for a coach profile review (Figma success screen). */
export function CoachReviewSubmittedScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { profileImageUri, profileName } = useSessionData()

  const coachId = route.params.coachId
  const coachName =
    route.params.coachName?.trim() || t('coachCreateProfile.reviewNameFallback')
  const coachImageUri = route.params.coachImageUri ?? null
  const clubLabel = route.params.clubLabel?.trim() || null
  const trainedLabel = formatTrainedDisplay(route.params.trainedAt, i18n.language)
  const { first, surname } = useMemo(() => splitCoachName(coachName), [coachName])

  const fonts = useMemo(
    () => ({
      regular: theme.regularFont,
      medium: theme.mediumFont,
      semiBold: theme.semiBoldFont ?? theme.mediumFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const coachParams = useMemo(
    () => ({
      coachId,
      coachName,
      coachImageUri,
    }),
    [coachId, coachName, coachImageUri]
  )

  const onViewReview = useCallback(() => {
    navigation.dispatch(
      CommonActions.reset({
        index: 2,
        routes: [
          { name: 'Main' },
          { name: 'CoachDetail', params: coachParams },
          { name: 'CoachReviews', params: coachParams },
        ],
      })
    )
  }, [navigation, coachParams])

  const onBackToProfile = useCallback(() => {
    navigation.dispatch(
      CommonActions.reset({
        index: 1,
        routes: [
          { name: 'Main' },
          { name: 'CoachDetail', params: coachParams },
        ],
      })
    )
  }, [navigation, coachParams])

  return (
    <View style={styles.screen}>
      <Header
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
        onProfilePress={() => navigation.navigate('ProfileSettings')}
        profileImageUri={profileImageUri}
        profileName={profileName ?? undefined}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: 24,
            paddingBottom: Math.max(28, insets.bottom + 100),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text
          allowFontScaling={false}
          style={[styles.title, { fontFamily: fonts.semiBold }]}
        >
          {t('coachProfile.reviewSubmittedTitle')}
        </Text>

        <Image source={SUCCESS_ICON} style={styles.successIcon} resizeMode="contain" />

        <View style={styles.postedBlock}>
          <Text
            allowFontScaling={false}
            style={[styles.postedLine, { fontFamily: fonts.medium }]}
          >
            {t('coachProfile.reviewSubmittedLine1', { name: first })}
          </Text>
          <Text
            allowFontScaling={false}
            style={[styles.postedLine, { fontFamily: fonts.medium }]}
          >
            {surname
              ? t('coachProfile.reviewSubmittedLine2', { surname })
              : t('coachProfile.reviewSubmittedLine2NoSurname')}
          </Text>
        </View>

        <View style={styles.detailsCard}>
          <Text
            allowFontScaling={false}
            style={[styles.detailsHeading, { fontFamily: fonts.semiBold }]}
          >
            {t('coachProfile.reviewDetails')}
          </Text>
          {trainedLabel ? (
            <View style={styles.metaRow}>
              <Ionicons name="calendar-outline" size={16} color={ICON_BLUE} />
              <Text
                allowFontScaling={false}
                style={[styles.metaText, { fontFamily: fonts.regular }]}
              >
                {trainedLabel}
              </Text>
            </View>
          ) : null}
          {clubLabel ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={16} color={ICON_BLUE} />
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.metaText, { fontFamily: fonts.regular }]}
              >
                {clubLabel}
              </Text>
            </View>
          ) : null}
        </View>

        <GlowButton
          label={t('coachProfile.viewReview')}
          variant="accent"
          radius={20}
          height={60}
          paddingX={35}
          onPress={onViewReview}
          style={styles.primaryBtn}
        />
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onBackToProfile}
          style={styles.secondaryBtn}
          accessibilityRole="button"
          accessibilityLabel={t('coachProfile.backToProfile')}
        >
          <Text
            allowFontScaling={false}
            style={[styles.secondaryBtnText, { fontFamily: fonts.medium }]}
          >
            {t('coachProfile.backToProfile')}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <MainTabBarChrome />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: UI.pageBg,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: PAGE_PAD,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 34,
    textAlign: 'center',
    marginBottom: 20,
  },
  successIcon: {
    width: 260,
    height: 260,
    marginBottom: 24,
  },
  postedBlock: {
    alignItems: 'center',
    marginBottom: 28,
    paddingHorizontal: 12,
    gap: 2,
  },
  postedLine: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 28,
    textAlign: 'center',
  },
  detailsCard: {
    alignSelf: 'stretch',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: CARD_BG,
    boxShadow: CARD_SHADOW,
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 10,
    marginBottom: 28,
  },
  detailsHeading: {
    color: '#FFFFFF',
    fontSize: 18,
    marginBottom: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    flexShrink: 1,
    color: MUTED,
    fontSize: 14,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    width: '100%',
    marginBottom: 12,
  },
  secondaryBtn: {
    alignSelf: 'stretch',
    width: '100%',
    height: 60,
    borderRadius: 20,
    backgroundColor: BACK_BTN_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 35,
  },
  secondaryBtnText: {
    color: BACK_BTN_TEXT,
    fontSize: 18,
  },
})
