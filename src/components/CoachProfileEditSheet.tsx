import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  Switch,
  Keyboard,
} from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton } from './ui'
import {
  COACH_CERTIFICATION_KEYS,
  COACH_EXPERIENCE_KEYS,
  certificationI18nKey,
  experienceI18nKey,
  type CoachExperienceKey,
} from '../lib/coachCreateProfileCatalog'
import {
  COACH_SPECIALTY_KEYS,
  MAX_COACH_SPECIALTIES,
  sortSpecialties,
  specialtyI18nKey,
  type CoachSpecialtyKey,
} from '../lib/coachSpecialties'

const CERT_KEY_SET = new Set<string>(COACH_CERTIFICATION_KEYS)

export type CoachProfileEditSection =
  | 'about'
  | 'experience'
  | 'specialties'
  | 'certifications'
  | 'location'

export type CoachProfileEditValues = {
  about: string
  experience: CoachExperienceKey | null
  specialties: CoachSpecialtyKey[]
  /** Catalog keys and/or free-text “Other” labels. */
  certifications: string[]
  location: string
  availableOnline: boolean
}

type Props = {
  section: CoachProfileEditSection | null
  initial: CoachProfileEditValues
  onClose: () => void
  onSave: (section: CoachProfileEditSection, values: CoachProfileEditValues) => Promise<void>
}

