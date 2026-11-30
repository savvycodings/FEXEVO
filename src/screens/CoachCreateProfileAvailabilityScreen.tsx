import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Modal,
  TextInput,
  useWindowDimensions,
  ActivityIndicator,
  InteractionManager,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { GlowButton, TextButton, UI } from '../components/ui'
import { CoachCreateProfileProgress } from '../components/CoachCreateProfileProgress'
import { CoachCreateProfileWheelColumn } from '../components/CoachCreateProfileWheelColumn'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_AVAILABILITY = require('../../assets/coachs/create-profile/icon-availability.png')
const ICON_PRICING = require('../../assets/coachs/create-profile/icon-pricing.png')
const ICON_TICKED = require('../../assets/coachs/create-profile/icon-ticked.png')
const ICON_ADD = require('../../assets/coachs/create-profile/icon-add.png')
const ICON_CHEVRON = require('../../assets/coachs/create-profile/icon-chevron.png')

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const
type DayKey = (typeof DAYS)[number]

type TimeSlot = {
  id: string
  /** Minutes from midnight (0–1439). */
  startMin: number
  endMin: number
  enabled: boolean
}

type PricingKey = 'oneOnOne' | 'group'

type PricingOption = {
  key: PricingKey
  enabled: boolean
  amount: number
}

type ClockParts = { h12: number; minute: number; isPm: boolean }

/** Big section headers (Availability / Session Pricing). */
const SECTION_TILE = {
  backgroundColor: '#030A17',
  borderWidth: 1,
  borderColor: '#07256D',
  borderRadius: 20,
  boxShadow: '0px 0px 30px 0px #0048FF80 inset',
} as const

/**
 * Compact rows: time slots, add slot, pricing options.
 * Spec: height 46, radius 10, padding 10, border `#07256D`.
 */
const COMPACT_TILE = {
  backgroundColor: '#030A17',
  borderWidth: 1,
  borderColor: '#07256D',
  borderRadius: 10,
  minHeight: 46,
  paddingHorizontal: 10,
  paddingVertical: 10,
} as const

/** Matches the add-icon stroke so “Add Time Slot” text reads as one control. */
const ADD_ACCENT = '#0059FF'

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const MERIDIEMS = ['AM', 'PM'] as const
const PRICE_PRESETS_HOUR = [40, 50, 60, 75, 90, 100, 120]
const PRICE_PRESETS_PLAYER = [15, 20, 25, 30, 35, 40, 50]

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileAvailability'>

function partsFromMinutes(total: number): ClockParts {
  const clamped = ((total % 1440) + 1440) % 1440
  const h24 = Math.floor(clamped / 60)
  const minute = clamped % 60
  const isPm = h24 >= 12
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return { h12, minute, isPm }
}

function minutesFromParts(p: ClockParts): number {
  let h = p.h12 % 12
  if (p.isPm) h += 12
  return h * 60 + p.minute
}

function formatMinutes(total: number): string {
  const { h12, minute, isPm } = partsFromMinutes(total)
  return `${h12}:${String(minute).padStart(2, '0')} ${isPm ? 'PM' : 'AM'}`
}

function formatRange(startMin: number, endMin: number): string {
  return `${formatMinutes(startMin)} - ${formatMinutes(endMin)}`
}

/**
 * Flexible time parse → minutes from midnight.
 * Accepts: "10:45 AM", "1045", "10 45", "10.45pm", "18:00", "1800", "9:5", etc.
 */
