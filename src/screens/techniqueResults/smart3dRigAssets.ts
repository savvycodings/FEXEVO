/**
 * Smart 3D rig asset slots by striking hand.
 *
 * Left / right are separate slots. Both currently require the same v13 GLB.
 * Mesh mirroring for right-hand presentation is disabled (`smart3dHandedRig.ts`).
 * When a dedicated right GLB ships, point `RIGGED_RIGHT` at it.
 */

const RIGGED_SHARED = require('../../../assets/smart3d/models/player-rigged-v13.glb') as number

const RIGGED_LEFT = RIGGED_SHARED
const RIGGED_RIGHT = RIGGED_SHARED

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

export function rigModuleIdForHand(hand: RigHand): number {
  return hand === 'left' ? RIGGED_LEFT : RIGGED_RIGHT
}

export function leftRigUsesRightFallback(): boolean {
  return RIGGED_LEFT === RIGGED_RIGHT
}
