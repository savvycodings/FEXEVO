import { Component, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Asset } from 'expo-asset'
import { Canvas, useFrame, useThree } from '@react-three/fiber/native'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'
import type { PoseFrameRow } from '../../lib/techniquePose'
import { sampleTrack, type MotionTrack } from './smart3dMotion'
import {
  applyLandmarkPose,
  formatPoseMatchQa,
  indexSkeleton,
  poseFramePairAtSwingT,
  resetBones,
  resolveStrokeWindow,
  sampleBoneTrack,
  updateSkinnedMeshes,
  type BoneTrack,
  type StrokeWindow,
} from './smart3dBones'
import { formatBiomechQa, measureBiomech } from './smart3dBiomechMetrics'
import { applyIkRetarget, sampleStickFromBones } from './smart3dIk'
import { refinePoseFrames, playerCameraFit } from './smart3dPoseRefine'
import { bodyYawFromStick, meanAngle } from './smart3dFacing'
import { measurePlayerSoles, openingHeading, playerNeighbours, playerStance, preservePlayerTurn } from './smart3dYourShot'
import { buildRacketAimTrack, racketDirInAlignedSpace } from './smart3dRacketAim'
import { applyRacketGrip } from './smart3dGrip'
import { Smart3DDebugStick } from './smart3dDebugStick'
import {
  alignPoseFrameHybrid,
  estimateClipAlignScale,
  estimateClipLeanWeight,
  estimateClipFacing,
  flipAlignedPoseY180,
  hermiteAlignedPose,
  lerpAlignedPose,
  type AlignedPose,
} from './smart3dPoseAlign'
import { measureRigCalibration, type RigCalibration } from './smart3dRigCalib'
import { lerpRootTravelMeters, strokeRootRef } from './smart3dRootTravel'
import { useSmart3DViewport } from './smart3dViewport'
import { IdealAuthoredFigure } from './IdealAuthoredFigure'
import { authoredShotName } from './idealAuthoredMotion'
import { Smart3DJointInspector, type Inspection, type JointStatus } from './Smart3DJointInspector'
import { makeNativeJointProbe } from './smart3dJointVisibility'
import { FIT, MAX_ZOOM, MIN_ZOOM, clampPitch, orbitCamera, type Smart3DCrop } from './smart3dCameraMath'
import {
  idealRigModuleId,
  leftRigUsesRightFallback,
  rigHandFromSide,
  rigModuleIdForHand,
  type RigHand,
} from './smart3dRigAssets'

