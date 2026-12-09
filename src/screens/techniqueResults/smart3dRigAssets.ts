/**
 * Smart 3D rig asset slots.
 *
 * Ideal Form → legacy v13 (silver material path unchanged).
 * Your Shot  → Azure Champion skins with the same bone names; left/right
 *              GLBs already parent AXEVO_Racket under the striking hand.
 */

/** Ideal Form figure — do not swap for Champion skins. */
export const RIGGED_IDEAL = require('../../../assets/smart3d/models/player-rigged-v13.glb') as number

const RIGGED_LEFT = require('../../../assets/smart3d/models/azure-champion-left.glb') as number
const RIGGED_RIGHT = require('../../../assets/smart3d/models/azure-champion-right.glb') as number

export type RigHand = 'left' | 'right'

export function rigHandFromSide(side: 'LEFT' | 'RIGHT' | null | undefined): RigHand {
  return side === 'LEFT' ? 'left' : 'right'
}

export function rigHandFromProfile(profileHand: unknown, fallback: RigHand = 'right'): RigHand {
  const raw = profileHand == null ? '' : String(profileHand).trim().toLowerCase()
  if (raw === 'left' || raw === 'l' || raw === 'lh' || raw.includes('left')) return 'left'
  if (raw === 'right' || raw === 'r' || raw === 'rh' || raw.includes('right')) return 'right'
  return fallback
}

/** Your Shot skinned mesh for this striking hand. */
export function rigModuleIdForHand(hand: RigHand): number {
  return hand === 'left' ? RIGGED_LEFT : RIGGED_RIGHT
}

export function idealRigModuleId(): number {
  return RIGGED_IDEAL
}

export function leftRigUsesRightFallback(): boolean {
  return RIGGED_LEFT === RIGGED_RIGHT
}
