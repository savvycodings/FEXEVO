/**
 * Authored Ideal Form motion from the reference build.
 * Display only: nine right-handed swings. Nothing here is used for scoring.
 */
import { Asset } from 'expo-asset'

export const AUTHORED_IDEAL_GLB = require('../../../assets/smart3d/ideal-authored/ideal.glb') as number
const MOTION = require('../../../assets/smart3d/ideal-authored/ideal-motion-v1.bin') as number

/** GLB skin joint order. Each frame stores 22 bone matrices, then one racket matrix. */
export const AUTHORED_JOINTS = [
  'Hips',
  'Spine',
  'Spine1',
  'Chest',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightShoulder',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
  'RightToeBase',
] as const

export type AuthoredClip = {
  name: string
  fps: number
  frames: number
  hit: number
  grip: 'continental' | 'forehand' | 'backhand'
  /** 22 bone matrices per frame, column-major, 16 floats each. */
  bones: Float32Array
  /** Support-hand open amount per frame. -1 means the hand is released. */
  weights: Float32Array
}

const SHOTS: Record<string, string> = {
  'forehand volley': 'Forehand volley',
  forehand_volley: 'Forehand volley',
  'forehand drive': 'Forehand drive',
  forehand_drive: 'Forehand drive',
  'backhand drive': 'Backhand drive',
  backhand_drive: 'Backhand drive',
  bandeja: 'Bandeja',
  'backhand volley': 'Backhand volley',
  backhand_volley: 'Backhand volley',
  'forehand lob': 'Forehand lob',
  forehand_lob: 'Forehand lob',
  'backhand lob': 'Backhand lob',
  backhand_lob: 'Backhand lob',
  smash: 'Smash',
  'slice serve': 'Slice serve',
  slice_serve: 'Slice serve',
}

/** The authored swing for this shot, or null when the library has none. Never substitutes another shot. */
export function authoredShotName(label: string | null | undefined): string | null {
  const text = String(label ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+\d+$/, '')
    .replace(/\s+/g, ' ')
  if (!text) return null
  return SHOTS[text] ?? SHOTS[text.replace(/ /g, '_')] ?? null
}

let library: Promise<Record<string, AuthoredClip>> | null = null

export function loadAuthoredLibrary(): Promise<Record<string, AuthoredClip>> {
  if (!library) {
    library = (async () => {
      const asset = Asset.fromModule(MOTION)
      await asset.downloadAsync()
      if (!asset.localUri) throw new Error('Ideal motion is missing')
      const res = await fetch(asset.localUri)
      if (!res.ok) throw new Error('Ideal motion failed to load')
      const data = await res.arrayBuffer()
      const view = new DataView(data)
      if (view.getUint32(0, false) !== 0x41584d31) throw new Error('Unexpected ideal motion format')
      const length = view.getUint32(4, true)
      const index = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 8, length))) as Record<
        string,
        { frames: number; fps: number; hit: number; grip: AuthoredClip['grip'] }
      >
      let start = 8 + length
      const clips: Record<string, AuthoredClip> = {}
      for (const [name, row] of Object.entries(index)) {
        const bones = new Float32Array(data, start, row.frames * 368)
        start += row.frames * 1472
        const weights = new Float32Array(data, start, row.frames)
        start += row.frames * 4
        clips[name] = { name, fps: row.fps, frames: row.frames, hit: row.hit, grip: row.grip, bones, weights }
      }
      if (start !== data.byteLength || Object.keys(clips).length !== 9) throw new Error('Ideal motion length')
      return clips
    })().catch((err) => {
      library = null
      throw err
    })
  }
  return library
}

export function authoredDurationSeconds(clip: AuthoredClip): number {
  return Math.max(0.35, (clip.frames - 1) / clip.fps)
}
