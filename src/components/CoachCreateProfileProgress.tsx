import React, { useEffect, useRef } from 'react'
import { Animated, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useTranslation } from 'react-i18next'

export const COACH_CREATE_PROFILE_STEPS = 5

type Props = {
  /** 1-based step index (1 … 5). */
  step: number
  style?: StyleProp<ViewStyle>
}

/**
 * Shared “N of 5” header for the coach create-profile wizard.
 * Fill width animates when `step` changes.
 */
export function CoachCreateProfileProgress({ step, style }: Props) {
  const { t } = useTranslation()
  const clamped = Math.max(1, Math.min(COACH_CREATE_PROFILE_STEPS, Math.round(step)))
  const anim = useRef(new Animated.Value(clamped)).current

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration: 420,
      useNativeDriver: false,
    }).start()
  }, [anim, clamped])

  const fillWidth = anim.interpolate({
    inputRange: [0, COACH_CREATE_PROFILE_STEPS],
    outputRange: ['0%', '100%'],
  })

  return (
    <View style={[styles.wrap, style]}>
      <Text allowFontScaling={false} style={styles.label}>
        {t('coachCreateProfile.stepOf', { current: clamped, total: COACH_CREATE_PROFILE_STEPS })}
      </Text>
      <View style={styles.track}>
        <Animated.View style={[styles.fillWrap, { width: fillWidth }]}>
          <LinearGradient
            colors={['#00BBFF', '#18C0FF', '#006EFF']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.fill}
          />
        </Animated.View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: 8,
  },
  label: {
    alignSelf: 'flex-end',
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
  },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#061428',
    overflow: 'hidden',
    boxShadow: '0px 0px 10px 0px rgba(0, 72, 255, 0.25) inset',
  },
  fillWrap: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
    minWidth: 8,
  },
  fill: {
    flex: 1,
    borderRadius: 999,
    boxShadow: '0px 0px 12px 0px #00B8FF88',
  },
})
