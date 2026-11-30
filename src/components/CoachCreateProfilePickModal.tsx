import React, { useContext, useMemo } from 'react'
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from 'react-native'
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
  /** Selected keys. For single-select, at most one. */
  selected: readonly string[]
  onChange: (next: string[]) => void
  onClose: () => void
  /** When false, picking one option replaces the selection (Experience). */
  multiple?: boolean
  max?: number
  hint?: string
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
}: Props) {
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const styles = useMemo(() => getStyles(theme), [theme])
  const atMax = multiple && max != null && selected.length >= max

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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" />
        <View
          style={[
            styles.sheet,
            { maxHeight: height * 0.72, paddingBottom: Math.max(16, insets.bottom + 8) },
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
          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listInner}
            showsVerticalScrollIndicator={false}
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
                    style={[styles.rowLabel, on && styles.rowLabelOn, { fontFamily: theme.mediumFont }]}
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
          </ScrollView>
          <GlowButton
            label={t('coachCreateProfile.done')}
            variant="accent"
            onPress={onClose}
            style={styles.done}
          />
        </View>
      </View>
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
    done: {
      marginTop: 4,
    },
  })
}
