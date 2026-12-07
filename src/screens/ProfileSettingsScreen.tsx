import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Platform,
  TextInput,
  Alert,
  ScrollView,
  Share,
  useWindowDimensions,
  Modal,
  FlatList,
  Pressable,
  ActivityIndicator,
} from "react-native";
import {
  findCountry,
  joinAreaLocation,
  splitAreaLocation,
  type Country,
} from "../lib/countries";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { MainStackParamList } from "../navigation/types";
import { ThemeContext } from "../context";
import { useSessionData } from "../context/SessionDataContext";
import { currentAppLanguage, setAppLanguage, type AppLanguage } from "../i18n/language";
import { GlowButton, SurfaceButton, SurfaceIconButton } from "../components/ui";
import { Header } from "../components/Header";
import { MainTabBarChrome } from "../components/MainTabBarChrome";
import { ShieldHeroRow } from "../components/ShieldHeroRow";
import { signOutAndClearProfileCache } from "../lib/signOut";
import { authClient } from "../lib/auth-client";
import { useTranslation } from "react-i18next";
import { genderTranslationKey } from "../i18n/profileOptionValues";
import { DOMAIN } from "../../constants";
import * as ImagePicker from "expo-image-picker";
import Constants from "expo-constants";
import { getCachedProfile, setCachedProfile } from "../lib/profile-cache";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LocalSvgAsset } from "../components/LocalSvgAsset";
import { LogoutConfirmModal } from "../components/LogoutConfirmModal";
import { profileImageSource } from "../lib/defaultProfilePicture";
import { TEST_IDS } from '../lib/testIds'
import { CountryPickerModal } from "../components/CountryPickerModal";
import { CourtSideGraphic } from "../components/CourtSideGraphic";
import { MeasureField, type MeasureInput } from "../components/MeasureField";
import { CARD_GLOW, SegmentedToggle, UI } from "../components/ui";
import {
  CalibrationChooser,
  PrivacyDataSection,
  ProfileHubBack,
  ProfileHubRow,
  ProfileHubTabs,
  ProfileHubTitleBar,
  ProfileIdentityHeader,
  type ProfileHubTab,
} from "./profileSettings/ProfileHubParts";
import { BodyMeasurementsSection } from "./profileSettings/BodyMeasurementsSection";
import { BodyScanCaptureFlow } from "./profileSettings/BodyScanCaptureFlow";
import { BodyScanIntroSection } from "./profileSettings/BodyScanIntroSection";
import { EliteLabSection } from "./profileSettings/EliteLabSection";
import { HowToMeasureSection } from "./profileSettings/HowToMeasureSection";
import { BasicInfoSection, type BasicInfoChanges } from "./profileSettings/BasicInfoSection";
import { RacketSection, type Racket } from "./profileSettings/RacketSection";
import { ManualComplete, MeasureStep, ReviewMeasurements, STEP_TITLE, type WizardStep } from "./profileSettings/MeasureWizard";
import { EMPTY_EXTRAS, loadExtras, saveExtras, type Extras } from "./profileSettings/BodyMeasurementsSection";
import {
  DEFAULT_BODY_UNITS,
  cmToFtIn,
  formatTenth,
  ftInToCm,
  getBodyUnits,
  heightRangeLabels,
  isHeightCmValid,
  isWeightKgValid,
  kgToLb,
  lbToKg,
  parseDecimalInput,
  roundTenth,
  setBodyUnits,
  weightRangeLabels,
  type BodyUnits,
  type HeightUnit,
  type WeightUnit,
} from "../lib/bodyUnits";

const MENU_SVG = {
  personal: require("../../assets/youpage/personalicon.svg"),
  account: require("../../assets/youpage/accounticon.svg"),
  location: require("../../assets/youpage/locationicon.svg"),
  game: require("../../assets/youpage/gamesettingsicon.svg"),
} as const;

/** Profile hub row icons (Figma PNGs). */
const HUB_ICONS = {
  personal: require("../../assets/aicoach/profile-hub/icon-personal-info.png"),
  body: require("../../assets/aicoach/profile-hub/icon-body-measurements.png"),
  racket: require("../../assets/aicoach/profile-hub/icon-racket-info.png"),
  calibration: require("../../assets/aicoach/profile-hub/icon-athlete-calibration.png"),
  privacy: require("../../assets/aicoach/profile-hub/icon-privacy-data.png"),
  account: require("../../assets/aicoach/profile-hub/icon-account.png"),
} as const;

const SHARE_BUTTON_SVG = require("../../assets/actiities/sharebutton.svg");
const BIRTHDAY_ICON_SVG = require("../../assets/actiities/birthday.svg");
const LOCATION_PIN_ICON_SVG = require("../../assets/actiities/location.svg");
const PASSWORD_HIDE_ICON_SVG = require("../../assets/actiities/hide.svg");
const PASSWORD_SEE_ICON_SVG = require("../../assets/actiities/see.svg");
const XEVO_BLUE_WORDMARK = require("../../assets/actiities/xevoblue.png");
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
/** Profile badge camera circle (px); keep in sync with `badgeCameraCorner` + share alignment math. */
const PROFILE_SETTINGS_CAMERA_BTN_PX = 40;
/** Password visibility icons (`hide.svg` / `see.svg`) — row height matches this so nothing clips. */
const PASSWORD_VISIBILITY_ICON_PX = 26;

const PROFILE_FIELD_BG = "#0E1830";
const PROFILE_FIELD_BORDER = "rgba(21, 102, 196, 0.45)";
/** Personal Data subsection — matches design spec */
const PERSONAL_FIELD_BG = "#041641";
const PERSONAL_FIELD_BORDER_FOCUS = "rgba(143, 184, 255, 0.9)";
const PERSONAL_LABEL_COLOR = "#86A7D2";

function splitDisplayName(full: string): { first: string; last: string } {
  const t = full.trim();
  if (!t) return { first: "", last: "" };
  const i = t.indexOf(" ");
  if (i === -1) return { first: t, last: "" };
  return { first: t.slice(0, i).trim(), last: t.slice(i + 1).trim() };
}

function joinDisplayName(first: string, last: string): string {
  return `${first.trim()} ${last.trim()}`.trim();
}

/** `YYYY-MM-DD` or `null` (clear). `undefined` = omit from save (keep server value). */
function tryBuildIsoBirthDate(day: string, month: string, year: string): string | null | undefined {
  const d = String(day ?? "").trim();
  const m = String(month ?? "").trim();
  const y = String(year ?? "").trim();
  const any = !!(d || m || y);
  if (!any) return null;
  if (d.length < 2 || m.length < 2 || y.length < 4) return undefined;
  const di = Number(d);
  const mi = Number(m);
  const yi = Number(y);
  if (![di, mi, yi].every((n) => Number.isFinite(n))) return undefined;
  if (mi < 1 || mi > 12 || di < 1 || di > 31 || yi < 1900 || yi > 2100) return undefined;
  const dt = new Date(Date.UTC(yi, mi - 1, di));
  if (dt.getUTCFullYear() !== yi || dt.getUTCMonth() !== mi - 1 || dt.getUTCDate() !== di) return undefined;
  return `${yi}-${String(mi).padStart(2, "0")}-${String(di).padStart(2, "0")}`;
}

function formatIsoBirthDateToDMY(iso: string | null | undefined): string | null {
  if (iso == null || typeof iso !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const [, y, mo, d] = m;
  return `${d}/${mo}/${y}`;
}
type ProfileData = {
  user?: { id?: string; name?: string; email?: string; image?: string | null };
  profile?: {
    username?: string | null;
    phone?: string | null;
    /** Shown to your linked coaches on My Coach; not listed on the admin member directory. */
    areaLocation?: string | null;
    /** ISO `YYYY-MM-DD` when set. */
    birthDate?: string | null;
    heightCm?: number | null;
    weightKg?: number | null;
    /** Calibration measurements in cm; null until the first save. */
    bodyMeasurements?: Partial<Extras> | null;
    racket?: Racket | null;
    dominantHand?: string | null;
    courtSide?: string | null;
    gender?: string | null;
    level?: string | null;
    rankingOrg?: string | null;
    rankingValue?: string | null;
    hasRanking?: boolean | null;
    coachStudentRole?: string | null;
    about?: string | null;
  } | null;
};

type Side = "left" | "right";

function asSide(value: unknown): Side | null {
  return value === "left" || value === "right" ? value : null;
}

const GENDER_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];
const LEVEL_OPTIONS = [
  "Beginner",
  "High Beginner",
  "Low Intermediate",
  "Intermediate",
  "High Intermediate",
  "Low Advanced",
  "Advanced",
  "High Advanced",
  "Competition/Open",
  "Other",
];
const RANKING_ORG_OPTIONS = [
  "Playtomic",
  "Playbypoint",
  "RankedIn",
  "MATCHi",
  "Padel Manager",
  "Red Padel",
  "PadelScore",
  "Tie Player",
  "Spain Federation",
];
const RANKING_ORG_LOGOS: Record<string, any> = {
  Playtomic: require("../../assets/logos/playtomic.svg"),
  Playbypoint: require("../../assets/logos/playbypoint.svg"),
  RankedIn: require("../../assets/logos/RankedIn.svg"),
  MATCHi: require("../../assets/logos/MATCHi.svg"),
  "Padel Manager": require("../../assets/logos/Padel Manager.svg"),
  "Red Padel": require("../../assets/logos/Red Padel.svg"),
  PadelScore: require("../../assets/logos/PadelScore.svg"),
  "Tie Player": require("../../assets/logos/Tie Player.svg"),
  "Spain Federation": require("../../assets/logos/Spain Federation.svg"),
};

function rankingLogoModule(org: string | null): number | null {
  if (!org) return null;
  const mod = RANKING_ORG_LOGOS[org];
  return mod != null ? mod : null;
}

/**
 * Back + primary button row at the bottom of each Profile Edit section. Defined at module level
 * so it keeps its identity across renders: a component declared inside the screen remounts
 * whenever a field blurs, and a tap that starts while an input is focused is lost.
 */
function SubsectionFooter({
  onBack,
  primaryLabel,
  onPrimary,
  primaryDisabled,
  primaryLoading,
  primaryTestID = TEST_IDS.settingsSave,
  primaryIcon,
  primaryArrow,
  primaryVariant = "default",
  hideBack = false,
  /** Text "Back" button matching the primary width (wizard steps). */
  backLabel,
}: {
  onBack: () => void;
  primaryLabel?: string;
  onPrimary?: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  primaryTestID?: string;
  primaryIcon?: React.ComponentProps<typeof Ionicons>["name"];
  primaryArrow?: boolean;
  /** `accent` = vivid blue CTA (Save Measurements / Start Scan). */
  primaryVariant?: "default" | "accent";
  /** Full-width primary only (body Save / Start Scan). */
  hideBack?: boolean;
  backLabel?: string;
}) {
  const { t } = useTranslation();
  const { theme } = useContext(ThemeContext);
  const styles = getStyles(theme);
  return (
    <View style={styles.subsectionFooterRow}>
      {hideBack ? null : backLabel ? (
        <View style={styles.subsectionHalf}>
          <SurfaceButton
            label={backLabel}
            onPress={onBack}
            accessibilityLabel={backLabel}
            style={styles.subsectionHalfFill}
            testID="subsection-back"
          />
        </View>
      ) : (
        <SurfaceIconButton icon="chevron-back" onPress={onBack} accessibilityLabel={t("common.goBack")} />
      )}
      {onPrimary ? (
        <View style={backLabel ? styles.subsectionHalf : styles.subsectionPrimaryButton}>
          <GlowButton
            label={primaryLoading ? "Saving..." : primaryLabel ?? ""}
            onPress={onPrimary}
            testID={primaryTestID}
            disabled={primaryDisabled || primaryLoading}
            leadingIcon={primaryIcon}
            arrow={primaryArrow}
            variant={primaryVariant}
            style={backLabel ? styles.subsectionHalfFill : undefined}
          />
        </View>
      ) : (
        <View style={styles.subsectionFooterSpacer} />
      )}
    </View>
  );
}

