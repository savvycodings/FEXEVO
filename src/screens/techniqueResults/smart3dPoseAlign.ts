import * as THREE from 'three'
import type { LandmarkPoint, PoseFrameRow, WorldLandmarkPoint } from '../../lib/techniquePose'
import { worldToChar } from './smart3dBones'
import type { RigCalibration } from './smart3dRigCalib'

const JOINTS = [
  'NOSE',
  'LEFT_EAR',
  'RIGHT_EAR',
  'LEFT_SHOULDER',
  'RIGHT_SHOULDER',
  'LEFT_ELBOW',
  'RIGHT_ELBOW',
  'LEFT_WRIST',
  'RIGHT_WRIST',
  'LEFT_HIP',
  'RIGHT_HIP',
  'LEFT_KNEE',
  'RIGHT_KNEE',
  'LEFT_ANKLE',
  'RIGHT_ANKLE',
  'LEFT_HEEL',
  'RIGHT_HEEL',
  'LEFT_FOOT_INDEX',
  'RIGHT_FOOT_INDEX',
] as const

export type AlignedJointName = (typeof JOINTS)[number]

/**
 * MediaPipe pose mapped into v13 figure / meshFlip local space:
 * - Y up, +Z forward (after meshFlip the character faces this stick)
 * - Scale/offset registered to RigCalibration hips/feet
 */
export type AlignedPose = {
  joints: Map<string, THREE.Vector3>
  hipHeight: number
  standHipHeight: number
  fromWorld: boolean
  /** Uniform scale MP → rig meters. */
  scale: number
  /**
   * How far the trunk is tilted from true vertical, in the front/back plane (radians). The
   * torso-based frame always stands the trunk upright, so a crouching, leaning player had his
   * legs swung forward instead; this is the angle that puts gravity back on the Y axis.
   */
  leanPitch?: number
  /** Your Shot: racket long-axis direction in this stick's space, when the box track has one. */
  racketDir?: THREE.Vector3
}

const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _fwd = new THREE.Vector3()
const _tmp = new THREE.Vector3()

function okWorld(p: WorldLandmarkPoint | undefined): p is WorldLandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && Number.isFinite(p!.z)
}

/** Analyzer depth_prior, or synthesize from landmark z + world z for older analyses. */
function depthPriorZ(row: PoseFrameRow, name: string): number | null {
  const prior = row.depth_prior?.[name]
  if (prior && Number.isFinite(prior.z)) return prior.z
  const imgZ = row.landmarks[name]?.z
  const wrZ = row.world?.[name]?.z
  if (typeof imgZ === 'number' && Number.isFinite(imgZ) && typeof wrZ === 'number' && Number.isFinite(wrZ)) {
    return 0.55 * imgZ + 0.45 * wrZ
  }
  if (typeof imgZ === 'number' && Number.isFinite(imgZ)) return imgZ
  if (typeof wrZ === 'number' && Number.isFinite(wrZ)) return wrZ
  return null
}

/**
 * Stretch a foreshortened parent→child segment toward `targetLen`.
 * If the segment is mostly collapsed in the image plane, bias the extension into
 * `fwd` (depth) so knees go *back* (athletic crouch) instead of folding into a sit.
 */
function restoreSegmentLength(
  parent: THREE.Vector3,
  child: THREE.Vector3,
  targetLen: number,
  fwd: THREE.Vector3,
  up: THREE.Vector3
) {
  if (!(targetLen > 1e-4)) return
  const d = child.clone().sub(parent)
  const len = d.length()
  if (len < 1e-6) {
    // No direction — place child down+back relative to parent.
    child.copy(parent).addScaledVector(up, -targetLen * 0.75).addScaledVector(fwd, -targetLen * 0.35)
    return
  }
  if (len >= targetLen * 0.88) return
  const dir = d.multiplyScalar(1 / len)
  // Mix current direction with a crouch-friendly down+back when highly collapsed.
  const collapse = 1 - len / targetLen
  const prefer = up.clone().multiplyScalar(-0.7).addScaledVector(fwd, -0.55).normalize()
  dir.lerp(prefer, collapse * 0.55).normalize()
  child.copy(parent).addScaledVector(dir, targetLen)
}

/**
 * Arm length restore: keep reach direction (swing plane), optionally blend toward a
 * world-mapped child hint when the image segment is heavily foreshortened.
 * Unlike legs, do NOT bias down+back (that creates a fake droop).
 */
function restoreSegmentLengthReach(
  parent: THREE.Vector3,
  child: THREE.Vector3,
  targetLen: number,
  worldChildHint: THREE.Vector3 | null
) {
  if (!(targetLen > 1e-4)) return
  const d = child.clone().sub(parent)
  const len = d.length()
  if (len < 1e-6) {
    if (worldChildHint) {
      const hint = worldChildHint.clone().sub(parent)
      if (hint.lengthSq() > 1e-8) {
        child.copy(parent).addScaledVector(hint.normalize(), targetLen)
        return
      }
    }
    return
  }
  if (len >= targetLen * 0.88) return
  const dir = d.multiplyScalar(1 / len)
  if (worldChildHint) {
    const hint = worldChildHint.clone().sub(parent)
    if (hint.lengthSq() > 1e-8) {
      const collapse = 1 - len / targetLen
      dir.lerp(hint.normalize(), collapse * 0.45).normalize()
    }
  }
  child.copy(parent).addScaledVector(dir, targetLen)
}

function okImg(p: LandmarkPoint | undefined): p is LandmarkPoint {
  return Boolean(p) && Number.isFinite(p!.x) && Number.isFinite(p!.y) && (p!.visibility ?? 1) >= 0.15
}

function gatherImage(row: PoseFrameRow): Map<string, THREE.Vector3> | null {
  const pts = new Map<string, THREE.Vector3>()
  for (const name of JOINTS) {
    const p = row.landmarks[name]
    if (!okImg(p)) continue
    // Image XY = silhouette. Stronger MP image-z as a monocular depth prior (kitchen-sink):
    // foreshortened knees often carry useful relative Z even when XY looks "short".
    const zBoost = name.includes('KNEE') || name.includes('ANKLE') || name.includes('HIP') ? 0.85 : 0.55
    // A clip without world data carries its own measured aspect + depth gain (image_calib), so
    // legs/arms are not squashed or over-deepened by a one-size-fits-all guess.
    const cal = row.image_calib
    const xScale = cal ? 2.0 * cal.aspect : 1.4
    const zScale = cal ? xScale * cal.zGain : zBoost
    pts.set(name, new THREE.Vector3(-(p.x - 0.5) * xScale, -(p.y - 0.55) * 2.0, (p.z ?? 0) * zScale))
  }
  if (pts.has('LEFT_HIP') && pts.has('RIGHT_HIP') && pts.has('LEFT_SHOULDER') && pts.has('RIGHT_SHOULDER')) {
    return pts
  }
  return null
}

function gatherWorld(row: PoseFrameRow): Map<string, THREE.Vector3> | null {
  if (!row.world || Object.keys(row.world).length < 8) return null
  const pts = new Map<string, THREE.Vector3>()
    for (const name of JOINTS) {
      const w = row.world[name]
      if (!okWorld(w)) continue
      const [x, y, z] = worldToChar(w)
      pts.set(name, new THREE.Vector3(x, y, z))
    }
    if (pts.has('LEFT_HIP') && pts.has('RIGHT_HIP') && pts.has('LEFT_SHOULDER') && pts.has('RIGHT_SHOULDER')) {
    return pts
  }
  return null
}

function gatherRaw(
  row: PoseFrameRow,
  preferImage: boolean
): { pts: Map<string, THREE.Vector3>; fromWorld: boolean } | null {
  // Mesh retarget should follow the visible shot silhouette. Raw world landmarks on
  // single-camera padel clips often map a forward swing into a coronal "jumping jack".
  if (preferImage) {
    const image = gatherImage(row)
    if (image) return { pts: image, fromWorld: false }
    const world = gatherWorld(row)
    if (world) return { pts: world, fromWorld: true }
    return null
  }
  const world = gatherWorld(row)
  if (world) return { pts: world, fromWorld: true }
  const image = gatherImage(row)
  if (image) return { pts: image, fromWorld: false }
  return null
}

export type AlignOpts = {
  /** Fallback hip height if no calib. */
  figureH?: number
  calib?: RigCalibration | null
  /**
   * When the GLB is shown under Ry(180°), register stick XZ to the flipped hip
   * so the stick sits on the character instead of behind it.
   */
  mirrorXZ?: boolean
  /**
   * Prefer image landmarks for mesh IK (default true). World is fallback only.
   */
  preferImage?: boolean
  /**
   * Clip-locked uniform scale (rig meters / MP units). When set, crouch/lean no longer
   * re-inflate the stick — hips can drop; only feet stay planted.
   */
  lockedScale?: number
  /**
   * 0..1: how much of the measured trunk lean to apply (see estimateClipLeanWeight). Lean is only
   * visible to a single camera from the side; 0 (default) leaves the pose exactly as before.
   */
  leanWeight?: number
  /**
   * +1 / -1 = which way the player faces in the image (+x / -x), 0/undefined = unknown (see
   * estimateClipFacing). Needed to turn image x into "forward" for followImageSagittal.
   */
  facingSign?: number
  /** Your Shot, only if the clip passes the camera fit in §5.1. */
  playerGravity?: boolean
  playerHomeYaw?: number
}

