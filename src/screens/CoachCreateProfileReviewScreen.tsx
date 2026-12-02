import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Platform,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, StackActions } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, UI } from '../components/ui'
import { CoachCreateProfileProgress } from '../components/CoachCreateProfileProgress'
import {
  CoachReviewStarsRow,
  formatCoachRatingLabel,
} from '../components/CoachReviewStars'
import {
  loadCoachCreateProfileDraft,
  setCoachCreateProfileCompleted,
  type CoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { publishCoachCreateProfile } from '../lib/publishCoachCreateProfile'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'
import { useSessionData } from '../context/SessionDataContext'
import { authClient } from '../lib/auth-client'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_LOCATION = require('../../assets/coachs/create-profile/icon-location.png')
const ICON_CHECK = require('../../assets/coachs/create-profile/icon-check-green.png')
const ICON_BASIC = require('../../assets/coachs/create-profile/icon-review-basic.png')
const ICON_ABOUT = require('../../assets/coachs/create-profile/icon-review-about.png')
const ICON_MEDIA = require('../../assets/coachs/create-profile/icon-review-media.png')
const ICON_REVIEWS = require('../../assets/coachs/create-profile/reviews.png')
const ICON_AVAILABILITY = require('../../assets/coachs/create-profile/icon-review-availability.png')

const PRO_PILL_COLORS = ['#00BBFF', '#003CFF', '#0022FF'] as const
const PRO_PILL_LOCS = [0.0907, 0.7715, 0.9093] as const

const AVATAR_SIZE = 96
const FLOW_ROUTES = new Set([
  'CoachCreateProfileIntro',
  'CoachCreateProfileBasicInfo',
  'CoachCreateProfileAbout',
  'CoachCreateProfileMedia',
  'CoachCreateProfileAvailability',
  'CoachCreateProfileReview',
])

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileReview'>

type ChecklistRow = {
  key: string
  icon: number
  label: string
  done: boolean
}

/** Coach create-profile step 5 / 5 — Review & Publish. */
export function CoachCreateProfileReviewScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const { invalidate } = useSessionData()
  const { data: session } = authClient.useSession()
  const styles = useMemo(() => getStyles(theme), [theme])

  const [draft, setDraft] = useState<CoachCreateProfileDraft | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [publishing, setPublishing] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const loaded = await loadCoachCreateProfileDraft()
      if (cancelled) return
      setDraft(loaded)
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(async () => {
    // Review is read-only — keep whatever is already persisted.
  }, [])

  const dirty = hydrated && draft != null
  const { allowNextNavigation } = useCoachCreateProfileLeaveGuard({
    dirty,
    onSaveDraft: saveDraft,
  })

  const fullName = draft?.basic?.fullName?.trim() || t('coachCreateProfile.reviewNameFallback')
  const location = draft?.basic?.areaLocation?.trim() || null
  const avatarUri = draft?.basic?.avatarUri ?? null
  const mediaCount =
    (draft?.media?.videos?.length ?? 0) + (draft?.media?.photos?.length ?? 0)

  // Reaching this step means the wizard is complete — every row is green-ticked.
  const checklist = useMemo<ChecklistRow[]>(
    () => [
      {
        key: 'basic',
        icon: ICON_BASIC,
        label: t('coachCreateProfile.basicInfo'),
        done: true,
      },
      {
        key: 'about',
        icon: ICON_ABOUT,
        label: t('coachCreateProfile.aboutExperience'),
        done: true,
      },
      {
        key: 'media',
        icon: ICON_MEDIA,
        label: t('coachCreateProfile.mediaCount', { count: mediaCount }),
        done: true,
      },
      {
        key: 'reviews',
        icon: ICON_REVIEWS,
        label: t('coachCreateProfile.reviews'),
        done: true,
      },
      {
        key: 'availability',
        icon: ICON_AVAILABILITY,
        label: t('coachCreateProfile.availability'),
        done: true,
      },
    ],
    [mediaCount, t],
  )

  const exitFlow = useCallback(() => {
    allowNextNavigation()
    const state = navigation.getState()
    let count = 0
    for (let i = state.index; i >= 0; i--) {
      if (FLOW_ROUTES.has(state.routes[i]?.name ?? '')) count += 1
      else break
    }
    if (count > 0) navigation.dispatch(StackActions.pop(count))
    else navigation.goBack()
  }, [allowNextNavigation, navigation])

  const onPublish = useCallback(() => {
    if (publishing) return
    void (async () => {
      setPublishing(true)
      try {
        await publishCoachCreateProfile({
          coachUserId: typeof session?.user?.id === 'string' ? session.user.id : null,
        })
        await setCoachCreateProfileCompleted(true)
        invalidate()
        exitFlow()
      } catch (e: any) {
        Alert.alert(
          t('coachCreateProfile.publishFailedTitle'),
          e?.message || t('coachCreateProfile.publishFailedBody'),
        )
      } finally {
        setPublishing(false)
      }
    })()
  }, [publishing, session?.user?.id, invalidate, exitFlow, t])

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollInner,
          { paddingBottom: Math.max(28, insets.bottom + 24) },
        ]}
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
          style={[styles.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
        >
          {t('coachCreateProfile.reviewTitle')}
        </Text>

        <CoachCreateProfileProgress step={5} style={styles.progress} />

        {/* Profile preview */}
        <View style={styles.previewRow}>
          <View style={styles.avatarRing}>
            <Image
              source={avatarUri ? { uri: avatarUri } : DEFAULT_PROFILE_PICTURE}
              style={styles.avatar}
              resizeMode="cover"
            />
          </View>

          <View style={styles.previewText}>
            <View style={styles.nameRow}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.name, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
              >
                {fullName}
              </Text>
              <View style={[styles.proPill, styles.proPillPro]} accessibilityLabel="PRO">
                <LinearGradient
                  colors={[...PRO_PILL_COLORS]}
                  locations={[...PRO_PILL_LOCS]}
                  start={{ x: 0.05, y: 0.15 }}
                  end={{ x: 0.95, y: 0.85 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[styles.proPillText, { fontFamily: theme.oswaldMedium }]}
                >
                  PRO
                </Text>
              </View>
            </View>

            <Text
              allowFontScaling={false}
              style={[styles.subtitle, { fontFamily: theme.regularFont }]}
            >
              {t('coachCreateProfile.reviewRole')}
            </Text>

            {location ? (
              <View style={styles.locationRow}>
                <Image source={ICON_LOCATION} style={styles.locationIcon} resizeMode="contain" />
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[styles.locationText, { fontFamily: theme.regularFont }]}
                >
                  {location}
                </Text>
              </View>
            ) : null}

            <View style={styles.ratingRow}>
              <CoachReviewStarsRow rating={0} size={14} gap={3} />
              <Text
                allowFontScaling={false}
                style={[styles.ratingText, { fontFamily: theme.regularFont }]}
              >
                {formatCoachRatingLabel(null, 0, t('coachCreateProfile.reviewRatingEmpty'))}
              </Text>
            </View>
          </View>
        </View>

        {/* Completion checklist */}
        <View style={styles.checklist}>
          {checklist.map((row) => (
            <View key={row.key} style={styles.checkRow}>
              <Image source={row.icon} style={styles.checkIcon} resizeMode="contain" />
              <Text
                allowFontScaling={false}
                style={[styles.checkLabel, { fontFamily: theme.mediumFont }]}
              >
                {row.label}
              </Text>
              <Image source={ICON_CHECK} style={styles.checkTick} resizeMode="contain" />
            </View>
          ))}
        </View>

        <GlowButton
          label={publishing ? t('coachCreateProfile.publishing') : t('coachCreateProfile.publish')}
          variant="accent"
          loading={publishing}
          disabled={publishing}
          onPress={onPublish}
          style={styles.publish}
          testID="coach-create-profile-publish"
        />
      </ScrollView>
    </View>
  )
}

