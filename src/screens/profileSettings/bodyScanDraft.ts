import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

const DRAFT_KEY = "xevo.bodyScan.draft.v1";
const DRAFT_DIR = `${FileSystem.documentDirectory ?? ""}body-scan-draft/`;

/** Mirrors ScanCapturePhase — kept local to avoid a circular import with CaptureFlow. */
export type BodyScanDraftPhase =
  | "capture"
  | "review"
  | "rotate"
  | "processing"
  | "modelView"
  | "complete";

export type BodyScanDraft = {
  stepIndex: number;
  phase: BodyScanDraftPhase;
  photoUris: (string | null)[];
  videoUri: string | null;
  updatedAt: number;
};

const STEPS = ["front", "right", "back", "left"] as const;

async function ensureDraftDir(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const info = await FileSystem.getInfoAsync(DRAFT_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DRAFT_DIR, { intermediates: true });
  }
}

/** Copy a transient picker/camera URI into durable app documents. */
async function persistAsset(uri: string | null | undefined, basename: string): Promise<string | null> {
  if (!uri) return null;
  if (!FileSystem.documentDirectory) return uri;
  try {
    await ensureDraftDir();
    const extMatch = /\.([a-z0-9]+)(?:\?|$)/i.exec(uri);
    const ext = extMatch?.[1]?.toLowerCase() ?? (basename.startsWith("video") ? "mp4" : "jpg");
    const dest = `${DRAFT_DIR}${basename}.${ext}`;
    if (uri === dest) return dest;
    const existing = await FileSystem.getInfoAsync(dest);
    if (existing.exists) {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    }
    await FileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch {
    return uri;
  }
}

export async function loadBodyScanDraft(): Promise<BodyScanDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BodyScanDraft;
    if (!parsed || !Array.isArray(parsed.photoUris)) return null;
    const photos = [...parsed.photoUris];
    while (photos.length < 4) photos.push(null);
    return {
      stepIndex: Math.max(0, Math.min(3, Number(parsed.stepIndex) || 0)),
      phase: (parsed.phase as BodyScanDraftPhase) || "capture",
      photoUris: photos.slice(0, 4),
      videoUri: parsed.videoUri ?? null,
      updatedAt: parsed.updatedAt || Date.now(),
    };
  } catch {
    return null;
  }
}

export function draftHasMedia(draft: Pick<BodyScanDraft, "photoUris" | "videoUri"> | null | undefined): boolean {
  if (!draft) return false;
  return Boolean(draft.videoUri) || draft.photoUris.some(Boolean);
}

export async function saveBodyScanDraft(input: {
  stepIndex: number;
  phase: BodyScanDraftPhase;
  photoUris: (string | null)[];
  videoUri: string | null;
}): Promise<BodyScanDraft | null> {
  try {
    const photos = await Promise.all(
      STEPS.map((step, i) => persistAsset(input.photoUris[i], `photo-${step}`))
    );
    const videoUri = await persistAsset(input.videoUri, "video-360");
    // Don't resume into a live recording UI.
    let phase: BodyScanDraftPhase = input.phase;
    if (phase === "complete") phase = "modelView";
    const draft: BodyScanDraft = {
      stepIndex: input.stepIndex,
      phase: phase === "capture" && !photos.some(Boolean) && !videoUri ? "capture" : phase,
      photoUris: photos,
      videoUri,
      updatedAt: Date.now(),
    };
    // Never keep a media-less draft (including leftover terminal phases from old skips).
    if (!draftHasMedia(draft)) {
      await clearBodyScanDraft();
      return null;
    }
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return draft;
  } catch {
    return null;
  }
}

export async function clearBodyScanDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
  try {
    if (!FileSystem.documentDirectory) return;
    const info = await FileSystem.getInfoAsync(DRAFT_DIR);
    if (info.exists) {
      await FileSystem.deleteAsync(DRAFT_DIR, { idempotent: true });
    }
  } catch {
    /* ignore */
  }
}
