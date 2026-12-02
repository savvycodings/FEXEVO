import React from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

/** Filled review star — matches write-review / `assets/coachsignup/star.svg`. */
export const COACH_REVIEW_STAR_ON = '#C98F30'
/** Empty review star. */
export const COACH_REVIEW_STAR_OFF = '#07256D'

const STAR_PATH =
  'M29.7833 0.276911C29.9675 -0.0917571 30.4936 -0.0917577 30.6778 0.27691L39.6356 18.2033C39.709 18.35 39.8495 18.4515 40.0119 18.4748L60.0318 21.3479C60.4439 21.407 60.6074 21.9143 60.3076 22.203L45.829 36.142C45.7094 36.2571 45.6547 36.4241 45.6831 36.5877L49.1021 56.276C49.1729 56.6836 48.7463 56.9959 48.3791 56.8053L30.461 47.5015C30.3165 47.4265 30.1446 47.4265 30.0002 47.5015L12.082 56.8053C11.7149 56.9959 11.2882 56.6836 11.359 56.276L14.778 36.5877C14.8064 36.4241 14.7518 36.2571 14.6322 36.142L0.153571 22.203C-0.146305 21.9143 0.0172794 21.407 0.429318 21.3479L20.4493 18.4748C20.6116 18.4515 20.7522 18.35 20.8255 18.2033L29.7833 0.276911Z'
const STAR_VB_W = 61
const STAR_VB_H = 57

type StarProps = {
  size: number
  filled: boolean
}

/** Single coach-review star (write-review SVG shape + brand colors). */
export function CoachReviewStar({ size, filled }: StarProps) {
  const height = (size * STAR_VB_H) / STAR_VB_W
  return (
    <Svg width={size} height={height} viewBox={`0 0 ${STAR_VB_W} ${STAR_VB_H}`} fill="none">
      <Path d={STAR_PATH} fill={filled ? COACH_REVIEW_STAR_ON : COACH_REVIEW_STAR_OFF} />
    </Svg>
  )
}

type RowProps = {
  /** Average or integer stars (0–5). Rounded for fill count. */
  rating: number
  size?: number
  gap?: number
  style?: StyleProp<ViewStyle>
}

/** Read-only 5-star row from a coach's live average or a review's star count. */
export function CoachReviewStarsRow({ rating, size = 14, gap = 3, style }: RowProps) {
  const n = Math.max(0, Math.min(5, Math.round(rating)))
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>
      {Array.from({ length: 5 }).map((_, i) => (
        <CoachReviewStar key={`crs-${i}`} size={size} filled={i < n} />
      ))}
    </View>
  )
}

/** Format `"4.8 (12)"` or empty-state label when there are no reviews. */
export function formatCoachRatingLabel(
  averageRating: number | null | undefined,
  reviewCount: number,
  emptyLabel: string
): string {
  if (reviewCount <= 0 || averageRating == null || !Number.isFinite(averageRating)) {
    return emptyLabel
  }
  return `${averageRating.toFixed(1)} (${reviewCount})`
}