function getStyles(theme: { regularFont?: string; mediumFont?: string; semiBoldFont?: string }) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: UI.bg,
    },
    scroll: { flex: 1 },
    scrollInner: {
      paddingHorizontal: 20,
      paddingTop: Platform.OS === 'ios' ? 8 : 12,
    },
    backBtn: {
      alignSelf: 'flex-start',
      marginBottom: 8,
      marginLeft: -4,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 28,
      lineHeight: 34,
      textAlign: 'center',
      marginBottom: 16,
    },
    progress: {
      marginBottom: 28,
    },
    previewRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 16,
      marginBottom: 28,
    },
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
    avatar: {
      width: '100%',
      height: '100%',
    },
    previewText: {
      flex: 1,
      minWidth: 0,
      gap: 6,
      paddingTop: 2,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    name: {
      flexShrink: 1,
      color: '#FFFFFF',
      fontSize: 22,
      lineHeight: 28,
    },
    proPill: {
      height: 26,
      borderRadius: 999,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0px 0px 16px 0px #35C7FF inset, 0px 0px 15px 0px #0015D4',
    },
    proPillPro: {
      paddingHorizontal: 10,
      minWidth: 48,
    },
    proPillText: {
      zIndex: 1,
      color: '#FFFFFF',
      fontSize: 11,
      letterSpacing: 1.1,
    },
    subtitle: {
      color: '#86A7D2',
      fontSize: 14,
      lineHeight: 18,
    },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 2,
    },
    locationIcon: {
      width: 16,
      height: 16,
    },
    locationText: {
      flexShrink: 1,
      color: '#86A7D2',
      fontSize: 14,
      lineHeight: 18,
    },
    ratingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 4,
    },
    star: {
      width: 16,
      height: 16,
    },
    ratingText: {
      marginLeft: 6,
      color: '#86A7D2',
      fontSize: 13,
      lineHeight: 16,
    },
    checklist: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      boxShadow: '0px 0px 30px 0px #0048FF80 inset',
      paddingVertical: 4,
      marginBottom: 28,
      overflow: 'hidden',
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      minHeight: 56,
    },
    checkIcon: {
      width: 28,
      height: 28,
    },
    checkLabel: {
      flex: 1,
      color: '#FFFFFF',
      fontSize: 15,
      lineHeight: 20,
    },
    checkTick: {
      width: 22,
      height: 22,
    },
    publish: {
      alignSelf: 'stretch',
      marginTop: 4,
    },
  })
}
