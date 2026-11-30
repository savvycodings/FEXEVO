import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, Image, Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, TextButton, UI } from '../components/ui'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import type { YouTabStackParamList } from '../navigation/types'

const AVATAR_SETUP = require('../../assets/coachs/create-profile/avatar-setup.png')
const ICON_BASIC = require('../../assets/coachs/create-profile/basic-info.png')
const ICON_ABOUT = require('../../assets/coachs/create-profile/about-experience.png')
const ICON_MEDIA = require('../../assets/coachs/create-profile/media.png')
const ICON_REVIEWS = require('../../assets/coachs/create-profile/reviews.png')
const ICON_AVAILABILITY = require('../../assets/coachs/create-profile/availability.png')

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileIntro'>

const CHECKLIST: { key: string; icon: number; labelKey: string }[] = [
  { key: 'basic', icon: ICON_BASIC, labelKey: 'coachCreateProfile.basicInfo' },
  { key: 'about', icon: ICON_ABOUT, labelKey: 'coachCreateProfile.aboutExperience' },
  { key: 'media', icon: ICON_MEDIA, labelKey: 'coachCreateProfile.media' },
  { key: 'reviews', icon: ICON_REVIEWS, labelKey: 'coachCreateProfile.reviews' },
  { key: 'availability', icon: ICON_AVAILABILITY, labelKey: 'coachCreateProfile.availability' },
]

/** First step of the coach profile setup flow (Figma create-profile intro). */
export function CoachCreateProfileIntroScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])
  const [hasDraft, setHasDraft] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled || !draft) return
      const dirty =
        !!draft.basic?.avatarUri ||
        !!draft.basic?.fullName?.trim() ||
        !!draft.about?.about?.trim() ||
        !!draft.about?.experience ||
        (draft.about?.specialties?.length ?? 0) > 0 ||
        (draft.media?.videos?.length ?? 0) > 0 ||
        (draft.media?.photos?.length ?? 0) > 0 ||
        Object.values(draft.availability?.slotsByDay ?? {}).some((s) => (s?.length ?? 0) > 0)
      setHasDraft(dirty)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(async () => {
    // Intro has no fields — keep existing draft as-is.
    const existing = await loadCoachCreateProfileDraft()
    if (existing) await saveCoachCreateProfileDraft({})
  }, [])

  useCoachCreateProfileLeaveGuard({ dirty: hasDraft, onSaveDraft: saveDraft })

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollInner, { paddingBottom: Math.max(28, insets.bottom + 24) }]}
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

        <Text allowFontScaling={false} style={[styles.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}>
          {t('coachCreateProfile.title')}
        </Text>
        <Text allowFontScaling={false} style={[styles.subtitle, { fontFamily: theme.regularFont }]}>
          {t('coachCreateProfile.subtitle')}
        </Text>

        <View style={styles.avatarWrap}>
          <Image source={AVATAR_SETUP} style={styles.avatar} resizeMode="contain" />
        </View>

        <GlowButton
          label={t('coachCreateProfile.getStarted')}
          variant="accent"
          onPress={() => navigation.navigate('CoachCreateProfileBasicInfo')}
          style={styles.getStarted}
          testID="coach-create-profile-get-started"
        />
        {/* TEMP: remove before ship — lets us walk the wizard without filling every step. */}
        <TextButton
          label={t('coachCreateProfile.skipDev')}
          onPress={() => navigation.navigate('CoachCreateProfileBasicInfo')}
          testID="coach-create-profile-intro-skip"
          style={styles.skip}
        />

        <View style={styles.checklist}>
          {CHECKLIST.map((item) => (
            <View key={item.key} style={styles.checkRow}>
              <Image source={item.icon} style={styles.checkIcon} resizeMode="contain" />
              <Text
                allowFontScaling={false}
                style={[styles.checkLabel, { fontFamily: theme.mediumFont }]}
              >
                {t(item.labelKey)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

function getStyles(theme: {
  backgroundColor?: string
  mediumFont?: string
  regularFont?: string
  semiBoldFont?: string
}) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.backgroundColor ?? UI.pageBg,
    },
    scroll: { flex: 1 },
    scrollInner: {
      paddingHorizontal: 20,
      paddingTop: 4,
      alignItems: 'center',
    },
    backBtn: {
      alignSelf: 'flex-start',
      marginBottom: 8,
      marginLeft: -4,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 26,
      lineHeight: 32,
      textAlign: 'center',
      marginBottom: 8,
    },
    subtitle: {
      color: 'rgba(255,255,255,0.88)',
      fontSize: 14,
      lineHeight: 19,
      textAlign: 'center',
      paddingHorizontal: 12,
      marginBottom: 14,
    },
    avatarWrap: {
      width: 210,
      height: 210,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    avatar: {
      width: 210,
      height: 210,
    },
    getStarted: {
      alignSelf: 'stretch',
      marginBottom: 6,
    },
    skip: {
      alignSelf: 'stretch',
      marginBottom: 18,
    },
    checklist: {
      alignSelf: 'stretch',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(0, 102, 255, 0.28)',
      backgroundColor: '#030B1E',
      paddingVertical: 8,
      paddingHorizontal: 14,
      // Match Progress › Category Breakdown card glow.
      boxShadow: '0px 0px 10px rgba(0, 102, 255, 0.25)',
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
    },
    checkIcon: {
      width: 26,
      height: 26,
    },
    checkLabel: {
      flex: 1,
      color: '#FFFFFF',
      fontSize: 14,
      lineHeight: 18,
    },
  })
}
