import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  View,
  StyleSheet,
  Text,
  TouchableOpacity,
  ScrollView,
  Share,
  Image,
  Modal,
  useWindowDimensions,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { ThemeContext } from "../context";
import { useSessionData } from "../context/SessionDataContext";
import { authClient } from "../lib/auth-client";
import { Header } from "../components/Header";
import { MainTabBarChrome } from "../components/MainTabBarChrome";
import { LocalSvgAsset } from "../components/LocalSvgAsset";
import { CARD_GLOW, UI } from "../components/ui";
import { useTranslation } from "react-i18next";
import { getCoachDetail, resolveCoachDetail } from "../lib/coach-detail-data";
import { getMainStackNavigation } from "../lib/mainStackNavigation";
import {
  fetchCoachProfileReviews,
  formatReviewWhen,
} from "../lib/coachProfileReviewsApi";
import type { PublicReviewPreview } from "../components/CoachPublicProfileContent";
import {
  fetchPlayerOverallScore,
  fetchPublicPlayerProfile,
} from "../lib/leaderboardPlayerApi";
import { resolveUploadUrl } from "../lib/mediaUrl";
import {
  coachGalleryDisplayUri,
  fetchCoachGalleryPhotos,
  type CoachGalleryPhoto,
} from "../lib/coachGalleryApi";
import {
  fetchCoachProfileSections,
  type CoachProfileSection,
} from "../lib/coachProfileSectionsApi";
import type { MainStackParamList, YouTabStackParamList } from "../navigation/types";
import { TEST_IDS } from "../lib/testIds";
import {
  fetchFollowState,
  fetchMyFollows,
  followTarget,
  unfollowTarget,
  type FollowState,
  subscribeFollowChanges,
} from "../lib/followsApi";
import {
  saveCoachSpecialties,
  sortSpecialties,
  specialtyI18nKey,
  type CoachSpecialtyKey,
} from "../lib/coachSpecialties";
import {
  certificationDisplayLabel,
  experienceI18nKey,
  isCoachExperienceKey,
  type CoachExperienceKey,
} from "../lib/coachCreateProfileCatalog";
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
  type CoachCreateProfileDraft,
} from "../lib/coachCreateProfileDraft";
import { DEFAULT_PROFILE_PICTURE } from "../lib/defaultProfilePicture";
import {
  CoachProfileEditSheet,
  type CoachProfileEditSection,
  type CoachProfileEditValues,
} from "../components/CoachProfileEditSheet";
import { CoachPublicProfileContent } from "../components/CoachPublicProfileContent";
import {
  CoachReviewStarsRow,
  formatCoachRatingLabel,
} from "../components/CoachReviewStars";
import { formatCount } from "../lib/formatCount";
import { showAlert } from "../lib/showAlert";

const SHARE_ICON_SVG = require("../../assets/coachs/shareicon.svg");
const ICON_LOCATION = require("../../assets/coachs/create-profile/icon-location.png");
const ICON_ABOUT = require("../../assets/coachs/create-profile/icon-review-basic.png");
const ICON_EXPERIENCE = require("../../assets/coachs/create-profile/icon-experience.png");
const ICON_SPECIALTIES = require("../../assets/coachs/create-profile/icon-specialties.png");
const ICON_CERTS = require("../../assets/coachs/create-profile/icon-certifications.png");
const ICON_MEDIA = require("../../assets/coachs/create-profile/icon-photos-videos.png");

const PRO_PILL_COLORS = ["#00BBFF", "#003CFF", "#0022FF"] as const;
const PRO_PILL_LOCS = [0.0907, 0.7715, 0.9093] as const;
const YOU_AVATAR_SIZE = 96;

/** Compact “Years Exp.” value for the You-tab stats strip. */
function experienceShortLabel(key: string | null | undefined): string {
  switch (key) {
    case "under_1":
      return "<1";
    case "1_2":
      return "1–2";
    case "3_5":
      return "3–5";
    case "6_10":
      return "6–10";
    case "10_12":
      return "10–12";
    case "12_plus":
      return "12+";
    case "15_plus":
      return "15+";
    default:
      return "—";
  }
}

const SHARE_ICON_SIZE = 28;

type GalleryItem = {
  key: string;
  uri: string;
};

type LiveCoachProfile = {
  name?: string;
  headline?: string;
  birthDisplay?: string | null;
  areaLocation?: string | null;
  imageUri?: string | null;
  score?: number | null;
  coachExperienceKey?: string | null;
};
const ACCENT = "#00B8FF";

type CoachDetailRoute = RouteProp<MainStackParamList, "CoachDetail">;
type CoachDetailNav = NativeStackNavigationProp<MainStackParamList>;
type YouTabNav = NativeStackNavigationProp<YouTabStackParamList>;

function photosToGalleryItems(photos: CoachGalleryPhoto[]): GalleryItem[] {
  return photos
    .map((p) => {
      const uri = coachGalleryDisplayUri(p.imageUrl);
      if (!uri) return null;
      return { key: p.id, uri };
    })
    .filter((item): item is GalleryItem => item != null);
}

