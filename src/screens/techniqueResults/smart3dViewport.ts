import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  PanResponder,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native'

import { FIT, pinchCrop, type Smart3DCrop, type ViewportPoint as Point } from './smart3dCameraMath'

export { pinchCrop, type Smart3DCrop } from './smart3dCameraMath'
const CENTER: Point = { x: 0.5, y: 0.5 }

type Touch = GestureResponderEvent['nativeEvent']['touches'][number]
type Gesture =
  | { kind: 'drag'; id: Touch['identifier']; pageX: number; pageY: number }
  | { kind: 'pinch'; first: Touch['identifier']; second: Touch['identifier']; span: number; focal: Point }

type Options = {
  /** Horizontal change as a fraction of the untransformed gesture surface width. */
  onOrbit: (deltaFraction: number) => void
  /** Live 3D stages orbit in elevation; captured media can only move vertically. */
  onElevation?: (deltaFraction: number) => void
  moveMode?: boolean
  /**
   * When true, ignore vertical drag (no elevation / no crop pan).
   * Used on Player/Pro orbit so the stage only turns left–right.
   */
  lockVertical?: boolean
  initialCrop?: Smart3DCrop
  onInteractionActiveChange?: (active: boolean) => void
  onZoomChange: (crop: Smart3DCrop) => void
  onPinchActiveChange?: (active: boolean) => void
  claimOnStart?: boolean
  /**
   * When false, never steal the gesture — page ScrollViews can scroll over the stage.
   * Toggle on for drag-orbit / pinch-zoom.
   */
  orbitEnabled?: boolean
}

/** Attach the handlers to an empty, untransformed surface so locationX/Y stay in viewport space. */
export function useSmart3DViewport(options: Options) {
  const handlers = useRef(options)
  handlers.current = options
  const crop = useRef(options.initialCrop ?? FIT)
  const size = useRef({ width: 0, height: 0 })
  const gesture = useRef<Gesture | null>(null)
  const pinching = useRef(false)
  const interacting = useRef(false)

  const setPinching = useCallback((active: boolean) => {
    if (pinching.current === active) return
    pinching.current = active
    handlers.current.onPinchActiveChange?.(active)
  }, [])

  const finish = useCallback(() => {
    gesture.current = null
    setPinching(false)
    if (interacting.current) {
      interacting.current = false
      handlers.current.onInteractionActiveChange?.(false)
    }
  }, [setPinching])

  const changeCrop = useCallback((anchor: Point, focal: Point, scale: number) => {
    const old = crop.current
    const next = pinchCrop(old, anchor, focal, scale)
    if (next.zoom === old.zoom && next.left === old.left && next.top === old.top) return
    crop.current = next
    handlers.current.onZoomChange(next)
  }, [])
  const zoomBy = useCallback((scale: number) => changeCrop(CENTER, CENTER, scale), [changeCrop])

  const reset = useCallback(() => {
    finish()
    if (crop.current.zoom === 1 && crop.current.left === 0 && crop.current.top === 0) return
    crop.current = FIT
    handlers.current.onZoomChange(FIT)
  }, [finish])

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    if (width === size.current.width && height === size.current.height) return
    size.current = { width, height }
    // Keep the same normalized framing across device rotation; pixel offsets now use the new size.
    gesture.current = null
    handlers.current.onZoomChange(crop.current)
  }, [])

  useEffect(() => finish, [finish])

  const pan = useMemo(() => {
    const update = (event: GestureResponderEvent) => {
      const { touches } = event.nativeEvent
      const { width, height } = size.current
      setPinching(touches.length >= 2)
      const previous = gesture.current
      if (width <= 0 || height <= 0 || touches.length === 0 || touches.length > 2) {
        gesture.current = null
        return
      }

      const a = touches[0]!
      if (touches.length === 1) {
        if (previous?.kind === 'drag' && previous.id === a.identifier) {
          const dx = (a.pageX - previous.pageX) / width
          const dy = (a.pageY - previous.pageY) / height
          if (handlers.current.moveMode) {
            // Move-camera mode: allow pan, but honor vertical lock when set.
            if (handlers.current.lockVertical) {
              if (dx) changeCrop(CENTER, { x: CENTER.x + dx, y: CENTER.y }, 1)
            } else {
              changeCrop(CENTER, { x: CENTER.x + dx, y: CENTER.y + dy }, 1)
            }
          } else {
            if (dx) handlers.current.onOrbit(dx)
            if (dy && !handlers.current.lockVertical) {
              if (handlers.current.onElevation) handlers.current.onElevation(dy)
              else changeCrop(CENTER, { x: CENTER.x, y: CENTER.y + dy }, 1)
            }
          }
        }
        gesture.current = { kind: 'drag', id: a.identifier, pageX: a.pageX, pageY: a.pageY }
        return
      }

      const b = touches[1]!
      const span = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY)
      const focal = {
        x: (a.locationX + b.locationX) / (2 * width),
        y: (a.locationY + b.locationY) / (2 * height),
      }
      if (!Number.isFinite(span) || span < 1 || !Number.isFinite(focal.x) || !Number.isFinite(focal.y)) {
        gesture.current = null
        return
      }
      if (previous?.kind === 'pinch' && (
        (previous.first === a.identifier && previous.second === b.identifier) ||
        (previous.first === b.identifier && previous.second === a.identifier)
      )) {
        changeCrop(previous.focal, focal, span / previous.span)
      }
      gesture.current = { kind: 'pinch', first: a.identifier, second: b.identifier, span, focal }
    }

    const hasTwo = (event: GestureResponderEvent) => event.nativeEvent.touches.length >= 2
    const orbitOn = () => handlers.current.orbitEnabled !== false
    const wantsMove = (event: GestureResponderEvent, g: PanResponderGestureState) =>
      orbitOn() && (hasTwo(event) || Math.max(Math.abs(g.dx), Math.abs(g.dy)) > 6)

    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => orbitOn() && hasTwo(event),
      onStartShouldSetPanResponder: (event) =>
        orbitOn() && (Boolean(handlers.current.claimOnStart) || hasTwo(event)),
      onMoveShouldSetPanResponderCapture: wantsMove,
      onMoveShouldSetPanResponder: wantsMove,
      onPanResponderGrant: (event) => {
        interacting.current = true
        handlers.current.onInteractionActiveChange?.(true)
        update(event)
      },
      onPanResponderStart: update,
      onPanResponderMove: update,
      onPanResponderEnd: update,
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
      // Let ScrollView reclaim the gesture when orbit is off mid-drag.
      onPanResponderTerminationRequest: () => !orbitOn(),
    })
  }, [changeCrop, finish, setPinching])

  return { onLayout, panHandlers: pan.panHandlers, reset, zoomBy }
}