/** Bottom-sheet editor for one completed-profile tile — no create-profile wizard. */
export function CoachProfileEditSheet({ section, initial, onClose, onSave }: Props) {
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])
  const open = section != null
  const activeSectionRef = useRef<CoachProfileEditSection | null>(null)
  const initialRef = useRef(initial)
  initialRef.current = initial

  const [about, setAbout] = useState(initial.about)
  const [experience, setExperience] = useState<CoachExperienceKey | null>(initial.experience)
  const [specialties, setSpecialties] = useState<CoachSpecialtyKey[]>(initial.specialties)
  const [certifications, setCertifications] = useState<string[]>(initial.certifications)
  const [location, setLocation] = useState(initial.location)
  const [availableOnline, setAvailableOnline] = useState(initial.availableOnline)
  const [saving, setSaving] = useState(false)
  const [addingOther, setAddingOther] = useState(false)
  const [otherText, setOtherText] = useState('')

  // Hydrate only when opening a section — not when parent recreates `initial` (that caused keyboard lag).
  useEffect(() => {
    if (!section) {
      activeSectionRef.current = null
      return
    }
    if (activeSectionRef.current === section) return
    activeSectionRef.current = section
    const next = initialRef.current
    setAbout(next.about)
    setExperience(next.experience)
    setSpecialties(next.specialties)
    setCertifications(next.certifications)
    setLocation(next.location)
    setAvailableOnline(next.availableOnline)
    setSaving(false)
    setAddingOther(false)
    setOtherText('')
  }, [section])

  const title = useMemo(() => {
    switch (section) {
      case 'about':
        return t('coachProfile.aboutSection')
      case 'experience':
        return t('coachCreateProfile.experience')
      case 'specialties':
        return t('coachSpecialties.cardTitle')
      case 'certifications':
        return t('coachCreateProfile.certifications')
      case 'location':
        return t('coachCreateProfile.location')
      default:
        return ''
    }
  }, [section, t])

  const customCerts = certifications.filter((c) => !CERT_KEY_SET.has(c))

  async function handleSave() {
    if (!section || saving) return
    Keyboard.dismiss()
    setSaving(true)
    try {
      await onSave(section, {
        about: about.trim(),
        experience,
        specialties: sortSpecialties(specialties),
        certifications,
        location: location.trim(),
        availableOnline,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  function toggleSpecialty(key: CoachSpecialtyKey) {
    setSpecialties((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key)
      if (prev.length >= MAX_COACH_SPECIALTIES) return prev
      return sortSpecialties([...prev, key])
    })
  }

  function toggleCert(key: string) {
    setCertifications((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  function commitOther() {
    const label = otherText.trim()
    if (!label) return
    Keyboard.dismiss()
    setCertifications((prev) => (prev.includes(label) ? prev : [...prev, label]))
    setOtherText('')
    setAddingOther(false)
  }

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior="padding">
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={[styles.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}>
              {title}
            </Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
              <Ionicons name="close" size={24} color="#86A7D2" />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyInner}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
          >
            {section === 'about' ? (
              <TextInput
                value={about}
                onChangeText={setAbout}
                placeholder={t('coachProfile.editAboutPlaceholder')}
                placeholderTextColor="#4E6B94"
                multiline
                textAlignVertical="top"
                style={[styles.input, styles.inputMultiline, { fontFamily: theme.regularFont }]}
                autoFocus
              />
            ) : null}

            {section === 'experience' ? (
              <View style={styles.optionList}>
                {COACH_EXPERIENCE_KEYS.map((key) => {
                  const on = experience === key
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setExperience(key)}
                      style={[styles.optionRow, on && styles.optionRowOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.optionText, on && styles.optionTextOn]}>
                        {t(experienceI18nKey(key))}
                      </Text>
                      {on ? <Ionicons name="checkmark-circle" size={20} color="#00B8FF" /> : null}
                    </Pressable>
                  )
                })}
              </View>
            ) : null}

            {section === 'specialties' ? (
              <>
                <Text style={styles.hint}>
                  {t('coachSpecialties.pickHint')} ({specialties.length}/{MAX_COACH_SPECIALTIES})
                </Text>
                <View style={styles.chips}>
                  {COACH_SPECIALTY_KEYS.map((key) => {
                    const on = specialties.includes(key)
                    const disabled = !on && specialties.length >= MAX_COACH_SPECIALTIES
                    return (
                      <Pressable
                        key={key}
                        onPress={() => toggleSpecialty(key)}
                        disabled={disabled}
                        style={[styles.chip, on && styles.chipOn, disabled && styles.chipDisabled]}
                      >
                        {on ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>
                          {t(specialtyI18nKey(key))}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              </>
            ) : null}

            {section === 'certifications' ? (
              addingOther ? (
                <View style={styles.otherBlock}>
                  <Text style={styles.hint}>{t('coachCreateProfile.certificationOtherPrompt')}</Text>
                  <TextInput
                    value={otherText}
                    onChangeText={setOtherText}
                    placeholder={t('coachCreateProfile.certificationOtherPlaceholder')}
                    placeholderTextColor="#4E6B94"
                    style={[styles.input, { fontFamily: theme.regularFont }]}
                    autoFocus
                    returnKeyType="done"
                    blurOnSubmit
                    onSubmitEditing={commitOther}
                  />
                  <GlowButton
                    label={t('coachCreateProfile.done')}
                    variant="accent"
                    onPress={commitOther}
                    disabled={otherText.trim().length === 0}
                  />
                </View>
              ) : (
                <View style={styles.chips}>
                  {COACH_CERTIFICATION_KEYS.map((key) => {
                    const on = certifications.includes(key)
                    return (
                      <Pressable
                        key={key}
                        onPress={() => toggleCert(key)}
                        style={[styles.chip, on && styles.chipOn]}
                      >
                        {on ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>
                          {t(certificationI18nKey(key))}
                        </Text>
                      </Pressable>
                    )
                  })}
                  {customCerts.map((label) => (
                    <Pressable
                      key={`custom-${label}`}
                      onPress={() => toggleCert(label)}
                      style={[styles.chip, styles.chipOn]}
                    >
                      <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                      <Text style={[styles.chipText, styles.chipTextOn]}>{label}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setAddingOther(true)}
                    style={styles.chip}
                    accessibilityRole="button"
                  >
                    <Ionicons name="add" size={14} color="#86A7D2" />
                    <Text style={styles.chipText}>{t('coachCreateProfile.certificationOther')}</Text>
                  </Pressable>
                </View>
              )
            ) : null}

            {section === 'location' ? (
              <>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  placeholder={t('coachProfile.editLocationPlaceholder')}
                  placeholderTextColor="#4E6B94"
                  style={[styles.input, { fontFamily: theme.regularFont }]}
                  autoFocus
                />
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>{t('coachCreateProfile.availableOnline')}</Text>
                  <Switch
                    value={availableOnline}
                    onValueChange={setAvailableOnline}
                    trackColor={{ false: '#07256D', true: '#0048FF' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </>
            ) : null}
          </ScrollView>

          {section === 'certifications' && addingOther ? null : (
            <GlowButton
              label={t('common.save')}
              variant="accent"
              onPress={() => void handleSave()}
              loading={saving}
              style={styles.save}
              testID="coach-profile-edit-save"
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function getStyles(theme: { regularFont?: string; mediumFont?: string; semiBoldFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
    sheet: {
      maxHeight: '88%',
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      paddingHorizontal: 18,
      paddingTop: 10,
      boxShadow: '0px 0px 30px 0px #0048FF66 inset',
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: '#07256D',
      marginBottom: 12,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    title: { color: '#FFFFFF', fontSize: 18, lineHeight: 24 },
    body: { flexGrow: 0, flexShrink: 1 },
    bodyInner: { paddingBottom: 12, gap: 12 },
    input: {
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#041641',
      color: '#FFFFFF',
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 15,
      boxShadow: '0px 0px 16px 0px #0048FF40 inset',
    },
    inputMultiline: { minHeight: 140 },
    hint: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 13,
      marginBottom: 4,
    },
    optionList: { gap: 8 },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#041641',
    },
    optionRowOn: {
      borderColor: '#00B8FF',
      boxShadow: '0px 0px 16px 0px #0048FF66 inset',
    },
    optionText: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 15,
    },
    optionTextOn: { color: '#FFFFFF' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#041641',
    },
    chipOn: {
      borderColor: '#00B8FF',
      backgroundColor: '#07256D',
    },
    chipDisabled: { opacity: 0.4 },
    chipText: {
      color: '#86A7D2',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 13,
    },
    chipTextOn: { color: '#FFFFFF' },
    otherBlock: { gap: 12 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    switchLabel: {
      color: '#FFFFFF',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 15,
    },
    save: { marginTop: 8, alignSelf: 'stretch' },
  })
}
