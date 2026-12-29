import { useMemo, useRef, useState } from 'react'
import { PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native'
import Svg, { Path, Polygon, Rect } from 'react-native-svg'
import { C_GOOD, C_WRONG, type MarkerTone } from './moments'

export type TimelineMarker = { timeMs: number; tone: MarkerTone }

type ScrubProps = {
  positionMs: number
  durationMs: number
  onScrub: (ms: number) => void
  onScrubEnd: (ms: number) => void
}

/** Horizontal drag across a track. `snap` can pull a tap onto a nearby marker. */
function useScrub({
  durationMs,
  onScrub,
  onScrubEnd,
  snap,
}: Omit<ScrubProps, 'positionMs'> & { snap?: (x: number, width: number) => number | null }) {
  const [width, setWidth] = useState(0)
  const live = useRef({ width, durationMs, onScrub, onScrubEnd, snap })
  live.current = { width, durationMs, onScrub, onScrubEnd, snap }
  const startX = useRef(0)
  const lastMs = useRef(0)

  const responder = useMemo(() => {
    const toMs = (x: number) => {
      const { width: w, durationMs: d } = live.current
      if (w <= 0 || d <= 0) return 0
      return Math.max(0, Math.min(1, x / w)) * d
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startX.current = e.nativeEvent.locationX
        const snapped = live.current.snap?.(startX.current, live.current.width) ?? null
        lastMs.current = snapped ?? toMs(startX.current)
        live.current.onScrub(lastMs.current)
      },
      onPanResponderMove: (_e, g) => {
        if (Math.abs(g.dx) < 3) return
        lastMs.current = toMs(startX.current + g.dx)
        live.current.onScrub(lastMs.current)
      },
      onPanResponderRelease: () => live.current.onScrubEnd(lastMs.current),
      onPanResponderTerminate: () => live.current.onScrubEnd(lastMs.current),
    })
  }, [])

  return { width, setWidth, handlers: responder.panHandlers }
}

function fraction(positionMs: number, durationMs: number): number {
  return durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0
}

export function PlayBar({
  playing,
  onTogglePlay,
  markers,
  playLabel,
  pauseLabel,
  activeMarker,
  snapPx = 12,
  ...scrub
}: ScrubProps & {
  playing: boolean
  onTogglePlay: () => void
  markers: TimelineMarker[]
  playLabel: string
  pauseLabel: string
  /** Marker under the thumb; its tone replaces the thumb's blue center. */
  activeMarker?: MarkerTone | null
  snapPx?: number
}) {
  const { width, setWidth, handlers } = useScrub({
    ...scrub,
    snap: (x, w) => {
      if (w <= 0 || scrub.durationMs <= 0) return null
      let best: number | null = null
      let bestGap = snapPx
      for (const m of markers) {
        const gap = Math.abs(fraction(m.timeMs, scrub.durationMs) * w - x)
        if (gap <= bestGap) {
          best = m.timeMs
          bestGap = gap
        }
      }
      return best
    },
  })
  const x = fraction(scrub.positionMs, scrub.durationMs) * width

  return (
    <View style={styles.playBar}>
      <TouchableOpacity
        onPress={onTogglePlay}
        style={styles.playBtn}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={playing ? pauseLabel : playLabel}
      >
        <Svg width={24} height={24} viewBox="13 12 24 24">
          {playing ? (
            <>
              <Rect x={17} y={14} width={6} height={20} rx={1.5} fill="#FFFFFF" />
              <Rect x={27} y={14} width={6} height={20} rx={1.5} fill="#FFFFFF" />
            </>
          ) : (
            <Path
              d="M32.767 22.3123C34.0027 23.0982 34.0027 24.9018 32.767 25.6877L19.4283 34.17C18.0968 35.0167 16.3551 34.0603 16.3551 32.4824L16.3551 15.5176C16.3551 13.9397 18.0968 12.9833 19.4283 13.83L32.767 22.3123Z"
              fill="#FFFFFF"
            />
          )}
        </Svg>
      </TouchableOpacity>
      <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...handlers}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={styles.trackLine} />
          {scrub.durationMs > 0
            ? markers.map((m) => (
                <View
                  key={m.timeMs}
                  style={[
                    styles.marker,
                    {
                      left: fraction(m.timeMs, scrub.durationMs) * width - 6,
                      backgroundColor: m.tone === 'wrong' ? C_WRONG : C_GOOD,
                    },
                  ]}
                >
                  {m.tone === 'both' ? <View style={styles.markerInner} /> : null}
                </View>
              ))
            : null}
          <View style={[styles.thumb, { left: x - 10 }]}>
            {activeMarker ? (
              <View
                style={[
                  styles.thumbMarker,
                  { backgroundColor: activeMarker === 'wrong' ? C_WRONG : C_GOOD },
                ]}
              >
                {activeMarker === 'both' ? <View style={styles.markerInner} /> : null}
              </View>
            ) : (
              <View style={styles.thumbInner} />
            )}
          </View>
        </View>
      </View>
    </View>
  )
}

const WEDGE_H = 14
const KNOB_MIN = 8
const KNOB_MAX = 18

export function ProgressWedge(scrub: ScrubProps) {
  const { width, setWidth, handlers } = useScrub(scrub)
  const f = fraction(scrub.positionMs, scrub.durationMs)
  const knob = KNOB_MIN + (KNOB_MAX - KNOB_MIN) * f
  const cy = WEDGE_H / 2
  const points = `0,${cy - 1.6} ${width},0 ${width},${WEDGE_H} 0,${cy + 1.6}`

  return (
    <View style={styles.wedge} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...handlers}>
      <View pointerEvents="none" style={styles.wedgeInner}>
        {width > 0 ? (
          <Svg width={width} height={WEDGE_H} style={styles.wedgeSvg}>
            <Polygon points={points} fill="#0077FF" fillOpacity={0.2} />
          </Svg>
        ) : null}
        <View
          style={[
            styles.knob,
            {
              width: knob,
              height: knob,
              borderRadius: knob / 2,
              left: f * Math.max(0, width - knob),
              top: (KNOB_MAX - knob) / 2,
            },
          ]}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  playBar: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#030A17',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 14,
    gap: 10,
  },
  playBtn: { width: 24, height: 32, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 32 },
  trackLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 13.5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  marker: {
    position: 'absolute',
    top: 10,
    width: 12,
    height: 12,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerInner: { width: 6, height: 6, borderRadius: 3, backgroundColor: C_WRONG },
  thumb: {
    position: 'absolute',
    top: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#00B8FF' },
  thumbMarker: { width: 12, height: 12, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  wedge: { flex: 1, height: 28, justifyContent: 'center' },
  wedgeInner: { height: KNOB_MAX, justifyContent: 'center' },
  wedgeSvg: { position: 'absolute', left: 0, top: (KNOB_MAX - WEDGE_H) / 2 },
  knob: { position: 'absolute', backgroundColor: '#00B8FF' },
})