const FOOT_JOINTS = [
  'LEFT_ANKLE',
  'RIGHT_ANKLE',
  'LEFT_HEEL',
  'RIGHT_HEEL',
  'LEFT_FOOT_INDEX',
  'RIGHT_FOOT_INDEX',
] as const

/**
 * Build hip-facing orthonormal basis and project into rig-registered space.
 */
export function alignPoseFrame(row: PoseFrameRow, opts: AlignOpts | number = {}): AlignedPose | null {
  const options: AlignOpts = typeof opts === 'number' ? { figureH: opts } : opts
  const figureH = options.figureH ?? 1.8
  const calib = options.calib ?? null
  const mirrorXZ = options.mirrorXZ === true
  const preferImage = options.preferImage !== false

  const raw = gatherRaw(row, preferImage)
  if (!raw) return null
  const { pts, fromWorld } = raw

  const hipL = pts.get('LEFT_HIP')!
  const hipR = pts.get('RIGHT_HIP')!
  const shL = pts.get('LEFT_SHOULDER')!
  const shR = pts.get('RIGHT_SHOULDER')!

  const hipMid = _tmp.copy(hipL).add(hipR).multiplyScalar(0.5).clone()
  const shMid = shL.clone().add(shR).multiplyScalar(0.5)

  _right.copy(hipR).sub(hipL).normalize()
  _up.copy(shMid).sub(hipMid).normalize()
  _fwd.copy(_right).cross(_up)
  if (_fwd.lengthSq() < 1e-8) {
    _fwd.set(0, 0, 1)
  } else {
    _fwd.normalize()
  }
  _up.copy(_fwd).cross(_right).normalize()
  _right.copy(_up).cross(_fwd).normalize()

  const aligned = new Map<string, THREE.Vector3>()
  let minY = Infinity
  for (const [name, p] of pts) {
    const d = p.clone().sub(hipMid)
    const v = new THREE.Vector3(d.dot(_right), d.dot(_up), d.dot(_fwd))
    aligned.set(name, v)
    minY = Math.min(minY, v.y)
  }

  const aHipL = aligned.get('LEFT_HIP')!
  const aHipR = aligned.get('RIGHT_HIP')!
  const aHipMid = aHipL.clone().add(aHipR).multiplyScalar(0.5)
  const anL = aligned.get('LEFT_ANKLE')
  const anR = aligned.get('RIGHT_ANKLE')
  // Floor from heels/toes when present so ankles aren't planted while heels hang below the soles.
  let mpFloorY = minY
  let footN = 0
  for (const name of FOOT_JOINTS) {
    const p = aligned.get(name)
    if (!p) continue
    footN++
    mpFloorY = Math.min(mpFloorY, p.y)
  }
  if (footN === 0 && anL && anR) mpFloorY = 0.5 * (anL.y + anR.y)
  const mpHipH = Math.max(0.15, aHipMid.y - mpFloorY)

  // Scale: prefer clip-locked (stable through crouch/depth). Else shoulder span
  // (less crouch-sensitive than hip→floor). Last resort: per-frame hip height.
  const targetHipH = calib?.hipHeight ?? figureH * 0.52
  const targetSoleY = calib?.soleY ?? 0
  const aShL = aligned.get('LEFT_SHOULDER')
  const aShR = aligned.get('RIGHT_SHOULDER')
  const mpShoulderW =
    aShL && aShR ? Math.max(1e-3, aShL.distanceTo(aShR)) : Math.max(1e-3, mpHipH * 0.42)
  const targetShoulderW = calib
    ? Math.max(0.12, calib.bones.leftUpperArm.distanceTo(calib.bones.rightUpperArm))
    : figureH * 0.22
  const scale =
    typeof options.lockedScale === 'number' && options.lockedScale > 1e-6
      ? options.lockedScale
      : calib
        ? targetShoulderW / mpShoulderW
        : targetHipH / mpHipH

  const out = new Map<string, THREE.Vector3>()
  for (const [name, v] of aligned) {
    out.set(
      name,
      new THREE.Vector3(
        (v.x - aHipMid.x) * scale,
        (v.y - mpFloorY) * scale + targetSoleY,
        (v.z - aHipMid.z) * scale
      )
    )
  }

  // Plant lowest foot marker on the sole (heels often sit below ankles).
  let outFloor = Infinity
  for (const name of FOOT_JOINTS) {
    const p = out.get(name)
    if (p) outFloor = Math.min(outFloor, p.y)
  }
  if (Number.isFinite(outFloor)) {
    const lift = targetSoleY - outFloor
    if (Math.abs(lift) > 1e-5) {
      for (const p of out.values()) p.y += lift
    }
  }

  // Register mid-hip XZ onto the skeleton.
  if (calib) {
    const oL = out.get('LEFT_HIP')!
    const oR = out.get('RIGHT_HIP')!
    const oMid = oL.clone().add(oR).multiplyScalar(0.5)
    const tx = mirrorXZ ? -calib.hipMid.x : calib.hipMid.x
    const tz = mirrorXZ ? -calib.hipMid.z : calib.hipMid.z
    const dx = tx - oMid.x
    const dz = tz - oMid.z
    for (const p of out.values()) {
      p.x += dx
      p.z += dz
    }
  }

  const oL = out.get('LEFT_HIP')!
  const oR = out.get('RIGHT_HIP')!
  const hipHeight = 0.5 * (oL.y + oR.y) - targetSoleY

  // Gravity (+Y in both the image and char-world raw spaces) seen from the torso frame.
  const leanPitch = Math.atan2(_fwd.y, _up.y)

  return {
    joints: out,
    hipHeight,
    standHipHeight: targetHipH,
    fromWorld,
    scale,
    leanPitch,
  }
}

const MAX_LEAN_RAD = THREE.MathUtils.degToRad(55)

/**
 * Tilt the whole stick about the mid-hip so true vertical is Y again: the trunk leans as far as
 * the player's does, and the legs hang from the pelvis instead of being dragged forward with it.
 * Feet are re-planted afterwards.
 */
function applyGravityLean(pose: AlignedPose, leanPitch: number | undefined, options: AlignOpts): AlignedPose {
  if (leanPitch == null || !Number.isFinite(leanPitch)) return pose
  const weight = THREE.MathUtils.clamp(options.leanWeight ?? 0, 0, 1)
  if (weight <= 0) return pose
  const phi = THREE.MathUtils.clamp(leanPitch, -MAX_LEAN_RAD, MAX_LEAN_RAD) * weight
  if (Math.abs(phi) < 1e-3) return pose
  const l = pose.joints.get('LEFT_HIP')
  const r = pose.joints.get('RIGHT_HIP')
  if (!l || !r) return pose
  const mid = l.clone().add(r).multiplyScalar(0.5)
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, p] of pose.joints) {
    const dy = p.y - mid.y
    const dz = p.z - mid.z
    joints.set(name, new THREE.Vector3(p.x, mid.y + dy * c + dz * s, mid.z - dy * s + dz * c))
  }
  const soleY = options.calib?.soleY ?? 0
  let floorY = Infinity
  for (const name of FOOT_JOINTS) {
    const p = joints.get(name)
    if (p) floorY = Math.min(floorY, p.y)
  }
  if (Number.isFinite(floorY)) {
    const lift = soleY - floorY
    for (const p of joints.values()) p.y += lift
  }
  const nl = joints.get('LEFT_HIP')!
  const nr = joints.get('RIGHT_HIP')!
  return { ...pose, joints, hipHeight: 0.5 * (nl.y + nr.y) - soleY, leanPitch: phi }
}

/**
 * GLOBAL DEPTH RULE — "what the camera sees in its own plane beats what it guesses in depth".
 *
 * Single-camera depth (MediaPipe image z, and world z for a distant player) is noisy; a leg or arm
 * can come out 20-50° too far forward/back while its on-screen shape is right. But when the camera
 * looks at the player from the side, the front/back swing of every limb bone lies IN the image
 * plane and is measured directly. So for each bone (thigh, shin, upper arm, forearm) the
 * front/back angle is pulled toward the angle read off the image, as far as the clip is side-on
 * (`leanWeight`) and the bone is long enough on screen to trust. Bone length and the sideways (x)
 * component are untouched; from the front/back (weight 0) this is a no-op, so those views keep
 * their existing depth handling.
 */
