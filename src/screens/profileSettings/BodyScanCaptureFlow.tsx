import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { CameraView, useCameraPermissions } from "expo-camera";
import { ResizeMode } from "expo-av";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemeContext } from "../../context";
import { GlowButton } from "../../components/ui";
import { TrimClipPreview, type TrimClipPreviewHandle } from "../../components/TrimClipPreview";
import { VideoFrameCarousel } from "../../components/VideoFrameCarousel";
import { clampClipRangeMs } from "../../lib/techniqueClipLimits";
import { glow } from "../progress/progressTheme";
import { ProfileHubTitleBar } from "./ProfileHubParts";
import { BodyScanRotateRing } from "./BodyScanRotateRing";
import { BodyScanProcessingScreen, type BodyScanUploadPackage } from "./BodyScanProcessingScreen";
import { BodyScanModelViewScreen } from "./BodyScanModelViewScreen";
import { BodyScanCalibrationComplete } from "./BodyScanCalibrationComplete";
import type { ScanResultsProfile } from "./BodyScanMeasurementsResults";
import {
  clearBodyScanDraft,
  draftHasMedia,
  loadBodyScanDraft,
  saveBodyScanDraft,
  type BodyScanDraftPhase,
} from "./bodyScanDraft";

export type ScanCaptureStep = "front" | "right" | "back" | "left";
export type BodyScanCaptureStep = ScanCaptureStep;
export type ScanCapturePhase =
  | "capture"
  | "review"
  | "rotate"
  | "processing"
  | "modelView"
  | "complete";

const STEPS: ScanCaptureStep[] = ["front", "right", "back", "left"];
const ROTATE_DURATION_SEC = 15;
const ROTATE_MIN_SEC = 8;
const ROTATE_COUNTDOWN_SEC = 3;
const ROTATE_MIN_TRIM_MS = ROTATE_MIN_SEC * 1000;
const ROTATE_STOP_RETRY_MS = 800;
const ROTATE_FORCE_STOP_MS = 1600;
/** Match technique Set Clip frame density so the strip doesn't look like every frame. */
const ROTATE_CAROUSEL_FRAMES_EVERY = 5;
const ROTATE_CAROUSEL_FPS = 30;
const ROTATE_CAROUSEL_MAX_FRAMES = 60;

const GUIDE: Record<ScanCaptureStep, ImageSourcePropType> = {
  front: require("../../../assets/calibration/upper.jpg"),
  right: require("../../../assets/bodyscan/right.png"),
  back: require("../../../assets/bodyscan/back.png"),
  left: require("../../../assets/bodyscan/left.png"),
};

const SHUTTER = require("../../../assets/bodyscan/shutter.png");
const TIP_CHECK = require("../../../assets/bodyscan/tip-check.png");
const ROTATE_HERO = require("../../../assets/bodyscan/rotate-hero-fit.png");
const CHECKLIST_TICK = require("../../../assets/bodyscan/checklist-tick.png");

const HERO_NATIVE_W = 360;
const HERO_NATIVE_H = 430;

type Phase = ScanCapturePhase;
type ThumbSheet = "gallery" | "actions" | "preview" | null;
type RotateMode = "idle" | "countdown" | "recording" | "review";

function nextThumbIndex(list: (string | null)[], preferNear: number): number | null {
  for (let i = preferNear - 1; i >= 0; i--) if (list[i]) return i;
  for (let i = list.length - 1; i >= 0; i--) if (list[i]) return i;
  return null;
}

function buildUploadPackage(
  uris: (string | null)[],
  videoUri: string | null,
  trim?: { startMs: number; endMs: number } | null
): BodyScanUploadPackage {
  return {
    photos: {
      front: uris[0],
      right: uris[1],
      back: uris[2],
      left: uris[3],
    },
    videoUri,
    ...(trim
      ? {
          trimStartMs: trim.startMs,
          trimEndMs: trim.endMs,
        }
      : {}),
  };
}