export type CoachDetailViewProps = {
  coachId: string;
  coachName?: string | null;
  coachImageUri?: string | null;
  /**
   * Coach You tab: same body as stack CoachDetail, but no stack Header / back / tab chrome
   * (main tabs already provide those).
   */
  embeddedInYouTab?: boolean;
};

export function CoachDetailView({
  coachId,
  coachName,
  coachImageUri = null,
  embeddedInYouTab = false,
}: CoachDetailViewProps) {
  const navigation = useNavigation<CoachDetailNav>();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { theme } = useContext(ThemeContext);
  const { t, i18n } = useTranslation();
  const { profileImageUri, invalidate } = useSessionData();
  const { data: session } = authClient.useSession();
  const myUserId = typeof session?.user?.id === "string" ? session.user.id : null;
  const isOwnCoachProfile = !!myUserId && myUserId === coachId;
  const styles = useMemo(() => getStyles(theme), [theme]);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const coach = useMemo(
    () => resolveCoachDetail(coachId, coachName),
    [coachId, coachName]
  );
  /** Known sample coaches (invite flow) keep their static location; live coaches don't. */
  const isSampleCoach = useMemo(() => getCoachDetail(coachId) != null, [coachId]);
  const horizontalPad = Math.max(16, insets.left, insets.right);
  const publicContentWidth = winW - horizontalPad * 2;

  // Live coach profile (name, headline, birth date, location) + overall score.
  const [live, setLive] = useState<LiveCoachProfile | null>(null);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [profileSections, setProfileSections] = useState<CoachProfileSection[]>([]);
  const followPending = React.useRef(false);
  const [followState, setFollowState] = useState<FollowState | null>(null);
  const [specialties, setSpecialties] = useState<CoachSpecialtyKey[]>([]);
  /** Local create-profile draft — drives the You-tab Figma layout until BE persists it. */
  const [createDraft, setCreateDraft] = useState<CoachCreateProfileDraft | null>(null);
  const [followingCount, setFollowingCount] = useState(0);
  const [editSection, setEditSection] = useState<CoachProfileEditSection | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [latestReview, setLatestReview] = useState<PublicReviewPreview | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [profile, overall] = await Promise.all([
        fetchPublicPlayerProfile(coachId),
        fetchPlayerOverallScore(coachId),
      ]);
      if (cancelled) return;
      if (profile) {
        setLive({
          name: profile.user.name,
          headline: profile.profile.headline,
          birthDisplay: profile.profile.birthDisplay,
          areaLocation: profile.profile.areaLocation,
          imageUri: resolveUploadUrl(profile.user.image),
          score: overall,
          coachExperienceKey: profile.profile.coachExperienceKey ?? null,
        });
      } else {
        setLive({ score: overall });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [coachId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const photos = await fetchCoachGalleryPhotos(coachId);
      if (cancelled) return;
      setGalleryItems(photosToGalleryItems(photos));
    })();
    return () => {
      cancelled = true;
    };
  }, [coachId]);

  useFocusEffect(
    useCallback(() => {
      const refreshFollowCounts = () => {
        void fetchFollowState("coach", coachId).then((state) => {
          if (state) setFollowState(state);
        });
        if (embeddedInYouTab) {
          void fetchMyFollows().then((mine) => {
            setFollowingCount(mine.coaches.length + mine.countries.length);
          });
        }
      };
      refreshFollowCounts();
      const timer = setInterval(refreshFollowCounts, 4000);
      const unsubscribe = subscribeFollowChanges(refreshFollowCounts);
      return () => {
        clearInterval(timer);
        unsubscribe();
      };
    }, [coachId, embeddedInYouTab])
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        const sections = await fetchCoachProfileSections(coachId);
        if (!cancelled) setProfileSections(sections);
      })();
      // Follow state, follower count and specialties refresh on focus, so a save on the
      // Specialties edit screen shows when the coach comes back.
      void fetchFollowState("coach", coachId).then((state) => {
        if (!cancelled && state) setFollowState(state);
      });
      void fetchPublicPlayerProfile(coachId).then((profile) => {
        if (!cancelled && profile) setSpecialties(sortSpecialties(profile.profile.coachSpecialties));
      });
      void fetchCoachProfileReviews(coachId)
        .then((reviews) => {
          if (cancelled) return;
          setReviewCount(reviews.reviewCount);
          setAverageRating(reviews.reviewCount > 0 ? reviews.averageRating : null);
          const first = reviews.reviews[0];
          setLatestReview(
            first
              ? {
                  authorName: first.authorName,
                  authorImageUri: first.authorImageUri,
                  whenLabel: formatReviewWhen(first.createdAt, i18n.language),
                  body: first.body,
                  stars: first.stars,
                }
              : null
          );
        })
        .catch(() => {
          if (cancelled) return;
          setReviewCount(0);
          setAverageRating(null);
          setLatestReview(null);
        });
      // Create-profile still lives in AsyncStorage until publish hits the API —
      // load it for You-tab and for the coach viewing their own public page.
      if (embeddedInYouTab || isOwnCoachProfile) {
        void loadCoachCreateProfileDraft().then((draft) => {
          if (!cancelled) setCreateDraft(draft);
        });
      }
      if (embeddedInYouTab) {
        void fetchMyFollows().then((mine) => {
          if (!cancelled) setFollowingCount(mine.coaches.length + mine.countries.length);
        });
      }
      return () => {
        cancelled = true;
      };
    }, [coachId, embeddedInYouTab, isOwnCoachProfile, i18n.language])
  );

  const useDraftOverlay = embeddedInYouTab || isOwnCoachProfile;

  const draftName = createDraft?.basic?.fullName?.trim() || "";
  const draftLocation = createDraft?.basic?.areaLocation?.trim() || "";
  const draftAvatar = createDraft?.basic?.avatarUri?.trim() || null;
  const draftAbout = createDraft?.about?.about?.trim() || "";
  const draftExperienceKey = isCoachExperienceKey(createDraft?.about?.experience)
    ? (createDraft!.about!.experience as CoachExperienceKey)
    : null;
  const draftSpecialtyKeys = sortSpecialties(createDraft?.about?.specialties ?? specialties);
  const draftCertValues = (createDraft?.about?.certifications ?? []).filter(
    (c): c is string => typeof c === "string" && c.trim().length > 0,
  );
  const draftAvailableOnline = createDraft?.basic?.availableOnline ?? true;

  const displayName =
    (useDraftOverlay && draftName) ||
    live?.name?.trim() ||
    coach?.displayName ||
    coachName?.trim() ||
    "";
  const displayLegalName = live?.name?.trim() || coach?.fullLegalName || displayName;
  // The public headline is a player's level; a coach's page uses the coach headline instead.
  const displayHeadline = embeddedInYouTab
    ? t("coachCreateProfile.reviewRole")
    : isSampleCoach
      ? coach?.headline ?? ""
      : "";
  const displayLocationRaw =
    (useDraftOverlay && draftLocation) ||
    live?.areaLocation?.trim() ||
    (isSampleCoach ? coach?.locationDisplay ?? "" : "");
  const displayLocation =
    displayLocationRaw ||
    (embeddedInYouTab ? t("coachProfile.demoLocation") : "");
  const displayImage =
    (useDraftOverlay && draftAvatar) ||
    coachImageUri ||
    live?.imageUri ||
    (useDraftOverlay ? profileImageUri : null) ||
    null;
  const displayScore = live?.score ?? null;
  const yearsExpShort =
    draftExperienceKey != null
      ? experienceShortLabel(draftExperienceKey)
      : live?.coachExperienceKey
        ? experienceShortLabel(live.coachExperienceKey)
        : embeddedInYouTab
          ? "12+"
          : experienceShortLabel(null);
  const followerCount = followState?.followerCount ?? 0;
  const coachFollowingCount = followState?.followingCount;
  const aboutBody =
    draftAbout || (embeddedInYouTab ? t("coachProfile.demoAbout") : "");
  const experienceBody = draftExperienceKey
    ? t(experienceI18nKey(draftExperienceKey))
    : embeddedInYouTab
      ? t("coachProfile.demoExperience")
      : t("coachProfile.tileEmpty");
  const specialtiesBody =
    draftSpecialtyKeys.length > 0
      ? draftSpecialtyKeys.map((k) => t(specialtyI18nKey(k))).join(", ")
      : embeddedInYouTab
        ? t("coachProfile.demoSpecialties")
        : t("coachProfile.tileEmpty");
  const certificationsBody =
    draftCertValues.length > 0
      ? draftCertValues.map((k) => certificationDisplayLabel(k, t)).join("\n")
      : embeddedInYouTab
        ? t("coachProfile.demoCertifications")
        : t("coachProfile.tileEmpty");
  const locationModeLabel = draftAvailableOnline
    ? t("coachProfile.locationInPersonOnline")
    : t("coachProfile.locationInPerson");
  const mediaNavItems = useMemo(() => {
    const fromDraft: {
      id: string;
      kind: "video" | "photo";
      uri: string;
      thumbUri?: string | null;
      durationSec?: number | null;
    }[] = [];
    let i = 0;
    for (const v of createDraft?.media?.videos ?? []) {
      if (!v.uri) continue;
      fromDraft.push({
        id: `dv-${i++}`,
        kind: "video",
        uri: v.uri,
        thumbUri: v.thumbUri,
        durationSec: v.durationSec,
      });
    }
    for (const p of createDraft?.media?.photos ?? []) {
      if (!p.uri) continue;
      fromDraft.push({
        id: `dp-${i++}`,
        kind: "photo",
        uri: p.uri,
        thumbUri: p.thumbUri,
        durationSec: null,
      });
    }
    for (const g of galleryItems) {
      if (fromDraft.some((x) => x.uri === g.uri)) continue;
      fromDraft.push({
        id: g.key,
        kind: "photo",
        uri: g.uri,
        thumbUri: g.uri,
        durationSec: null,
      });
    }
    return fromDraft;
  }, [createDraft?.media?.photos, createDraft?.media?.videos, galleryItems]);

  const onOpenMessage = useCallback(() => {
    const params = {
      peerUserId: coachId,
      peerName: displayName,
      peerLocation: displayLocation,
      actualScore: displayScore ?? 0,
      lastScore: 0,
      peerImageUri: displayImage,
      peerRole: "coach" as const,
    };
    const stack = getMainStackNavigation(navigation);
    if (stack) {
      stack.navigate("CoachStudentChat", params);
      return;
    }
    navigation.navigate("CoachStudentChat", params);
  }, [navigation, coachId, displayName, displayLocation, displayScore, displayImage]);

  /** No in-app coaching request exists yet; send the coach a note through the share sheet. */
  const onAskToCoach = useCallback(async () => {
    try {
      await Share.share({ message: t("coachProfile.askMessage", { name: displayName }) });
    } catch {
      /* dismissed */
    }
  }, [t, displayName]);

  const onOpenReviews = useCallback(() => {
    const params = {
      coachId,
      coachName: displayName,
      coachImageUri: displayImage,
      averageRating,
      reviewCount,
    };
    const stack = getMainStackNavigation(navigation);
    if (stack) {
      stack.navigate("CoachReviews", params);
      return;
    }
    navigation.navigate("CoachReviews", params);
  }, [navigation, coachId, displayName, displayImage, averageRating, reviewCount]);

  const onToggleFollow = useCallback(async () => {
    if (isOwnCoachProfile || followPending.current) return;
    followPending.current = true;
    const prev = followState;
    const nextFollowing = !(prev?.following ?? false);
    setFollowState({
      following: nextFollowing,
      followerCount: Math.max(0, (prev?.followerCount ?? 0) + (nextFollowing ? 1 : -1)),
      followingCount: prev?.followingCount,
    });
    try {
      const state = nextFollowing
        ? await followTarget("coach", coachId)
        : await unfollowTarget("coach", coachId);
      setFollowState(state);
    } catch (e) {
      setFollowState(prev);
      const detail = e instanceof Error && e.message.trim() ? e.message.trim() : null;
      showAlert(t("follow.errorTitle"), detail || t("follow.errorBody"));
    } finally {
      followPending.current = false;
    }
  }, [coachId, followState, isOwnCoachProfile, t]);

  const editInitial = useMemo<CoachProfileEditValues>(
    () => ({
      about: draftAbout || t("coachProfile.demoAbout"),
      experience: draftExperienceKey,
      specialties: draftSpecialtyKeys.length > 0 ? draftSpecialtyKeys : specialties,
      certifications: draftCertValues,
      location: displayLocationRaw || t("coachProfile.demoLocation"),
      availableOnline: draftAvailableOnline,
    }),
    [
      draftAbout,
      draftAvailableOnline,
      draftCertValues,
      draftExperienceKey,
      draftSpecialtyKeys,
      displayLocationRaw,
      specialties,
      t,
    ],
  );

  const onSaveEditSection = useCallback(
    async (section: CoachProfileEditSection, values: CoachProfileEditValues) => {
      if (section === "about") {
        await saveCoachCreateProfileDraft({ about: { about: values.about } });
      } else if (section === "experience") {
        await saveCoachCreateProfileDraft({ about: { experience: values.experience } });
      } else if (section === "specialties") {
        await saveCoachCreateProfileDraft({ about: { specialties: values.specialties } });
        try {
          await saveCoachSpecialties(values.specialties);
        } catch {
          /* draft still updated locally */
        }
        setSpecialties(values.specialties);
      } else if (section === "certifications") {
        await saveCoachCreateProfileDraft({ about: { certifications: values.certifications } });
      } else if (section === "location") {
        await saveCoachCreateProfileDraft({
          basic: {
            areaLocation: values.location,
            availableOnline: values.availableOnline,
          },
        });
      }
      const draft = await loadCoachCreateProfileDraft();
      setCreateDraft(draft);
    },
    [],
  );

  const onOpenPhotosVideos = useCallback(() => {
    (navigation as unknown as YouTabNav).navigate("CoachYouMedia", {
      name: displayName || undefined,
      location: displayLocation || undefined,
      imageUri: displayImage,
      items: mediaNavItems.length > 0 ? mediaNavItems : undefined,
    });
  }, [navigation, displayName, displayLocation, displayImage, mediaNavItems]);

  const onChangeAvatar = useCallback(async () => {
    if (avatarUploading) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") {
      Alert.alert(
        t("coachCreateProfile.photoPermissionTitle"),
        t("coachCreateProfile.photoPermissionBody"),
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.9,
      aspect: [1, 1],
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const uri = result.assets[0].uri;
    setAvatarUploading(true);
    setCreateDraft((prev) => ({
      ...(prev ?? { updatedAt: new Date().toISOString() }),
      basic: { ...(prev?.basic ?? {}), avatarUri: uri },
      updatedAt: new Date().toISOString(),
    }));
    try {
      await saveCoachCreateProfileDraft({ basic: { avatarUri: uri } });
      const form = new FormData();
      if (Platform.OS === "web") {
        const r = await fetch(uri);
        const blob = await r.blob();
        form.append("avatar", new File([blob], "avatar.jpg", { type: blob.type || "image/jpeg" }));
      } else {
        form.append("avatar", { uri, name: "avatar.jpg", type: "image/jpeg" } as never);
      }
      await authClient.$fetch("/profile/avatar", { method: "POST", body: form });
      invalidate();
    } catch {
      showAlert(t("coachCreateProfile.photoPermissionTitle"), t("technique.uploadFailedTryAgain"));
    } finally {
      setAvatarUploading(false);
    }
  }, [avatarUploading, invalidate, t]);

  if (!coach) {
    if (embeddedInYouTab) {
      return (
        <View style={[styles.fallback, { paddingHorizontal: horizontalPad, flex: 1 }]}>
          <Text style={styles.fallbackText}>Coach profile unavailable</Text>
        </View>
      );
    }
    return (
      <View style={styles.root}>
        <Header
          flatOverlay
          onBackPress={() => navigation.goBack()}
          onProPress={() => navigation.navigate("ProSubscription")}
          onSettingsPress={() => navigation.navigate("ProfileSettings")}
          onNotificationsPress={() => navigation.navigate("Notifications")}
        />
        <View style={[styles.fallback, { paddingHorizontal: horizontalPad }]}>
          <Text style={styles.fallbackText}>Coach not found</Text>
        </View>
        <MainTabBarChrome />
      </View>
    );
  }

  const detail = coach;

  async function onShare() {
    try {
      await Share.share({
        message: displayLocation ? `${displayLegalName}\n${displayLocation}` : displayLegalName,
      });
    } catch {
      /* dismissed */
    }
  }

  const body = (
    <ScrollView
      key={detail.id}
      style={styles.scroll}
      contentContainerStyle={[
        styles.scrollInner,
        { paddingHorizontal: horizontalPad },
        embeddedInYouTab ? { paddingBottom: 28 } : null,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
    >
      <View style={[styles.topActionRow, embeddedInYouTab && styles.topActionRowEmbedded]}>
        {embeddedInYouTab ? (
          <View style={styles.topActionSpacer} />
        ) : (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            activeOpacity={0.85}
            style={styles.backRow}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 12 }}
            accessibilityLabel="Back to coaches"
          >
            <Ionicons name="chevron-back" size={30} color="#86A7D2" />
            <Text style={styles.backLabel}>Back to Coaches</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => void onShare()}
          style={styles.shareBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Share coach"
        >
          <LocalSvgAsset
            assetModule={SHARE_ICON_SVG}
            width={SHARE_ICON_SIZE}
            height={SHARE_ICON_SIZE}
            strokeColor="#86A7D2"
          />
        </TouchableOpacity>
      </View>

      {embeddedInYouTab ? (
        <>
          <View style={styles.youHeroRow}>
            <TouchableOpacity
              style={styles.youAvatarHit}
              onPress={() => void onChangeAvatar()}
              disabled={avatarUploading}
              accessibilityRole="button"
              accessibilityLabel={t("coachCreateProfile.uploadPhoto")}
              testID="coach-you-edit-avatar"
              activeOpacity={0.85}
            >
              <View style={styles.youAvatarRing}>
                <Image
                  source={displayImage ? { uri: displayImage } : DEFAULT_PROFILE_PICTURE}
                  style={styles.youAvatar}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.youAvatarEditBadge} pointerEvents="none">
                {avatarUploading ? (
                  <ActivityIndicator size="small" color="#CFE0FF" />
                ) : (
                  <Ionicons name="camera-outline" size={14} color="#CFE0FF" />
                )}
              </View>
            </TouchableOpacity>
            <View style={styles.youHeroText}>
              <View style={styles.youNameRow}>
                <Text
                  style={[styles.youName, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                  numberOfLines={1}
                >
                  {displayName || t("coachCreateProfile.reviewNameFallback")}
                </Text>
                <View style={styles.proPill} accessibilityLabel="PRO">
                  <LinearGradient
                    colors={[...PRO_PILL_COLORS]}
                    locations={[...PRO_PILL_LOCS]}
                    start={{ x: 0.05, y: 0.15 }}
                    end={{ x: 0.95, y: 0.85 }}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <Text
                    allowFontScaling={false}
                    style={[styles.proPillText, { fontFamily: theme.oswaldMedium }]}
                  >
                    PRO
                  </Text>
                </View>
              </View>
              <Text style={styles.youHeadline} numberOfLines={1}>
                {displayHeadline}
              </Text>
              {displayLocation ? (
                <View style={styles.youLocationRow}>
                  <Image source={ICON_LOCATION} style={styles.youLocationIcon} resizeMode="contain" />
                  <Text style={styles.youLocationText} numberOfLines={1}>
                    {displayLocation}
                  </Text>
                </View>
              ) : null}
              <TouchableOpacity
                style={styles.youRatingRow}
                onPress={onOpenReviews}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t("coachProfile.reviewsPageTitle")}
              >
                <CoachReviewStarsRow
                  rating={reviewCount > 0 && averageRating != null ? averageRating : 0}
                  size={14}
                  gap={3}
                />
                <Text style={styles.youRatingText}>
                  {formatCoachRatingLabel(
                    averageRating,
                    reviewCount,
                    t("coachCreateProfile.reviewRatingEmpty")
                  )}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.youStatsRow}>
            <View style={styles.youStatCol}>
              <Text style={[styles.youStatValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}>
                {yearsExpShort}
              </Text>
              <Text style={styles.youStatLabel}>{t("coachProfile.yearsExp")}</Text>
            </View>
            <View style={styles.youStatCol}>
              <Text
                style={[styles.youStatValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                testID={TEST_IDS.coachFollowerCount}
              >
                {formatCount(followerCount)}
              </Text>
              <Text style={styles.youStatLabel}>{t("common.followers")}</Text>
            </View>
            <View style={styles.youStatCol}>
              <Text style={[styles.youStatValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}>
                {formatCount(followingCount)}
              </Text>
              <Text style={styles.youStatLabel}>{t("common.following")}</Text>
            </View>
          </View>

          <View style={styles.youTile}>
            <View style={styles.youTileHead}>
              <Image source={ICON_ABOUT} style={styles.youTileIconAbout} resizeMode="contain" />
              <Text style={[styles.youTileTitle, { flex: 1 }]}>{t("coachProfile.aboutSection")}</Text>
              <TouchableOpacity
                onPress={() => setEditSection("about")}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t("coachProfile.editSection")}
                testID="coach-you-edit-about"
              >
                <Ionicons name="pencil" size={16} color={ACCENT} />
              </TouchableOpacity>
            </View>
            <Text style={styles.youTileBodyAbout}>{aboutBody}</Text>
          </View>

          <View style={styles.youTile}>
            <View style={styles.youTileRow}>
              <Image source={ICON_EXPERIENCE} style={styles.youTileIconLg} resizeMode="contain" />
              <View style={styles.youTileCol}>
                <View style={styles.youTileTitleRow}>
                  <Text style={[styles.youTileTitle, { flex: 1 }]}>{t("coachCreateProfile.experience")}</Text>
                  <TouchableOpacity
                    onPress={() => setEditSection("experience")}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachProfile.editSection")}
                    testID="coach-you-edit-experience"
                  >
                    <Ionicons name="pencil" size={16} color={ACCENT} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.youTileBody}>{experienceBody}</Text>
              </View>
            </View>
          </View>

          <View style={styles.youTile} testID={TEST_IDS.coachSpecialtiesCard}>
            <View style={styles.youTileRow}>
              <Image source={ICON_SPECIALTIES} style={styles.youTileIconLg} resizeMode="contain" />
              <View style={styles.youTileCol}>
                <View style={styles.youTileTitleRow}>
                  <Text style={[styles.youTileTitle, { flex: 1 }]}>{t("coachSpecialties.cardTitle")}</Text>
                  <TouchableOpacity
                    onPress={() => setEditSection("specialties")}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachProfile.editSection")}
                    testID={TEST_IDS.coachSpecialtiesEdit}
                  >
                    <Ionicons name="pencil" size={16} color={ACCENT} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.youTileBody}>{specialtiesBody}</Text>
              </View>
            </View>
          </View>

          <View style={styles.youTile}>
            <View style={styles.youTileRow}>
              <Image source={ICON_CERTS} style={styles.youTileIconLg} resizeMode="contain" />
              <View style={styles.youTileCol}>
                <View style={styles.youTileTitleRow}>
                  <Text style={[styles.youTileTitle, { flex: 1 }]}>{t("coachCreateProfile.certifications")}</Text>
                  <TouchableOpacity
                    onPress={() => setEditSection("certifications")}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachProfile.editSection")}
                    testID="coach-you-edit-certifications"
                  >
                    <Ionicons name="pencil" size={16} color={ACCENT} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.youTileBody}>{certificationsBody}</Text>
              </View>
            </View>
          </View>

          <View style={styles.youTile}>
            <View style={styles.youTileRow}>
              <Image source={ICON_LOCATION} style={styles.youTileIconLg} resizeMode="contain" />
              <View style={styles.youTileCol}>
                <View style={styles.youTileTitleRow}>
                  <Text style={[styles.youTileTitle, { flex: 1 }]}>{t("coachCreateProfile.location")}</Text>
                  <TouchableOpacity
                    onPress={() => setEditSection("location")}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachProfile.editSection")}
                    testID="coach-you-edit-location"
                  >
                    <Ionicons name="pencil" size={16} color={ACCENT} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.youTileBody}>{displayLocation}</Text>
                <Text style={styles.youTileBodyMuted}>{locationModeLabel}</Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.youTile}
            activeOpacity={0.88}
            onPress={onOpenPhotosVideos}
            accessibilityRole="button"
            accessibilityLabel={t("coachProfile.photos")}
            testID="coach-you-photos-videos"
          >
            <View style={styles.youTileRow}>
              <Image source={ICON_MEDIA} style={styles.youTileIconLg} resizeMode="contain" />
              <View style={styles.youTileCol}>
                <Text style={styles.youTileTitle}>{t("coachProfile.photos")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={ACCENT} />
            </View>
          </TouchableOpacity>
        </>
      ) : (
        <CoachPublicProfileContent
          name={displayName || t("coachCreateProfile.reviewNameFallback")}
          roleLabel={t("coachCreateProfile.reviewRole")}
          location={displayLocation || null}
          imageUri={displayImage}
          yearsExp={yearsExpShort}
          followerCountLabel={formatCount(followerCount)}
          followingCountLabel={
            coachFollowingCount != null ? formatCount(coachFollowingCount) : "0"
          }
          ratingLabel={formatCoachRatingLabel(
            averageRating,
            reviewCount,
            t("coachCreateProfile.reviewRatingEmpty")
          )}
          about={
            profileSections.map((s) => s.body).filter(Boolean).join("\n\n") || aboutBody || null
          }
          media={mediaNavItems.map((m) => ({
            id: m.id,
            uri: m.thumbUri || m.uri,
            kind: m.kind,
            durationSec: m.durationSec,
            localSource: undefined,
          }))}
          reviewCount={reviewCount}
          averageRating={averageRating}
          latestReview={latestReview}

          following={followState?.following ?? false}
          hideSocialActions={isOwnCoachProfile}
          onFollowPress={() => void onToggleFollow()}
          onMessagePress={onOpenMessage}
          onBookPress={() => void onAskToCoach()}
          onSeeAllReviews={onOpenReviews}
          onOpenMedia={(item) => setViewerUri(item.uri)}
          contentWidth={publicContentWidth}
        />
      )}
    </ScrollView>
  );

  const photoViewer = (
    <Modal
      visible={viewerUri != null}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={() => setViewerUri(null)}
    >
      <View style={[styles.viewerRoot, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={styles.viewerBack}
          onPress={() => setViewerUri(null)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
          <Text style={styles.viewerBackLabel}>Back</Text>
        </TouchableOpacity>
        {viewerUri ? (
          <Image
            source={{ uri: viewerUri }}
            style={{ width: winW, height: Math.max(240, winH - insets.top - 72) }}
            resizeMode="contain"
          />
        ) : null}
      </View>
    </Modal>
  );

  const editSheet = embeddedInYouTab ? (
    <CoachProfileEditSheet
      section={editSection}
      initial={editInitial}
      onClose={() => setEditSection(null)}
      onSave={onSaveEditSection}
    />
  ) : null;

  if (embeddedInYouTab) {
    return (
      <View style={styles.root}>
        {body}
        {photoViewer}
        {editSheet}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Header
        flatOverlay
        headerLeftMode="search"
        onSearchPress={() => navigation.navigate("InviteSearch")}
        onProPress={() => navigation.navigate("ProSubscription")}
        onSettingsPress={() => navigation.navigate("ProfileSettings")}
        onNotificationsPress={() => navigation.navigate("Notifications")}
      />
      {body}
      <MainTabBarChrome />
      {photoViewer}
    </View>
  );
}

export function CoachDetailScreen() {
  const route = useRoute<CoachDetailRoute>();
  return (
    <CoachDetailView
      coachId={route.params.coachId}
      coachName={route.params.coachName}
      coachImageUri={route.params.coachImageUri ?? null}
    />
  );
}

function getStyles(theme: {
  backgroundColor?: string;
  mediumFont?: string;
  regularFont?: string;
  semiBoldFont?: string;
  oswaldMedium?: string;
}) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.backgroundColor ?? "#030A17",
    },
    fallback: {
      justifyContent: "center",
      alignItems: "center",
    },
    fallbackText: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont ?? "System",
    },
    topActionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 8,
      marginBottom: 4,
    },
    topActionRowEmbedded: {
      marginTop: 0,
    },
    topActionSpacer: {
      flex: 1,
    },
    shareBtn: {
      // Bridge topActionRow height + margins so share top lines up with badge top.
      // Visual-only; layout box stays put so badge/score don't shift.
      transform: [{ translateY: 32 }],
    },
    backRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    backLabel: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 13,
      lineHeight: 18,
    },
    scroll: {
      flex: 1,
    },
    scrollInner: {
      paddingBottom: 20,
    },
    heroRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginTop: 8,
    },
    heroText: { flex: 1, minWidth: 0, gap: 6 },
    heroNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    heroName: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 22,
      flexShrink: 1,
    },
    heroHeadline: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 15,
      marginTop: -4,
    },
    heroLocation: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
    heroLocationText: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 15,
      flexShrink: 1,
    },
    youHeroRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 16,
      marginTop: 8,
    },
    youAvatarHit: {
      width: YOU_AVATAR_SIZE,
      height: YOU_AVATAR_SIZE,
    },
    youAvatarRing: {
      width: YOU_AVATAR_SIZE,
      height: YOU_AVATAR_SIZE,
      borderRadius: YOU_AVATAR_SIZE / 2,
      borderWidth: 2,
      borderColor: "#07256D",
      overflow: "hidden",
      backgroundColor: "#061428",
      boxShadow: "0px 0px 10px 0px #0048FF80",
    },
    youAvatar: {
      width: "100%",
      height: "100%",
    },
    youAvatarEditBadge: {
      position: "absolute",
      right: -2,
      bottom: -2,
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(4, 22, 65, 0.92)",
      borderWidth: 1,
      borderColor: "rgba(143, 184, 255, 0.7)",
      zIndex: 2,
    },
    youHeroText: {
      flex: 1,
      minWidth: 0,
      gap: 4,
      paddingTop: 2,
    },
    youNameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    youName: {
      flexShrink: 1,
      color: "#FFFFFF",
      fontSize: 22,
      lineHeight: 28,
    },
    proPill: {
      height: 26,
      minWidth: 48,
      paddingHorizontal: 10,
      borderRadius: 999,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0px 0px 16px 0px #35C7FF inset, 0px 0px 15px 0px #0015D4",
    },
    proPillText: {
      zIndex: 1,
      color: "#FFFFFF",
      fontSize: 11,
      letterSpacing: 1.1,
    },
    youHeadline: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 18,
    },
    youLocationRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 2,
    },
    youLocationIcon: {
      width: 16,
      height: 16,
    },
    youLocationText: {
      flexShrink: 1,
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 18,
    },
    youRatingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 4,
    },
    youStar: {
      width: 16,
      height: 16,
    },
    youRatingText: {
      marginLeft: 6,
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 13,
      lineHeight: 16,
    },
    youStatsRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      marginTop: 18,
      marginBottom: 4,
      paddingHorizontal: 8,
    },
    youStatCol: {
      flex: 1,
      alignItems: "center",
      gap: 4,
    },
    youStatValue: {
      color: "#FFFFFF",
      fontSize: 22,
      lineHeight: 28,
    },
    youStatLabel: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 13,
      lineHeight: 16,
    },
    youTile: {
      marginTop: 14,
      padding: 16,
      gap: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: "#07256D",
      backgroundColor: "#030A17",
      boxShadow: "0px 0px 30px 0px #0048FF80 inset",
    },
    youTileHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    youTileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    youTileCol: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    youTileTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    youTileIconAbout: {
      width: 34,
      height: 34,
    },
    youTileIconLg: {
      width: 44,
      height: 44,
    },
    youTileTitle: {
      color: "#FFFFFF",
      fontFamily: theme.mediumFont ?? "System",
      fontSize: 16,
      lineHeight: 20,
    },
    youTileBody: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 20,
    },
    youTileBodyAbout: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 20,
    },
    youTileBodyMuted: {
      color: "#86A7D2",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 20,
    },
    card: {
      marginTop: 14,
      padding: 16,
      gap: 12,
      borderRadius: UI.radiusCard,
      borderWidth: 1,
      borderColor: UI.cardBorder,
      backgroundColor: UI.cardBg,
      ...CARD_GLOW,
    },
    cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
    cardTitle: {
      color: "#FFFFFF",
      fontFamily: theme.mediumFont ?? "System",
      fontSize: 16,
    },
    cardBody: {
      color: UI.textMuted,
      fontFamily: theme.regularFont ?? "System",
      fontSize: 14,
      lineHeight: 20,
    },
    locationRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
    chip: {
      height: 28,
      paddingHorizontal: 12,
      borderRadius: UI.radiusPill,
      borderWidth: 1,
      borderColor: UI.chipBorder,
      backgroundColor: UI.chipBg,
      justifyContent: "center",
    },
    chipText: {
      color: "#FFFFFF",
      fontFamily: theme.mediumFont ?? "System",
      fontSize: 13,
    },
    locationText: {
      color: "#FFFFFF",
      fontFamily: theme.mediumFont ?? "System",
      fontSize: 15,
    },
    seeAll: { flexDirection: "row", alignItems: "center", gap: 2 },
    seeAllText: {
      color: UI.textMuted,
      fontFamily: theme.regularFont ?? "System",
      fontSize: 13,
    },
    viewerRoot: {
      flex: 1,
      backgroundColor: "#000000",
      alignItems: "center",
    },
    viewerBack: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginBottom: 8,
    },
    viewerBackLabel: {
      color: "#FFFFFF",
      fontFamily: theme.regularFont ?? "System",
      fontSize: 16,
    },
  });
}