/**
 * How much a clip counts as truly side-on for the in-image-plane limb rule. 3/4 views (lean weight
 * ~0.3) don't show the front/back angles reliably, so they keep the foreshortening depth fill
 * instead; the hand-over is smooth (no clip jumps between the two behaviours).
 */
function sideOnWeight(lean: number | undefined): number {
  const x = THREE.MathUtils.clamp(((lean ?? 0) - 0.25) / 0.4, 0, 1)
  return x * x * (3 - 2 * x)
}

function followImageSagittal(pose: AlignedPose, row: PoseFrameRow, options: AlignOpts): AlignedPose {
  const weight = sideOnWeight(options.leanWeight)
  const facing = options.facingSign ?? 0
  if (weight <= 0.02 || facing === 0) return pose
  const lm = row.landmarks
  const aspect = row.image_calib?.aspect ?? 0.5625
  const sH = lm.LEFT_SHOULDER
  const sR = lm.RIGHT_SHOULDER
  const hL = lm.LEFT_HIP
  const hR = lm.RIGHT_HIP
  if (!okImg(sH) || !okImg(sR) || !okImg(hL) || !okImg(hR)) return pose
  const torsoImg = Math.hypot(
    ((sH.x + sR.x) / 2 - (hL.x + hR.x) / 2) * aspect,
    (sH.y + sR.y) / 2 - (hL.y + hR.y) / 2
  )
  if (torsoImg < 1e-3) return pose

  const joints = new Map<string, THREE.Vector3>()
  for (const [name, p] of pose.joints) joints.set(name, p.clone())

  // Bone lengths relative to the trunk, to tell a long (reliable) projection from a foreshortened one.
  const chains: Array<{ names: [string, string, string]; frac: [number, number]; carry: Record<string, string[]> }> = []
  for (const side of ['LEFT', 'RIGHT'] as const) {
    chains.push({
      names: [`${side}_HIP`, `${side}_KNEE`, `${side}_ANKLE`],
      frac: [0.9, 0.85],
      carry: { [`${side}_ANKLE`]: [`${side}_HEEL`, `${side}_FOOT_INDEX`] },
    })
    chains.push({
      names: [`${side}_SHOULDER`, `${side}_ELBOW`, `${side}_WRIST`],
      frac: [0.6, 0.5],
      carry: {},
    })
  }

  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  let changed = false
  for (const chain of chains) {
    for (let i = 0; i < 2; i++) {
      const fromName = chain.names[i]!
      const toName = chain.names[i + 1]!
      const a = lm[fromName]
      const b = lm[toName]
      const pa = joints.get(fromName)
      const pb = joints.get(toName)
      if (!okImg(a) || !okImg(b) || !pa || !pb) continue
      const fwdImg = facing * (b.x - a.x) * aspect
      const downImg = b.y - a.y
      const imgLen = Math.hypot(fwdImg, downImg)
      // trust ramps in between 25 % and 75 % of the bone's full on-screen length
      const trust = THREE.MathUtils.clamp((imgLen / (torsoImg * chain.frac[i]!) - 0.25) / 0.5, 0, 1)
      const off = pb.clone().sub(pa)
      const len = off.length()
      const yz = Math.hypot(off.y, off.z)
      if (len < 1e-5 || yz < 1e-5) continue
      // forward = -z (pre-flip), down = -y
      const cur = Math.atan2(-off.z, -off.y)
      const want = Math.atan2(fwdImg, downImg)
      const gap = Math.abs(wrap(want - cur))
      // The image only corrects a nearby estimate. When it points the opposite way (e.g. the player
      // has turned and "forward" in the image is no longer the clip's overall facing) the two
      // disagree, and blending along the short arc would flip the limb between frames — so the
      // pull fades to nothing between 70° and 130° apart.
      const agree = THREE.MathUtils.clamp((THREE.MathUtils.degToRad(130) - gap) / THREE.MathUtils.degToRad(60), 0, 1)
      const k = weight * trust * agree
      if (k <= 0.01) continue
      const next = cur + wrap(want - cur) * k
      const newYz = Math.sqrt(Math.max(0, len * len - off.x * off.x))
      const target = new THREE.Vector3(off.x, -newYz * Math.cos(next), -newYz * Math.sin(next))
      const delta = pa.clone().add(target).sub(pb)
      if (delta.lengthSq() < 1e-10) continue
      changed = true
      // move the child and everything chained after it
      pb.add(delta)
      for (let j = i + 2; j < 3; j++) joints.get(chain.names[j]!)?.add(delta)
      for (const [carrier, list] of Object.entries(chain.carry)) {
        const carrierIdx = chain.names.indexOf(carrier)
        if (carrierIdx >= i + 1) for (const n of list) joints.get(n)?.add(delta)
      }
    }
  }
  if (!changed) return pose

  // Re-plant: lowest foot marker back on the sole, shifting the whole body.
  const soleY = options.calib?.soleY ?? 0
  let floorY = Infinity
  for (const name of FOOT_JOINTS) {
    const p = joints.get(name)
    if (p) floorY = Math.min(floorY, p.y)
  }
  if (Number.isFinite(floorY)) {
    const lift = soleY - floorY
    for (const p of joints.values()) p.y += lift
  }
  const nl = joints.get('LEFT_HIP')
  const nr = joints.get('RIGHT_HIP')
  const hipHeight = nl && nr ? 0.5 * (nl.y + nr.y) - soleY : pose.hipHeight
  return { ...pose, joints, hipHeight }
}

/**
 * GLOBAL RULE — limbs keep the character's real bone lengths. World/image depth noise can stretch
 * a tracked arm to 2-3× its length (hands flung metres apart); the direction of each bone is the
 * signal, the length is known from the rig. Directions are kept; lengths are reset, chained from
 * the shoulder so the forearm follows the elbow.
 */
function normalizeArmLengths(pose: AlignedPose, options: AlignOpts): AlignedPose {
  const calib = options.calib
  if (!calib) return pose
  const upperLen = calib.upperArmLen ?? (options.figureH ?? 1.8) * 0.28
  const foreLen = calib.forearmLen ?? (options.figureH ?? 1.8) * 0.26
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, p] of pose.joints) joints.set(name, p.clone())
  let changed = false
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const sh = joints.get(`${side}_SHOULDER`)
    const el = joints.get(`${side}_ELBOW`)
    const wr = joints.get(`${side}_WRIST`)
    if (!sh || !el) continue
    const upper = el.clone().sub(sh)
    const ul = upper.length()
    if (ul < 1e-5) continue
    const newEl = sh.clone().addScaledVector(upper, upperLen / ul)
    const shiftEl = newEl.clone().sub(el)
    if (shiftEl.lengthSq() > 1e-10) changed = true
    el.copy(newEl)
    if (wr) {
      const fore = wr.clone().sub(el.clone().sub(shiftEl)) // original forearm vector
      const fl = fore.length()
      if (fl > 1e-5) {
        const newWr = el.clone().addScaledVector(fore, foreLen / fl)
        if (newWr.distanceToSquared(wr) > 1e-10) changed = true
        wr.copy(newWr)
      }
    }
  }
  return changed ? { ...pose, joints } : pose
}

function finalizeAligned(pose: AlignedPose, row: PoseFrameRow, options: AlignOpts): AlignedPose {
  return normalizeArmLengths(followImageSagittal(pose, row, options), options)
}

/** Which way the player faces in the clip (+1 = image right, -1 = left, 0 = can't tell). */
export function estimateClipFacing(frames: PoseFrameRow[]): number {
  const diffs: number[] = []
  const step = Math.max(1, Math.floor(frames.length / 48))
  for (let i = 0; i < frames.length; i += step) {
    const lm = frames[i]!.landmarks
    const n = lm.NOSE
    const hl = lm.LEFT_HIP
    const hr = lm.RIGHT_HIP
    if (!okImg(n) || !okImg(hl) || !okImg(hr)) continue
    diffs.push(n.x - (hl.x + hr.x) / 2)
  }
  if (!diffs.length) return 0
  diffs.sort((a, b) => a - b)
  const median = diffs[Math.floor(diffs.length / 2)]!
  return median > 0.02 ? 1 : median < -0.02 ? -1 : 0
}

/** Lower-body joints taken from world when hybrid-aligning (legs/crouch). */
const WORLD_LEG_JOINTS = [
  'LEFT_HIP',
  'RIGHT_HIP',
  'LEFT_KNEE',
  'RIGHT_KNEE',
  'LEFT_ANKLE',
  'RIGHT_ANKLE',
  'LEFT_HEEL',
  'RIGHT_HEEL',
  'LEFT_FOOT_INDEX',
  'RIGHT_FOOT_INDEX',
] as const

/**
 * Upper-limb joints fused the same way as legs: image lateral + world-dominated depth.
 * Never rename L/R — lateral always comes from the image silhouette.
 */
