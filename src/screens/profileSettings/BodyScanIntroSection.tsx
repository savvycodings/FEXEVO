import React, { useContext } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemeContext } from "../../context";
import { glow } from "../progress/progressTheme";

const HERO = require("../../../assets/bodyscan/intro-hero.png");
const CHECK = require("../../../assets/bodyscan/checklist-tick.png");

const FEATURES = ["Photos", "Video", "Auto", "Time"] as const;

/**
 * Athlete Calibration → 3D Body Scan landing page.
 * Get Started opens the capture flow; back returns to the calibration chooser.
 */
export function BodyScanIntroSection({ footer }: { footer: React.ReactNode }) {
  const { t } = useTranslation();
  const { theme } = useContext(ThemeContext);

  return (
    <View style={st.root} testID="body-scan-intro">
      <View style={[st.heroWrap, glow(28, 0.85)]} testID="scan-intro-hero">
        <Image source={HERO} style={st.hero} resizeMode="cover" />
      </View>

      <View style={st.list}>
        {FEATURES.map((key) => (
          <View key={key} style={st.row} testID={`scan-intro-feature-${key.toLowerCase()}`}>
            <Image source={CHECK} style={st.check} resizeMode="contain" />
            <Text allowFontScaling={false} style={[st.feature, { fontFamily: theme.regularFont }]}>
              {t(`profileHub.scanIntroFeature${key}`)}
            </Text>
          </View>
        ))}
      </View>

      <View style={st.footer}>{footer}</View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { gap: 18, alignItems: "stretch" },
  heroWrap: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 370,
    aspectRatio: 370 / 320,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#010819",
  },
  hero: {
    width: "100%",
    height: "100%",
  },
  list: {
    gap: 14,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  check: {
    width: 22,
    height: 22,
  },
  feature: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    color: "#FFFFFF",
  },
  footer: {
    marginTop: 6,
  },
});
