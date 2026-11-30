import React from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'

const FIELD_BG = '#0A1E4D'
/** Spec: inset + soft outer glow (outer lives on the frame so it isn’t clipped). */
const FIELD_INNER_SHADOW = '0px 0px 30px 0px #0048FF80 inset'
const FIELD_OUTER_SHADOW = '0px 0px 20px 0px #0048FF33'

/** Selected / filled: `linear-gradient(90deg, #00B8FF 21.63%, #FFFFFF 50%, #00B8FF 78.85%, #87DEFF 100%)`. */
const SELECTED = {
  colors: ['#00B8FF', '#FFFFFF', '#00B8FF', '#87DEFF'] as const,
  locations: [0.2163, 0.5, 0.7885, 1] as const,
  start: { x: 0, y: 0.5 },
  end: { x: 1, y: 0.5 },
}

/** Idle: muted blue that fades on the long edges. */
const IDLE = {
  colors: ['#006EFF', 'rgba(0, 110, 255, 0)', '#006EFF', 'rgba(0, 110, 255, 0)'] as const,
  locations: [0, 0.33, 0.66, 1] as const,
  start: { x: 0, y: 0.48 },
  end: { x: 1, y: 0.52 },
}

export type CoachCreateProfileFieldFrameProps = {
  children: React.ReactNode
  /** Bright white-mid gradient border (focused or filled). */
  selected?: boolean
  style?: StyleProp<ViewStyle>
  innerStyle?: StyleProp<ViewStyle>
  /** Stroke thickness in px (Figma uses 2). */
  strokeWidth?: number
  borderRadius?: number
}

/**
 * Create-profile input tile: `#0A1E4D` fill + 2px gradient border + inset/outer glow.
 */
export function CoachCreateProfileFieldFrame({
  children,
  selected = false,
  style,
  innerStyle,
  strokeWidth = 2,
  borderRadius = 20,
}: CoachCreateProfileFieldFrameProps) {
  const g = selected ? SELECTED : IDLE
  const innerRadius = Math.max(0, borderRadius - strokeWidth)
  return (
    <View style={[{ borderRadius, boxShadow: FIELD_OUTER_SHADOW }, style]}>
      <LinearGradient
        colors={[...g.colors]}
        locations={[...g.locations]}
        start={g.start}
        end={g.end}
        style={{ borderRadius, padding: strokeWidth, overflow: 'hidden' }}
      >
        <View
          style={[
            {
              borderRadius: innerRadius,
              backgroundColor: FIELD_BG,
              boxShadow: FIELD_INNER_SHADOW,
              overflow: 'hidden',
            },
            innerStyle,
          ]}
        >
          {children}
        </View>
      </LinearGradient>
    </View>
  )
}