const WORLD_ARM_JOINTS = [
  'LEFT_SHOULDER',
  'RIGHT_SHOULDER',
  'LEFT_ELBOW',
  'RIGHT_ELBOW',
  'LEFT_WRIST',
  'RIGHT_WRIST',
] as const

type PoseBasis = {
  mid: THREE.Vector3
  right: THREE.Vector3
  up: THREE.Vector3
  fwd: THREE.Vector3
}

/** Hip/shoulder frame of an already-aligned stick (same space as joints). */
function alignedPoseBasis(pose: AlignedPose): PoseBasis | null {
  const l = pose.joints.get('LEFT_HIP')
  const r = pose.joints.get('RIGHT_HIP')
  const shL = pose.joints.get('LEFT_SHOULDER')
  const shR = pose.joints.get('RIGHT_SHOULDER')
  if (!l || !r || !shL || !shR) return null
  const mid = l.clone().add(r).multiplyScalar(0.5)
  const shMid = shL.clone().add(shR).multiplyScalar(0.5)
  const right = r.clone().sub(l)
  if (right.lengthSq() < 1e-10) return null
  right.normalize()
  const up = shMid.clone().sub(mid)
  if (up.lengthSq() < 1e-10) up.set(0, 1, 0)
  else up.normalize()
  const fwd = right.clone().cross(up)
  if (fwd.lengthSq() < 1e-10) fwd.set(0, 0, 1)
  else fwd.normalize()
  up.copy(fwd).cross(right).normalize()
  right.copy(up).cross(fwd).normalize()
  return { mid, right, up, fwd }
}

/** Map a world-frame offset into the image stick frame (keeps facing; no L/R rename). */
function mapOffsetBetweenBases(
  rel: THREE.Vector3,
  from: PoseBasis,
  to: PoseBasis,
  out: THREE.Vector3,
  flipFwd = false
) {
  const lx = rel.dot(from.right)
  const ly = rel.dot(from.up)
  const lz = rel.dot(from.fwd) * (flipFwd ? -1 : 1)
  return out
    .copy(to.right)
    .multiplyScalar(lx)
    .addScaledVector(to.up, ly)
    .addScaledVector(to.fwd, lz)
}

/** Signed knee placement along stick forward (image silhouette is the facing oracle). */
function kneeFwdAmount(pose: AlignedPose, basis: PoseBasis): number | null {
  const kL = pose.joints.get('LEFT_KNEE')
  const kR = pose.joints.get('RIGHT_KNEE')
  if (!kL || !kR) return null
  const kneeMid = kL.clone().add(kR).multiplyScalar(0.5)
  return kneeMid.sub(basis.mid).dot(basis.fwd)
}

/**
 * Clips without metric world joints (pro Ideal Form library, older analyses) only give a
 * foreshortened image stick. Stretch each limb to the rig's real bone length along the
 * image direction — same idea as the world-chain path — so crouch depth and arm reach
 * come back instead of sitting in a flat, short-limbed silhouette.
 */
function enrichImageOnlyAligned(pose: AlignedPose, options: AlignOpts, row: PoseFrameRow): AlignedPose {
  const calib = options.calib ?? null
  if (!calib) return pose
  const figureH = options.figureH ?? 1.8
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, v] of pose.joints) joints.set(name, v.clone())

  const setLen = (fromName: string, toName: string, targetLen: number | undefined) => {
    if (!(typeof targetLen === 'number' && targetLen > 1e-4)) return
    const from = joints.get(fromName)
    const to = joints.get(toName)
    if (!from || !to) return
    const off = to.clone().sub(from)
    const len = off.length()
    if (len < 1e-5) return
    to.copy(from).addScaledVector(off.multiplyScalar(1 / len), targetLen)
  }

  const thighLen = calib.thighLen
  const shinLen = calib.shinLen
  /**
   * Leg direction from the image, with the depth component limited by foreshortening: a bone of
   * real length L whose on-screen length is l can only point sqrt(L² − l²) into the screen.
   * Single-camera depth (MediaPipe z) is far noisier than that for a distant player — raw it
   * swung the thighs 40-70° forward and made a standing player look like he was lunging.
   * The sign of the depth still comes from the tracker; each bone is chained from the
   * previous one using its own measured offset.
   */
  // Front-facing (non side-on) clips can't see the knee bend in the image plane: a crouch just
  // shortens the leg's on-screen length. The missing length IS the depth (foreshortening), so it is
  // filled in — thigh forward, shin back (a knee only bends one way) — instead of leaving the leg
  // as straight as the screen projection. Side-on clips read the bend directly (followImageSagittal).
  const frontFill = 0.75 * (1 - sideOnWeight(options.leanWeight))
  const legDir = (fromName: string, toName: string, len: number, priorSign: -1 | 1): THREE.Vector3 | null => {
    const a = pose.joints.get(fromName)
    const b = pose.joints.get(toName)
    if (!a || !b) return null
    const off = b.clone().sub(a)
    const planar = Math.hypot(off.x, off.y)
    const zMag = Math.sqrt(Math.max(0, len * len - planar * planar))
    const zMax = Math.max(0.12 * len, zMag)
    off.z = THREE.MathUtils.clamp(off.z, -zMax, zMax)
    if (frontFill > 0) {
      // Continuous (never a hard sign switch on the tracker's noisy depth, which made the shin
      // snap forward/back between frames): the anatomical prior leads, the tracker can only
      // cancel it, not reverse it.
      const sign = THREE.MathUtils.clamp(0.8 * priorSign + 0.8 * THREE.MathUtils.clamp(off.z / (0.2 * len), -1, 1), -1, 1)
      off.z = sign * Math.max(Math.abs(off.z), frontFill * zMag)
    }
    return off.lengthSq() > 1e-10 ? off.normalize() : null
  }
  /**
   * Keep the bone's front/back swing in the range a standing/moving player's legs actually use.
   * Beyond the limit the angle is compressed (not cut), so motion stays continuous and the
   * legs never snap. Forward is -z here (the flip to rig space happens afterwards).
   */
  const softLimit = (deg: number, lo: number, hi: number): number => {
    const k = 0.2
    if (deg > hi) return hi + (deg - hi) * k
    if (deg < lo) return lo + (deg - lo) * k
    return deg
  }
  const limitSagittal = (dir: THREE.Vector3, lo: number, hi: number, maxDeg = Infinity): number => {
    const m = Math.hypot(dir.y, dir.z)
    if (m < 1e-6) return 0
    const a = THREE.MathUtils.radToDeg(Math.atan2(-dir.z, -dir.y))
    const limited = Math.min(softLimit(a, lo, hi), maxDeg)
    const r = THREE.MathUtils.degToRad(limited)
    dir.y = -m * Math.cos(r)
    dir.z = -m * Math.sin(r)
    return limited
  }
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const hip = joints.get(`${side}_HIP`)
    const knee = joints.get(`${side}_KNEE`)
    const ankle0 = joints.get(`${side}_ANKLE`)
    const thighDir = hip && knee && thighLen > 1e-4 ? legDir(`${side}_HIP`, `${side}_KNEE`, thighLen, -1) : null
    let thighAngle = 90
    if (thighDir) thighAngle = limitSagittal(thighDir, -25, 70)
    if (hip && knee && thighDir) knee.copy(hip).addScaledVector(thighDir, thighLen)
    const shinDir = knee && ankle0 && shinLen > 1e-4 ? legDir(`${side}_KNEE`, `${side}_ANKLE`, shinLen, 1) : null
    // a knee only bends one way: the shin never swings further forward than the thigh
    if (shinDir) limitSagittal(shinDir, -55, 18, thighAngle)
    if (knee && ankle0 && shinDir) ankle0.copy(knee).addScaledVector(shinDir, shinLen)
    // Keep the foot markers glued to the ankle after the shin stretch.
    const ankle = joints.get(`${side}_ANKLE`)
    if (ankle) {
      for (const foot of [`${side}_HEEL`, `${side}_FOOT_INDEX`] as const) {
        const p = joints.get(foot)
        if (!p) continue
        const before = pose.joints.get(foot)
        const beforeAnkle = pose.joints.get(`${side}_ANKLE`)
        if (before && beforeAnkle) {
          p.copy(ankle).add(before.clone().sub(beforeAnkle))
        }
      }
    }
  }

  const upperLen = calib.upperArmLen ?? figureH * 0.28
  const foreLen = calib.forearmLen ?? figureH * 0.26
  for (const side of ['LEFT', 'RIGHT'] as const) {
    // Lift each arm bone to the rig length the way a camera sees it: what the screen shows is kept
    // as measured and the length it is missing goes into depth (foreshortening), instead of
    // stretching the flat image direction. Stretching a foreshortened arm made it shoot straight
    // up/out — the "arms fly up" look. Depth points forward unless the tracker clearly says back.
    const liftBone = (off: THREE.Vector3, len: number): THREE.Vector3 => {
      const planar = Math.hypot(off.x, off.y)
      const dzMax = Math.sqrt(Math.max(0, len * len - planar * planar))
      const fwd = THREE.MathUtils.clamp((-off.z + 0.08 * len) / (0.2 * len), -1, 1)
      // Reaching behind the body is rare and the tracker's depth is least reliable there, so
      // backward depth is held to 35 % — otherwise the free arm flung out straight behind.
      const depth = fwd >= 0 ? fwd : 0.35 * fwd
      const out = new THREE.Vector3(off.x, off.y, -depth * dzMax)
      if (planar > len) {
        out.x *= len / planar
        out.y *= len / planar
      }
      return out
    }
    const sh = joints.get(`${side}_SHOULDER`)
    const elbow = joints.get(`${side}_ELBOW`)
    const wrist = joints.get(`${side}_WRIST`)
    const sh0 = pose.joints.get(`${side}_SHOULDER`)
    const el0 = pose.joints.get(`${side}_ELBOW`)
    const wr0 = pose.joints.get(`${side}_WRIST`)
    // On calibrated front/back image-only clips, take the visible offsets
    // before hip alignment removes sideways lean from the entire arm.
    const visible = (delta: THREE.Vector3, from: string, to: string) => {
      const a = row.landmarks[side+'_'+from], b = row.landmarks[side+'_'+to]
      const camera = row.image_calib
      if (!camera || options.playerHomeYaw == null || !a || !b) return delta
      const facing = -Math.cos(options.playerHomeYaw)
      const trust = (1 - sideOnWeight(options.leanWeight)) * Math.abs(facing) *
        THREE.MathUtils.smoothstep(Math.min(a.visibility ?? 1,b.visibility ?? 1),0.35,0.8)
      const scale = 2 * pose.scale
      const x = (a.x-b.x) * scale * camera.aspect * Math.sign(facing)
      const y = (a.y-b.y) * scale
      return delta.lerp(new THREE.Vector3(x,y,delta.z),trust)
    }
    if (sh && elbow && sh0 && el0) {
      elbow.copy(sh).add(liftBone(visible(el0.clone().sub(sh0),'SHOULDER','ELBOW'), upperLen))
      if (wrist && wr0) wrist.copy(elbow).add(liftBone(visible(wr0.clone().sub(el0),'ELBOW','WRIST'), foreLen))
    }
  }

  // Plant the whole body so the recovered crouch actually drops the hips.
  {
    let floorY = Infinity
    for (const name of FOOT_JOINTS) {
      const p = joints.get(name)
      if (p) floorY = Math.min(floorY, p.y)
    }
    if (Number.isFinite(floorY)) {
      const targetSoleY = calib.soleY ?? 0
      const lift = targetSoleY - floorY
      if (Math.abs(lift) > 1e-5) for (const p of joints.values()) p.y += lift
    }
  }

  const mirrorXZ = options.mirrorXZ === true
  {
    const oL = joints.get('LEFT_HIP')
    const oR = joints.get('RIGHT_HIP')
    if (oL && oR) {
      const oMid = oL.clone().add(oR).multiplyScalar(0.5)
      const tx = mirrorXZ ? -calib.hipMid.x : calib.hipMid.x
      const tz = mirrorXZ ? -calib.hipMid.z : calib.hipMid.z
      const dx = tx - oMid.x
      const dz = tz - oMid.z
      for (const p of joints.values()) {
        p.x += dx
        p.z += dz
      }
    }
  }

  const oL = joints.get('LEFT_HIP')
  const oR = joints.get('RIGHT_HIP')
  const hipHeight =
    oL && oR ? 0.5 * (oL.y + oR.y) - (calib.soleY ?? 0) : pose.hipHeight

  return {
    joints,
    hipHeight,
    standHipHeight: pose.standHipHeight,
    fromWorld: false,
    scale: pose.scale,
  }
}

