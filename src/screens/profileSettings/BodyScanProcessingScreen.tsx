import React, { useContext, useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { ThemeContext } from "../../context";
import { ProfileHubTitleBar } from "./ProfileHubParts";
import type { ScanCaptureStep } from "./BodyScanCaptureFlow";

const PROCESSING_HERO = require("../../../assets/bodyscan/processing-hero.png");
const CHECKLIST_TICK = require("../../../assets/bodyscan/checklist-tick.png");

const HERO_FRAME_W = 360;
const HERO_FRAME_H = 426;
/** Source art is taller; pin to top so the wireframe fills the 360×426 frame. */
const HERO_SRC_H = 561;
/** Mock processing duration before opening model view. */
const PROGRESS_MS = 3800;

const TIP_KEYS = [
  "scanProcessingTipImages",
  "scanProcessingTipModel",
  "scanProcessingTipLandmarks",
  "scanProcessingTipMeasurements",
  "scanProcessingTipAccuracy",
] as const;

export type BodyScanUploadPackage = {
  photos: Partial<Record<ScanCaptureStep, string | null>>;
  videoUri: string | null;
  /** Optional trim window (ms) from the Happy-with-this review step. */
  trimStartMs?: number;
  trimEndMs?: number;
};

/** Processing UI — animates 0→100%, then advances to model view (UI-only for now). */
export function BodyScanProcessingScreen({
  onBack,
  onContinue,
  scanAssets,
}: {
  onBack: () => void;
  onContinue?: () => void;
  /** Four reference photos + 360° video ready for a future AI upload. */
  scanAssets?: BodyScanUploadPackage | null;
}) {
  const { t } = useTranslation();
  const { theme } = useContext(ThemeContext);
  const windowDims = useWindowDimensions();
  const heroW = Math.min(HERO_FRAME_W, Math.max(1, windowDims.width - 40));
  const heroH = Math.round((heroW * HERO_FRAME_H) / HERO_FRAME_W);
  const heroImgH = Math.round((heroW * HERO_SRC_H) / HERO_FRAME_W);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const [percentLabel, setPercentLabel] = useState("0%");
  const continued = useRef(false);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;

  useEffect(() => {
    if (scanAssets) {
      console.log("[BodyScan] processing assets", {
        photos: Object.fromEntries(
          Object.entries(scanAssets.photos).map(([k, v]) => [k, v ? "set" : null])
        ),
        hasVideo: Boolean(scanAssets.videoUri),
        trimStartMs: scanAssets.trimStartMs,
        trimEndMs: scanAssets.trimEndMs,
      });
    }
  }, [scanAssets]);

  useEffect(() => {
    continued.current = false;
    progressAnim.setValue(0);
    setPercentLabel("0%");

    const id = progressAnim.addListener(({ value }) => {
      setPercentLabel(`${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`);
    });

    const anim = Animated.timing(progressAnim, {
      toValue: 1,
      duration: PROGRESS_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });

    anim.start(({ finished }) => {
      if (!finished || continued.current) return;
      continued.current = true;
      setPercentLabel("100%");
      onContinueRef.current?.();
    });

    return () => {
      anim.stop();
      progressAnim.removeListener(id);
    };
    // Mount once per visit to this screen.
  }, [progressAnim]);

  const fillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
    extrapolate: "clamp",
  });

  return (
    <View style={st.screen} testID="scan-processing-screen">
      <ProfileHubTitleBar title={t("profileHub.scanProcessingTitle")} onBack={onBack} />

      <View style={[st.column, { width: heroW }]}>
        <View style={[st.hero, { width: heroW, height: heroH }]} testID="scan-processing-hero">
          <Image source={PROCESSING_HERO} style={{ width: heroW, height: heroImgH }} resizeMode="cover" />
          <LinearGradient
            colors={["rgba(3,10,23,0)", "rgba(3,10,23,0.35)", "#030A17"]}
            locations={[0.55, 0.78, 1]}
            style={st.heroFade}
            pointerEvents="none"
          />
        </View>

        <View style={[st.checklist, { marginTop: 10 }]} testID="scan-processing-checklist">
          {TIP_KEYS.map((key) => (
            <View key={key} style={st.tipRow}>
              <Image source={CHECKLIST_TICK} style={st.tipTick} resizeMode="contain" />
              <Text allowFontScaling={false} style={[st.tipText, { fontFamily: theme.mediumFont }]}>
                {t(`profileHub.${key}`)}
              </Text>
            </View>
          ))}
        </View>

        <View style={st.progressRow} testID="scan-processing-progress">
          <View style={st.progressTrack}>
            <Animated.View style={[st.progressFill, { width: fillWidth }]} />
          </View>
          <Text allowFontScaling={false} style={[st.progressLabel, { fontFamily: theme.semiBoldFont }]}>
            {percentLabel}
          </Text>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { width: "100%" },
  column: { alignSelf: "center" },
  hero: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
    backgroundColor: "#030A17",
  },
  heroFade: { ...StyleSheet.absoluteFillObject },
  checklist: { width: "100%", gap: 12, paddingHorizontal: 0 },
  tipRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  tipTick: { width: 22, height: 22 },
  tipText: { flex: 1, fontSize: 15, color: "#FFFFFF" },
  progressRow: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    width: "100%",
  },
  progressTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#07256D",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#00B8FF",
  },
  progressLabel: { fontSize: 14, color: "#FFFFFF", minWidth: 40, textAlign: "right" },
});
