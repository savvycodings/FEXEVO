import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  Image,
  Platform,
  Alert,
  StatusBar,
  Pressable,
  BackHandler,
  InteractionManager,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useState, useContext, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react'
import { ThemeContext } from '../context'
import { useSessionData } from '../context/SessionDataContext'
import {
  ensureCorrectionNotificationPermission,
  notifyCorrectionImagesReady,
} from '../lib/correctionImageNotifications'
import { DOMAIN } from '../../constants'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
// expo-file-system v19 moved cacheDirectory/copyAsync/etc. to /legacy.
import * as FileSystem from 'expo-file-system/legacy'
import { Video, ResizeMode } from 'expo-av'
import { getThumbnailAsync } from '../lib/videoThumbnails'
import Ionicons from '@expo/vector-icons/Ionicons'
import FeatherIcon from '@expo/vector-icons/Feather'
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Rect,
  Circle,
  G,
  Path,
  ClipPath,
  Filter,
  FeGaussianBlur,
} from 'react-native-svg'
import { authClient } from '../lib/auth-client'
import { formatApiError } from '../lib/formatApiError'
import { LinearGradient } from 'expo-linear-gradient'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  type CompositeNavigationProp,
  type RouteProp,
} from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type {
  AICoachTabStackParamList,
  MainStackParamList,
  UserShotDeclaration,
} from '../navigation/types'
import { takeSelfAnalyzeShot } from '../lib/pendingSelfAnalyzeShot'
import { setAiCoachFlowActive } from '../lib/aiCoachFlowHeader'
import { useSetShellHeaderOverride } from '../lib/shellHeaderOverride'
import { useTranslation } from 'react-i18next'
import { LocalSvgAsset } from '../components/LocalSvgAsset'
import InCardRecorder from '../components/InCardRecorder'
import { ShotDetailsPicker } from '../components/ShotDetailsPicker'
import { LOADING_OVERLAY_SCRIM } from '../constants/loadingVideoFullscreen'
import {
  AICoachCoachReviewBanner,
  type AICoachAssignedCoach,
} from '../components/AICoachCoachReviewBanner'
import { hasProfileImage, profileImageToAbsoluteUri } from '../lib/defaultProfilePicture'
import { VideoFrameCarousel, normalizeThumbnailImageUri } from '../components/VideoFrameCarousel'
import { ContactFrameGrid } from '../components/ContactFrameGrid'
import { type ResultSectionId } from '../components/ResultSectionPill'
import { TechniqueResults } from './techniqueResults/TechniqueResults'
import { AnalysisOverview } from './techniqueResults/AnalysisOverview'
import { Smart3DView } from './techniqueResults/Smart3DView'
import { startHologram } from '../lib/hologramJob'
import { proLibraryVideoUrl, resolveMediaUrl, resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import {
  BiggestMistakesView,
  mistakeFocusOrder,
  type MistakeId,
} from './techniqueResults/BiggestMistakesView'
import type { BodyPartId } from './techniqueResults/jointIcons'
import { compareMetricsFromSummary } from './techniqueResults/shotHistory'
import { SuggestedDrillsPage } from './techniqueResults/SuggestedDrillsPage'
import { CompareWithPro } from './techniqueResults/CompareWithPro'
import { ViewAnglesPage, type ViewJoint } from './techniqueResults/ViewAnglesPage'
import { ActionPlanPage } from './techniqueResults/ActionPlanPage'
import { ShotVsIdealView } from './techniqueResults/ShotVsIdealView'
import { TrackProgressView } from './techniqueResults/TrackProgressView'
import { CoachHome } from './coachHome/CoachHome'
import { TrimClipPreview, type TrimClipPreviewHandle } from '../components/TrimClipPreview'
import { ProLibraryGradientProgressBar } from '../components'
import { TechniqueAnalysisVideoPanel } from '../components/TechniqueAnalysisVideoPanel'
import { CorrectionVideoCompare } from '../components/CorrectionVideoCompare'
import { useMagicShotJob } from '../lib/magicShotJob'
import { PaddlePongGame } from '../components/PaddlePongGame'
import { AnalyzingDashSpinner } from '../components/AnalyzingDashSpinner'
import { CorrectionRegenerateModal } from '../components/CorrectionRegenerateModal'
import { SentToSupportModal } from '../components/SentToSupportModal'
import { GlowButton, PrimaryFill, SECONDARY_BUTTON, UI } from '../components/ui'
import { CorrectionImageWithLoader } from '../components/CorrectionImageWithLoader'
import { PhysicalMetricsSection } from '../components/physicalMetrics/PhysicalMetricsSection'
import {
  BodyMobilitySection,
  type BodyMobilityPayload,
} from '../components/bodyMobility/BodyMobilitySection'
import { MotionEvidenceSection } from '../components/biomechanics/MotionEvidenceSection'
import {
  parsePhysicalMetricsFromAnalysis,
  type PhysicalHistoryItem,
} from '../lib/physicalMetrics'
import { parseBiomechanicsSummary } from '../lib/biomechanicsSummary'
import { CoachStrengthFocusInsightCards } from '../components/CoachStrengthFocusInsightCards'
import {
  CoachAnalysisAccordions,
  CoachDoneWellSection,
} from '../components/CoachAnalysisAccordions'
import { buildCoachInsightCardsContent } from '../lib/coachInsightCards'
import { pickCoachAnalysisLocale, filterLegacyCoachPlaceholderLines } from '../lib/coachLocaleAnalysis'
import { stripCoachRichMarkers } from '../lib/coachRichText'
import { stripTrainClipIndexSuffix } from '../lib/trainShotDisplay'
import { normalizePoseData, resolveTotalFrames, type PoseFrameRow } from '../lib/techniquePose'
import {
  headlineScoreFromAnalysis,
  storedAiBreakdownToPercent,
  storedAiConfidenceToPercent,
} from '../lib/techniqueScoreDisplay'
import {
  clampClipRangeMs,
  MAX_ANALYZE_CLIP_MS,
  MIN_ANALYZE_CLIP_MS,
} from '../lib/techniqueClipLimits'
import { LOW_RESOLUTION_ERROR, uploadTechniqueVideo } from '../lib/techniqueVideoUpload'

/** Short side must be at least 720px (720p). Unknown sizes are left for the server. */
const MIN_UPLOAD_SHORT_SIDE = 720

function assetBelowMinResolution(width?: number | null, height?: number | null): boolean {
  if (width == null || height == null || width <= 0 || height <= 0) return false
  return Math.min(width, height) < MIN_UPLOAD_SHORT_SIDE
}
import { TEST_IDS } from '../lib/testIds'

const { width: SCREEN_WIDTH } = Dimensions.get('window')
const HORIZONTAL_PADDING = 24
/** Tighter content column on results — keeps video + text on one aligned edge. */
const STEP3_HORIZONTAL_PADDING = 16
const FRAME_WIDTH = SCREEN_WIDTH - HORIZONTAL_PADDING * 2
const FRAME_ASPECT = 9 / 16
const FRAME_HEIGHT = FRAME_WIDTH / FRAME_ASPECT
/** Upload step: bar slightly narrower than the “Uploading your video” caption line. */
/** Short bar under the upload icon (design: ~90pt). */
const UPLOAD_PROGRESS_TRACK_WIDTH = 92
const STROKE_WIDTH = 4
const FRAME_RADIUS = 24
/** Set Clip hint card thumbnail. */
/** Design: 42×42 thumbnail, radius 10, 2px #0BF border. */
const STEP2_THUMB = 42
const STEP2_TRASH_ICON = '#0A1E5C'
const GRADIENT_COLORS = ['#0022FF', '#00BBFF', '#00BBFF', '#0022FF']
const GRADIENT_STOPS = ['0%', '30%', '70%', '100%']
const SCROLLUI_IMAGE = require('../../assets/scrollui.png')
const COURT_IMAGE = require('../../assets/court.png')
const BALL_IMAGE = require('../../assets/ball.png')
const HOWTO_RIGHT1_IMAGE = require('../../assets/howto/right1.png')
const HOWTO_RIGHT2_IMAGE = require('../../assets/howto/right2.png')
const HOWTO_X1_IMAGE = require('../../assets/howto/x1.png')
const HOWTO_X2_IMAGE = require('../../assets/howto/x2.png')
const LOADING_VIDEO_CLIP = require('../../assets/loadingvideo/loadingvideo.mp4')
const COACH_PILL_OUT_X = 46
const COACH_PILL_OUT_Y = 8
const CATEGORY_ICON_TECHNIQUE = require('../../assets/afteranylize/technique.svg')
const CATEGORY_ICON_OUTCOME = require('../../assets/afteranylize/outcome.svg')
const CATEGORY_ICON_TACTICS = require('../../assets/afteranylize/tactics.svg')
const HOWTO_HIDE_KEY = 'technique_hide_howto_prompt'
const CHOOSE_FILE_ICON = require('../../assets/aicoach/choosefileicon.svg')
const FAIL_ICON = require('../../assets/aicoach/failicon.png')
const FAIL_MOTION_VIDEO = require('../../assets/aicoach/failmotion.mp4')
const UPLOADING_STEP_ICON = require('../../assets/actiities/uploading.svg')
const ANALYSIS_COMPLETE_ICON = require('../../assets/game/complete.svg')
const XEVO_GAME_LOGO = require('../../assets/game/xevologo.png')
/** xevologo.png is 164x69; a box of the same aspect leaves no empty space beside the logo. */
const XEVO_GAME_LOGO_ASPECT = 164 / 69
const CHALLENGE_FONT_SIZE = 15
const CHALLENGE_MIN_SCALE = 0.7
/** Must match `analysisLoadingTopCta` paddingHorizontal. */
const CHALLENGE_SIDE_PADDING = 20
/**
 * failmotion video is a square; side energy reaches the L/R edges.
 * Slightly overscale past the overlay width so soft edges still hit the screen
 * (exact 1:1 leaves a visual gap on some devices).
 * failicon nests in the center void — kept smaller than the energy circle.
 */
const FAIL_MOTION_TO_OVERLAY = 1.16
const FAIL_ICON_TO_MOTION = 0.54
/** Visible stack height relative to motion (motion can overflow; overlay clips). */
const FAIL_STACK_TO_MOTION = 0.78
const CORRECTION_MODE_ICON_GREY = '#6B7F9E'
const CORRECTION_MODE_ICON_ACTIVE = '#00BBFF'
/** Matches Summary Category / Level / Shot gradient ring */
const STEP3_CARD_GRADIENT_COLORS = [
  '#006EFF',
  'rgba(0, 110, 255, 0)',
  '#006EFF',
  'rgba(0, 110, 255, 0)',
] as const
const STEP3_CARD_GRADIENT_LOCATIONS = [0, 0.33, 0.66, 1] as const
/** Toggle to show dev pose actions again */
const SHOW_GENERATE_POSES_TEST = false
const SHOW_GENERATE_FAL_FLUX = false
/**
 * When true, show ComfyUI correction path (server must have COMFYUI_* env + reachable Comfy).
 * Baked in at build time (EAS `env` overrides `app/.env` for dev clients). Default off.
 */
const SHOW_COMFY_CORRECTIONS =
  String(process.env.EXPO_PUBLIC_SHOW_COMFY_CORRECTIONS ?? '')
    .trim()
    .toLowerCase() === 'true'

/**
 * Upload resolution caps everything the analysis and correction pipelines can do, so ask for
 * the untranscoded original. `Current` stops Photos handing back a re-encoded, downscaled
 * copy of an iCloud asset (iOS only; ignored elsewhere).
 */
const VIDEO_PICKER_OPTIONS = {
  mediaTypes: ImagePicker.MediaTypeOptions.Videos,
  quality: 1,
  videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
} as const
const VIDEO_LIBRARY_PICKER_OPTIONS = {
  ...VIDEO_PICKER_OPTIONS,
  allowsEditing: false,
  preferredAssetRepresentationMode:
    ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
} as const
/**
 * Step 3 still-image generate CTAs (Gemini / fal / Comfy corrected poses).
 * Handlers and routes stay; this round is Generate Video only in the UI.
 */
const SHOW_STEP3_STILL_GENERATE_BUTTONS = false
/**
 * Legacy correction providers (Gemini + fal.ai) — chips, retry buttons, and the
 * primary "Generate Corrected Poses" button (which historically routed to Gemini).
 * Default OFF so testing the Comfy/Qwen path is unambiguous: no silent fallbacks,
 * no buttons that route to third-party. Set `EXPO_PUBLIC_ENABLE_LEGACY_CORRECTIONS=true`
 * in `app/.env` to bring them back for A/B comparison.
 */
const SHOW_LEGACY_CORRECTIONS =
  process.env.EXPO_PUBLIC_ENABLE_LEGACY_CORRECTIONS === 'true'
/** Must stay in sync with `coachBannerSlot` (minHeight + vertical padding). */
const COACH_BANNER_SLOT_H = 96
const COACH_BANNER_SLOT_PADDING_V = 6 + 2
/**
 * Main tab bar already applies bottom safe area (`main.tsx` tabBarBottomPad = insets.bottom + 10).
 * Tab scene content sits above the bar — adding full `insets.bottom` again was double-counting and
 * left a large empty gap above the tab bar.
 */
const TAB_SCENE_SCROLL_BOTTOM_PAD = 20
/** Step 1 upload box uses tighter side padding than other steps so it takes more width. */
const STEP1_HORIZONTAL_PADDING = 14
/**
 * Gap between the step 1 upload frame and the tab bar. The tab bar is laid out below the scene,
 * not over it, so the measured `scrollBody` already ends at the nav; reserving the nav height
 * again left a large empty band above it.
 */
const STEP1_BOTTOM_GAP = 14
const LEVEL_OPTIONS = [
  'Beginner',
  'High Beginner',
  'Low Intermediate',
  'Intermediate',
  'High Intermediate',
  'Low Advanced',
  'Advanced',
  'High Advanced',
  'Competition/Open',
  'Other',
]
const RANKING_ORG_OPTIONS = [
  'Playtomic',
  'Redpadel',
  'USPA',
  'Spain Federation',
  'Play by Point',
]
const FRAME_SNAP_POINTS = 31
/** Saved-clips list under Set Clip; off per design (kept for a possible multi-clip return). */
const SHOW_CLIPS_LIST = false
const CAROUSEL_FRAMES_EVERY = 5
const CAROUSEL_FPS = 30
type TechniqueClip = {
  id: string
  startMs: number
  endMs: number
}

type RunAnalysisOptions = {
  navigateOnDone?: boolean
  resetState?: boolean
}

type HowToAction = 'record' | 'gallery' | 'cloud'

type CorrectionModeIconProps = {
  color: string
  strokeOpacity?: number
}

function DragModeIcon({ color, strokeOpacity = 1 }: CorrectionModeIconProps) {
  return (
    <Svg width={26} height={26} viewBox="0 0 32 32" fill="none">
      <G clipPath="url(#drag_clip_a)">
        <Rect
          x={3}
          y={29.5}
          width={27}
          height={27}
          rx={8}
          transform="rotate(-90 3 29.5)"
          stroke={color}
          strokeOpacity={strokeOpacity}
        />
      </G>
      <Path
        d="M16 22L16 10"
        stroke={color}
        strokeOpacity={strokeOpacity}
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <G clipPath="url(#drag_clip_b)">
        <Rect
          width={27}
          height={27}
          rx={8}
          transform="matrix(-4.37114e-08 -1 -1 4.37114e-08 29 29.5)"
          stroke={color}
          strokeOpacity={strokeOpacity}
          strokeWidth={3}
        />
      </G>
      <Defs>
        <ClipPath id="drag_clip_a">
          <Rect width={30} height={15} fill="white" transform="translate(1 31) rotate(-90)" />
        </ClipPath>
        <ClipPath id="drag_clip_b">
          <Rect width={30} height={15} fill="white" transform="matrix(-4.37114e-08 -1 -1 4.37114e-08 31 31)" />
        </ClipPath>
      </Defs>
    </Svg>
  )
}

/** Retrieval metrics on analysis — includes `shot_hypothesis` for this clip from embeddings/pose. */
type TechniqueRetrievalMetrics = {
  shot_hypothesis?: {
    stroke_label?: string | null
    stroke_preset?: string | null
    category?: string | null
    skill_level?: string | null
  }
}

/** `correctedImage`: API/data URIs (string), native `require()` id (number), or Expo/web `{ uri, width, height }` */
type CorrectionPairRow = {
  frame: number
  originalImage: string
  correctedImage: string | number | ImageSourcePropType
}

type CorrectionVideoRow = {
  frame: number
  startImage: string
  video: string
  poseVideo?: string
  /** Span of the upload the correction was generated from, for aligning the compare sides. */
  windowStartMs?: number | null
  windowEndMs?: number | null
}

function isUsableCorrectionImageUri(uri: string): boolean {
  const u = typeof uri === 'string' ? uri.trim() : ''
  if (u.length < 12) return false
  return (
    u.startsWith('http://') ||
    u.startsWith('https://') ||
    u.startsWith('data:image/') ||
    u.startsWith('file:') ||
    u.startsWith('/uploads/')
  )
}

function isValidCorrectedSource(v: string | number | ImageSourcePropType): boolean {
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    const uri = (v as { uri?: unknown }).uri
    return typeof uri === 'string' && uri.trim().length > 0
  }
  const s = typeof v === 'string' ? v.trim() : ''
  if (s.length === 0) return false
  if (isUsableCorrectionImageUri(s)) return true
  /** Webpack / Metro: `require('./x.png')` is often a string URL or path, not a number */
  if (s.startsWith('/') || s.startsWith('blob:')) return true
  if (/^https?:\/\//i.test(s)) return true
  if (/\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(s)) return true
  return false
}

/** URI string, Metro `require()` id, or `{ uri }` object from some bundlers — for `<Image source={…} />`. */
function toImageSource(uriOrModule: string | number | ImageSourcePropType): ImageSourcePropType {
  if (typeof uriOrModule === 'number') return uriOrModule
  if (typeof uriOrModule === 'object' && uriOrModule !== null && !Array.isArray(uriOrModule)) {
    const raw = uriOrModule as { uri?: string }
    if (typeof raw.uri === 'string') {
      const u = raw.uri
      if (typeof window !== 'undefined' && u.startsWith('/') && !u.startsWith('//')) {
        return { ...raw, uri: `${window.location.origin}${u}` } as ImageSourcePropType
      }
    }
    return uriOrModule as ImageSourcePropType
  }
  if (typeof uriOrModule !== 'string') {
    return uriOrModule as ImageSourcePropType
  }
  const s = uriOrModule.trim()
  if (s.startsWith('/uploads/')) {
    const base = DOMAIN.replace(/\/+$/, '')
    return { uri: `${base}${s}` }
  }
  if (s.startsWith('/') || /^https?:\/\//i.test(s) || s.startsWith('blob:')) {
    if (typeof window !== 'undefined' && s.startsWith('/') && !s.startsWith('//')) {
      return { uri: `${window.location.origin}${s}` }
    }
    return { uri: s }
  }
  return { uri: s }
}

function toMediaUri(path: string): string {
  const s = path.trim()
  if (s.startsWith('/uploads/')) {
    return `${DOMAIN.replace(/\/+$/, '')}${s}`
  }
  return s
}

/** Bundled test “corrected” frames — use `require()` ids so web/native both work (no `resolveAssetSource`). */
const TEST_CORRECTED_SOURCES = [
  require('../../assets/testimgegen/1.png'),
  require('../../assets/testimgegen/2.png'),
  require('../../assets/testimgegen/3.png'),
  require('../../assets/testimgegen/4.png'),
  require('../../assets/testimgegen/5.png'),
] as const

/** Drop failed generations (duplicate original, empty URL, or non-loadable URI) so we do not show blank thumbs. */
function filterValidCorrectionPairs(rows: CorrectionPairRow[]): CorrectionPairRow[] {
  return rows.filter((c) => {
    if (!isValidCorrectedSource(c.correctedImage)) return false
    if (!isUsableCorrectionImageUri(c.originalImage)) return false
    if (typeof c.correctedImage === 'string' && c.correctedImage === c.originalImage) return false
    return true
  })
}

function SideBySideModeIcon({ color, strokeOpacity = 1 }: CorrectionModeIconProps) {
  return (
    <Svg width={26} height={26} viewBox="0 0 30 31" fill="none">
      <Rect x={16.5781} y={10.5} width={9} height={9} rx={3} stroke={color} strokeOpacity={strokeOpacity} strokeWidth={2} />
      <Rect x={4.42188} y={10.5} width={9} height={9} rx={3} stroke={color} strokeOpacity={strokeOpacity} strokeWidth={2} />
      <Path
        d="M19.4211 29.5C22.1655 29.5 23.5378 29.5 24.6366 29.1C26.4785 28.4297 27.9297 26.9785 28.6 25.1366C29 24.0378 29 22.6655 29 19.9211M10.5789 29.5C7.83449 29.5 6.46225 29.5 5.36345 29.1C3.52141 28.4297 2.07038 26.9785 1.39993 25.1366C1 24.0378 1 22.6655 1 19.9211M10.5789 1.5C7.83449 1.5 6.46225 1.5 5.36345 1.89993C3.52141 2.57037 2.07038 4.02142 1.39993 5.86345C1 6.96226 1 8.33448 1 11.079M19.4211 1.5C22.1655 1.5 23.5378 1.5 24.6366 1.89993C26.4785 2.57037 27.9297 4.02142 28.6 5.86345C29 6.96226 29 8.33448 29 11.079"
        stroke={color}
        strokeOpacity={strokeOpacity}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export function Technique() {
  const { t, i18n } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const { invalidate: invalidateSessionData } = useSessionData()
  const { data: session } = authClient.useSession()
  const navigation =
    useNavigation<
      CompositeNavigationProp<
        NativeStackNavigationProp<AICoachTabStackParamList, 'AICoachMain'>,
        NativeStackNavigationProp<MainStackParamList>
      >
    >()
  const route = useRoute<RouteProp<AICoachTabStackParamList, 'AICoachMain'>>()
  const insets = useSafeAreaInsets()
  const { width: winW, height: winH } = useWindowDimensions()
  /** Shrinks the loading-screen challenge line so it stays on one row on narrow phones. */
  const [challengeScale, setChallengeScale] = useState(1)
  const challengeFontSize = CHALLENGE_FONT_SIZE * challengeScale
  const challengeLogoH = Math.round(challengeFontSize * 1.3)
  const [scrollBodyH, setScrollBodyH] = useState(0)
  const [step, setStep] = useState(1)
  const [dominantHand, setDominantHand] = useState<'left' | 'right' | null>(null)
  const [courtSide, setCourtSide] = useState<'left' | 'right' | null>(null)
  const [hasRanking, setHasRanking] = useState<boolean | null>(null)
  const [level, setLevel] = useState<string | null>(null)
  const [rankingOrg, setRankingOrg] = useState<string | null>(null)
  const [rankingValue, setRankingValue] = useState('')
  const [uploading, setUploading] = useState(false)
  /** Record flow: live camera preview inside the step-1 card (replaces the system camera). */
  const [inCardRecording, setInCardRecording] = useState(false)
  /** Existing-user homepage once we know they have a completed analysis. */
  const [homeHasHistory, setHomeHasHistory] = useState<boolean | null>(null)
  /** After upload: declare shot category / type / camera angle before Set Clip. */
  const [shotPickerOpen, setShotPickerOpen] = useState(false)
  /** Set Clip's Back reopens the picker on Camera with the declared shot restored. */
  const [shotPickerStart, setShotPickerStart] = useState<'shot' | 'camera'>('shot')
  /**
   * Contact step after Set Clip's Next: cropped frame + ‹ › to confirm impact, then shot picker.
   * Kept mounted under the grid so Back restores the player and timeline.
   */
  const [contactStepOpen, setContactStepOpen] = useState(false)
  const step2ScrollRef = useRef<any>(null)
  useEffect(() => {
    if (!contactStepOpen) return
    // The step replaces the content the user scrolled through to reach Next.
    const raf = requestAnimationFrame(() => step2ScrollRef.current?.scrollTo?.({ y: 0, animated: false }))
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setContactStepOpen(false)
      return true
    })
    return () => {
      cancelAnimationFrame(raf)
      sub.remove()
    }
  }, [contactStepOpen])
  /** Set when the shot picker finishes; the effect below starts the analysis with the new shot. */
  const [analyzeAfterShot, setAnalyzeAfterShot] = useState(false)
  useEffect(() => {
    if (!analyzeAfterShot || shotPickerOpen) return
    setAnalyzeAfterShot(false)
    setContactStepOpen(false)
    // Runs after the render that stored the shot, so the request carries it.
    void runAnalysis(undefined, { navigateOnDone: true, resetState: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyzeAfterShot, shotPickerOpen])
  const [sendVideoToCoach, setSendVideoToCoach] = useState(false)
  const sendVideoToCoachRef = useRef(false)
  useEffect(() => {
    sendVideoToCoachRef.current = sendVideoToCoach
  }, [sendVideoToCoach])
  const [userShot, setUserShot] = useState<UserShotDeclaration | null>(null)
  const pickVideoRef = useRef<(() => Promise<void>) | null>(null)
  const pickerBusyRef = useRef(false)
  /** Capture to start once the how-to Modal has fully left the screen (iOS can't present over it). */
  const afterHowToDismissRef = useRef<(() => void) | null>(null)
  const afterHowToTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pickGalleryRef = useRef<(() => Promise<void>) | null>(null)
  const uploadVideoRef = useRef<((uri: string, fileName: string, mimeType: string) => Promise<void>) | null>(null)
  const [assignedCoach, setAssignedCoach] = useState<AICoachAssignedCoach | null>(null)
  const [coachBannerLoaded, setCoachBannerLoaded] = useState(false)
  const coachFetchGeneration = useRef(0)
  const sessionUserIdRef = useRef<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null)
  const [localVideoUri, setLocalVideoUri] = useState<string | null>(null)
  const [uploadedVideoId, setUploadedVideoId] = useState<string | null>(null)
  const [videoDurationSeconds, setVideoDurationSeconds] = useState<number | null>(null)
  const [analysisId, setAnalysisId] = useState<string | null>(null)
  /** Which results sub-page is showing. Does not reload analysis. */
  const [resultSection, setResultSection] = useState<ResultSectionId>('smartFocus')
  const [resultsDetail, setResultsDetail] = useState<
    'overview' | 'pose' | 'compare' | 'drills' | 'shotVsIdeal' | 'trackProgress' | 'mistakes'
  >('overview')
  const [shotVsIdealJoint, setShotVsIdealJoint] = useState<ViewJoint>('elbow')
  /** Body part to open inside Smart 3D (Priority Fixes / Action Plan); null = main 3D stage. */
  const [smart3dPart, setSmart3dPart] = useState<BodyPartId | null>(null)
  /** Smart 3D layer to land on (Action Plan fixes → Ideal Form). */
  const [smart3dLayer, setSmart3dLayer] = useState<'player' | 'pro' | 'overlay'>('player')
  const [poseReturn, setPoseReturn] = useState<'overview' | 'compare' | 'drills'>('overview')
  /** Where Drill exercises back should land (shotVsIdeal / compare / pose / …). */
  const [drillsReturn, setDrillsReturn] = useState<
    'overview' | 'pose' | 'compare' | 'shotVsIdeal' | 'trackProgress' | 'mistakes'
  >('compare')

  function openSmart3d(
    part: BodyPartId | null = null,
    returnTo: 'overview' | 'compare' | 'drills' = 'overview',
    layer: 'player' | 'pro' | 'overlay' = 'player'
  ) {
    setSmart3dPart(part)
    setSmart3dLayer(layer)
    setPoseReturn(returnTo)
    setResultsDetail('pose')
  }

  /** Action Plan Priority / Improve Next → Your Shot VS Ideal Form (not Smart 3D). */
  function openMistakeFix(id: ViewJoint) {
    setShotVsIdealJoint(id)
    setResultsDetail('shotVsIdeal')
  }

  function openDrills(
    returnTo: 'overview' | 'pose' | 'compare' | 'shotVsIdeal' | 'trackProgress' | 'mistakes' = 'compare'
  ) {
    setDrillsReturn(returnTo)
    setResultsDetail('drills')
  }
  const [smartFocusScrubbing, setSmartFocusScrubbing] = useState(false)
  const resultsScrollRef = useRef<ScrollView>(null)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  /** New analysis, or leaving results, always lands back on Overview. Tab switches do not. */
  useEffect(() => {
    setResultSection('smartFocus')
    setResultsDetail('overview')
  }, [analysisId, step])
  const resultSectionTabs = useMemo(
    () =>
      (
        [
          ['smartFocus', 'analysis.overview'],
          ['viewAngles', 'analysis.viewAngles'],
          ['actionPlan', 'analysis.hubActionPlan'],
        ] as const
      ).map(([id, key]) => ({ id, label: t(key) })),
    [t]
  )
  const onResultSectionChange = useCallback((id: ResultSectionId) => {
    setResultSection(id)
    resultsScrollRef.current?.scrollTo({ y: 0, animated: false })
  }, [])
  /** Mini paddle game over the analysis loading video. */
  const [paddleGameOpen, setPaddleGameOpen] = useState(false)
  /** Progress / finished chip on the game header while analysis runs. */
  const [analysisGameBanner, setAnalysisGameBanner] = useState<'progress' | 'finished' | null>(
    null
  )
  const paddleGameOpenRef = useRef(false)
  const [analysisJson, setAnalysisJson] = useState<any>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  /** Last-10 completed analyses with physical_metrics for Step 3 compare panel. */
  const [physicalHistory, setPhysicalHistory] = useState<PhysicalHistoryItem[]>([])
  /** Mid-clip You vs Ideal body mobility (Head/Shoulder/Wrist/Knee). */
  const [bodyMobility, setBodyMobility] = useState<BodyMobilityPayload | null>(null)
  /** Dense pose/YOLO overlay from /pose-overlay (not the 80-sample poll metrics). */
  const [overlayPoseFrames, setOverlayPoseFrames] = useState<PoseFrameRow[]>([])
  const [overlayTotalFrames, setOverlayTotalFrames] = useState<number | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  /** Full-tab failure UI (header + bottom nav stay visible). */
  const [processFailedVisible, setProcessFailedVisible] = useState(false)
  const [processFailedOverlayW, setProcessFailedOverlayW] = useState(0)
  const [sentToSupportVisible, setSentToSupportVisible] = useState(false)
  const trimPreviewRef = useRef<TrimClipPreviewHandle | null>(null)
  /** Frame index of the contact cell, measured with the same fps as the thumbnails. */
  const contactFrameRef = useRef<number | null>(null)
  /** Pixel dimensions from the trim preview `Video` — box height = f(width, aspect) so overlays stay aligned with decode geometry. */
  const [trimPreviewNaturalSize, setTrimPreviewNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  )
  const [markerProgress, setMarkerProgress] = useState(0.5)
  const [trimRange, setTrimRange] = useState<{ startMs: number; endMs: number }>({
    startMs: 0,
    endMs: 3000,
  })
  /** Same JPEG uri as the carousel center cell — updates when the slider moves. */
  const [step2CenterFrameUri, setStep2CenterFrameUri] = useState<string | null>(null)
  const [clips, setClips] = useState<TechniqueClip[]>([])
  const [geminiCorrectionImages, setGeminiCorrectionImages] = useState<CorrectionPairRow[]>([])
  const [falCorrectionImages, setFalCorrectionImages] = useState<CorrectionPairRow[]>([])
  const [comfyCorrectionImages, setComfyCorrectionImages] = useState<CorrectionPairRow[]>([])
  /** Which cached correction set to show (internal; no vendor labels in UI). */
  const [correctionImageSource, setCorrectionImageSource] = useState<
    'gemini' | 'fal' | 'comfy' | 'test'
  >('gemini')
  const [correctionsLoadingGemini, setCorrectionsLoadingGemini] = useState(false)
  const [correctionsLoadingFal, setCorrectionsLoadingFal] = useState(false)
  const [correctionsLoadingComfy, setCorrectionsLoadingComfy] = useState(false)
  const [correctionsLoadingTest, setCorrectionsLoadingTest] = useState(false)
  const [correctionsError, setCorrectionsError] = useState<string | null>(null)
  const [correctionsFalError, setCorrectionsFalError] = useState<string | null>(null)
  const [correctionsComfyError, setCorrectionsComfyError] = useState<string | null>(null)
  /** Set when the server measured the upload as too small for a good AI correction. */
  const [lowResolutionUpload, setLowResolutionUpload] = useState<{
    shortSide: number
    minimum: number
  } | null>(null)
  // Magic Shot UI is parked; keep the job hook only for optional Comfy correction video playback.
  const magicShot = useMagicShotJob(analysisId, SHOW_COMFY_CORRECTIONS && analysisJson?.status === 'completed')
  const correctionVideo: CorrectionVideoRow | null = magicShot.video
  const [correctionsTestError, setCorrectionsTestError] = useState<string | null>(null)
  /** Server-extracted video frames paired with bundled testimgegen PNGs (no AI gen) */
  const [testPoseCorrectionImages, setTestPoseCorrectionImages] = useState<CorrectionPairRow[]>([])
  const [activeCorrection, setActiveCorrection] = useState(0)

  const visibleGeminiCorrectionImages = useMemo(
    () => filterValidCorrectionPairs(geminiCorrectionImages),
    [geminiCorrectionImages]
  )
  const visibleFalCorrectionImages = useMemo(
    () => filterValidCorrectionPairs(falCorrectionImages),
    [falCorrectionImages]
  )
  const visibleComfyCorrectionImages = useMemo(
    () => filterValidCorrectionPairs(comfyCorrectionImages),
    [comfyCorrectionImages]
  )

  const correctionImages =
    correctionImageSource === 'fal'
      ? visibleFalCorrectionImages
      : correctionImageSource === 'comfy'
        ? visibleComfyCorrectionImages
        : correctionImageSource === 'test'
          ? testPoseCorrectionImages
          : visibleGeminiCorrectionImages
  const correctionsLoading =
    correctionsLoadingGemini ||
    correctionsLoadingFal ||
    correctionsLoadingComfy ||
    correctionsLoadingTest

  const correctionProviderCount =
    (visibleGeminiCorrectionImages.length > 0 ? 1 : 0) +
    (visibleFalCorrectionImages.length > 0 ? 1 : 0) +
    (SHOW_COMFY_CORRECTIONS && visibleComfyCorrectionImages.length > 0 ? 1 : 0) +
    (testPoseCorrectionImages.length > 0 ? 1 : 0)
  const canShowCorrectionSourceChips =
    (SHOW_LEGACY_CORRECTIONS || SHOW_COMFY_CORRECTIONS) && correctionProviderCount >= 2

  const [compareSplit, setCompareSplit] = useState(0.5)
  const [correctionViewMode, setCorrectionViewMode] = useState<'sideBySide' | 'drag'>('drag')
  const [regenerateModalVisible, setRegenerateModalVisible] = useState(false)
  const [regenerateFeedbackMessage, setRegenerateFeedbackMessage] = useState('')
  const [compareCardLayout, setCompareCardLayout] = useState<{
    width: number
    height: number
  } | null>(null)
  const [showHowToModal, setShowHowToModal] = useState(false)
  const [hideHowToNextTime, setHideHowToNextTime] = useState(false)
  const [skipHowToModal, setSkipHowToModal] = useState(false)
  const [pendingHowToAction, setPendingHowToAction] = useState<HowToAction | null>(null)
  /** Measured size of the "How to upload" modal card so the SVG inner-glow matches the upload box. */
  const [howToCardSize, setHowToCardSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const styles = getStyles(theme)

  /**
   * Height of the `scrollBody` region (below the optional coach banner).
   * Before `onLayout`, we estimate from window size. That estimate must subtract the coach
   * banner when step 1 shows it — otherwise `step1FrameDims` thinks the upload panel is ~100px
   * taller than reality and the frame can sit under the banner (Android especially).
   */
  const effectiveScrollBodyH = useMemo(() => {
    if (scrollBodyH > 0) return scrollBodyH
    const coachReserve =
      step === 1 && assignedCoach ? COACH_BANNER_SLOT_H + COACH_BANNER_SLOT_PADDING_V + 8 : 0
    return Math.max(280, winH - insets.top - insets.bottom - 88 - coachReserve)
  }, [scrollBodyH, winH, insets.top, insets.bottom, step, assignedCoach])

  /**
   * Upload panel fills the slot between the header (or coach banner) and the tab bar,
   * leaving `STEP1_BOTTOM_GAP` above the nav.
   */
  const step1FrameMeasured = step === 1 && scrollBodyH > 0
  const step1FrameDims = useMemo(() => {
    if (step !== 1) {
      const maxW = winW - HORIZONTAL_PADDING * 2
      return { w: maxW, h: Math.max(320, maxW * 1.34) }
    }
    const maxW = winW - STEP1_HORIZONTAL_PADDING * 2
    const paddingTop = 12
    const h = Math.max(260, Math.floor(effectiveScrollBodyH - paddingTop - STEP1_BOTTOM_GAP))
    return { w: maxW, h }
  }, [step, winW, effectiveScrollBodyH])
  /** Shrinks with height too, so the upload and record controls still fit when the coach banner shortens the frame. */
  const step1IconSize = Math.round(Math.min(130, step1FrameDims.w * 0.42, step1FrameDims.h * 0.28))

  const isScrubbingRef = useRef(false)
  const [trimCarouselScrubbing, setTrimCarouselScrubbing] = useState(false)
  const trimRangeInitializedRef = useRef(false)
  const pendingSeekProgressRef = useRef<number | null>(null)
  const seekTrimRafRef = useRef<number | null>(null)
  const trimPreviewUri = localVideoUri ?? uploadedVideoUrl

  useEffect(() => {
    setStep2CenterFrameUri(null)
    setTrimPreviewNaturalSize(null)
    trimRangeInitializedRef.current = false
  }, [uploadedVideoUrl, localVideoUri])

  /**
   * Step 2 summary chip waited only on `VideoFrameCarousel` thumbnail extraction (sequential),
   * so it stayed on the spinner too long. Grab one JPEG immediately when duration is known;
   * carousel `onCenterFrameImageUriChange` still refines when strip thumbs land.
   */
  useEffect(() => {
    if (step !== 2 || !uploadedVideoUrl || videoDurationSeconds == null || videoDurationSeconds <= 0) return
    if (Platform.OS === 'web') return

    const rawUri = localVideoUri ?? uploadedVideoUrl
    let cancelled = false
    const durationMs = videoDurationSeconds * 1000
    const tMs = Math.min(
      Math.max(0, durationMs - 1),
      Math.round(durationMs * clamp01(markerProgress))
    )

    void (async () => {
      try {
        const { uri: thumb } = await getThumbnailAsync(rawUri, { time: tMs, quality: 0.82 })
        if (!cancelled && thumb) {
          setStep2CenterFrameUri(normalizeThumbnailImageUri(thumb))
        }
      } catch {
        try {
          const { uri: thumb } = await getThumbnailAsync(rawUri, { time: 0, quality: 0.82 })
          if (!cancelled && thumb) {
            setStep2CenterFrameUri(normalizeThumbnailImageUri(thumb))
          }
        } catch {
          /* strip extraction may still populate later */
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [step, uploadedVideoUrl, localVideoUri, videoDurationSeconds, markerProgress])

  /**
   * Trim-step preview: full width, height from aspect ratio but capped so portrait video
   * never grows taller than the viewport (uncapped height pushed the player off-screen).
   */
  const trimPreviewLayout = useMemo(() => {
    const maxW = Math.max(1, winW - HORIZONTAL_PADDING * 2)
    const maxH = Math.min(420, Math.max(220, Math.round(winH * 0.4)))
    // Design: a square box (width = height), capped so it stays on screen. Wider clips
    // letterbox inside it, portrait clips pillarbox; either way the whole frame is visible.
    return { height: Math.max(1, Math.round(Math.min(maxW, maxH))) }
  }, [winW, winH])

  const failVisual = useMemo(() => {
    const overlayW = processFailedOverlayW > 0 ? processFailedOverlayW : winW
    const motionSize = Math.round(overlayW * FAIL_MOTION_TO_OVERLAY)
    const iconSize = Math.round(motionSize * FAIL_ICON_TO_MOTION)
    const stackH = Math.round(motionSize * FAIL_STACK_TO_MOTION)
    return { overlayW, motionSize, iconSize, stackH }
  }, [processFailedOverlayW, winW])

  const API_BASE = DOMAIN.replace(/\/+$/, '')
  const metrics = analysisJson?.metrics || null
  const retrieval = (metrics as { retrieval?: TechniqueRetrievalMetrics } | null)?.retrieval
  const aiAnalysis = metrics?.ai_analysis || null
  const scoreBreakdown =
    aiAnalysis != null
      ? storedAiBreakdownToPercent(aiAnalysis as Record<string, unknown>)
      : { technique: null, outcome: null, tactics: null }
  const confidenceBreakdown =
    aiAnalysis != null
      ? storedAiConfidenceToPercent(aiAnalysis as Record<string, unknown>)
      : { score: null, band: null, uncertaintyPlusMinus: null }
  const localeAnalysis = useMemo(
    () =>
      pickCoachAnalysisLocale(
        aiAnalysis as Record<string, unknown> | null | undefined,
        i18n.language
      ),
    [aiAnalysis, i18n.language]
  )
  const strengthsList: string[] = Array.isArray(localeAnalysis?.strengths)
    ? (localeAnalysis.strengths as string[])
    : Array.isArray(localeAnalysis?.observations)
    ? filterLegacyCoachPlaceholderLines(localeAnalysis.observations)
    : []
  const technicalErrorsList: string[] = Array.isArray(localeAnalysis?.technical_errors)
    ? (localeAnalysis.technical_errors as string[])
    : []
  const actionableCorrectionsList: string[] = Array.isArray(localeAnalysis?.actionable_corrections)
    ? (localeAnalysis.actionable_corrections as string[])
    : Array.isArray(localeAnalysis?.recommendations)
    ? filterLegacyCoachPlaceholderLines(localeAnalysis.recommendations)
    : []
  const recommendationsList: string[] = filterLegacyCoachPlaceholderLines(
    localeAnalysis?.recommendations
  )

  const physicalMetrics = useMemo(
    () => parsePhysicalMetricsFromAnalysis(aiAnalysis as Record<string, unknown> | null),
    [aiAnalysis]
  )
  /** Ring / list score: equal-weight average of the five physical metrics. */
  const headlineScore =
    aiAnalysis != null
      ? headlineScoreFromAnalysis(aiAnalysis as Record<string, unknown>)
      : null
  const metricsBlurb = useMemo(() => {
    const diagnosis =
      typeof localeAnalysis?.diagnosis === 'string' ? localeAnalysis.diagnosis.trim() : ''
    // Plain dial copy — keyword pills are off; markers are stripped in DialCaption.
    return diagnosis || strengthsList[0] || null
  }, [localeAnalysis?.diagnosis, strengthsList])
  const dialDiagnosis =
    typeof localeAnalysis?.diagnosis === 'string' ? localeAnalysis.diagnosis.trim() : null

  const biomechanicsSummary = useMemo(
    () => parseBiomechanicsSummary(metrics as Record<string, unknown> | null | undefined),
    [metrics]
  )

  const proReferenceShot = useMemo(() => {
    const label = retrieval?.shot_hypothesis?.stroke_label
    if (typeof label !== 'string' || !label.trim()) return null
    return stripTrainClipIndexSuffix(label)
  }, [retrieval?.shot_hypothesis?.stroke_label])

  const currentTrimClip = useMemo(() => {
    if (videoDurationSeconds == null || videoDurationSeconds <= 0) return null
    const totalMs = Math.round(videoDurationSeconds * 1000)
    return clampClipRangeMs(trimRange.startMs, trimRange.endMs, totalMs)
  }, [videoDurationSeconds, trimRange.startMs, trimRange.endMs])

  /** Ball contact the user marked with the playhead, clamped into the trimmed clip like the carousel draws it. */
  const contactMs = useMemo(() => {
    if (currentTrimClip == null || videoDurationSeconds == null || videoDurationSeconds <= 0) return null
    if (currentTrimClip.endMs <= currentTrimClip.startMs) return null
    const raw = Math.round(videoDurationSeconds * 1000 * clamp01(markerProgress))
    return Math.max(currentTrimClip.startMs, Math.min(currentTrimClip.endMs, raw))
  }, [currentTrimClip, videoDurationSeconds, markerProgress])

  const correctionRegenerateBullets = useMemo(() => {
    const items: string[] = []
    const pushUnique = (lines: string[] | undefined) => {
      if (!Array.isArray(lines)) return
      for (const line of lines) {
        const t = typeof line === 'string' ? line.trim() : ''
        if (t && !items.includes(t)) items.push(t)
      }
    }
    if (typeof localeAnalysis?.diagnosis === 'string' && localeAnalysis.diagnosis.trim()) {
      items.push(localeAnalysis.diagnosis.trim())
    }
    pushUnique(actionableCorrectionsList)
    pushUnique(technicalErrorsList)
    return items.slice(0, 10)
  }, [localeAnalysis?.diagnosis, actionableCorrectionsList, technicalErrorsList])

  const coachInsightCards = useMemo(
    () =>
      buildCoachInsightCardsContent({
        strokeLabel: proReferenceShot,
        strokePreset: retrieval?.shot_hypothesis?.stroke_preset ?? null,
        shotContext: typeof localeAnalysis?.shot_context === 'string' ? localeAnalysis.shot_context : null,
        primaryTrainCategory:
          aiAnalysis && typeof (aiAnalysis as Record<string, unknown>).primary_train_category === 'string'
            ? String((aiAnalysis as Record<string, unknown>).primary_train_category).trim()
            : null,
        strengths: strengthsList,
        observations: Array.isArray(localeAnalysis?.observations)
          ? (localeAnalysis.observations as string[])
          : undefined,
        actionableCorrections: actionableCorrectionsList,
        technicalErrors: technicalErrorsList,
        diagnosis: typeof localeAnalysis?.diagnosis === 'string' ? localeAnalysis.diagnosis : null,
      }),
    [
      proReferenceShot,
      retrieval?.shot_hypothesis?.stroke_preset,
      localeAnalysis?.shot_context,
      localeAnalysis?.observations,
      localeAnalysis?.diagnosis,
      aiAnalysis,
      strengthsList,
      actionableCorrectionsList,
      technicalErrorsList,
    ]
  )

  // Dense overlay only — never use poll metrics.pose_data (capped at 80 ≈ every-5th-frame stutter).
  const step3PoseFrames: PoseFrameRow[] = overlayPoseFrames
  const step3TotalVidFrames = useMemo(() => {
    if (overlayTotalFrames != null && overlayTotalFrames > 0) {
      return resolveTotalFrames(
        { total_frames: overlayTotalFrames, ...(metrics ?? {}) },
        step3PoseFrames
      )
    }
    return resolveTotalFrames(metrics as Record<string, unknown> | null | undefined, step3PoseFrames)
  }, [overlayTotalFrames, metrics, step3PoseFrames])

  /** Where Smart Focus opens: the contact the player marked, as a fraction of the clip. */
  const smartFocusContact = useMemo(() => {
    const m = metrics as Record<string, unknown> | null
    const total = typeof m?.total_frames === 'number' ? m.total_frames : 0
    const duration = typeof m?.video_duration_ms === 'number' ? m.video_duration_ms : 0
    const impact = m?.impact_frame_resolved
    const contact = m?.user_contact_ms
    let fraction: number | null = null
    if (typeof impact === 'number' && Number.isFinite(impact) && total > 1) {
      fraction = Math.min(0.995, Math.max(0, impact / total))
    } else if (typeof contact === 'number' && Number.isFinite(contact) && duration > 0) {
      fraction = Math.min(0.995, Math.max(0, contact / duration))
    }
    const clip = Array.isArray(m?.user_clips) ? (m?.user_clips[0] as { startMs?: number; endMs?: number }) : null
    if (
      fraction == null &&
      clip &&
      duration > 0 &&
      typeof clip.startMs === 'number' &&
      typeof clip.endMs === 'number'
    ) {
      fraction = Math.min(0.995, Math.max(0, (clip.startMs + clip.endMs) / 2 / duration))
    }
    const clipSpan =
      clip && typeof clip.endMs === 'number' && typeof clip.startMs === 'number'
        ? clip.endMs - clip.startMs
        : 2000
    return { fraction, scrubSpanMs: Math.min(2400, Math.max(700, clipSpan)) }
  }, [metrics])

  useEffect(() => {
    if (!analysisId || analysisJson?.status !== 'completed') {
      setPhysicalHistory([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const histRes = await authClient.$fetch<{
          items?: PhysicalHistoryItem[]
          error?: string
        }>('/technique/physical-history?limit=10', { method: 'GET' })
        if (cancelled) return
        const histBody: any = (histRes as any)?.data ?? histRes
        const items = Array.isArray(histBody?.items) ? histBody.items : []
        setPhysicalHistory(
          items.filter(
            (row: PhysicalHistoryItem) =>
              row &&
              typeof row.analysisId === 'string' &&
              row.physicalMetrics &&
              typeof row.physicalMetrics === 'object'
          )
        )
      } catch (err) {
        if (!cancelled) setPhysicalHistory([])
        console.warn('[Technique] physical-history fetch failed', {
          analysisId,
          message: err instanceof Error ? err.message : String(err),
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [analysisId, analysisJson?.status])

  useEffect(() => {
    if (!analysisId || analysisJson?.status !== 'completed') {
      setBodyMobility(null)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const res = await authClient.$fetch<BodyMobilityPayload & { error?: string }>(
          `/technique/analysis/${analysisId}/body-mobility`,
          { method: 'GET' }
        )
        if (cancelled) return
        const body: any = (res as any)?.data ?? res
        if (body?.error || !body?.side) {
          setBodyMobility(null)
          return
        }
        setBodyMobility({
          frame: typeof body.frame === 'number' ? body.frame : 0,
          totalFrames: typeof body.totalFrames === 'number' ? body.totalFrames : undefined,
          side: body.side,
          idealSource: body.idealSource ?? null,
        })
      } catch (err) {
        if (!cancelled) setBodyMobility(null)
        console.warn('[Technique] body-mobility fetch failed', {
          analysisId,
          message: err instanceof Error ? err.message : String(err),
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [analysisId, analysisJson?.status])

  useEffect(() => {
    if (!analysisId || analysisJson?.status !== 'completed') {
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const overlayRes = await authClient.$fetch(
          `/technique/analysis/${analysisId}/pose-overlay`,
          { method: 'GET' }
        )
        if (cancelled) return
        const overlayBody: any = (overlayRes as any)?.data ?? overlayRes
        if (overlayBody?.error) {
          console.warn('[Technique] pose-overlay error', overlayBody.error)
          return
        }
        const rows = normalizePoseData(overlayBody?.pose_data)
        const totalSamples =
          typeof overlayBody?.pose_data_total_samples === 'number'
            ? overlayBody.pose_data_total_samples
            : null
        const tf =
          typeof overlayBody?.total_frames === 'number' && overlayBody.total_frames > 0
            ? overlayBody.total_frames
            : null
        const worldN = rows.filter((f) => f.world && Object.keys(f.world).length >= 8).length
        console.log('[Technique] pose-overlay loaded', {
          analysisId,
          returned: rows.length,
          worldFrames: worldN,
          worldRatio: rows.length ? (worldN / rows.length).toFixed(3) : null,
          totalSamples,
          totalFrames: tf,
          ratio:
            totalSamples != null && totalSamples > 0
              ? (rows.length / totalSamples).toFixed(3)
              : null,
        })
        if (rows.length > 0) {
          setOverlayPoseFrames(rows)
        } else {
          console.warn('[Technique] pose-overlay returned 0 pose rows', { analysisId })
        }
        if (tf != null) setOverlayTotalFrames(tf)
      } catch (err) {
        console.warn('[Technique] pose-overlay fetch failed (no sparse poll fallback)', {
          analysisId,
          message: err instanceof Error ? err.message : String(err),
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [analysisId, analysisJson?.status])
  const step3VideoWidth = useMemo(
    () => Math.max(200, winW - STEP3_HORIZONTAL_PADDING * 2),
    [winW]
  )
  const analysisReady =
    analysisJson?.status === 'completed' || analysisJson?.status === 'failed'
  const canContinueProfileStep1 = dominantHand != null && courtSide != null
  const canContinueProfileStep2 =
    hasRanking === false
      ? !!level
      : hasRanking === true
      ? !!rankingOrg && rankingValue.trim().length > 0
      : false

  useEffect(() => {
    let mounted = true
    AsyncStorage.getItem(HOWTO_HIDE_KEY)
      .then(value => {
        if (!mounted) return
        const shouldHide = value === '1'
        setSkipHowToModal(shouldHide)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])

  const loadStudentCoaches = useCallback(async () => {
    const generation = ++coachFetchGeneration.current
    try {
      const res = await authClient
        .$fetch('/profile/student-coaches', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        })
        .catch((err) => ({ error: err?.message || 'Failed' }))

      if (generation !== coachFetchGeneration.current) return

      const raw = (res as { data?: unknown })?.data ?? res
      const failed =
        !!raw &&
        typeof raw === 'object' &&
        'error' in raw &&
        !Array.isArray((raw as { coaches?: unknown }).coaches)
      if (failed) {
        // A failed refresh must not wipe a coach that already loaded.
        setCoachBannerLoaded(true)
        return
      }

      const body = raw as {
        coaches?: Array<{ id: string; name: string; image: string | null }>
        error?: string
      }
      const list = body?.coaches
      if (!Array.isArray(list)) {
        setCoachBannerLoaded(true)
        return
      }
      if (list.length === 0) {
        setAssignedCoach(null)
        setSendVideoToCoach(false)
        setCoachBannerLoaded(true)
        return
      }
      const c = list[0]
      const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Coach'
      const absoluteImage = profileImageToAbsoluteUri(c.image)
      setAssignedCoach({
        id: typeof c.id === 'string' ? c.id : '',
        name,
        imageUri: hasProfileImage(absoluteImage) ? absoluteImage : null,
      })
      setSendVideoToCoach(true)
      setCoachBannerLoaded(true)
    } catch {
      if (generation !== coachFetchGeneration.current) return
      setCoachBannerLoaded(true)
    }
  }, [])

  useEffect(() => {
    const userId = session?.user?.id ?? null
    if (userId === sessionUserIdRef.current) return
    sessionUserIdRef.current = userId
    coachFetchGeneration.current += 1
    setAssignedCoach(null)
    setSendVideoToCoach(false)
    setCoachBannerLoaded(false)
    if (userId) {
      void loadStudentCoaches()
    }
  }, [session?.user?.id, loadStudentCoaches])

  // Keep assigned coach banner in sync after roster changes made elsewhere (e.g. coach/admin links).
  useFocusEffect(
    useCallback(() => {
      void loadStudentCoaches()
    }, [loadStudentCoaches])
  )

  useEffect(() => {
    if (!analysisId || analysisJson?.status !== 'completed') return
    if (geminiCorrectionImages.length > 0) return
    if (analysisJson?.metrics?.has_correction_images !== true) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await authClient
          .$fetch<{
            correction_images?: Array<{
              frame: number
              originalImage: string
              correctedImage: string
            }>
            correction_images_fal?: Array<{
              frame: number
              originalImage: string
              correctedImage: string
            }>
            correction_images_comfy?: Array<{
              frame: number
              originalImage: string
              correctedImage: string
            }>
            correction_context?: unknown
            correction_context_fal?: unknown
            correction_context_comfy?: unknown
          }>(`/technique/analysis/${analysisId}/correction-images`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
          })
          .catch(() => null)
        const body = ((res as { data?: unknown })?.data ?? res) as {
          correction_images?: Array<{
            frame: number
            originalImage: string
            correctedImage: string
          }>
          correction_images_fal?: Array<{
            frame: number
            originalImage: string
            correctedImage: string
          }>
          correction_images_comfy?: Array<{
            frame: number
            originalImage: string
            correctedImage: string
          }>
          correction_context?: unknown
          correction_context_fal?: unknown
          correction_context_comfy?: unknown
        } | null
        if (cancelled || !body) return
        if (Array.isArray(body.correction_images) && body.correction_images.length > 0) {
          setGeminiCorrectionImages(body.correction_images)
        }
        if (
          SHOW_LEGACY_CORRECTIONS &&
          Array.isArray(body.correction_images_fal) &&
          body.correction_images_fal.length > 0
        ) {
          setFalCorrectionImages(body.correction_images_fal)
        }
        if (
          SHOW_COMFY_CORRECTIONS &&
          Array.isArray(body.correction_images_comfy) &&
          body.correction_images_comfy.length > 0
        ) {
          setComfyCorrectionImages(body.correction_images_comfy)
        }
      } catch {
        /* cached corrections optional */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    analysisId,
    analysisJson?.status,
    analysisJson?.metrics?.has_correction_images,
    geminiCorrectionImages.length,
  ])

  useEffect(() => {
    setTestPoseCorrectionImages([])
    setCorrectionsTestError(null)
  }, [analysisId])

  useEffect(() => {
    if (!SHOW_COMFY_CORRECTIONS && correctionImageSource === 'comfy') {
      setCorrectionImageSource(
        visibleGeminiCorrectionImages.length > 0 ? 'gemini' : 'test'
      )
    }
  }, [correctionImageSource, visibleGeminiCorrectionImages.length])

  useEffect(() => {
    if (correctionProviderCount >= 2) {
      return
    }
    if (visibleGeminiCorrectionImages.length > 0) {
      setCorrectionImageSource('gemini')
    } else if (
      visibleFalCorrectionImages.length > 0 &&
      visibleGeminiCorrectionImages.length === 0 &&
      !SHOW_COMFY_CORRECTIONS
    ) {
      setCorrectionImageSource('fal')
    } else if (
      SHOW_COMFY_CORRECTIONS &&
      visibleComfyCorrectionImages.length > 0 &&
      visibleGeminiCorrectionImages.length === 0 &&
      visibleFalCorrectionImages.length === 0
    ) {
      setCorrectionImageSource('comfy')
    } else if (
      testPoseCorrectionImages.length > 0 &&
      visibleGeminiCorrectionImages.length === 0 &&
      visibleFalCorrectionImages.length === 0 &&
      visibleComfyCorrectionImages.length === 0
    ) {
      setCorrectionImageSource('test')
    }
  }, [
    correctionProviderCount,
    visibleGeminiCorrectionImages.length,
    visibleFalCorrectionImages.length,
    visibleComfyCorrectionImages.length,
    testPoseCorrectionImages.length,
  ])

  useEffect(() => {
    setActiveCorrection(0)
  }, [correctionImageSource])

  useEffect(() => {
    setActiveCorrection((prev) => {
      const n = correctionImages.length
      if (n === 0) return 0
      return prev >= n ? n - 1 : prev
    })
  }, [correctionImages.length])

  const STEP2_MAX_LENGTH_SEC = 20

  function clamp01(v: number) {
    return Math.max(0, Math.min(1, v))
  }

  function setMarkerProgressStable(next: number) {
    const p = clamp01(next)
    setMarkerProgress(prev => (Math.abs(prev - p) < 0.002 ? prev : p))
  }

  function formatTimeFromMs(ms: number) {
    const totalSec = Math.max(0, Math.floor(ms / 1000))
    const min = Math.floor(totalSec / 60)
    const sec = totalSec % 60
    return `${min}:${sec.toString().padStart(2, '0')}`
  }

  const applyTrimVideoSeek = useCallback(
    async (progress: number) => {
      if (videoDurationSeconds == null || videoDurationSeconds <= 0) return
      const totalMs = Math.round(videoDurationSeconds * 1000)
      const ms = Math.min(
        Math.max(0, Math.round(totalMs * clamp01(progress))),
        Math.max(0, totalMs - 1)
      )
      await trimPreviewRef.current?.seekMs(ms)
    },
    [videoDurationSeconds]
  )

  const seekTrimToProgress = useCallback(
    (progress: number) => {
      pendingSeekProgressRef.current = clamp01(progress)
      if (seekTrimRafRef.current != null) return
      seekTrimRafRef.current = requestAnimationFrame(() => {
        seekTrimRafRef.current = null
        const p = pendingSeekProgressRef.current
        pendingSeekProgressRef.current = null
        if (p == null) return
        void applyTrimVideoSeek(p)
      })
    },
    [applyTrimVideoSeek]
  )

  useEffect(
    () => () => {
      if (seekTrimRafRef.current != null) cancelAnimationFrame(seekTrimRafRef.current)
    },
    []
  )

  function addClipAtCurrentMarker() {
    if (videoDurationSeconds == null || videoDurationSeconds <= 0) return
    const totalMs = videoDurationSeconds * 1000
    const { startMs, endMs } = clampClipRangeMs(trimRange.startMs, trimRange.endMs, totalMs)
    const durationMs = endMs - startMs
    if (durationMs > MAX_ANALYZE_CLIP_MS) {
      Alert.alert(
        t('technique.clipTooLong'),
        t('technique.clipTooLongMsg', { seconds: MAX_ANALYZE_CLIP_MS / 1000 })
      )
      return
    }
    const nextClip: TechniqueClip = {
      id: `${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      startMs,
      endMs,
    }
    setClips(prev => [...prev, nextClip])
  }

  function removeClip(id: string) {
    setClips(prev => prev.filter(c => c.id !== id))
  }

  const resetToNewVideo = useCallback(() => {
    setContactStepOpen(false)
    setUploadedVideoUrl(null)
    setLocalVideoUri(null)
    setUploadedVideoId(null)
    setVideoDurationSeconds(null)
    setAnalysisId(null)
    setAnalysisJson(null)
    setAnalysisError(null)
    setOverlayPoseFrames([])
    setOverlayTotalFrames(null)
    setUploadError(null)
    setProcessFailedVisible(false)
    setPaddleGameOpen(false)
    setAnalysisGameBanner(null)
    setGeminiCorrectionImages([])
    setFalCorrectionImages([])
    setComfyCorrectionImages([])
    setCorrectionsError(null)
    setCorrectionsFalError(null)
    setCorrectionsComfyError(null)
    setCorrectionsLoadingGemini(false)
    setCorrectionsLoadingFal(false)
    setCorrectionsLoadingComfy(false)
    setActiveCorrection(0)
    setCompareSplit(0.5)
    setCorrectionViewMode('drag')
    setStep2CenterFrameUri(null)
    setTrimRange({ startMs: 0, endMs: 3000 })
    trimRangeInitializedRef.current = false
    setStep(1)
  }, [])

  const openProcessFailedScreen = useCallback(() => {
    setProcessFailedVisible(true)
  }, [])

  useEffect(() => {
    if (analysisLoading) {
      setAnalysisGameBanner('progress')
    }
  }, [analysisLoading])

  const showPaddleGame = paddleGameOpen
  paddleGameOpenRef.current = paddleGameOpen
  const showAnalysisOverlay =
    analysisLoading || (paddleGameOpen && analysisGameBanner === 'finished')

  /** Hide bottom tab bar only while the paddle game is open. */
  useLayoutEffect(() => {
    const tabBarBottomPad = insets.bottom + 10
    const tabBarHeight = 66 + tabBarBottomPad
    const visibleTabBarStyle = {
      backgroundColor: 'transparent',
      borderTopWidth: 0,
      elevation: 0,
      shadowOpacity: 0,
      height: tabBarHeight,
      paddingTop: 4,
      paddingBottom: tabBarBottomPad,
      paddingHorizontal: 4,
    }
    navigation.setOptions({
      tabBarStyle: showPaddleGame
        ? {
            display: 'none',
            height: 0,
            overflow: 'hidden',
            opacity: 0,
          }
        : visibleTabBarStyle,
    } as never)
    return () => {
      navigation.setOptions({
        tabBarStyle: visibleTabBarStyle,
      } as never)
    }
  }, [showPaddleGame, navigation, insets.bottom])

  const handleSendToSupport = useCallback(() => {
    setSentToSupportVisible(true)
  }, [])

  useEffect(() => {
    if (videoDurationSeconds == null || videoDurationSeconds <= 0) return
    const totalMs = videoDurationSeconds * 1000
    if (!trimRangeInitializedRef.current) {
      const windowMs = Math.min(MAX_ANALYZE_CLIP_MS, totalMs)
      const startMs = Math.max(0, totalMs - windowMs)
      const endMs = totalMs
      setTrimRange({ startMs, endMs })
      const centerProgress = (startMs + endMs) / 2 / totalMs
      setMarkerProgressStable(centerProgress)
      trimRangeInitializedRef.current = true
      void applyTrimVideoSeek(centerProgress)
    }
  }, [videoDurationSeconds, applyTrimVideoSeek])

  const handleTrimPreviewPositionMs = useCallback(
    (positionMs: number) => {
      if (isScrubbingRef.current) return
      if (videoDurationSeconds == null || videoDurationSeconds <= 0) return
      const totalMs = videoDurationSeconds * 1000
      if (totalMs <= 0) return
      setMarkerProgressStable(positionMs / totalMs)
    },
    [videoDurationSeconds]
  )

  function showLowResolutionAlert() {
    Alert.alert(t('technique.lowResolutionTitle'), t('technique.lowResolutionBlocked'))
  }

  /**
   * Every picker entry point goes through here so a tap can never silently do nothing:
   *  - one picker at a time (a second launch while one is open hangs / rejects on iOS),
   *  - any thrown error is shown to the user instead of becoming an unhandled rejection.
   */
  async function runPicker(open: () => Promise<void>): Promise<void> {
    if (pickerBusyRef.current || uploading) return
    pickerBusyRef.current = true
    try {
      await open()
    } catch (err) {
      console.error('[Technique] Picker error', err)
      const detail = err instanceof Error && err.message ? `\n\n${err.message}` : ''
      setUploadError(err instanceof Error ? err.message : t('technique.pickerErrorBody'))
      Alert.alert(t('technique.pickerErrorTitle'), `${t('technique.pickerErrorBody')}${detail}`)
    } finally {
      pickerBusyRef.current = false
    }
  }

  /**
   * Open the photo library for a video. Videos that live only in iCloud (offloaded by "Optimise
   * iPhone Storage", or still syncing) can't be copied by the fast original-file path, which
   * refuses to download: iOS reports PHPhotosErrorDomain 3164 (network access required) / 3169.
   * Re-open the picker with an export preset instead, which makes iOS download the video first.
   */
  async function pickLibraryVideo(): Promise<ImagePicker.ImagePickerResult> {
    try {
      return await ImagePicker.launchImageLibraryAsync(VIDEO_LIBRARY_PICKER_OPTIONS)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (Platform.OS !== 'ios' || !/PHPhotosErrorDomain.*(3164|3169)|\b(3164|3169)\b/.test(msg)) throw err
      await new Promise<void>((resolve) =>
        Alert.alert(t('technique.icloudVideoTitle'), t('technique.icloudVideoBody'), [
          { text: t('commonAlerts.ok'), onPress: () => resolve() },
        ]),
      )
      return await ImagePicker.launchImageLibraryAsync({
        ...VIDEO_LIBRARY_PICKER_OPTIONS,
        videoExportPreset: ImagePicker.VideoExportPreset.HighestQuality,
      })
    }
  }

  /** Hand a picked asset to the uploader, or say why we can't. */
  async function handlePickedAsset(
    result: ImagePicker.ImagePickerResult,
  ): Promise<void> {
    if (result.canceled) return
    const asset = result.assets?.[0]
    if (!asset?.uri) {
      Alert.alert(t('technique.pickerErrorTitle'), t('technique.pickerNoVideoBody'))
      return
    }
    if (assetBelowMinResolution(asset.width, asset.height)) {
      showLowResolutionAlert()
      return
    }
    await uploadVideo(asset.uri, asset.fileName ?? 'video.mp4', asset.mimeType ?? 'video/mp4')
  }

  /**
   * iOS uses the system photo picker, which needs no library permission; gating on it made
   * "denied" silently do nothing. Elsewhere, ask — and explain if it's refused.
   */
  async function ensureLibraryAccess(): Promise<boolean> {
    if (Platform.OS === 'ios' || Platform.OS === 'web') return true
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (perm.granted) return true
    Alert.alert(t('commonAlerts.permissionNeeded'), t('technique.pickerPermissionBody'))
    return false
  }

  async function pickVideo() {
    await runPicker(async () => {
      const cam = await ImagePicker.requestCameraPermissionsAsync()
      if (cam.granted) {
        await handlePickedAsset(await ImagePicker.launchCameraAsync(VIDEO_PICKER_OPTIONS))
        return
      }
      if (!(await ensureLibraryAccess())) return
      await handlePickedAsset(await pickLibraryVideo())
    })
  }

  async function pickDocument() {
    await runPicker(async () => {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'video/*',
        copyToCacheDirectory: true,
      })
      if (result.canceled) return
      const f = result.assets?.[0]
      if (!f?.uri) {
        Alert.alert(t('technique.pickerErrorTitle'), t('technique.pickerNoVideoBody'))
        return
      }
      await uploadVideo(f.uri, f.name ?? 'video.mp4', f.mimeType ?? 'video/mp4')
    })
  }

  async function pickFromGallery() {
    await runPicker(async () => {
      if (!(await ensureLibraryAccess())) return
      await handlePickedAsset(await pickLibraryVideo())
    })
  }

  /** Straight to capture: record in the card, or open the file picker (no shot stepper). */
  function startCapture(action: HowToAction) {
    if (action === 'record') setInCardRecording(true)
    else if (action === 'cloud') void pickDocument()
    else void pickFromGallery()
  }

  function startHowToFlow(action: HowToAction) {
    if (skipHowToModal) {
      startCapture(action)
      return
    }
    setPendingHowToAction(action)
    setHideHowToNextTime(false)
    setShowHowToModal(true)
  }

  function closeHowToModal() {
    setShowHowToModal(false)
    setPendingHowToAction(null)
  }

  function runAfterHowToDismiss() {
    if (afterHowToTimerRef.current) {
      clearTimeout(afterHowToTimerRef.current)
      afterHowToTimerRef.current = null
    }
    const go = afterHowToDismissRef.current
    afterHowToDismissRef.current = null
    go?.()
  }

  async function acceptHowToModal() {
    const action = pendingHowToAction
    setShowHowToModal(false)
    setPendingHowToAction(null)
    if (action === 'record' || action === 'gallery' || action === 'cloud') {
      // Web: open the file picker inside this tap's user activation. iOS: a picker presented
      // while the how-to Modal is still dismissing never shows (or never closes), so start it
      // from the Modal's onDismiss. The timer is only a fallback if onDismiss doesn't fire.
      if (Platform.OS === 'web') startCapture(action)
      else {
        afterHowToDismissRef.current = () => startCapture(action)
        if (afterHowToTimerRef.current) clearTimeout(afterHowToTimerRef.current)
        afterHowToTimerRef.current = setTimeout(runAfterHowToDismiss, Platform.OS === 'ios' ? 1200 : 450)
      }
    }
    if (hideHowToNextTime) {
      setSkipHowToModal(true)
      await AsyncStorage.setItem(HOWTO_HIDE_KEY, '1').catch(() => {})
    }
  }

  pickVideoRef.current = pickVideo
  pickGalleryRef.current = pickFromGallery
  uploadVideoRef.current = uploadVideo

  const resumeDeclaredCapture = useCallback(() => {
    const ready = takeSelfAnalyzeShot()
    if (!ready) return
    setUserShot(ready.shot)
    if (ready.action === 'record') setInCardRecording(true)
    else {
      // Coming back from the shot stepper: let the screen transition finish before presenting the
      // system picker, otherwise iOS drops the presentation (or the picker never dismisses).
      InteractionManager.runAfterInteractions(() => {
        setTimeout(() => void pickGalleryRef.current?.(), Platform.OS === 'ios' ? 450 : 150)
      })
    }
  }, [])

  const handleInCardRecorded = useCallback((uri: string, fileName: string, mimeType: string) => {
    setInCardRecording(false)
    void uploadVideoRef.current?.(uri, fileName, mimeType)
  }, [])

  /** Permission denied or recording unsupported — fall back to the system camera / library picker. */
  const handleInCardUnavailable = useCallback((reason: string) => {
    console.warn('[Technique] In-card recorder unavailable, using system picker', reason)
    setInCardRecording(false)
    void pickVideoRef.current?.()
  }, [])

  useFocusEffect(
    useCallback(() => {
      resumeDeclaredCapture()
      // Leaving the tab mid-take drops the recording and releases the camera.
      return () => setInCardRecording(false)
    }, [resumeDeclaredCapture])
  )

  useEffect(() => {
    if (route.params?.declaredAt == null) return
    resumeDeclaredCapture()
  }, [route.params?.declaredAt, resumeDeclaredCapture])

  useEffect(() => {
    if (route.params?.startCoachUpload == null) return
    sendVideoToCoachRef.current = true
    setSendVideoToCoach(true)
    startHowToFlow('gallery')
    navigation.setParams({ startCoachUpload: undefined })
  }, [navigation, route.params?.startCoachUpload])

  async function uploadVideo(uri: string, fileName: string, mimeType: string): Promise<void> {
    try {
      console.log('[Technique] Upload started', { fileName, mimeType, sendVideoToCoach: sendVideoToCoachRef.current })
      setUploading(true)
      setUploadProgress(0)
      setUploadError(null)
      console.log('[Technique] picker uri scheme', uri.slice(0, 24))
      setLocalVideoUri(uri)

      const data = await uploadTechniqueVideo({
        uri,
        fileName,
        mimeType,
        sendVideoToCoach: sendVideoToCoachRef.current,
        apiBase: API_BASE,
        onProgress: setUploadProgress,
      })

      console.log('[Technique] Upload success', {
        id: data.id,
        url: data.url ? `${data.url.slice(0, 50)}...` : '',
        sendVideoToCoach: sendVideoToCoachRef.current,
        dimensions: data.width && data.height ? `${data.width}x${data.height}` : 'unknown',
      })

      setLowResolutionUpload(null)

      if (data.localUri) {
        setLocalVideoUri(data.localUri)
      }
      if (data.url) {
        const absoluteUrl =
          resolveTechniqueVideoUrl(data.url) ??
          (data.url.startsWith('http') ? data.url : `${API_BASE}${data.url}`)
        setUploadedVideoUrl(absoluteUrl)
      }
      setUploadedVideoId(data.id)
      setClips([])
      setMarkerProgress(0.5)
      setAnalysisId(null)
      setAnalysisError(null)
      setAnalysisJson(null)
      setGeminiCorrectionImages([])
      setFalCorrectionImages([])
      setComfyCorrectionImages([])
      setCorrectionsError(null)
      setCorrectionsFalError(null)
      setCorrectionsComfyError(null)
      setActiveCorrection(0)
      setCompareSplit(0.5)
      setCorrectionViewMode('drag')
      setUserShot(null)
      // Flow: Set Clip → Contact (frame viewer) → Shot / Type / Camera → analysis.
      setStep(2)
    } catch (err) {
      console.error('[Technique] Upload error', err)
      if (err instanceof Error && err.message === LOW_RESOLUTION_ERROR) {
        setLocalVideoUri(null)
        setUploadError(t('technique.lowResolutionBlocked'))
        showLowResolutionAlert()
        return
      }
      const message = err instanceof Error ? err.message : 'Upload failed. Please try again.'
      setUploadError(message)
      // The failure screen shows `analysisError`; surface the real upload reason there.
      setAnalysisError(message)
      setUploadProgress(0)
      openProcessFailedScreen()
    } finally {
      setUploading(false)
    }
  }

  async function runAnalysis(forcedVideoId?: string, options: RunAnalysisOptions = {}) {
    if (analysisLoading) return
    const videoId = forcedVideoId ?? uploadedVideoId
    if (!videoId) {
      console.log('[Technique] No uploadedVideoId, cannot analyze')
       setAnalysisError('Please upload a video before analyzing.')
      return
    }
    try {
      const analyzeWallStart = Date.now()
      console.log('[Technique] Starting analysis for video', videoId, {
        note: 'POST /technique/analyze blocks until Modal + LLM + DB finish (often 2–6 min). Unsloth chat UI streams; this path does not yet.',
      })
      setAnalysisLoading(true)
      setPaddleGameOpen(false)
      setAnalysisGameBanner('progress')
      setAnalysisError(null)
      if (options.resetState ?? true) {
        setAnalysisJson(null)
        setOverlayPoseFrames([])
        setOverlayTotalFrames(null)
        setGeminiCorrectionImages([])
        setFalCorrectionImages([])
        setComfyCorrectionImages([])
        setCorrectionsError(null)
        setCorrectionsFalError(null)
        setCorrectionsComfyError(null)
        setActiveCorrection(0)
        setCompareSplit(0.5)
        setCorrectionViewMode('drag')
      }

      const res = await authClient
        .$fetch<{ analysisId?: string; error?: string }>('/technique/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            techniqueVideoId: videoId,
            ...(currentTrimClip
              ? {
                  clips: [currentTrimClip],
                  ...(contactMs != null ? { contactMs } : {}),
                  ...(contactFrameRef.current != null ? { contactFrame: contactFrameRef.current } : {}),
                }
              : clips.length > 0
                ? {
                    clips: clips.map((c) => {
                      const totalMs =
                        videoDurationSeconds != null && videoDurationSeconds > 0
                          ? Math.round(videoDurationSeconds * 1000)
                          : c.endMs
                      return clampClipRangeMs(c.startMs, c.endMs, totalMs)
                    }),
                  }
                : {}),
            ...(videoDurationSeconds != null && videoDurationSeconds > 0
              ? { videoDurationMs: Math.round(videoDurationSeconds * 1000) }
              : {}),
            ...(userShot
              ? {
                  userShot: {
                    category: userShot.category,
                    strokePreset: userShot.strokePreset,
                    shotLabel: userShot.shotLabel,
                    skillLevel: userShot.skillLevel,
                    viewId: userShot.viewId,
                  },
                }
              : {}),
          }),
        })
        .catch((err) => ({ error: formatApiError(err, 'Analyze failed') } as any))

      const analyzePostMs = Date.now() - analyzeWallStart
      const body = ((res as any)?.data ?? res) as { analysisId?: string; error?: string }
      console.log('[Technique] Analyze response', {
        status: (res as any)?.status ?? null,
        analyzePostMs,
        body,
      })

      const analysisId = (body as any)?.analysisId as string | undefined
      const errorMsg = formatApiError(
        (body as any)?.error ?? (body as any)?.detail ?? body,
        t('techniqueExtra.analyzeFailed')
      )

      if (!analysisId) {
        setAnalysisError(errorMsg)
        setAnalysisLoading(false)
        setPaddleGameOpen(false)
        setAnalysisGameBanner(null)
        openProcessFailedScreen()
        return
      }

      const id = analysisId
      setAnalysisId(id)
      setStep(2)
      // The hologram only needs the contact frame, so it builds while the analysis runs.
      if (contactMs != null) void startHologram(id, contactMs, contactFrameRef.current)

      const pollStart = Date.now()
      let done = false
      let failed = false
      while (!done && Date.now() - pollStart < 600000) {
        await new Promise(r => setTimeout(r, 3000))
        const pollRes = await authClient
          .$fetch<{
            id?: string
            status?: string
            metrics?: any
            feedbackText?: string
            error?: string
          }>(`/technique/analysis/${id}`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
          })
          .catch((err) => ({ error: err?.message || 'Failed to fetch analysis' } as any))

        const pollBody = ((pollRes as any)?.data ?? pollRes) as {
          id?: string
          status?: string
          metrics?: any
          feedbackText?: string
          error?: string
        }
        console.log('[Technique] Analysis poll', {
          status: (pollRes as any)?.status ?? null,
          elapsedMs: Date.now() - pollStart,
          analyzePostMs,
          body: {
            status: pollBody.status,
            hasAiScore: pollBody?.metrics?.ai_analysis?.score != null,
            feedbackPreview:
              typeof pollBody.feedbackText === 'string'
                ? pollBody.feedbackText.slice(0, 80)
                : null,
          },
        })

        if (pollBody?.error && !pollBody?.status) {
          setAnalysisError(formatApiError(pollBody.error, 'Failed to fetch analysis'))
          failed = true
          break
        }
        if (pollBody.status === 'completed' || pollBody.status === 'failed') {
          console.log('[Technique] Final analysis payload', {
            id,
            status: pollBody.status,
            metricsSummary: {
              total_frames: pollBody?.metrics?.total_frames,
              analyzed_frames: pollBody?.metrics?.analyzed_frames,
              pose_samples: Array.isArray(pollBody?.metrics?.pose_data)
                ? pollBody.metrics.pose_data.length
                : 0,
              ai_score: pollBody?.metrics?.ai_analysis?.score,
              ai_rating: pollBody?.metrics?.ai_analysis?.rating,
            },
          })
          setAnalysisJson(pollBody)
          if (pollBody.status === 'failed') {
            setAnalysisError(
              formatApiError(pollBody.feedbackText ?? pollBody.error, 'Analysis failed')
            )
            failed = true
          }
          done = true
          break
        }
      }

      setAnalysisLoading(false)
      console.log('[Technique] Analysis flow finished', {
        done,
        failed,
        totalWallMs: Date.now() - analyzeWallStart,
        analyzePostMs,
      })
      if (failed || !done) {
        if (!failed) {
          setAnalysisError(t('techniqueExtra.analyzeFailed'))
        }
        setPaddleGameOpen(false)
        setAnalysisGameBanner(null)
        openProcessFailedScreen()
      } else {
        if (paddleGameOpenRef.current) {
          setAnalysisGameBanner('finished')
        } else {
          setAnalysisGameBanner(null)
        }
        if (contactMs != null) void startHologram(id, contactMs, contactFrameRef.current)
        if (options.navigateOnDone ?? true) {
          setStep(3)
        }
      }
    } catch (err: unknown) {
      console.error('[Technique] runAnalysis error', err)
      setAnalysisError(formatApiError(err, t('techniqueExtra.analyzeError')))
      setAnalysisLoading(false)
      setPaddleGameOpen(false)
      setAnalysisGameBanner(null)
      openProcessFailedScreen()
    }
  }

  async function generateCorrectionImages(opts?: {
    forceRegenerate?: boolean
    regenerationFeedback?: string
  }) {
    if (
      correctionsLoadingGemini ||
      correctionsLoadingFal ||
      correctionsLoadingComfy ||
      correctionsLoadingTest ||
      !analysisId
    )
      return
    try {
      setCorrectionsLoadingGemini(true)
      setCorrectionsError(null)
      void ensureCorrectionNotificationPermission()

      const savedFrameIndices = (() => {
        const ctx = (analysisJson?.metrics as { correction_context?: { frame_indices?: number[] } })
          ?.correction_context
        if (Array.isArray(ctx?.frame_indices) && ctx.frame_indices.length > 0) {
          return ctx.frame_indices
        }
        if (geminiCorrectionImages.length > 0) {
          return geminiCorrectionImages.map((c) => c.frame)
        }
        return undefined
      })()

      const res = await authClient
        .$fetch<{
          corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
          correction_context?: unknown
          error?: string
        }>('/technique/correction-images', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            analysisId,
            imageProvider: 'gemini',
            ...(opts?.forceRegenerate ? { forceRegenerate: true } : {}),
            ...(opts?.forceRegenerate &&
            typeof opts.regenerationFeedback === 'string' &&
            opts.regenerationFeedback.trim()
              ? {
                  regenerationFeedback: {
                    message: opts.regenerationFeedback.trim(),
                  },
                }
              : {}),
            ...(opts?.forceRegenerate &&
            savedFrameIndices &&
            savedFrameIndices.length > 0
              ? { frameIndices: savedFrameIndices }
              : {}),
          }),
        })
        .catch((err) => ({ error: err?.message || 'Failed to generate corrections' } as any))

      const body = ((res as any)?.data ?? res) as {
        corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
        correction_context?: unknown
        error?: unknown
      }

      if (body?.corrections && body.corrections.length > 0) {
        setGeminiCorrectionImages(body.corrections)
        setCorrectionImageSource('gemini')
        setActiveCorrection(0)
        setCompareSplit(0.5)
        setCorrectionViewMode('drag')
        if (opts?.forceRegenerate) {
          setRegenerateModalVisible(false)
          setRegenerateFeedbackMessage('')
        }
        void notifyCorrectionImagesReady({
          analysisId,
          frameCount: body.corrections.length,
        })
        invalidateSessionData()
        setAnalysisJson((prev: typeof analysisJson) =>
          prev?.metrics
            ? {
                ...prev,
                metrics: {
                  ...prev.metrics,
                  has_correction_images: true,
                  ...(body.correction_context != null
                    ? { correction_context: body.correction_context }
                    : {}),
                },
              }
            : prev
        )
      } else {
        const apiError = body?.error
        if (typeof apiError === 'string') {
          setCorrectionsError(apiError)
        } else if (
          apiError &&
          typeof apiError === 'object' &&
          typeof (apiError as any).message === 'string'
        ) {
          setCorrectionsError((apiError as any).message)
        } else {
          setCorrectionsError('No correction images returned')
        }
      }
    } catch (err: any) {
      console.error('[Technique] generateCorrectionImages error', err)
      if (typeof err?.message === 'string') {
        setCorrectionsError(err.message)
      } else if (typeof err?.error === 'string') {
        setCorrectionsError(err.error)
      } else {
        setCorrectionsError('Failed to generate corrections')
      }
    } finally {
      setCorrectionsLoadingGemini(false)
    }
  }

  async function generateFalCorrectionImages() {
    if (
      correctionsLoadingGemini ||
      correctionsLoadingFal ||
      correctionsLoadingComfy ||
      correctionsLoadingTest ||
      !analysisId
    )
      return
    try {
      setCorrectionsLoadingFal(true)
      setCorrectionsFalError(null)

      const res = await authClient
        .$fetch<{
          corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
          error?: string
        }>('/technique/correction-images', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ analysisId, imageProvider: 'fal' }),
        })
        .catch((err) => ({ error: err?.message || 'Failed to generate fal corrections' } as any))

      const body = ((res as any)?.data ?? res) as {
        corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
        correction_context?: unknown
        error?: unknown
      }

      if (body?.corrections && body.corrections.length > 0) {
        setFalCorrectionImages(body.corrections)
        setCorrectionImageSource('fal')
        setActiveCorrection(0)
        setCompareSplit(0.5)
        setCorrectionViewMode('drag')
      } else {
        const apiError = body?.error
        if (typeof apiError === 'string') {
          setCorrectionsFalError(apiError)
        } else if (
          apiError &&
          typeof apiError === 'object' &&
          typeof (apiError as any).message === 'string'
        ) {
          setCorrectionsFalError((apiError as any).message)
        } else {
          setCorrectionsFalError('No fal correction images returned')
        }
      }
    } catch (err: any) {
      console.error('[Technique] generateFalCorrectionImages error', err)
      if (typeof err?.message === 'string') {
        setCorrectionsFalError(err.message)
      } else if (typeof err?.error === 'string') {
        setCorrectionsFalError(err.error)
      } else {
        setCorrectionsFalError('Failed to generate fal corrections')
      }
    } finally {
      setCorrectionsLoadingFal(false)
    }
  }

  async function generateComfyCorrectionImages() {
    if (
      correctionsLoadingGemini ||
      correctionsLoadingFal ||
      correctionsLoadingComfy ||
      correctionsLoadingTest ||
      !analysisId
    )
      return
    try {
      setCorrectionsLoadingComfy(true)
      setCorrectionsComfyError(null)

      const res = await authClient
        .$fetch<{
          corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
          error?: string
        }>('/technique/correction-images', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            analysisId,
            imageProvider: 'comfy',
            ...(typeof __DEV__ !== 'undefined' && __DEV__ ? { forceRegenerate: true } : {}),
          }),
        })
        .catch((err) => ({ error: err?.message || 'Failed to generate ComfyUI corrections' } as any))

      const body = ((res as any)?.data ?? res) as {
        corrections?: Array<{ frame: number; originalImage: string; correctedImage: string }>
        correction_context?: unknown
        error?: unknown
      }

      if (body?.corrections && body.corrections.length > 0) {
        setComfyCorrectionImages(body.corrections)
        setCorrectionImageSource('comfy')
        setActiveCorrection(0)
        setCompareSplit(0.5)
        setCorrectionViewMode('drag')
      } else {
        const apiError = body?.error
        if (typeof apiError === 'string') {
          setCorrectionsComfyError(apiError)
        } else if (
          apiError &&
          typeof apiError === 'object' &&
          typeof (apiError as any).message === 'string'
        ) {
          setCorrectionsComfyError((apiError as any).message)
        } else {
          setCorrectionsComfyError('No ComfyUI correction images returned')
        }
      }
    } catch (err: any) {
      console.error('[Technique] generateComfyCorrectionImages error', err)
      if (typeof err?.message === 'string') {
        setCorrectionsComfyError(err.message)
      } else if (typeof err?.error === 'string') {
        setCorrectionsComfyError(err.error)
      } else {
        setCorrectionsComfyError('Failed to generate ComfyUI corrections')
      }
    } finally {
      setCorrectionsLoadingComfy(false)
    }
  }

  async function generateTestPoseExtraction() {
    if (
      correctionsLoadingGemini ||
      correctionsLoadingFal ||
      correctionsLoadingComfy ||
      correctionsLoadingTest ||
      !analysisId
    )
      return
    try {
      setCorrectionsLoadingTest(true)
      setCorrectionsTestError(null)

      const res = await authClient
        .$fetch<{
          frames?: Array<{ frame: number; originalImage: string }>
          error?: string
        }>('/technique/correction-test-frames', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ analysisId }),
        })
        .catch((err) => ({ error: err?.message || 'Failed to extract test frames' } as any))

      const body = ((res as any)?.data ?? res) as {
        frames?: Array<{ frame: number; originalImage: string }>
        error?: unknown
      }

      const rawFrames = body?.frames
      if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
        const apiError = body?.error
        if (typeof apiError === 'string') {
          setCorrectionsTestError(apiError)
        } else if (
          apiError &&
          typeof apiError === 'object' &&
          typeof (apiError as any).message === 'string'
        ) {
          setCorrectionsTestError((apiError as any).message)
        } else {
          setCorrectionsTestError('No frames extracted')
        }
        return
      }

      const pairs: CorrectionPairRow[] = []
      const n = Math.min(rawFrames.length, TEST_CORRECTED_SOURCES.length)
      for (let i = 0; i < n; i++) {
        const fr = rawFrames[i]
        if (!fr || typeof fr.originalImage !== 'string') continue
        pairs.push({
          frame: fr.frame,
          originalImage: fr.originalImage.trim(),
          correctedImage: TEST_CORRECTED_SOURCES[i]!,
        })
      }

      let valid = filterValidCorrectionPairs(pairs)
      /** If validation was too strict (e.g. older URI rules), still show server + bundled pairs */
      if (valid.length === 0 && pairs.length > 0) {
        valid = pairs
      }
      if (valid.length === 0) {
        setCorrectionsTestError('Could not build test comparison pairs')
        return
      }

      setTestPoseCorrectionImages(valid)
      setCorrectionImageSource('test')
      setActiveCorrection(0)
      setCompareSplit(0.5)
      setCorrectionViewMode('drag')
    } catch (err: any) {
      console.error('[Technique] generateTestPoseExtraction error', err)
      if (typeof err?.message === 'string') {
        setCorrectionsTestError(err.message)
      } else if (typeof err?.error === 'string') {
        setCorrectionsTestError(err.error)
      } else {
        setCorrectionsTestError('Failed to extract test frames')
      }
    } finally {
      setCorrectionsLoadingTest(false)
    }
  }

  const showCoachHome = step === 1 && !uploading && !inCardRecording
  const aiCoachFlowActive = !showCoachHome || shotPickerOpen
  useEffect(() => {
    setAiCoachFlowActive(aiCoachFlowActive)
  }, [aiCoachFlowActive])
  useEffect(() => () => setAiCoachFlowActive(false), [])

  const setShellHeaderOverride = useSetShellHeaderOverride()
  // Your analysis hub (Overview | View Angles | Action Plan) shares one local shell nav.
  useFocusEffect(
    useCallback(() => {
      if (step !== 3 || resultsDetail !== 'overview') return
      const title = t('analysis.yourAnalysis')
      setShellHeaderOverride({
        title,
        onBack: () => {
          setShellHeaderOverride(null)
          resetToNewVideo()
        },
      })
      return () => setShellHeaderOverride(null)
    }, [step, resultsDetail, resetToNewVideo, setShellHeaderOverride, t])
  )

  const coachBanner =
    coachBannerLoaded && assignedCoach ? (
      <AICoachCoachReviewBanner
        assignedCoach={assignedCoach}
        fonts={{
          semiBoldFont: theme.semiBoldFont,
          mediumFont: theme.mediumFont,
          regularFont: theme.regularFont,
        }}
        sendVideoToCoach={sendVideoToCoach}
        onSendVideoToCoachChange={setSendVideoToCoach}
        interactionBusy={uploading}
        onPressCoach={() =>
          navigation.navigate('StudentCoachReviews', {
            coachId: assignedCoach.id,
            coachName: assignedCoach.name,
            coachImageUri: assignedCoach.imageUri,
          })
        }
      />
    ) : null
  const openActivitiesTab = useCallback(() => {
    const parent = navigation.getParent()
    if (parent) parent.navigate('Activities' as never)
  }, [navigation])

  return (
    <View style={styles.container}>
      {/*
        In-tab overlay (not Modal / body portal): fills the tab scene only — below Header, above bottom tab bar.
        Matches Expo / React Navigation layout so the nav bar stays visible and usable after analysis.
      */}
      {showAnalysisOverlay ? (
        <View
          style={[styles.analysisLoadingOverlay, { padding: 0, margin: 0 }]}
          pointerEvents="auto"
        >
          {paddleGameOpen ? (
            <View style={styles.paddleGameOverlayInner}>
              <View style={styles.paddleGameHeaderRow}>
                <TouchableOpacity
                  style={styles.paddleGameBackBtn}
                  onPress={() => {
                    setPaddleGameOpen(false)
                    if (analysisGameBanner === 'finished') {
                      setAnalysisGameBanner(null)
                    }
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                >
                  <Ionicons name="chevron-back" size={26} color="#86A7D2" />
                  <Text allowFontScaling={false} style={styles.paddleGameBackLabel}>
                    Back
                  </Text>
                </TouchableOpacity>
                {analysisGameBanner === 'finished' ? (
                  <TouchableOpacity
                    style={[styles.analysisStatusChip, styles.analysisStatusChipFinished]}
                    onPress={() => {
                      setPaddleGameOpen(false)
                      setAnalysisGameBanner(null)
                    }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="View Analysis"
                  >
                    <LocalSvgAsset
                      assetModule={ANALYSIS_COMPLETE_ICON}
                      width={24}
                      height={24}
                    />
                    <Text allowFontScaling={false} style={styles.analysisStatusChipText}>
                      View Analysis
                    </Text>
                  </TouchableOpacity>
                ) : analysisGameBanner === 'progress' ? (
                  <View style={[styles.analysisStatusChip, styles.analysisStatusChipProgress]}>
                    <AnalyzingDashSpinner size={22} color="#00B8FF" />
                    <Text allowFontScaling={false} style={styles.analysisStatusChipText}>
                      Analyzing…
                    </Text>
                  </View>
                ) : null}
              </View>
              <PaddlePongGame paused={false} />
            </View>
          ) : (
            <>
              <Video
                source={LOADING_VIDEO_CLIP}
                style={styles.analysisLoadingVideoCover}
                resizeMode={ResizeMode.COVER}
                shouldPlay
                isLooping
                isMuted
              />
              <View style={styles.analysisLoadingTopCta} pointerEvents="box-none">
                <View
                  style={styles.analysisChallengeRow}
                  onLayout={(e) => {
                    const measured = e.nativeEvent.layout.width
                    if (measured <= 0) return
                    const available = winW - CHALLENGE_SIDE_PADDING * 2
                    const next = Math.min(
                      1,
                      Math.max(CHALLENGE_MIN_SCALE, (challengeScale * available) / measured)
                    )
                    if (Math.abs(next - challengeScale) > 0.01) setChallengeScale(next)
                  }}
                >
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.analysisChallengeText, { fontSize: challengeFontSize }]}
                  >
                    While
                  </Text>
                  <Image
                    source={XEVO_GAME_LOGO}
                    style={{ height: challengeLogoH, width: challengeLogoH * XEVO_GAME_LOGO_ASPECT }}
                    resizeMode="contain"
                  />
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.analysisChallengeText, { fontSize: challengeFontSize }]}
                  >
                    does the work, you do the challenge.
                  </Text>
                </View>
                <GlowButton
                  label="Play a Game"
                  onPress={() => setPaddleGameOpen(true)}
                  accessibilityLabel="Play a Game"
                  style={styles.playGameBtn}
                />
              </View>
            </>
          )}
        </View>
      ) : null}
      {processFailedVisible ? (
        <View
          style={styles.processFailedOverlay}
          pointerEvents="auto"
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width
            setProcessFailedOverlayW((prev) => (Math.abs(prev - w) > 1 ? w : prev))
          }}
        >
          <View style={styles.processFailedCenter}>
            <View
              style={[
                styles.processFailedIconStack,
                { width: failVisual.overlayW, height: failVisual.stackH },
              ]}
            >
              <Video
                source={FAIL_MOTION_VIDEO}
                style={{
                  position: 'absolute',
                  width: failVisual.motionSize,
                  height: failVisual.motionSize,
                  left: Math.round((failVisual.overlayW - failVisual.motionSize) / 2),
                  top: Math.round((failVisual.stackH - failVisual.motionSize) / 2),
                }}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={processFailedVisible}
                isLooping
                isMuted
              />
              <Image
                source={FAIL_ICON}
                style={{
                  position: 'absolute',
                  width: failVisual.iconSize,
                  height: failVisual.iconSize,
                }}
                resizeMode="contain"
              />
            </View>
            <View style={styles.processFailedCopyBlock}>
              <Text allowFontScaling={false} style={styles.processFailedTitle}>
                {t('technique.analysisFailedTitle')}
              </Text>
              <Text allowFontScaling={false} style={styles.processFailedSubtitle}>
                {typeof analysisError === 'string' && analysisError.trim()
                  ? analysisError.trim()
                  : t('technique.analysisFailedSubtitle')}
              </Text>
              <GlowButton
                label={t('technique.startOver')}
                onPress={resetToNewVideo}
                style={styles.processFailedPrimaryButton}
              />
              <TouchableOpacity
                style={styles.processFailedSecondaryBtn}
                onPress={handleSendToSupport}
                activeOpacity={0.85}
              >
                <Text allowFontScaling={false} style={styles.processFailedSecondaryText}>
                  {t('technique.sendToSupport')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      <SentToSupportModal
        visible={sentToSupportVisible}
        onDone={() => {
          setSentToSupportVisible(false)
          resetToNewVideo()
        }}
      />
      {step === 1 && !showCoachHome && coachBanner ? (
        <View style={styles.coachBannerSlot}>{coachBanner}</View>
      ) : null}
      <View style={styles.scrollBody} onLayout={(e) => setScrollBodyH(e.nativeEvent.layout.height)}>
        {shotPickerOpen ? (
          <ShotDetailsPicker
            videoUri={localVideoUri ?? uploadedVideoUrl}
            initialShot={userShot}
            initialStep={shotPickerStart}
            doneLabel={t('technique.setClipScreen.analyzeVideo')}
            // Back returns to Set Clip (the picker now comes after it).
            onBack={() => setShotPickerOpen(false)}
            onDone={(shot) => {
              setUserShot(shot)
              setShotPickerOpen(false)
              setAnalyzeAfterShot(true)
            }}
          />
        ) : step === 2 ? (
          <KeyboardAwareScrollView
            ref={step2ScrollRef}
            style={styles.stepContent}
            contentContainerStyle={[
              styles.stepContentInner,
              contactStepOpen
                ? { flexGrow: 1, paddingTop: 8, paddingBottom: TAB_SCENE_SCROLL_BOTTOM_PAD }
                : { paddingBottom: TAB_SCENE_SCROLL_BOTTOM_PAD + 16 },
              contactStepOpen && effectiveScrollBodyH > 0 ? { minHeight: effectiveScrollBodyH } : null,
            ]}
            bounces={!contactStepOpen}
            nestedScrollEnabled
            directionalLockEnabled
            // Web: the strip blocks page scroll with touch-action instead; toggling overflow here could leave the page stuck unscrollable.
            // Contact step fills the viewport — lock scroll so spacing stays even.
            scrollEnabled={
              contactStepOpen ? false : Platform.OS === 'web' || !trimCarouselScrubbing
            }
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            bottomOffset={insets.bottom + 12}
          >
            <View
              style={[
                styles.step2,
                contactStepOpen && styles.step2ContactFill,
                contactStepOpen && effectiveScrollBodyH > 0
                  ? { minHeight: Math.max(0, effectiveScrollBodyH - 20) }
                  : null,
              ]}
            >
                {/* Contact step: hide Set Clip chrome but keep it mounted so Back restores timeline state. */}
                <View style={[styles.step2VideoSummaryCard, contactStepOpen && styles.hidden]}>
                  {/* Back lives in the instruction card (design), not in a title row above it. */}
                  <TouchableOpacity
                    onPress={() => {
                      void trimPreviewRef.current?.pause()
                      // Set Clip is the first step after upload, so back leaves the flow.
                      resetToNewVideo()
                    }}
                    testID={TEST_IDS.setClipBack}
                    accessibilityRole="button"
                    accessibilityLabel={t('analysis.back')}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 8 }}
                  >
                    <Ionicons name="chevron-back" size={30} color="#86A7D2" />
                  </TouchableOpacity>
                  <Text allowFontScaling={false} style={styles.step2HintText}>
                    {t('technique.setClipScreen.impactHint')}
                  </Text>
                  <View style={styles.step2SummaryThumbOuter}>
                    <View style={styles.step2SummaryThumbInner}>
                      {step2CenterFrameUri ? (
                        <Image
                          source={{ uri: normalizeThumbnailImageUri(step2CenterFrameUri) }}
                          style={styles.step2SummaryVideo}
                          resizeMode="cover"
                          fadeDuration={0}
                          onError={(e) => {
                            console.log('[Technique] step2 preview Image error', e.nativeEvent?.error)
                          }}
                        />
                      ) : uploadedVideoUrl ? (
                        <View style={[styles.step2SummaryVideo, styles.step2SummaryThumbLoading]}>
                          <ActivityIndicator color="#1657CF" />
                        </View>
                      ) : (
                        <View style={styles.step2SummaryThumbPlaceholder}>
                          <FeatherIcon name="video" size={16} color={theme.mutedForegroundColor} />
                        </View>
                      )}
                    </View>
                  </View>
                </View>

                {trimPreviewUri ? (
                  <View style={contactStepOpen ? styles.hidden : undefined}>
                  <TrimClipPreview
                    ref={trimPreviewRef}
                    videoUri={trimPreviewUri}
                    height={trimPreviewLayout.height}
                    selectionStartMs={trimRange.startMs}
                    selectionEndMs={trimRange.endMs}
                    style={styles.trimImpactPreviewOuter}
                    onNaturalSize={(ns) => {
                      setTrimPreviewNaturalSize((prev) =>
                        prev?.w === ns.w && prev?.h === ns.h ? prev : ns
                      )
                    }}
                    onDurationMs={(durationMs) => {
                      // Keep milliseconds: whole seconds put the contact and clip times off by up to half a second.
                      const sec = Math.round(durationMs) / 1000
                      setVideoDurationSeconds((prev) => (prev === sec ? prev : sec))
                    }}
                    onPositionMsChange={handleTrimPreviewPositionMs}
                  />
                  </View>
                ) : null}

                <View style={[styles.trimCard, contactStepOpen && styles.trimCardContactFill]}>
                  <View style={contactStepOpen ? styles.hidden : undefined}>
                  {uploadedVideoUrl != null ? (
                    videoDurationSeconds != null && videoDurationSeconds > 0 ? (
                      <VideoFrameCarousel
                        videoUri={localVideoUri ?? uploadedVideoUrl}
                        durationMs={videoDurationSeconds * 1000}
                        durationSec={videoDurationSeconds}
                        progress={markerProgress}
                        onProgressChange={(p) => {
                          const next = clamp01(p)
                          setMarkerProgressStable(next)
                          void seekTrimToProgress(next)
                        }}
                        framesEvery={CAROUSEL_FRAMES_EVERY}
                        videoFps={CAROUSEL_FPS}
                        maxFrames={60}
                        trimStartMs={trimRange.startMs}
                        trimEndMs={trimRange.endMs}
                        minClipDurationMs={MIN_ANALYZE_CLIP_MS}
                        maxClipDurationMs={MAX_ANALYZE_CLIP_MS}
                        onTrimChange={({ startMs, endMs }) => {
                          void trimPreviewRef.current?.pause()
                          if (videoDurationSeconds == null || videoDurationSeconds <= 0) {
                            setTrimRange({ startMs, endMs })
                            return
                          }
                          const totalMs = videoDurationSeconds * 1000
                          setTrimRange(clampClipRangeMs(startMs, endMs, totalMs))
                        }}
                        onScrubStart={() => {
                          isScrubbingRef.current = true
                          setTrimCarouselScrubbing(true)
                          void trimPreviewRef.current?.pause()
                        }}
                        onScrubEnd={() => {
                          const p =
                            pendingSeekProgressRef.current != null
                              ? pendingSeekProgressRef.current
                              : markerProgress
                          void applyTrimVideoSeek(p)
                          setTimeout(() => {
                            isScrubbingRef.current = false
                            setTrimCarouselScrubbing(false)
                          }, 120)
                        }}
                        onCenterFrameImageUriChange={setStep2CenterFrameUri}
                      />
                    ) : (
                      <View style={styles.step2CarouselLoading}>
                        <ActivityIndicator size="small" color="#2AB4FF" />
                        <Text allowFontScaling={false} style={styles.step2CarouselLoadingText}>
                          Loading video duration…
                        </Text>
                      </View>
                    )
                  ) : null}

                  {uploadedVideoUrl != null && videoDurationSeconds != null && videoDurationSeconds > 0 ? (
                    <Text allowFontScaling={false} style={styles.step2AnalysisRange} testID="set-clip-analysis-range">
                      {(() => {
                        const r = currentTrimClip ?? trimRange
                        const lenMs = Math.max(0, r.endMs - r.startMs)
                        return t('technique.setClipScreen.analysisRange', {
                          start: formatTimeFromMs(r.startMs),
                          // Round the end up so a sub-second clip doesn't read "0:00 - 0:00".
                          end: formatTimeFromMs(Math.ceil(r.endMs / 1000) * 1000),
                          sec: (lenMs / 1000).toFixed(1),
                          max: MAX_ANALYZE_CLIP_MS / 1000,
                        })
                      })()}
                    </Text>
                  ) : null}
                  </View>

                  {uploadedVideoUrl != null && videoDurationSeconds != null && videoDurationSeconds > 0 && currentTrimClip ? (
                    <ContactFrameGrid
                      videoUri={localVideoUri ?? uploadedVideoUrl}
                      durationMs={Math.round(videoDurationSeconds * 1000)}
                      contactMs={contactMs}
                      clipStartMs={currentTrimClip.startMs}
                      clipEndMs={currentTrimClip.endMs}
                      onChangeContactMs={(ms) => {
                        void trimPreviewRef.current?.pause()
                        const p = clamp01(ms / (videoDurationSeconds * 1000))
                        setMarkerProgressStable(p)
                        void applyTrimVideoSeek(p)
                      }}
                      onChangeContactFrame={(frame) => {
                        contactFrameRef.current = frame
                      }}
                      contactStep={contactStepOpen}
                      contactStepHeight={
                        contactStepOpen && effectiveScrollBodyH > 0
                          ? Math.max(320, effectiveScrollBodyH - 20)
                          : undefined
                      }
                      onCloseContactStep={() => setContactStepOpen(false)}
                      onConfirm={() => {
                        setShotPickerStart('shot')
                        setShotPickerOpen(true)
                      }}
                    />
                  ) : null}

                  {/* Design: Set Clip no longer lists saved clips; analysis uses the blue-handle range. */}
                  {SHOW_CLIPS_LIST ? (
                  <View style={styles.clipsList}>
                    {/* Current blue-handle range, not yet set. */}
                    <View style={styles.clipRow}>
                      <TouchableOpacity
                        style={[styles.step2TrimTrashBtn, clips.length === 0 && styles.step2TrimTrashBtnDisabled]}
                        onPress={() => setClips([])}
                        activeOpacity={0.85}
                        disabled={clips.length === 0}
                        accessibilityRole="button"
                        accessibilityLabel={t('techniqueExtra.clearAllClips')}
                      >
                        <FeatherIcon name="trash-2" size={20} color={STEP2_TRASH_ICON} />
                      </TouchableOpacity>
                      <Text style={styles.clipText} numberOfLines={1}>
                        <Text style={styles.clipLabel}>CLIP {clips.length + 1}</Text>
                        {'  '}
                        {formatTimeFromMs(currentTrimClip?.startMs ?? trimRange.startMs)} -{' '}
                        {formatTimeFromMs(currentTrimClip?.endMs ?? trimRange.endMs)}
                      </Text>
                      <TouchableOpacity style={styles.setClipButton} onPress={addClipAtCurrentMarker} activeOpacity={0.9}>
                        <Text style={styles.setClipButtonText}>{t('technique.setClip')}</Text>
                        <Ionicons name="lock-open-outline" size={20} color="#0A1120" />
                      </TouchableOpacity>
                    </View>
                    {clips.map((clip, idx) => (
                      <View key={clip.id} style={styles.clipRow}>
                        <TouchableOpacity
                          style={styles.step2TrimTrashBtn}
                          onPress={() => removeClip(clip.id)}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={t('technique.setClipScreen.removeClip', { n: idx + 1 })}
                        >
                          <FeatherIcon name="trash-2" size={20} color={STEP2_TRASH_ICON} />
                        </TouchableOpacity>
                        <Text style={styles.clipText} numberOfLines={1}>
                          <Text style={styles.clipLabel}>CLIP {idx + 1}</Text>
                          {'  '}
                          {formatTimeFromMs(clip.startMs)} - {formatTimeFromMs(clip.endMs)}
                        </Text>
                        <View style={styles.clipSetPill}>
                          <Text style={styles.clipSetPillText}>{t('technique.setClipScreen.clipSet')}</Text>
                          <Ionicons name="lock-closed-outline" size={20} color="#FFFFFF" />
                        </View>
                      </View>
                    ))}
                  </View>
                  ) : null}
                </View>
              <View style={[styles.step2BottomBar, contactStepOpen && styles.hidden]}>
                <View style={styles.step2BottomBarHalf}>
                  <TouchableOpacity
                    style={[styles.step2TryNewVideoBtn, styles.step2BottomBarBtnFill]}
                    onPress={resetToNewVideo}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={t('techniqueExtra.tryNewVideo')}
                  >
                    <Text style={styles.step2TryNewVideoText} numberOfLines={2}>
                      {t('techniqueExtra.tryNewVideo')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.step2BottomBarHalf}>
                  <TouchableOpacity
                    style={[styles.analyseButton, styles.step2BottomBarBtnFill]}
                    testID={TEST_IDS.setClipNext}
                    onPress={() => {
                      if (analysisReady) {
                        setStep(3)
                        return
                      }
                      void trimPreviewRef.current?.pause()
                      // Contact step: confirm the cropped impact frame, then open the shot picker.
                      if (contactMs != null) {
                        setContactStepOpen(true)
                      } else {
                        setShotPickerStart('shot')
                        setShotPickerOpen(true)
                      }
                    }}
                    activeOpacity={0.9}
                    disabled={
                      !uploadedVideoId ||
                      analysisLoading ||
                      currentTrimClip == null ||
                      currentTrimClip.endMs <= currentTrimClip.startMs
                    }
                  >
                    <View style={styles.analyseButtonInner}>
                      <PrimaryFill radius={UI.btnRadius} />
                      {analysisLoading ? (
                        <ActivityIndicator size="small" color={UI.btnPrimaryText} />
                      ) : analysisReady ? (
                        <>
                          <Text style={styles.analyseButtonText} numberOfLines={1}>
                            View Results
                          </Text>
                          <FeatherIcon name="arrow-right" size={20} color={UI.btnPrimaryText} />
                        </>
                      ) : (
                        <Text style={styles.analyseButtonText} numberOfLines={2}>
                          {t('technique.setClipScreen.next')}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAwareScrollView>
        ) : step === 3 && resultsDetail === 'pose' ? (
          <Smart3DView
            analysisId={analysisId}
            poseFrames={step3PoseFrames}
            impactFrame={
              typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                ? biomechanicsSummary.timing.impact_frame
                : null
            }
            fps={biomechanicsSummary?.timing?.fps ?? null}
            viewId={userShot?.viewId ?? null}
            shotLabel={userShot?.shotLabel ?? proReferenceShot}
            errors={technicalErrorsList}
            initialPart={smart3dPart}
            initialLayer={smart3dLayer}
            onDrills={() => openDrills('pose')}
            onClose={() => {
              setSmart3dPart(null)
              setSmart3dLayer('player')
              setResultsDetail(poseReturn)
            }}
          />
        ) : step === 3 && resultsDetail === 'drills' ? (
          <SuggestedDrillsPage
            shotLabel={userShot?.shotLabel ?? proReferenceShot}
            strokePreset={userShot?.strokePreset ?? null}
            onClose={() => setResultsDetail(drillsReturn)}
          />
        ) : step === 3 && resultsDetail === 'trackProgress' ? (
          <TrackProgressView
            videoUri={uploadedVideoUrl}
            idealVideoUri={proLibraryVideoUrl(retrieval, userShot)}
            analysisId={analysisId}
            metrics={compareMetricsFromSummary(biomechanicsSummary, t)}
            score={headlineScore}
            onClose={() => setResultsDetail('overview')}
            onCompareAnother={() => navigation.getParent()?.navigate('Progress' as never)}
          />
        ) : step === 3 && resultsDetail === 'mistakes' ? (
          <BiggestMistakesView
            videoUri={uploadedVideoUrl}
            videoKey={analysisId ?? 'technique-step3'}
            analysisId={analysisId}
            poseFrames={step3PoseFrames}
            totalFrames={overlayTotalFrames}
            errors={technicalErrorsList}
            elbowDeg={
              typeof biomechanicsSummary?.angles_deg_proxy?.elbow_impact_deg === 'number'
                ? biomechanicsSummary.angles_deg_proxy.elbow_impact_deg
                : null
            }
            torsoDeg={
              typeof biomechanicsSummary?.angles_deg_proxy?.torso_sep_delta_deg === 'number'
                ? biomechanicsSummary.angles_deg_proxy.torso_sep_delta_deg
                : typeof biomechanicsSummary?.angles_deg_proxy?.shoulder_hip_sep_impact_deg === 'number'
                  ? biomechanicsSummary.angles_deg_proxy.shoulder_hip_sep_impact_deg
                  : null
            }
            impactFrame={
              typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                ? biomechanicsSummary.timing.impact_frame
                : null
            }
            fps={biomechanicsSummary?.timing?.fps ?? null}
            onClose={() => setResultsDetail('overview')}
          />
        ) : step === 3 && resultsDetail === 'compare' ? (
          <CompareWithPro
            videoUri={uploadedVideoUrl}
            referenceImage={
              typeof correctionImages[0]?.correctedImage === 'string'
                ? { uri: correctionImages[0].correctedImage }
                : correctionImages[0]?.correctedImage ?? null
            }
            referenceVideoUri={proLibraryVideoUrl(retrieval, userShot)}
            elbowDeg={
              typeof biomechanicsSummary?.angles_deg_proxy?.elbow_impact_deg === 'number'
                ? biomechanicsSummary.angles_deg_proxy.elbow_impact_deg
                : null
            }
            elbowDeltaDeg={
              typeof biomechanicsSummary?.angles_deg_proxy?.elbow_delta_deg === 'number'
                ? biomechanicsSummary.angles_deg_proxy.elbow_delta_deg
                : null
            }
            torsoDeg={
              typeof biomechanicsSummary?.angles_deg_proxy?.torso_sep_delta_deg === 'number'
                ? biomechanicsSummary.angles_deg_proxy.torso_sep_delta_deg
                : typeof biomechanicsSummary?.angles_deg_proxy?.shoulder_hip_sep_impact_deg === 'number'
                  ? biomechanicsSummary.angles_deg_proxy.shoulder_hip_sep_impact_deg
                  : null
            }
            wristBodyPerS={
              typeof biomechanicsSummary?.speeds_body?.wrist_peak_body_per_s === 'number'
                ? biomechanicsSummary.speeds_body.wrist_peak_body_per_s
                : null
            }
            power={typeof physicalMetrics?.power === 'number' ? physicalMetrics.power : null}
            errors={technicalErrorsList}
            onClose={() => setResultsDetail('overview')}
            onSmart3d={() => openSmart3d(null, 'compare')}
            onDrills={() => openDrills('compare')}
            analysisId={analysisId}
            contactMs={
              typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                ? (biomechanicsSummary.timing.impact_frame / (biomechanicsSummary.timing.fps || 30)) * 1000
                : null
            }
          />
        ) : step === 3 && resultsDetail === 'shotVsIdeal' ? (
          <ShotVsIdealView
            videoUri={uploadedVideoUrl}
            idealVideoUri={proLibraryVideoUrl(retrieval, userShot)}
            analysisId={analysisId}
            initialJoint={shotVsIdealJoint}
            errors={technicalErrorsList}
            poseFrames={step3PoseFrames}
            impactFrame={
              typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                ? biomechanicsSummary.timing.impact_frame
                : null
            }
            onClose={() => setResultsDetail('overview')}
            onDrills={() => openDrills('shotVsIdeal')}
          />
        ) : (
        <ScrollView
          ref={resultsScrollRef}
          style={styles.stepContent}
          contentContainerStyle={[
            styles.stepContentInner,
            step === 1
              ? {
                  paddingBottom: STEP1_BOTTOM_GAP,
                  paddingHorizontal: STEP1_HORIZONTAL_PADDING,
                }
              : step === 3
                ? {
                    paddingBottom: TAB_SCENE_SCROLL_BOTTOM_PAD,
                    paddingHorizontal: STEP3_HORIZONTAL_PADDING,
                  }
                : { paddingBottom: TAB_SCENE_SCROLL_BOTTOM_PAD },
            step === 1 && uploading && scrollBodyH > 0 ? { minHeight: scrollBodyH } : null,
          ]}
          scrollEnabled={(step !== 1 || showCoachHome) && !smartFocusScrubbing}
          bounces={step !== 1 || showCoachHome}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          directionalLockEnabled
        >
        {false && (
          <View style={styles.profileCard}>
            <Text style={styles.profileTitle}>Are you:</Text>
            <View style={styles.profileChoiceRow}>
              <TouchableOpacity
                style={[styles.profileChoicePill, dominantHand === 'left' && styles.profileChoicePillActive]}
                onPress={() => setDominantHand('left')}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, dominantHand === 'left' && styles.profileChoiceTextActive]}>
                  Left Handed
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.profileChoicePill, dominantHand === 'right' && styles.profileChoicePillActive]}
                onPress={() => setDominantHand('right')}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, dominantHand === 'right' && styles.profileChoiceTextActive]}>
                  Right Handed
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.profileTitle, { marginTop: 14 }]}>What side of court do you play?</Text>
            <View style={styles.profileChoiceRow}>
              <TouchableOpacity
                style={[styles.profileChoicePill, courtSide === 'left' && styles.profileChoicePillActive]}
                onPress={() => setCourtSide('left')}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, courtSide === 'left' && styles.profileChoiceTextActive]}>
                  Left
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.profileChoicePill, courtSide === 'right' && styles.profileChoicePillActive]}
                onPress={() => setCourtSide('right')}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, courtSide === 'right' && styles.profileChoiceTextActive]}>
                  Right
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.courtWrap}>
              <View style={styles.courtImageArea}>
                <Image source={COURT_IMAGE} style={styles.courtImage} resizeMode="contain" />
                {courtSide && (
                  <Image
                    source={BALL_IMAGE}
                    style={[
                      styles.courtBall,
                      courtSide === 'left' ? styles.courtBallLeft : styles.courtBallRight,
                    ]}
                    resizeMode="contain"
                  />
                )}
              </View>
            </View>

            <GlowButton
              label="Set your Ranking"
              onPress={() => setStep(2)}
              disabled={!canContinueProfileStep1}
              style={styles.profileNextButton}
            />
          </View>
        )}

        {false && (
          <View style={styles.profileCard}>
            <Text style={styles.profileTitle}>Set your Ranking</Text>
            <Text style={styles.profileSubtitle}>Do you have a ranking rating?</Text>
            <View style={styles.profileChoiceRow}>
              <TouchableOpacity
                style={[styles.profileChoicePill, hasRanking === false && styles.profileChoicePillActive]}
                onPress={() => {
                  setHasRanking(false)
                  setRankingOrg(null)
                  setRankingValue('')
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, hasRanking === false && styles.profileChoiceTextActive]}>
                  No
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.profileChoicePill, hasRanking === true && styles.profileChoicePillActive]}
                onPress={() => setHasRanking(true)}
                activeOpacity={0.85}
              >
                <Text style={[styles.profileChoiceText, hasRanking === true && styles.profileChoiceTextActive]}>
                  Yes
                </Text>
              </TouchableOpacity>
            </View>

            {hasRanking === false && (
              <>
                <Text style={[styles.profileTitle, { marginTop: 14 }]}>Set your Level</Text>
                <View style={styles.levelList}>
                  {LEVEL_OPTIONS.map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.levelOption, level === opt && styles.levelOptionActive]}
                      onPress={() => setLevel(opt)}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.levelOptionText, level === opt && styles.levelOptionTextActive]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {hasRanking === true && (
              <>
                <Text style={[styles.profileTitle, { marginTop: 14 }]}>Choose ranking source</Text>
                <View style={styles.rankOrgWrap}>
                  {RANKING_ORG_OPTIONS.map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.rankOrgChip, rankingOrg === opt && styles.rankOrgChipActive]}
                      onPress={() => setRankingOrg(opt)}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.rankOrgChipText, rankingOrg === opt && styles.rankOrgChipTextActive]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  value={rankingValue}
                  onChangeText={setRankingValue}
                  placeholder={t('profileSetup.ratingPlaceholder')}
                  placeholderTextColor={theme.mutedForegroundColor}
                  style={styles.rankInput}
                />
              </>
            )}

            <GlowButton
              label={t('techniqueExtra.goToUpload')}
              onPress={() => setStep(3)}
              disabled={!canContinueProfileStep2}
              style={styles.profileNextButton}
            />
          </View>
        )}

        {step === 1 && showCoachHome ? (
          <CoachHome
            displayName={typeof session?.user?.name === 'string' ? session.user.name : ''}
            userId={typeof session?.user?.id === 'string' ? session.user.id : null}
            onAnalyze={() => startHowToFlow('gallery')}
            onRecord={() => startHowToFlow('record')}
            onGallery={() => startHowToFlow('gallery')}
            onCloud={() => startHowToFlow('cloud')}
            onViewActivities={openActivitiesTab}
            onHasHistory={setHomeHasHistory}
            coach={coachBanner}
            onViewCoachReviews={() => {
              if (!assignedCoach) return
              navigation.navigate('StudentCoachReviews', {
                coachId: assignedCoach.id,
                coachName: assignedCoach.name,
                coachImageUri: assignedCoach.imageUri,
              })
            }}
            viewportHeight={effectiveScrollBodyH}
          />
        ) : null}

        {step === 1 && !showCoachHome && (
          <View style={styles.step1}>
              <View style={styles.frameWrap}>
                {!step1FrameMeasured ? (
                  // Pre-measure: plain background-colored box at the fallback size (no glow/border),
                  // so there's no "estimate then snap" flicker — the framed box only paints at its
                  // final measured size.
                  <View
                    style={{
                      width: step1FrameDims.w,
                      height: step1FrameDims.h,
                      backgroundColor: theme.backgroundColor,
                    }}
                  />
                ) : (
                <View
                  style={[
                    styles.frameOuter,
                    {
                      width: step1FrameDims.w,
                      height: step1FrameDims.h,
                      backgroundColor: theme.backgroundColor,
                    },
                  ]}
                >
                  <Svg width={step1FrameDims.w} height={step1FrameDims.h} style={StyleSheet.absoluteFill}>
                    <Defs>
                      <SvgLinearGradient
                        id="frameStroke"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={step1FrameDims.h}
                        gradientUnits="userSpaceOnUse"
                      >
                        {/* Visible all round, brightest at the top (design). */}
                        <Stop offset="0" stopColor={UI.accentStrong} stopOpacity={0.95} />
                        <Stop offset="1" stopColor={UI.accentStrong} stopOpacity={0.55} />
                      </SvgLinearGradient>
                      <Filter id="insetGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <FeGaussianBlur in="SourceGraphic" stdDeviation={20} />
                      </Filter>
                    </Defs>
                    {/* transparent fill — bg comes from the View behind */}
                    <Rect
                      x={1}
                      y={1}
                      width={step1FrameDims.w - 2}
                      height={step1FrameDims.h - 2}
                      rx={FRAME_RADIUS}
                      ry={FRAME_RADIUS}
                      fill="transparent"
                    />
                    {/* inset glow — blurred blue rect clipped to the panel edges */}
                    <Rect
                      x={1}
                      y={1}
                      width={step1FrameDims.w - 2}
                      height={step1FrameDims.h - 2}
                      rx={FRAME_RADIUS}
                      ry={FRAME_RADIUS}
                      fill="none"
                      stroke="#0066FF"
                      strokeWidth={40}
                      strokeOpacity={0.25}
                      filter="url(#insetGlow)"
                    />
                    {/* gradient border on top */}
                    <Rect
                      x={1}
                      y={1}
                      width={step1FrameDims.w - 2}
                      height={step1FrameDims.h - 2}
                      rx={FRAME_RADIUS}
                      ry={FRAME_RADIUS}
                      fill="none"
                      stroke="url(#frameStroke)"
                      strokeWidth={2}
                    />
                  </Svg>
                  {uploading ? (
                    <View style={styles.frameMedia}>
                      {localVideoUri ? (
                        <Video
                          source={{ uri: localVideoUri }}
                          style={StyleSheet.absoluteFill}
                          // Web: expo-av sizes the <video> to its intrinsic ratio unless told to fill.
                          videoStyle={{ width: '100%', height: '100%' }}
                          resizeMode={ResizeMode.COVER}
                          shouldPlay={false}
                          isMuted
                        />
                      ) : null}
                      <View style={styles.uploadDim} />
                      <View style={styles.uploadProgressWrap} testID={TEST_IDS.techniqueUploadProgress}>
                        <LocalSvgAsset assetModule={UPLOADING_STEP_ICON} width={60} height={60} />
                        <View style={styles.uploadProgressBarTrack}>
                          <View
                            style={[
                              styles.uploadProgressBarFill,
                              {
                                width: `${Math.max(0, Math.min(100, uploadProgress))}%`,
                              },
                            ]}
                          />
                        </View>
                        <Text style={styles.uploadingText}>{t('technique.uploadingVideo')}</Text>
                      </View>
                    </View>
                  ) : inCardRecording ? (
                    <InCardRecorder
                      style={styles.frameMedia}
                      onRecorded={handleInCardRecorded}
                      onUnavailable={handleInCardUnavailable}
                      onCancel={() => setInCardRecording(false)}
                    />
                  ) : (
                  <View style={styles.frameInner}>
                    <View style={styles.uploadSection}>
                      <Text style={styles.uploadTitle}>{t('technique.uploadTitle')}</Text>
                      <LocalSvgAsset
                        assetModule={CHOOSE_FILE_ICON}
                        width={step1IconSize}
                        height={step1IconSize}
                      />
                      <GlowButton
                        label={t('technique.chooseFile')}
                        onPress={() => startHowToFlow('gallery')}
                        testID={TEST_IDS.techniqueChooseFile}
                        height={44}
                        radius={22}
                        style={styles.chooseFileBtn}
                      />
                    </View>
                    <View style={styles.recordSection}>
                      <Text style={styles.recordLabel}>{t('techniqueExtra.recordNewVideo')}</Text>
                      <TouchableOpacity
                        style={styles.recordButton}
                        onPress={() => startHowToFlow('record')}
                        testID={TEST_IDS.techniqueRecord}
                        activeOpacity={0.85}
                      >
                        <View style={styles.recordButtonInner} />
                      </TouchableOpacity>
                    </View>
                  </View>
                  )}
                </View>
                )}
              </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.step2}>
            <TechniqueResults
              section={resultSection}
              onSectionChange={onResultSectionChange}
              tabs={resultSectionTabs}
              score={headlineScore}
              rating={typeof aiAnalysis?.rating === 'string' ? aiAnalysis.rating : null}
              summary={metricsBlurb}
              diagnosis={dialDiagnosis}
              strengths={strengthsList}
              weaknesses={technicalErrorsList}
              shotLabel={userShot?.shotLabel ?? proReferenceShot}
              physicalMetrics={physicalMetrics}
              poseFrames={step3PoseFrames}
              impactFrame={
                typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                  ? biomechanicsSummary.timing.impact_frame
                  : null
              }
              onCompare={() => setResultsDetail('compare')}
              floatPill={false}
              viewAngles={
                uploadedVideoUrl ? (
                  <ViewAnglesPage
                    videoUri={uploadedVideoUrl}
                    videoKey={analysisId ?? 'technique-step3'}
                    analysisId={analysisId}
                    shotLabel={userShot?.shotLabel ?? proReferenceShot}
                    poseFrames={step3PoseFrames}
                    totalFrames={overlayTotalFrames}
                    impactFrame={
                      typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                        ? biomechanicsSummary.timing.impact_frame
                        : null
                    }
                    fps={biomechanicsSummary?.timing?.fps ?? null}
                    framesPrepToImpact={biomechanicsSummary?.timing?.frames_prep_to_impact ?? null}
                    errors={technicalErrorsList}
                    onOpenShotVsIdeal={(j) => {
                      setShotVsIdealJoint(j)
                      setResultsDetail('shotVsIdeal')
                    }}
                  />
                ) : null
              }
              actionPlan={
                <ActionPlanPage
                  shotLabel={userShot?.shotLabel ?? proReferenceShot}
                  errors={technicalErrorsList}
                  analysisId={analysisId}
                  thumbUri={step2CenterFrameUri}
                  videoUri={localVideoUri ?? uploadedVideoUrl}
                  poseFrames={step3PoseFrames}
                  impactFrame={
                    typeof biomechanicsSummary?.timing?.impact_frame === 'number'
                      ? biomechanicsSummary.timing.impact_frame
                      : null
                  }
                  onOpenFix={openMistakeFix}
                  onSeeCorrectMovement={(firstId) => {
                    setShotVsIdealJoint(firstId)
                    setResultsDetail('shotVsIdeal')
                  }}
                />
              }
              smartFocus={
            <>
            <AnalysisOverview
              analysisId={analysisId}
              videoUri={uploadedVideoUrl}
              videoKey={analysisId ?? 'technique-step3'}
              poseFrames={step3PoseFrames}
              totalFrames={overlayTotalFrames}
              score={headlineScore}
              rating={typeof aiAnalysis?.rating === 'string' ? aiAnalysis.rating : null}
              shotLabel={null}
              showHubChrome={false}
              summary={metricsBlurb}
              diagnosis={dialDiagnosis}
              strengths={strengthsList}
              weaknesses={technicalErrorsList}
              metrics={physicalMetrics}
              detail={resultsDetail}
              onPriorityFixes={() => onResultSectionChange('actionPlan')}
              onProgress={() => setResultsDetail('trackProgress')}
              onSmart3d={() => openSmart3d(null, 'overview')}
              onScrubbingChange={setSmartFocusScrubbing}
            />
            {false ? (
              <View style={styles.step3EarlyFeedbackWrap}>
                <CoachDoneWellSection strengths={strengthsList} />
              </View>
            ) : null}

            {false && metrics && localeAnalysis && physicalMetrics ? (
              <View style={styles.poseGaugeSectionWrap}>
                <PhysicalMetricsSection
                  metrics={physicalMetrics}
                  history={physicalHistory}
                  currentAnalysisId={analysisId}
                  contentWidth={step3VideoWidth}
                  compareMode
                />
              </View>
            ) : null}

            {resultsDetail === 'pose' && uploadedVideoUrl && analysisJson?.status === 'completed' ? (
              <View style={styles.step3PosesSection}>
                <View style={styles.step3PosesDivider} />
                <View style={styles.step3PosesHeader}>
                  <Text allowFontScaling={false} style={styles.step3PosesTitle}>
                    {t('technique.posesSectionTitle')}
                  </Text>
                  <Text allowFontScaling={false} style={styles.step3PosesCaption}>
                    {t('technique.posesSectionCaption')}
                  </Text>
                </View>
                <View style={styles.step3FullWidthBlock}>
                  <TechniqueAnalysisVideoPanel
                    videoUri={uploadedVideoUrl}
                    videoKey={analysisId ?? 'technique-step3'}
                    width={step3VideoWidth}
                    poseFrames={step3PoseFrames}
                    totalVidFrames={step3TotalVidFrames}
                    qualitySession={{
                      rating: typeof aiAnalysis?.rating === 'string' ? aiAnalysis.rating : null,
                      score: headlineScore ?? null,
                    }}
                    isLooping
                    showDetailedPoseOverlay
                  />
                </View>
                {bodyMobility ? <BodyMobilitySection data={bodyMobility} /> : null}
              </View>
            ) : null}

            {false && headlineScore != null && (
              <LinearGradient
                colors={[...STEP3_CARD_GRADIENT_COLORS]}
                locations={[...STEP3_CARD_GRADIENT_LOCATIONS]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.scoreBreakdownGradientWrap}
              >
                <View style={styles.scoreBreakdownInner}>
                  {(
                    [
                      { label: t('activities.technique'), value: scoreBreakdown.technique, icon: CATEGORY_ICON_TECHNIQUE },
                      { label: t('activities.outcome'), value: scoreBreakdown.outcome, icon: CATEGORY_ICON_OUTCOME },
                      { label: t('activities.tactics'), value: scoreBreakdown.tactics, icon: CATEGORY_ICON_TACTICS },
                      /** Hidden row — keeps confidence wired; toggle `hide` to show again */
                      {
                        label: t('activities.confidence'),
                        value: confidenceBreakdown.score,
                        icon: CATEGORY_ICON_TECHNIQUE,
                        hide: true,
                      },
                    ] as const
                  )
                    .filter((row) => !('hide' in row && row.hide))
                    .map((row) => {
                      const v =
                        typeof row.value === 'number' ? Math.max(0, Math.min(100, row.value)) : null
                      return (
                        <View key={row.label} style={styles.scoreBreakdownRow}>
                          <View style={styles.scoreBreakdownIconWrap}>
                            <LocalSvgAsset assetModule={row.icon} width={48} height={48} />
                          </View>
                          <View style={styles.scoreBreakdownMidCol}>
                            <Text allowFontScaling={false} style={styles.scoreBreakdownLabel}>
                              {row.label}
                            </Text>
                            <ProLibraryGradientProgressBar
                              progress={v ?? 0}
                              fillColor="#00BBFF"
                              trackColor="#061428"
                              height={8}
                              strokeWidth={2}
                              outerBorderRadius={6}
                              innerBorderRadius={4}
                              fillBorderRadius={3}
                              style={styles.scoreBreakdownGradientBar}
                            />
                          </View>
                          <View style={styles.scoreBreakdownScoreCol}>
                            <Text allowFontScaling={false} style={styles.scoreBreakdownScoreMain}>
                              {v != null ? `${Math.round(v)}` : '—'}
                            </Text>
                            <Text allowFontScaling={false} style={styles.scoreBreakdownScoreDenom}>
                              /100
                            </Text>
                          </View>
                        </View>
                      )
                    })}
                </View>
              </LinearGradient>
            )}

            {false && metrics && localeAnalysis ? (
              <View style={styles.step3InsightBeforeChartWrap}>
                <CoachStrengthFocusInsightCards content={coachInsightCards} />
              </View>
            ) : null}

            {false && (analysisError || analysisJson) ? (
              <View style={styles.step3}>
                <View style={styles.placeholderCard}>
                  {analysisError ? (
                    <Text style={styles.placeholderHint}>{analysisError}</Text>
                  ) : (
                    <>
                      {biomechanicsSummary ? (
                        <View style={styles.step3MotionEvidenceWrap}>
                          <MotionEvidenceSection summary={biomechanicsSummary} />
                        </View>
                      ) : null}

                      {localeAnalysis ? (
                        <View style={styles.step3CoachFeedbackWrap}>
                          <CoachAnalysisAccordions
                            omitStrengths
                            data={{
                              rating:
                                aiAnalysis?.rating != null
                                  ? String(aiAnalysis.rating)
                                  : null,
                              score: headlineScore ?? null,
                              diagnosis:
                                typeof localeAnalysis.diagnosis === 'string'
                                  ? localeAnalysis.diagnosis
                                  : null,
                              shotContext: null,
                              strengths: strengthsList,
                              technicalErrors: technicalErrorsList,
                              actionableCorrections: actionableCorrectionsList,
                              recommendations: recommendationsList,
                            }}
                          />
                        </View>
                      ) : null}

                      {localeAnalysis ? (
                        <View style={styles.correctionSectionDivider} />
                      ) : null}

                      {localeAnalysis && (
                        <View style={styles.correctionSection}>
                          <View style={styles.correctionSectionTitleRow}>
                            <View style={styles.correctionTitleBlock}>
                              <View style={styles.correctionEyebrowRow}>
                                <Text style={styles.correctionSectionEyebrow}>{t('technique.poseCorrections')}</Text>
                                <View style={styles.correctionBetaPill}>
                                  <Text style={styles.correctionBetaPillText}>{t('common.beta')}</Text>
                                </View>
                              </View>
                            </View>
                            {(geminiCorrectionImages.length > 0 && !correctionsLoadingGemini) ||
                            correctionImages.length > 0 ? (
                              <View style={styles.correctionModeIcons}>
                                {geminiCorrectionImages.length > 0 && !correctionsLoadingGemini ? (
                                  <TouchableOpacity
                                    onPress={() => {
                                      setRegenerateFeedbackMessage('')
                                      setRegenerateModalVisible(true)
                                    }}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    style={styles.correctionRegenCompactBtn}
                                    activeOpacity={0.85}
                                    disabled={correctionsLoadingGemini}
                                  >
                                    <FeatherIcon name="refresh-cw" size={14} color="#00BBFF" />
                                    <Text
                                      allowFontScaling={false}
                                      style={styles.correctionRegenCompactText}
                                    >
                                      {t('correctionModal.regenerate')}
                                    </Text>
                                  </TouchableOpacity>
                                ) : null}
                                {correctionImages.length > 0 ? (
                                  <>
                                <TouchableOpacity
                                  onPress={() => setCorrectionViewMode('sideBySide')}
                                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  style={[
                                    styles.correctionModeIconWrap,
                                    correctionViewMode === 'sideBySide' && styles.correctionModeIconWrapActive,
                                  ]}
                                  activeOpacity={0.85}
                                >
                                  <SideBySideModeIcon
                                    color={
                                      correctionViewMode === 'sideBySide'
                                        ? CORRECTION_MODE_ICON_ACTIVE
                                        : CORRECTION_MODE_ICON_GREY
                                    }
                                    strokeOpacity={correctionViewMode === 'sideBySide' ? 1 : 0.65}
                                  />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => setCorrectionViewMode('drag')}
                                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  style={[
                                    styles.correctionModeIconWrap,
                                    correctionViewMode === 'drag' && styles.correctionModeIconWrapActive,
                                  ]}
                                  activeOpacity={0.85}
                                >
                                  <DragModeIcon
                                    color={
                                      correctionViewMode === 'drag'
                                        ? CORRECTION_MODE_ICON_ACTIVE
                                        : CORRECTION_MODE_ICON_GREY
                                    }
                                    strokeOpacity={correctionViewMode === 'drag' ? 1 : 0.65}
                                  />
                                </TouchableOpacity>
                                  </>
                                ) : null}
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.correctionSectionBody}>
                            {lowResolutionUpload ? (
                              <View style={styles.lowResolutionNotice}>
                                <FeatherIcon name="alert-triangle" size={14} color="#FFB020" />
                                <Text style={styles.lowResolutionNoticeText}>
                                  {t('technique.lowResolutionBlocked')}
                                </Text>
                              </View>
                            ) : null}

                            {SHOW_GENERATE_POSES_TEST ? (
                              <TouchableOpacity
                                style={[styles.correctionGenerateButtonSecondary, { marginBottom: 12 }]}
                                onPress={generateTestPoseExtraction}
                                disabled={
                                  correctionsLoadingGemini ||
                                  correctionsLoadingFal ||
                                  correctionsLoadingComfy ||
                                  correctionsLoadingTest ||
                                  !analysisId
                                }
                                activeOpacity={0.9}
                              >
                                <View style={styles.correctionGenerateButtonSecondaryInner}>
                                  <FeatherIcon name="layers" size={16} color="#00BBFF" />
                                  <Text style={styles.correctionGenerateButtonSecondaryText}>
                                    Generate poses (test)
                                  </Text>
                                </View>
                              </TouchableOpacity>
                            ) : null}

                            {canShowCorrectionSourceChips ? (
                              <View style={styles.correctionSourceRow}>
                                {(SHOW_LEGACY_CORRECTIONS ||
                                  visibleGeminiCorrectionImages.length > 0) && (
                                  <TouchableOpacity
                                    onPress={() => {
                                      if (visibleGeminiCorrectionImages.length > 0) {
                                        setCorrectionImageSource('gemini')
                                      }
                                    }}
                                    activeOpacity={0.85}
                                    disabled={visibleGeminiCorrectionImages.length === 0}
                                    style={[
                                      styles.correctionSourceChip,
                                      correctionImageSource === 'gemini' &&
                                        styles.correctionSourceChipActive,
                                      visibleGeminiCorrectionImages.length === 0 &&
                                        styles.correctionSourceChipDisabled,
                                    ]}
                                  >
                                    <Text style={styles.correctionSourceChipText}>Gemini</Text>
                                  </TouchableOpacity>
                                )}
                                {(SHOW_LEGACY_CORRECTIONS || visibleFalCorrectionImages.length > 0) && (
                                  <TouchableOpacity
                                    onPress={() => {
                                      if (visibleFalCorrectionImages.length > 0) {
                                        setCorrectionImageSource('fal')
                                      }
                                    }}
                                    activeOpacity={0.85}
                                    disabled={visibleFalCorrectionImages.length === 0}
                                    style={[
                                      styles.correctionSourceChip,
                                      correctionImageSource === 'fal' && styles.correctionSourceChipActive,
                                      visibleFalCorrectionImages.length === 0 &&
                                        styles.correctionSourceChipDisabled,
                                    ]}
                                  >
                                    <Text style={styles.correctionSourceChipText}>fal.ai</Text>
                                  </TouchableOpacity>
                                )}
                                {SHOW_COMFY_CORRECTIONS ? (
                                  <TouchableOpacity
                                    onPress={() => {
                                      if (visibleComfyCorrectionImages.length > 0) {
                                        setCorrectionImageSource('comfy')
                                      }
                                    }}
                                    activeOpacity={0.85}
                                    disabled={visibleComfyCorrectionImages.length === 0}
                                    style={[
                                      styles.correctionSourceChip,
                                      correctionImageSource === 'comfy' &&
                                        styles.correctionSourceChipActive,
                                      visibleComfyCorrectionImages.length === 0 &&
                                        styles.correctionSourceChipDisabled,
                                    ]}
                                  >
                                    <Text style={styles.correctionSourceChipText}>ComfyUI</Text>
                                  </TouchableOpacity>
                                ) : null}
                                <TouchableOpacity
                                  onPress={() => {
                                    if (testPoseCorrectionImages.length > 0) {
                                      setCorrectionImageSource('test')
                                    }
                                  }}
                                  activeOpacity={0.85}
                                  disabled={testPoseCorrectionImages.length === 0}
                                  style={[
                                    styles.correctionSourceChip,
                                    correctionImageSource === 'test' && styles.correctionSourceChipActive,
                                    testPoseCorrectionImages.length === 0 &&
                                      styles.correctionSourceChipDisabled,
                                  ]}
                                >
                                  <Text style={styles.correctionSourceChipText}>Test</Text>
                                </TouchableOpacity>
                              </View>
                            ) : null}

                            {correctionsTestError && (
                              <View style={{ marginBottom: 10 }}>
                                <Text style={[styles.placeholderHint, { color: '#FF6B6B' }]}>
                                  {correctionsTestError}
                                </Text>
                                <GlowButton
                                  label="Retry (test frames)"
                                  onPress={generateTestPoseExtraction}
                                  style={styles.correctionRetryButton}
                                />
                              </View>
                            )}

                            {correctionsLoadingTest && (
                              <View style={[styles.correctionLoadingWrap, { marginBottom: 10 }]}>
                                <ActivityIndicator size="small" color="#00BBFF" />
                                <Text style={styles.correctionLoadingText}>
                                  Extracting frames from video (test)…
                                </Text>
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS && correctionsError && (
                              <View>
                                <Text style={[styles.placeholderHint, { color: '#FF6B6B' }]}>
                                  {correctionsError}
                                </Text>
                                <GlowButton
                                  label={t('technique.retry')}
                                  onPress={() => void generateCorrectionImages()}
                                  style={styles.correctionRetryButton}
                                />
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS && correctionsLoadingGemini && (
                              <View style={styles.correctionLoadingWrap}>
                                <ActivityIndicator size="small" color="#00BBFF" />
                                <Text style={[styles.correctionLoadingText, { marginTop: 8 }]}>
                                  Generating corrected images…
                                </Text>
                                <Text style={[styles.correctionLoadingText, { fontSize: 11, marginTop: 4 }]}>
                                  This may take 30–60 seconds
                                </Text>
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              geminiCorrectionImages.length === 0 &&
                              !correctionsLoadingGemini &&
                              !correctionsError && (
                                <TouchableOpacity
                                  style={styles.correctionGenerateButton}
                                  onPress={() => void generateCorrectionImages()}
                                  activeOpacity={0.9}
                                >
                                  <View style={styles.correctionGenerateButtonInner}>
                                    <PrimaryFill radius={UI.btnRadius} />
                                    <FeatherIcon name="zap" size={16} color={UI.btnPrimaryText} />
                                    <Text style={styles.correctionGenerateButtonText}>
                                      {t('technique.generateImages')}
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_LEGACY_CORRECTIONS &&
                              correctionsFalError && (
                              <View style={{ marginTop: 10 }}>
                                <Text style={[styles.placeholderHint, { color: '#FF6B6B' }]}>
                                  {correctionsFalError}
                                </Text>
                                <GlowButton
                                  label="Retry (fal.ai)"
                                  onPress={generateFalCorrectionImages}
                                  style={styles.correctionRetryButton}
                                />
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_LEGACY_CORRECTIONS &&
                              correctionsLoadingFal && (
                              <View style={[styles.correctionLoadingWrap, { marginTop: 8 }]}>
                                <ActivityIndicator size="small" color="#00BBFF" />
                                <Text style={styles.correctionLoadingText}>
                                  Running fal.ai Flux img2img…
                                </Text>
                                <Text style={[styles.correctionLoadingText, { fontSize: 11, marginTop: 4 }]}>
                                  Often 1–3 minutes
                                </Text>
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_GENERATE_FAL_FLUX &&
                              falCorrectionImages.length === 0 &&
                              !correctionsLoadingFal &&
                              !correctionsFalError && (
                                <TouchableOpacity
                                  style={styles.correctionGenerateButtonSecondary}
                                  onPress={generateFalCorrectionImages}
                                  activeOpacity={0.9}
                                >
                                  <View style={styles.correctionGenerateButtonSecondaryInner}>
                                    <FeatherIcon name="cpu" size={16} color="#00BBFF" />
                                    <Text style={styles.correctionGenerateButtonSecondaryText}>
                                      Generate with fal.ai (Flux)
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_COMFY_CORRECTIONS &&
                              correctionsComfyError && (
                              <View style={{ marginTop: 10 }}>
                                <Text style={[styles.placeholderHint, { color: '#FF6B6B' }]}>
                                  {correctionsComfyError}
                                </Text>
                                <GlowButton
                                  label={t('technique.retry')}
                                  onPress={generateComfyCorrectionImages}
                                  style={styles.correctionRetryButton}
                                />
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_COMFY_CORRECTIONS &&
                              correctionsLoadingComfy && (
                              <View style={[styles.correctionLoadingWrap, { marginTop: 8 }]}>
                                <ActivityIndicator size="small" color="#00BBFF" />
                                <Text style={styles.correctionLoadingText}>
                                  Generating corrected images…
                                </Text>
                                <Text style={[styles.correctionLoadingText, { fontSize: 11, marginTop: 4 }]}>
                                  GPU time varies (often 1–10 minutes)
                                </Text>
                              </View>
                            )}

                            {SHOW_STEP3_STILL_GENERATE_BUTTONS &&
                              SHOW_COMFY_CORRECTIONS &&
                              comfyCorrectionImages.length === 0 &&
                              !correctionsLoadingComfy &&
                              !correctionsComfyError &&
                              (SHOW_LEGACY_CORRECTIONS ? (
                                <TouchableOpacity
                                  style={[styles.correctionGenerateButtonSecondary, { marginTop: 8 }]}
                                  onPress={generateComfyCorrectionImages}
                                  activeOpacity={0.9}
                                >
                                  <View style={styles.correctionGenerateButtonSecondaryInner}>
                                    <FeatherIcon name="cpu" size={16} color="#00BBFF" />
                                    <Text style={styles.correctionGenerateButtonSecondaryText}>
                                      Generate with ComfyUI (local)
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              ) : (
                                <TouchableOpacity
                                  style={styles.correctionGenerateButton}
                                  onPress={generateComfyCorrectionImages}
                                  activeOpacity={0.9}
                                >
                                  <View style={styles.correctionGenerateButtonInner}>
                                    <PrimaryFill radius={UI.btnRadius} />
                                    <FeatherIcon name="zap" size={16} color={UI.btnPrimaryText} />
                                    <Text style={styles.correctionGenerateButtonText}>
                                      {t('technique.generateCorrectedPoses')}
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              ))}

                            {/* Magic Shot generate card hidden for now — Correct Movement lives under Biggest Mistakes. */}

                            {SHOW_COMFY_CORRECTIONS && correctionVideo?.video ? (
                              <View style={styles.correctionVideoBlock} testID={TEST_IDS.magicShotResult}>
                                {uploadedVideoUrl ? (
                                  <CorrectionVideoCompare
                                    originalUri={uploadedVideoUrl}
                                    correctedUri={toMediaUri(correctionVideo.video)}
                                    videoKey={`correction-${analysisId ?? 'video'}`}
                                    width={step3VideoWidth}
                                    originalAspect={
                                      trimPreviewNaturalSize && trimPreviewNaturalSize.w > 0
                                        ? trimPreviewNaturalSize.h / trimPreviewNaturalSize.w
                                        : null
                                    }
                                    windowStartMs={correctionVideo.windowStartMs}
                                    windowEndMs={correctionVideo.windowEndMs}
                                  />
                                ) : (
                                  <TechniqueAnalysisVideoPanel
                                    videoUri={toMediaUri(correctionVideo.video)}
                                    videoKey={`correction-${analysisId ?? 'video'}`}
                                    width={step3VideoWidth}
                                    poseFrames={[]}
                                    totalVidFrames={0}
                                    isLooping
                                    showDetailedPoseOverlay
                                    detailedChrome="none"
                                    showScrubDots={false}
                                  />
                                )}
                              </View>
                            ) : null}

                            {correctionImages.length > 0 && (
                              <View style={styles.correctionCarousel}>
                                <View style={styles.correctionTabHeader}>
                                  <Text style={styles.correctionTabLabel}>{t('technique.current')}</Text>
                                  <Text style={[styles.correctionTabLabel, styles.correctionTabLabelRight]}>
                                    {t('technique.corrected')}
                                  </Text>
                                </View>

                                {correctionViewMode === 'sideBySide' ? (
                                  <View style={styles.correctionSideBySideRow}>
                                    <View style={styles.correctionSideBySideCol}>
                                      <CorrectionImageWithLoader
                                        key={`side-current-${correctionImages[activeCorrection].frame}`}
                                        source={toImageSource(correctionImages[activeCorrection].originalImage)}
                                        style={styles.correctionSideBySideImage}
                                        showLoader={false}
                                      />
                                    </View>
                                    <View style={styles.correctionSideBySideCol}>
                                      <CorrectionImageWithLoader
                                        key={`side-corrected-${correctionImages[activeCorrection].frame}`}
                                        source={toImageSource(correctionImages[activeCorrection].correctedImage)}
                                        style={styles.correctionSideBySideImage}
                                      />
                                    </View>
                                  </View>
                                ) : (
                                  <View
                                    style={styles.correctionCompareCard}
                                    onLayout={e => {
                                      const { width, height } = e.nativeEvent.layout
                                      if (width > 1 && height > 1) {
                                        setCompareCardLayout({ width, height })
                                      }
                                    }}
                                    onStartShouldSetResponder={() => true}
                                    onMoveShouldSetResponder={() => true}
                                    onResponderGrant={e => {
                                      const w = compareCardLayout?.width
                                      if (!w) return
                                      const split = clamp01(e.nativeEvent.locationX / w)
                                      setCompareSplit(split)
                                    }}
                                    onResponderMove={e => {
                                      const w = compareCardLayout?.width
                                      if (!w) return
                                      const split = clamp01(e.nativeEvent.locationX / w)
                                      setCompareSplit(split)
                                    }}
                                  >
                                    {compareCardLayout ? (
                                      <>
                                        <CorrectionImageWithLoader
                                          key={`corrected-main-${correctionImages[activeCorrection].frame}`}
                                          source={toImageSource(correctionImages[activeCorrection].correctedImage)}
                                          style={{
                                            position: 'absolute',
                                            left: 0,
                                            top: 0,
                                            width: compareCardLayout.width,
                                            height: compareCardLayout.height,
                                          }}
                                        />
                                        <View
                                          style={{
                                            position: 'absolute',
                                            left: 0,
                                            top: 0,
                                            bottom: 0,
                                            width: Math.max(0, compareSplit * compareCardLayout.width),
                                            overflow: 'hidden',
                                          }}
                                        >
                                          <CorrectionImageWithLoader
                                            key={`current-main-${correctionImages[activeCorrection].frame}`}
                                            source={toImageSource(correctionImages[activeCorrection].originalImage)}
                                            style={{
                                              position: 'absolute',
                                              left: 0,
                                              top: 0,
                                              width: compareCardLayout.width,
                                              height: compareCardLayout.height,
                                            }}
                                            showLoader={false}
                                          />
                                        </View>
                                        <View
                                          pointerEvents="none"
                                          style={[
                                            styles.correctionCompareSliderTrack,
                                            {
                                              left: compareSplit * compareCardLayout.width - 28,
                                            },
                                          ]}
                                        >
                                          <View style={styles.correctionCompareDividerLine} />
                                          <View style={styles.correctionCompareHandle}>
                                            <FeatherIcon name="chevron-left" size={16} color="#fff" />
                                            <FeatherIcon name="chevron-right" size={16} color="#fff" />
                                          </View>
                                        </View>
                                      </>
                                    ) : null}
                                  </View>
                                )}

                                <View style={styles.correctionThumbsWrap}>
                                  <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.correctionThumbsRow}
                                  >
                                    {correctionImages.map((c, idx) => (
                                      <TouchableOpacity
                                        key={`thumb-${c.frame}`}
                                        style={[
                                          styles.correctionThumbWrap,
                                          idx === activeCorrection && styles.correctionThumbWrapActive,
                                        ]}
                                        onPress={() => {
                                          setActiveCorrection(idx)
                                          setCompareSplit(0.5)
                                        }}
                                        activeOpacity={0.85}
                                      >
                                        <CorrectionImageWithLoader
                                          source={toImageSource(c.correctedImage)}
                                          style={styles.correctionThumbImage}
                                        />
                                        {idx === activeCorrection && (
                                          <View style={styles.correctionThumbCheck}>
                                            <FeatherIcon name="check" size={11} color="#00122D" />
                                          </View>
                                        )}
                                      </TouchableOpacity>
                                    ))}
                                  </ScrollView>
                                  <Text style={styles.correctionCountText}>
                                    {correctionImages.length}{' '}
                                    {correctionImages.length === 1 ? 'Frame' : 'Frames'} corrected
                                  </Text>
                                </View>
                              </View>
                            )}
                          </View>
                        </View>
                      )}

                      {!aiAnalysis && (
                        <Text style={[styles.placeholderHint, { marginTop: 8 }]}>
                          {analysisJson?.feedbackText ||
                            'Analysis results and drills will appear here.'}
                        </Text>
                      )}
                    </>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.startOverButton}
                  onPress={resetToNewVideo}
                  activeOpacity={0.85}
                >
                  <Text style={styles.startOverButtonText}>{t('technique.startOver')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            </>
              }
            />
          </View>
        )}
        </ScrollView>
        )}
      </View>
      <Modal
        visible={showHowToModal}
        transparent
        animationType="fade"
        onRequestClose={closeHowToModal}
        onDismiss={() => {
          // iOS fires this once the modal is fully gone; give UIKit a beat to settle.
          if (afterHowToDismissRef.current) setTimeout(runAfterHowToDismiss, 150)
        }}
      >
        <View style={styles.howToOverlay}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={closeHowToModal}
            style={StyleSheet.absoluteFillObject}
          />
          <View
            style={styles.howToCard}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout
              setHowToCardSize((prev) =>
                prev.w === width && prev.h === height ? prev : { w: width, h: height }
              )
            }}
          >
            {/* Same inset-glow + gradient-border treatment as the Step 1 upload box (see `frameOuter`). */}
            {howToCardSize.w > 0 && howToCardSize.h > 0 ? (
              <Svg
                pointerEvents="none"
                width={howToCardSize.w}
                height={howToCardSize.h}
                style={StyleSheet.absoluteFill}
              >
                <Defs>
                  <SvgLinearGradient
                    id="howToFrameStroke"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={howToCardSize.h}
                    gradientUnits="userSpaceOnUse"
                  >
                    <Stop offset="0" stopColor="#0066FF" stopOpacity={0} />
                    <Stop offset="1" stopColor="#0066FF" stopOpacity={0.25} />
                  </SvgLinearGradient>
                  <Filter id="howToInsetGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <FeGaussianBlur in="SourceGraphic" stdDeviation={20} />
                  </Filter>
                </Defs>
                {/* inset glow — blurred blue rect clipped to the panel edges */}
                <Rect
                  x={1}
                  y={1}
                  width={howToCardSize.w - 2}
                  height={howToCardSize.h - 2}
                  rx={28}
                  ry={28}
                  fill="none"
                  stroke="#0066FF"
                  strokeWidth={40}
                  strokeOpacity={0.25}
                  filter="url(#howToInsetGlow)"
                />
                {/* gradient border on top */}
                <Rect
                  x={1}
                  y={1}
                  width={howToCardSize.w - 2}
                  height={howToCardSize.h - 2}
                  rx={28}
                  ry={28}
                  fill="none"
                  stroke="url(#howToFrameStroke)"
                  strokeWidth={2}
                />
              </Svg>
            ) : null}
            <Text style={styles.howToTitle}>{t('technique.howToTitle')}</Text>
            <Text style={styles.howToSubtitle}>{t('technique.howToSubtitle')}</Text>
            <View style={styles.howToBadgeRow}>
              <View style={styles.howToBadgeCol}>
                <View style={[styles.howToBadgeCircle, styles.howToBadgeWrong]}>
                  <Ionicons name="close" size={22} color="#FF9C82" />
                </View>
              </View>
              <View style={styles.howToBadgeCol}>
                <View style={[styles.howToBadgeCircle, styles.howToBadgeCorrect]}>
                  <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                </View>
              </View>
            </View>
            <View style={styles.howToImagesRow}>
              <View style={styles.howToImagesCol}>
                <View style={[styles.howToImageWrap, styles.howToImageWrapWrong]}>
                  <Image source={HOWTO_X1_IMAGE} style={styles.howToImage} resizeMode="cover" />
                </View>
                <View style={[styles.howToImageWrap, styles.howToImageWrapWrong]}>
                  <Image source={HOWTO_X2_IMAGE} style={styles.howToImage} resizeMode="cover" />
                </View>
              </View>
              <View style={styles.howToImagesCol}>
                <View style={[styles.howToImageWrap, styles.howToImageWrapCorrect]}>
                  <Image
                    source={HOWTO_RIGHT1_IMAGE}
                    style={[styles.howToImage, styles.howToImageRightShift]}
                    resizeMode="cover"
                  />
                </View>
                <View style={[styles.howToImageWrap, styles.howToImageWrapCorrect]}>
                  <Image
                    source={HOWTO_RIGHT2_IMAGE}
                    style={[styles.howToImage, styles.howToImageRightShift]}
                    resizeMode="cover"
                  />
                </View>
              </View>
            </View>
            <TouchableOpacity
              style={styles.howToCheckboxRow}
              onPress={() => setHideHowToNextTime(prev => !prev)}
              activeOpacity={0.85}
            >
              <View style={[styles.howToCheckbox, hideHowToNextTime && styles.howToCheckboxChecked]}>
                {hideHowToNextTime && <Ionicons name="checkmark" size={14} color={UI.text} />}
              </View>
              <Text style={styles.howToCheckboxText}>{t('technique.hideHowTo')}</Text>
            </TouchableOpacity>
            <GlowButton
              label={t('technique.accept')}
              onPress={acceptHowToModal}
              testID={TEST_IDS.howToAccept}
              style={styles.howToAcceptButton}
            />
          </View>
        </View>
      </Modal>
      <CorrectionRegenerateModal
        visible={regenerateModalVisible}
        onClose={() => {
          if (!correctionsLoadingGemini) {
            setRegenerateModalVisible(false)
          }
        }}
        coachingBullets={correctionRegenerateBullets}
        message={regenerateFeedbackMessage}
        onChangeMessage={setRegenerateFeedbackMessage}
        loading={correctionsLoadingGemini}
        onRegenerate={() =>
          void generateCorrectionImages({
            forceRegenerate: true,
            regenerationFeedback: regenerateFeedbackMessage,
          })
        }
      />
    </View>
  )
}

function getStyles(theme: any) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.backgroundColor },
    coachBannerSlot: {
      minHeight: COACH_BANNER_SLOT_H,
      paddingHorizontal: HORIZONTAL_PADDING,
      paddingTop: 6,
      paddingBottom: 2,
      zIndex: 2,
      ...Platform.select({
        android: { elevation: 3 },
        default: {},
      }),
    },
    /** Fills tab area below optional coach banner; measured for responsive upload / thumb sizing. */
    scrollBody: {
      flex: 1,
      minHeight: 0,
      zIndex: 0,
      ...Platform.select({
        android: { elevation: 0 },
        default: {},
      }),
    },
    stepContent: { flex: 1 },
    stepContentInner: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 12 },
    profileCard: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: 'rgba(0, 102, 255, 0.4)',
      backgroundColor: 'rgba(7, 16, 46, 0.9)',
      padding: 14,
      gap: 10,
    },
    profileTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 22,
      color: '#FFFFFF',
    },
    profileSubtitle: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: 'rgba(255,255,255,0.72)',
      marginTop: -4,
    },
    profileChoiceRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 6,
    },
    profileChoicePill: {
      flex: 1,
      minHeight: 40,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(0, 134, 255, 0.35)',
      backgroundColor: 'rgba(0, 34, 120, 0.45)',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    profileChoicePillActive: {
      backgroundColor: '#FFFFFF',
      borderColor: '#FFFFFF',
    },
    profileChoiceText: {
      fontFamily: theme.mediumFont,
      fontSize: 13,
      color: '#73A8FF',
    },
    profileChoiceTextActive: {
      color: '#062063',
    },
    courtWrap: {
      marginTop: 6,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(0, 134, 255, 0.3)',
      backgroundColor: 'rgba(0, 20, 64, 0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
      minHeight: 230,
    },
    courtImageArea: {
      width: 120,
      height: 210,
      position: 'relative',
      overflow: 'hidden',
    },
    courtImage: {
      width: 120,
      height: 210,
    },
    courtBall: {
      position: 'absolute',
      width: 24,
      height: 24,
      bottom: 20,
    },
    courtBallLeft: {
      left: 12,
    },
    courtBallRight: {
      right: 12,
    },
    levelList: {
      marginTop: 4,
      gap: 8,
    },
    levelOption: {
      minHeight: 38,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(0, 120, 255, 0.4)',
      backgroundColor: 'rgba(3, 23, 90, 0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    levelOptionActive: {
      borderColor: '#00BBFF',
      backgroundColor: 'rgba(0, 108, 255, 0.35)',
    },
    levelOptionText: {
      fontFamily: theme.mediumFont,
      color: '#79AFFF',
      fontSize: 13,
    },
    levelOptionTextActive: {
      color: '#FFFFFF',
    },
    rankOrgWrap: {
      marginTop: 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    rankOrgChip: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(0, 120, 255, 0.45)',
      backgroundColor: 'rgba(2, 26, 92, 0.45)',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    rankOrgChipActive: {
      borderColor: '#00BBFF',
      backgroundColor: 'rgba(0, 94, 255, 0.38)',
    },
    rankOrgChipText: {
      fontFamily: theme.mediumFont,
      color: '#79AFFF',
      fontSize: 12,
    },
    rankOrgChipTextActive: {
      color: '#FFFFFF',
    },
    rankInput: {
      marginTop: 10,
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(0, 120, 255, 0.4)',
      backgroundColor: 'rgba(2, 26, 92, 0.45)',
      color: '#FFFFFF',
      paddingHorizontal: 12,
      fontFamily: theme.regularFont,
      fontSize: 13,
    },
    profileNextButton: {
      marginTop: 10,
    },
    step1: { flex: 1, minHeight: 0, width: '100%', alignSelf: 'stretch' },
    frameWrap: { alignItems: 'center', marginTop: 0, flex: 1, justifyContent: 'flex-start' },
    frameOuter: { position: 'relative', borderRadius: FRAME_RADIUS + STROKE_WIDTH, overflow: 'hidden' },
    frameInner: {
      position: 'absolute',
      left: 2,
      top: 2,
      right: 2,
      bottom: 2,
      borderRadius: FRAME_RADIUS - 1,
      overflow: 'hidden',
      paddingBottom: 28,
      paddingHorizontal: 24,
    },
    uploadSection: {
      flex: 1,
      width: '100%',
      minWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    uploadTitle: {
      fontFamily: theme.mediumFont,
      fontSize: 20,
      color: '#FFFFFF',
      textAlign: 'center',
      marginBottom: 20,
    },
    chooseFileBtn: {
      marginTop: 28,
      alignSelf: 'center',
      minWidth: 140,
      maxWidth: '100%',
    },
    reviewVideoBtn: {
      marginTop: 10,
      borderRadius: 18,
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.55)',
      backgroundColor: 'rgba(0, 102, 255, 0.12)',
    },
    reviewVideoBtnDisabled: {
      opacity: 0.45,
    },
    reviewVideoBtnText: {
      fontFamily: theme.mediumFont,
      fontSize: 13,
      textAlign: 'center',
      color: '#8FD7FF',
    },
    uploadReviewBtn: {
      marginTop: 8,
      borderRadius: 18,
      paddingVertical: 8,
      paddingHorizontal: 16,
      backgroundColor: 'rgba(0, 187, 255, 0.15)',
    },
    uploadReviewBtnText: {
      fontFamily: theme.mediumFont,
      fontSize: 13,
      textAlign: 'center',
      color: '#00BBFF',
    },
    annotationsSection: {
      marginTop: 20,
      gap: 12,
    },
    annotationsTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: '#FFFFFF',
      marginBottom: 2,
    },
    annotationCard: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(0,102,255,0.3)',
      backgroundColor: 'rgba(0,20,64,0.45)',
      overflow: 'hidden',
    },
    annotationImage: {
      width: '100%',
      aspectRatio: 9 / 16,
      backgroundColor: '#000',
    },
    annotationComment: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: '#FFFFFF',
      paddingHorizontal: 12,
      paddingTop: 10,
    },
    annotationMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    annotationTime: {
      fontFamily: theme.regularFont,
      fontSize: 11,
      color: 'rgba(200,220,255,0.5)',
    },
    recordSection: {
      alignItems: 'center',
      marginBottom: 6,
    },
    recordLabel: {
      fontFamily: theme.regularFont,
      fontSize: 15,
      color: UI.textMuted,
      textAlign: 'center',
      marginBottom: 16,
    },
    /** Orange record button with a warm glow (design). */
    recordButton: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: 'rgba(255, 190, 170, 0.7)',
      boxShadow: '0px 0px 18px 0px rgba(255, 90, 30, 0.45)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    recordButtonInner: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: '#D94F22',
    },
    primaryAction: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingVertical: 18,
      paddingHorizontal: 24,
      borderRadius: 14,
      backgroundColor: '#E85D04',
    },
    primaryActionText: { fontFamily: theme.semiBoldFont, fontSize: 17, color: '#fff' },
    secondaryAction: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingVertical: 16,
      paddingHorizontal: 24,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.borderColor,
    },
    secondaryActionText: { fontFamily: theme.semiBoldFont, fontSize: 16, color: theme.textColor },
    uploadProgressWrap: {
      flex: 1,
      width: '100%',
      minHeight: 0,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 24,
      gap: 10,
    },
    uploadProgressBarTrack: {
      width: UPLOAD_PROGRESS_TRACK_WIDTH,
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: 'rgba(3, 10, 23, 0.55)',
    },
    uploadProgressBarFill: {
      height: '100%',
      minWidth: 0,
      borderRadius: 3,
      backgroundColor: UI.accent,
    },
    /** Recorder / upload preview inside the step-1 card, edge to edge within the stroke. */
    frameMedia: {
      position: 'absolute',
      left: 2,
      top: 2,
      right: 2,
      bottom: 2,
      borderRadius: FRAME_RADIUS - 1,
      overflow: 'hidden',
      backgroundColor: '#000',
    },
    /** Blue wash over the clip while it uploads; the video stays visible underneath (design). */
    uploadDim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8, 30, 110, 0.42)' },
    uploadingText: {
      fontFamily: theme.regularFont,
      fontSize: 16,
      color: '#fff',
      textAlign: 'center',
    },
    step2: { position: 'relative' as const, flexShrink: 0, gap: 20, paddingTop: 16 },
    step2ContactFill: { flex: 1, gap: 0, paddingTop: 0, justifyContent: 'space-between' as const },
    trimCardContactFill: { flex: 1, minHeight: 0 },
    hidden: { display: 'none' as const },
    /** Step 2: scroll region + pinned actions above tab bar */
    step2SplitRoot: {
      flex: 1,
      minHeight: 0,
      flexDirection: 'column' as const,
    },
    step2BottomBar: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 12,
      paddingTop: 6,
    },
    step2BottomBarHalf: {
      flex: 1,
      flexBasis: 0,
      minWidth: 0,
    },
    /** Fill half column: equal width + height for Try new / Analyse. */
    step2BottomBarBtnFill: {
      flex: 1,
      alignSelf: 'stretch',
      width: '100%',
      minHeight: UI.buttonHeight,
    },
    step2ThumbnailContainer: {
      marginTop: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    step3ScoreHero: {
      marginTop: 4,
      flexDirection: 'column',
      alignItems: 'stretch',
      width: '100%',
      paddingHorizontal: 0,
    },
    step3ScoreHeroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      gap: 12,
    },
    step3ScoreTextCol: {
      flex: 1,
      alignItems: 'flex-start',
      justifyContent: 'center',
      alignSelf: 'stretch',
      minWidth: 0,
      gap: 2,
    },
    step3AiCoachTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 34,
      lineHeight: 40,
      color: theme.textColor,
      letterSpacing: -0.4,
      marginBottom: 12,
      width: '100%',
    },
    step3ScoreLabel: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: '#86A7D2',
      marginBottom: 0,
    },
    step3ScoreValue: {
      fontFamily: theme.boldFont ?? theme.semiBoldFont,
      fontSize: 56,
      lineHeight: 60,
      color: theme.textColor,
      letterSpacing: -0.8,
      marginTop: 2,
      marginBottom: 3,
    },
    step3ScoreOutOf: {
      fontFamily: theme.mediumFont,
      fontSize: 24,
      color: '#86A7D2',
    },
    step3EncouragePrimary: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: '#00B8FF',
      marginTop: 1,
    },
    step3EncourageSecondary: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: '#86A7D2',
      marginTop: 2,
    },
    /** Same bottom margin as `step2VideoSummaryCard` so gap-to-carousel matches gap-to-video. */
    trimImpactPreviewOuter: {
      width: '100%',
      marginBottom: 4,
    },
    trimImpactPreviewFrame: {
      flex: 1,
      width: '100%',
    },
    trimImpactPreviewFrameInner: {
      backgroundColor: '#000000',
      padding: 0,
      overflow: 'hidden',
    },
    trimImpactPreviewMediaStack: {
      flex: 1,
      width: '100%',
      minHeight: 0,
      position: 'relative',
      backgroundColor: '#000000',
    },
    trimImpactPreviewVideo: {
      ...StyleSheet.absoluteFillObject,
    },
    trimImpactPreviewFrameOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#000000',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2,
    },
    /** Design: 20px padding all round, 15px between back / text / thumbnail. */
    step2VideoSummaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 15,
      padding: 20,
      borderRadius: 24,
      borderWidth: 0,
      backgroundColor: UI.surface,
      marginTop: 4,
      marginBottom: 4,
    },
    /** Design: #FFF, Inter 400 16px, normal line-height. */
    step2HintText: {
      flex: 1,
      fontFamily: theme.regularFont,
      fontSize: 16,
      color: '#FFFFFF',
    },
    step2SummaryThumbOuter: {
      position: 'relative' as const,
      width: STEP2_THUMB,
      height: STEP2_THUMB,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: '#00BBFF',
      backgroundColor: '#041641',
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    step2SummaryThumbInner: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 8,
      overflow: 'hidden',
    },
    step2SummaryThumbLoading: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#041641',
    },
    step2SummaryVideo: {
      width: '100%',
      height: '100%',
    },
    step2SummaryThumbPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#041641',
    },
    step2CarouselLoading: {
      width: '100%',
      minHeight: 120,
      borderRadius: 18,
      borderWidth: 0,
      backgroundColor: 'rgba(5, 15, 51, 0.35)',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      marginBottom: 8,
    },
    step2AnalysisRange: {
      color: '#8FA8D6',
      fontSize: 12,
      lineHeight: 16,
      textAlign: 'right' as const,
      marginTop: 8,
      fontFamily: theme.regularFont,
    },
    step2CarouselLoadingText: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: 'rgba(232,240,255,0.75)',
    },
    step2RulerBlock: {
      marginTop: 4,
      marginBottom: 4,
    },
    step2RulerTimesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
      marginBottom: 4,
      paddingHorizontal: 2,
    },
    step2RulerTime: {
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 11,
      color: 'rgba(232,240,255,0.85)',
    },
    step2RulerTimeCenter: {
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 12,
      color: '#E8F0FF',
    },
    step2TryNewVideoBtn: {
      ...SECONDARY_BUTTON,
      borderRadius: UI.btnRadius,
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: UI.buttonHeight,
    },
    /** Design: #FFF, Inter 500 18px, centred, normal line-height. */
    step2TryNewVideoText: {
      fontFamily: theme.mediumFont,
      fontSize: 18,
      color: '#FFFFFF',
      textAlign: 'center',
    },
    step2InstructionMain: {
      fontFamily: theme.semiBoldFont,
      fontSize: 17,
      color: theme.textColor,
      marginTop: 6,
      textAlign: 'center',
    },
    step2InstructionSub: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: theme.mutedForegroundColor,
      marginTop: 4,
      textAlign: 'center',
    },
    step2AnalyzingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      marginTop: 4,
    },
    step2AnalyzingText: {
      fontFamily: theme.mediumFont,
      fontSize: 14,
      color: theme.textColor,
    },
    step2MaxLengthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
      alignSelf: 'center',
    },
    step2MaxLengthText: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: theme.mutedForegroundColor,
    },
    step2Divider: {
      height: 1,
      backgroundColor: theme.borderColor,
      marginTop: 16,
      width: '100%',
    },
    step2ScrollBarWrap: {
      marginTop: 16,
      width: '100%',
      height: 128,
      position: 'relative',
    },
    step2ScrollBarImage: {
      width: '100%',
      height: 128,
    },
    step2ScrollBoxRow: {
      position: 'absolute',
      left: 12,
      right: 12,
      top: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    step2ScrollBox: {
      width: 36,
      height: 80,
      backgroundColor: 'rgba(255,255,255,0.25)',
      borderRadius: 4,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.4)',
    },
    analyseButton: {
      borderRadius: UI.btnRadius,
      overflow: 'hidden',
      marginTop: 0,
    },
    analyseButtonInner: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 12,
      borderRadius: UI.btnRadius,
      minHeight: UI.buttonHeight,
    },
    analyseButtonText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 18,
      color: UI.btnPrimaryText,
      textAlign: 'center',
    },
    step3: { flexShrink: 1, gap: 20, minHeight: 0, marginTop: 0, width: '100%' },
    /** Same content column as video / score bars — no extra horizontal inset. */
    step3EarlyFeedbackWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 4,
      marginBottom: 4,
      paddingHorizontal: 0,
    },
    /** Pull following block up after Focus — parent `step2` gap is 20. */
    step3InsightBeforeChartWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 0,
      marginBottom: -22,
      paddingHorizontal: 0,
    },
    /** After radar — same content column as coach text sections. */
    step3MotionEvidenceWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 16,
      marginBottom: 4,
    },
    step3FullWidthBlock: {
      width: '100%',
      alignSelf: 'stretch',
      paddingTop: 4,
      paddingBottom: 4,
    },
    step3PosesSection: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 8,
      marginBottom: 4,
    },
    step3PosesDivider: {
      width: '100%',
      height: 2,
      backgroundColor: '#0022FF',
      borderRadius: 1,
      marginBottom: 14,
    },
    /**
     * Same rule, but this one follows the recommendations list, which ends flush against it.
     * The section below has no top margin of its own, so the breathing room goes here.
     */
    correctionSectionDivider: {
      width: '100%',
      height: 2,
      backgroundColor: '#0022FF',
      borderRadius: 1,
      marginTop: 22,
      marginBottom: 14,
    },
    step3PosesHeader: {
      width: '100%',
      marginBottom: 10,
      paddingHorizontal: 0,
    },
    step3PosesTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 16,
      color: '#FFFFFF',
    },
    step3PosesCaption: {
      fontFamily: theme.regularFont,
      fontSize: 12,
      color: 'rgba(255,255,255,0.55)',
      marginTop: 2,
    },
    placeholderCard: {
      flex: 1,
      alignItems: 'stretch',
      justifyContent: 'flex-start',
      width: '100%',
      paddingTop: 0,
      paddingBottom: 8,
      paddingHorizontal: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderColor: 'transparent',
      backgroundColor: 'transparent',
    },
    placeholderTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 18,
      color: theme.textColor,
      marginTop: 16,
      marginBottom: 8,
      textAlign: 'left',
      alignSelf: 'flex-start',
    },
    placeholderHint: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: theme.mutedForegroundColor,
      textAlign: 'left',
      marginTop: 2,
    },
    nextButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 16,
      paddingHorizontal: 24,
      borderRadius: 14,
      backgroundColor: '#7B2CBF',
      marginTop: 20,
    },
    nextButtonText: { fontFamily: theme.semiBoldFont, fontSize: 17, color: '#fff' },
    continueButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 16,
      paddingHorizontal: 24,
      borderRadius: 14,
      backgroundColor: '#7B2CBF',
    },
    continueButtonText: { fontFamily: theme.semiBoldFont, fontSize: 17, color: '#fff' },
    startOverButton: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 24 },
    startOverButtonText: { fontFamily: theme.mediumFont, fontSize: 16, color: theme.mutedForegroundColor },
    retrievalSectionWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 0,
      backgroundColor: 'transparent',
      borderWidth: 0,
      borderRadius: 0,
      overflow: 'visible',
    },
    poseGaugeSectionWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 0,
      marginBottom: 4,
      alignItems: 'stretch',
    },
    retrievalSectionInner: {
      width: '100%',
      paddingVertical: 14,
    },
    retrievalSectionTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 17,
      color: theme.textColor,
    },
    retrievalCardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 2,
    },
    retrievalHeaderTitleBlock: {
      flex: 1,
      minWidth: 0,
    },
    retrievalSubtitleUnderTitle: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      lineHeight: 18,
      color: '#6B8CAD',
      marginTop: 6,
    },
    retrievalHeaderActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0,
      paddingTop: 2,
    },
    retrievalBookmarkChip: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: '#00BBFF',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#00BBFF',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.45,
      shadowRadius: 8,
      elevation: 4,
    },
    retrievalMetaStack: {
      marginTop: 16,
      gap: 12,
    },
    retrievalMetaRowGradient: {
      borderRadius: 18,
      padding: 1.5,
      overflow: 'hidden',
    },
    retrievalMetaRowInner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 16,
      paddingHorizontal: 16,
      borderRadius: 16,
      backgroundColor: '#001435',
      shadowColor: '#00BBFF',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.12,
      shadowRadius: 6,
      elevation: 2,
    },
    retrievalMetaIconWrap: {
      width: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retrievalMetaTextCol: {
      flex: 1,
      minWidth: 0,
    },
    retrievalMetaLabel: {
      fontFamily: theme.mediumFont,
      fontSize: 12,
      letterSpacing: 0.3,
      color: '#006FFF',
      textTransform: 'none' as const,
      marginBottom: 6,
    },
    retrievalMetaValue: {
      fontFamily: theme.semiBoldFont,
      fontSize: 17,
      lineHeight: 22,
      color: '#FFFFFF',
    },
    /** Inner fill inside STEP3_CARD gradient ring — matches retrievalMetaRowInner */
    step3SummaryGradientFill: {
      width: '100%',
      borderRadius: 16,
      backgroundColor: '#001435',
      overflow: 'hidden',
      shadowColor: '#00BBFF',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.12,
      shadowRadius: 6,
      elevation: 2,
    },
    step3CoachFeedbackWrap: {
      width: '100%',
      marginTop: 8,
    },
    step3AccordionGradientWrap: {
      width: '100%',
      marginTop: 12,
    },
    accordionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 8,
    },
    accordionTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: theme.textColor,
    },
    accordionSubtitle: {
      fontFamily: theme.regularFont,
      fontSize: 12,
      color: theme.mutedForegroundColor,
      marginTop: 2,
    },
    accordionBody: {
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    accordionScoreText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 22,
      color: '#3C3EF6',
      marginRight: 4,
    },
    accordionRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    accordionIconChip: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: '#0022FF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    scoreCircleWrap: {
      position: 'relative' as const,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    scoreCircleSvg: {
      position: 'relative',
    },
    scoreCircleCenter: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Pads the ring so the pill stays inside a touchable parent (Android drops touches outside bounds). */
    coachRingHitArea: {
      position: 'relative' as const,
      marginLeft: -COACH_PILL_OUT_X,
      paddingLeft: COACH_PILL_OUT_X,
      marginTop: -COACH_PILL_OUT_Y,
      paddingTop: COACH_PILL_OUT_Y,
      flexShrink: 0,
    },
    coachHelpPill: {
      position: 'absolute',
      top: 0,
      left: 0,
      zIndex: 2,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 14,
      borderBottomRightRadius: 4,
      backgroundColor: '#041641',
      borderWidth: 1,
      borderColor: '#00B8FF',
    },
    coachHelpPillText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 12,
      color: '#FFFFFF',
    },
    /** Same gradient ring treatment as Summary / Category rows (`retrievalMetaRowGradient`). */
    scoreBreakdownGradientWrap: {
      width: '100%',
      alignSelf: 'stretch',
      marginTop: 8,
      marginBottom: 4,
      borderRadius: 20,
      padding: 1.5,
      overflow: 'hidden',
    },
    scoreBreakdownInner: {
      borderRadius: 18,
      backgroundColor: '#001435',
      paddingHorizontal: 12,
      paddingVertical: 14,
      gap: 14,
    },
    scoreBreakdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    scoreBreakdownIconWrap: {
      width: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scoreBreakdownMidCol: {
      flex: 1,
      minWidth: 0,
      gap: 8,
    },
    scoreBreakdownLabel: {
      fontFamily: theme.mediumFont,
      fontSize: 17,
      color: '#FFFFFF',
    },
    scoreBreakdownGradientBar: {
      width: '100%',
      flex: 0,
      alignSelf: 'stretch',
    },
    scoreBreakdownScoreCol: {
      alignItems: 'flex-end',
      justifyContent: 'center',
      minWidth: 56,
    },
    scoreBreakdownScoreMain: {
      fontFamily: theme.boldFont ?? theme.semiBoldFont,
      fontSize: 24,
      color: '#FFFFFF',
      lineHeight: 28,
    },
    scoreBreakdownScoreDenom: {
      fontFamily: theme.mediumFont,
      fontSize: 17,
      color: '#86A7D2',
      marginTop: 1,
    },
    trimCard: {
      width: '100%',
      marginTop: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderColor: 'transparent',
      backgroundColor: 'transparent',
      paddingHorizontal: 0,
      paddingTop: 0,
      paddingBottom: 4,
      overflow: 'visible',
    },
    setClipControlRow: {
      marginTop: 2,
      marginBottom: 6,
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    step2TrimTrashBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#5AB8FF',
    },
    step2TrimTrashBtnDisabled: {
      opacity: 0.35,
    },
    trimTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: theme.textColor,
      marginBottom: 4,
    },
    trimSubtitle: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: theme.mutedForegroundColor,
      marginBottom: 16,
    },
    trimControlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    trimPlayButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: 'rgba(0, 92, 255, 0.35)',
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.45)',
    },
    trimPlayButtonText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 12,
      color: '#fff',
    },
    trimTimeText: {
      fontFamily: theme.regularFont,
      fontSize: 12,
      color: theme.mutedForegroundColor,
    },
    trimTimeline: {
      height: 44,
      borderRadius: 22,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      overflow: 'hidden',
      paddingHorizontal: 4,
    },
    trimTrack: {
      width: '100%',
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    trimTrackRange: {
      position: 'absolute',
      top: 20,
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(255,255,255,0.95)',
    },
    trimTrackActive: {
      position: 'absolute',
      left: 0,
      top: 20,
      height: 4,
      borderRadius: 2,
      backgroundColor: '#00BBFF',
      opacity: 0.9,
    },
    frameTicksRow: {
      marginTop: 10,
      marginBottom: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 2,
    },
    frameTick: {
      width: 2,
      height: 10,
      borderRadius: 1,
      backgroundColor: 'rgba(255,255,255,0.28)',
    },
    frameTickMajor: {
      width: 2,
      height: 14,
      borderRadius: 1,
      backgroundColor: 'rgba(255,255,255,0.48)',
    },
    setClipButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      backgroundColor: '#FFFFFF',
      borderRadius: 16,
      paddingHorizontal: 20,
      height: 46,
      minWidth: 140,
    },
    setClipButtonText: {
      fontFamily: theme.regularFont,
      fontSize: 18,
      color: '#0A1120',
    },
    clipSetPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      backgroundColor: '#1E50F0',
      borderRadius: 16,
      paddingHorizontal: 20,
      height: 46,
      minWidth: 140,
    },
    clipSetPillText: {
      fontFamily: theme.regularFont,
      fontSize: 18,
      color: '#FFFFFF',
    },
    clipLabel: {
      fontFamily: theme.semiBoldFont,
      color: '#2A88F4',
    },
    clipsList: {
      marginTop: 8,
      marginBottom: 10,
      gap: 14,
    },
    /**
     * Tab-scene fullscreen: `absoluteFill` within Technique’s `flex:1` root (between header & tab bar).
     * High z-index above scroll/cards; elevation on Android for stacking within the scene.
     */
    analysisLoadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 100000,
      backgroundColor: LOADING_OVERLAY_SCRIM,
      overflow: 'hidden',
      padding: 0,
      margin: 0,
      ...Platform.select({
        android: { elevation: 24 },
        default: {},
      }),
    },
    /**
     * Same stacking as loading overlay: fills Technique root only so Header + tab bar stay.
     */
    processFailedOverlay: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 100000,
      backgroundColor: theme.backgroundColor ?? '#030A17',
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 0,
      paddingLeft: 0,
      paddingRight: 0,
      marginHorizontal: 0,
      ...Platform.select({
        android: { elevation: 24 },
        default: {},
      }),
    },
    processFailedCenter: {
      width: '100%',
      alignItems: 'center',
      paddingHorizontal: 0,
    },
    processFailedIconStack: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'visible',
      marginBottom: 8,
    },
    processFailedCopyBlock: {
      width: '100%',
      maxWidth: 400,
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    processFailedTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 22,
      color: '#FFFFFF',
      textAlign: 'center',
      marginBottom: 8,
    },
    processFailedSubtitle: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      lineHeight: 20,
      color: '#86A7D2',
      textAlign: 'center',
      marginBottom: 36,
      paddingHorizontal: 8,
    },
    processFailedPrimaryButton: {
      width: '100%',
      marginBottom: 14,
    },
    processFailedSecondaryBtn: {
      width: '100%',
      minHeight: 60,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#041641',
      paddingHorizontal: 24,
    },
    processFailedSecondaryText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 18,
      color: '#6BA3E8',
    },
    /** Edge-to-edge in tab scene; COVER removes CONTAIN letterboxing band above the tab bar. */
    analysisLoadingVideoCover: {
      ...StyleSheet.absoluteFillObject,
    },
    analysisLoadingTopCta: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 2,
      alignItems: 'center',
      paddingTop: 18,
      paddingHorizontal: 20,
    },
    analysisChallengeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      marginBottom: 14,
    },
    analysisChallengeText: {
      fontFamily: theme.mediumFont,
      fontSize: 15,
      color: '#00B8FF',
      flexShrink: 0,
      ...Platform.select({ android: { includeFontPadding: false }, default: {} }),
    },
    playGameBtn: {
      alignSelf: 'center',
      maxWidth: 340,
      width: '100%',
    },
    paddleGameOverlayInner: {
      flex: 1,
      width: '100%',
      backgroundColor: theme.backgroundColor ?? '#030A17',
    },
    paddleGameHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingTop: 6,
      paddingRight: 14,
      paddingBottom: 8,
      zIndex: 2,
    },
    paddleGameBackBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 2,
      paddingHorizontal: 12,
      paddingTop: 2,
      paddingBottom: 4,
    },
    paddleGameBackLabel: {
      fontFamily: theme.regularFont,
      fontSize: 15,
      color: '#86A7D2',
    },
    analysisStatusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 11,
      minHeight: 52,
      marginTop: 6,
      paddingHorizontal: 22,
      paddingVertical: 14,
      borderRadius: 999,
      backgroundColor: '#041641',
    },
    analysisStatusChipProgress: {
      borderWidth: 0,
      borderColor: 'transparent',
    },
    analysisStatusChipFinished: {
      borderWidth: 2.5,
      borderColor: '#00B8FF',
    },
    analysisStatusChipText: {
      fontFamily: theme.mediumFont,
      fontSize: 18,
      lineHeight: 22,
      color: '#00B8FF',
    },
    clipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    clipText: {
      flex: 1,
      fontFamily: theme.regularFont,
      fontSize: 15,
      color: theme.textColor,
    },
    trimHandle: {
      position: 'absolute',
      width: 18,
      height: 18,
      borderRadius: 9,
      top: 13,
      backgroundColor: '#fff',
      borderWidth: 2,
      borderColor: '#00BBFF',
    },
    trimHint: {
      fontFamily: theme.regularFont,
      fontSize: 11,
      color: theme.mutedForegroundColor,
      marginTop: 10,
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 4,
    },
    bulletDot: {
      fontFamily: theme.semiBoldFont,
      fontSize: 14,
      color: '#00BBFF',
      marginRight: 6,
      marginTop: 1,
    },
    bulletText: {
      flex: 1,
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: theme.textColor,
    },
    ratingText: {
      fontFamily: theme.regularFont,
      fontSize: 14,
      color: theme.textColor,
      textAlign: 'left',
      marginTop: 2,
    },
    correctionGenerateButton: {
      borderRadius: UI.btnRadius,
      overflow: 'hidden',
      marginTop: 4,
    },
    correctionRetryButton: {
      marginTop: 8,
    },
    correctionVideoBlock: {
      marginTop: 12,
    },
    correctionGenerateButtonInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingVertical: 14,
      paddingHorizontal: UI.btnPaddingX,
      borderRadius: UI.btnRadius,
      overflow: 'hidden',
    },
    correctionGenerateButtonText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 14,
      color: UI.btnPrimaryText,
    },
    correctionSourceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
      flexWrap: 'wrap',
    },
    correctionSourceChip: {
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.35)',
      backgroundColor: 'rgba(0, 34, 255, 0.08)',
    },
    correctionSourceChipActive: {
      borderColor: '#00BBFF',
      backgroundColor: 'rgba(0, 187, 255, 0.18)',
    },
    correctionSourceChipDisabled: {
      opacity: 0.42,
    },
    correctionSourceChipText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 13,
      color: theme.textColor,
    },
    correctionGenerateButtonSecondary: {
      borderRadius: 14,
      overflow: 'hidden',
      marginTop: 10,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.45)',
    },
    correctionGenerateButtonSecondaryInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 14,
      paddingHorizontal: 20,
      borderRadius: 14,
      backgroundColor: 'rgba(0, 34, 255, 0.12)',
    },
    correctionGenerateButtonSecondaryText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 14,
      color: '#00BBFF',
    },
    correctionLoadingWrap: {
      alignItems: 'center',
      paddingVertical: 20,
      gap: 8,
    },
    correctionLoadingText: {
      fontFamily: theme.regularFont,
      fontSize: 13,
      color: theme.mutedForegroundColor,
      textAlign: 'center',
    },
    correctionSection: {
      width: '100%',
      marginTop: 0,
      marginBottom: 12,
      paddingHorizontal: 0,
    },
    correctionSectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
      width: '100%',
    },
    correctionTitleBlock: {
      flex: 1,
      minWidth: 0,
    },
    correctionEyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
    },
    correctionSectionEyebrow: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: theme.textColor,
    },
    correctionBetaPill: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.55)',
      backgroundColor: 'transparent',
    },
    correctionBetaPillText: {
      fontFamily: theme.semiBoldFont,
      fontSize: 11,
      color: '#00BBFF',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    correctionSectionTitle: {
      fontFamily: theme.semiBoldFont,
      fontSize: 15,
      color: theme.textColor,
      marginBottom: 0,
      flexShrink: 1,
    },
    correctionModeIcons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    correctionRegenCompactBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 6,
      paddingHorizontal: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.35)',
      backgroundColor: 'rgba(0, 110, 255, 0.12)',
      marginRight: 2,
    },
    correctionRegenCompactText: {
      fontFamily: theme.mediumFont,
      fontSize: 12,
      color: '#00BBFF',
    },
    correctionModeIconWrap: {
      padding: 6,
      borderRadius: 10,
    },
    correctionModeIconWrapActive: {
      backgroundColor: 'rgba(0, 187, 255, 0.14)',
    },
    correctionSectionBody: {
      width: '100%',
    },
    lowResolutionNotice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      width: '100%',
      marginBottom: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(255, 176, 32, 0.35)',
      backgroundColor: 'rgba(255, 176, 32, 0.10)',
    },
    lowResolutionNoticeText: {
      flex: 1,
      fontFamily: theme.regularFont,
      fontSize: 12,
      lineHeight: 17,
      color: theme.mutedForegroundColor,
    },
    correctionCarousel: {
      marginTop: 0,
    },
    correctionTabHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
      paddingHorizontal: 32,
      paddingVertical: 15,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: 'rgba(22, 103, 201, 0.28)',
      backgroundColor: '#0A1A45',
    },
    correctionTabLabel: {
      fontFamily: theme.semiBoldFont,
      fontSize: 18,
      color: '#8CB0E2',
    },
    correctionTabLabelRight: {
      color: '#EAF4FF',
    },
    correctionCompareCard: {
      width: '100%',
      aspectRatio: 9 / 14,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: '#000',
      position: 'relative',
    },
    correctionSideBySideRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 8,
      width: '100%',
    },
    correctionSideBySideCol: {
      flex: 1,
      aspectRatio: 9 / 14,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: '#000',
    },
    correctionSideBySideImage: {
      width: '100%',
      height: '100%',
    },
    correctionCompareSliderTrack: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 56,
      alignItems: 'center',
      zIndex: 3,
    },
    correctionCompareDividerLine: {
      position: 'absolute',
      top: 0,
      bottom: 30,
      width: 3,
      left: 26.5,
      backgroundColor: '#00BBFF',
      shadowColor: '#00BBFF',
      shadowOpacity: 0.45,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 0 },
    },
    correctionCompareHandle: {
      position: 'absolute',
      bottom: 14,
      left: 0,
      width: 56,
      height: 32,
      borderRadius: 16,
      backgroundColor: '#00BBFF',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 0,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    correctionThumbsWrap: {
      marginTop: 14,
      width: '100%',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      backgroundColor: '#0A1635',
      paddingVertical: 14,
    },
    correctionThumbsRow: {
      flexDirection: 'row',
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
    },
    correctionThumbWrap: {
      width: 58,
      height: 58,
      borderRadius: 12,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
      backgroundColor: '#000',
      position: 'relative',
    },
    correctionThumbWrapActive: {
      borderColor: '#00BBFF',
      borderWidth: 2,
    },
    correctionThumbImage: {
      width: '100%',
      height: '100%',
    },
    correctionThumbCheck: {
      position: 'absolute',
      right: 3,
      top: 3,
      width: 16,
      height: 16,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#00BBFF',
    },
    correctionCountText: {
      marginTop: 10,
      textAlign: 'center',
      fontFamily: theme.semiBoldFont,
      fontSize: 12,
      color: '#EAF4FF',
      letterSpacing: 0.2,
    },
    howToOverlay: {
      flex: 1,
      backgroundColor: 'rgba(1, 7, 25, 0.78)',
      justifyContent: 'flex-end',
      paddingHorizontal: 18,
      paddingBottom: 12,
    },
    howToCard: {
      borderRadius: 28,
      backgroundColor: UI.cardBg,
      paddingHorizontal: 16,
      paddingVertical: 18,
      alignSelf: 'center',
      width: '100%',
      maxWidth: 380,
      // Inset glow + gradient border are drawn as an SVG overlay (matches the AI Coach
      // Step 1 upload box). `overflow: 'hidden'` clips the blurred stroke to the card edges.
      overflow: 'hidden',
    },
    howToTitle: {
      textAlign: 'center',
      color: UI.text,
      fontFamily: theme.regularFont,
      fontSize: 24,
      lineHeight: 30,
    },
    howToSubtitle: {
      marginTop: 6,
      textAlign: 'center',
      color: UI.textMuted,
      fontFamily: theme.regularFont,
      fontSize: 15,
      lineHeight: 20,
      paddingHorizontal: 10,
    },
    howToBadgeRow: {
      marginTop: 12,
      flexDirection: 'row',
      gap: 8,
      alignSelf: 'center',
      width: '88%',
    },
    /** Mirrors `howToImagesCol` width so each badge centers above its image column. */
    howToBadgeCol: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    howToBadgeCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Muted brick red, not alarm red (design). */
    howToBadgeWrong: {
      backgroundColor: '#8A2B1B',
    },
    howToBadgeCorrect: {
      backgroundColor: UI.accent,
    },
    howToImagesRow: {
      marginTop: 10,
      flexDirection: 'row',
      gap: 8,
      alignSelf: 'center',
      width: '88%',
    },
    howToImagesCol: {
      flex: 1,
      gap: 8,
    },
    howToImageWrap: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: '#0A1330',
    },
    howToImageWrapWrong: {
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
    },
    howToImageWrapCorrect: {
      borderWidth: 2,
      borderColor: UI.accent,
    },
    howToImage: {
      width: '100%',
      height: '100%',
      // Crop in tighter on the subject without changing the surrounding layout.
      // `cover` already fills the wrap; the extra scale just zooms further in.
      transform: [{ scale: 1.2 }],
    },
    /**
     * Shifts the right-column photos UP within their wraps so the bottom of the source
     * (the "SIDE ✓" caption baked into the image) ends up visible. Wraps stay the same
     * size/position — only the image content slides.
     */
    howToImageRightShift: {
      transform: [{ scale: 1.2 }, { translateY: -12 }],
    },
    howToCheckboxRow: {
      // Match the 88% side margins used by the images + badges above.
      marginTop: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      alignSelf: 'center',
      width: '88%',
      paddingVertical: 10,
    },
    howToCheckbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: UI.textMuted,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    howToCheckboxChecked: {
      backgroundColor: UI.accent,
      borderColor: UI.accent,
    },
    howToCheckboxText: {
      color: UI.textMuted,
      fontFamily: theme.regularFont,
      fontSize: 16,
    },
    howToAcceptButton: {
      // Same 88% side margins as the imagery + checkbox above.
      marginTop: 4,
      alignSelf: 'center',
      width: '88%',
    },
  })
}
