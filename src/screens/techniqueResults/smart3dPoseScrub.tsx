import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Line } from 'react-native-svg'
import {
  MEDIAPIPE_POSE_CONNECTIONS,
  poseSegmentColor,
  type PoseFrameRow,
} from '../../lib/techniquePose'
import { poseFrameAtSwingT } from './smart3dBones'

const DOTS = [
  'NOSE',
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
] as const

type Props = {
  frames: PoseFrameRow[] | undefined
  impactFrame: number | null
  fps: number | null
  /** Shared Compare Play clock 0..1 */
  playT: number
  side?: 'LEFT' | 'RIGHT'
  label: string
  fontFamily?: string
}

/**
 * QA strip under Compare: raw MediaPipe *image* landmarks at the same Play t as the GLB.
 * This is the ground-truth silhouette — the character should follow these segment
 * directions (IK). If mesh ≠ this stick, retarget/smoothing is drifting.
 */
export function Smart3DPoseScrub({ frames, impactFrame, fps, playT, side = 'RIGHT', label, fontFamily }: Props) {
  const pose = useMemo(
    () => poseFrameAtSwingT(frames, impactFrame, fps, playT, side),
    [frames, impactFrame, fps, playT, side]
  )

  const layout = useMemo(() => {
    if (!pose) return null
    let minX = 1
    let maxX = 0
    let minY = 1
    let maxY = 0
    for (const name of DOTS) {
      const p = pose.landmarks[name]
      if (!p || (p.visibility ?? 1) < 0.3) continue
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
    if (maxX <= minX || maxY <= minY) return null
    const pad = 0.08
    minX = Math.max(0, minX - pad)
    maxX = Math.min(1, maxX + pad)
    minY = Math.max(0, minY - pad)
    maxY = Math.min(1, maxY + pad)
    return { minX, maxX, minY, maxY }
  }, [pose])

  const W = 280
  const H = 160

  const map = (x: number, y: number) => {
    if (!layout) return { x: 0, y: 0 }
    const u = (x - layout.minX) / Math.max(1e-6, layout.maxX - layout.minX)
    const v = (y - layout.minY) / Math.max(1e-6, layout.maxY - layout.minY)
    return { x: 16 + u * (W - 32), y: 8 + v * (H - 28) }
  }

  return (
    <View style={styles.wrap} testID="smart3d-pose-scrub">
      <View style={styles.head}>
        <Text allowFontScaling={false} style={[styles.label, fontFamily ? { fontFamily } : null]}>
          {label}
        </Text>
        <Text allowFontScaling={false} style={[styles.meta, fontFamily ? { fontFamily } : null]}>
          {`t=${playT.toFixed(2)}`}
        </Text>
      </View>
      <View style={styles.canvas}>
        {pose && layout ? (
          <Svg width={W} height={H}>
            {MEDIAPIPE_POSE_CONNECTIONS.map(([a, b]) => {
              const pa = pose.landmarks[a]
              const pb = pose.landmarks[b]
              if (!pa || !pb) return null
              if ((pa.visibility ?? 1) < 0.3 || (pb.visibility ?? 1) < 0.3) return null
              const A = map(pa.x, pa.y)
              const B = map(pb.x, pb.y)
              return (
                <Line
                  key={`${a}-${b}`}
                  x1={A.x}
                  y1={A.y}
                  x2={B.x}
                  y2={B.y}
                  stroke={poseSegmentColor(a, b, '#3DDC97', '#FF4D8D')}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              )
            })}
            {DOTS.map((name) => {
              const p = pose.landmarks[name]
              if (!p || (p.visibility ?? 1) < 0.3) return null
              const at = map(p.x, p.y)
              return <Circle key={name} cx={at.x} cy={at.y} r={3.2} fill="#7AECFF" />
            })}
          </Svg>
        ) : (
          <Text allowFontScaling={false} style={styles.empty}>
            No pose in swing window
          </Text>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(3, 10, 23, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(122, 236, 255, 0.22)',
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
  },
  label: {
    color: '#B8C4D9',
    fontSize: 12,
  },
  meta: {
    color: '#7AECFF',
    fontSize: 11,
  },
  canvas: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 160,
    paddingBottom: 8,
  },
  empty: {
    color: 'rgba(184, 196, 217, 0.55)',
    fontSize: 12,
    paddingVertical: 48,
  },
})