// Fiber's bundled dev reconciler logs render timings with performance.clearMeasures,
// which React Native's performance object does not have.
if (typeof performance !== 'undefined' && typeof performance.clearMeasures !== 'function') {
  ;(performance as { clearMeasures?: () => void }).clearMeasures = () => {}
}
// GLTFLoader sniffs navigator.userAgent for Safari/Firefox; React Native leaves it unset.
if (typeof navigator !== 'undefined' && typeof navigator.userAgent !== 'string') {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

export type FigureGender = 'male' | 'female'

/** Male unless the profile says Female (Other / Prefer not to say / unset use male). */
export function figureGender(profileGender: string | null | undefined): FigureGender {
  return profileGender?.trim().toLowerCase() === 'female' ? 'female' : 'male'
}

type RigGltf = { scene: THREE.Object3D }

/** Per-module parse cache so left + right (or Ideal + player) never double-fetch. */
const riggedGltfByModule = new Map<number, Promise<RigGltf>>()

function loadRiggedGltf(moduleId: number): Promise<RigGltf> {
  let pending = riggedGltfByModule.get(moduleId)
  if (!pending) {
    pending = (async () => {
      const asset = Asset.fromModule(moduleId)
      await asset.downloadAsync()
      if (!asset.localUri) throw new Error('[smart3d] glb localUri missing')
      // Prefer fetch+parse over useLoader(moduleId) — Expo's fiber polyfill throws
      // "Could not load {id}" when two Figures resolve the same require() in parallel.
      const res = await fetch(asset.localUri)
      if (!res.ok) throw new Error(`[smart3d] glb fetch failed ${res.status}`)
      const buffer = await res.arrayBuffer()
      return (await new GLTFLoader().parseAsync(buffer, '')) as RigGltf
    })().catch((e) => {
      riggedGltfByModule.delete(moduleId)
      throw e
    })
    riggedGltfByModule.set(moduleId, pending)
  }
  return pending
}

/** Load the handedness-selected v13 rig once outside useLoader, then clone per figure. */
function useRiggedGltf(moduleId: number): RigGltf | null {
  const [gltf, setGltf] = useState<RigGltf | null>(null)
  useEffect(() => {
    let cancelled = false
    setGltf(null)
    loadRiggedGltf(moduleId)
      .then((g) => {
        if (!cancelled) setGltf(g)
      })
      .catch((e) => {
        if (__DEV__) console.warn('[smart3d] glb parse failed', e)
      })
    return () => {
      cancelled = true
    }
  }, [moduleId])
  return gltf
}

/**
 * Base turn shared by both figures; `target` is set by drag / buttons, `shown` eases toward it.
 * The scene only draws on demand, so call `kick` after changing `target`.
 */
export type FigureView = {
  target: number
  shown: number
  kick?: () => void
  pitch?: number
  crop?: Smart3DCrop
  /** Native GLB time shared across the Compare and Overlay mounts. */
  playT?: number
}

const BG = '#030A17'
/** Both figures are scaled to this height so they line up when stacked. */
const FIGURE_H = 1.8
/** Arms-out width of the figures at that height, paddle included. */
const FIGURE_W = 2.5
/** Centre of each figure from the middle in the side-by-side view. */
const SIDE_X = 1.3
/** Fallback when pose/fps missing — ~BEFORE+AFTER contact window. */
const DEFAULT_SWING_SECONDS = 1.75
/** Real video pace first (1× = the swing at the speed it was filmed); tap for 0.5× slow motion. */
const PLAY_RATES = [1, 0.5] as const
type PlayRate = (typeof PLAY_RATES)[number]
const DEFAULT_PLAY_RATE: PlayRate = 1
const STEP = Math.PI / 4
const REST_ROOT = { yaw: 0, tilt: 0, drop: 0 }

type Clock = { t: number; playing: boolean }

/** Real-time length of the Play scrub window (stroke frames ÷ fps). */
function swingDurationSeconds(
  frames: PoseFrameRow[] | undefined,
  impactFrame: number | null | undefined,
  fps: number | null | undefined,
  side: 'LEFT' | 'RIGHT',
  strokeOverride?: Partial<StrokeWindow> | null
): number {
  if (!frames?.length) return DEFAULT_SWING_SECONDS
  const rate = fps && fps > 0 ? fps : 30
  const stroke = resolveStrokeWindow(frames, impactFrame ?? null, fps ?? null, side, strokeOverride)
  const sec = (stroke.endFrame - stroke.startFrame) / rate
  return Math.max(0.35, Math.min(5, Number.isFinite(sec) ? sec : DEFAULT_SWING_SECONDS))
}

function Figure({
  gltf,
  yourShot = false,
  playerHomeYaw = Math.PI,
  x,
  ghost,
  silver,
  track,
  boneTrack,
  clock,
  view,
  onReady,
  /** Map shared Play t → this figure's sample t (Ideal uses contact warp). */
  mapTime,
  poseFrames: rawPoseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  showDebugStick = false,
  /** Procedural circle paddle — off; racket is baked into the GLB. */
  showRacket = false,
  inspectBone,
  onJointStatus,
}: {
  gltf: RigGltf
  yourShot?: boolean
  playerHomeYaw?: number
  x: number
  ghost: boolean
  /** Cool silver look for Ideal Form until a dedicated silver GLB ships. */
  silver?: boolean
  track: MotionTrack | null
  boneTrack: BoneTrack | null
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  onReady: () => void
  mapTime?: (t: number) => number
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  showDebugStick?: boolean
  showRacket?: boolean
  inspectBone?: string
  onJointStatus: (status: JointStatus) => void
}) {
  /** Clip-level cleanup: confidence-weighted smoothing + image-guided arm directions. */
  const poseFrames = useMemo(() => (rawPoseFrames?.length ? refinePoseFrames(rawPoseFrames, yourShot) : rawPoseFrames), [rawPoseFrames, yourShot])
  const aspectFit = yourShot && poseFrames ? playerCameraFit(poseFrames) : undefined
  const playerGravity = aspectFit != null
  const prepared = useMemo(() => {
    // Skinned meshes need SkeletonUtils.clone so each figure gets its own skeleton.
    const root = cloneSkinned(gltf.scene)
    // Prefer hip→head height so A-pose arm span doesn't skew framing / perceived mass.
    root.updateMatrixWorld(true)
    let hipsY = 0
    let headY = 0
    root.traverse((o) => {
      if (!(o as THREE.Bone).isBone) return
      if (o.name === 'Hips') hipsY = o.getWorldPosition(new THREE.Vector3()).y
      if (o.name === 'Head') headY = o.getWorldPosition(new THREE.Vector3()).y
    })
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    // No 1.08 shrink — that left the mesh short of the stick skull.
    const stanceH = headY > hipsY ? headY - box.min.y : size.y
    const baseScale = FIGURE_H / Math.max(stanceH, 1e-3)
    const basePos = new THREE.Vector3(-center.x * baseScale, -box.min.y * baseScale, -center.z * baseScale)
    root.scale.setScalar(baseScale)
    root.position.copy(basePos)
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const src = mesh.material
      const list = (Array.isArray(src) ? src : [src]).map((m) => {
        const material = m.clone()
        if (ghost) {
          material.transparent = true
          material.opacity = 0.55
          material.depthWrite = false
        }
        // Navy V41 ships fully metallic and fully rough, with no environment map.
        // On this stage that reads as a black silhouette. Light the baked kit instead.
        if (!silver) {
          const std = material as THREE.MeshStandardMaterial
          if (std.map && std.name === 'AXEVO_Baked') {
            std.color = new THREE.Color(1, 1, 1)
            std.metalness = 0.08
            std.roughness = 0.7
            std.metalnessMap = null
            std.roughnessMap = null
            std.emissiveMap = null
            std.emissive = new THREE.Color(0, 0, 0)
            std.emissiveIntensity = 0
            std.needsUpdate = true
          }
        }
        if (!ghost && silver) {
          const std = material as THREE.MeshStandardMaterial
          // Baked-emissive skins (AXEVO Odin) already carry their final look; tinting the
          // black base colour would wash them out under scene lights.
          if (!std.emissiveMap) {
            if (std.color) std.color.lerp(new THREE.Color('#C8D0DC'), 0.45)
            if ('metalness' in std) std.metalness = Math.max(std.metalness ?? 0, 0.35)
            if ('roughness' in std) std.roughness = Math.min(std.roughness ?? 1, 0.55)
          }
        }
        return material
      })
      mesh.material = Array.isArray(src) ? list : list[0]!
      mesh.renderOrder = ghost ? 2 : 1
      const skinned = mesh as THREE.SkinnedMesh
      if (skinned.isSkinnedMesh) {
        skinned.frustumCulled = false
        // expo-gl / older three paths still read material.skinning for the shader define.
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const m = mat as THREE.Material & { skinning?: boolean }
          if ('skinning' in m) m.skinning = true
        }
      }
    })
    const { bonesByName, bind, bindPos, restDirs, skinnedMeshes } = indexSkeleton(root)
    resetBones(bonesByName, bind, bindPos)
    root.updateMatrixWorld(true)
    // Close the racket hand's fingers around the handle (baked into bind, so it persists).
    const grip = applyRacketGrip(root, bonesByName, bind)
    if (grip) {
      resetBones(bonesByName, bind, bindPos)
      root.updateMatrixWorld(true)
      if (__DEV__) console.log(`[smart3d] racket grip hand=${grip.hand} curl=${grip.scale.toFixed(2)}`)
    }
    const calib = measureRigCalibration(bonesByName)
    const plant = yourShot ? measurePlayerSoles(skinnedMeshes, calib) : null
    if (__DEV__) {
      const driven = ['LeftUpperArm', 'LeftLowerArm', 'RightUpperArm', 'RightLowerArm', 'LeftUpperLeg', 'RightUpperLeg']
      const hit = driven.filter((n) => bonesByName.has(n)).length
      console.log(
        `[smart3d] rig bones=${bonesByName.size} skinned=${skinnedMeshes.length} drivenMatch=${hit}/${driven.length} ` +
          `hipH=${calib.hipHeight.toFixed(3)} thigh=${calib.thighLen.toFixed(3)}`
      )
    }
    return { root, bonesByName, bind, bindPos, restDirs, skinnedMeshes, calib, baseScale, basePos, plant }
  }, [gltf, ghost, silver, yourShot])
  /** One scale for the swing so crouch/depth doesn't re-inflate the stick. */
  const clipAlignScale = useMemo(() => {
    if (!poseFrames?.length) return null
    return estimateClipAlignScale(poseFrames, prepared.calib, true)
  }, [poseFrames, prepared.calib])
  /** Trunk-lean correction strength: only for side-on clips (see estimateClipLeanWeight). */
  const clipLeanWeight = useMemo(() => (poseFrames?.length ? estimateClipLeanWeight(poseFrames) : 0), [poseFrames])
  /** Which way the player faces in the image — lets side-on clips follow the image's front/back limb angles. */
  const clipFacing = useMemo(() => (poseFrames?.length ? estimateClipFacing(poseFrames) : 0), [poseFrames])
  /** Stroke window for lateral root travel (stance ref at start). */
  const strokeWindow = useMemo(() => {
    if (!poseFrames?.length) return null
    return resolveStrokeWindow(yourShot && rawPoseFrames ? rawPoseFrames : poseFrames, impactFrame, fps, racketSide, strokeOverride)
  }, [yourShot, rawPoseFrames, poseFrames, impactFrame, fps, racketSide, strokeOverride])
  const sampleWindow = yourShot ? strokeWindow : strokeOverride
  const neighbours = useMemo(() => yourShot && poseFrames ? playerNeighbours(poseFrames) : null, [yourShot, poseFrames])
  const racketTrack = useMemo(
    () => (yourShot && poseFrames?.length ? buildRacketAimTrack(poseFrames, racketSide) : null),
    [yourShot, poseFrames, racketSide]
  )
  /** Image-normalized ankle/hip X at stroke start — zero travel baseline. */
  const rootRefX = useMemo(
    () => strokeRootRef(poseFrames, strokeWindow),
    [poseFrames, strokeWindow]
  )
  /**
   * How far the clip's opening stance is turned away from the camera. Removed from the
   * figure's yaw so every figure starts the swing facing the screen (same direction for
   * Your Shot and Ideal Form); the swing's own turn still plays on top of that.
   */
  const {startFaceYaw, opening} = useMemo(() => {
    if (!poseFrames?.length) return {startFaceYaw: 0, opening: null}
    const yaws: number[] = []
    const samples: PoseFrameRow[] = []
    for (const t of [0, 0.03, 0.06, 0.09]) {
      const pair = poseFramePairAtSwingT(poseFrames, impactFrame, fps, t, racketSide, sampleWindow)
      if (!pair) continue
      let a = alignPoseFrameHybrid(pair.a, {
        figureH: FIGURE_H,
        calib: prepared.calib,
        mirrorXZ: false,
        lockedScale: clipAlignScale ?? undefined,
        leanWeight: clipLeanWeight,
        facingSign: clipFacing,
        playerGravity,
      })
      if (!a) continue
      samples.push(pair.a)
      a = flipAlignedPoseY180(a)
      const y = bodyYawFromStick(a, prepared.calib)
      if (y != null && Number.isFinite(y)) yaws.push(y)
    }
    return {startFaceYaw: yaws.length ? meanAngle(yaws) : 0,
      opening: playerGravity ? openingHeading(samples) : null}
  }, [poseFrames, impactFrame, fps, racketSide, sampleWindow, prepared.calib, clipAlignScale, clipLeanWeight, clipFacing, playerGravity])
  const stance = useMemo(() => yourShot && poseFrames && strokeWindow && clipAlignScale &&
      (opening != null || poseFrames[0]?.image_calib)
    ? playerStance(poseFrames, strokeWindow, prepared.calib, clipAlignScale, opening ?? Math.PI - playerHomeYaw,
        clipLeanWeight, startFaceYaw)
    : null, [yourShot, poseFrames, strokeWindow, prepared.calib, clipAlignScale, opening, playerHomeYaw, clipLeanWeight, startFaceYaw])
  /** Aligned stick per tracked frame (alignment is the costly step; playback revisits frames). */
  const alignCache = useMemo(
    () => new Map<number, AlignedPose | null>(),
    [poseFrames, prepared.calib, clipAlignScale, clipLeanWeight, clipFacing, startFaceYaw, opening, playerGravity, playerHomeYaw, stance, racketTrack]
  )
  const livePoseAvailable = useRef(false)
  const marker = useRef<THREE.Group>(null)
  const scratch = useMemo(() => ({world:new THREE.Vector3(), eye:new THREE.Vector3(), point:new THREE.Vector3(), surface:new THREE.Vector3()}), [])
  const previousStatus = useRef('')
  /** Smoothed mesh→stick height fill (stick is sibling of root — grow mesh only). */
  const meshFill = useRef(1)
  const inspectionActive = !!inspectBone
  const hasPose = !!(poseFrames?.length || boneTrack)
  // Build the triangle index only while this figure is selected. Invalidate its pose
  // cache when backend data changes even if playback remains paused at the same time.
  const probe = useMemo(() => inspectionActive && hasPose ? makeNativeJointProbe(prepared.skinnedMeshes) : null,
    [inspectionActive, hasPose, prepared, poseFrames, impactFrame, fps, strokeOverride, racketSide, boneTrack, track, mapTime])
  useEffect(() => { previousStatus.current=''; view.current.kick?.() }, [inspectBone, probe, view])
  const group = useRef<THREE.Group>(null)
  const loggedTrack = useRef(false)
  const loggedRoot = useRef(false)
  const qaBucket = useRef(-1)
  const stickPoseRef = useRef<AlignedPose | null>(null)
  /** Previous bone locals — slerped toward each IK solve so Play feels continuous. */
  const smoothPose = useRef<Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>>(new Map())
  /** EMA of the MediaPipe stick so IK targets don't jump frame-to-frame (jagged mesh). */
  const smoothStick = useRef<AlignedPose | null>(null)
  const lastSampleT = useRef(0)
  /**
   * Lab lesson: stick + mesh must share ONE parent space (no meshFlip / pose-flip split).
   * Bind faces −Z; yaw the whole figure group so both face the camera together.
   */
  const FACE_CAM = Math.PI

  useEffect(() => {
    onReady()
    // Demand frameloop: kick a draw so the first landmark pose isn't stuck on bind.
    view.current.kick?.()
  }, [prepared, view])

  useEffect(() => {
    loggedTrack.current = false
    loggedRoot.current = false
    qaBucket.current = -1
    smoothPose.current.clear()
    smoothStick.current = null
    lastSampleT.current = 0
    meshFill.current = 1
    prepared.root.scale.setScalar(prepared.baseScale)
    prepared.root.position.copy(prepared.basePos)
    view.current.kick?.()
  }, [boneTrack, poseFrames, view, prepared])

  const softenBones = (delta: number, sampleT: number, armPace = 0) => {
    // Big scrub jumps snap; small Play steps ease like the sample mixer scrubbing a clip.
    const jumped = Math.abs(sampleT - lastSampleT.current) > 0.07
    lastSampleT.current = sampleT
    const step = Math.min(Math.max(delta, 0), 1 / 20)
    // Light smoothing only — heavy EMA made the mesh drift away from PoseScrub (raw MP).
    // Toes stay locked; Foot is now a limited ankle (dorsi/plantar clamp), so light EMA is safe.
    const armBone = /Arm|Hand/
    const lockFoot = /Toe/
    for (const [name, bone] of prepared.bonesByName) {
      if (lockFoot.test(name)) continue
      const rate = armBone.test(name) ? 40 * (1 + armPace) : 48
      const alpha = jumped ? 1 : 1 - Math.exp(-step * rate)
      let slot = smoothPose.current.get(name)
      if (!slot) {
        slot = { q: bone.quaternion.clone(), p: bone.position.clone() }
        smoothPose.current.set(name, slot)
      }
      if (jumped) {
        slot.q.copy(bone.quaternion)
        slot.p.copy(bone.position)
      } else {
        slot.q.slerp(bone.quaternion, alpha)
        slot.p.lerp(bone.position, alpha)
      }
      bone.quaternion.copy(slot.q)
      bone.position.copy(slot.p)
      bone.updateMatrix()
    }
  }

  /** Refresh skinning after bone locals change (stick + mesh already share group space). */
  const commitSkinnedPose = () => {
    const g = group.current
    if (!g) return
    g.updateWorldMatrix(true, true)
    updateSkinnedMeshes(prepared.skinnedMeshes)
  }

  useFrame((_, delta) => {
    const g = group.current
    if (!g) return
    const t = mapTime ? mapTime(clock.current.t) : clock.current.t
    const sample = boneTrack ? sampleBoneTrack(boneTrack, t) : null
    const calib: RigCalibration = prepared.calib
    // Align into hip space (+Z forward), then Ry(180) into GLB bind (−Z forward).
    // Without the flip, stick + mesh share FACE_CAM but start 180° apart → opposite legs.
    let aligned: AlignedPose | null = null
    let armPace = 0
    if (poseFrames?.length) {
      const pair = poseFramePairAtSwingT(poseFrames, impactFrame, fps, t, racketSide, sampleWindow)
      if (pair) {
        const alignRow = (row: PoseFrameRow): AlignedPose | null => {
          const hit = alignCache.get(row.frame)
          if (hit !== undefined) return hit
          const gap = neighbours?.gaps.get(row.frame)
          if (gap) {
            const [lo,hi] = gap
            const a = alignRow(lo), b = alignRow(hi)
            if (a && b) {
              const bridged = lerpAlignedPose(a,b,(row.frame-lo.frame)/(hi.frame-lo.frame))
              if (alignCache.size > 400) alignCache.clear()
              alignCache.set(row.frame, bridged)
              return bridged
            }
          }
          if (neighbours && !neighbours.trackedTorso(row)) return null
          const v = alignPoseFrameHybrid(row, {
            figureH: FIGURE_H,
            calib,
            mirrorXZ: false,
            lockedScale: clipAlignScale ?? undefined,
            leanWeight: clipLeanWeight,
            facingSign: clipFacing,
            playerGravity,
            playerHomeYaw: yourShot ? playerHomeYaw : undefined,
          })
          const aspect = aspectFit ?? (yourShot ? row.image_calib?.aspect : undefined)
          if (v && aspect != null) preservePlayerTurn(v, row, opening, startFaceYaw, clipLeanWeight, aspect, playerHomeYaw)
          if (v) stance?.(v, row)
          if (v && racketTrack) {
            const sample = racketTrack.get(row.frame)
            if (sample) {
              const dir = racketDirInAlignedSpace(row, sample, {
                opening,
                startFaceYaw,
                leanWeight: clipLeanWeight,
                homeYaw: playerHomeYaw,
                aspect: aspect ?? null,
              })
              if (dir) v.racketDir = dir
            }
          }
          if (alignCache.size > 400) alignCache.clear()
          alignCache.set(row.frame, v)
          return v
        }
        const a = alignRow(pair.a)
        const b = alignRow(pair.b)
        if (a && b && pair.a.frame !== pair.b.frame) {
          // Neighbouring tracked frames give the motion a slope, so it flows through each
          // sample instead of changing speed at every frame boundary.
          let prevRow: PoseFrameRow | null = null
          let nextRow: PoseFrameRow | null = null
          for (const row of poseFrames) {
            if (row.frame < pair.a.frame && (!prevRow || row.frame > prevRow.frame)) prevRow = row
            if (row.frame > pair.b.frame && (!nextRow || row.frame < nextRow.frame)) nextRow = row
          }
          const pa = prevRow ? alignRow(prevRow) : null
          const pb = nextRow ? alignRow(nextRow) : null
          aligned = hermiteAlignedPose(
            pa,
            a,
            b,
            pb,
            prevRow?.frame ?? pair.a.frame,
            pair.a.frame,
            pair.b.frame,
            nextRow?.frame ?? pair.b.frame,
            pair.alpha
          )
        } else aligned = a ?? b
        // Pre-flip image X points left. The silver rig's front preset has
        // net group yaw 2π; account for the subsequent bind rotation once.
        if (aligned && rootRefX != null) {
          const rootX = lerpRootTravelMeters(pair.a, pair.b, pair.alpha, rootRefX, FIGURE_H)
          if (Math.abs(rootX) > 1e-5) {
            const joints = new Map<string, THREE.Vector3>()
            for (const [name, p] of aligned.joints) {
              const point = p.clone()
              point.x += yourShot && Math.cos(playerHomeYaw) < 0 ? -rootX : rootX
              joints.set(name, point)
            }
            aligned = { ...aligned, joints }
          }
          if (__DEV__ && !loggedRoot.current) {
            loggedRoot.current = true
            console.log(
              `[smart3d:root] refX=${rootRefX.toFixed(3)} rootX@t=${rootX.toFixed(3)}m ` +
                `stroke=${strokeWindow ? `${strokeWindow.startFrame}-${strokeWindow.endFrame}` : 'none'}`
            )
          }
        }
        // Shared with Ideal: hybrid remaps world legs into the image frame first, so
        // this flip never has to be skipped (skipping broke legs backward vs torso).
        // Bind-space flip only (XZ) — never rename LEFT↔RIGHT; that crosses limbs.
        if (aligned) aligned = flipAlignedPoseY180(aligned)
        // Follow the pose, but only smooth the noise. A fixed blend trailed fast swings
        // (the contact frames people compare to the video). Still frames stay smoothed;
        // a real step in the swing is followed almost immediately.
        if (aligned) {
          const jumped = Math.abs(t - lastSampleT.current) > 0.07
          const prevStick = smoothStick.current
          // A joint the tracker lost for a frame must not vanish: an arm with no elbow/wrist
          // target falls back to the bind pose (arms hanging at the side) for that frame and
          // then snaps back out. Keep its last known place until it is tracked again.
          if (prevStick && !jumped) {
            let patched: Map<string, THREE.Vector3> | null = null
            for (const [name, p] of prevStick.joints) {
              if (aligned.joints.has(name)) continue
              if (!patched) patched = new Map(aligned.joints)
              patched.set(name, p.clone())
            }
            if (patched) aligned = { ...aligned, joints: patched }
          }
          if (!jumped && prevStick) {
            let move = 0
            let n = 0
            for (const [name, p] of aligned.joints) {
              const q = prevStick.joints.get(name)
              if (!q) continue
              move += p.distanceTo(q)
              n++
            }
            const step = n ? move / n : 0
            const pace = Math.min(1, Math.max(0, (step - 0.004) / 0.03))
            // On reliable world clips, reduce arm lag only while the striking
            // wrist moves quickly. The stick already filtered single-row noise.
            if (playerGravity) {
              const name = racketSide + '_WRIST'
              const a = prevStick.joints.get(name), b = aligned.joints.get(name)
              if (a && b) armPace = THREE.MathUtils.smoothstep(a.distanceTo(b), 0.004, 0.034)
            }
            aligned = lerpAlignedPose(prevStick, aligned, 0.5 + 0.46 * pace)
          }
          smoothStick.current = aligned
        }
      }
    }

    g.position.set(x, 0, 0)
    g.rotation.set(0, FACE_CAM + view.current.shown - startFaceYaw, 0)
    g.updateWorldMatrix(true, true)

    livePoseAvailable.current = false
    let aimed = 0
    /**
     * Drive like RuView / MiKaPo / PoseSense:
     * 1) Pelvis + segment *directions* from MediaPipe (rig keeps bone lengths).
     * 2) Debug stick sampled from posed bones so dots stay tethered to the mesh.
     * 3) Hinge boneTrack only when MediaPipe frames are missing.
     */
    if (aligned) {
      try {
        resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
        meshFill.current = 1
        prepared.root.scale.setScalar(prepared.baseScale)
        prepared.root.position.copy(prepared.basePos)
        // Solve at yaw 0 so figure-local MP dirs match world during aim.
        g.rotation.set(0, 0, 0)
        g.position.set(x, 0, 0)
        g.updateWorldMatrix(true, true)
        aimed = applyIkRetarget(
          prepared.bonesByName,
          prepared.restDirs,
          prepared.bind,
          aligned,
          calib,
          prepared.bindPos,
          g,
          yourShot,
          stance && prepared.plant ? () => prepared.plant!.heights(prepared.root) : undefined,
          racketSide
        )
        livePoseAvailable.current = aimed > 0
        if (yourShot && aimed === 0) throw new Error('No driven bones')
        softenBones(delta, t, armPace)
        prepared.plant?.plant(prepared.root)
        // Tether overlay to the character after smoothing (not raw MP positions).
        if (showDebugStick) {
          g.updateWorldMatrix(true, true)
          stickPoseRef.current = sampleStickFromBones(prepared.bonesByName, g, aligned)
        } else {
          stickPoseRef.current = null
        }
        g.rotation.set(0, FACE_CAM + view.current.shown - startFaceYaw, 0)
        g.position.set(x, 0, 0)
        commitSkinnedPose()
        if (__DEV__) {
          const bucket = Math.round(t * 10)
          if (qaBucket.current !== bucket) {
            qaBucket.current = bucket
            const report = measureBiomech(
              prepared.bonesByName,
              aligned,
              t,
              aimed,
              sample,
              g
            )
            console.log(formatBiomechQa(report), 'stick-link')
          }
        }
        return
      } catch (e) {
        if (__DEV__) console.warn('[smart3d] stick IK frame failed', e)
        livePoseAvailable.current = false
        stickPoseRef.current = null
      }
    } else {
      stickPoseRef.current = null
    }

    if (boneTrack && sample) {
      if (yourShot) prepared.root.position.copy(prepared.basePos)
      resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
      aimed = applyLandmarkPose(prepared.bonesByName, prepared.restDirs, prepared.bind, sample)
      livePoseAvailable.current = aimed > 0
      softenBones(delta, t)
      g.rotation.set(
        sample.joints.spinePitch * 0.35,
        FACE_CAM + view.current.shown + sample.root.yaw * 0.85,
        sample.root.tilt * 0.55
      )
      g.position.set(x, -sample.root.drop * FIGURE_H, 0)
      commitSkinnedPose()
      if (__DEV__) {
        const bucket = Math.round(t * 10)
        if (qaBucket.current !== bucket) {
          qaBucket.current = bucket
          console.log(formatPoseMatchQa(sample, t), 'hinge-fallback')
        }
      }
      return
    }

    if (__DEV__ && !loggedTrack.current) {
      loggedTrack.current = true
      console.log('[smart3d] no stick/boneTrack — torso yaw only (T/A-pose limbs)')
    }
    const pose = track ? sampleTrack(track, t) : REST_ROOT
    if (yourShot) prepared.root.position.copy(prepared.basePos)
    resetBones(prepared.bonesByName, prepared.bind, prepared.bindPos)
    g.rotation.set(0, FACE_CAM + view.current.shown + pose.yaw, pose.tilt)
    g.position.set(x, -pose.drop * FIGURE_H, 0)
    commitSkinnedPose()
  }, -2)

  useFrame(({camera,size}) => {
    const indicator=marker.current
    if (!indicator || !inspectBone) return
    const bone=prepared.bonesByName.get(inspectBone)
    let status: JointStatus='unavailable'
    indicator.visible=false
    if (probe && bone && group.current && livePoseAvailable.current) {
      group.current.updateWorldMatrix(true,true)
      camera.updateWorldMatrix(true,false)
      bone.getWorldPosition(scratch.world)
      camera.getWorldPosition(scratch.eye)
      const projected=scratch.point.copy(scratch.world).project(camera)
      if (Math.abs(projected.x)>1 || Math.abs(projected.y)>1 || Math.abs(projected.z)>1) status='outside'
      else if (probe(inspectBone,scratch.world,scratch.eye,clock.current.t,scratch.surface)) {
        // Anchor to the pivot's exact camera ray, just in front of its local skin.
        // Depth testing still respects a different opaque figure or an external racket.
        const depth=-scratch.point.copy(scratch.surface).applyMatrix4(camera.matrixWorldInverse).z
        const radius=12 * depth / (Math.max(1,size.height) * camera.projectionMatrix.elements[5]!)
        indicator.position.copy(scratch.surface).addScaledVector(scratch.point.subVectors(scratch.eye,scratch.surface).normalize(),.0008)
        indicator.quaternion.copy(camera.quaternion)
        indicator.scale.setScalar(radius)
        indicator.visible=true
        status='visible'
      } else status='hidden'
    }
    if (previousStatus.current!==inspectBone+status) {
      previousStatus.current=inspectBone+status
      onJointStatus(status)
    }
  }, -1)

  return (
    <>
    {/* Stick + mesh share this group — same lab architecture (one space, model follows stick). */}
    <group ref={group}>
      <primitive object={prepared.root} />
      {showDebugStick ? <Smart3DDebugStick poseRef={stickPoseRef} /> : null}
    </group>
    {inspectionActive ? <group ref={marker} visible={false}>
      <mesh renderOrder={9}>
        <circleGeometry args={[1,24]} />
        <meshBasicMaterial color="#FFFFFF" depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh renderOrder={10}>
        <circleGeometry args={[.66,24]} />
        <meshBasicMaterial color={silver ? '#465BD3' : '#0048FF'} depthWrite={false} toneMapped={false} />
      </mesh>
    </group> : null}
    </>
  )
}

