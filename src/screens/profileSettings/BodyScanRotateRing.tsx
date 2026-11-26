import React, { useContext, useMemo } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { ThemeContext } from "../../context";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const SIZE = 132;
const STROKE = 10;
const R = (SIZE - STROKE) / 2 - 4;

/**
 * Countdown ring for the 360° rotate capture.
 * `progress` / `animatedProgress` = remaining fraction (1 = full, 0 = empty).
 * Pass `animatedProgress` during recording for a smooth anti-clockwise drain.
 */
export function BodyScanRotateRing({
  seconds = 15,
  progress = 1,
  animatedProgress,
  size = SIZE,
}: {
  seconds?: number;
  /** 0–1 remaining arc (1 = full ring at start). Used when not animating. */
  progress?: number;
  /** Live Animated.Value (1→0) for sub-frame-smooth arc during recording. */
  animatedProgress?: Animated.Value;
  size?: number;
}) {
  const { theme } = useContext(ThemeContext);
  const scale = size / SIZE;
  const stroke = STROKE * scale;
  const r = R * scale;
  const c = 2 * Math.PI * r;
  const center = size / 2;
  const live = animatedProgress != null;

  const filled = Math.max(0, Math.min(1, progress));
  const staticDashOffset = c * (1 - filled);

  const animatedDashOffset = useMemo(() => {
    if (!animatedProgress) return null;
    return animatedProgress.interpolate({
      inputRange: [0, 1],
      outputRange: [c, 0],
      extrapolate: "clamp",
    });
  }, [animatedProgress, c]);

  // Leading knob only for static/idle frames (animated trig would force React re-renders).
  const theta = -Math.PI / 2 + filled * 2 * Math.PI;
  const knobX = center + r * Math.cos(theta);
  const knobY = center + r * Math.sin(theta);
  const knobR = 5.5 * scale;
  const showKnob = !live && filled > 0.001;

  const bloomProps = live
    ? {
        strokeDasharray: `${c} ${c}` as const,
        strokeDashoffset: animatedDashOffset!,
      }
    : {
        strokeDasharray: `${c} ${c}` as const,
        strokeDashoffset: staticDashOffset,
      };
  const Arc = live ? AnimatedCircle : Circle;

  return (
    <View style={[st.wrap, { width: size, height: size }]} testID="scan-rotate-ring">
      <Svg width={size} height={size}>
        <Defs>
          <SvgLinearGradient id="scanRotateArc" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#00E5FF" />
            <Stop offset="55%" stopColor="#0088FF" />
            <Stop offset="100%" stopColor="#2454FF" />
          </SvgLinearGradient>
          <RadialGradient id="scanRotateKnobGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={1} />
            <Stop offset="45%" stopColor="#7AECFF" stopOpacity={0.85} />
            <Stop offset="100%" stopColor="#00B8FF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <G transform={`rotate(-90 ${center} ${center})`}>
          <Circle
            cx={center}
            cy={center}
            r={r}
            stroke="rgba(0, 80, 160, 0.35)"
            strokeWidth={stroke}
            fill="transparent"
          />
          {live || filled > 0 ? (
            <>
              <Arc
                cx={center}
                cy={center}
                r={r}
                stroke="url(#scanRotateArc)"
                strokeWidth={stroke + 8 * scale}
                strokeOpacity={0.22}
                strokeLinecap="round"
                fill="transparent"
                {...bloomProps}
              />
              <Arc
                cx={center}
                cy={center}
                r={r}
                stroke="url(#scanRotateArc)"
                strokeWidth={stroke}
                strokeLinecap="round"
                fill="transparent"
                {...bloomProps}
              />
            </>
          ) : null}
        </G>
        {showKnob ? (
          <>
            <Circle cx={knobX} cy={knobY} r={knobR * 2.2} fill="url(#scanRotateKnobGlow)" />
            <Circle cx={knobX} cy={knobY} r={knobR} fill="#FFFFFF" />
          </>
        ) : null}
      </Svg>
      <View style={st.center} pointerEvents="none">
        <Text allowFontScaling={false} style={[st.seconds, { fontFamily: theme.semiBoldFont }]}>
          {`${Math.max(0, seconds)}s`}
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  seconds: {
    fontSize: 28,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
});