function parseTimeInput(raw: string): number | null {
  let s = raw.trim().toUpperCase()
  if (!s) return null

  let mer: 'AM' | 'PM' | undefined
  const merMatch = s.match(/\b(AM|PM)\b/)
  if (merMatch) {
    mer = merMatch[1] as 'AM' | 'PM'
    s = s.replace(/\b(AM|PM)\b/, '').trim()
  }

  // Normalize separators: colon / space / dot / dash → digits + optional colon shape
  s = s.replace(/[.\-]/g, ' ').replace(/\s+/g, ' ').trim()

  let h: number
  let min: number

  if (s.includes(':')) {
    const [hs, ms = '0'] = s.split(':')
    h = Number(hs)
    min = Number(ms.padEnd(2, '0').slice(0, 2))
  } else if (s.includes(' ')) {
    const [hs, ms = '0'] = s.split(' ')
    h = Number(hs)
    min = Number(ms.padEnd(2, '0').slice(0, 2))
  } else {
    const digits = s.replace(/\D/g, '')
    if (digits.length <= 2) {
      h = Number(digits)
      min = 0
    } else if (digits.length === 3) {
      // 945 → 9:45
      h = Number(digits.slice(0, 1))
      min = Number(digits.slice(1))
    } else if (digits.length === 4) {
      // 1045 → 10:45, 1800 → 18:00
      h = Number(digits.slice(0, 2))
      min = Number(digits.slice(2))
    } else {
      return null
    }
  }

  if (!Number.isFinite(h) || !Number.isFinite(min) || min < 0 || min > 59) return null

  if (mer) {
    // 12-hour with explicit meridiem; allow 1–12 only
    if (h < 1 || h > 12) return null
    if (mer === 'AM') h = h === 12 ? 0 : h
    else h = h === 12 ? 12 : h + 12
  } else if (h >= 0 && h <= 23) {
    // Bare number / 24h — keep as-is (18 → 6 PM via format/wheels)
  } else if (h >= 1 && h <= 12) {
    // Ambiguous 1–12 without AM/PM: leave as morning (0–11) unless it's 12 → noon handled as 12
    // 12 alone → 12:00 (noon) is more natural than midnight for coaching slots
    if (h === 12) h = 12
  } else {
    return null
  }

  if (h < 0 || h > 23) return null
  return h * 60 + min
}

function emptySlots(): Record<DayKey, TimeSlot[]> {
  return { mon: [], tue: [], wed: [], thu: [], fri: [] }
}

