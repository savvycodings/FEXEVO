import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, TextInput, Pressable, Image, Platform } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, UI } from '../components/ui'
import { CoachCreateProfileProgress } from '../components/CoachCreateProfileProgress'
import { CoachCreateProfilePickModal } from '../components/CoachCreateProfilePickModal'
import {
  COACH_CERTIFICATION_KEYS,
  COACH_EXPERIENCE_KEYS,
  certificationDisplayLabel,
  certificationI18nKey,
  experienceI18nKey,
  type CoachExperienceKey,
} from '../lib/coachCreateProfileCatalog'
import {
  COACH_SPECIALTY_KEYS,
  MAX_COACH_SPECIALTIES,
  specialtyI18nKey,
  type CoachSpecialtyKey,
} from '../lib/coachSpecialties'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_EXPERIENCE = require('../../assets/coachs/create-profile/icon-experience.png')
const ICON_SPECIALTIES = require('../../assets/coachs/create-profile/icon-specialties.png')
const ICON_CERTIFICATIONS = require('../../assets/coachs/create-profile/icon-certifications.png')

const ABOUT_MAX = 200

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileAbout'>
type PickKind = 'experience' | 'specialties' | 'certifications' | null

/** Coach create-profile step 2 / 5 — About & Experience. */
export function CoachCreateProfileAboutScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])

  const [about, setAbout] = useState('')
  const [experience, setExperience] = useState<CoachExperienceKey | null>(null)
  const [specialties, setSpecialties] = useState<CoachSpecialtyKey[]>([])
  const [certifications, setCertifications] = useState<string[]>([])
  const [pick, setPick] = useState<PickKind>(null)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled) return
      const a = draft?.about
      if (a) {
        if (a.about != null) setAbout(a.about)
        if (a.experience) setExperience(a.experience as CoachExperienceKey)
        if (a.specialties?.length) setSpecialties(a.specialties as CoachSpecialtyKey[])
        if (a.certifications?.length) {
          setCertifications(a.certifications.filter((c): c is string => typeof c === 'string' && c.trim().length > 0))
        }
      }
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(async () => {
    await saveCoachCreateProfileDraft({
      about: {
        about: about.trim(),
        experience,
        specialties,
        certifications,
      },
    })
  }, [about, certifications, experience, specialties])

  const dirty =
    about.trim().length > 0 ||
    experience != null ||
    specialties.length > 0 ||
    certifications.length > 0

  useCoachCreateProfileLeaveGuard({ dirty: hydrated && dirty, onSaveDraft: saveDraft })

  const experienceOptions = useMemo(
    () =>
      COACH_EXPERIENCE_KEYS.map((key) => ({
        key,
        label: t(experienceI18nKey(key)),
      })),
    [t],
  )
  const specialtyOptions = useMemo(
    () =>
      COACH_SPECIALTY_KEYS.map((key) => ({
        key,
        label: t(specialtyI18nKey(key)),
      })),
    [t],
  )
  const certificationOptions = useMemo(
    () =>
      COACH_CERTIFICATION_KEYS.map((key) => ({
        key,
        label: t(certificationI18nKey(key)),
      })),
    [t],
  )

  const experienceSummary = experience ? t(experienceI18nKey(experience)) : t('coachCreateProfile.experienceHint')
  const specialtiesSummary =
    specialties.length > 0
      ? specialties.map((k) => t(specialtyI18nKey(k))).join(', ')
      : t('coachCreateProfile.specialtiesHint')
  const certificationsSummary =
    certifications.length > 0
      ? certifications.map((k) => certificationDisplayLabel(k, t)).join(', ')
      : t('coachCreateProfile.certificationsHint')

  const canContinue =
    about.trim().length > 0 && experience != null && specialties.length > 0

  const onContinue = useCallback(() => {
    void saveDraft().then(() => navigation.navigate('CoachCreateProfileMedia'))
  }, [navigation, saveDraft])

  const pickTitle =
    pick === 'experience'
      ? t('coachCreateProfile.experience')
      : pick === 'specialties'
        ? t('coachCreateProfile.specialties')
        : pick === 'certifications'
          ? t('coachCreateProfile.certifications')
          : ''

  const pickOptions =
    pick === 'experience'
      ? experienceOptions
      : pick === 'specialties'
        ? specialtyOptions
        : pick === 'certifications'
          ? certificationOptions
          : []

  const pickSelected =
    pick === 'experience'
      ? experience
        ? [experience]
        : []
      : pick === 'specialties'
        ? specialties
        : pick === 'certifications'
          ? certifications
          : []

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollInner, { paddingBottom: Math.max(28, insets.bottom + 24) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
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
          {t('coachCreateProfile.aboutExperience')}
        </Text>

        <CoachCreateProfileProgress step={2} style={styles.progress} />

        <Text
          allowFontScaling={false}
          style={[styles.sectionLabel, { fontFamily: theme.mediumFont }]}
        >
          {t('coachCreateProfile.aboutYou')}
        </Text>

        <View style={styles.tile}>
          <View style={styles.aboutInner}>
            <TextInput
              allowFontScaling={false}
              value={about}
              onChangeText={(v) => setAbout(v.slice(0, ABOUT_MAX))}
              placeholder={t('coachCreateProfile.aboutPlaceholder')}
              placeholderTextColor="#86A7D2"
              multiline
              textAlignVertical="top"
              style={[styles.aboutInput, { fontFamily: theme.regularFont }]}
              maxLength={ABOUT_MAX}
              testID="coach-create-profile-about"
            />
            <Text allowFontScaling={false} style={styles.counter}>
              {about.length}/{ABOUT_MAX}
            </Text>
          </View>
        </View>

        <View style={styles.rows}>
          <SelectRow
            icon={ICON_EXPERIENCE}
            title={t('coachCreateProfile.experience')}
            subtitle={experienceSummary}
            placeholder={!experience}
            onPress={() => setPick('experience')}
            theme={theme}
          />
          <SelectRow
            icon={ICON_SPECIALTIES}
            title={t('coachCreateProfile.specialties')}
            subtitle={specialtiesSummary}
            placeholder={specialties.length === 0}
            onPress={() => setPick('specialties')}
            theme={theme}
          />
          <SelectRow
            icon={ICON_CERTIFICATIONS}
            title={t('coachCreateProfile.certifications')}
            subtitle={certificationsSummary}
            placeholder={certifications.length === 0}
            onPress={() => setPick('certifications')}
            theme={theme}
          />
        </View>

        <GlowButton
          label={t('coachCreateProfile.continue')}
          variant="accent"
          onPress={onContinue}
          disabled={!canContinue}
          style={styles.continue}
          testID="coach-create-profile-about-continue"
        />
      </KeyboardAwareScrollView>

      <CoachCreateProfilePickModal
        visible={pick != null}
        title={pickTitle}
        options={pickOptions}
        selected={pickSelected}
        multiple={pick !== 'experience'}
        max={pick === 'specialties' ? MAX_COACH_SPECIALTIES : undefined}
        allowOther={pick === 'certifications'}
        hint={
          pick === 'specialties'
            ? t('coachCreateProfile.specialtiesPickHint', { max: MAX_COACH_SPECIALTIES })
            : pick === 'certifications'
              ? t('coachCreateProfile.certificationsPickHint')
              : undefined
        }
        onChange={(next) => {
          if (pick === 'experience') {
            setExperience((next[0] as CoachExperienceKey | undefined) ?? null)
          } else if (pick === 'specialties') {
            setSpecialties(next as CoachSpecialtyKey[])
          } else if (pick === 'certifications') {
            setCertifications(next)
          }
        }}
        onClose={() => setPick(null)}
      />
    </View>
  )
}