/**
 * Image torso + world-depth legs/arms remapped into the *image* facing frame.
 * If remapped knees land behind the torso (world forward often opposite image),
 * flip only the front/back axis — never rename L/R joints.
 */
export function alignPoseFrameHybrid(row: PoseFrameRow, opts: AlignOpts | number = {}): AlignedPose | null {
  const options: AlignOpts = typeof opts === 'number' ? { figureH: opts } : { ...opts }
  const image = alignPoseFrame(row, { ...options, preferImage: true })
  if (!image) return null
  const world = alignPoseFrame(row, { ...options, preferImage: false })
  if (!world?.fromWorld) return finalizeAligned(
    enrichImageOnlyAligned(applyGravityLean(image, image.leanPitch, options), options, row),
    row,
    options
  )

  const imgBasis = alignedPoseBasis(image)
  const wrBasis = alignedPoseBasis(world)
  if (!imgBasis || !wrBasis) return image

  // Image knees are the facing oracle. World→image remaps consistently landed legs
  // *behind* the chest (worldToChar mirrors facing); always flip the forward axis
  // when transferring, then re-check against image knees.
  const imgKneeFwd = kneeFwdAmount(image, imgBasis)

  // Hip-space projection removes trunk pitch even from the limbs. Restore the
  // part that applyGravityLean will not restore on front/back clips. The spine
  // keeps the original lean gate. This rotation changes no segment length.
  const pitch = options.playerGravity
    ? THREE.MathUtils.clamp(world.leanPitch ?? 0, -MAX_LEAN_RAD, MAX_LEAN_RAD) * (1 - (options.leanWeight ?? 0))
    : 0
  const limbOffset = (from: THREE.Vector3, to: THREE.Vector3) => {
    const off = mapOffsetBetweenBases(tmp.copy(to).sub(from), wrBasis, imgBasis, new THREE.Vector3(), true)
    return pitch ? off.applyAxisAngle(imgBasis.right, pitch) : off
  }

  const legSet = new Set<string>(WORLD_LEG_JOINTS)
  const armSet = new Set<string>(WORLD_ARM_JOINTS)
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, v] of image.joints) {
    if (legSet.has(name) || armSet.has(name)) continue
    joints.set(name, v.clone())
  }

  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()

  // Normalized image coordinates and hip-centred metres do not share units.
  // Express shoulder depth in the same scale as the shoulder line's image span.
  const shoulderSpan = (p: AlignedPose) =>
    p.joints.get('LEFT_SHOULDER')!.distanceTo(p.joints.get('RIGHT_SHOULDER')!)
  const shoulderScale = options.playerGravity ? shoulderSpan(image) / Math.max(1e-6, shoulderSpan(world)) : 1

  /**
   * Kitchen-sink limb fuse (V4 legs / V5 arms):
   * - Lateral (right) from *image* silhouette (facing / framing — never L/R rename).
   * - Forward depth heavily from *world* (reach / crouch depth).
   * - Soft depth_prior nudge when present.
   */
  const fuseLimbJoint = (
    name: string,
    depthFromWorld: number,
    upFromWorld: number,
    priorWeight: number,
    lateralFromWorld = 0
  ): boolean => {
    const w = world.joints.get(name)
    const imgJ = image.joints.get(name)
    if (!w || !imgJ) return false
    const rel = tmp.copy(w).sub(wrBasis.mid)
    const mapped = mapOffsetBetweenBases(rel, wrBasis, imgBasis, new THREE.Vector3(), true)
    mapped.add(imgBasis.mid)

    const imgOff = tmp2.copy(imgJ).sub(imgBasis.mid)
    const mapOff = mapped.clone().sub(imgBasis.mid)
    const lx =
      imgOff.dot(imgBasis.right) * (1 - lateralFromWorld) +
      mapOff.dot(imgBasis.right) * lateralFromWorld
    const ly =
      imgOff.dot(imgBasis.up) * (1 - upFromWorld) + mapOff.dot(imgBasis.up) * upFromWorld
    let lz =
      imgOff.dot(imgBasis.fwd) * (1 - depthFromWorld) +
      mapOff.dot(imgBasis.fwd) * depthFromWorld * (name.endsWith('_SHOULDER') ? shoulderScale : 1)
    const priorZ = depthPriorZ(row, name)
    if (priorZ != null) {
      lz += priorZ * priorWeight
    }
    joints.set(
      name,
      imgBasis.mid
        .clone()
        .addScaledVector(imgBasis.right, lx)
        .addScaledVector(imgBasis.up, ly)
        .addScaledVector(imgBasis.fwd, lz)
    )
    return true
  }

  // Legs: hips anchor the pelvis (image + world mix); knees/ankles/feet are chained from
  // the hips along the metric *world* segment offsets. Mixing noisy image depth into the
  // knees straightened or snapped them (knee angles were off by 20-90° vs the video).
  let legsTaken = 0
  const DEPTH_FROM_WORLD = 0.88
  const UP_FROM_WORLD = 0.55
  for (const name of ['LEFT_HIP', 'RIGHT_HIP'] as const) {
    if (fuseLimbJoint(name, DEPTH_FROM_WORLD, UP_FROM_WORLD, 0.12)) legsTaken++
  }
  if (legsTaken < 2) return finalizeAligned(
    enrichImageOnlyAligned(applyGravityLean(image, image.leanPitch, options), options, row),
    row,
    options
  )
  // Directions from the world joints, lengths from the character: the rig's thigh/shin
  // lengths are used so the feet really reach the floor under the pelvis for any crouch.
  const chainWorld = (fromName: string, toName: string, rigLen?: number, lenRef?: number): number | null => {
    const base = joints.get(fromName)
    const wFrom = world.joints.get(fromName)
    const wTo = world.joints.get(toName)
    if (!base || !wFrom || !wTo) return null
    const off = limbOffset(wFrom, wTo)
    const len = off.length()
    let k = 1
    if (rigLen && rigLen > 1e-4 && len > 1e-5) k = rigLen / len
    else if (lenRef != null) k = lenRef
    joints.set(toName, base.clone().addScaledVector(off, k))
    return k
  }
  const thighLen = options.calib?.thighLen
  const shinLen = options.calib?.shinLen
  for (const side of ['LEFT', 'RIGHT'] as const) {
    if (chainWorld(`${side}_HIP`, `${side}_KNEE`, thighLen) != null) legsTaken++
    const kShin = chainWorld(`${side}_KNEE`, `${side}_ANKLE`, shinLen)
    if (kShin != null) legsTaken++
    const kFoot = kShin == null ? undefined : Math.max(0.6, Math.min(1.6, kShin))
    chainWorld(`${side}_ANKLE`, `${side}_HEEL`, undefined, kFoot)
    chainWorld(`${side}_ANKLE`, `${side}_FOOT_INDEX`, undefined, kFoot)
  }
  if (legsTaken < 6) return finalizeAligned(
    enrichImageOnlyAligned(applyGravityLean(image, image.leanPitch, options), options, row),
    row,
    options
  )

  // Arms: same recipe; slightly softer on shoulders (torso anchors), stronger on elbow/wrist reach.
  let armsTaken = 0
  for (const name of WORLD_ARM_JOINTS) {
    const isShoulder = name.endsWith('_SHOULDER')
    // Shoulders anchor the torso (image silhouette). Elbows/wrists come from the metric
    // world joints entirely: image x/y are perspective + aspect distorted and image z is
    // noisy, so mixing them bent forearms ~30-60° away from the real arm direction.
    if (isShoulder && fuseLimbJoint(name, 0.72, 0.45, 0.1)) armsTaken++
  }
  // Chain elbow/wrist from the fused shoulder along the *world* segment directions so the
  // arm keeps its real shape (offsets, not absolute positions, so shoulder blending can't
  // shear the limb).
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const sh = joints.get(`${side}_SHOULDER`)
    const wS = world.joints.get(`${side}_SHOULDER`)
    const wE = world.joints.get(`${side}_ELBOW`)
    const wW = world.joints.get(`${side}_WRIST`)
    if (!sh || !wS || !wE) continue
    const elbow = sh
      .clone()
      .add(limbOffset(wS, wE))
    joints.set(`${side}_ELBOW`, elbow)
    armsTaken++
    if (wW) {
      const wrist = elbow
        .clone()
        .add(limbOffset(wE, wW))
      joints.set(`${side}_WRIST`, wrist)
      armsTaken++
    }
  }
  // Head (nose + ears): offsets from the shoulder midpoint along the world head offsets so the
  // head's turn / nod / tilt come from metric depth, not the noisy image z.
  {
    const wShL = world.joints.get('LEFT_SHOULDER')
    const wShR = world.joints.get('RIGHT_SHOULDER')
    const iShL = joints.get('LEFT_SHOULDER')
    const iShR = joints.get('RIGHT_SHOULDER')
    if (wShL && wShR && iShL && iShR) {
      const wMid = wShL.clone().add(wShR).multiplyScalar(0.5)
      const iMid = iShL.clone().add(iShR).multiplyScalar(0.5)
      for (const name of ['NOSE', 'LEFT_EAR', 'RIGHT_EAR'] as const) {
        const wp = world.joints.get(name)
        if (!wp) continue
        joints.set(
          name,
          iMid
            .clone()
            .add(mapOffsetBetweenBases(tmp.copy(wp).sub(wMid), wrBasis, imgBasis, new THREE.Vector3(), true))
        )
      }
    }
  }
  // If world arms missing, fall back to image arms so we still have a stick.
  if (armsTaken < 4 || (options.playerGravity && armsTaken < WORLD_ARM_JOINTS.length)) {
    for (const name of WORLD_ARM_JOINTS) {
      if (joints.has(name)) continue
      const imgJ = image.joints.get(name)
      if (imgJ) joints.set(name, imgJ.clone())
    }
  }

  // Safety: if knees still disagree with image front, reflect again through coronal plane.
  const kL = joints.get('LEFT_KNEE')
  const kR = joints.get('RIGHT_KNEE')
  if (kL && kR && imgKneeFwd != null) {
    const mappedKneeFwd = kL.clone().add(kR).multiplyScalar(0.5).sub(imgBasis.mid).dot(imgBasis.fwd)
    // Only trust the (noisy) image depth when both agree decisively — per-frame flips made legs snap.
    const decisive = 0.1 * (options.calib?.thighLen ?? (options.figureH ?? 1) * 0.42)
    if (mappedKneeFwd * imgKneeFwd < 0 && Math.abs(mappedKneeFwd) > decisive && Math.abs(imgKneeFwd) > decisive) {
      for (const name of WORLD_LEG_JOINTS) {
        const p = joints.get(name)
        if (!p) continue
        const rel = tmp.copy(p).sub(imgBasis.mid)
        const lx = rel.dot(imgBasis.right)
        const ly = rel.dot(imgBasis.up)
        const lz = -rel.dot(imgBasis.fwd)
        p.copy(imgBasis.mid)
          .addScaledVector(imgBasis.right, lx)
          .addScaledVector(imgBasis.up, ly)
          .addScaledVector(imgBasis.fwd, lz)
      }
    }
  }

  // Plant: lowest foot marker on the sole, shifting the WHOLE body (legs keep their true
  // bend; hips drop exactly as far as the crouch is deep).
  {
    let floorY = Infinity
    for (const name of FOOT_JOINTS) {
      const p = joints.get(name)
      if (p) floorY = Math.min(floorY, p.y)
    }
    if (Number.isFinite(floorY)) {
      const targetSoleY = options.calib?.soleY ?? 0
      const lift = targetSoleY - floorY
      if (Math.abs(lift) > 1e-5) for (const p of joints.values()) p.y += lift
    }
  }
  // Arm bone-length restore: foreshortened image upper-arm/forearm → calib lengths.
  // Hint from world-mapped joints (same flipFwd basis) so collapsed elbows regain reach depth.
  {
    const upperLen = options.calib?.upperArmLen ?? (options.figureH ?? 1) * 0.28
    const foreLen = options.calib?.forearmLen ?? (options.figureH ?? 1) * 0.26
    const worldHint = (name: string): THREE.Vector3 | null => {
      const w = world.joints.get(name)
      if (!w) return null
      const rel = tmp.copy(w).sub(wrBasis.mid)
      const mapped = mapOffsetBetweenBases(rel, wrBasis, imgBasis, new THREE.Vector3(), true)
      return mapped.add(imgBasis.mid)
    }
    for (const side of ['LEFT', 'RIGHT'] as const) {
      const shoulder = joints.get(`${side}_SHOULDER`)
      const elbow = joints.get(`${side}_ELBOW`)
      const wrist = joints.get(`${side}_WRIST`)
      if (shoulder && elbow) {
        const before = elbow.clone()
        restoreSegmentLengthReach(shoulder, elbow, upperLen, worldHint(`${side}_ELBOW`))
        // Carry the forearm with the elbow — otherwise stretching the upper arm swings
        // the wrist's direction around the new elbow.
        if (wrist) wrist.add(elbow.clone().sub(before))
      }
      if (elbow && wrist) {
        restoreSegmentLengthReach(elbow, wrist, foreLen, worldHint(`${side}_WRIST`))
      }
    }
  }

  const calib = options.calib ?? null
  const mirrorXZ = options.mirrorXZ === true
  if (calib) {
    const oL = joints.get('LEFT_HIP')
    const oR = joints.get('RIGHT_HIP')
    if (oL && oR) {
      const oMid = oL.clone().add(oR).multiplyScalar(0.5)
      const tx = mirrorXZ ? -calib.hipMid.x : calib.hipMid.x
      const tz = mirrorXZ ? -calib.hipMid.z : calib.hipMid.z
      const dx = tx - oMid.x
      const dz = tz - oMid.z
      for (const p of joints.values()) {
        p.x += dx
        p.z += dz
      }
    }
  }

  const oL = joints.get('LEFT_HIP')
  const oR = joints.get('RIGHT_HIP')
  const hipHeight =
    oL && oR ? 0.5 * (oL.y + oR.y) - (options.calib?.soleY ?? 0) : image.hipHeight

  return finalizeAligned(
    applyGravityLean(
      {
        joints,
        hipHeight,
        standHipHeight: image.standHipHeight,
        fromWorld: false,
        scale: image.scale,
      },
      // The world skeleton is metric (depth included), so its trunk tilt is the steadier reading;
      // its forward axis is mirrored against the image frame, hence the sign.
      world.leanPitch != null && Number.isFinite(world.leanPitch) ? -world.leanPitch : image.leanPitch,
      options
    ),
    row,
    options
  )
}

