import { useContext, useMemo, useRef, useState } from 'react'
import { PanResponder, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Path } from 'react-native-svg'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'

const STOPS = ['#00E676', '#FFD54F', '#FF9100', '#FF3B30'] as const
const TRACK = '#07256D'
const MUTED = '#86A7D2'
const KNOB = 22

function clamp(v: number) {
  return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 0
}

export function difficultyColor(value: number): string {
  const pos = (clamp(value) / 100) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(pos))
  const f = pos - i
  const a = parseInt(STOPS[i]!.slice(1), 16)
  const b = parseInt(STOPS[i + 1]!.slice(1), 16)
  const mix = (shift: number) => {
    const x = (a >> shift) & 255
    const y = (b >> shift) & 255
    return Math.round(x + (y - x) * f)
  }
  return `rgb(${mix(16)}, ${mix(8)}, ${mix(0)})`
}

export function difficultyLabelKey(value: number): string {
  const v = clamp(value)
  if (v < 25) return 'playlist.easy'
  if (v < 50) return 'playlist.medium'
  if (v < 75) return 'playlist.hard'
  return 'playlist.expert'
}

/** Gradient fixed to the full track, revealed up to `value`. */
function Fill({ value, width }: { value: number; width: number }) {
  return (
    <View style={[styles.fillClip, { width: `${value}%` }]}>
      <LinearGradient
        colors={[...STOPS]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.fill, { width: width || '100%' }]}
      />
    </View>
  )
}

export function DifficultyBar({ value, label }: { value: number; label: string }) {
  const { theme } = useContext(ThemeContext)
  const [width, setWidth] = useState(0)
  const v = clamp(value)
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.col}>
          <View style={styles.markerLane}>
            <View style={[styles.marker, { left: `${v}%` }]}>
              <Svg width={5} height={6} viewBox="0 0 5 6" fill="none">
                <Path d="M2.5 6L0.039 0.693C0.144 0.363 0.5 0 0.501 0H4.001C4.358 0 4.6 0.363 4.463 0.693L2.5 6Z" fill={MUTED} />
              </Svg>
            </View>
          </View>
          <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <Fill value={v} width={width} />
          </View>
        </View>
        <Text allowFontScaling={false} style={[styles.num, { fontFamily: theme.semiBoldFont }]}>
          {v}
        </Text>
      </View>
      <Text allowFontScaling={false} style={[styles.label, { fontFamily: theme.regularFont }]}>
        {label}
      </Text>
    </View>
  )
}

export function DifficultySlider({
  value,
  onChange,
  onChangeEnd,
  disabled,
}: {
  value: number
  onChange: (value: number) => void
  onChangeEnd?: (value: number) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const [width, setWidth] = useState(0)
  const live = useRef({ width, value, onChange, onChangeEnd, disabled })
  live.current = { width, value, onChange, onChangeEnd, disabled }
  const startX = useRef(0)
  const last = useRef(value)

  const responder = useMemo(() => {
    const set = (x: number) => {
      const w = live.current.width
      if (w <= 0) return
      last.current = clamp((x / w) * 100)
      live.current.onChange(last.current)
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onMoveShouldSetPanResponder: () => !live.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startX.current = e.nativeEvent.locationX
        last.current = live.current.value
        set(startX.current)
      },
      onPanResponderMove: (_e, g) => set(startX.current + g.dx),
      onPanResponderRelease: () => live.current.onChangeEnd?.(last.current),
      onPanResponderTerminate: () => live.current.onChangeEnd?.(last.current),
    })
  }, [])

  const v = clamp(value)
  const color = difficultyColor(v)
  const step = (delta: number) => {
    if (disabled) return
    const next = clamp(v + delta)
    onChange(next)
    onChangeEnd?.(next)
  }

  return (
    <View>
      <View style={styles.sliderHead}>
        <Text allowFontScaling={false} style={[styles.sliderTitle, { fontFamily: theme.mediumFont }]}>
          {t('playlist.difficulty')}
        </Text>
        <View style={styles.sliderValue}>
          <Text allowFontScaling={false} style={[styles.level, { color, fontFamily: theme.mediumFont }]}>
            {t(difficultyLabelKey(v))}
          </Text>
          <Text allowFontScaling={false} style={[styles.sliderNum, { fontFamily: theme.semiBoldFont }]}>
            {v}
          </Text>
        </View>
      </View>
      <View
        style={styles.sliderHit}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('playlist.difficulty')}
        accessibilityValue={{ min: 0, max: 100, now: v }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 5 : -5)}
        {...responder.panHandlers}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[styles.track, styles.sliderTrack]}>
            <LinearGradient
              colors={[...STOPS]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={[StyleSheet.absoluteFill, styles.ghost]}
            />
            <Fill value={v} width={width} />
          </View>
          <View style={[styles.knob, { left: (v / 100) * width - KNOB / 2, borderColor: color }]} />
        </View>
      </View>
      <View style={styles.scale}>
        <Text allowFontScaling={false} style={[styles.scaleText, { fontFamily: theme.regularFont }]}>
          {t('playlist.easy')}
        </Text>
        <Text allowFontScaling={false} style={[styles.scaleText, { fontFamily: theme.regularFont }]}>
          {t('playlist.expert')}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  col: { flex: 1, minWidth: 0 },
  markerLane: { height: 6, marginBottom: 2 },
  marker: { position: 'absolute', bottom: 0, marginLeft: -2.5, width: 5, alignItems: 'center' },
  track: { width: '100%', height: 8, borderRadius: 4, backgroundColor: TRACK, overflow: 'hidden' },
  fillClip: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden', borderRadius: 4 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  num: { minWidth: 28, marginTop: 1, fontSize: 18, lineHeight: 22, color: MUTED, textAlign: 'right' },
  label: { marginTop: -5, fontSize: 11, lineHeight: 14, color: MUTED },
  sliderHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sliderTitle: { color: '#FFFFFF', fontSize: 14 },
  sliderValue: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  level: { fontSize: 13 },
  sliderNum: { color: '#FFFFFF', fontSize: 20, minWidth: 36, textAlign: 'right' },
  sliderHit: { height: 36, marginTop: 4, marginHorizontal: KNOB / 2, backgroundColor: 'transparent' },
  ghost: { opacity: 0.25 },
  sliderTrack: { position: 'absolute', top: 13, height: 10, borderRadius: 5 },
  knob: {
    position: 'absolute',
    top: 7,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    borderWidth: 4,
    backgroundColor: '#FFFFFF',
  },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleText: { color: MUTED, fontSize: 11 },
})
