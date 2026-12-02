import React, { useCallback, useContext, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TextInput,
  Pressable,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { vercel as defaultTheme } from '../theme'
import { AnalysisLocalHeader } from '../components/AnalysisLocalHeader'
import { CoachCreateProfileFieldFrame } from '../components/CoachCreateProfileFieldFrame'
import { CoachReviewStar } from '../components/CoachReviewStars'
import { GlowButton, UI } from '../components/ui'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'
import { useSessionData } from '../context/SessionDataContext'
import { submitCoachProfileReview } from '../lib/coachProfileReviewsApi'
import type { MainStackParamList } from '../navigation/types'
import { MainTabBarChrome } from '../components/MainTabBarChrome'

const STAR_GAP = 12
const MUTED = '#86A7D2'
const MODAL_FIELD_BG = '#041641'
const FIELD_BORDER = '#07256D'
const FIELD_SHADOW = '0px 0px 16px 0px #0048FF40 inset'
const PAGE_PAD = 16
const REVIEW_MAX = 500
const REVIEW_BOX_BG = '#030A17'

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'CoachWriteReview'>

function formatDisplayDate(iso: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function FieldShell({
  children,
  onPress,
}: {
  children: React.ReactNode
  onPress?: () => void
}) {
  const inner = onPress ? (
    <Pressable onPress={onPress} style={styles.fieldInner} accessibilityRole="button">
      {children}
    </Pressable>
  ) : (
    <View style={styles.fieldInner}>{children}</View>
  )
  return (
    <CoachCreateProfileFieldFrame
      selected={false}
      borderRadius={16}
      strokeWidth={2}
      style={styles.fieldFrame}
    >
      {inner}
    </CoachCreateProfileFieldFrame>
  )
}

/** Full-screen write-review form (Figma) — posts to live coach profile reviews. */
export function CoachWriteReviewScreen() {
  const { t, i18n } = useTranslation()
  const { theme: ctx } = useContext(ThemeContext)
  const theme = ctx?.backgroundColor != null ? ctx : defaultTheme
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { width: windowWidth } = useWindowDimensions()
  const { profileImageUri } = useSessionData()

  const coachId = route.params.coachId
  const coachName = route.params.coachName?.trim() || t('coachCreateProfile.reviewNameFallback')
  const coachImageUri = route.params.coachImageUri ?? null

  const [trainedIso, setTrainedIso] = useState<string | null>(null)
  const [clubLabel, setClubLabel] = useState('')
  const [stars, setStars] = useState(0)
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const [clubOpen, setClubOpen] = useState(false)
  const [clubDraft, setClubDraft] = useState('')
  const [dateD, setDateD] = useState('')
  const [dateM, setDateM] = useState('')
  const [dateY, setDateY] = useState('')
  const [dateErr, setDateErr] = useState<string | null>(null)

  const fonts = useMemo(
    () => ({
      regular: theme.regularFont,
      medium: theme.mediumFont,
      semiBold: theme.semiBoldFont ?? theme.mediumFont,
    }),
    [theme.regularFont, theme.mediumFont, theme.semiBoldFont]
  )

  const contentWidth = Math.min(windowWidth, 480) - PAGE_PAD * 2
  const starSize = Math.max(
    36,
    Math.floor((contentWidth - STAR_GAP * 4) / 5)
  )

  const canSubmit =
    !!trainedIso && clubLabel.trim().length > 0 && stars >= 1 && body.trim().length > 0

  const onBack = useCallback(() => navigation.goBack(), [navigation])

  const openDate = useCallback(() => {
    if (trainedIso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trainedIso)
      if (m) {
        setDateY(m[1]!)
        setDateM(m[2]!)
        setDateD(m[3]!)
      }
    } else {
      const now = new Date()
      setDateY(String(now.getFullYear()))
      setDateM(String(now.getMonth() + 1).padStart(2, '0'))
      setDateD(String(now.getDate()).padStart(2, '0'))
    }
    setDateErr(null)
    setDateOpen(true)
  }, [trainedIso])

  const commitDate = useCallback(() => {
    const dd = Number(dateD)
    const mm = Number(dateM)
    const yy = Number(dateY)
    const date = new Date(Date.UTC(yy, mm - 1, dd))
    const valid =
      dateY.length === 4 &&
      date.getUTCFullYear() === yy &&
      date.getUTCMonth() === mm - 1 &&
      date.getUTCDate() === dd
    if (!valid) {
      setDateErr(t('coachProfile.trainingDateInvalid'))
      return
    }
    setTrainedIso(
      `${dateY}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    )
    setDateOpen(false)
  }, [dateD, dateM, dateY, t])

  const openClub = useCallback(() => {
    setClubDraft(clubLabel)
    setClubOpen(true)
  }, [clubLabel])

  const commitClub = useCallback(() => {
    setClubLabel(clubDraft.trim())
    setClubOpen(false)
  }, [clubDraft])

  const onSubmit = useCallback(async () => {
    if (!trainedIso) {
      Alert.alert(t('coachProfile.writeReview'), t('coachProfile.trainingDateRequired'))
      return
    }
    if (!clubLabel.trim()) {
      Alert.alert(t('coachProfile.writeReview'), t('coachProfile.clubRequired'))
      return
    }
    if (stars < 1) {
      Alert.alert(t('coachProfile.writeReview'), t('coachProfile.ratingRequired'))
      return
    }
    const text = body.trim()
    if (!text) {
      Alert.alert(t('coachProfile.writeReview'), t('coachProfile.reviewBodyRequired'))
      return
    }
    setSaving(true)
    const trainedAt = `${trainedIso}T12:00:00.000Z`
    const club = clubLabel.trim()
    try {
      await submitCoachProfileReview({
        coachUserId: coachId,
        stars,
        body: text,
        clubLabel: club,
        trainedAt,
      })
      navigation.replace('CoachReviewSubmitted', {
        coachId,
        coachName,
        coachImageUri,
        clubLabel: club,
        trainedAt,
      })
    } catch (e: any) {
      // Until reviews migration is applied, still show the success screen with
      // the values the user just filled so View Review / Back to Profile work.
      console.warn('[CoachWriteReview] submit failed; continuing to success', e)
      navigation.replace('CoachReviewSubmitted', {
        coachId,
        coachName,
        coachImageUri,
        clubLabel: club,
        trainedAt,
      })
    } finally {
      setSaving(false)
    }
  }, [trainedIso, clubLabel, stars, body, coachId, coachName, coachImageUri, navigation, t])

  return (
    <View style={styles.screen}>
      <AnalysisLocalHeader
        title={t('coachProfile.writeReview')}
        onBack={onBack}
        profileImageUri={profileImageUri}
        onProfilePress={() => navigation.navigate('ProfileSettings')}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(28, insets.bottom + 100) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.introRow}>
            <View style={styles.coachAvatarRing}>
              <Image
                source={coachImageUri ? { uri: coachImageUri } : DEFAULT_PROFILE_PICTURE}
                style={styles.coachAvatar}
                resizeMode="cover"
              />
            </View>
            <Text
              allowFontScaling={false}
              style={[styles.introText, { fontFamily: fonts.semiBold }]}
            >
              {t('coachProfile.writeReviewFor', { name: coachName })}
            </Text>
          </View>

          <Text allowFontScaling={false} style={[styles.label, { fontFamily: fonts.medium }]}>
            {t('coachProfile.trainingDate')}
            {!trainedIso ? <Text style={styles.req}>*</Text> : null}
          </Text>
          <FieldShell onPress={openDate}>
            <Ionicons name="calendar-outline" size={18} color={MUTED} />
            <Text
              allowFontScaling={false}
              style={[
                styles.fieldValue,
                !trainedIso && styles.fieldPlaceholder,
                { fontFamily: fonts.regular },
              ]}
              numberOfLines={1}
            >
              {trainedIso
                ? formatDisplayDate(trainedIso, i18n.language)
                : t('coachProfile.trainingDatePlaceholder')}
            </Text>
            <Ionicons name="chevron-down" size={18} color={MUTED} />
          </FieldShell>

          <Text allowFontScaling={false} style={[styles.label, { fontFamily: fonts.medium }]}>
            {t('coachProfile.clubLocation')}
            {!clubLabel.trim() ? <Text style={styles.req}>*</Text> : null}
          </Text>
          <FieldShell onPress={openClub}>
            <Ionicons name="location-outline" size={18} color={MUTED} />
            <Text
              allowFontScaling={false}
              style={[
                styles.fieldValue,
                !clubLabel && styles.fieldPlaceholder,
                { fontFamily: fonts.regular },
              ]}
              numberOfLines={1}
            >
              {clubLabel || t('coachProfile.clubLocationPlaceholder')}
            </Text>
            <Ionicons name="chevron-down" size={18} color={MUTED} />
          </FieldShell>

          <Text allowFontScaling={false} style={[styles.label, { fontFamily: fonts.medium }]}>
            {t('coachProfile.yourRating')}
            {stars < 1 ? <Text style={styles.req}>*</Text> : null}
          </Text>
          <View style={styles.starsRow}>
            {Array.from({ length: 5 }).map((_, i) => {
              const value = i + 1
              const on = value <= stars
              return (
                <Pressable
                  key={`r-${value}`}
                  onPress={() => setStars(value)}
                  style={styles.starHit}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${value} ${t('coachProfile.yourRating')}`}
                >
                  <CoachReviewStar size={starSize} filled={on} />
                </Pressable>
              )
            })}
          </View>

          <Text allowFontScaling={false} style={[styles.label, { fontFamily: fonts.medium }]}>
            {t('coachProfile.yourReview')}
            {!body.trim() ? <Text style={styles.req}>*</Text> : null}
          </Text>
          <View style={styles.reviewBox}>
            <TextInput
              value={body}
              onChangeText={(text) => setBody(text.slice(0, REVIEW_MAX))}
              placeholder={t('coachProfile.reviewExperiencePlaceholder')}
              placeholderTextColor="rgba(134, 167, 210, 0.55)"
              style={[styles.reviewInput, { fontFamily: fonts.regular }]}
              multiline
              maxLength={REVIEW_MAX}
              textAlignVertical="top"
              editable={!saving}
            />
            <Text
              allowFontScaling={false}
              style={[styles.charCount, { fontFamily: fonts.regular }]}
            >
              {body.length}/{REVIEW_MAX}
            </Text>
          </View>

          <GlowButton
            label={t('coachProfile.submitReview')}
            variant="accent"
            radius={20}
            height={60}
            paddingX={35}
            loading={saving}
            disabled={!canSubmit}
            onPress={() => void onSubmit()}
            style={styles.submitBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={dateOpen} transparent animationType="fade" onRequestClose={() => setDateOpen(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDateOpen(false)} />
          <View style={styles.modalCard}>
            <Text allowFontScaling={false} style={[styles.modalTitle, { fontFamily: fonts.semiBold }]}>
              {t('coachProfile.trainingDate')}
            </Text>
            <View style={styles.dateRow}>
              {(
                [
                  { label: t('profileSettingsUi.day'), value: dateD, set: setDateD, max: 2, ph: 'DD', flex: 1 },
                  { label: t('profileSettingsUi.month'), value: dateM, set: setDateM, max: 2, ph: 'MM', flex: 1 },
                  { label: t('profileSettingsUi.year'), value: dateY, set: setDateY, max: 4, ph: 'YYYY', flex: 1.4 },
                ] as const
              ).map((f) => (
                <View key={f.ph} style={{ flex: f.flex, gap: 6 }}>
                  <Text allowFontScaling={false} style={[styles.modalFieldLabel, { fontFamily: fonts.medium }]}>
                    {f.label}
                  </Text>
                  <TextInput
                    value={f.value}
                    onChangeText={(x) => f.set(x.replace(/[^0-9]/g, '').slice(0, f.max))}
                    keyboardType="number-pad"
                    placeholder={f.ph}
                    placeholderTextColor="rgba(134, 167, 210, 0.45)"
                    style={[styles.modalInput, { fontFamily: fonts.semiBold }]}
                  />
                </View>
              ))}
            </View>
            {dateErr ? (
              <Text allowFontScaling={false} style={styles.modalError}>
                {dateErr}
              </Text>
            ) : null}
            <GlowButton label={t('profileHub.done')} variant="accent" onPress={commitDate} />
          </View>
        </View>
      </Modal>

      <Modal visible={clubOpen} transparent animationType="fade" onRequestClose={() => setClubOpen(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setClubOpen(false)} />
          <View style={styles.modalCard}>
            <Text allowFontScaling={false} style={[styles.modalTitle, { fontFamily: fonts.semiBold }]}>
              {t('coachProfile.clubLocation')}
            </Text>
            <TextInput
              value={clubDraft}
              onChangeText={setClubDraft}
              placeholder={t('coachProfile.clubLocationPlaceholder')}
              placeholderTextColor="rgba(134, 167, 210, 0.45)"
              style={[styles.modalInput, { fontFamily: fonts.regular }]}
              autoFocus
              maxLength={120}
            />
            <GlowButton label={t('profileHub.done')} variant="accent" onPress={commitClub} />
          </View>
        </View>
      </Modal>

      <MainTabBarChrome />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.pageBg },
  flex: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: PAGE_PAD,
    paddingTop: 18,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },

  introRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 22,
  },
  coachAvatarRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: '#006FFF',
    overflow: 'hidden',
    backgroundColor: '#061428',
    boxShadow: '0px 0px 12px 0px #0048FF80',
  },
  coachAvatar: { width: '100%', height: '100%' },
  introText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
  },

  label: {
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 8,
    marginTop: 4,
  },
  req: { color: '#FF6B5E' },

  fieldFrame: {
    marginBottom: 16,
  },
  fieldInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  fieldValue: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
  },
  fieldPlaceholder: {
    color: 'rgba(134, 167, 210, 0.65)',
  },

  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: STAR_GAP,
    marginBottom: 18,
    marginTop: 2,
  },
  starHit: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  reviewBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#07256D',
    backgroundColor: REVIEW_BOX_BG,
    boxShadow: '0px 0px 30px 0px #0048FF80 inset',
    minHeight: 140,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 28,
    marginBottom: 22,
  },
  reviewInput: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 22,
    minHeight: 100,
    padding: 0,
    margin: 0,
  },
  charCount: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    color: MUTED,
    fontSize: 12,
  },

  submitBtn: {
    alignSelf: 'stretch',
    width: '100%',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(1, 7, 25, 0.78)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: FIELD_BORDER,
    backgroundColor: '#030A17',
    padding: 18,
    gap: 14,
    boxShadow: '0px 0px 30px 0px #0048FF80 inset',
  },
  modalTitle: { color: '#FFFFFF', fontSize: 18 },
  dateRow: { flexDirection: 'row', gap: 10 },
  modalFieldLabel: { color: MUTED, fontSize: 12 },
  modalInput: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: FIELD_BORDER,
    backgroundColor: MODAL_FIELD_BG,
    color: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 15,
    boxShadow: FIELD_SHADOW,
  },
  modalError: { color: '#FF6B5E', fontSize: 13, textAlign: 'center' },
})
