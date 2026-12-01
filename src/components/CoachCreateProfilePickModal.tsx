import React, { useContext, useEffect, useMemo, useState } from 'react'
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  Keyboard,
} from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, UI } from './ui'

export type CoachCreateProfilePickOption = {
  key: string
  label: string
}

type Props = {
  visible: boolean
  title: string
  options: readonly CoachCreateProfilePickOption[]
  /** Selected keys. For single-select, at most one. Custom “Other” values are free-text labels. */
  selected: readonly string[]
  onChange: (next: string[]) => void
  onClose: () => void
  /** When false, picking one option replaces the selection (Experience). */
  multiple?: boolean
  max?: number
  hint?: string
  /** Show an “Other” row that opens a text field to add custom entries (certifications). */
  allowOther?: boolean
}

/** Bottom-sheet multi/single picker for create-profile rows. */
export function CoachCreateProfilePickModal({
  visible,
  title,
  options,
  selected,
  onChange,
  onClose,
  multiple = true,
  max,
  hint,
  allowOther = false,
}: Props) {
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const styles = useMemo(() => getStyles(theme), [theme])
  const atMax = multiple && max != null && selected.length >= max

  const [addingOther, setAddingOther] = useState(false)
  const [otherText, setOtherText] = useState('')

  useEffect(() => {
    if (!visible) {
      setAddingOther(false)
      setOtherText('')
    }
  }, [visible])

  const catalogKeys = useMemo(() => new Set(options.map((o) => o.key)), [options])
  const customSelected = useMemo(
    () => selected.filter((k) => !catalogKeys.has(k)),
    [catalogKeys, selected],
  )

  function toggle(key: string) {
    if (!multiple) {
      onChange(selected[0] === key ? [] : [key])
      return
    }
    if (selected.includes(key)) {
      onChange(selected.filter((k) => k !== key))
      return
    }
    if (atMax) return
    onChange([...selected, key])
  }

  function commitOther() {
    const label = otherText.trim()
    if (!label) return
    Keyboard.dismiss()
    if (!selected.includes(label) && !atMax) {
      onChange([...selected, label])
    }
    setOtherText('')
    setAddingOther(false)
  }

  function removeCustom(label: string) {
    onChange(selected.filter((k) => k !== label))
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalRoot} behavior="padding">
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" />
        <View
          style={[
            styles.sheet,
            { maxHeight: height * 0.78, paddingBottom: Math.max(16, insets.bottom + 8) },
          ]}
        >
          <View style={styles.handle} />
          <Text
            allowFontScaling={false}
            style={[styles.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
          >
            {title}
          </Text>
          {hint ? (
            <Text allowFontScaling={false} style={[styles.hint, { fontFamily: theme.regularFont }]}>
              {hint}
            </Text>
          ) : null}

          {addingOther ? (
            <View style={styles.otherBlock}>
              <Text
                allowFontScaling={false}
                style={[styles.otherLabel, { fontFamily: theme.mediumFont }]}
              >
                {t('coachCreateProfile.certificationOtherPrompt')}
              </Text>
              <TextInput
                allowFontScaling={false}
                value={otherText}
                onChangeText={setOtherText}
                placeholder={t('coachCreateProfile.certificationOtherPlaceholder')}
                placeholderTextColor="#4E6B94"
                style={[styles.otherInput, { fontFamily: theme.regularFont }]}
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
                style={styles.otherDone}
                testID="coach-create-profile-other-done"
              />
            </View>
          ) : (
            <>
              <ScrollView
                style={styles.list}
                contentContainerStyle={styles.listInner}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {options.map((opt) => {
                  const on = selected.includes(opt.key)
                  const disabled = multiple && !on && atMax
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => toggle(opt.key)}
                      disabled={disabled}
                      style={[styles.row, on && styles.rowOn, disabled && styles.rowDisabled]}
                      accessibilityRole={multiple ? 'checkbox' : 'radio'}
                      accessibilityState={{ checked: on, disabled }}
                    >
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.rowLabel,
                          on && styles.rowLabelOn,
                          { fontFamily: theme.mediumFont },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {on ? (
                        <Ionicons name="checkmark-circle" size={22} color="#00B8FF" />
                      ) : (
                        <View style={styles.radioOff} />
                      )}
                    </Pressable>
                  )
                })}

                {customSelected.map((label) => (
                  <Pressable
                    key={`custom-${label}`}
                    onPress={() => removeCustom(label)}
                    style={[styles.row, styles.rowOn]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: true }}
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.rowLabel, styles.rowLabelOn, { fontFamily: theme.mediumFont }]}
                    >
                      {label}
                    </Text>
                    <Ionicons name="checkmark-circle" size={22} color="#00B8FF" />
                  </Pressable>
                ))}

                {allowOther ? (
                  <Pressable
                    onPress={() => {
                      if (atMax) return
                      setAddingOther(true)
                    }}
                    disabled={atMax}
                    style={[styles.row, atMax && styles.rowDisabled]}
                    accessibilityRole="button"
                    accessibilityLabel={t('coachCreateProfile.certificationOther')}
                    testID="coach-create-profile-cert-other"
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.rowLabel, { fontFamily: theme.mediumFont }]}
                    >
                      {t('coachCreateProfile.certificationOther')}
                    </Text>
                    <Ionicons name="add-circle-outline" size={22} color="#86A7D2" />
                  </Pressable>
                ) : null}
              </ScrollView>

              <GlowButton
                label={t('coachCreateProfile.done')}
                variant="accent"
                onPress={onClose}
                style={styles.done}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function getStyles(theme: {
  backgroundColor?: string
  mediumFont?: string
  regularFont?: string
  semiBoldFont?: string
}) {
  return StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.55)',
    },
    sheet: {
      backgroundColor: theme.backgroundColor ?? UI.pageBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 10,
      borderTopWidth: 1,
      borderColor: 'rgba(0, 102, 255, 0.35)',
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(134, 167, 210, 0.45)',
      marginBottom: 12,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 18,
      marginBottom: 4,
    },
    hint: {
      color: '#86A7D2',
      fontSize: 13,
      marginBottom: 10,
    },
    list: { flexGrow: 0 },
    listInner: { gap: 8, paddingBottom: 12 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 52,
      paddingHorizontal: 14,
      borderRadius: 16,
      backgroundColor: '#0A1E4D',
      borderWidth: 1,
      borderColor: 'rgba(0, 110, 255, 0.35)',
    },
    rowOn: {
      borderColor: '#00B8FF',
      boxShadow: '0px 0px 16px 0px #0048FF66 inset',
    },
    rowDisabled: { opacity: 0.45 },
    rowLabel: {
      flex: 1,
      color: '#FFFFFF',
      fontSize: 15,
    },
    rowLabelOn: {
      color: '#FFFFFF',
    },
    radioOff: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: 'rgba(134, 167, 210, 0.55)',
    },
    otherBlock: { gap: 12, paddingBottom: 8 },
    otherLabel: { color: '#FFFFFF', fontSize: 15 },
    otherInput: {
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
    otherDone: { alignSelf: 'stretch' },
    done: {
      marginTop: 4,
    },
  })
}