function Floor({ x }: { x: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, 0.002, 0]}>
      <circleGeometry args={[0.75, 48]} />
      <meshBasicMaterial color="#0048FF" transparent opacity={0.22} />
    </mesh>
  )
}

/** Advances the swing and eases the turn; runs before the figures read them. */
function Driver({
  clock,
  view,
  playSecondsRef,
  onEnd,
  onPlayTime,
}: {
  clock: MutableRefObject<Clock>
  view: MutableRefObject<FigureView>
  /** Wall-clock seconds for t=0→1 at the current rate (swing duration / playRate). */
  playSecondsRef: MutableRefObject<number>
  onEnd: () => void
  onPlayTime?: (t: number, playing: boolean) => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const lastEmit = useRef(-1)
  const lastEmitMs = useRef(0)
  useEffect(() => {
    const v = view.current
    v.kick = invalidate
    return () => {
      if (v.kick === invalidate) v.kick = undefined
    }
  }, [view, invalidate])
  useFrame((_, delta) => {
    const v = view.current
    // Long gaps between on-demand frames must not jump the swing or the turn.
    const step = Math.min(delta, 1 / 20)
    v.shown += (v.target - v.shown) * (1 - Math.exp(-step * 10))
    if (Math.abs(v.target - v.shown) < 1e-4) v.shown = v.target
    const c = clock.current
    if (c.playing) {
      const span = Math.max(0.2, playSecondsRef.current)
      // The swing clock follows real time even when the renderer is slow (the 1/20 s cap above is
      // only for the camera turn); capping it made a slow device play the swing in slow motion.
      c.t += Math.min(delta, 0.25) / span
      // Loop the swing scrub until the user pauses.
      if (c.t >= 1) {
        c.t = c.t % 1
        onEnd()
      }
    }
    // The readout under the canvas only needs ~12 updates a second. Re-rendering the whole screen
    // on every drawn frame starves the JS thread on phones and makes the figures hitch.
    const nowMs = Date.now()
    if (onPlayTime && (c.playing ? nowMs - lastEmitMs.current > 80 : Math.abs(c.t - lastEmit.current) > 0.01)) {
      lastEmit.current = c.t
      lastEmitMs.current = nowMs
      onPlayTime(c.t, c.playing)
    }
    if (c.playing || v.shown !== v.target) invalidate()
  }, -3)
  return null
}

type CameraWindow = { crop: Smart3DCrop; pitch: number; apply?: () => void }

/** Fit the figures first, then display the selected window of that projection. */
function CameraRig({ span, windowRef }: { span: number; windowRef: MutableRefObject<CameraWindow> }) {
  const { camera, size, invalidate } = useThree()
  const { width, height } = size
  useLayoutEffect(() => {
    if (width <= 0 || height <= 0) return
    const cam = camera as THREE.PerspectiveCamera
    const aspect = width / height
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const dist = Math.max((FIGURE_H * 1.2) / 2 / half, span / 2 / (half * aspect))
    cam.aspect = aspect

    const cameraWindow = windowRef.current
    const apply = () => {
      const { zoom, left, top } = cameraWindow.crop
      const orbit = orbitCamera(dist, cameraWindow.pitch, FIGURE_H)
      cam.position.set(0, orbit.y, orbit.z)
      cam.lookAt(0, orbit.targetY, 0)
      if (zoom === 1 && left === 0 && top === 0) cam.clearViewOffset()
      else cam.setViewOffset(width, height, left * width, top * height, width / zoom, height / zoom)
      invalidate()
    }
    cameraWindow.apply = apply
    apply()
    return () => {
      if (cameraWindow.apply === apply) cameraWindow.apply = undefined
    }
  }, [camera, width, height, span, invalidate, windowRef])
  return null
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    if (__DEV__) console.warn('[smart3d] GLB scene failed', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

type Props = {
  /** `side`: Your Shot left, Ideal Form right. `stack`: both on one spot. */
  arrangement: 'side' | 'stack'
  gender: FigureGender
  playerTrack: MotionTrack | null
  idealTrack: MotionTrack
  /** Skinned limb tracks; when set, Play bends elbows/knees instead of T-pose. */
  playerBoneTrack?: BoneTrack | null
  idealBoneTrack?: BoneTrack | null
  view: MutableRefObject<FigureView>
  onPinchActiveChange?: (active: boolean) => void
  style?: StyleProp<ViewStyle>
  /** Grow to the parent's height instead of the canvas style's. */
  fill?: boolean
  /** Hide the built-in rotate / play row (parent chrome owns playback). */
  hideControls?: boolean
  /** Drawn over the canvas (labels, view presets). */
  children?: ReactNode
  /**
   * Play position in each swing's own 0..1: `t` = Your Shot, `idealT` = Ideal. They differ when
   * the two swings have different real durations (the shorter one holds at 1 until the loop restarts).
   */
  onPlayTime?: (t: number, playing: boolean, idealT?: number) => void
  /** Your Shot MediaPipe frames (aim retarget + debug stick). */
  poseFrames?: PoseFrameRow[]
  impactFrame?: number | null
  fps?: number | null
  racketSide?: 'LEFT' | 'RIGHT'
  strokeOverride?: Partial<StrokeWindow> | null
  /** Ideal Form MediaPipe frames (aim retarget). */
  idealPoseFrames?: PoseFrameRow[]
  idealImpactFrame?: number | null
  idealFps?: number | null
  idealStrokeOverride?: Partial<StrokeWindow> | null
  /**
   * Compare only. When this shot is one of the nine Ideal Form swings, the right-hand figure
   * keeps the clean Ideal model and follows the matched ideal-form pose. Your Shot is unchanged.
   */
  idealShotLabel?: string | null
  /** Matched ideal-form stroke. Grip follows this swing, not the player's label. */
  idealGripLabel?: string | null
  /** False until the matched ideal-form pose request has finished, successfully or not. */
  idealPoseSettled?: boolean
  /** Show MediaPipe stick parented to Your Shot figure (DEV / QA). */
  showDebugStick?: boolean
  /** Attach padel racket proxy to the striking hand. */
  showRacket?: boolean
  /** Yaw restored by reset — filmed shot angle (see `figureYawForShot`). */
  homeYaw?: number
  testID?: string
}

/**
 * Ideal Form and the player as GLB figures. Drag to turn both figures or pinch to inspect a
 * point on either one. Play runs both through the swing to contact and the follow-through.
 */
export function Smart3DModels({
  arrangement,
  gender,
  playerTrack,
  idealTrack,
  playerBoneTrack = null,
  idealBoneTrack = null,
  view,
  onPinchActiveChange,
  style,
  fill = false,
  hideControls = false,
  children,
  onPlayTime,
  poseFrames,
  impactFrame = null,
  fps = null,
  racketSide = 'RIGHT',
  strokeOverride = null,
  idealPoseFrames,
  idealImpactFrame = null,
  idealFps = null,
  idealStrokeOverride = null,
  idealShotLabel = null,
  idealGripLabel = null,
  idealPoseSettled = true,
  showDebugStick = false,
  showRacket = false,
  homeYaw = Math.PI,
  testID,
}: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const clock = useRef<Clock>({ t: view.current.playT ?? 0, playing: false })
  const [playing, setPlaying] = useState(false)
  const [playT, setPlayT] = useState(clock.current.t)
  /** Default 1× = real video pace; tap for 0.5× slow motion. */
  const [playRate, setPlayRate] = useState<PlayRate>(DEFAULT_PLAY_RATE)
  const [playerReady, setPlayerReady] = useState(false)
  const [idealReady, setIdealReady] = useState(false)
  const cameraWindow = useRef<CameraWindow>({ crop: view.current.crop ?? FIT, pitch: view.current.pitch ?? 0 })
  const [inspection, setInspection] = useState<Inspection>(null)
  const [jointStatus, setJointStatus] = useState<JointStatus>('visible')
  const [moveMode, setMoveMode] = useState(false)
  /** Off by default so Compare can scroll; toggle on to drag-orbit the figures. */
  const [orbitEnabled, setOrbitEnabled] = useState(false)
  const [zoom, setZoom] = useState(cameraWindow.current.crop.zoom)
  const scrubW = useRef(1)
  const onPlayTimeRef = useRef(onPlayTime)
  onPlayTimeRef.current = onPlayTime
  const side = arrangement === 'side'
  // Your Shot: Azure Champion left/right. Ideal Form: unchanged v13.
  const rigHand: RigHand = rigHandFromSide(racketSide)
  const playerRigModuleId = useMemo(() => rigModuleIdForHand(rigHand), [rigHand])
  const idealModuleId = useMemo(() => idealRigModuleId(rigHand), [rigHand])
  const playerGltf = useRiggedGltf(playerRigModuleId)
  const idealGltf = useRiggedGltf(idealModuleId)
  useEffect(() => {
    if (!__DEV__) return
    console.log(
      `[smart3d] yourShot hand=${rigHand} racketSide=${racketSide}` +
        (leftRigUsesRightFallback() ? ' (L/R GLB slots share one file)' : ' (dedicated L/R Champion GLBs)')
    )
  }, [rigHand, racketSide])

  const swingSeconds = useMemo(
    () => swingDurationSeconds(poseFrames, impactFrame, fps, racketSide, strokeOverride),
    [poseFrames, impactFrame, fps, racketSide, strokeOverride]
  )
  useEffect(() => {
    if (__DEV__) console.log(`[smart3d] swing window ${swingSeconds.toFixed(2)}s @ ${fps ?? 'default'} fps, rate ${playRate}x`)
  }, [swingSeconds, fps, playRate])
  /**
   * Compare plays each figure at its own real speed from a shared start: the shared clock runs
   * over the longer of the two swings, and the shorter one simply holds its finish pose until
   * the loop restarts. (No contact warp — that stretched one swing to fit the other.)
   */
  const authoredName =
    arrangement === 'side' && racketSide === 'RIGHT' ? authoredShotName(idealShotLabel) : null
  const idealPoseReady = Boolean(idealPoseFrames?.length)
  const usePoseIdeal = Boolean(authoredName && idealPoseReady)
  const idealSwingSeconds = useMemo(
    () =>
      idealPoseFrames?.length
        ? swingDurationSeconds(idealPoseFrames, idealImpactFrame, idealFps, racketSide, idealStrokeOverride)
        : swingSeconds,
    [idealPoseFrames, idealImpactFrame, idealFps, racketSide, idealStrokeOverride, swingSeconds]
  )
  const totalSwingSeconds = Math.max(swingSeconds, idealSwingSeconds)
  const durationsRef = useRef({ player: swingSeconds, ideal: idealSwingSeconds, total: totalSwingSeconds })
  durationsRef.current = { player: swingSeconds, ideal: idealSwingSeconds, total: totalSwingSeconds }
  const mapPlayerTime = useCallback(
    (t: number) => Math.min(1, (t * durationsRef.current.total) / durationsRef.current.player),
    []
  )
  const mapIdealTime = useCallback(
    (t: number) => Math.min(1, (t * durationsRef.current.total) / durationsRef.current.ideal),
    []
  )
  const emitPlayTime = (t: number, isPlaying: boolean) =>
    onPlayTimeRef.current?.(mapPlayerTime(t), isPlaying, mapIdealTime(t))
  useEffect(() => {
    if (__DEV__) {
      console.log(
        `[smart3d] compare durations you=${swingSeconds.toFixed(2)}s ideal=${idealSwingSeconds.toFixed(2)}s (shared loop ${totalSwingSeconds.toFixed(2)}s)`
      )
    }
  }, [swingSeconds, idealSwingSeconds, totalSwingSeconds])
  const playSecondsRef = useRef(totalSwingSeconds / playRate)
  playSecondsRef.current = Math.max(0.2, totalSwingSeconds / playRate)

  const cyclePlayRate = () => {
    setPlayRate((prev) => {
      const i = PLAY_RATES.indexOf(prev)
      return PLAY_RATES[(i + 1) % PLAY_RATES.length]!
    })
  }

  const playerSource = playerGltf ?? null
  const idealSource = usePoseIdeal
    ? `pose:${authoredName}`
    : authoredName && !idealPoseSettled
      ? `wait:${authoredName}`
      : (idealGltf ?? null)
  const [seenPlayerSource, setSeenPlayerSource] = useState(playerSource)
  const [seenIdealSource, setSeenIdealSource] = useState(idealSource)
  if (playerSource !== seenPlayerSource) {
    // Only the figure whose source changed reports again. Resetting both leaves
    // the other side loaded but silent, so Compare never leaves the spinner.
    setSeenPlayerSource(playerSource)
    setPlayerReady(false)
  }
  if (idealSource !== seenIdealSource) {
    setSeenIdealSource(idealSource)
    setIdealReady(false)
  }

  useEffect(() => {
    if (!orbitEnabled) onPinchActiveChange?.(false)
  }, [orbitEnabled, onPinchActiveChange])

  useEffect(() => {
    emitPlayTime(clock.current.t, clock.current.playing)
    setPlayT(clock.current.t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const viewport = useSmart3DViewport({
    claimOnStart: orbitEnabled,
    orbitEnabled,
    initialCrop: cameraWindow.current.crop,
    moveMode,
    onInteractionActiveChange: onPinchActiveChange,
    onElevation: (dy) => {
      const pitch = clampPitch(cameraWindow.current.pitch + dy * Math.PI / 2)
      view.current.pitch = cameraWindow.current.pitch = pitch
      cameraWindow.current.apply?.()
    },
    onOrbit: (deltaFraction) => {
      view.current.target += deltaFraction * Math.PI * 1.5
      view.current.kick?.()
    },
    onZoomChange: (crop) => {
      view.current.crop = cameraWindow.current.crop = crop
      setZoom(crop.zoom)
      cameraWindow.current.apply?.()
    },
  })

  const resetCamera = () => {
    viewport.reset()
    view.current.pitch = cameraWindow.current.pitch = 0
    view.current.target = view.current.shown = homeYaw
    setMoveMode(false)
    cameraWindow.current.apply?.()
    view.current.kick?.()
  }

  const setPlayClock = (t: number, isPlaying = false) => {
    const c = clock.current
    c.t = Math.max(0, Math.min(1, t))
    c.playing = isPlaying
    view.current.playT = c.t
    setPlaying(isPlaying)
    setPlayT(c.t)
    emitPlayTime(c.t, isPlaying)
    view.current.kick?.()
  }

  const togglePlay = () => {
    const c = clock.current
    if (c.playing) {
      setPlayClock(c.t, false)
      return
    }
    // Resume the loop from where it was paused (wrap if somehow at the end).
    if (c.t >= 1) c.t = 0
    setPlayClock(c.t, true)
  }

  const scrubTo = (locationX: number) => {
    const w = Math.max(1, scrubW.current)
    setPlayClock(locationX / w, false)
  }

  const turn = (dir: 1 | -1) => {
    view.current.target += dir * STEP
    view.current.kick?.()
  }

  const loading = !playerReady || !idealReady
  useEffect(() => {
    if (!loading) view.current.kick?.()
  }, [loading, view])
  const span = side ? SIDE_X * 2 + FIGURE_W : FIGURE_W
  const playerX = side ? -SIDE_X : 0
  const idealX = side ? SIDE_X : 0

  return (
    <View style={[styles.wrap, fill && styles.grow]} testID={testID}>
      <View style={[styles.canvasBox, style, fill && styles.grow]}>
        <SceneBoundary
          fallback={
            <View style={styles.center}>
              <Text allowFontScaling={false} style={[styles.note, { fontFamily: theme.mediumFont }]}>
                {t('analysis.smart3dOrbitFailed')}
              </Text>
            </View>
          }
        >
          <Canvas
            key={gender}
            style={StyleSheet.absoluteFillObject}
            frameloop="demand"
            camera={{ fov: 30, near: 0.1, far: 100 }}
            onCreated={({ gl }) => gl.setClearColor(BG, 1)}
          >
            <Driver
              clock={clock}
              view={view}
              playSecondsRef={playSecondsRef}
              onEnd={() => {
                // Loop wrap — keep playing; just sync scrub UI to the restarted t.
                view.current.playT = clock.current.t
                setPlayT(clock.current.t)
              }}
              onPlayTime={(t, isPlaying) => {
                view.current.playT = t
                setPlayT(t)
                setPlaying(isPlaying)
                emitPlayTime(t, isPlaying)
              }}
            />
            <CameraRig span={span} windowRef={cameraWindow} />
            <ambientLight intensity={1.1} />
            <directionalLight position={[2, 4, 5]} intensity={2.2} />
            <directionalLight position={[-3, 2, -4]} intensity={1.2} color="#7AB8FF" />
            <group visible={!loading}>
            {side ? (
              <>
                <Floor x={-SIDE_X} />
                <Floor x={SIDE_X} />
              </>
            ) : (
              <Floor x={0} />
            )}
            </group>
            {playerGltf && (idealGltf || usePoseIdeal || (authoredName && !idealPoseSettled)) ? (
              <Suspense fallback={null}>
                <group visible={!loading}>
                <Figure
                  gltf={playerGltf}
                  yourShot
                  playerHomeYaw={homeYaw}
                  inspectBone={inspection?.role === 'player' ? inspection.bone : undefined}
                  onJointStatus={setJointStatus}
                  x={playerX}
                  ghost={!side}
                  track={playerTrack}
                  boneTrack={playerBoneTrack}
                  clock={clock}
                  view={view}
                  mapTime={mapPlayerTime}
                  poseFrames={poseFrames}
                  impactFrame={impactFrame}
                  fps={fps}
                  racketSide={racketSide}
                  strokeOverride={strokeOverride}
                  showDebugStick={showDebugStick}
                  showRacket={showRacket}
                  onReady={() => setPlayerReady(true)}
                />
                </group>
                <group visible={!loading}>
                {usePoseIdeal && idealPoseFrames ? (
                  <IdealAuthoredFigure
                    shotName={idealGripLabel || authoredName!}
                    poseFrames={idealPoseFrames}
                    impactFrame={idealImpactFrame}
                    fps={idealFps}
                    racketSide={racketSide}
                    strokeOverride={idealStrokeOverride}
                    x={idealX}
                    clock={clock}
                    mapTime={mapIdealTime}
                    view={view}
                    onReady={() => setIdealReady(true)}
                  />
                ) : authoredName && !idealPoseSettled ? null : idealGltf ? (
                  <Figure
                    gltf={idealGltf}
                    inspectBone={inspection?.role === 'ideal' ? inspection.bone : undefined}
                    onJointStatus={setJointStatus}
                    x={idealX}
                    ghost={false}
                    silver
                    track={idealTrack}
                    boneTrack={idealBoneTrack}
                    clock={clock}
                    view={view}
                    mapTime={mapIdealTime}
                    poseFrames={idealPoseFrames}
                    impactFrame={idealImpactFrame}
                    fps={idealFps}
                    racketSide={racketSide}
                    strokeOverride={idealStrokeOverride}
                    showDebugStick={showDebugStick}
                    showRacket={showRacket}
                    onReady={() => setIdealReady(true)}
                  />
                ) : null}
                </group>
              </Suspense>
            ) : null}
          </Canvas>
        </SceneBoundary>
        <View
          collapsable={false}
          style={StyleSheet.absoluteFillObject}
          onLayout={viewport.onLayout}
          // Off → touches pass through to the Compare ScrollView (no accidental orbit).
          pointerEvents={orbitEnabled ? 'auto' : 'none'}
          {...(orbitEnabled ? viewport.panHandlers : {})}
        />
        {loading ? (
          <View pointerEvents="none" style={[styles.center, styles.loadingCover]}>
            <ActivityIndicator size="small" color="#7AECFF" />
          </View>
        ) : null}
        {children}
      </View>
      {hideControls ? null : (
        <>
          <View style={styles.toolRow}>
            <View style={styles.inspectSlot}>
              <Smart3DJointInspector
                value={inspection}
                status={jointStatus}
                onChange={(choice) => {
                  setJointStatus('visible')
                  setInspection(choice)
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                orbitEnabled
                  ? t('analysis.smart3dOrbitToggleOn', { defaultValue: 'Orbit on — tap to scroll' })
                  : t('analysis.smart3dOrbitToggle', { defaultValue: 'Orbit model' })
              }
              accessibilityState={{ selected: orbitEnabled }}
              testID={testID ? `${testID}-orbit` : 'smart3d-orbit-toggle'}
              onPress={() => setOrbitEnabled((on) => !on)}
              style={[styles.ctrl, orbitEnabled && styles.activeControl]}
            >
              <MaterialCommunityIcons name="rotate-3d-variant" size={22} color={UI.text} />
            </Pressable>
          </View>
          <View style={styles.cameraControls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('analysis.smart3dMoveCamera', { defaultValue: 'Move camera' })}
              accessibilityState={{ selected: moveMode }}
              testID={testID ? `${testID}-move` : undefined}
              onPress={() => setMoveMode((previous) => !previous)}
              style={[styles.ctrl, moveMode && styles.activeControl]}
            >
              <MaterialCommunityIcons name="cursor-move" size={20} color={UI.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('analysis.smart3dZoomOut', { defaultValue: 'Zoom out' })}
              disabled={zoom <= MIN_ZOOM} accessibilityState={{ disabled: zoom <= MIN_ZOOM }}
              onPress={() => viewport.zoomBy(1 / 1.35)} style={[styles.ctrl, zoom <= MIN_ZOOM && styles.ctrlOff]}>
              <Ionicons name="remove" size={22} color={UI.text} />
            </Pressable>
            <Text allowFontScaling={false} style={[styles.zoomValue, { fontFamily: theme.mediumFont }]}>{Number(zoom.toFixed(2))}×</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('analysis.smart3dZoomIn', { defaultValue: 'Zoom in' })}
              disabled={zoom >= MAX_ZOOM} accessibilityState={{ disabled: zoom >= MAX_ZOOM }}
              onPress={() => viewport.zoomBy(1.35)} style={[styles.ctrl, zoom >= MAX_ZOOM && styles.ctrlOff]}>
              <Ionicons name="add" size={22} color={UI.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('analysis.smart3dResetCamera', { defaultValue: 'Reset camera' })}
              onPress={resetCamera} style={styles.ctrl} testID={testID ? `${testID}-reset` : undefined}>
              <MaterialCommunityIcons name="restore" size={20} color={UI.text} />
            </Pressable>
          </View>
          <View
            style={styles.scrubWrap}
            onLayout={(e) => {
              scrubW.current = e.nativeEvent.layout.width
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => scrubTo(e.nativeEvent.locationX)}
            onResponderMove={(e) => scrubTo(e.nativeEvent.locationX)}
            testID={testID ? `${testID}-scrubber` : undefined}
          >
            <View style={styles.scrubTrack}>
              <View style={[styles.scrubFill, { width: `${Math.round(playT * 100)}%` as `${number}%` }]} />
              <View style={[styles.scrubThumb, { left: `${Math.round(playT * 100)}%` as `${number}%` }]} />
            </View>
            <Text allowFontScaling={false} style={[styles.scrubLabel, { fontFamily: theme.mediumFont }]}>
              {`t=${playT.toFixed(2)}`}
            </Text>
          </View>
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rotate left"
              testID={testID ? `${testID}-rotate-left` : undefined}
              onPress={() => turn(-1)}
              style={styles.ctrl}
            >
              <MaterialCommunityIcons name="rotate-left" size={22} color={UI.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
              testID={testID ? `${testID}-play` : undefined}
              onPress={togglePlay}
              disabled={loading}
              style={[styles.ctrl, styles.play, loading && styles.ctrlOff]}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#FFFFFF" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Playback speed ${playRate}x`}
              testID={testID ? `${testID}-speed` : undefined}
              onPress={cyclePlayRate}
              style={[styles.ctrl, styles.speedCtrl, playRate < 1 && styles.activeControl]}
            >
              <Text allowFontScaling={false} style={[styles.speedLabel, { fontFamily: theme.mediumFont }]}>
                {playRate === 1 ? '1×' : '0.5×'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rotate right"
              testID={testID ? `${testID}-rotate-right` : undefined}
              onPress={() => turn(1)}
              style={styles.ctrl}
            >
              <MaterialCommunityIcons name="rotate-right" size={22} color={UI.text} />
            </Pressable>
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  grow: { flex: 1, minHeight: 0 },
  canvasBox: { overflow: 'hidden', backgroundColor: BG },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  loadingCover: { backgroundColor: BG },
  note: { color: '#BFE6FF', fontSize: 13, textAlign: 'center' },
  scrubWrap: { paddingHorizontal: 8, gap: 4 },
  scrubTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(122, 236, 255, 0.18)',
    overflow: 'visible',
    justifyContent: 'center',
  },
  scrubFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 5,
    backgroundColor: 'rgba(0, 72, 255, 0.85)',
  },
  scrubThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: '#7AECFF',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  scrubLabel: { color: '#7AECFF', fontSize: 11, alignSelf: 'flex-end' },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  inspectSlot: { flexShrink: 1, maxWidth: '78%' },
  cameraControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  activeControl: { backgroundColor: '#0048FF', borderColor: '#7AECFF' },
  zoomValue: { color: UI.text, fontSize: 12, minWidth: 36, textAlign: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  ctrl: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(91, 108, 255, 0.55)',
    backgroundColor: 'rgba(5, 14, 40, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: { width: 56, height: 56, borderRadius: 28, borderColor: '#7AECFF', backgroundColor: '#0048FF' },
  speedCtrl: { width: 48, paddingHorizontal: 4 },
  speedLabel: { color: UI.text, fontSize: 13 },
  ctrlOff: { opacity: 0.5 },
})