/**
 * Probe hip→floor height in the same local basis as alignPoseFrame (pre-scale).
 * Used to lock scale from near-standing frames across a swing clip.
 */
export function measureMpHipHeight(row: PoseFrameRow, preferImage = true): number | null {
  const raw = gatherRaw(row, preferImage)
  if (!raw) return null
  const { pts } = raw
  const hipL = pts.get('LEFT_HIP')
  const hipR = pts.get('RIGHT_HIP')
  const shL = pts.get('LEFT_SHOULDER')
  const shR = pts.get('RIGHT_SHOULDER')
  if (!hipL || !hipR || !shL || !shR) return null

  const hipMid = hipL.clone().add(hipR).multiplyScalar(0.5)
  const shMid = shL.clone().add(shR).multiplyScalar(0.5)
  _right.copy(hipR).sub(hipL).normalize()
  _up.copy(shMid).sub(hipMid).normalize()
  _fwd.copy(_right).cross(_up)
  if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 0, 1)
  else _fwd.normalize()
  _up.copy(_fwd).cross(_right).normalize()
  _right.copy(_up).cross(_fwd).normalize()

  let floorY = Infinity
  let hipY = 0
  let hipN = 0
  for (const [name, p] of pts) {
    const d = p.clone().sub(hipMid)
    const y = d.dot(_up)
    if (name === 'LEFT_HIP' || name === 'RIGHT_HIP') {
      hipY += y
      hipN++
    }
    if ((FOOT_JOINTS as readonly string[]).includes(name)) floorY = Math.min(floorY, y)
  }
  if (hipN < 2 || !Number.isFinite(floorY)) return null
  return Math.max(0.15, hipY / hipN - floorY)
}