/** Coach create-profile step 4 / 5 — Availability & Pricing. */
export function CoachCreateProfileAvailabilityScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])

  const [day, setDay] = useState<DayKey>('mon')
  const [slotsByDay, setSlotsByDay] = useState<Record<DayKey, TimeSlot[]>>(emptySlots)
  const [pricing, setPricing] = useState<PricingOption[]>([
    { key: 'oneOnOne', enabled: false, amount: 60 },
    { key: 'group', enabled: true, amount: 25 },
  ])
  const [addOpen, setAddOpen] = useState(false)
  /** Mount wheels after the sheet paints so Add Time Slot doesn’t freeze. */
  const [wheelsReady, setWheelsReady] = useState(false)
  const [draftStart, setDraftStart] = useState(10 * 60)
  const [draftEnd, setDraftEnd] = useState(11 * 60)
  const [startTyped, setStartTyped] = useState('')
  const [endTyped, setEndTyped] = useState('')
  const [priceEdit, setPriceEdit] = useState<PricingKey | null>(null)
  const [draftAmount, setDraftAmount] = useState(60)
  const [amountTyped, setAmountTyped] = useState('60')
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled) return
      const a = draft?.availability
      if (a?.slotsByDay) {
        setSlotsByDay((prev) => {
          const next = { ...prev }
          for (const d of DAYS) {
            const rows = a.slotsByDay?.[d]
            if (rows?.length) next[d] = rows
          }
          return next
        })
      }
      if (a?.pricing?.length) {
        setPricing(
          a.pricing.map((p) => ({
            key: p.key as PricingKey,
            enabled: p.enabled,
            amount: p.amount,
          })),
        )
      }
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(async () => {
    await saveCoachCreateProfileDraft({
      availability: {
        slotsByDay,
        pricing,
      },
    })
  }, [pricing, slotsByDay])

  const dirty =
    DAYS.some((d) => slotsByDay[d].length > 0) ||
    pricing.some((p) => p.enabled || (p.key === 'oneOnOne' ? p.amount !== 60 : p.amount !== 25))

  useCoachCreateProfileLeaveGuard({ dirty: hydrated && dirty, onSaveDraft: saveDraft })

  const dayGap = 8
  const dayWidth = Math.floor((width - 40 - dayGap * 4) / 5)

  const daySlots = slotsByDay[day]
  const startParts = useMemo(() => partsFromMinutes(draftStart), [draftStart])
  const endParts = useMemo(() => partsFromMinutes(draftEnd), [draftEnd])

  useEffect(() => {
    if (!priceEdit) return
    const current = pricing.find((p) => p.key === priceEdit)?.amount ?? 60
    setDraftAmount(current)
    setAmountTyped(String(current))
  }, [priceEdit, pricing])

  useEffect(() => {
    if (!addOpen) {
      setWheelsReady(false)
      return
    }
    const handle = InteractionManager.runAfterInteractions(() => {
      setWheelsReady(true)
    })
    return () => handle.cancel()
  }, [addOpen])

  const onContinue = useCallback(() => {
    void saveDraft().then(() => navigation.navigate('CoachCreateProfileReview'))
  }, [navigation, saveDraft])

  const toggleSlot = useCallback(
    (id: string) => {
      setSlotsByDay((prev) => ({
        ...prev,
        [day]: prev[day].map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
      }))
    },
    [day],
  )

  const openAddSlot = useCallback(() => {
    const start = 10 * 60
    const end = 11 * 60
    setDraftStart(start)
    setDraftEnd(end)
    setStartTyped(formatMinutes(start))
    setEndTyped(formatMinutes(end))
    setAddOpen(true)
  }, [])

  const setStartFromParts = useCallback((next: Partial<ClockParts>) => {
    setDraftStart((prev) => {
      const mins = minutesFromParts({ ...partsFromMinutes(prev), ...next })
      setStartTyped(formatMinutes(mins))
      return mins
    })
  }, [])

  const setEndFromParts = useCallback((next: Partial<ClockParts>) => {
    setDraftEnd((prev) => {
      const mins = minutesFromParts({ ...partsFromMinutes(prev), ...next })
      setEndTyped(formatMinutes(mins))
      return mins
    })
  }, [])

  useEffect(() => {
    if (!addOpen) return
    if (draftEnd > draftStart) return
    const bumped = Math.min(1439, draftStart + 30)
    if (bumped <= draftStart) return
    setDraftEnd(bumped)
    setEndTyped(formatMinutes(bumped))
  }, [addOpen, draftEnd, draftStart])

  const addSlot = useCallback(() => {
    const start = parseTimeInput(startTyped) ?? draftStart
    const end = parseTimeInput(endTyped) ?? draftEnd
    if (end <= start) return
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setSlotsByDay((prev) => ({
      ...prev,
      [day]: [...prev[day], { id, startMin: start, endMin: end, enabled: true }],
    }))
    setAddOpen(false)
  }, [day, draftEnd, draftStart, endTyped, startTyped])

  const togglePricing = useCallback((key: PricingKey) => {
    setPricing((prev) => prev.map((p) => (p.key === key ? { ...p, enabled: !p.enabled } : p)))
  }, [])

  const commitPrice = useCallback(() => {
    if (!priceEdit) return
    const typed = Number(amountTyped.replace(/[^0-9.]/g, ''))
    const amount = Number.isFinite(typed) && typed > 0 ? Math.round(typed) : draftAmount
    if (amount <= 0) return
    setPricing((prev) => prev.map((p) => (p.key === priceEdit ? { ...p, amount } : p)))
    setPriceEdit(null)
  }, [amountTyped, draftAmount, priceEdit])

  const hasEnabledSlot = DAYS.some((d) => slotsByDay[d].some((s) => s.enabled))
  const hasPricing = pricing.some((p) => p.enabled)
  const canContinue = hasEnabledSlot && hasPricing

  const pricePresets = priceEdit === 'group' ? PRICE_PRESETS_PLAYER : PRICE_PRESETS_HOUR

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollInner, { paddingBottom: Math.max(28, insets.bottom + 24) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
          {t('coachCreateProfile.availability')}
        </Text>

        <CoachCreateProfileProgress step={4} style={styles.progress} />

        {/* Availability header */}
        <View style={styles.sectionHeader}>
          <Image source={ICON_AVAILABILITY} style={styles.sectionIcon} resizeMode="contain" />
          <View style={styles.sectionTextCol}>
            <Text
              allowFontScaling={false}
              style={[styles.sectionTitle, { fontFamily: theme.mediumFont }]}
            >
              {t('coachCreateProfile.availabilitySection')}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.sectionSub, { fontFamily: theme.regularFont }]}
            >
              {t('coachCreateProfile.availabilitySectionSub')}
            </Text>
          </View>
        </View>

        {/* Day tiles */}
        <View style={[styles.daysRow, { gap: dayGap }]}>
          {DAYS.map((d) => {
            const selected = day === d
            return (
              <Pressable
                key={d}
                onPress={() => setDay(d)}
                style={[styles.dayOuter, { width: Math.max(56, dayWidth) }]}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                {selected ? (
                  <LinearGradient
                    colors={[...UI.btnPrimaryGradient]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={styles.daySelected}
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.dayLabelOn, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                    >
                      {t(`coachCreateProfile.days.${d}`)}
                    </Text>
                  </LinearGradient>
                ) : (
                  <View style={styles.dayIdle}>
                    <Text
                      allowFontScaling={false}
                      style={[styles.dayLabelOff, { fontFamily: theme.mediumFont }]}
                    >
                      {t(`coachCreateProfile.days.${d}`)}
                    </Text>
                  </View>
                )}
              </Pressable>
            )
          })}
        </View>

        {/* Time slots for selected day */}
        <View style={styles.slots}>
          {daySlots.map((slot) => (
            <Pressable
              key={slot.id}
              onPress={() => toggleSlot(slot.id)}
              style={styles.compactRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: slot.enabled }}
            >
              <CheckCircle checked={slot.enabled} />
              <Text
                allowFontScaling={false}
                style={[styles.compactLabel, { fontFamily: theme.mediumFont }]}
              >
                {formatRange(slot.startMin, slot.endMin)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={openAddSlot}
          style={[styles.compactRow, styles.addSlot]}
          accessibilityRole="button"
          accessibilityLabel={t('coachCreateProfile.addTimeSlot')}
        >
          <Image source={ICON_ADD} style={styles.addIcon} resizeMode="contain" />
          <Text
            allowFontScaling={false}
            style={[styles.addSlotLabel, { fontFamily: theme.mediumFont }]}
          >
            {t('coachCreateProfile.addTimeSlot')}
          </Text>
        </Pressable>

        {/* Session Pricing header */}
        <View style={[styles.sectionHeader, styles.sectionHeaderSpaced]}>
          <Image source={ICON_PRICING} style={styles.sectionIcon} resizeMode="contain" />
          <View style={styles.sectionTextCol}>
            <Text
              allowFontScaling={false}
              style={[styles.sectionTitle, { fontFamily: theme.mediumFont }]}
            >
              {t('coachCreateProfile.sessionPricing')}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.sectionSub, { fontFamily: theme.regularFont }]}
            >
              {t('coachCreateProfile.availabilitySectionSub')}
            </Text>
          </View>
        </View>

        <View style={styles.pricingList}>
          {pricing.map((p) => (
            <Pressable
              key={p.key}
              onPress={() => togglePricing(p.key)}
              style={styles.compactRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: p.enabled }}
            >
              <CheckCircle checked={p.enabled} />
              <Text
                allowFontScaling={false}
                style={[styles.compactLabel, { fontFamily: theme.mediumFont }]}
              >
                {t(`coachCreateProfile.pricing.${p.key}`)}
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.pricingAmount, { fontFamily: theme.mediumFont }]}
              >
                {p.key === 'group'
                  ? t('coachCreateProfile.pricingPerPlayer', { amount: p.amount })
                  : t('coachCreateProfile.pricingPerHour', { amount: p.amount })}
              </Text>
              <Pressable
                onPress={() => setPriceEdit(p.key)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('coachCreateProfile.editPrice')}
                style={styles.chevronHit}
              >
                <Image source={ICON_CHEVRON} style={styles.chevron} resizeMode="contain" />
              </Pressable>
            </Pressable>
          ))}
        </View>

        <GlowButton
          label={t('coachCreateProfile.continue')}
          variant="accent"
          onPress={onContinue}
          disabled={!canContinue}
          style={styles.continue}
          testID="coach-create-profile-availability-continue"
        />
        {/* TEMP: remove before ship */}
        <TextButton
          label={t('coachCreateProfile.skipDev')}
          onPress={onContinue}
          testID="coach-create-profile-availability-skip"
          style={styles.skip}
        />
      </ScrollView>

      {/* Add time slot — scroll wheels + optional typed times */}
      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setAddOpen(false)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>
            <Text
              allowFontScaling={false}
              style={[styles.modalTitle, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
            >
              {t('coachCreateProfile.addTimeSlot')}
            </Text>

            <Text allowFontScaling={false} style={styles.modalHint}>
              {t('coachCreateProfile.startTime')}
            </Text>
            {wheelsReady ? (
              <View style={styles.wheelsRow}>
                <CoachCreateProfileWheelColumn
                  values={HOURS_12}
                  selectedIndex={Math.max(0, HOURS_12.findIndex((h) => h === startParts.h12))}
                  onChangeIndex={(i) => setStartFromParts({ h12: HOURS_12[i]! })}
                  fontFamily={theme.mediumFont}
                  loop
                />
                <CoachCreateProfileWheelColumn
                  values={MINUTES}
                  selectedIndex={startParts.minute}
                  onChangeIndex={(i) => setStartFromParts({ minute: i })}
                  fontFamily={theme.mediumFont}
                  pad
                  loop
                />
                <CoachCreateProfileWheelColumn
                  values={MERIDIEMS}
                  selectedIndex={startParts.isPm ? 1 : 0}
                  onChangeIndex={(i) => setStartFromParts({ isPm: i === 1 })}
                  width={64}
                  fontFamily={theme.mediumFont}
                />
              </View>
            ) : (
              <View style={styles.wheelsPlaceholder}>
                <ActivityIndicator color="#00B8FF" />
              </View>
            )}
            <TextInput
              allowFontScaling={false}
              value={startTyped}
              onChangeText={setStartTyped}
              onBlur={() => {
                const parsed = parseTimeInput(startTyped)
                if (parsed == null) {
                  setStartTyped(formatMinutes(draftStart))
                  return
                }
                setDraftStart(parsed)
                setStartTyped(formatMinutes(parsed))
              }}
              onSubmitEditing={() => {
                const parsed = parseTimeInput(startTyped)
                if (parsed == null) {
                  setStartTyped(formatMinutes(draftStart))
                  return
                }
                setDraftStart(parsed)
                setStartTyped(formatMinutes(parsed))
              }}
              style={[styles.timeInput, { fontFamily: theme.regularFont }]}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
            />

            <Text allowFontScaling={false} style={styles.modalHint}>
              {t('coachCreateProfile.endTime')}
            </Text>
            {wheelsReady ? (
              <View style={styles.wheelsRow}>
                <CoachCreateProfileWheelColumn
                  values={HOURS_12}
                  selectedIndex={Math.max(0, HOURS_12.findIndex((h) => h === endParts.h12))}
                  onChangeIndex={(i) => setEndFromParts({ h12: HOURS_12[i]! })}
                  fontFamily={theme.mediumFont}
                  loop
                />
                <CoachCreateProfileWheelColumn
                  values={MINUTES}
                  selectedIndex={endParts.minute}
                  onChangeIndex={(i) => setEndFromParts({ minute: i })}
                  fontFamily={theme.mediumFont}
                  pad
                  loop
                />
                <CoachCreateProfileWheelColumn
                  values={MERIDIEMS}
                  selectedIndex={endParts.isPm ? 1 : 0}
                  onChangeIndex={(i) => setEndFromParts({ isPm: i === 1 })}
                  width={64}
                  fontFamily={theme.mediumFont}
                />
              </View>
            ) : (
              <View style={styles.wheelsPlaceholder}>
                <ActivityIndicator color="#00B8FF" />
              </View>
            )}
            <TextInput
              allowFontScaling={false}
              value={endTyped}
              onChangeText={setEndTyped}
              onBlur={() => {
                const parsed = parseTimeInput(endTyped)
                if (parsed == null) {
                  setEndTyped(formatMinutes(draftEnd))
                  return
                }
                setDraftEnd(parsed)
                setEndTyped(formatMinutes(parsed))
              }}
              onSubmitEditing={() => {
                const parsed = parseTimeInput(endTyped)
                if (parsed == null) {
                  setEndTyped(formatMinutes(draftEnd))
                  return
                }
                setDraftEnd(parsed)
                setEndTyped(formatMinutes(parsed))
              }}
              style={[styles.timeInput, { fontFamily: theme.regularFont }]}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
            />

            <GlowButton
              label={t('coachCreateProfile.done')}
              variant="accent"
              onPress={addSlot}
              disabled={(parseTimeInput(endTyped) ?? draftEnd) <= (parseTimeInput(startTyped) ?? draftStart)}
              style={styles.modalDone}
            />
          </View>
        </View>
      </Modal>

      {/* Edit price — presets + custom; closes only on Done */}
      <Modal
        visible={priceEdit != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPriceEdit(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setPriceEdit(null)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>
            <Text
              allowFontScaling={false}
              style={[styles.modalTitle, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
            >
              {priceEdit ? t(`coachCreateProfile.pricing.${priceEdit}`) : ''}
            </Text>
            <Text allowFontScaling={false} style={styles.modalHint}>
              {t('coachCreateProfile.pricePresets')}
            </Text>
            <View style={styles.priceGrid}>
              {pricePresets.map((amount) => (
                <Pressable
                  key={amount}
                  onPress={() => {
                    setDraftAmount(amount)
                    setAmountTyped(String(amount))
                  }}
                  style={[styles.priceChip, draftAmount === amount && styles.chipOn]}
                >
                  <Text style={[styles.chipText, draftAmount === amount && styles.chipTextOn]}>
                    ${amount}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text allowFontScaling={false} style={styles.modalHint}>
              {t('coachCreateProfile.customPrice')}
            </Text>
            <View style={styles.amountRow}>
              <Text allowFontScaling={false} style={styles.amountPrefix}>
                $
              </Text>
              <TextInput
                allowFontScaling={false}
                value={amountTyped}
                onChangeText={(v) => {
                  setAmountTyped(v.replace(/[^0-9]/g, ''))
                  const n = Number(v.replace(/[^0-9]/g, ''))
                  if (Number.isFinite(n) && n > 0) setDraftAmount(n)
                }}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor="#86A7D2"
                style={[styles.amountInput, { fontFamily: theme.mediumFont }]}
              />
            </View>
            <GlowButton
              label={t('coachCreateProfile.done')}
              variant="accent"
              onPress={commitPrice}
              disabled={!amountTyped || Number(amountTyped) <= 0}
              style={styles.modalDone}
            />
          </View>
        </View>
      </Modal>
    </View>
  )
}

function CheckCircle({ checked }: { checked: boolean }) {
  if (checked) {
    return <Image source={ICON_TICKED} style={checkStyles.ticked} resizeMode="contain" />
  }
  return <View style={checkStyles.off} />
}

const checkStyles = StyleSheet.create({
  ticked: {
    width: 22,
    height: 22,
  },
  off: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    /** Same dark blue as the tick mark inside the selected SVG. */
    borderColor: '#07256D',
  },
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
    sectionHeader: {
      ...SECTION_TILE,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 18,
      paddingVertical: 18,
      minHeight: 78,
      marginBottom: 14,
    },
    sectionHeaderSpaced: {
      marginTop: 8,
    },
    sectionIcon: { width: 40, height: 40 },
    sectionTextCol: { flex: 1, gap: 4 },
    sectionTitle: { color: '#FFFFFF', fontSize: 17, lineHeight: 22 },
    sectionSub: { color: '#86A7D2', fontSize: 13, lineHeight: 17 },
    daysRow: {
      flexDirection: 'row',
      marginBottom: 14,
    },
    dayOuter: {
      height: 46,
      borderRadius: 20,
    },
    daySelected: {
      flex: 1,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    dayIdle: {
      flex: 1,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      backgroundColor: '#041641',
      borderWidth: 1,
      borderColor: '#07256D',
      boxShadow: '0px 0px 16px 0px #0048FF40 inset',
    },
    dayLabelOn: {
      color: '#07256D',
      fontSize: 13,
    },
    dayLabelOff: {
      color: '#86A7D2',
      fontSize: 13,
    },
    slots: {
      gap: 10,
      marginBottom: 10,
    },
    compactRow: {
      ...COMPACT_TILE,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    compactLabel: {
      flex: 1,
      color: '#FFFFFF',
      fontSize: 14,
    },
    addSlot: {
      justifyContent: 'center',
      marginBottom: 18,
    },
    addIcon: {
      width: 22,
      height: 22,
    },
    addSlotLabel: {
      color: ADD_ACCENT,
      fontSize: 15,
    },
    pricingList: {
      gap: 10,
      marginBottom: 28,
    },
    pricingAmount: {
      color: '#FFFFFF',
      fontSize: 14,
      marginRight: 4,
    },
    chevronHit: {
      paddingLeft: 4,
      paddingVertical: 4,
    },
    chevron: {
      width: 14,
      height: 9,
    },
    continue: { alignSelf: 'stretch' },
    skip: { marginTop: 10, alignSelf: 'stretch' },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    modalBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.55)',
    },
    modalSheet: {
      backgroundColor: theme.backgroundColor ?? UI.pageBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 18,
      borderTopWidth: 1,
      borderColor: 'rgba(0, 102, 255, 0.35)',
    },
    modalTitle: {
      color: '#FFFFFF',
      fontSize: 18,
      marginBottom: 12,
    },
    modalHint: {
      color: '#86A7D2',
      fontSize: 13,
      marginBottom: 8,
      marginTop: 4,
    },
    wheelsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 8,
      marginBottom: 10,
    },
    wheelsPlaceholder: {
      height: 200,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    timeInput: {
      alignSelf: 'stretch',
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      paddingHorizontal: 12,
      color: '#FFFFFF',
      fontSize: 15,
      marginBottom: 12,
    },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: '#041641',
      borderWidth: 1,
      borderColor: '#07256D',
    },
    chipOn: {
      borderColor: '#00B8FF',
      backgroundColor: 'rgba(0, 184, 255, 0.15)',
    },
    chipText: {
      color: '#86A7D2',
      fontSize: 14,
    },
    chipTextOn: {
      color: '#FFFFFF',
    },
    priceGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 12,
    },
    priceChip: {
      minWidth: 72,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: '#041641',
      borderWidth: 1,
      borderColor: '#07256D',
      alignItems: 'center',
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      height: 48,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      paddingHorizontal: 12,
      marginBottom: 12,
      gap: 4,
    },
    amountPrefix: {
      color: '#FFFFFF',
      fontSize: 18,
      fontWeight: '600',
    },
    amountInput: {
      flex: 1,
      color: '#FFFFFF',
      fontSize: 18,
      paddingVertical: 0,
    },
    modalDone: {
      marginTop: 4,
    },
  })
}