export function ProfileSettingsScreen(props: { onProfileUpdated?: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { onProfileUpdated, onClose } = props;
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { theme } = useContext(ThemeContext);
  const { overallPillarScore } = useSessionData();
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = getStyles(theme);
  const pageHorizontalPad = 20;
  /** Match Progress shield sizing rules 1:1. */
  const badgeShieldRowW = Math.max(1, winW - pageHorizontalPad * 2);
  const badgeShieldMaxH = Math.min(300, winH * 0.27);
  const badgeShieldDisplayW = Math.min(
    badgeShieldRowW,
    Math.max(1, Math.floor(badgeShieldMaxH * (444 / 589)))
  );
  const badgeShieldDisplayH = Math.round((badgeShieldDisplayW * 589) / 444);
  /** Horizontal center with `ShieldHeroRow` share control (`minWidth` = SHARE_TOUCH + 12). */
  const BADGE_SHARE_HIT_MIN_W = 36 + 12;
  const badgeCameraRightUnderShare = Math.max(
    0,
    Math.round(BADGE_SHARE_HIT_MIN_W / 2 - PROFILE_SETTINGS_CAMERA_BTN_PX / 2)
  );
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ProfileData>({});
  const [profileImageUri, setProfileImageUri] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [gameSaving, setGameSaving] = useState(false);
  const [firstNameInput, setFirstNameInput] = useState("");
  const [lastNameInput, setLastNameInput] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [genderInput, setGenderInput] = useState<string | null>(null);
  const [hasRankingInput, setHasRankingInput] = useState<boolean | null>(null);
  const [levelInput, setLevelInput] = useState<string | null>(null);
  const [rankingOrgInput, setRankingOrgInput] = useState<string | null>("Playtomic");
  const [rankingValueInput, setRankingValueInput] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [locationSaving, setLocationSaving] = useState(false);
  /** Country selected in the picker (stored as the country's English `name`). */
  const [locationCountry, setLocationCountry] = useState<Country | null>(null);
  const [locationCity, setLocationCity] = useState("");
  const [locationLanguage, setLocationLanguage] = useState<AppLanguage>(currentAppLanguage());
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [locationFocusedField, setLocationFocusedField] = useState<"city" | null>(null);
  const cityInputRef = useRef<TextInput | null>(null);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);

  const shieldQuickLocationLabel = useMemo(() => {
    const pickedRaw = locationCountry?.name;
    const picked = typeof pickedRaw === "string" ? pickedRaw.trim() : "";
    const rawLoc = data.profile?.areaLocation;
    const stored = typeof rawLoc === "string" ? rawLoc.trim() : "";
    if (picked) return joinAreaLocation(locationCity, picked);
    if (stored) return stored;
    return null;
  }, [locationCountry?.name, locationCity, data.profile?.areaLocation]);

  // Declared before shieldQuickBirthLabel reads them (const TDZ crashes the web build).
  const [birthDayInput, setBirthDayInput] = useState("");
  const [birthMonthInput, setBirthMonthInput] = useState("");
  const [birthYearInput, setBirthYearInput] = useState("");
  const shieldQuickBirthLabel = useMemo(() => {
    const rawIso = data.profile?.birthDate;
    const iso = typeof rawIso === "string" ? rawIso.trim() : "";
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatIsoBirthDateToDMY(iso) ?? null;
    const d = String(birthDayInput ?? "").trim();
    const m = String(birthMonthInput ?? "").trim();
    const y = String(birthYearInput ?? "").trim();
    if (d.length >= 2 && m.length >= 2 && y.length >= 4) {
      return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
    }
    return null;
  }, [data.profile?.birthDate, birthDayInput, birthMonthInput, birthYearInput]);
  const [activeSection, setActiveSection] = useState<
    | "personal"
    | "playerAbout"
    | "account"
    | "location"
    | "game"
    | "body"
    | "racket"
    | "calibration"
    | "howToMeasure"
    | "basicInfo"
    | "elite"
    | "privacy"
    | WizardStep
    | "review"
    | "manualDone"
    | "bodyScanIntro"
    | "bodyScanCapture"
    | null
  >(null);
  const [aboutInput, setAboutInput] = useState("");
  const [aboutSaving, setAboutSaving] = useState(false);
  /** Manual calibration wizard values (device-only until the backend stores them). */
  const [wizExtras, setWizExtras] = useState<Extras>(EMPTY_EXTRAS);
  const [wizSaving, setWizSaving] = useState(false);
  const [wizError, setWizError] = useState<string | null>(null);
  const [hubTab, setHubTab] = useState<ProfileHubTab>("profile");
  /** App chrome: search on the left (back lives in the page body above the avatar / title). */
  const profileChromeHeader = (
    <Header
      flatOverlay
      headerLeftMode="search"
      onSearchPress={() => navigation.navigate("InviteSearch")}
      onSettingsPress={() => {
        setActiveSection(null);
        setHubTab("settings");
      }}
      onProPress={() => navigation.navigate("ProSubscription")}
      onNotificationsPress={() => navigation.navigate("Notifications")}
    />
  );
  /** Body Measurements can open from the Profile tab or from Athlete Calibration (manual / scan). */
  const [bodyEntry, setBodyEntry] = useState<{ mode: "manual" | "scan"; from: "hub" | "calibration" }>({
    mode: "manual",
    from: "hub",
  });
  /** Capture flow entry phase (normal progress + Calibration Complete). */
  const [scanCaptureInitialPhase, setScanCaptureInitialPhase] = useState<"capture" | "complete">("capture");
  const bodyHubScrollRef = useRef<ScrollView>(null);
  /** Game Settings is two steps: player details (hand, side, height, weight), then level. */
  const [gameStep, setGameStep] = useState<"details" | "level">("details");
  const [handInput, setHandInput] = useState<Side | null>(null);
  const [courtSideInput, setCourtSideInput] = useState<Side | null>(null);
  const [bodyUnits, setBodyUnitsState] = useState<BodyUnits>(DEFAULT_BODY_UNITS);
  const bodyUnitsRef = useRef<BodyUnits>(DEFAULT_BODY_UNITS);
  /** Canonical values (cm / kg, 0.1). The text fields below only display them in the chosen unit. */
  const [heightCmValue, setHeightCmValue] = useState<number | null>(null);
  const [weightKgValue, setWeightKgValue] = useState<number | null>(null);
  const [heightText, setHeightText] = useState("");
  const [heightFtText, setHeightFtText] = useState("");
  const [heightInText, setHeightInText] = useState("");
  const [weightText, setWeightText] = useState("");
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [detailsSavedNotice, setDetailsSavedNotice] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [personalFocusedField, setPersonalFocusedField] = useState<
    "name" | "lastname" | "username" | "birthdate" | null
  >(null);
  const blurClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const birthBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameInputRef = useRef<TextInput | null>(null);
  const lastNameInputRef = useRef<TextInput | null>(null);
  const usernameInputRef = useRef<TextInput | null>(null);
  const birthDayInputRef = useRef<TextInput | null>(null);
  const birthMonthInputRef = useRef<TextInput | null>(null);
  const birthYearInputRef = useRef<TextInput | null>(null);

  function cancelScheduledBlurClears() {
    if (blurClearTimerRef.current) {
      clearTimeout(blurClearTimerRef.current);
      blurClearTimerRef.current = null;
    }
    if (birthBlurTimerRef.current) {
      clearTimeout(birthBlurTimerRef.current);
      birthBlurTimerRef.current = null;
    }
  }

  function commitPersonalFieldFocus(
    field: "name" | "lastname" | "username" | "birthdate"
  ) {
    cancelScheduledBlurClears();
    setPersonalFocusedField(field);
  }

  function scheduleBlurClearField() {
    if (blurClearTimerRef.current) clearTimeout(blurClearTimerRef.current);
    blurClearTimerRef.current = setTimeout(() => {
      blurClearTimerRef.current = null;
      setPersonalFocusedField(null);
    }, 50);
  }

  function onBirthSegmentFocus() {
    cancelScheduledBlurClears();
    setPersonalFocusedField("birthdate");
  }

  function onBirthSegmentBlur() {
    if (birthBlurTimerRef.current) clearTimeout(birthBlurTimerRef.current);
    birthBlurTimerRef.current = setTimeout(() => {
      birthBlurTimerRef.current = null;
      setPersonalFocusedField((f) => (f === "birthdate" ? null : f));
    }, 120);
  }

  const [genderPickerOpen, setGenderPickerOpen] = useState(false);
  const [accountEmailInput, setAccountEmailInput] = useState("");
  const [accountPhoneInput, setAccountPhoneInput] = useState("");
  const [accountPasswordCurrent, setAccountPasswordCurrent] = useState("");
  const [accountPasswordNew, setAccountPasswordNew] = useState("");
  const [showAccountCurrentPassword, setShowAccountCurrentPassword] = useState(false);
  const [showAccountNewPassword, setShowAccountNewPassword] = useState(false);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountFocusedField, setAccountFocusedField] = useState<
    "username" | "email" | "phone" | "passwordCurrent" | "passwordNew" | null
  >(null);
  const accountBlurClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountUsernameRef = useRef<TextInput | null>(null);
  const accountEmailRef = useRef<TextInput | null>(null);
  const accountPhoneRef = useRef<TextInput | null>(null);
  const accountPasswordCurrentRef = useRef<TextInput | null>(null);
  const accountPasswordNewRef = useRef<TextInput | null>(null);

  function cancelAccountBlurClear() {
    if (accountBlurClearTimerRef.current) {
      clearTimeout(accountBlurClearTimerRef.current);
      accountBlurClearTimerRef.current = null;
    }
  }

  function commitAccountFieldFocus(
    field: "username" | "email" | "phone" | "passwordCurrent" | "passwordNew"
  ) {
    cancelAccountBlurClear();
    setAccountFocusedField(field);
  }

  function scheduleAccountBlurClear() {
    if (accountBlurClearTimerRef.current) clearTimeout(accountBlurClearTimerRef.current);
    accountBlurClearTimerRef.current = setTimeout(() => {
      accountBlurClearTimerRef.current = null;
      setAccountFocusedField(null);
    }, 50);
  }

  function applyProfileBody(body: ProfileData) {
    setData(body);
    const { first, last } = splitDisplayName(body.user?.name || "");
    setFirstNameInput(first);
    setLastNameInput(last);
    setUsernameInput(body.profile?.username || "");
    setGenderInput(body.profile?.gender || null);
    setAccountEmailInput(body.user?.email || "");
    setAccountPhoneInput(body.profile?.phone ?? "");
    if (typeof body.profile?.hasRanking === "boolean") {
      setHasRankingInput(body.profile?.hasRanking);
    } else {
      setHasRankingInput(null);
    }
    setLevelInput(body.profile?.level || null);
    setRankingOrgInput(body.profile?.rankingOrg || "Playtomic");
    setRankingValueInput(body.profile?.rankingValue || "");
    setHandInput(asSide(body.profile?.dominantHand));
    setCourtSideInput(asSide(body.profile?.courtSide));
    syncBodyFields(body.profile?.heightCm ?? null, body.profile?.weightKg ?? null, bodyUnitsRef.current);
    const storedArea = body.profile?.areaLocation || "";
    setLocationInput(storedArea);
    setAboutInput(typeof body.profile?.about === "string" ? body.profile.about : "");
    const area = splitAreaLocation(storedArea);
    setLocationCountry(area.country);
    setLocationCity(area.city);
    const rawBd = body.profile?.birthDate;
    const isoBirth = typeof rawBd === "string" ? rawBd.trim() : "";
    if (isoBirth && /^\d{4}-\d{2}-\d{2}$/.test(isoBirth)) {
      const [yStr, mStr, dStr] = isoBirth.split("-");
      setBirthYearInput(yStr);
      setBirthMonthInput(mStr);
      setBirthDayInput(dStr);
    } else {
      setBirthDayInput("");
      setBirthMonthInput("");
      setBirthYearInput("");
    }
    const rawImage = body.user?.image;
    if (typeof rawImage === "string" && rawImage.length > 0) {
      const normalized = rawImage.startsWith("http")
        ? rawImage
        : `${DOMAIN.replace(/\/+$/, "")}${rawImage}`;
      setProfileImageUri(`${normalized}${normalized.includes("?") ? "&" : "?"}t=${Date.now()}`);
    } else {
      setProfileImageUri(null);
    }
  }

  /** Re-renders the canonical cm / kg values into the text fields for the given units. */
  function syncBodyFields(heightCm: number | null, weightKg: number | null, units: BodyUnits) {
    setHeightCmValue(heightCm);
    setWeightKgValue(weightKg);
    setHeightText(heightCm != null ? formatTenth(heightCm) : "");
    if (heightCm != null) {
      const { ft, inches } = cmToFtIn(heightCm);
      setHeightFtText(String(ft));
      setHeightInText(String(inches));
    } else {
      setHeightFtText("");
      setHeightInText("");
    }
    setWeightText(
      weightKg == null ? "" : units.weight === "lb" ? String(kgToLb(weightKg)) : formatTenth(weightKg)
    );
  }

  function openGameSettings() {
    setGameStep("details");
    setDetailsError(null);
    setDetailsSavedNotice(false);
    const saved = data.profile;
    setHandInput(asSide(saved?.dominantHand));
    setCourtSideInput(asSide(saved?.courtSide));
    syncBodyFields(saved?.heightCm ?? null, saved?.weightKg ?? null, bodyUnitsRef.current);
    setActiveSection("game");
    void getBodyUnits().then((units) => {
      bodyUnitsRef.current = units;
      setBodyUnitsState(units);
      syncBodyFields(saved?.heightCm ?? null, saved?.weightKg ?? null, units);
    });
  }

  function openBodyMeasurements(mode: "manual" | "scan" = "manual", from: "hub" | "calibration" = "hub") {
    setBodyEntry({ mode, from });
    setActiveSection("body");
  }

  /** Height / weight go to the account (same endpoint as Game Settings, partial changes OK). */
  async function saveBodyToAccount(changes: { heightCm?: number; weightKg?: number }): Promise<string | null> {
    const res = await authClient
      .$fetch<{ ok?: boolean; error?: string }>("/profile/player-details", {
        method: "POST",
        body: changes as any,
      })
      .catch((e) => ({ error: e?.message } as any));
    const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: unknown };
    if (!body?.ok) {
      const err = (res as any)?.error ?? body?.error;
      return (
        (typeof err === "string" ? err : typeof err?.message === "string" ? err.message : null) ||
        t("profileSettingsUi.playerDetailsSaveFailed")
      );
    }
    await loadRemote();
    onProfileUpdated?.();
    return null;
  }

  /** Calibration step 1. /profile/basic overwrites name + username, so the current ones go along. */
  async function saveBasicInfo(changes: BasicInfoChanges): Promise<string | null> {
    const readErr = (res: any, body: any) => {
      const err = res?.error ?? body?.error;
      return (
        (typeof err === "string" ? err : typeof err?.message === "string" ? err.message : null) ||
        t("profileSettingsUi.playerDetailsSaveFailed")
      );
    };
    if (Object.keys(changes.details).length > 0) {
      const res = await authClient
        .$fetch<{ ok?: boolean }>("/profile/player-details", { method: "POST", body: changes.details as any })
        .catch((e) => ({ error: e?.message } as any));
      const body = ((res as any)?.data ?? res) as { ok?: boolean };
      if (!body?.ok) return readErr(res, body);
    }
    if (changes.basic) {
      const res = await authClient
        .$fetch<{ ok?: boolean }>("/profile/basic", {
          method: "POST",
          body: {
            name: data.user?.name ?? "",
            username: data.profile?.username ?? "",
            gender: changes.basic.gender ?? "",
            birthDate: changes.basic.birthDate ?? null,
          } as any,
        })
        .catch((e) => ({ error: e?.message } as any));
      const body = ((res as any)?.data ?? res) as { ok?: boolean };
      if (!body?.ok) return readErr(res, body);
    }
    if (Object.keys(changes.details).length > 0 || changes.basic) {
      await loadRemote();
      onProfileUpdated?.();
    }
    await startMeasureWizard();
    return null;
  }

  async function startMeasureWizard() {
    setWizExtras(await loadExtras(data.profile?.bodyMeasurements ?? null));
    setWizError(null);
    setActiveSection("upper");
  }

  /**
   * Each step saves on Next so leaving midway keeps what was typed; a failed save there is
   * retried by the next one. Confirm waits for the save and stays on Review if it fails.
   */
  async function wizardNext(to: WizardStep | "review" | "manualDone") {
    setWizError(null);
    if (to !== "manualDone") {
      void saveExtras(wizExtras);
      setActiveSection(to);
      return;
    }
    setWizSaving(true);
    const err = await saveExtras(wizExtras);
    setWizSaving(false);
    if (err) {
      setWizError(err);
      return;
    }
    await loadRemote();
    setActiveSection("manualDone");
  }

  /** Switching unit only changes the display; the canonical value stays as it is. */
  function changeBodyUnit(kind: "height", unit: HeightUnit): void;
  function changeBodyUnit(kind: "weight", unit: WeightUnit): void;
  function changeBodyUnit(kind: "height" | "weight", unit: HeightUnit | WeightUnit) {
    const next = { ...bodyUnitsRef.current, [kind]: unit } as BodyUnits;
    bodyUnitsRef.current = next;
    setBodyUnitsState(next);
    void setBodyUnits(next);
    syncBodyFields(heightCmValue, weightKgValue, next);
    setDetailsError(null);
  }

  function onHeightCmText(raw: string) {
    const clean = raw.replace(/[^0-9.,]/g, "");
    setHeightText(clean);
    const n = parseDecimalInput(clean);
    setHeightCmValue(n == null ? null : roundTenth(n));
  }

  function recomputeHeightFromFtIn(ft: string, inches: string) {
    setHeightCmValue(!ft && !inches ? null : ftInToCm(Number(ft || 0), Number(inches || 0)));
  }

  function onHeightFtText(raw: string) {
    const clean = raw.replace(/\D/g, "").slice(0, 1);
    setHeightFtText(clean);
    recomputeHeightFromFtIn(clean, heightInText);
  }

  function onHeightInText(raw: string) {
    let clean = raw.replace(/\D/g, "").slice(0, 2);
    if (clean && Number(clean) > 11) clean = "11";
    setHeightInText(clean);
    recomputeHeightFromFtIn(heightFtText, clean);
  }

  function onWeightText(raw: string) {
    if (bodyUnitsRef.current.weight === "lb") {
      const clean = raw.replace(/\D/g, "").slice(0, 3);
      setWeightText(clean);
      setWeightKgValue(clean ? lbToKg(Number(clean)) : null);
      return;
    }
    const clean = raw.replace(/[^0-9.,]/g, "");
    setWeightText(clean);
    const n = parseDecimalInput(clean);
    setWeightKgValue(n == null ? null : roundTenth(n));
  }

  /** "Set your Level": validate, save what changed via /profile/player-details, then step 2. */
  async function savePlayerDetails() {
    setDetailsError(null);
    if (!handInput) {
      setDetailsError(t("profileSettingsUi.chooseHand"));
      return;
    }
    if (!courtSideInput) {
      setDetailsError(t("profileSettingsUi.chooseCourtSide"));
      return;
    }
    if (!isHeightCmValid(heightCmValue)) {
      setDetailsError(t("profileSettingsUi.heightRangeError", heightRangeLabels(bodyUnits.height)));
      return;
    }
    if (!isWeightKgValid(weightKgValue)) {
      setDetailsError(t("profileSettingsUi.weightRangeError", weightRangeLabels(bodyUnits.weight)));
      return;
    }
    const saved = data.profile;
    const changes: Record<string, string | number> = {};
    if (handInput !== asSide(saved?.dominantHand)) changes.dominantHand = handInput;
    if (courtSideInput !== asSide(saved?.courtSide)) changes.courtSide = courtSideInput;
    if (heightCmValue !== (saved?.heightCm ?? null)) changes.heightCm = heightCmValue;
    if (weightKgValue !== (saved?.weightKg ?? null)) changes.weightKg = weightKgValue;

    if (Object.keys(changes).length > 0) {
      setDetailsSaving(true);
      const res = await authClient
        .$fetch<{ ok?: boolean; error?: string }>("/profile/player-details", {
          method: "POST",
          body: changes as any,
        })
        .catch((e) => ({ error: e?.message } as any));
      const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: unknown };
      if (!body?.ok) {
        setDetailsSaving(false);
        const err = (res as any)?.error ?? body?.error;
        const message =
          typeof err === "string"
            ? err
            : typeof err?.error === "string"
              ? err.error
              : typeof err?.message === "string"
                ? err.message
                : null;
        setDetailsError(message || t("profileSettingsUi.playerDetailsSaveFailed"));
        return;
      }
      await loadRemote();
      setDetailsSaving(false);
      onProfileUpdated?.();
      setDetailsSavedNotice(true);
    } else {
      setDetailsSavedNotice(false);
    }
    setGameStep("level");
  }

  async function loadRemote(opts?: { showLoading?: boolean }) {
    if (opts?.showLoading) setLoading(true);
    const res = await authClient.$fetch("/profile/me", { method: "GET" }).catch(() => null);
    const body = ((res as any)?.data ?? res) as ProfileData | null;
    if (body) {
      applyProfileBody(body);
      void setCachedProfile({
        userId: body.user?.id ?? null,
        user: {
          name: body.user?.name || null,
          email: body.user?.email || null,
          image: body.user?.image || null,
        },
        profile: {
          username: body.profile?.username || null,
          areaLocation: body.profile?.areaLocation || null,
          birthDate: body.profile?.birthDate ?? null,
          heightCm: body.profile?.heightCm ?? null,
          weightKg: body.profile?.weightKg ?? null,
          dominantHand: body.profile?.dominantHand ?? null,
          courtSide: body.profile?.courtSide ?? null,
          phone: body.profile?.phone || null,
          gender: body.profile?.gender || null,
          level: body.profile?.level || null,
          rankingOrg: body.profile?.rankingOrg || null,
          rankingValue: body.profile?.rankingValue || null,
          coachStudentRole: body.profile?.coachStudentRole ?? null,
        },
      });
    }
    if (opts?.showLoading) setLoading(false);
  }

  useEffect(() => {
    let mounted = true;
    async function loadWithCacheFirst() {
      const cached = await getCachedProfile();
      if (mounted && cached?.user) {
        applyProfileBody({
          user: {
            name: cached.user?.name || undefined,
            email: cached.user?.email || undefined,
            image: cached.user?.image || null,
          },
          profile: {
            username: cached.profile?.username || null,
            phone: cached.profile?.phone || null,
            areaLocation: cached.profile?.areaLocation || null,
            birthDate: cached.profile?.birthDate ?? null,
            heightCm: cached.profile?.heightCm ?? null,
            weightKg: cached.profile?.weightKg ?? null,
            dominantHand: cached.profile?.dominantHand ?? null,
            courtSide: cached.profile?.courtSide ?? null,
            gender: cached.profile?.gender || null,
            level: cached.profile?.level || null,
            rankingOrg: cached.profile?.rankingOrg || null,
            rankingValue: cached.profile?.rankingValue || null,
          },
        });
        setLoading(false);
      }
      await loadRemote({ showLoading: !cached });
      if (mounted) setLoading(false);
    }
    void loadWithCacheFirst();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      cancelScheduledBlurClears();
      cancelAccountBlurClear();
    };
  }, []);

  async function pickAndUploadAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.9,
      aspect: [1, 1],
    });

    if (result.canceled || !result.assets?.[0]?.uri) return;
    const uri = result.assets[0].uri;
    setAvatarSaving(true);
    try {
      const form = new FormData();
      if (Platform.OS === "web") {
        const r = await fetch(uri);
        const blob = await r.blob();
        const file = new File([blob], "avatar.jpg", { type: blob.type || "image/jpeg" });
        form.append("avatar", file);
      } else {
        form.append("avatar", { uri, name: "avatar.jpg", type: "image/jpeg" });
      }
      await authClient.$fetch("/profile/avatar", {
        method: "POST",
        body: form,
      });
      await loadRemote();
      onProfileUpdated?.();
    } finally {
      setAvatarSaving(false);
    }
  }

  function resetEditDraft() {
    const { first, last } = splitDisplayName(data.user?.name || "");
    setFirstNameInput(first);
    setLastNameInput(last);
    setUsernameInput(data.profile?.username || "");
    setGenderInput(data.profile?.gender || null);
  }

  async function saveBasicProfile() {
    const d0 = String(birthDayInput ?? "").trim();
    const m0 = String(birthMonthInput ?? "").trim();
    const y0 = String(birthYearInput ?? "").trim();
    const anyBirth = !!(d0 || m0 || y0);
    if (anyBirth && (d0.length < 2 || m0.length < 2 || y0.length < 4)) {
      Alert.alert(t("commonAlerts.birthdate"), t("profileSettings.birthdateIncomplete"));
      return;
    }
    const birthResolved = tryBuildIsoBirthDate(birthDayInput, birthMonthInput, birthYearInput);
    if (birthResolved === undefined) {
      Alert.alert(t("commonAlerts.birthdate"), t("profileSettings.birthdateInvalid"));
      return;
    }

    setSaving(true);
    const res = await authClient
      .$fetch<{ ok?: boolean; error?: string }>("/profile/basic", {
        method: "POST",
        body: {
          name: joinDisplayName(firstNameInput, lastNameInput),
          username: usernameInput.trim(),
          gender: genderInput || "",
          // Height and weight aren't edited here; leaving them out keeps the stored values.
          birthDate: birthResolved,
        } as any,
      })
      .catch((e) => ({ error: e?.message || "Failed to save profile." } as any));
    const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: string };
    setSaving(false);
    if (!body?.ok) {
      Alert.alert(t("commonAlerts.saveFailed"), body?.error || t("profileSettings.saveFailedProfile"));
      return;
    }
    await loadRemote();
    onProfileUpdated?.();
  }

  async function saveAccountProfile() {
    const emailTrim = accountEmailInput.trim();
    if (emailTrim.length > 0 && !emailTrim.includes("@")) {
      Alert.alert(t("commonAlerts.invalidEmail"), t("profileSettings.invalidEmail"));
      return;
    }
    const cur = accountPasswordCurrent.trim();
    const neu = accountPasswordNew.trim();
    if (cur || neu) {
      if (!cur || !neu) {
        Alert.alert(t("commonAlerts.password"), t("profileSettings.passwordBoth"));
        return;
      }
      if (cur === neu) {
        Alert.alert(t("commonAlerts.password"), t("profileSettings.passwordDifferent"));
        return;
      }
    }

    setAccountSaving(true);
    try {
      if (cur && neu) {
        const pwRes = await authClient
          .$fetch<{ error?: { message?: string }; token?: string | null; user?: unknown }>(
            "/change-password",
            {
              method: "POST",
              body: {
                currentPassword: cur,
                newPassword: neu,
                revokeOtherSessions: false,
              },
            } as any
          )
          .catch((e) => ({
            error: { message: e?.message || t("profileSettingsUi.passwordChangeFailed") },
          } as any));
        const pwBody = ((pwRes as any)?.data ?? pwRes) as {
          error?: { message?: string };
          token?: string | null;
        };
        if (pwBody?.error?.message) {
          Alert.alert(t("commonAlerts.password"), pwBody.error.message);
          return;
        }
        setAccountPasswordCurrent("");
        setAccountPasswordNew("");
      }

      const res = await authClient
        .$fetch<{ ok?: boolean; error?: string }>("/profile/basic", {
          method: "POST",
          body: {
            name: joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "",
            username: usernameInput.trim(),
            gender: genderInput || "",
            email: emailTrim,
            phone: accountPhoneInput.trim(),
          } as any,
        })
        .catch((e) => ({ error: e?.message || "Failed to save account." } as any));
      const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: string };
      if (!body?.ok) {
        Alert.alert(t("commonAlerts.saveFailed"), body?.error || t("profileSettings.saveFailedAccount"));
        return;
      }
      await loadRemote();
      onProfileUpdated?.();
      Alert.alert(t("commonAlerts.saved"), t("profileSettings.accountUpdated"));
    } finally {
      setAccountSaving(false);
    }
  }

  async function saveLocationProfile() {
    setLocationSaving(true);
    // Stored as "City, Country" (the English country name), the shape the backend leaderboard
    // parses; `findCountry` reads the country back from the last part. Empty string clears it.
    const areaToSave = joinAreaLocation(locationCity, locationCountry?.name);
    if (locationLanguage !== currentAppLanguage()) {
      await setAppLanguage(locationLanguage);
    }
    const res = await authClient
      .$fetch<{ ok?: boolean; error?: string }>("/profile/basic", {
        method: "POST",
        body: {
          name: joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "",
          username: usernameInput.trim(),
          gender: genderInput || "",
          areaLocation: areaToSave,
        } as any,
      })
      .catch((e) => ({ error: e?.message || "Failed to save location." } as any));
    const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: string };
    setLocationSaving(false);
    if (!body?.ok) {
      Alert.alert(t("commonAlerts.saveFailed"), body?.error || t("profileSettings.saveFailedLocation"));
      return;
    }
    await loadRemote();
    onProfileUpdated?.();
    Alert.alert(t("commonAlerts.saved"), t("profileSettings.locationSaved"));
  }

  async function saveGameSettings() {
    if (hasRankingInput === null) {
      Alert.alert(t("commonAlerts.missingInfo"), t("profileSettings.selectRanking"));
      return;
    }
    if (hasRankingInput === false && !levelInput) {
      Alert.alert(t("commonAlerts.missingLevel"), t("profileSettings.selectLevel"));
      return;
    }
    if (hasRankingInput === true && (!rankingOrgInput || !rankingValueInput.trim())) {
      Alert.alert(t("commonAlerts.missingRanking"), t("profileSettings.selectRankingOrg"));
      return;
    }

    setGameSaving(true);
    const res = await authClient
      .$fetch<{ ok?: boolean; error?: string }>("/profile/game", {
        method: "POST",
        body: {
          hasRanking: hasRankingInput,
          level: hasRankingInput ? "" : levelInput || "",
          rankingOrg: hasRankingInput ? rankingOrgInput || "" : "",
          rankingValue: hasRankingInput ? rankingValueInput.trim() : "",
        } as any,
      })
      .catch((e) => ({ error: e?.message || "Failed to save game settings." } as any));
    const body = ((res as any)?.data ?? res) as { ok?: boolean; error?: string };
    setGameSaving(false);
    if (!body?.ok) {
      Alert.alert(t("commonAlerts.saveFailed"), body?.error || t("profileSettings.saveFailedGame"));
      return;
    }
    await loadRemote();
    onProfileUpdated?.();
    Alert.alert(t("commonAlerts.saved"), t("profileSettings.gameUpdated"));
  }

  const sectionTitleMap: Record<NonNullable<typeof activeSection>, string> = {
    personal: t("profileSettingsUi.personalData"),
    playerAbout: t("inviteExtra.playerAboutTitle"),
    account: t("profileSettingsUi.account"),
    location: t("profileSettingsUi.location"),
    game: t("profileSettingsUi.gameSettings"),
    body: t("profileHub.bodyMeasurements"),
    racket: t("profileHub.racketInfo"),
    calibration: t("profileHub.athleteCalibration"),
    elite: t("profileHub.eliteLab"),
    howToMeasure: t("profileHub.howTitle"),
    basicInfo: t("profileHub.basicTitle"),
    upper: t(STEP_TITLE.upper),
    lower: t(STEP_TITLE.lower),
    circ: t(STEP_TITLE.circ),
    review: t("profileHub.reviewTitle"),
    manualDone: t("profileHub.doneHeading"),
    bodyScanIntro: t("profileHub.calScanTitle"),
    bodyScanCapture: t("profileHub.scanCaptureTitle_front"),
    privacy: t("profileHub.privacyData"),
  };

  async function savePlayerAbout() {
    setAboutSaving(true);
    try {
      const res = await authClient
        .$fetch<{ ok?: boolean; error?: string }>("/profile/basic", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            name: data.user?.name || undefined,
            username: data.profile?.username || undefined,
            about: aboutInput.trim().slice(0, 280),
          }),
        })
        .catch(() => null);
      const body = ((res as { data?: unknown } | null)?.data ?? res) as { ok?: boolean; error?: string } | null;
      if (body?.error) {
        Alert.alert(t("commonAlerts.error"), body.error);
      } else {
        setData((prev) => ({
          ...prev,
          profile: { ...(prev.profile ?? {}), about: aboutInput.trim().slice(0, 280) || null },
        }));
        Alert.alert(t("commonAlerts.saved"), t("inviteExtra.playerAboutSaved"));
        onProfileUpdated?.();
      }
    } finally {
      setAboutSaving(false);
    }
  }
  const currentTitle = activeSection ? sectionTitleMap[activeSection] : t("profileSettingsUi.profileEdit");

  function renderBodyFields() {
    const heightInputs: MeasureInput[] =
      bodyUnits.height === "ftin"
        ? [
            {
              value: heightFtText,
              onChangeText: onHeightFtText,
              suffix: t("profileSettingsUi.feetShort"),
              placeholder: "5",
              testID: TEST_IDS.settingsHeightFt,
              keyboardType: "number-pad",
              maxLength: 1,
            },
            {
              value: heightInText,
              onChangeText: onHeightInText,
              suffix: t("profileSettingsUi.inchesShort"),
              placeholder: "7",
              testID: TEST_IDS.settingsHeightIn,
              keyboardType: "number-pad",
              maxLength: 2,
            },
          ]
        : [
            {
              value: heightText,
              onChangeText: onHeightCmText,
              suffix: t("profileSettingsUi.unitCm"),
              placeholder: t("profileSettingsUi.heightPlaceholder"),
              testID: TEST_IDS.settingsHeight,
              maxLength: 5,
            },
          ];
    const weightInputs: MeasureInput[] = [
      {
        value: weightText,
        onChangeText: onWeightText,
        suffix: bodyUnits.weight === "lb" ? t("profileSettingsUi.unitLb") : t("profileSettingsUi.unitKg"),
        placeholder: bodyUnits.weight === "lb" ? "165" : t("profileSettingsUi.weightPlaceholder"),
        testID: TEST_IDS.settingsWeight,
        keyboardType: bodyUnits.weight === "lb" ? "number-pad" : "decimal-pad",
        maxLength: bodyUnits.weight === "lb" ? 3 : 5,
      },
    ];
    return (
      <>
        <MeasureField<HeightUnit>
          label={t("profileSettingsUi.height")}
          inputs={heightInputs}
          unit={bodyUnits.height}
          unitOptions={[
            { value: "cm", label: t("profileSettingsUi.unitCm"), testID: TEST_IDS.settingsUnitOption("cm") },
            { value: "ftin", label: t("profileSettingsUi.unitFtIn"), testID: TEST_IDS.settingsUnitOption("ftin") },
          ]}
          onUnitChange={(u) => changeBodyUnit("height", u)}
          unitPickerTitle={t("profileSettingsUi.heightUnitTitle")}
          unitTestID={TEST_IDS.settingsUnit("height")}
          closeLabel={t("profileSettingsUi.close")}
        />
        <MeasureField<WeightUnit>
          label={t("profileSettingsUi.weight")}
          inputs={weightInputs}
          unit={bodyUnits.weight}
          unitOptions={[
            { value: "kg", label: t("profileSettingsUi.unitKg"), testID: TEST_IDS.settingsUnitOption("kg") },
            { value: "lb", label: t("profileSettingsUi.unitLb"), testID: TEST_IDS.settingsUnitOption("lb") },
          ]}
          onUnitChange={(u) => changeBodyUnit("weight", u)}
          unitPickerTitle={t("profileSettingsUi.weightUnitTitle")}
          unitTestID={TEST_IDS.settingsUnit("weight")}
          closeLabel={t("profileSettingsUi.close")}
        />

      </>
    );
  }

  function navigateMainTab(screen: "AICoach" | "You") {
    if (screen === "You") {
      navigation.navigate("Main", { screen: "You", params: { screen: "YouMain" } });
    } else {
      navigation.navigate("Main", { screen: "AICoach" });
    }
  }

  if (activeSection === "playerAbout") {
    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            {
              paddingHorizontal: pageHorizontalPad,
              paddingTop: 12,
              paddingBottom: 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={insets.bottom + 12}
        >
          <ProfileHubTitleBar title={currentTitle} onBack={() => setActiveSection(null)} />
          <Text allowFontScaling={false} style={styles.profileEditSubtitle}>
            {t("inviteExtra.playerAboutSub")}
          </Text>
          <TextInput
            value={aboutInput}
            onChangeText={(v) => setAboutInput(v.slice(0, 280))}
            placeholder={t("inviteExtra.playerAboutPlaceholder")}
            placeholderTextColor={theme.placeholderTextColor ?? theme.mutedForegroundColor}
            style={styles.aboutInput}
            multiline
            textAlignVertical="top"
            maxLength={280}
          />
          <Text allowFontScaling={false} style={styles.aboutCount}>
            {aboutInput.length}/280
          </Text>
          <TouchableOpacity
            style={[styles.aboutSaveBtn, aboutSaving && { opacity: 0.6 }]}
            onPress={() => void savePlayerAbout()}
            disabled={aboutSaving}
            accessibilityRole="button"
          >
            {aboutSaving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text allowFontScaling={false} style={styles.aboutSaveText}>
                {t("common.save")}
              </Text>
            )}
          </TouchableOpacity>
        </KeyboardAwareScrollView>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  if (activeSection === "personal") {
    const displayFullName =
      joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "Player";
    const usernameBare = usernameInput.replace(/^@+/, "");
    const phColor = theme.placeholderTextColor ?? theme.mutedForegroundColor;

    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            {
              paddingHorizontal: pageHorizontalPad,
              paddingTop: 12,
              paddingBottom: 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={insets.bottom + 12}
        >
          <ProfileHubTitleBar title={currentTitle} onBack={() => setActiveSection(null)} />

          <View style={styles.personalHeroRow}>
            <TouchableOpacity
              onPress={pickAndUploadAvatar}
              activeOpacity={0.88}
              accessibilityLabel={t("profileSettingsUi.changeProfilePhoto")}
            >
              <Image
                source={profileImageSource(profileImageUri)}
                style={styles.personalHeroAvatar}
                resizeMode="cover"
              />
            </TouchableOpacity>
            <Text allowFontScaling={false} style={styles.personalHeroName} numberOfLines={2}>
              {displayFullName}
            </Text>
          </View>

          <Pressable
            style={[
              styles.personalFieldBox,
              personalFocusedField === "name" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => nameInputRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Name
              </Text>
              <TextInput
                ref={nameInputRef}
                value={firstNameInput}
                onChangeText={setFirstNameInput}
                onFocus={() => commitPersonalFieldFocus("name")}
                onBlur={() => scheduleBlurClearField()}
                style={styles.personalFieldInput}
                placeholder={t("profileSettingsUi.firstName")}
                testID={TEST_IDS.settingsFirstName}
                placeholderTextColor={phColor}
              />
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              personalFocusedField === "lastname" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => lastNameInputRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Lastname
              </Text>
              <TextInput
                ref={lastNameInputRef}
                value={lastNameInput}
                onChangeText={setLastNameInput}
                onFocus={() => commitPersonalFieldFocus("lastname")}
                onBlur={() => scheduleBlurClearField()}
                style={styles.personalFieldInput}
                placeholder={t("profileSettingsUi.lastName")}
                placeholderTextColor={phColor}
              />
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              personalFocusedField === "username" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => usernameInputRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Username
              </Text>
              <View style={styles.personalUsernameRow}>
                <Text allowFontScaling={false} style={styles.personalUsernameAt}>
                  @
                </Text>
                <TextInput
                  ref={usernameInputRef}
                  value={usernameBare}
                  onChangeText={(t) => setUsernameInput(t.replace(/^@+/, ""))}
                  onFocus={() => commitPersonalFieldFocus("username")}
                  onBlur={() => scheduleBlurClearField()}
                  style={[styles.personalFieldInput, styles.personalUsernameInput]}
                  placeholder={t("profileSettingsUi.username")}
                  placeholderTextColor={phColor}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              personalFocusedField === "birthdate" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => birthDayInputRef.current?.focus()}
          >
            <View style={styles.personalBirthRow}>
              <Text allowFontScaling={false} style={styles.personalBirthSectionLabel}>
                {t("profileSettingsUi.birthdate")}
              </Text>
              <View style={styles.personalBirthValueRow}>
                <View style={styles.personalBirthCol}>
                  <Text allowFontScaling={false} style={styles.personalBirthMiniLabel}>
                    {t("profileSettingsUi.day")}
                  </Text>
                  <TextInput
                    ref={birthDayInputRef}
                    value={birthDayInput}
                    onChangeText={(v) => setBirthDayInput(v.replace(/\D/g, "").slice(0, 2))}
                    onFocus={onBirthSegmentFocus}
                    onBlur={onBirthSegmentBlur}
                    style={styles.personalBirthInput}
                    placeholder={"DD"}
                    placeholderTextColor={phColor}
                    keyboardType="number-pad"
                    maxLength={2}
                  />
                </View>
                <Text allowFontScaling={false} style={styles.personalBirthSlash}>
                  /
                </Text>
                <View style={styles.personalBirthCol}>
                  <Text allowFontScaling={false} style={styles.personalBirthMiniLabel}>
                    {t("profileSettingsUi.month")}
                  </Text>
                  <TextInput
                    ref={birthMonthInputRef}
                    value={birthMonthInput}
                    onChangeText={(v) => setBirthMonthInput(v.replace(/\D/g, "").slice(0, 2))}
                    onFocus={onBirthSegmentFocus}
                    onBlur={onBirthSegmentBlur}
                    style={styles.personalBirthInput}
                    placeholder={"MM"}
                    placeholderTextColor={phColor}
                    keyboardType="number-pad"
                    maxLength={2}
                  />
                </View>
                <Text allowFontScaling={false} style={styles.personalBirthSlash}>
                  /
                </Text>
                <View style={styles.personalBirthCol}>
                  <Text allowFontScaling={false} style={styles.personalBirthMiniLabel}>
                    {t("profileSettingsUi.year")}
                  </Text>
                  <TextInput
                    ref={birthYearInputRef}
                    value={birthYearInput}
                    onChangeText={(v) => setBirthYearInput(v.replace(/\D/g, "").slice(0, 4))}
                    onFocus={onBirthSegmentFocus}
                    onBlur={onBirthSegmentBlur}
                    style={[styles.personalBirthInput, styles.personalBirthYearInput]}
                    placeholder={"YYYY"}
                    placeholderTextColor={phColor}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                </View>
              </View>
            </View>
          </Pressable>

          <TouchableOpacity
            activeOpacity={0.88}
            style={[
              styles.personalFieldBox,
              genderPickerOpen && styles.personalFieldBoxSelected,
            ]}
            onPress={() => {
              setGenderPickerOpen(true);
            }}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Gender
              </Text>
              <View style={styles.personalGenderValueRow}>
                <Text
                  allowFontScaling={false}
                  style={[styles.personalGenderValueText, !genderInput && { color: phColor }]}
                  numberOfLines={1}
                >
                  {genderInput || "Select"}
                </Text>
                <View style={styles.personalGenderChevronSlot}>
                  <Ionicons name="chevron-down" size={20} color="rgba(200, 220, 255, 0.85)" />
                </View>
              </View>
            </View>
          </TouchableOpacity>

          <SubsectionFooter
            onBack={() => setActiveSection(null)}
            primaryLabel={t("common.save")}
            onPrimary={saveBasicProfile}
            primaryDisabled={saving}
            primaryLoading={saving}
          />
        </KeyboardAwareScrollView>

        <Modal
          visible={genderPickerOpen}
          animationType="fade"
          transparent
          onRequestClose={() => setGenderPickerOpen(false)}
        >
          <View style={styles.countryModalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setGenderPickerOpen(false)} />
            <View style={[styles.countryModalCard, { maxHeight: winH * 0.5 }]}>
              <View style={styles.countryModalHeader}>
                <Text style={styles.countryModalTitle}>{t("profileSettingsUi.gender")}</Text>
                <TouchableOpacity
                  onPress={() => setGenderPickerOpen(false)}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={t("profileSettingsUi.close")}
                >
                  <Ionicons name="close" size={22} color={PERSONAL_LABEL_COLOR} />
                </TouchableOpacity>
              </View>
              <FlatList
                data={GENDER_OPTIONS}
                keyExtractor={(item) => item}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const selected = genderInput === item;
                  return (
                    <TouchableOpacity
                      style={[styles.countryRow, selected && styles.countryRowActive]}
                      onPress={() => {
                        setGenderInput(item);
                        setGenderPickerOpen(false);
                      }}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={[styles.countryRowText, selected && styles.countryRowTextActive]}
                        numberOfLines={1}
                      >
                        {t(genderTranslationKey(item))}
                      </Text>
                      {selected ? (
                        <Ionicons name="checkmark" size={18} color="#18C0FF" />
                      ) : null}
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          </View>
        </Modal>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  if (activeSection === "account") {
    const displayFullName =
      joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "Player";
    const phColor = theme.placeholderTextColor ?? theme.mutedForegroundColor;

    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            {
              paddingHorizontal: pageHorizontalPad,
              paddingTop: 12,
              paddingBottom: 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={insets.bottom + 12}
        >
          <ProfileHubTitleBar title={currentTitle} onBack={() => setActiveSection(null)} />

          <View style={styles.personalHeroRow}>
            <TouchableOpacity
              onPress={pickAndUploadAvatar}
              activeOpacity={0.88}
              accessibilityLabel={t("profileSettingsUi.changeProfilePhoto")}
            >
              <Image
                source={profileImageSource(profileImageUri)}
                style={styles.personalHeroAvatar}
                resizeMode="cover"
              />
            </TouchableOpacity>
            <Text allowFontScaling={false} style={styles.personalHeroName} numberOfLines={2}>
              {displayFullName}
            </Text>
          </View>

          <Pressable
            style={[
              styles.personalFieldBox,
              accountFocusedField === "username" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => accountUsernameRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Username
              </Text>
              <View style={styles.personalUsernameRow}>
                <Text allowFontScaling={false} style={styles.personalUsernameAt}>
                  @
                </Text>
                <TextInput
                  ref={accountUsernameRef}
                  value={usernameInput.replace(/^@+/, "")}
                  onChangeText={(v) => setUsernameInput(v.replace(/^@+/, ""))}
                  onFocus={() => commitAccountFieldFocus("username")}
                  onBlur={() => scheduleAccountBlurClear()}
                  style={[styles.personalFieldInput, styles.personalUsernameInput]}
                  placeholder={t("profileSettingsUi.username")}
                  placeholderTextColor={phColor}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              accountFocusedField === "email" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => accountEmailRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Email
              </Text>
              <TextInput
                ref={accountEmailRef}
                value={accountEmailInput}
                onChangeText={setAccountEmailInput}
                onFocus={() => commitAccountFieldFocus("email")}
                onBlur={() => scheduleAccountBlurClear()}
                style={styles.personalFieldInput}
                placeholder={t("profileSettingsUi.emailPlaceholder")}
                placeholderTextColor={phColor}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              accountFocusedField === "phone" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => accountPhoneRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Phone
              </Text>
              <TextInput
                ref={accountPhoneRef}
                value={accountPhoneInput}
                onChangeText={setAccountPhoneInput}
                onFocus={() => commitAccountFieldFocus("phone")}
                onBlur={() => scheduleAccountBlurClear()}
                style={styles.personalFieldInput}
                placeholder={t("profileSettingsUi.phone")}
                placeholderTextColor={phColor}
                keyboardType="phone-pad"
              />
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              accountFocusedField === "passwordCurrent" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => accountPasswordCurrentRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                Password
              </Text>
              <View style={styles.personalPasswordValueRow}>
                <TextInput
                  ref={accountPasswordCurrentRef}
                  value={accountPasswordCurrent}
                  onChangeText={setAccountPasswordCurrent}
                  onFocus={() => commitAccountFieldFocus("passwordCurrent")}
                  onBlur={() => scheduleAccountBlurClear()}
                  style={[styles.personalFieldInput, styles.personalUsernameInput]}
                  placeholder={t("profileSettingsUi.currentPassword")}
                  placeholderTextColor={phColor}
                  secureTextEntry={!showAccountCurrentPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.personalPasswordIconSlot}
                  hitSlop={10}
                  onPress={() => setShowAccountCurrentPassword((v) => !v)}
                  activeOpacity={0.75}
                  accessibilityLabel={
                    showAccountCurrentPassword
                      ? t("profileSettingsUi.hidePassword")
                      : t("profileSettingsUi.showPassword")
                  }
                >
                  <LocalSvgAsset
                    assetModule={
                      showAccountCurrentPassword ? PASSWORD_SEE_ICON_SVG : PASSWORD_HIDE_ICON_SVG
                    }
                    width={PASSWORD_VISIBILITY_ICON_PX}
                    height={PASSWORD_VISIBILITY_ICON_PX}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>

          <Pressable
            style={[
              styles.personalFieldBox,
              accountFocusedField === "passwordNew" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => accountPasswordNewRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                {t("profileSettingsUi.repeatYourPassword")}
              </Text>
              <View style={styles.personalPasswordValueRow}>
                <TextInput
                  ref={accountPasswordNewRef}
                  value={accountPasswordNew}
                  onChangeText={setAccountPasswordNew}
                  onFocus={() => commitAccountFieldFocus("passwordNew")}
                  onBlur={() => scheduleAccountBlurClear()}
                  style={[styles.personalFieldInput, styles.personalUsernameInput]}
                  placeholder={t("profileSettingsUi.newPassword")}
                  placeholderTextColor={phColor}
                  secureTextEntry={!showAccountNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.personalPasswordIconSlot}
                  hitSlop={10}
                  onPress={() => setShowAccountNewPassword((v) => !v)}
                  activeOpacity={0.75}
                  accessibilityLabel={
                    showAccountNewPassword
                      ? t("profileSettingsUi.hidePassword")
                      : t("profileSettingsUi.showPassword")
                  }
                >
                  <LocalSvgAsset
                    assetModule={
                      showAccountNewPassword ? PASSWORD_SEE_ICON_SVG : PASSWORD_HIDE_ICON_SVG
                    }
                    width={PASSWORD_VISIBILITY_ICON_PX}
                    height={PASSWORD_VISIBILITY_ICON_PX}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>

          <SubsectionFooter
            onBack={() => setActiveSection(null)}
            primaryLabel={t("common.save")}
            onPrimary={() => void saveAccountProfile()}
            primaryDisabled={accountSaving}
            primaryLoading={accountSaving}
          />
        </KeyboardAwareScrollView>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  if (activeSection === "location") {
    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            {
              paddingHorizontal: pageHorizontalPad,
              paddingTop: 12,
              paddingBottom: 28,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bottomOffset={insets.bottom + 12}
        >
          <ProfileHubTitleBar title={currentTitle} onBack={() => setActiveSection(null)} />
          <View style={styles.personalHeroRow}>
            <Image
              source={profileImageSource(profileImageUri)}
              style={styles.personalHeroAvatar}
              resizeMode="cover"
            />
            <Text allowFontScaling={false} style={styles.personalHeroName} numberOfLines={2}>
              {joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "Player"}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.personalFieldBox, countryPickerOpen && styles.personalFieldBoxSelected]}
            onPress={() => setCountryPickerOpen(true)}
            testID={TEST_IDS.settingsCountry}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t("profileSettingsUi.selectCountry")}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                {t("profileSettingsUi.country")}
              </Text>
              <View style={styles.personalGenderValueRow}>
                <Text
                  allowFontScaling={false}
                  style={[styles.personalGenderValueText, !locationCountry && { color: PERSONAL_LABEL_COLOR }]}
                  numberOfLines={1}
                >
                  {locationCountry?.name ?? t("profileSettingsUi.selectYourCountry")}
                </Text>
                <View style={styles.personalGenderChevronSlot}>
                  <Ionicons name="chevron-down" size={20} color="rgba(200, 220, 255, 0.85)" />
                </View>
              </View>
            </View>
          </TouchableOpacity>

          <Pressable
            style={[
              styles.personalFieldBox,
              locationFocusedField === "city" && styles.personalFieldBoxSelected,
            ]}
            onPress={() => cityInputRef.current?.focus()}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                {t("profileSettingsUi.city")}
              </Text>
              <TextInput
                ref={cityInputRef}
                value={locationCity}
                // A comma would split into city and country when read back.
                onChangeText={(v) => setLocationCity(v.replace(/,/g, ""))}
                onFocus={() => setLocationFocusedField("city")}
                onBlur={() => setLocationFocusedField(null)}
                style={styles.personalFieldInput}
                placeholder={t("profileSettingsUi.cityPlaceholder")}
                testID={TEST_IDS.settingsCity}
                placeholderTextColor={PERSONAL_LABEL_COLOR}
                autoCorrect={false}
              />
            </View>
          </Pressable>

          <TouchableOpacity
            style={[styles.personalFieldBox, languagePickerOpen && styles.personalFieldBoxSelected]}
            onPress={() => setLanguagePickerOpen(true)}
            testID={TEST_IDS.settingsLanguage}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t("profileSettingsUi.language")}
          >
            <View style={styles.personalFieldBody}>
              <Text allowFontScaling={false} style={styles.personalFieldLabel}>
                {t("profileSettingsUi.language")}
              </Text>
              <View style={styles.personalGenderValueRow}>
                <Text allowFontScaling={false} style={styles.personalGenderValueText} numberOfLines={1}>
                  {locationLanguage === "es" ? t("language.spanish") : t("language.english")}
                </Text>
                <View style={styles.personalGenderChevronSlot}>
                  <Ionicons name="chevron-down" size={20} color="rgba(200, 220, 255, 0.85)" />
                </View>
              </View>
            </View>
          </TouchableOpacity>

          <SubsectionFooter
            onBack={() => setActiveSection(null)}
            primaryLabel={t("common.save")}
            onPrimary={() => void saveLocationProfile()}
            primaryDisabled={locationSaving}
            primaryLoading={locationSaving}
          />

          <Modal
            visible={languagePickerOpen}
            animationType="fade"
            transparent
            onRequestClose={() => setLanguagePickerOpen(false)}
          >
            <View style={styles.countryModalOverlay}>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setLanguagePickerOpen(false)} />
              <View style={styles.countryModalCard}>
                <View style={styles.countryModalHeader}>
                  <Text style={styles.countryModalTitle}>{t("profileSettingsUi.language")}</Text>
                  <TouchableOpacity
                    onPress={() => setLanguagePickerOpen(false)}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={t("profileSettingsUi.close")}
                  >
                    <Ionicons name="close" size={22} color={PERSONAL_LABEL_COLOR} />
                  </TouchableOpacity>
                </View>
                {(["en", "es"] as const).map((lang) => {
                  const selected = locationLanguage === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      testID={TEST_IDS.settingsLanguageOption(lang)}
                      style={[styles.countryRow, selected && styles.countryRowActive]}
                      onPress={() => {
                        setLocationLanguage(lang);
                        setLanguagePickerOpen(false);
                      }}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.countryRowText, selected && styles.countryRowTextActive]}>
                        {lang === "es" ? t("language.spanish") : t("language.english")}
                      </Text>
                      {selected ? <Ionicons name="checkmark" size={18} color="#18C0FF" /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </Modal>

          <CountryPickerModal
            visible={countryPickerOpen}
            selected={locationCountry}
            onSelect={(country) => {
              setLocationCountry(country);
              setCountryPickerOpen(false);
            }}
            onClose={() => setCountryPickerOpen(false)}
          />
        </KeyboardAwareScrollView>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  if (activeSection === "game") {
    const rankingLogoMod = rankingLogoModule(rankingOrgInput);
    const displayFullName =
      joinDisplayName(firstNameInput, lastNameInput) || data.user?.name || "Player";
    const backFromGame = () => (gameStep === "level" ? setGameStep("details") : setActiveSection(null));
    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            {
              paddingHorizontal: pageHorizontalPad,
              paddingTop: 12,
              paddingBottom: 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={insets.bottom + 12}
        >
          <ProfileHubTitleBar title={currentTitle} onBack={backFromGame} />
          {gameStep === "details" ? (
            <>
              <View style={styles.personalHeroRow}>
                <Image
                  source={profileImageSource(profileImageUri)}
                  style={styles.personalHeroAvatar}
                  resizeMode="cover"
                />
                <Text allowFontScaling={false} style={styles.personalHeroName} numberOfLines={2}>
                  {displayFullName}
                </Text>
              </View>

              <View style={styles.gameCard}>
                <Text allowFontScaling={false} maxFontSizeMultiplier={1.05} style={styles.gameCardTitle}>
                  {t("profileSetup.dominantHand")}
                </Text>
                <SegmentedToggle
                  accessibilityLabel={t("profileSetup.dominantHand")}
                  value={handInput}
                  onChange={(v) => {
                    // Court side is a saved choice here, so changing hand never moves it.
                    setHandInput(v);
                    setDetailsError(null);
                  }}
                  options={[
                    { value: "left", label: t("profileSetup.leftHand"), testID: TEST_IDS.settingsHand("left") },
                    { value: "right", label: t("profileSetup.rightHand"), testID: TEST_IDS.settingsHand("right") },
                  ]}
                />
              </View>

              <View style={styles.gameCard}>
                <Text allowFontScaling={false} maxFontSizeMultiplier={1.05} style={styles.gameCardTitle}>
                  {t("profileSetup.courtSide")}
                </Text>
                <SegmentedToggle
                  accessibilityLabel={t("profileSetup.courtSide")}
                  value={courtSideInput}
                  onChange={(v) => {
                    setCourtSideInput(v);
                    setDetailsError(null);
                  }}
                  options={[
                    { value: "left", label: t("common.left"), testID: TEST_IDS.settingsCourt("left") },
                    { value: "right", label: t("common.right"), testID: TEST_IDS.settingsCourt("right") },
                  ]}
                />
                <CourtSideGraphic courtSide={courtSideInput} />
              </View>

              {renderBodyFields()}

              {detailsError ? (
                <Text style={styles.gameErrorText} testID={TEST_IDS.settingsDetailsError} accessibilityRole="alert">
                  {detailsError}
                </Text>
              ) : null}

              <SubsectionFooter
                onBack={backFromGame}
                primaryLabel={t("profileSettingsUi.setYourLevel")}
                onPrimary={() => void savePlayerDetails()}
                primaryDisabled={detailsSaving}
                primaryLoading={detailsSaving}
                primaryTestID={TEST_IDS.settingsSetLevel}
              />
            </>
          ) : (
            <View testID={TEST_IDS.settingsLevelStep}>
              {detailsSavedNotice ? (
                <Text style={styles.gameSavedNotice}>{t("profileSettingsUi.playerDetailsSaved")}</Text>
              ) : null}
              <View style={styles.editCard}>
                  <Text style={styles.inputLabel}>Set your Ranking</Text>
                  <View style={styles.row}>
                    <TouchableOpacity
                      style={[styles.choicePill, hasRankingInput === false && styles.choicePillActive]}
                      onPress={() => {
                        setHasRankingInput(false);
                        setRankingOrgInput(null);
                        setRankingValueInput("");
                      }}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.choiceText, hasRankingInput === false && styles.choiceTextActive]}>
                        No
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.choicePill, hasRankingInput === true && styles.choicePillActive]}
                      onPress={() => {
                        setHasRankingInput(true);
                        setRankingOrgInput((prev) => prev || "Playtomic");
                      }}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.choiceText, hasRankingInput === true && styles.choiceTextActive]}>
                        Yes
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {hasRankingInput === false && (
                    <View style={{ gap: 8, marginTop: 8 }}>
                      <Text style={styles.inputLabel}>Set your Level</Text>
                      {LEVEL_OPTIONS.map((opt) => (
                        <TouchableOpacity
                          key={opt}
                          testID={TEST_IDS.settingsLevel(opt)}
                          style={[styles.levelOption, levelInput === opt && styles.levelOptionActive]}
                          onPress={() => setLevelInput(opt)}
                          activeOpacity={0.85}
                        >
                          <Text style={[styles.levelText, levelInput === opt && styles.levelTextActive]}>
                            {opt}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {hasRankingInput === true && (
                    <View style={{ gap: 10, marginTop: 8 }}>
                      <View style={styles.rankLogoWrap}>
                        {rankingLogoMod != null ? (
                          <LocalSvgAsset assetModule={rankingLogoMod} width={300} height={64} />
                        ) : (
                          <Text style={styles.rankLogoFallback}>{rankingOrgInput || "Playtomic"}</Text>
                        )}
                      </View>
                      <View style={styles.chipWrap}>
                        {RANKING_ORG_OPTIONS.map((opt) => (
                          <TouchableOpacity
                            key={opt}
                            style={[styles.chip, rankingOrgInput === opt && styles.chipActive]}
                            onPress={() => setRankingOrgInput(opt)}
                            activeOpacity={0.85}
                          >
                            <Text
                              numberOfLines={1}
                              ellipsizeMode="tail"
                              style={[styles.chipText, rankingOrgInput === opt && styles.chipTextActive]}
                            >
                              {opt}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TextInput
                        value={rankingValueInput}
                        onChangeText={setRankingValueInput}
                        style={styles.input}
                        placeholder={t("profileSetup.ratingPlaceholder")}
                        placeholderTextColor={theme.placeholderTextColor ?? theme.mutedForegroundColor}
                      />
                    </View>
                  )}
                </View>
              <SubsectionFooter
                onBack={backFromGame}
                primaryLabel={t("profileSettingsUi.saveGameSettings")}
                onPrimary={saveGameSettings}
                primaryDisabled={gameSaving}
                primaryLoading={gameSaving}
              />
            </View>
          )}
        </KeyboardAwareScrollView>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  if (
    activeSection === "body" ||
    activeSection === "racket" ||
    activeSection === "calibration" ||
    activeSection === "elite" ||
    activeSection === "howToMeasure" ||
    activeSection === "basicInfo" ||
    activeSection === "upper" ||
    activeSection === "lower" ||
    activeSection === "circ" ||
    activeSection === "review" ||
    activeSection === "manualDone" ||
    activeSection === "bodyScanIntro" ||
    activeSection === "bodyScanCapture" ||
    activeSection === "privacy"
  ) {
    const WIZARD_BACK = { upper: "basicInfo", lower: "upper", circ: "lower", review: "circ", manualDone: null } as const;
    const backToHub = () =>
      setActiveSection(
        activeSection === "howToMeasure"
          ? "calibration"
          : activeSection === "basicInfo"
            ? "howToMeasure"
            : activeSection === "bodyScanIntro"
              ? bodyEntry.from === "calibration"
                ? "calibration"
                : "body"
              : activeSection === "bodyScanCapture"
                ? "bodyScanIntro"
                : activeSection in WIZARD_BACK
                  ? WIZARD_BACK[activeSection as keyof typeof WIZARD_BACK]
                  : activeSection === "body" && bodyEntry.from === "calibration"
                    ? bodyEntry.mode === "manual"
                      ? "basicInfo"
                      : "calibration"
                    : null
      );
    /** Body measurements → 3D Scan → Start Scan lands on the real intro (Get Started). */
    const openBodyScanIntro = () => {
      setBodyEntry((e) => ({ ...e, mode: "scan" }));
      setActiveSection("bodyScanIntro");
      requestAnimationFrame(() => {
        bodyHubScrollRef.current?.scrollTo({ y: 0, animated: false });
      });
    };
    const openScanCapture = async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t("profileHub.scanCapturePermissionTitle"), t("profileHub.scanCapturePermissionBody"));
        return;
      }
      setBodyEntry((e) => ({ ...e, mode: "scan" }));
      setScanCaptureInitialPhase("capture");
      setActiveSection("bodyScanCapture");
    };
    const leaveScanCapture = () => {
      setBodyEntry((e) => ({ ...e, mode: "scan", from: "calibration" }));
      setScanCaptureInitialPhase("capture");
      setActiveSection("bodyScanIntro");
    };
    /** Intro has no media yet — leave freely. Capture flow prompts only after the first photo/video. */
    const backFromScanChrome = () => {
      backToHub();
    };
    /** Finish from Measurements Results → Calibration Complete. */
    const finishScanResults = () => {
      setScanCaptureInitialPhase("complete");
      setActiveSection("bodyScanCapture");
    };
    const goScanCompleteProfile = () => {
      setScanCaptureInitialPhase("capture");
      setActiveSection(null);
    };
    const goScanCompleteElite = () => {
      setScanCaptureInitialPhase("capture");
      setActiveSection("elite");
    };
    return (
      <View style={styles.screenRoot}>
        {profileChromeHeader}
        <KeyboardAwareScrollView
          ref={bodyHubScrollRef}
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={[
            styles.subsectionScrollContent,
            { paddingHorizontal: pageHorizontalPad, paddingTop: 12, paddingBottom: 28 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={insets.bottom + 12}
        >
          {activeSection === "bodyScanCapture" ? null : (
            <ProfileHubTitleBar title={currentTitle} onBack={backFromScanChrome} />
          )}
          {activeSection === "bodyScanCapture" ? (
            <BodyScanCaptureFlow
              key={scanCaptureInitialPhase}
              initialPhase={scanCaptureInitialPhase}
              onBack={leaveScanCapture}
              onDone={leaveScanCapture}
              profile={data.profile ?? {}}
              onFinishResults={finishScanResults}
              onGoProfile={goScanCompleteProfile}
              onViewElite={goScanCompleteElite}
            />
          ) : activeSection === "body" ? (
            <BodyMeasurementsSection
              key={bodyEntry.mode}
              initialMode={bodyEntry.mode}
              initialHeightCm={data.profile?.heightCm ?? null}
              initialWeightKg={data.profile?.weightKg ?? null}
              initialExtras={data.profile?.bodyMeasurements ?? null}
              onExtrasSaved={() => void loadRemote()}
              onSaveRemote={saveBodyToAccount}
              onStartCapture={openBodyScanIntro}
              renderFooter={({ label, onPress, saving: bodySavingNow }) => (
                <SubsectionFooter
                  onBack={backToHub}
                  primaryLabel={label}
                  onPrimary={onPress}
                  primaryDisabled={bodySavingNow}
                  primaryLoading={bodySavingNow}
                  primaryTestID="body-save"
                  primaryVariant="accent"
                  hideBack
                />
              )}
            />
          ) : activeSection === "racket" ? (
            <RacketSection initial={data.profile?.racket} onSaved={() => void loadRemote()} />
          ) : activeSection === "calibration" ? (
            <CalibrationChooser
              onManual={() => setActiveSection("howToMeasure")}
              onScan={() => {
                setBodyEntry({ mode: "scan", from: "calibration" });
                setActiveSection("bodyScanIntro");
                requestAnimationFrame(() => {
                  bodyHubScrollRef.current?.scrollTo({ y: 0, animated: false });
                });
              }}
            />
          ) : activeSection === "bodyScanIntro" ? (
            <BodyScanIntroSection
              footer={
                <SubsectionFooter
                  onBack={backToHub}
                  primaryLabel={t("profileHub.getStarted")}
                  onPrimary={() => void openScanCapture()}
                  primaryArrow
                  primaryVariant="accent"
                  primaryTestID="scan-intro-start"
                  hideBack
                />
              }
            />
          ) : activeSection === "howToMeasure" ? (
            <HowToMeasureSection
              footer={
                <SubsectionFooter
                  onBack={backToHub}
                  primaryLabel={t("profileHub.getStarted")}
                  onPrimary={() => setActiveSection("basicInfo")}
                  primaryArrow
                  primaryVariant="accent"
                  primaryTestID="howto-start"
                  hideBack
                />
              }
            />
          ) : activeSection === "basicInfo" ? (
            <BasicInfoSection
              initial={data.profile ?? {}}
              onSave={saveBasicInfo}
              renderFooter={({ label, onPress, saving: basicSaving }) => (
                <SubsectionFooter
                  onBack={backToHub}
                  primaryLabel={label}
                  onPrimary={onPress}
                  primaryDisabled={basicSaving}
                  primaryLoading={basicSaving}
                  primaryArrow
                  primaryVariant="accent"
                  primaryTestID="basic-next"
                  hideBack
                />
              )}
            />
          ) : activeSection === "upper" || activeSection === "lower" || activeSection === "circ" ? (
            <MeasureStep
              key={activeSection}
              step={activeSection}
              extras={wizExtras}
              setExtras={setWizExtras}
              footer={
                <SubsectionFooter
                  onBack={backToHub}
                  backLabel={t("common.back")}
                  primaryLabel={t("profileHub.next")}
                  onPrimary={() =>
                    void wizardNext(activeSection === "upper" ? "lower" : activeSection === "lower" ? "circ" : "review")
                  }
                  primaryVariant="accent"
                  primaryTestID={`wizard-next-${activeSection}`}
                />
              }
            />
          ) : activeSection === "review" ? (
            <ReviewMeasurements
              profile={data.profile ?? {}}
              extras={wizExtras}
              setExtras={setWizExtras}
              onGoToStep={(step) => setActiveSection(step)}
              onEditBasic={() => setActiveSection("basicInfo")}
              footer={
                <>
                  {wizError ? (
                    <Text style={{ color: "#FF8A8A", fontSize: 13, marginBottom: 10 }} testID="review-error">
                      {wizError}
                    </Text>
                  ) : null}
                  <SubsectionFooter
                    onBack={backToHub}
                    hideBack
                    primaryLabel={t("profileHub.confirm")}
                    onPrimary={() => void wizardNext("manualDone")}
                    primaryDisabled={wizSaving}
                    primaryLoading={wizSaving}
                    primaryVariant="accent"
                    primaryTestID="review-confirm"
                  />
                </>
              }
            />
          ) : activeSection === "manualDone" ? (
            <ManualComplete
              onScan={() => {
                setBodyEntry({ mode: "scan", from: "calibration" });
                setActiveSection("bodyScanIntro");
                requestAnimationFrame(() => {
                  bodyHubScrollRef.current?.scrollTo({ y: 0, animated: false });
                });
              }}
              onFinish={() => setActiveSection(null)}
            />
          ) : activeSection === "elite" ? (
            <EliteLabSection />
          ) : (
            <>
              <PrivacyDataSection />
              <SubsectionFooter onBack={backToHub} />
            </>
          )}
        </KeyboardAwareScrollView>
        <MainTabBarChrome activeTab="You" />
      </View>
    );
  }

  async function shareProfile() {
    try {
      await Share.share({
        message: `${data.user?.name || "Player"} - Xevo`,
      });
    } catch {
      /* dismissed */
    }
  }

  return (
    <View style={styles.screenRoot}>
      {profileChromeHeader}
      <KeyboardAwareScrollView
        style={{ flex: 1, width: "100%" }}
        contentContainerStyle={{
          paddingHorizontal: pageHorizontalPad,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={insets.bottom + 12}
      >
        <ProfileHubBack onPress={onClose} />
        <ProfileIdentityHeader
          avatarSource={profileImageSource(!loading ? profileImageUri : null)}
          name={data.user?.name || "Player"}
          email={data.user?.email}
          isPro={false}
          uploading={avatarSaving}
          onAvatarPress={() => void pickAndUploadAvatar()}
          onProPress={() => navigation.navigate("ProSubscription")}
        />

        <ProfileHubTabs value={hubTab} onChange={setHubTab} />

        {hubTab === "profile" ? (
          <View>
            <ProfileHubRow
              title={t("profileHub.personalInfo")}
              subtitle={t("profileHub.personalInfoSub")}
              iconImage={HUB_ICONS.personal}
              onPress={() => setActiveSection("personal")}
              testID={TEST_IDS.settingsSection("personal")}
            />
            <ProfileHubRow
              title={t("inviteExtra.playerAboutTitle")}
              subtitle={t("inviteExtra.playerAboutSub")}
              icon="document-text-outline"
              onPress={() => setActiveSection("playerAbout")}
              testID={TEST_IDS.settingsSection("playerAbout")}
            />
            <ProfileHubRow
              title={t("profileHub.bodyMeasurements")}
              subtitle={t("profileHub.bodyMeasurementsSub")}
              iconImage={HUB_ICONS.body}
              onPress={() => openBodyMeasurements()}
              testID={TEST_IDS.settingsSection("body")}
            />
            <ProfileHubRow
              title={t("profileHub.racketInfo")}
              subtitle={t("profileHub.racketInfoSub")}
              iconImage={HUB_ICONS.racket}
              onPress={() => setActiveSection("racket")}
              testID={TEST_IDS.settingsSection("racket")}
            />
            <ProfileHubRow
              title={t("profileHub.athleteCalibration")}
              subtitle={t("profileHub.athleteCalibrationSub")}
              iconImage={HUB_ICONS.calibration}
              onPress={() => setActiveSection("calibration")}
              testID={TEST_IDS.settingsSection("calibration")}
            />
            <ProfileHubRow
              title={t("profileHub.privacyData")}
              subtitle={t("profileHub.privacyDataSub")}
              iconImage={HUB_ICONS.privacy}
              onPress={() => setActiveSection("privacy")}
              testID={TEST_IDS.settingsSection("privacy")}
            />
            <ProfileHubRow
              title={t("profileSettingsUi.account")}
              subtitle={t("profileSettingsUi.accountSub")}
              iconImage={HUB_ICONS.account}
              onPress={() => setActiveSection("account")}
              testID={TEST_IDS.settingsSection("account")}
            />
          </View>
        ) : null}

        {hubTab === "stats" ? (
          <View>
            <View style={styles.badgeRow}>
              <View style={[styles.badgeFrame, { width: badgeShieldRowW, height: badgeShieldDisplayH + 12 }]}>
                <ShieldHeroRow
                  rowWidth={badgeShieldRowW}
                  coachName={data.user?.name || "Player"}
                  coachImageUri={!loading ? profileImageUri : null}
                  onSharePress={() => void shareProfile()}
                  shareAccessibilityLabel={t("profileSettingsUi.shareProfile")}
                  shareIconModule={SHARE_BUTTON_SVG}
                  shareIconSize={36}
                  shieldCardProps={{
                    variant: "profileSettings",
                    showName: false,
                    showScore: true,
                    scoreLabel: "Score",
                    scoreValue: String(overallPillarScore ?? 54),
                    showFlag: false,
                    showPillarScores: false,
                    topNameScale: 2.15,
                    brandLogoSource: XEVO_BLUE_WORDMARK,
                    // Reflect the live picker selection (before save) and the saved value (after save).
                    flagCode:
                      locationCountry?.code ??
                      findCountry(data.profile?.areaLocation ?? "")?.code ??
                      null,
                  }}
                />
                <TouchableOpacity
                  style={[
                    styles.badgeCameraCorner,
                    {
                      right: badgeCameraRightUnderShare,
                    },
                  ]}
                  onPress={pickAndUploadAvatar}
                  activeOpacity={0.88}
                  accessibilityLabel={t("profileSettingsUi.changeProfilePhoto")}
                >
                  <Ionicons name="camera-outline" size={18} color="#CFE0FF" />
                </TouchableOpacity>
              </View>
            </View>
            {avatarSaving ? (
              <Text allowFontScaling={false} style={styles.avatarSavingBelowBadge}>
                Uploading…
              </Text>
            ) : null}

            <View style={styles.quickInfoRow}>
              <TouchableOpacity
                style={styles.quickInfoItem}
                activeOpacity={0.7}
                onPress={() => {
                  commitPersonalFieldFocus("birthdate");
                  setActiveSection("personal");
                }}
                accessibilityRole="button"
                accessibilityLabel={shieldQuickBirthLabel ?? t("profileSettingsUi.dateNotSet")}
              >
                <LocalSvgAsset assetModule={BIRTHDAY_ICON_SVG} width={18} height={18} strokeColor="#86A7D2" />
                <View style={styles.quickInfoTextCol}>
                  <Text allowFontScaling={false} style={styles.quickInfoText} numberOfLines={1} ellipsizeMode="tail">
                    {shieldQuickBirthLabel ?? t("profileSettingsUi.dateNotSet")}
                  </Text>
                  <Text allowFontScaling={false} style={styles.quickInfoCaption} numberOfLines={1}>
                    {t("profileSettingsUi.dateOfBirth")}
                  </Text>
                </View>
              </TouchableOpacity>
              <View style={styles.quickInfoDivider} />
              <TouchableOpacity
                style={styles.quickInfoItem}
                activeOpacity={0.7}
                onPress={() => setActiveSection("location")}
                accessibilityRole="button"
                accessibilityLabel={shieldQuickLocationLabel ?? t("profileSettingsUi.locationNotSet")}
              >
                <LocalSvgAsset assetModule={LOCATION_PIN_ICON_SVG} width={18} height={18} strokeColor="#86A7D2" />
                <View style={styles.quickInfoTextCol}>
                  <Text allowFontScaling={false} style={styles.quickInfoText} numberOfLines={1} ellipsizeMode="tail">
                    {shieldQuickLocationLabel ?? t("profileSettingsUi.locationNotSet")}
                  </Text>
                  <Text allowFontScaling={false} style={styles.quickInfoCaption} numberOfLines={1}>
                    {t("profileSettingsUi.location")}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            <ProfileHubRow
              title={t("profileHub.eliteLab")}
              subtitle={t("profileHub.eliteLabSub")}
              icon="diamond-outline"
              onPress={() => setActiveSection("elite")}
              testID={TEST_IDS.settingsSection("elite")}
            />
            <ProfileHubRow
              title={t("profileHub.fullProgress")}
              subtitle={t("profileHub.fullProgressSub")}
              icon="stats-chart-outline"
              onPress={() => navigation.navigate("Main", { screen: "Progress" } as never)}
            />
          </View>
        ) : null}

        {hubTab === "achievements" ? (
          <View>
            <ProfileHubRow
              title={t("profileHub.allAchievements")}
              subtitle={t("profileHub.allAchievementsSub")}
              icon="ribbon-outline"
              onPress={() =>
                navigation.navigate("Main", {
                  screen: "Progress",
                  params: { screen: "AllAchievements" },
                } as never)
              }
            />
            <ProfileHubRow
              title={t("profileHub.dailyQuest")}
              subtitle={t("profileHub.dailyQuestSub")}
              icon="flame-outline"
              onPress={() =>
                navigation.navigate("Main", {
                  screen: "Progress",
                  params: { screen: "DailyQuest" },
                } as never)
              }
            />
          </View>
        ) : null}

        {hubTab === "settings" ? (
          <View>
            <ProfileHubRow
              title={t("profileSettingsUi.location")}
              subtitle={t("profileSettingsUi.locationSub")}
              iconModule={MENU_SVG.location}
              onPress={() => setActiveSection("location")}
              testID={TEST_IDS.settingsSection("location")}
            />
            <ProfileHubRow
              title={t("profileSettingsUi.gameSettings")}
              subtitle={t("profileSettingsUi.gameSettingsSub")}
              iconModule={MENU_SVG.game}
              onPress={openGameSettings}
              testID={TEST_IDS.settingsSection("game")}
            />
            <ProfileHubRow
              title={t("profileSettingsUi.about")}
              subtitle={
                aboutOpen
                  ? t("profileSettingsUi.appVersion", { version: APP_VERSION })
                  : t("profileSettingsUi.aboutSub")
              }
              icon="information-circle-outline"
              onPress={() => setAboutOpen((v) => !v)}
            />
            <ProfileHubRow
              title="Admin"
              subtitle={t("profileSettingsUi.adminSub")}
              icon="key-outline"
              onPress={() => navigation.navigate("AdminHub")}
            />
            <TouchableOpacity
              style={styles.logoutRow}
              activeOpacity={0.82}
              onPress={() => setLogoutModalVisible(true)}
              accessibilityRole="button"
            >
              <View style={styles.menuRowLeft}>
                <Ionicons name="log-out-outline" size={22} color="#FF6B5E" style={styles.logoutIcon} />
                <Text allowFontScaling={false} style={styles.logoutText}>
                  {t("profileSettingsUi.signOut")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#FF6B5E" />
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      <LogoutConfirmModal
        visible={logoutModalVisible}
        onCancel={() => setLogoutModalVisible(false)}
        onConfirm={() => {
          setLogoutModalVisible(false);
          void signOutAndClearProfileCache().catch(() => null);
        }}
      />
      <MainTabBarChrome activeTab="You" />
    </View>
  );
}

function getStyles(theme: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.backgroundColor,
      paddingHorizontal: 24,
      paddingTop: 20,
    },
    screenRoot: {
      flex: 1,
      backgroundColor: theme.backgroundColor,
    },
    profileEditHeaderRow: {
      marginBottom: 14,
      gap: 4,
    },
    profileEditSubtitle: {
      color: "#86A7D2",
      fontFamily: theme.regularFont,
      fontSize: 13,
    },
    aboutInput: {
      marginTop: 14,
      minHeight: 140,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "rgba(0, 102, 255, 0.45)",
      backgroundColor: "rgba(0, 10, 30, 0.55)",
      color: "#FFFFFF",
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontFamily: theme.regularFont,
      fontSize: 15,
      lineHeight: 22,
    },
    aboutCount: {
      marginTop: 8,
      alignSelf: "flex-end",
      color: "#86A7D2",
      fontFamily: theme.regularFont,
      fontSize: 12,
    },
    aboutSaveBtn: {
      marginTop: 18,
      height: 48,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#00BBFF",
    },
    aboutSaveText: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 16,
    },
    profileEditTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      minWidth: 0,
      gap: 6,
    },
    profileEditTitleInline: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 18,
      letterSpacing: 0.2,
      flexShrink: 1,
    },
    badgeRow: {
      width: "100%",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 14,
    },
    badgeFrame: {
      width: 232,
      height: 302,
      position: "relative",
      alignItems: "center",
      justifyContent: "center",
    },
    badgeCameraCorner: {
      position: "absolute",
      bottom: 18,
      right: -20,
      width: PROFILE_SETTINGS_CAMERA_BTN_PX,
      height: PROFILE_SETTINGS_CAMERA_BTN_PX,
      borderRadius: PROFILE_SETTINGS_CAMERA_BTN_PX / 2,
      backgroundColor: "rgba(4, 22, 65, 0.92)",
      borderWidth: 1,
      borderColor: "rgba(143, 184, 255, 0.7)",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 20,
    },
    avatarSavingBelowBadge: {
      textAlign: "center",
      color: "#9CC2FF",
      fontFamily: theme.semiBoldFont,
      fontSize: 12,
      marginBottom: 8,
    },
    quickInfoRow: {
      flexDirection: "row",
      alignItems: "center",
      width: "100%",
      marginTop: 6,
      marginBottom: 16,
      paddingVertical: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: "rgba(47, 107, 255, 0.35)",
      backgroundColor: "rgba(4, 22, 65, 0.6)",
    },
    quickInfoItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingHorizontal: 10,
      minWidth: 0,
    },
    quickInfoTextCol: { flexShrink: 1, minWidth: 0 },
    quickInfoText: {
      color: "#FFFFFF",
      fontFamily: theme.mediumFont,
      fontSize: 13,
    },
    quickInfoCaption: {
      color: "#86A7D2",
      fontFamily: theme.regularFont,
      fontSize: 11,
      marginTop: 1,
    },
    quickInfoDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: "rgba(134, 167, 210, 0.3)",
    },
    menuRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 12,
      paddingHorizontal: 16,
    },
    menuRowDivided: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(134, 167, 210, 0.25)",
    },
    menuRowText: { flex: 1, minWidth: 0 },
    menuRowSubtitle: {
      color: "#86A7D2",
      fontFamily: theme.regularFont,
      fontSize: 12,
      marginTop: 2,
    },
    logoutRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 14,
      paddingVertical: 16,
      paddingHorizontal: 16,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: "rgba(255, 107, 94, 0.65)",
      backgroundColor: "rgba(255, 107, 94, 0.08)",
    },
    logoutIcon: { width: 28, textAlign: "center" },
    logoutText: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 16,
    },
    menuRowLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      flex: 1,
      minWidth: 0,
    },
    menuIconSlot: {
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
    },
    menuRowTitle: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
    },
    subsectionScrollContent: { paddingBottom: 24 },
    subsectionFooterRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: 10,
      marginTop: 14,
    },
    subsectionPrimaryButton: { flex: 1 },
    /** Equal Back / Next halves — same width and height. */
    subsectionHalf: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, height: 60 },
    subsectionHalfFill: { alignSelf: "stretch", flex: 1, height: 60, maxHeight: 60 },
    subsectionFooterSpacer: { flex: 1, minHeight: 54 },
    resetLink: {
      marginTop: 4,
      fontSize: 13,
      fontFamily: theme.mediumFont,
      color: "#18C0FF",
    },
    editCard: {
      width: "100%",
      gap: 12,
      marginTop: 4,
    },
    inputLabel: { color: "rgba(255,255,255,0.8)", fontFamily: theme.mediumFont, marginBottom: 4, fontSize: 12 },
    input: {
      minHeight: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      color: "#fff",
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontFamily: theme.regularFont,
      fontSize: 15,
      marginBottom: 2,
    },
    countryModalOverlay: {
      flex: 1,
      backgroundColor: "rgba(1, 7, 25, 0.78)",
      justifyContent: "center",
      paddingHorizontal: 18,
    },
    countryModalCard: {
      backgroundColor: PERSONAL_FIELD_BG,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PERSONAL_FIELD_BORDER_FOCUS,
      paddingTop: 12,
      paddingBottom: 8,
      overflow: "hidden",
    },
    countryModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingBottom: 10,
    },
    countryModalTitle: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 17,
    },
    countryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 12,
    },
    countryRowActive: {
      backgroundColor: "rgba(0, 184, 255, 0.08)",
    },
    countryRowText: {
      flex: 1,
      color: "#FFFFFF",
      fontFamily: theme.regularFont,
      fontSize: 17,
    },
    countryRowTextActive: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
    },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
    chip: {
      width: "48.5%",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      paddingHorizontal: 12,
      paddingVertical: 10,
      alignItems: "center",
    },
    chipActive: { backgroundColor: "#fff", borderColor: "#fff" },
    chipText: { fontFamily: theme.mediumFont, color: "#79AFFF", fontSize: 12 },
    chipTextActive: { color: "#062063" },
    row: { flexDirection: "row", gap: 10 },
    choicePill: {
      flex: 1,
      minHeight: 44,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 10,
    },
    choicePillActive: { backgroundColor: "#fff", borderColor: "#fff" },
    choiceText: { fontFamily: theme.mediumFont, fontSize: 13, color: "#73A8FF" },
    choiceTextActive: { color: "#062063" },
    levelOption: {
      minHeight: 44,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    levelOptionActive: { backgroundColor: "#fff", borderColor: "#fff" },
    levelText: { fontFamily: theme.mediumFont, color: "#79AFFF", fontSize: 13 },
    levelTextActive: { color: "#062063" },
    rankLogoWrap: {
      marginTop: 2,
      marginBottom: 2,
      minHeight: 78,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      paddingVertical: 8,
    },
    rankLogoFallback: {
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      letterSpacing: 1.6,
      fontSize: 18,
    },
    detailPageHeading: {
      alignSelf: "flex-start",
      width: "100%",
      color: "#fff",
      fontFamily: theme.semiBoldFont,
      fontSize: 22,
      marginTop: 0,
      marginBottom: 12,
    },
    readOnlyField: {
      minHeight: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: PROFILE_FIELD_BORDER,
      backgroundColor: PROFILE_FIELD_BG,
      justifyContent: "center",
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    readOnlyText: { color: "#D7E7FF", fontFamily: theme.regularFont, fontSize: 15 },
    hintText: { color: "rgba(255,255,255,0.72)", fontFamily: theme.regularFont, fontSize: 12 },
    personalHeroRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      marginBottom: 22,
      marginTop: 4,
    },
    personalHeroAvatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: "rgba(255,255,255,0.06)",
    },
    personalHeroAvatarPlaceholder: {
      alignItems: "center",
      justifyContent: "center",
    },
    personalHeroName: {
      flex: 1,
      color: "#FFFFFF",
      fontFamily: theme.semiBoldFont,
      fontSize: 20,
      letterSpacing: 0.2,
    },
    gameCard: {
      borderRadius: UI.radiusCard,
      backgroundColor: UI.cardBg,
      ...CARD_GLOW,
      paddingHorizontal: 16,
      paddingVertical: 20,
      gap: 14,
      marginBottom: 12,
    },
    gameCardTitle: {
      fontFamily: theme.mediumFont,
      fontSize: 20,
      color: UI.text,
      textAlign: "center",
    },
    gameErrorText: {
      color: UI.error,
      fontFamily: theme.regularFont,
      fontSize: 14,
      lineHeight: 19,
      marginTop: 4,
      marginBottom: 4,
    },
    gameSavedNotice: {
      color: PERSONAL_LABEL_COLOR,
      fontFamily: theme.regularFont,
      fontSize: 14,
      marginBottom: 10,
    },
    personalFieldBox: {
      width: "100%",
      borderRadius: 16,
      backgroundColor: PERSONAL_FIELD_BG,
      borderWidth: 1,
      borderColor: "transparent",
      paddingHorizontal: 12,
      paddingVertical: 5,
      marginBottom: 6,
      height: 60,
      flexDirection: "column",
      justifyContent: "flex-start",
    },
    personalFieldBoxSelected: {
      borderColor: PERSONAL_FIELD_BORDER_FOCUS,
    },
    personalFieldBody: {
      flex: 1,
      width: "100%",
      minHeight: 0,
      justifyContent: "center",
    },
    personalFieldLabel: {
      color: PERSONAL_LABEL_COLOR,
      fontFamily: theme.mediumFont,
      fontSize: 12,
      lineHeight: 14,
      marginBottom: 2,
    },
    personalFieldInput: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont,
      fontSize: 17,
      padding: 0,
      margin: 0,
      height: 22,
    },
    personalUsernameRow: {
      flexDirection: "row",
      alignItems: "center",
      height: 22,
    },
    /** Password rows only: 26px icon + 22px input, vertically centered together (no clipping). */
    personalPasswordValueRow: {
      flexDirection: "row",
      alignItems: "center",
      height: PASSWORD_VISIBILITY_ICON_PX,
    },
    personalUsernameAt: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont,
      fontSize: 17,
      marginRight: 2,
    },
    personalUsernameInput: {
      flex: 1,
    },
    personalBirthRow: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
    },
    personalBirthSectionLabel: {
      color: PERSONAL_LABEL_COLOR,
      fontFamily: theme.mediumFont,
      fontSize: 12,
      lineHeight: 14,
      marginTop: 3,
    },
    personalBirthValueRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 4,
      paddingTop: 3,
    },
    personalBirthCol: {
      alignItems: "center",
    },
    personalBirthMiniLabel: {
      color: "#86A7D2",
      fontFamily: theme.mediumFont,
      fontSize: 12,
      lineHeight: 14,
      marginBottom: 2,
    },
    personalBirthInput: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont,
      fontSize: 17,
      textAlign: "center",
      width: 40,
      height: 22,
      paddingVertical: 0,
      paddingHorizontal: 2,
    },
    personalBirthYearInput: {
      width: 52,
    },
    personalBirthSlash: {
      color: "rgba(200, 220, 255, 0.55)",
      fontSize: 17,
      lineHeight: 22,
      fontFamily: theme.regularFont,
    },
    personalGenderValueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginTop: 0,
      height: 22,
    },
    personalGenderValueText: {
      flex: 1,
      color: "#FFFFFF",
      fontFamily: theme.regularFont,
      fontSize: 17,
      minWidth: 0,
    },
    /** Optical vertical center for chevron in gender row only. */
    personalGenderChevronSlot: {
      justifyContent: "center",
      alignItems: "center",
      transform: [{ translateY: -7 }],
    },
    personalPasswordIconSlot: {
      width: 36,
      height: PASSWORD_VISIBILITY_ICON_PX,
      alignItems: "center",
      justifyContent: "center",
      /** Optical nudge only — does not shift the TextInput or row layout. */
      transform: [{ translateY: -7 }],
    },
  });
}
