/**
 * Smart 3D rig asset slots.
 *
 * Ideal Form → AXEVO Odin (Attached Ears): full-detail CC rig, converted once so
 *              its 22 driven bones use the same names / identity bind axes as v13
 *              (all other CC bones — fingers, twists, face — ride along unchanged).
 *              Previous figure: player-rigged-v13.glb (kept in assets for rollback).
 * Your Shot  → AXEVO Silver (Open Hands), same one-time bone conversion as Ideal Form.
 *              Left/right GLBs parent AXEVO_Racket (carried over from the Azure Champion
 *              racket) under the striking hand. Previous: azure-champion-*.glb (kept for rollback).
 */

/**
 * Ideal Form figure — AXEVO Padel Men Navy (same Odin rig, with the racket in hand).
 * The racket is parented to the striking hand, so there is one GLB per hand.
 * Previous racket-less figure: ideal-odin.glb (kept for rollback).
 */
export const RIGGED_IDEAL = require('../../../assets/smart3d/models/ideal-navy-right.glb') as number
const RIGGED_IDEAL_LEFT = require('../../../assets/smart3d/models/ideal-navy-left.glb') as number

const RIGGED_LEFT = require('../../../assets/smart3d/models/your-shot-silver-left.glb') as number
const RIGGED_RIGHT = require('../../../assets/smart3d/models/your-shot-silver-right.glb') as number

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

/** Ideal Form skinned mesh; racket in the right hand unless the player is left-handed. */
export function idealRigModuleId(hand: RigHand = 'right'): number {
  return hand === 'left' ? RIGGED_IDEAL_LEFT : RIGGED_IDEAL
}

export function leftRigUsesRightFallback(): boolean {
  return RIGGED_LEFT === RIGGED_RIGHT
}