function SelectRow({
  icon,
  title,
  subtitle,
  placeholder,
  onPress,
  theme,
}: {
  icon: number
  title: string
  subtitle: string
  placeholder: boolean
  onPress: () => void
  theme: { mediumFont?: string; regularFont?: string }
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={rowStyles.tile}
    >
      <View style={rowStyles.row}>
        {/* Fixed slot so the title/subtitle column does not shift when the glyph scales up. */}
        <View style={rowStyles.iconSlot}>
          <Image source={icon} style={rowStyles.icon} resizeMode="contain" />
        </View>
        <View style={rowStyles.textCol}>
          <Text
            allowFontScaling={false}
            style={[rowStyles.title, { fontFamily: theme.mediumFont }]}
          >
            {title}
          </Text>
          <Text
            allowFontScaling={false}
            numberOfLines={2}
            style={[
              rowStyles.subtitle,
              placeholder && rowStyles.subtitlePlaceholder,
              { fontFamily: theme.regularFont },
            ]}
          >
            {subtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#86A7D2" />
      </View>
    </Pressable>
  )
}

/** About page tiles: `#030A17` + `1px #07256D` + inset `#0048FF80`. */
const ABOUT_TILE = {
  backgroundColor: '#030A17',
  borderWidth: 1,
  borderColor: '#07256D',
  borderRadius: 20,
  boxShadow: '0px 0px 30px 0px #0048FF80 inset',
} as const

const rowStyles = StyleSheet.create({
  tile: {
    ...ABOUT_TILE,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  iconSlot: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  icon: { width: 34, height: 34 },
  textCol: { flex: 1, gap: 2 },
  title: { color: '#FFFFFF', fontSize: 15, lineHeight: 19 },
  subtitle: { color: '#86A7D2', fontSize: 12, lineHeight: 16 },
  subtitlePlaceholder: { color: 'rgba(134, 167, 210, 0.7)' },
})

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
      alignItems: 'stretch',
    },
    backBtn: {
      alignSelf: 'flex-start',
      marginBottom: 4,
      marginLeft: -4,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 26,
      lineHeight: 32,
      textAlign: 'center',
      marginBottom: 14,
    },
    progress: {
      marginBottom: 18,
    },
    sectionLabel: {
      color: '#FFFFFF',
      fontSize: 16,
      lineHeight: 20,
      marginBottom: 10,
    },
    tile: {
      ...ABOUT_TILE,
      marginBottom: 14,
    },
    aboutInner: {
      position: 'relative',
    },
    aboutInput: {
      minHeight: 168,
      paddingHorizontal: 15,
      paddingTop: Platform.OS === 'ios' ? 14 : 12,
      paddingBottom: 28,
      color: '#FFFFFF',
      fontSize: 14,
      lineHeight: 20,
    },
    counter: {
      position: 'absolute',
      right: 14,
      bottom: 10,
      color: 'rgba(134, 167, 210, 0.75)',
      fontSize: 11,
    },
    rows: {
      gap: 12,
      marginBottom: 28,
    },
    continue: {
      alignSelf: 'stretch',
    },
  })
}
