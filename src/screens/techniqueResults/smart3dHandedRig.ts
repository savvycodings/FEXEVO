/**
 * Handed mesh presentation (left default vs mirrored right).
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * The on-disk v13 GLB has the racket baked on the **left**. For right-handed
 * shots we mirror the *mesh only* (scale.x = −1) and **remap bone lookups**
 * so MediaPipe LEFT_* still drives the visually-left limb (and RIGHT_* the
 * visually-right / racket limb). The shot / aligned pose is NEVER L/R-swapped.
 *
 * LEFT  = default, untouched linking (what we had before any handed work).
 * RIGHT = mirror mesh + swapped bone map keys (this module).
 *
 * REVERT
 * ------
 * Set `USE_MIRRORED_RIGHT_MODEL = false` below — Compare falls back to the
 * default (left) path for every shot. No other files need editing.
 *
 * Do not re-introduce pose L/R renaming or “mirror the shot”.
 */

import * as THREE from 'three'

/**
 * Kill switch. `false` = never mirror; right-handed shots use the default
 * left model path (anatomical bone names, no scale flip).
 */
/** Off — mirror path reverted; left default linking is used for all shots. */
export const USE_MIRRORED_RIGHT_MODEL = false

/** True when this striking side should use the mirrored-right presentation. */
export function useMirroredRightPresentation(side: 'LEFT' | 'RIGHT' | null | undefined): boolean {
  return USE_MIRRORED_RIGHT_MODEL && side === 'RIGHT'
}

/** Swap Mixamo-style Left* / Right* bone names. Non-sided names unchanged. */
export function swapBoneSideName(name: string): string {
  if (name.startsWith('Left')) return `Right${name.slice(4)}`
  if (name.startsWith('Right')) return `Left${name.slice(5)}`
  return name
}

/**
 * Remap skeleton lookup maps so IK still says LEFT→Left* while the *values*
 * point at the opposite physical bones. After scale.x = −1 those opposite
 * bones sit on the visual side that matches the (unmirrored) shot.
 */
export function remapSkeletonMapsForMirror<T>(map: Map<string, T>): Map<string, T> {
  const out = new Map<string, T>()
  for (const [name, value] of map) {
    out.set(swapBoneSideName(name), value)
  }
  return out
}

/**
 * One-shot at bind/prepare: set scale (optional mirror X) and plant/center from
 * the bind-pose bbox. Call ONLY while bones are at bind — never every Play frame
 * (posed bbox recentering makes the figure orbit).
 */
export function applyHandedRootScale(
  root: THREE.Object3D,
  baseScale: number,
  mirrored: boolean
): THREE.Vector3 {
  if (mirrored) root.scale.set(-baseScale, baseScale, baseScale)
  else root.scale.setScalar(baseScale)
  root.position.set(0, 0, 0)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const center = box.getCenter(new THREE.Vector3())
  const pos = new THREE.Vector3(-center.x, -box.min.y, -center.z)
  root.position.copy(pos)
  return pos
}

/** Per-frame / reset: restore the frozen prepare scale + plant. No bbox math. */
export function restoreHandedRootTransform(
  root: THREE.Object3D,
  baseScale: number,
  basePos: THREE.Vector3,
  mirrored: boolean
): void {
  if (mirrored) root.scale.set(-baseScale, baseScale, baseScale)
  else root.scale.setScalar(baseScale)
  root.position.copy(basePos)
}

/** Negative scale flips winding — use double-sided mats so the racket stays visible. */
export function applyHandedMaterials(root: THREE.Object3D, mirrored: boolean): void {
  if (!mirrored) return
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of mats) {
      if (mat && 'side' in mat) (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    }
  })
}
