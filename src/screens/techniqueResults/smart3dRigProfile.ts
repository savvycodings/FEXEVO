/**
 * v13 CLEAN humanoid retarget profile — hinge axes calibrated from designer QA clips
 * in AXEVO_Padel_Player_Realistic_Rigged_v13_REVIEW.glb (QA_LeftElbow_90, QA_LeftKnee_70, …).
 *
 * Bind pose is A-pose with identity local quats: arms ±X, legs −Y, face +Z, Y-up.
 *
 * Pose-match phase: crouch joints (feet/knees/hips/spine) drive at full weight toward
 * designer stress ceilings so MediaPipe silhouettes can land on the mesh.
 */

export type Axis3 = [number, number, number]

export type RigHinge = {
  bone: string
  /** Local unit axis of rotation in bind space (from QA peak keyframe). */
  axis: Axis3
  maxRad: number
  /** Blend from bind toward hinged pose (1 = full measured flex). */
  weight: number
}

/** Joint keys measured from MediaPipe each frame. */
export type BioJoints = {
  elbowL: number
  elbowR: number
  kneeL: number
  kneeR: number
  /** Upper-arm drop below A-pose horizontal (rad). */
  shoulderElevL: number
  shoulderElevR: number
  /** Thigh pitch forward from vertical (rad). */
  hipFlexL: number
  hipFlexR: number
  /** Ankle plantarflexion from flat foot (rad). */
  footFlexL: number
  footFlexR: number
  /** Hand cock from forearm (rad). */
  wristFlexL: number
  wristFlexR: number
  /** Chest yaw twist (rad). */
  torsoTwist: number
  /** Coronal spine lean (rad). */
  spineLean: number
  /** Sagittal forward fold at spine (rad) — athletic crouch torso pitch. */
  spinePitch: number
}

/**
 * Apply order: feet → knees → hips → torso → arms → wrists.
 */
export const V13_HINGES: Array<RigHinge & { joint: keyof BioJoints }> = [
  // Feet stay flat in stick-IK; hinge fallback also keeps soles rigid (weight 0).
  { bone: 'LeftFoot', joint: 'footFlexL', axis: [1, 0, 0], maxRad: 0.6, weight: 0 },
  { bone: 'RightFoot', joint: 'footFlexR', axis: [1, 0, 0], maxRad: 0.6, weight: 0 },
  // QA knees +X — open to ~100° stress
  { bone: 'LeftLowerLeg', joint: 'kneeL', axis: [1, 0, 0], maxRad: 1.75, weight: 1 },
  { bone: 'RightLowerLeg', joint: 'kneeR', axis: [1, 0, 0], maxRad: 1.75, weight: 1 },
  // QA hips −X — open to ~90° for deep crouch
  { bone: 'LeftUpperLeg', joint: 'hipFlexL', axis: [-1, 0, 0], maxRad: 1.55, weight: 1 },
  { bone: 'RightUpperLeg', joint: 'hipFlexR', axis: [-1, 0, 0], maxRad: 1.55, weight: 1 },
  // Sagittal pitch first on Spine (X), then coronal lean (Z), then chest yaw
  { bone: 'Spine', joint: 'spinePitch', axis: [1, 0, 0], maxRad: 0.95, weight: 1 },
  { bone: 'Spine', joint: 'spineLean', axis: [0, 0, 1], maxRad: 0.45, weight: 0.9 },
  { bone: 'Chest', joint: 'torsoTwist', axis: [0, 1, 0], maxRad: 0.7, weight: 0.85 },
  // Arms — Phase B full drive
  { bone: 'LeftUpperArm', joint: 'shoulderElevL', axis: [0, 0, -1], maxRad: 1.4, weight: 1 },
  { bone: 'RightUpperArm', joint: 'shoulderElevR', axis: [0, 0, 1], maxRad: 1.4, weight: 1 },
  { bone: 'LeftLowerArm', joint: 'elbowL', axis: [0, 0, -1], maxRad: 1.75, weight: 1 },
  { bone: 'RightLowerArm', joint: 'elbowR', axis: [0, 0, 1], maxRad: 1.75, weight: 1 },
  { bone: 'LeftHand', joint: 'wristFlexL', axis: [0, 0, 1], maxRad: 0.55, weight: 0.75 },
  { bone: 'RightHand', joint: 'wristFlexR', axis: [0, 0, -1], maxRad: 0.55, weight: 0.75 },
]

export const V13_DRIVEN_BONES = Array.from(new Set(V13_HINGES.map((h) => h.bone)))

/** Designer stress ceilings (degrees). */
export const V13_STRESS_DEG = {
  elbow: 120,
  knee: 100,
  hip: 90,
  shoulder: 90,
  torsoTwist: 40,
  spinePitch: 55,
  spineLean: 25,
  foot: 40,
  wrist: 30,
} as const