export function BodyScanCaptureFlow({
  onBack,
  onDone,
  initialPhase = "capture",
  onPhaseChange,
  profile,
  onFinishResults,
  onGoProfile,
  onViewElite,
}: {
  onBack: () => void;
  onDone: () => void;
  /** Entry phase when the parent remounts the flow (e.g. Calibration Complete). */
  initialPhase?: Phase;
  onPhaseChange?: (phase: Phase) => void;
  profile?: ScanResultsProfile;
  onFinishResults?: () => void;
  onGoProfile?: () => void;
  onViewElite?: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useContext(ThemeContext);
  const windowDims = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [stepIndex, setStepIndex] = useState(0);
  const [uris, setUris] = useState<(string | null)[]>([null, null, null, null]);
  const [lastThumbIndex, setLastThumbIndex] = useState<number | null>(null);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const [busy, setBusy] = useState(false);
  const [thumbSheet, setThumbSheet] = useState<ThumbSheet>(null);
  const [rotateMode, setRotateMode] = useState<RotateMode>("idle");
  const [ringSeconds, setRingSeconds] = useState(ROTATE_DURATION_SEC);
  const [countdownSeconds, setCountdownSeconds] = useState(ROTATE_COUNTDOWN_SEC);
  const [pendingVideoUri, setPendingVideoUri] = useState<string | null>(null);
  const [scanAssets, setScanAssets] = useState<BodyScanUploadPackage | null>(null);
  const [videoDurationMs, setVideoDurationMs] = useState(0);
  const [trimRange, setTrimRange] = useState<{ startMs: number; endMs: number }>({
    startMs: 0,
    endMs: 0,
  });
  const [trimPlayheadProgress, setTrimPlayheadProgress] = useState(0);

  const cameraRef = useRef<CameraView>(null);
  const trimPreviewRef = useRef<TrimClipPreviewHandle | null>(null);
  /** True while the user is dragging the trim strip — only then should we seek/pause the preview. */
  const trimScrubbingRef = useRef(false);
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [draftReady, setDraftReady] = useState(initialPhase !== "capture");
  const recordStartedRef = useRef(false);
  const recordCancelledRef = useRef(false);
  const recordStartedAtRef = useRef<number | null>(null);
  const recordSettledRef = useRef(false);
  const stoppingRef = useRef(false);
  const ringProgressAnim = useRef(new Animated.Value(1)).current;
  const ringTimingRef = useRef<Animated.CompositeAnimation | null>(null);
  const ringLabelIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urisRef = useRef(uris);
  const phaseRef = useRef(phase);
  const stepIndexRef = useRef(stepIndex);
  const pendingVideoRef = useRef(pendingVideoUri);
  const scanAssetsRef = useRef(scanAssets);
  urisRef.current = uris;
  phaseRef.current = phase;
  stepIndexRef.current = stepIndex;
  pendingVideoRef.current = pendingVideoUri;
  scanAssetsRef.current = scanAssets;

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Non-capture entry (e.g. complete) — don't hydrate over the current step.
      if (initialPhase !== "capture") {
        setDraftReady(true);
        return;
      }
      const draft = await loadBodyScanDraft();
      if (cancelled) return;
      // Only resume an in-progress capture. Terminal drafts (from old skip links or a
      // finished session) must not jump Get Started straight to model view.
      const resumable =
        draft &&
        draftHasMedia(draft) &&
        (draft.phase === "capture" || draft.phase === "review" || draft.phase === "rotate");
      if (resumable && draft) {
        setUris(draft.photoUris);
        const last = draft.photoUris.reduce<number | null>((acc, u, i) => (u ? i : acc), null);
        setLastThumbIndex(last);
        setStepIndex(draft.stepIndex);
        setPendingVideoUri(draft.videoUri);
        if (draft.videoUri) {
          setScanAssets(buildUploadPackage(draft.photoUris, draft.videoUri));
        }
        setPhase(draft.phase);
        if (draft.phase === "rotate" && draft.videoUri) {
          const defaultMs = ROTATE_DURATION_SEC * 1000;
          setRotateMode("review");
          setVideoDurationMs(defaultMs);
          setTrimRange({ startMs: 0, endMs: defaultMs });
          setTrimPlayheadProgress(0);
        }
      } else if (draft) {
        await clearBodyScanDraft();
      }
      setDraftReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialPhase]);

  useEffect(() => {
    return () => {
      ringTimingRef.current?.stop();
      if (ringLabelIntervalRef.current) clearInterval(ringLabelIntervalRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      if (stopWatchdogRef.current) clearTimeout(stopWatchdogRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  function scheduleDraftSave() {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void saveBodyScanDraft({
        stepIndex: stepIndexRef.current,
        phase: phaseRef.current as BodyScanDraftPhase,
        photoUris: urisRef.current,
        videoUri: pendingVideoRef.current ?? scanAssetsRef.current?.videoUri ?? null,
      });
    }, 450);
  }

  useEffect(() => {
    if (!draftReady) return;
    if (phase === "complete") return;
    const hasWork = uris.some(Boolean) || Boolean(pendingVideoUri) || Boolean(scanAssets?.videoUri);
    if (!hasWork && phase === "capture") return;
    scheduleDraftSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uris, pendingVideoUri, phase, stepIndex, draftReady, scanAssets?.videoUri]);

  async function persistDraftNow() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await saveBodyScanDraft({
      stepIndex: stepIndexRef.current,
      phase: phaseRef.current as BodyScanDraftPhase,
      photoUris: urisRef.current,
      videoUri: pendingVideoRef.current ?? scanAssetsRef.current?.videoUri ?? null,
    });
  }

  function requestLeave(leave: () => void) {
    // Only prompt once the user has captured at least one photo or video.
    const hasWork =
      urisRef.current.some(Boolean) ||
      Boolean(pendingVideoRef.current) ||
      Boolean(scanAssetsRef.current?.videoUri);
    if (!hasWork) {
      leave();
      return;
    }
    Alert.alert(t("profileHub.scanExitTitle"), t("profileHub.scanExitBody"), [
      { text: t("profileHub.scanExitStay"), style: "cancel" },
      {
        text: t("profileHub.scanExitLeave"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            await persistDraftNow();
            leave();
          })();
        },
      },
    ]);
  }

  function finishSessionAnd(leave: () => void) {
    void clearBodyScanDraft().then(leave);
  }

  const step = STEPS[stepIndex];
  const title =
    phase === "review"
      ? t("profileHub.scanCaptureReviewTitle")
      : t(`profileHub.scanCaptureTitle_${step}`);
  const frontTip = tipLinesAreFront(step, uris[stepIndex]);

  const tipLines = useMemo(() => {
    if (phase === "review") return [];
    if (uris[stepIndex]) return [t("profileHub.scanCaptureTipInFrame")];
    if (step === "front") {
      return [t("profileHub.scanCaptureTipFront1"), t("profileHub.scanCaptureTipFront2")];
    }
    return [t("profileHub.scanCaptureTipInFrame")];
  }, [phase, uris, stepIndex, step, t]);

  const capturedCount = useMemo(() => uris.filter(Boolean).length, [uris]);
  const thumbUri = lastThumbIndex != null ? uris[lastThumbIndex] : null;
  const selectedUri = selectedPhotoIndex != null ? uris[selectedPhotoIndex] : null;
  const guideW = Math.min(360, Math.max(1, windowDims.width - 40));
  const guideH = Math.round((guideW * 429) / 360);

  function applyCapturedUri(uri: string) {
    const capturedAt = stepIndex;
    setUris((prev) => {
      const next = [...prev];
      next[capturedAt] = uri;
      return next;
    });
    setLastThumbIndex(capturedAt);
    if (capturedAt >= STEPS.length - 1) {
      setPhase("rotate");
      setRotateMode("idle");
      setPendingVideoUri(null);
      resetRingVisuals();
    } else {
      setStepIndex(capturedAt + 1);
    }
  }

  async function takePhoto() {
    if (busy || phase !== "capture") return;
    setBusy(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t("profileHub.scanCapturePermissionTitle"), t("profileHub.scanCapturePermissionBody"));
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      applyCapturedUri(result.assets[0].uri);
    } finally {
      setBusy(false);
    }
  }

  async function pickPhotoFromLibrary() {
    if (busy || phase !== "capture") return;
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          t("profileHub.scanCaptureLibraryPermissionTitle"),
          t("profileHub.scanCaptureLibraryPermissionBody")
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      applyCapturedUri(result.assets[0].uri);
    } finally {
      setBusy(false);
    }
  }

  function openGallery() {
    if (capturedCount === 0) return;
    setThumbSheet("gallery");
  }

  function openPhotoActions(index: number) {
    if (!uris[index]) return;
    setSelectedPhotoIndex(index);
    setThumbSheet("actions");
  }

  function clearPhoto(idx: number, goRetake: boolean) {
    setUris((prev) => {
      const next = [...prev];
      next[idx] = null;
      const thumb = nextThumbIndex(next, idx);
      setLastThumbIndex(thumb);
      return next;
    });
    if (goRetake) {
      setStepIndex(idx);
      setPhase("capture");
    }
    setSelectedPhotoIndex(null);
    setThumbSheet(null);
  }

  function clearStopWatchdog() {
    if (stopWatchdogRef.current) {
      clearTimeout(stopWatchdogRef.current);
      stopWatchdogRef.current = null;
    }
  }

  function clearCountdownTimer() {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }

  function resetRingVisuals() {
    ringTimingRef.current?.stop();
    ringTimingRef.current = null;
    if (ringLabelIntervalRef.current) {
      clearInterval(ringLabelIntervalRef.current);
      ringLabelIntervalRef.current = null;
    }
    ringProgressAnim.setValue(1);
    setRingSeconds(ROTATE_DURATION_SEC);
  }

  function stopRingAnimation() {
    ringTimingRef.current?.stop();
    ringTimingRef.current = null;
    if (ringLabelIntervalRef.current) {
      clearInterval(ringLabelIntervalRef.current);
      ringLabelIntervalRef.current = null;
    }
  }

  function requestNativeStop() {
    try {
      cameraRef.current?.stopRecording();
    } catch {
      /* ignore — camera may already have stopped */
    }
  }

  function startRingAnimation() {
    stopRingAnimation();
    ringProgressAnim.setValue(1);
    setRingSeconds(ROTATE_DURATION_SEC);
    // SVG strokeDashoffset cannot use the native driver — JS driver still updates every frame smoothly.
    const timing = Animated.timing(ringProgressAnim, {
      toValue: 0,
      duration: ROTATE_DURATION_SEC * 1000,
      useNativeDriver: false,
      easing: Easing.linear, // wall-clock match with the 15s recording
    });
    ringTimingRef.current = timing;
    timing.start();
    ringLabelIntervalRef.current = setInterval(() => {
      const startedAt = recordStartedAtRef.current;
      if (startedAt == null) return;
      const remaining = Math.max(0, ROTATE_DURATION_SEC - (Date.now() - startedAt) / 1000);
      setRingSeconds(Math.max(0, Math.ceil(remaining)));
      if (remaining <= 0) {
        if (ringLabelIntervalRef.current) {
          clearInterval(ringLabelIntervalRef.current);
          ringLabelIntervalRef.current = null;
        }
        // Native maxDuration can hang — nudge stop when the ring hits zero.
        if (!recordSettledRef.current && !recordCancelledRef.current) {
          stoppingRef.current = true;
          requestNativeStop();
          clearStopWatchdog();
          stopWatchdogRef.current = setTimeout(() => {
            if (!recordSettledRef.current) requestNativeStop();
          }, ROTATE_STOP_RETRY_MS);
        }
      }
    }, 200);
  }

  function initTrimForTake(durationSec: number) {
    const totalMs = Math.max(0, Math.round(durationSec * 1000));
    const range = clampClipRangeMs(0, totalMs, totalMs, {
      minDurationMs: Math.min(ROTATE_MIN_TRIM_MS, totalMs || ROTATE_MIN_TRIM_MS),
      maxDurationMs: Math.max(totalMs, ROTATE_MIN_TRIM_MS),
    });
    setVideoDurationMs(totalMs);
    setTrimRange(range);
    setTrimPlayheadProgress(totalMs > 0 ? range.startMs / totalMs : 0);
  }

  /** Too-short → retry idle. Long enough → review (trim + Looks good), not processing yet. */
  function acceptRotateTake(uri: string, durationSec: number) {
    clearStopWatchdog();
    stopRingAnimation();
    recordSettledRef.current = true;
    recordStartedRef.current = false;
    recordStartedAtRef.current = null;
    stoppingRef.current = false;
    setCameraReady(false);

    if (durationSec < ROTATE_MIN_SEC) {
      Alert.alert(
        t("profileHub.scanRotateTooShortTitle"),
        t("profileHub.scanRotateTooShortBody", { seconds: ROTATE_MIN_SEC })
      );
      setPendingVideoUri(null);
      setRotateMode("idle");
      resetRingVisuals();
      return;
    }

    initTrimForTake(durationSec);
    setPendingVideoUri(uri);
    setRotateMode("review");
    ringProgressAnim.setValue(0);
    setRingSeconds(0);
  }

  function confirmRotateLooksGood() {
    if (!pendingVideoUri) return;
    const totalMs = videoDurationMs > 0 ? videoDurationMs : ROTATE_DURATION_SEC * 1000;
    const trimmed = clampClipRangeMs(trimRange.startMs, trimRange.endMs, totalMs, {
      minDurationMs: Math.min(ROTATE_MIN_TRIM_MS, totalMs),
      maxDurationMs: totalMs,
    });
    if (trimmed.endMs - trimmed.startMs < ROTATE_MIN_TRIM_MS) {
      Alert.alert(
        t("profileHub.scanRotateTooShortTitle"),
        t("profileHub.scanRotateTooShortBody", { seconds: ROTATE_MIN_SEC })
      );
      return;
    }
    const pack = buildUploadPackage(uris, pendingVideoUri, trimmed);
    setScanAssets(pack);
    setPendingVideoUri(null);
    setRotateMode("idle");
    resetRingVisuals();
    setPhase("processing");
  }

  function retakeRotateVideo() {
    setPendingVideoUri(null);
    setVideoDurationMs(0);
    setTrimRange({ startMs: 0, endMs: 0 });
    setTrimPlayheadProgress(0);
    setRotateMode("idle");
    resetRingVisuals();
  }

  function jumpDevToProcessing() {
    const pack = buildUploadPackage(
      uris,
      pendingVideoUri ?? scanAssets?.videoUri ?? "dev://body-scan-rotate",
      videoDurationMs > 0 ? trimRange : { startMs: 0, endMs: ROTATE_DURATION_SEC * 1000 }
    );
    setScanAssets(pack);
    setPendingVideoUri(null);
    setRotateMode("idle");
    resetRingVisuals();
    setPhase("processing");
  }

  function jumpDevToModelView() {
    setRotateMode("idle");
    resetRingVisuals();
    setPhase("modelView");
  }

  function cancelRotateRecording() {
    recordCancelledRef.current = true;
    clearCountdownTimer();
    clearStopWatchdog();
    stopRingAnimation();
    requestNativeStop();
    setPendingVideoUri(null);
    setCountdownSeconds(ROTATE_COUNTDOWN_SEC);
    setRotateMode("idle");
    resetRingVisuals();
    recordStartedRef.current = false;
    recordStartedAtRef.current = null;
    recordSettledRef.current = true;
    stoppingRef.current = false;
    setCameraReady(false);
  }

  async function startRotateCountdown() {
    if (busy || rotateMode === "countdown" || rotateMode === "recording") return;
    setBusy(true);
    try {
      const cam = camPerm?.granted ? camPerm : await requestCamPerm();
      if (!cam.granted) {
        Alert.alert(t("profileHub.scanRotatePermissionTitle"), t("profileHub.scanRotatePermissionBody"));
        return;
      }
      recordCancelledRef.current = false;
      recordStartedRef.current = false;
      recordSettledRef.current = false;
      stoppingRef.current = false;
      recordStartedAtRef.current = null;
      clearCountdownTimer();
      clearStopWatchdog();
      setPendingVideoUri(null);
      setVideoDurationMs(0);
      setTrimRange({ startMs: 0, endMs: 0 });
      setCameraReady(false);
      resetRingVisuals();
      setCountdownSeconds(ROTATE_COUNTDOWN_SEC);
      setRotateMode("countdown");
    } finally {
      setBusy(false);
    }
  }

  // 3-2-1 pre-roll, then flip into recording so the 15s ring can start.
  useEffect(() => {
    if (rotateMode !== "countdown") {
      clearCountdownTimer();
      return;
    }
    clearCountdownTimer();
    let remaining = ROTATE_COUNTDOWN_SEC;
    setCountdownSeconds(remaining);
    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdownTimer();
        setCountdownSeconds(0);
        if (!recordCancelledRef.current) {
          setRotateMode("recording");
        }
        return;
      }
      setCountdownSeconds(remaining);
    }, 1000);
    return () => {
      clearCountdownTimer();
    };
  }, [rotateMode]);

  useEffect(() => {
    if (rotateMode !== "recording" || !cameraReady || recordStartedRef.current || !cameraRef.current) return;
    recordStartedRef.current = true;
    recordSettledRef.current = false;
    stoppingRef.current = false;
    recordStartedAtRef.current = Date.now();
    startRingAnimation();
    cameraRef.current
      .recordAsync({ maxDuration: ROTATE_DURATION_SEC })
      .then((video) => {
        clearStopWatchdog();
        stopRingAnimation();
        if (recordCancelledRef.current) {
          setRotateMode("idle");
          resetRingVisuals();
          return;
        }
        const startedAt = recordStartedAtRef.current;
        const durationSec =
          startedAt != null ? (Date.now() - startedAt) / 1000 : ROTATE_DURATION_SEC;
        if (!video?.uri) {
          Alert.alert(t("profileHub.scanRotatePermissionTitle"), t("profileHub.scanRotatePermissionBody"));
          setRotateMode("idle");
          resetRingVisuals();
          return;
        }
        acceptRotateTake(video.uri, durationSec);
      })
      .catch((err) => {
        clearStopWatchdog();
        stopRingAnimation();
        if (recordCancelledRef.current) {
          setRotateMode("idle");
          resetRingVisuals();
          return;
        }
        // A late Stop after maxDuration can reject — if we already accepted, ignore.
        if (recordSettledRef.current) return;
        Alert.alert(
          t("profileHub.scanRotatePermissionTitle"),
          err instanceof Error ? err.message : t("profileHub.scanRotatePermissionBody")
        );
        setRotateMode("idle");
        resetRingVisuals();
        recordStartedRef.current = false;
        recordStartedAtRef.current = null;
        stoppingRef.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once when camera becomes ready
  }, [rotateMode, cameraReady]);

  function stopRotateRecording() {
    if (rotateMode !== "recording") return;
    // Stop before native recordAsync started — treat as cancel, not a silent no-op.
    if (!recordStartedRef.current) {
      cancelRotateRecording();
      return;
    }
    if (recordSettledRef.current) return;
    stoppingRef.current = true;
    requestNativeStop();
    clearStopWatchdog();
    stopWatchdogRef.current = setTimeout(() => {
      if (recordSettledRef.current || recordCancelledRef.current) return;
      requestNativeStop();
      stopWatchdogRef.current = setTimeout(() => {
        if (!recordSettledRef.current && !recordCancelledRef.current) {
          requestNativeStop();
        }
      }, ROTATE_FORCE_STOP_MS);
    }, ROTATE_STOP_RETRY_MS);
  }

  async function pickRotateVideoFromLibrary() {
    if (busy || rotateMode === "countdown" || rotateMode === "recording" || rotateMode === "review") return;
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          t("profileHub.scanCaptureLibraryPermissionTitle"),
          t("profileHub.scanCaptureLibraryPermissionBody")
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const asset = result.assets[0];
      const durationSec =
        typeof asset.duration === "number" && Number.isFinite(asset.duration)
          ? asset.duration > 1000
            ? asset.duration / 1000
            : asset.duration
          : ROTATE_DURATION_SEC;
      acceptRotateTake(asset.uri, durationSec);
    } finally {
      setBusy(false);
    }
  }

  const photoSheets = (
    <>
      <Modal visible={thumbSheet === "gallery"} transparent animationType="fade" onRequestClose={() => setThumbSheet(null)}>
        <Pressable style={st.sheetBackdrop} onPress={() => setThumbSheet(null)}>
          <Pressable style={st.sheetCard} onPress={(e) => e.stopPropagation()}>
            <Text allowFontScaling={false} style={[st.galleryTitle, { fontFamily: theme.semiBoldFont }]}>
              {t("profileHub.scanCaptureYourPhotos")}
            </Text>
            <View style={st.galleryRow}>
              {STEPS.map((key, i) =>
                uris[i] ? (
                  <TouchableOpacity
                    key={key}
                    style={st.galleryCell}
                    onPress={() => openPhotoActions(i)}
                    testID={`scan-gallery-${key}`}
                  >
                    <Image source={{ uri: uris[i]! }} style={st.galleryThumb} resizeMode="cover" />
                    <Text allowFontScaling={false} style={[st.galleryLabel, { fontFamily: theme.mediumFont }]}>
                      {t(`profileHub.scanCaptureTitle_${key}`)}
                    </Text>
                  </TouchableOpacity>
                ) : null
              )}
            </View>
            <TouchableOpacity style={st.sheetBtn} onPress={() => setThumbSheet(null)} testID="scan-gallery-close">
              <Text allowFontScaling={false} style={[st.sheetBtnCancel, { fontFamily: theme.mediumFont }]}>
                {t("common.cancel")}
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={thumbSheet === "actions"} transparent animationType="fade" onRequestClose={() => setThumbSheet("gallery")}>
        <Pressable style={st.sheetBackdrop} onPress={() => setThumbSheet("gallery")}>
          <Pressable style={st.sheetCard} onPress={(e) => e.stopPropagation()}>
            {selectedPhotoIndex != null ? (
              <Text allowFontScaling={false} style={[st.galleryTitle, { fontFamily: theme.semiBoldFont }]}>
                {t(`profileHub.scanCaptureTitle_${STEPS[selectedPhotoIndex]}`)}
              </Text>
            ) : null}
            <TouchableOpacity style={st.sheetBtn} onPress={() => setThumbSheet("preview")} testID="scan-thumb-view">
              <Text allowFontScaling={false} style={[st.sheetBtnText, { fontFamily: theme.mediumFont }]}>
                {t("profileHub.scanCaptureView")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={st.sheetBtn}
              onPress={() => selectedPhotoIndex != null && clearPhoto(selectedPhotoIndex, true)}
              testID="scan-thumb-retake"
            >
              <Text allowFontScaling={false} style={[st.sheetBtnText, { fontFamily: theme.mediumFont }]}>
                {t("profileHub.scanCaptureRetake")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={st.sheetBtn}
              onPress={() => selectedPhotoIndex != null && clearPhoto(selectedPhotoIndex, false)}
              testID="scan-thumb-delete"
            >
              <Text allowFontScaling={false} style={[st.sheetBtnDanger, { fontFamily: theme.mediumFont }]}>
                {t("profileHub.scanCaptureDelete")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={st.sheetBtn} onPress={() => setThumbSheet("gallery")} testID="scan-thumb-cancel">
              <Text allowFontScaling={false} style={[st.sheetBtnCancel, { fontFamily: theme.mediumFont }]}>
                {t("common.cancel")}
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={thumbSheet === "preview"} transparent animationType="fade" onRequestClose={() => setThumbSheet("actions")}>
        <Pressable style={st.previewBackdrop} onPress={() => setThumbSheet("actions")} testID="scan-thumb-preview">
          {selectedUri ? <Image source={{ uri: selectedUri }} style={st.previewImage} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </>
  );

  if (phase === "processing") {
    return (
      <BodyScanProcessingScreen
        onBack={() => requestLeave(onBack)}
        scanAssets={scanAssets}
        onContinue={() => setPhase("modelView")}
      />
    );
  }

  if (phase === "complete") {
    return (
      <BodyScanCalibrationComplete
        onBack={() => requestLeave(onBack)}
        onGoProfile={() => finishSessionAnd(onGoProfile ?? onDone)}
        onViewElite={() => finishSessionAnd(onViewElite ?? onDone)}
      />
    );
  }

  if (phase === "modelView") {
    return (
      <BodyScanModelViewScreen
        onBack={() => requestLeave(onBack)}
        profile={profile ?? {}}
        onFinish={onFinishResults ?? onDone}
      />
    );
  }

  if (phase === "rotate") {
    const countingDown = rotateMode === "countdown";
    const recording = rotateMode === "recording";
    const reviewing = rotateMode === "review";
    const liveCamera = countingDown || recording;
    const ringSize = 120;
    const ringOverlap = Math.round(ringSize * 0.55);
    // Hide the timer on the "happy with this take?" step — no peek space needed.
    const ringPeek = reviewing ? 0 : ringSize - ringOverlap;
    const titleBlockH = 78;
    const checklistH = rotateMode === "idle" ? 102 : countingDown ? 40 : 48;
    const chromeH = 56 + 78 + 20 + insets.top + insets.bottom;
    const viewportH = Math.max(320, windowDims.height - chromeH);
    const maxColW = Math.min(360, Math.max(1, windowDims.width - 40));
    const budget = Math.max(
      220,
      viewportH - titleBlockH - checklistH - ringPeek - (reviewing ? 210 : 90)
    );
    let heroW = maxColW;
    let heroH = Math.round((heroW * HERO_NATIVE_H) / HERO_NATIVE_W);
    if (heroH > budget) {
      heroH = Math.round(budget);
      heroW = Math.round((heroH * HERO_NATIVE_W) / HERO_NATIVE_H);
    }
    const rotateTips = [
      t("profileHub.scanRotateTipPace"),
      t("profileHub.scanRotateTipGuide"),
      t("profileHub.scanRotateTipFull"),
    ];
    const trimTotalMs = Math.max(videoDurationMs, trimRange.endMs, 1);
    const trimMinMs = Math.min(ROTATE_MIN_TRIM_MS, trimTotalMs);

    const subtitle = countingDown
      ? t("profileHub.scanRotateCountdownHint", {
          seconds: Math.max(1, countdownSeconds),
        })
      : recording
        ? t("profileHub.scanRotateRecordingHint")
        : reviewing
          ? null
          : t("profileHub.scanRotateSubtitle");

    return (
      <ScrollView
        style={st.rotateScreen}
        contentContainerStyle={st.rotateScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID="scan-rotate-screen"
      >
        <ProfileHubTitleBar
          title={t("profileHub.scanRotateTitle")}
          onBack={() => {
            if (countingDown || recording) {
              cancelRotateRecording();
              return;
            }
            if (reviewing) {
              requestLeave(onBack);
              return;
            }
            requestLeave(onBack);
          }}
        />
        {subtitle ? (
          <Text allowFontScaling={false} style={[st.rotateSubtitle, { fontFamily: theme.regularFont }]}>
            {subtitle}
          </Text>
        ) : null}

        <View style={[st.rotateColumn, { width: heroW }]}>
          {reviewing && pendingVideoUri ? (
            <View style={st.trimReviewBlock} testID="scan-rotate-trim">
              <TrimClipPreview
                ref={trimPreviewRef}
                videoUri={pendingVideoUri}
                height={heroH}
                selectionStartMs={trimRange.startMs}
                selectionEndMs={trimRange.endMs}
                resizeMode={ResizeMode.COVER}
                controlsVariant="playPause"
                style={st.trimPreviewOuter}
                onDurationMs={(ms) => {
                  if (!(ms > 0)) return;
                  // Only seed duration/trim once — firing this on every playback tick
                  // re-rendered the carousel and seeked with shouldPlay:false (kills play).
                  setVideoDurationMs((prev) => (prev > 0 ? prev : ms));
                  setTrimRange((prev) => {
                    if (prev.endMs > 0) return prev;
                    return clampClipRangeMs(0, ms, ms, {
                      minDurationMs: Math.min(ROTATE_MIN_TRIM_MS, ms),
                      maxDurationMs: ms,
                    });
                  });
                }}
                onPositionMsChange={(ms) => {
                  if (trimTotalMs > 0) setTrimPlayheadProgress(ms / trimTotalMs);
                }}
              />
              <VideoFrameCarousel
                videoUri={pendingVideoUri}
                durationMs={trimTotalMs}
                durationSec={trimTotalMs / 1000}
                progress={trimPlayheadProgress}
                onProgressChange={(p) => {
                  setTrimPlayheadProgress(p);
                  // Only seek when the user is scrubbing. During play, the white bar is
                  // driven by onPositionMsChange — seeking here would pause playback.
                  if (trimScrubbingRef.current) {
                    void trimPreviewRef.current?.seekMs(p * trimTotalMs);
                  }
                }}
                framesEvery={ROTATE_CAROUSEL_FRAMES_EVERY}
                videoFps={ROTATE_CAROUSEL_FPS}
                maxFrames={ROTATE_CAROUSEL_MAX_FRAMES}
                trimStartMs={trimRange.startMs}
                trimEndMs={trimRange.endMs}
                minClipDurationMs={trimMinMs}
                maxClipDurationMs={trimTotalMs}
                onTrimChange={({ startMs, endMs }) => {
                  trimScrubbingRef.current = true;
                  void trimPreviewRef.current?.pause();
                  setTrimRange(
                    clampClipRangeMs(startMs, endMs, trimTotalMs, {
                      minDurationMs: trimMinMs,
                      maxDurationMs: trimTotalMs,
                    })
                  );
                }}
                onScrubStart={() => {
                  trimScrubbingRef.current = true;
                  void trimPreviewRef.current?.pause();
                }}
                onScrubEnd={() => {
                  trimScrubbingRef.current = false;
                }}
              />
            </View>
          ) : (
            <View style={[st.rotateHeroStack, { width: heroW, height: heroH + ringPeek }]}>
              <View style={[st.rotateHero, { width: heroW, height: heroH }]} testID="scan-rotate-hero">
                {liveCamera ? (
                  <CameraView
                    ref={cameraRef}
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    mode="video"
                    mute
                    onCameraReady={() => setCameraReady(true)}
                    onMountError={(e) => {
                      Alert.alert(t("profileHub.scanRotatePermissionTitle"), e.message);
                      cancelRotateRecording();
                    }}
                  />
                ) : (
                  <Image source={ROTATE_HERO} style={{ width: heroW, height: heroH }} resizeMode="cover" />
                )}
                {countingDown ? (
                  <View style={st.countdownOverlay} pointerEvents="none" testID="scan-rotate-countdown">
                    <Text
                      allowFontScaling={false}
                      style={[st.countdownNumber, { fontFamily: theme.semiBoldFont }]}
                    >
                      {Math.max(1, countdownSeconds)}
                    </Text>
                  </View>
                ) : null}
                <LinearGradient
                  colors={["rgba(3,10,23,0)", "rgba(3,10,23,0.35)", "#030A17"]}
                  locations={[0.5, 0.72, 1]}
                  style={st.rotateHeroFade}
                  pointerEvents="none"
                />
              </View>
              <View style={[st.rotateRingWrap, { top: heroH - ringOverlap }]}>
                <BodyScanRotateRing
                  seconds={recording ? ringSeconds : ROTATE_DURATION_SEC}
                  progress={1}
                  animatedProgress={recording ? ringProgressAnim : undefined}
                  size={ringSize}
                />
              </View>
            </View>
          )}

          {rotateMode === "idle" ? (
            <View style={st.rotateChecklist} testID="scan-rotate-checklist">
              {rotateTips.map((line) => (
                <View key={line} style={st.rotateTipRow}>
                  <Image source={CHECKLIST_TICK} style={st.rotateTipTick} resizeMode="contain" />
                  <Text allowFontScaling={false} style={[st.rotateTipText, { fontFamily: theme.mediumFont }]}>
                    {line}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={st.rotateActions}>
            {countingDown ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={cancelRotateRecording}
                style={st.rotateUploadBtn}
                testID="scan-rotate-countdown-cancel"
              >
                <Text allowFontScaling={false} style={[st.rotateUploadText, { fontFamily: theme.mediumFont }]}>
                  {t("profileHub.scanRotateCancel")}
                </Text>
              </TouchableOpacity>
            ) : recording ? (
              <GlowButton
                label={t("profileHub.scanRotateStop")}
                onPress={stopRotateRecording}
                variant="accent"
                testID="scan-rotate-stop"
                style={{ alignSelf: "stretch" }}
              />
            ) : reviewing ? (
              <>
                <GlowButton
                  label={t("profileHub.scanRotateLooksGood")}
                  onPress={confirmRotateLooksGood}
                  variant="accent"
                  testID="scan-rotate-looks-good"
                  style={{ alignSelf: "stretch" }}
                />
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={retakeRotateVideo}
                  style={st.rotateUploadBtn}
                  testID="scan-rotate-retake"
                >
                  <Text allowFontScaling={false} style={[st.rotateUploadText, { fontFamily: theme.mediumFont }]}>
                    {t("profileHub.scanRotateRetake")}
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <GlowButton
                  label={t("profileHub.scanRotateStart")}
                  onPress={() => void startRotateCountdown()}
                  variant="accent"
                  disabled={busy}
                  testID="scan-rotate-start"
                  style={{ alignSelf: "stretch" }}
                />
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={busy}
                  onPress={() => void pickRotateVideoFromLibrary()}
                  style={st.rotateUploadBtn}
                  testID="scan-rotate-upload"
                >
                  <Text allowFontScaling={false} style={[st.rotateUploadText, { fontFamily: theme.mediumFont }]}>
                    {t("profileHub.scanRotatePickVideo")}
                  </Text>
                </TouchableOpacity>
                {__DEV__ ? (
                  <View style={st.devJumpRow}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={jumpDevToProcessing}
                      style={st.devJumpBtn}
                      testID="scan-rotate-dev-processing"
                    >
                      <Text
                        allowFontScaling={false}
                        style={[st.devJumpText, { fontFamily: theme.mediumFont }]}
                      >
                        {t("profileHub.scanRotateDevProcessing")}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={jumpDevToModelView}
                      style={st.devJumpBtn}
                      testID="scan-rotate-dev-model"
                    >
                      <Text
                        allowFontScaling={false}
                        style={[st.devJumpText, { fontFamily: theme.mediumFont }]}
                      >
                        {t("profileHub.scanRotateDevModel")}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            )}
          </View>
        </View>
      </ScrollView>
    );
  }

  if (phase === "review") {
    return (
      <View>
        <ProfileHubTitleBar title={title} onBack={() => requestLeave(onBack)} />
        <Text allowFontScaling={false} style={[st.reviewBody, { fontFamily: theme.regularFont }]}>
          {t("profileHub.scanCaptureReviewBody")}
        </Text>
        <View style={st.reviewGrid}>
          {STEPS.map((key, i) => (
            <TouchableOpacity
              key={key}
              style={st.reviewCell}
              disabled={!uris[i]}
              onPress={() => openPhotoActions(i)}
              testID={`scan-review-${key}`}
            >
              {uris[i] ? (
                <Image source={{ uri: uris[i]! }} style={st.reviewThumb} resizeMode="cover" />
              ) : (
                <View style={[st.reviewThumb, st.reviewEmpty]} />
              )}
              <Text allowFontScaling={false} style={[st.reviewLabel, { fontFamily: theme.mediumFont }]}>
                {t(`profileHub.scanCaptureTitle_${key}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <GlowButton
          label={t("profileHub.scanCaptureDone")}
          onPress={onDone}
          variant="accent"
          testID="scan-capture-done"
          style={{ alignSelf: "stretch", marginTop: 20 }}
        />
        {photoSheets}
      </View>
    );
  }

  return (
    <View>
      <ProfileHubTitleBar title={title} onBack={() => requestLeave(onBack)} />

      <View style={st.rail} testID="scan-capture-rail">
        <View style={st.railLine} />
        {STEPS.map((key, i) => {
          const active = i === stepIndex;
          return (
            <View key={key} style={st.railItem}>
              <View style={[st.railDot, active ? [st.railDotActive, glow(10, 0.85)] : st.railDotIdle]}>
                <Text
                  allowFontScaling={false}
                  style={[st.railNum, active ? st.railNumActive : st.railNumIdle, { fontFamily: theme.semiBoldFont }]}
                >
                  {i + 1}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={[st.guideFrame, { width: guideW, height: guideH }]} testID={`scan-guide-${step}`}>
        <Image source={GUIDE[step]} style={st.guideImage} resizeMode="cover" />
      </View>

      <View style={st.tipBanner} testID="scan-capture-tip">
        <View style={[st.tipInner, frontTip && st.tipInnerCentered]}>
          {!frontTip ? <Image source={TIP_CHECK} style={st.tipCheck} resizeMode="contain" /> : null}
          <View style={[st.tipTextCol, frontTip && st.tipTextColCentered]}>
            {tipLines.map((line) => (
              <Text
                key={line}
                allowFontScaling={false}
                style={[st.tipText, frontTip && st.tipTextCentered, { fontFamily: theme.mediumFont }]}
              >
                {line}
              </Text>
            ))}
          </View>
        </View>
      </View>

      <View style={st.controls}>
        <TouchableOpacity
          activeOpacity={thumbUri ? 0.85 : 1}
          disabled={!thumbUri}
          onPress={openGallery}
          style={st.thumbWrap}
          testID="scan-capture-thumb"
          accessibilityRole="button"
          accessibilityLabel={t("profileHub.scanCaptureThumbActions")}
        >
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={st.thumb} resizeMode="cover" />
          ) : (
            <View style={[st.thumb, st.thumbEmpty]} />
          )}
          {capturedCount > 1 ? (
            <View style={st.thumbBadge}>
              <Text allowFontScaling={false} style={[st.thumbBadgeText, { fontFamily: theme.semiBoldFont }]}>
                {capturedCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => void takePhoto()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t("profileHub.scanCaptureShutter")}
          testID="scan-capture-shutter"
          style={st.shutterHit}
        >
          <Image source={SHUTTER} style={st.shutter} resizeMode="contain" />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => void pickPhotoFromLibrary()}
          disabled={busy}
          style={st.libraryHit}
          testID="scan-capture-library"
          accessibilityRole="button"
          accessibilityLabel={t("profileHub.scanCapturePickLibrary")}
        >
          <View style={st.libraryBtn}>
            <Ionicons name="images-outline" size={22} color="#86A7D2" />
            <Text allowFontScaling={false} style={[st.libraryLabel, { fontFamily: theme.mediumFont }]}>
              {t("profileHub.scanCapturePickLibrary")}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {photoSheets}
    </View>
  );
}

function tipLinesAreFront(step: ScanCaptureStep, uri: string | null): boolean {
  return step === "front" && !uri;
}

const st = StyleSheet.create({
  rail: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 36,
    position: "relative",
    height: 26,
  },
  railLine: {
    position: "absolute",
    left: 49,
    right: 49,
    top: 12,
    height: 2,
    backgroundColor: "#07256D",
  },
  railItem: { width: 26, height: 26, alignItems: "center", justifyContent: "center", zIndex: 1 },
  railDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  railDotActive: {
    backgroundColor: "#07256D",
    borderWidth: 2,
    borderColor: "#00B8FF",
    shadowColor: "#00B8FF",
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  railDotIdle: {
    backgroundColor: "#07256D",
    borderWidth: 0,
  },
  railNum: { fontSize: 13 },
  railNumActive: { color: "#00B8FF" },
  railNumIdle: { color: "rgba(0, 184, 255, 0.5)" },
  guideFrame: {
    alignSelf: "center",
    marginTop: 8,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#071433",
  },
  guideImage: {
    width: "100%",
    height: "100%",
  },
  tipBanner: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 370,
    minHeight: 44,
    marginTop: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#07256D",
    backgroundColor: "#030A17",
    padding: 10,
    justifyContent: "center",
    alignItems: "center",
    boxShadow: "0px 0px 30px 0px #0048FF80 inset",
  },
  tipInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    maxWidth: "100%",
  },
  tipInnerCentered: { width: "100%" },
  tipCheck: { width: 22, height: 22, flexShrink: 0 },
  tipTextCol: { flexShrink: 1, gap: 2 },
  tipTextColCentered: { width: "100%", alignItems: "center" },
  tipText: { fontSize: 14, color: "#FFFFFF", textAlign: "left" },
  tipTextCentered: { textAlign: "center", width: "100%" },
  controls: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  thumbWrap: { width: 56, height: 56 },
  libraryHit: { width: 56, alignItems: "center", justifyContent: "center" },
  libraryBtn: { alignItems: "center", gap: 2 },
  libraryLabel: { fontSize: 11, color: "#86A7D2" },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#07256D",
    backgroundColor: "#071433",
  },
  thumbEmpty: { opacity: 0.55 },
  thumbBadge: {
    position: "absolute",
    right: -4,
    top: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#00B8FF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  thumbBadgeText: { fontSize: 11, color: "#06204F" },
  shutterHit: { width: 88, height: 88, alignItems: "center", justifyContent: "center" },
  shutter: { width: 88, height: 88 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "flex-end",
    padding: 16,
  },
  sheetCard: {
    borderRadius: 16,
    backgroundColor: "#0A1638",
    borderWidth: 1,
    borderColor: "#07256D",
    overflow: "hidden",
  },
  galleryTitle: {
    fontSize: 16,
    color: "#FFFFFF",
    textAlign: "center",
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  galleryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 8,
    justifyContent: "center",
  },
  galleryCell: { width: 96, gap: 6, alignItems: "center" },
  galleryThumb: {
    width: 96,
    height: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#07256D",
    backgroundColor: "#071433",
  },
  galleryLabel: { fontSize: 11, color: "#A9C1F5", textAlign: "center" },
  sheetBtn: {
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#1A2F6B",
  },
  sheetBtnText: { fontSize: 16, color: "#FFFFFF", textAlign: "center" },
  sheetBtnDanger: { fontSize: 16, color: "#FF6B5E", textAlign: "center" },
  sheetBtnCancel: { fontSize: 16, color: "#86A7D2", textAlign: "center" },
  previewBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  previewImage: { width: "100%", height: "75%" },
  reviewBody: { fontSize: 14, lineHeight: 20, color: "#86A7D2", marginTop: 8, marginBottom: 16 },
  reviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  reviewCell: { width: "47%", gap: 8 },
  reviewThumb: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#07256D",
    backgroundColor: "#071433",
  },
  reviewEmpty: { opacity: 0.4 },
  reviewLabel: { fontSize: 13, color: "#A9C1F5" },
  rotateScreen: {
    width: "100%",
  },
  rotateScrollContent: {
    paddingBottom: 28,
  },
  rotateSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#86A7D2",
    textAlign: "center",
    marginTop: 2,
    marginBottom: 6,
  },
  trimReviewBlock: {
    width: "100%",
    gap: 12,
  },
  trimPreviewOuter: {
    width: "100%",
    marginBottom: 0,
  },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(3, 10, 23, 0.35)",
    zIndex: 3,
  },
  countdownNumber: {
    fontSize: 88,
    lineHeight: 96,
    color: "#FFFFFF",
    textShadowColor: "rgba(0, 184, 255, 0.65)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  devJumpRow: {
    marginTop: 4,
    width: "100%",
    flexDirection: "row",
    justifyContent: "center",
    gap: 16,
  },
  devJumpBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  devJumpText: {
    fontSize: 12,
    color: "#5B8CFF",
  },
  rotateColumn: {
    alignSelf: "center",
  },
  rotateHeroStack: {
    position: "relative",
    alignItems: "center",
  },
  rotateHero: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
    backgroundColor: "#030A17",
  },
  rotateHeroFade: {
    ...StyleSheet.absoluteFillObject,
  },
  rotateRingWrap: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 2,
  },
  rotateChecklist: {
    marginTop: 14,
    width: "100%",
    gap: 12,
    paddingHorizontal: 0,
  },
  rotateTipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rotateTipTick: { width: 22, height: 22 },
  rotateTipText: { flex: 1, fontSize: 15, color: "#FFFFFF" },
  rotateActions: {
    marginTop: 18,
    width: "100%",
    gap: 12,
  },
  rotateUploadBtn: {
    alignSelf: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  rotateUploadText: {
    fontSize: 14,
    color: "#86A7D2",
    textDecorationLine: "underline",
  },
});