/**
 * One scale for the whole swing: use a high-percentile hip height so crouch/lean
 * frames don't inflate the stick when the player gets closer or folds down.
 */
export function estimateClipAlignScale(
  frames: PoseFrameRow[],
  calib: RigCalibration,
  preferImage = true
): number | null {
  if (!frames.length) return null
  const heights: number[] = []
  const step = Math.max(1, Math.floor(frames.length / 48))
  for (let i = 0; i < frames.length; i += step) {
    const h = measureMpHipHeight(frames[i]!, preferImage)
    if (h != null) heights.push(h)
  }
  if (!heights.length) return null
  heights.sort((a, b) => a - b)
  const idx = Math.min(heights.length - 1, Math.floor(heights.length * 0.85))
  const refHip = heights[idx]!
  return calib.hipHeight / Math.max(0.15, refHip)
}

/**
 * Camera-side check for the trunk-lean correction. A phone camera sees forward/back lean only
 * when the player is side-on; from the front, "leaning" is mostly depth noise and camera tilt.
 * Returns 1 for a clearly side-on clip, 0 for a front/back view (median over the clip, so the
 * swing's own shoulder turn can't make the figure's lean pump up and down).
 */
export function estimateClipLeanWeight(frames: PoseFrameRow[]): number {
  if (!frames.length) return 0
  const ratios: number[] = []
  const step = Math.max(1, Math.floor(frames.length / 48))
  for (let i = 0; i < frames.length; i += step) {
    const pts = gatherImage(frames[i]!)
    if (!pts) continue
    const shL = pts.get('LEFT_SHOULDER')!
    const shR = pts.get('RIGHT_SHOULDER')!
    const hipL = pts.get('LEFT_HIP')!
    const hipR = pts.get('RIGHT_HIP')!
    const shMid = shL.clone().add(shR).multiplyScalar(0.5)
    const hipMid = hipL.clone().add(hipR).multiplyScalar(0.5)
    const torso = Math.hypot(shMid.x - hipMid.x, shMid.y - hipMid.y)
    if (torso < 1e-4) continue
    const span = Math.max(Math.abs(shL.x - shR.x), Math.abs(hipL.x - hipR.x))
    ratios.push(span / torso)
  }
  if (!ratios.length) return 0
  ratios.sort((a, b) => a - b)
  const median = ratios[Math.floor(ratios.length / 2)]!
  const w = THREE.MathUtils.clamp((0.45 - median) / 0.2, 0, 1)
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.log(`[smart3d] lean weight=${w.toFixed(2)} (shoulder-span/torso median=${median.toFixed(2)})`)
  }
  return w
}

export function alignedDir(pose: AlignedPose, a: string, b: string): THREE.Vector3 | null {
  const pa = pose.joints.get(a)
  const pb = pose.joints.get(b)
  if (!pa || !pb) return null
  const d = pb.clone().sub(pa)
  if (d.lengthSq() < 1e-10) return null
  return d.normalize()
}

export function alignedMid(pose: AlignedPose, a: string, b: string): THREE.Vector3 | null {
  const pa = pose.joints.get(a)
  const pb = pose.joints.get(b)
  if (!pa || !pb) return null
  return pa.clone().add(pb).multiplyScalar(0.5)
}

/**
 * Map stick/IK targets into meshFlip space (Ry 180°) so they register on the
 * yaw-flipped GLB while the stick stays a sibling of meshFlip under the figure group.
 *
 * This is a change-of-basis into the yaw-flipped mesh — NOT a person-mirror.
 * Do not rename LEFT↔RIGHT here; that double-mirrors arms and sends wrists flying.
 */
export function flipAlignedPoseY180(pose: AlignedPose): AlignedPose {
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, v] of pose.joints) {
    joints.set(name, new THREE.Vector3(-v.x, v.y, -v.z))
  }
  const racketDir = pose.racketDir
    ? new THREE.Vector3(-pose.racketDir.x, pose.racketDir.y, -pose.racketDir.z)
    : undefined
  return { ...pose, joints, racketDir }
}

