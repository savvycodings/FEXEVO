/** Normalized coordinates in the uncropped fitted view, from its top-left corner. */
export type Smart3DCrop = { zoom: number; left: number; top: number }
export type ViewportPoint = { x: number; y: number }
export const FIT: Smart3DCrop = { zoom: 1, left: 0, top: 0 }
export const MIN_ZOOM = 0.75
export const MAX_ZOOM = 4
export const clampPitch = (pitch: number) => Math.min(0.9, Math.max(-0.5, pitch))

export function pinchCrop(start: Smart3DCrop, anchor: ViewportPoint, focal: ViewportPoint, scale: number): Smart3DCrop {
  if (!Number.isFinite(scale) || scale <= 0 || ![anchor.x, anchor.y, focal.x, focal.y].every(Number.isFinite)) return start
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, start.zoom * scale))
  // Allow translation even when the whole frame fits; reserve a visible portion at either edge.
  const margin = 0.65 / zoom
  const max = 1 - 1 / zoom + margin
  const clamp = (pos: number) => Math.max(-margin, Math.min(max, pos))
  return {
    zoom,
    left: clamp(start.left + anchor.x / start.zoom - focal.x / zoom),
    top: clamp(start.top + anchor.y / start.zoom - focal.y / zoom),
  }
}

/** Move the camera above/below the same target without changing its distance. */
export function orbitCamera(distance: number, pitch: number, figureHeight: number) {
  const targetY = figureHeight * 0.5
  const rise = figureHeight * 0.05
  const elevation = Math.atan2(rise, distance) + clampPitch(pitch)
  const radius = Math.hypot(distance, rise)
  return { targetY, y: targetY + radius * Math.sin(elevation), z: radius * Math.cos(elevation) }
}
