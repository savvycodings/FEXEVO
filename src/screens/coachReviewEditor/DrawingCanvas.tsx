import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Image, PanResponder, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { hitStroke, nextId, pointsToPath, STROKE_WIDTH, toneColor, type Point, type Stroke, type Tone } from './moments'

export type Tool = 'pencil' | 'eraser' | null
export type Zoom = { scale: number; x: number; y: number }

export const ZOOM_STEPS = [1, 1.5, 2, 3] as const
export const ZOOM_MIN = ZOOM_STEPS[0]
export const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1]!

export function clampZoom(zoom: Zoom, width: number, height: number): Zoom {
  const maxX = (width * (zoom.scale - 1)) / 2
  const maxY = (height * (zoom.scale - 1)) / 2
  return {
    scale: zoom.scale,
    x: Math.max(-maxX, Math.min(maxX, zoom.x)),
    y: Math.max(-maxY, Math.min(maxY, zoom.y)),
  }
}

export function StrokeLayer({ strokes, width, height }: { strokes: Stroke[]; width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {strokes.map((s) => (
        <Path
          key={s.id}
          d={pointsToPath(s.points)}
          stroke={toneColor(s.tone)}
          strokeWidth={s.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
    </Svg>
  )
}

type Props = {
  width: number
  height: number
  children: ReactNode
  savedImage: string | null
  strokes: Stroke[]
  tool: Tool
  tone: Tone
  zoom: Zoom
  onZoom: (zoom: Zoom) => void
  onAddStroke: (stroke: Stroke) => void
  onEraseStroke: (id: string) => void
  onGesture: (active: boolean) => void
}

export function DrawingCanvas(props: Props) {
  const { width, height, children, savedImage, strokes, tool, zoom } = props
  const live = useRef(props)
  live.current = props
  const [draft, setDraft] = useState<Stroke | null>(null)
  const draftRef = useRef<Stroke | null>(null)
  const origin = useRef<Point>({ x: 0, y: 0 })
  const zoomStart = useRef<Zoom>(zoom)
  const pinching = useRef(false)
  /** Set once a second finger lands, so the rest of that touch can't draw, erase, or pan. */
  const multiTouch = useRef(false)
  const erased = useRef(false)
  const pinchStart = useRef<{ zoom: Zoom; focal: Point }>({ zoom, focal: { x: 0, y: 0 } })

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .runOnJS(true)
        .onStart((e) => {
          pinching.current = true
          multiTouch.current = true
          draftRef.current = null
          setDraft(null)
          pinchStart.current = { zoom: live.current.zoom, focal: { x: e.focalX, y: e.focalY } }
          live.current.onGesture(true)
        })
        .onUpdate((e) => {
          const { width: w, height: h, onZoom } = live.current
          const { zoom: s, focal } = pinchStart.current
          const scale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, s.scale * e.scale))
          // Keep the point that started under the fingers under them as they move.
          const cx = (focal.x - w / 2 - s.x) / s.scale
          const cy = (focal.y - h / 2 - s.y) / s.scale
          onZoom(
            clampZoom(
              { scale, x: e.focalX - w / 2 - cx * scale, y: e.focalY - h / 2 - cy * scale },
              w,
              h
            )
          )
        })
        .onFinalize(() => {
          if (!pinching.current) return
          pinching.current = false
          const { zoom: z, onZoom, onGesture } = live.current
          if (z.scale < ZOOM_MIN + 0.05) onZoom({ scale: ZOOM_MIN, x: 0, y: 0 })
          onGesture(false)
        }),
    []
  )

  const responder = useMemo(() => {
    const toContent = (x: number, y: number): Point => {
      const { zoom: z, width: w, height: h } = live.current
      return {
        x: (x - w / 2 - z.x) / z.scale + w / 2,
        y: (y - h / 2 - z.y) / z.scale + h / 2,
      }
    }
    const erase = (p: Point) => {
      const { strokes: list, zoom: z, onEraseStroke } = live.current
      const hit = hitStroke(list, p, 12 / z.scale)
      if (hit) onEraseStroke(hit.id)
    }
    const finish = () => {
      if (multiTouch.current) {
        draftRef.current = null
        setDraft(null)
        if (!pinching.current) live.current.onGesture(false)
        return
      }
      if (live.current.tool === 'eraser' && !erased.current) {
        erase(toContent(origin.current.x, origin.current.y))
      }
      const done = draftRef.current
      draftRef.current = null
      setDraft(null)
      if (done) live.current.onAddStroke(done)
      live.current.onGesture(false)
    }
    const wants = () => live.current.tool != null || live.current.zoom.scale > 1
    return PanResponder.create({
      onStartShouldSetPanResponder: wants,
      onMoveShouldSetPanResponder: wants,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        const { tool: t, tone, zoom: z, onGesture } = live.current
        multiTouch.current = pinching.current || e.nativeEvent.touches.length > 1
        erased.current = false
        origin.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }
        zoomStart.current = z
        onGesture(true)
        const p = toContent(origin.current.x, origin.current.y)
        if (t === 'pencil' && !multiTouch.current) {
          draftRef.current = { id: nextId(), points: [p], tone, width: STROKE_WIDTH / z.scale }
          setDraft(draftRef.current)
        }
      },
      onPanResponderMove: (e, g) => {
        if (e.nativeEvent.touches.length > 1) multiTouch.current = true
        if (multiTouch.current) {
          if (draftRef.current) {
            draftRef.current = null
            setDraft(null)
          }
          return
        }
        const { tool: t, width: w, height: h, onZoom } = live.current
        const p = toContent(origin.current.x + g.dx, origin.current.y + g.dy)
        if (t === 'pencil' && draftRef.current) {
          const pts = draftRef.current.points
          const last = pts[pts.length - 1]!
          if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5) return
          draftRef.current = { ...draftRef.current, points: [...pts, p] }
          setDraft(draftRef.current)
        } else if (t === 'eraser') {
          // Wait for a real drag so the first finger of a pinch doesn't erase.
          if (!erased.current && Math.hypot(g.dx, g.dy) < 8) return
          if (!erased.current) erase(toContent(origin.current.x, origin.current.y))
          erased.current = true
          erase(p)
        } else if (t == null) {
          const s = zoomStart.current
          onZoom(clampZoom({ scale: s.scale, x: s.x + g.dx, y: s.y + g.dy }, w, h))
        }
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: () => {
        erased.current = true
        finish()
      },
    })
  }, [])

  const shown = draft ? [...strokes, draft] : strokes
  const interactive = tool != null || zoom.scale > 1

  return (
    <GestureDetector gesture={pinch}>
    <View style={[styles.clip, { width, height }]} collapsable={false}>
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }] },
        ]}
      >
        {children}
        {savedImage ? (
          <Image source={{ uri: savedImage }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : null}
        <StrokeLayer strokes={shown} width={width} height={height} />
      </View>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents={interactive ? 'auto' : 'none'}
        {...responder.panHandlers}
      />
    </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', backgroundColor: '#000000' },
})