function dirOrNull(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 | null {
  out.copy(to).sub(from)
  if (out.lengthSq() < 1e-10) return null
  return out.normalize()
}

/**
 * Directions from MediaPipe, lengths from the character.
 * Rebuilds stick/IK joint positions so chain-aim places mesh elbows/knees/wrists
 * on the dots (raw MP limb lengths otherwise overshoot the rig).
 */
export function fitAlignedPoseToRig(pose: AlignedPose, calib: RigCalibration): AlignedPose {
  const src = pose.joints
  const out = new Map<string, THREE.Vector3>()
  for (const [name, v] of src) out.set(name, v.clone())

  const hipL0 = src.get('LEFT_HIP')
  const hipR0 = src.get('RIGHT_HIP')
  if (!hipL0 || !hipR0) return { ...pose, joints: out }

  const hipMid = hipL0.clone().add(hipR0).multiplyScalar(0.5)
  const hipWidth = Math.max(0.08, calib.bones.leftUpperLeg.distanceTo(calib.bones.rightUpperLeg))
  const hipAxis = dirOrNull(hipL0, hipR0, _tmp)
  if (hipAxis) {
    out.set('LEFT_HIP', hipMid.clone().addScaledVector(hipAxis, -0.5 * hipWidth))
    out.set('RIGHT_HIP', hipMid.clone().addScaledVector(hipAxis, 0.5 * hipWidth))
  }
  const hipL = out.get('LEFT_HIP')!
  const hipR = out.get('RIGHT_HIP')!

  const shL0 = src.get('LEFT_SHOULDER')
  const shR0 = src.get('RIGHT_SHOULDER')
  const shMid0 =
    shL0 && shR0 ? shL0.clone().add(shR0).multiplyScalar(0.5) : null
  const shoulderMidBind = calib.bones.leftUpperArm.clone().add(calib.bones.rightUpperArm).multiplyScalar(0.5)
  const spineLen = Math.max(0.15, shoulderMidBind.distanceTo(calib.hipMid))
  const shoulderWidth = Math.max(0.12, calib.bones.leftUpperArm.distanceTo(calib.bones.rightUpperArm))

  let shL = out.get('LEFT_SHOULDER')
  let shR = out.get('RIGHT_SHOULDER')
  if (shMid0) {
    const spineDir = dirOrNull(hipMid, shMid0, _up) ?? _up.set(0, 1, 0)
    const shMid = hipMid.clone().addScaledVector(spineDir, spineLen)
    const shAxis =
      shL0 && shR0 ? dirOrNull(shL0, shR0, _right) : dirOrNull(hipL, hipR, _right)
    if (shAxis) {
      shL = shMid.clone().addScaledVector(shAxis, -0.5 * shoulderWidth)
      shR = shMid.clone().addScaledVector(shAxis, 0.5 * shoulderWidth)
      out.set('LEFT_SHOULDER', shL)
      out.set('RIGHT_SHOULDER', shR)
    }
  }

  const placeChain = (
    side: 'LEFT' | 'RIGHT',
    root: THREE.Vector3 | undefined,
    midName: string,
    endName: string,
    midLen: number,
    endLen: number
  ) => {
    if (!root) return
    const mid0 = src.get(midName)
    const end0 = src.get(endName)
    if (!mid0) return
    const midDir = dirOrNull(root, mid0, _fwd)
    if (!midDir) return
    const mid = root.clone().addScaledVector(midDir, midLen)
    out.set(midName, mid)
    if (!end0) return
    const endDir = dirOrNull(mid0, end0, _tmp) ?? dirOrNull(mid, end0, _tmp)
    if (!endDir) return
    out.set(endName, mid.clone().addScaledVector(endDir, endLen))
  }

  placeChain('LEFT', hipL, 'LEFT_KNEE', 'LEFT_ANKLE', calib.thighLen, calib.shinLen)
  placeChain('RIGHT', hipR, 'RIGHT_KNEE', 'RIGHT_ANKLE', calib.thighLen, calib.shinLen)
  placeChain('LEFT', shL, 'LEFT_ELBOW', 'LEFT_WRIST', calib.upperArmLen, calib.forearmLen)
  placeChain('RIGHT', shR, 'RIGHT_ELBOW', 'RIGHT_WRIST', calib.upperArmLen, calib.forearmLen)

  // Feet: keep MP toe/heel direction, short rig foot length from ankle→foot bone.
  const footLenL = Math.max(0.06, calib.bones.leftFoot.distanceTo(calib.bones.leftLowerLeg) * 0.45)
  const footLenR = Math.max(0.06, calib.bones.rightFoot.distanceTo(calib.bones.rightLowerLeg) * 0.45)
  for (const [side, ankleName, footLen] of [
    ['LEFT', 'LEFT_ANKLE', footLenL],
    ['RIGHT', 'RIGHT_ANKLE', footLenR],
  ] as const) {
    const ankle = out.get(ankleName)
    if (!ankle) continue
    for (const tipName of [`${side}_FOOT_INDEX`, `${side}_HEEL`] as const) {
      const tip0 = src.get(tipName)
      if (!tip0) continue
      const d = dirOrNull(src.get(ankleName) ?? ankle, tip0, _tmp)
      if (!d) continue
      out.set(tipName, ankle.clone().addScaledVector(d, tipName.endsWith('HEEL') ? footLen * 0.55 : footLen))
    }
  }

  // Head: MP nose direction from shoulder mid, distance to bind head height.
  const nose0 = src.get('NOSE')
  if (nose0 && shL && shR) {
    const shMid = shL.clone().add(shR).multiplyScalar(0.5)
    const headLen = Math.max(0.08, calib.headY - shoulderMidBind.y)
    const d = dirOrNull(shMid0 ?? shMid, nose0, _tmp) ?? _tmp.set(0, 1, 0)
    out.set('NOSE', shMid.clone().addScaledVector(d, headLen))
  }

  // Re-plant so fitted heels/toes sit on the sole (lengths changed limb reach).
  let floorY = Infinity
  for (const name of FOOT_JOINTS) {
    const p = out.get(name)
    if (p) floorY = Math.min(floorY, p.y)
  }
  if (Number.isFinite(floorY)) {
    const lift = (calib.soleY ?? 0) - floorY
    if (Math.abs(lift) > 1e-5) {
      for (const p of out.values()) p.y += lift
    }
  }

  // Keep mid-hip XZ on the skeleton after length fit / plant.
  {
    const oL = out.get('LEFT_HIP')!
    const oR = out.get('RIGHT_HIP')!
    const oMid = oL.clone().add(oR).multiplyScalar(0.5)
    const dx = calib.hipMid.x - oMid.x
    const dz = calib.hipMid.z - oMid.z
    if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
      for (const p of out.values()) {
        p.x += dx
        p.z += dz
      }
    }
  }

  const oL = out.get('LEFT_HIP')!
  const oR = out.get('RIGHT_HIP')!
  const hipHeight = 0.5 * (oL.y + oR.y) - (calib.soleY ?? 0)
  return {
    ...pose,
    joints: out,
    hipHeight,
    standHipHeight: calib.hipHeight,
  }
}

/**
 * Blend two stick poses in rig space. Used so Play/scrub sample continuously between
 * MediaPipe frames the way the Sample swing samples continuously along a baked clip.
 */
export function lerpAlignedPose(a: AlignedPose, b: AlignedPose, k: number): AlignedPose {
  const t = Math.max(0, Math.min(1, k))
  if (t <= 1e-6) return a
  if (t >= 1 - 1e-6) return b
  const joints = new Map<string, THREE.Vector3>()
  const names = new Set<string>([...a.joints.keys(), ...b.joints.keys()])
  for (const name of names) {
    const pa = a.joints.get(name)
    const pb = b.joints.get(name)
    if (pa && pb) joints.set(name, pa.clone().lerp(pb, t))
    else if (pa) joints.set(name, pa.clone())
    else if (pb) joints.set(name, pb.clone())
  }
  return {
    joints,
    hipHeight: a.hipHeight + (b.hipHeight - a.hipHeight) * t,
    standHipHeight: a.standHipHeight + (b.standHipHeight - a.standHipHeight) * t,
    fromWorld: a.fromWorld && b.fromWorld,
    scale: a.scale + (b.scale - a.scale) * t,
    racketDir: blendAlignedRacketDir(a.racketDir, b.racketDir, t),
  }
}

function blendAlignedRacketDir(
  a: THREE.Vector3 | undefined,
  b: THREE.Vector3 | undefined,
  t: number
): THREE.Vector3 | undefined {
  if (a && b) {
    const mixed = a.clone().lerp(b, t)
    if (mixed.lengthSq() < 1e-8) return a.clone()
    return mixed.normalize()
  }
  if (a) return a.clone()
  if (b) return b.clone()
  return undefined
}

/**
 * Smooth (cubic Hermite / Catmull-Rom) blend between two tracked frames, using the frames on
 * either side for the slope. A straight lerp between 30 fps samples changes speed abruptly at
 * every frame boundary, which reads as stepped, robotic motion once it is drawn at 60 fps.
 * `t0..t3` are the source frame numbers of p0..p3; a missing outer neighbour (`null`) repeats the
 * nearest inner frame (zero extra curvature at the ends of the clip).
 */
export function hermiteAlignedPose(
  p0: AlignedPose | null,
  p1: AlignedPose,
  p2: AlignedPose,
  p3: AlignedPose | null,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
  k: number
): AlignedPose {
  const u = Math.max(0, Math.min(1, k))
  if (u <= 1e-6) return p1
  if (u >= 1 - 1e-6) return p2
  const h = Math.max(1e-6, t2 - t1)
  const u2 = u * u
  const u3 = u2 * u
  const h00 = 2 * u3 - 3 * u2 + 1
  const h10 = u3 - 2 * u2 + u
  const h01 = -2 * u3 + 3 * u2
  const h11 = u3 - u2
  const a = p0 ?? p1
  const d = p3 ?? p2
  const ta = p0 ? t0 : t1
  const td = p3 ? t3 : t2
  const joints = new Map<string, THREE.Vector3>()
  for (const [name, v1] of p1.joints) {
    const v2 = p2.joints.get(name)
    if (!v2) {
      joints.set(name, v1.clone())
      continue
    }
    const v0 = a.joints.get(name) ?? v1
    const v3 = d.joints.get(name) ?? v2
    // finite-difference slopes (per source frame), scaled to this segment
    const m1 = v2.clone().sub(v0).multiplyScalar(h / Math.max(1e-6, t2 - ta))
    const m2 = v3.clone().sub(v1).multiplyScalar(h / Math.max(1e-6, td - t1))
    joints.set(
      name,
      v1
        .clone()
        .multiplyScalar(h00)
        .addScaledVector(m1, h10)
        .addScaledVector(v2, h01)
        .addScaledVector(m2, h11)
    )
  }
  for (const [name, v2] of p2.joints) if (!joints.has(name)) joints.set(name, v2.clone())
  const mix = (x1: number, x2: number) => x1 + (x2 - x1) * u
  return {
    joints,
    hipHeight: mix(p1.hipHeight, p2.hipHeight),
    standHipHeight: mix(p1.standHipHeight, p2.standHipHeight),
    fromWorld: p1.fromWorld && p2.fromWorld,
    scale: mix(p1.scale, p2.scale),
    racketDir: blendAlignedRacketDir(p1.racketDir, p2.racketDir, u),
  }
}

export const ALIGN_JOINT_NAMES = JOINTS
