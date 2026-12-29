import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'

export const COACH_CAL_REVIEWED = '#00B8FF'
export const COACH_CAL_PENDING = '#FF006E'
export const COACH_CAL_OWN = '#0048FF'

const BG = '#071634'
const LINE = '#0D2650'
const CYAN = '#00B8FF'
const MUTED = '#86A7D2'
const COL = '14.285714%'
const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

type Cell = { inMonth: boolean; date: Date }

type Props = {
  monthLabel: string
  cells: Cell[]
  loading: boolean
  dateKey: (d: Date) => string
  dotsFor: (key: string) => string[]
  highlightKey: string | null
  todayKey: string
  onPrev: () => void
  onNext: () => void
  onPressDay: (date: Date, inMonth: boolean) => void
  fonts: { regularFont: string; mediumFont: string; semiBoldFont: string }
}

export function CoachCalendar({
  monthLabel,
  cells,
  loading,
  dateKey,
  dotsFor,
  highlightKey,
  todayKey,
  onPrev,
  onNext,
  onPressDay,
  fonts,
}: Props) {
  const { t } = useTranslation()
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onPrev}
          hitSlop={8}
          style={styles.nav}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={t('common.previous')}
        >
          <Ionicons name="chevron-back" size={18} color={CYAN} />
        </TouchableOpacity>
        <Text allowFontScaling={false} style={[styles.month, { fontFamily: fonts.mediumFont }]}>
          {monthLabel}
        </Text>
        <TouchableOpacity
          onPress={onNext}
          hitSlop={8}
          style={styles.nav}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={t('common.next')}
        >
          <Ionicons name="chevron-forward" size={18} color={CYAN} />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        <View style={styles.weekRow}>
          {WEEK_LABELS.map((w, i) => (
            <Text key={i} allowFontScaling={false} style={[styles.col, styles.weekLabel, { fontFamily: fonts.mediumFont }]}>
              {w}
            </Text>
          ))}
        </View>
        {loading ? (
          <ActivityIndicator color={CYAN} style={styles.loader} />
        ) : (
          [0, 1, 2, 3, 4, 5].map((row) => (
            <View key={row} style={styles.row}>
              {cells.slice(row * 7, row * 7 + 7).map((cell, col) => {
                const key = dateKey(cell.date)
                const dots = cell.inMonth ? dotsFor(key) : []
                const active = cell.inMonth && (key === highlightKey || key === todayKey)
                return (
                  <Pressable
                    key={key}
                    onPress={() => onPressDay(cell.date, cell.inMonth)}
                    style={[styles.col, styles.cell]}
                    accessibilityRole="button"
                    accessibilityLabel={cell.date.toDateString()}
                  >
                    {col > 0 ? <View style={styles.divider} pointerEvents="none" /> : null}
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.day,
                        { fontFamily: fonts.regularFont },
                        !cell.inMonth && styles.dayMuted,
                        active && styles.dayActive,
                      ]}
                    >
                      {cell.date.getDate()}
                    </Text>
                    <View style={styles.dots} pointerEvents="none">
                      {dots.map((color) => (
                        <View key={color} style={[styles.dot, { backgroundColor: color }]} />
                      ))}
                    </View>
                  </Pressable>
                )
              })}
            </View>
          ))
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: BG,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 9,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  nav: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#0A2158',
    alignItems: 'center',
    justifyContent: 'center',
  },
  month: { color: '#FFFFFF', fontSize: 16 },
  body: { paddingHorizontal: 8, paddingBottom: 10 },
  weekRow: { flexDirection: 'row', paddingVertical: 10 },
  col: { width: COL, flexBasis: COL, maxWidth: COL, flexGrow: 0, flexShrink: 0 },
  weekLabel: { color: MUTED, fontSize: 11, textAlign: 'center' },
  loader: { marginVertical: 24 },
  row: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: LINE },
  cell: { height: 46, alignItems: 'center', paddingTop: 9 },
  divider: { position: 'absolute', left: 0, top: 4, height: 28, width: 1, backgroundColor: LINE },
  day: {
    color: '#D5DCE8',
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : {}),
  },
  dayMuted: { color: 'rgba(134, 167, 210, 0.25)' },
  dayActive: { color: CYAN },
  dots: { flexDirection: 'row', gap: 3, marginTop: 5, height: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
})
