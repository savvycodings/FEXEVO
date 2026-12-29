import { DOMAIN } from '../../../constants'
import i18n from '../../i18n'
import type { Drill, DrillFocus, DrillKeyPointIcon } from '../../lib/drillsApi'
import { DRILL_PROGRESSIONS, type ProgressionKey } from './drillProgressions'

export type DrillVideoAngle = {
  id: string
  label: string
  uri: string
}

export type DrillStepMedia = {
  title: string
  summary: string
  task: string
  focus: string[]
  practice: string
  minutes: string
  /** Absolute playback URL, or null when that progression clip is not uploaded yet. */
  videoUri: string | null
  /** Optional alternate camera angles for this progression (e.g. serve primary). */
  videoAngles?: DrillVideoAngle[]
}

export type DrillMediaPack = {
  id: string
  name: string
  shotLabel: string
  subtitle: string
  steps: DrillStepMedia[]
  /** Body-part focus for ranking / focus line (optional). */
  focusParts?: DrillFocus[]
}

const PRODUCTION_DRILLS_BASE = 'https://bexevo-production.up.railway.app'

function drillsMediaUrl(shot: string, file: string): string {
  // Drills live on Railway production. Prefer an explicit override; otherwise
  // use DOMAIN only when it already points at BEXEVO production (not ngrok/dev).
  const explicit = process.env.EXPO_PUBLIC_DRILLS_MEDIA_BASE_URL?.trim()
  const domain = (DOMAIN || '').replace(/\/$/, '')
  const domainIsProd =
    /bexevo-production\.up\.railway\.app/i.test(domain) ||
    /bexevo\.up\.railway\.app/i.test(domain)
  const base = (explicit || (domainIsProd ? domain : '') || PRODUCTION_DRILLS_BASE).replace(
    /\/$/,
    ''
  )
  return `${base}/drills/media/${shot}/${file}`
}

type DrillLang = 'en' | 'es'

const COPY: Record<DrillLang, {
  titles: Record<ProgressionKey, string>
  practice: string
  minutes: string
  task: string
  focusOn: string
  focusN: (n: number) => string
  practiceLabel: string
  standard: string
  front: string
}> = {
  en: {
    titles: {
      primary: 'Primary progression',
      secondary: 'Secondary progression',
      tertiary: 'Tertiary progression',
      final: 'Final progression',
    },
    practice: '3 sets x 8 repetitions',
    minutes: '~ 2 min',
    task: 'Your task',
    focusOn: 'Focus on',
    focusN: (n) => `Focus ${n}`,
    practiceLabel: 'Practice',
    standard: 'Standard angle',
    front: 'Front angle',
  },
  es: {
    titles: {
      primary: 'Primera progresión',
      secondary: 'Segunda progresión',
      tertiary: 'Tercera progresión',
      final: 'Progresión final',
    },
    practice: '3 series x 8 repeticiones',
    minutes: '~ 2 min',
    task: 'Tu tarea',
    focusOn: 'Enfócate en',
    focusN: (n) => `Enfoque ${n}`,
    practiceLabel: 'Práctica',
    standard: 'Ángulo estándar',
    front: 'Ángulo frontal',
  },
}

function drillLang(language?: string | null): DrillLang {
  return (language ?? i18n.language ?? 'en').toLowerCase().startsWith('es') ? 'es' : 'en'
}

const PROGRESSION_META: Array<{ key: ProgressionKey; file: string }> = [
  { key: 'primary', file: '01-primary.mp4' },
  { key: 'secondary', file: '02-secondary.mp4' },
  { key: 'tertiary', file: '03-tertiary.mp4' },
  { key: 'final', file: '04-final.mp4' },
]

type LegacyCopy = { summary: string; task: string; focus: string[] }

/**
 * Builds only the progressions a shot has. A listed progression without a video
 * keeps its description and shows the coming-soon tile.
 */
function progressionSteps(
  folder: string,
  available: ProgressionKey[],
  legacy: Partial<Record<ProgressionKey, LegacyCopy>> = {},
  lang: DrillLang = 'en',
): DrillStepMedia[] {
  const have = new Set(available)
  const described = DRILL_PROGRESSIONS[folder]
  const copy = COPY[lang]
  return PROGRESSION_META.filter(({ key }) => (described ? !!described[key] : have.has(key))).map(({ key, file }) => {
    const title = copy.titles[key]
    const ready = have.has(key)
    const text = described?.[key]?.[lang]
    const old = legacy[key]
    return {
      title,
      summary: text?.summary ?? old?.summary ?? (ready ? `${title} for this shot.` : 'Video coming soon for this progression.'),
      task: text?.summary ?? old?.task ?? (ready ? `Complete the ${title.toLowerCase()}.` : 'This progression video is not available yet.'),
      focus: text?.focus ?? old?.focus ?? (ready ? ['Follow the demo closely.', 'Match the contact and finish.'] : ['Video coming soon.']),
      practice: copy.practice,
      minutes: copy.minutes,
      videoUri: ready ? drillsMediaUrl(folder, file) : null,
    }
  })
}

function buildDrills(lang: DrillLang): Record<string, DrillMediaPack> {
  const steps = (folder: string, available: ProgressionKey[], legacy?: Partial<Record<ProgressionKey, LegacyCopy>>) =>
    progressionSteps(folder, available, legacy, lang)
  const drills: Record<string, DrillMediaPack> = {
    'bandeja-practice': {
      id: 'bandeja-practice',
      name: 'Bandeja practice',
      shotLabel: 'Bandeja',
      subtitle: '',
      focusParts: ['foot', 'racket', 'torso'],
      steps: steps('bandeja', ['primary', 'secondary', 'tertiary', 'final']),
    },
    'forehand-drive-practice': {
      id: 'forehand-drive-practice',
      name: 'Forehand drive practice',
      shotLabel: 'Forehand drive',
      subtitle: '',
      focusParts: ['racket', 'torso', 'foot'],
      steps: steps('drive-derecha', ['final']),
    },
    'backhand-drive-practice': {
      id: 'backhand-drive-practice',
      name: 'Backhand drive practice',
      shotLabel: 'Backhand drive',
      subtitle: '',
      focusParts: ['racket', 'torso', 'foot'],
      steps: steps('drive-reves', ['primary', 'secondary', 'final']),
    },
    'flat-smash-practice': {
      id: 'flat-smash-practice',
      name: 'Flat smash practice',
      shotLabel: 'Flat smash',
      subtitle: '',
      focusParts: ['elbow', 'racket', 'torso'],
      steps: steps('remate-plano', ['primary', 'secondary', 'tertiary', 'final']),
    },
    'topspin-smash-practice': {
      id: 'topspin-smash-practice',
      name: 'Topspin smash practice',
      shotLabel: 'Topspin smash',
      subtitle: '',
      focusParts: ['elbow', 'racket'],
      steps: steps('remate-liftado', ['primary', 'secondary', 'final']),
    },
    'forehand-volley-practice': {
      id: 'forehand-volley-practice',
      name: 'Forehand volley practice',
      shotLabel: 'Forehand volley',
      subtitle: '',
      focusParts: ['racket', 'elbow'],
      steps: steps('volea-derecha', ['primary', 'secondary', 'tertiary']),
    },
    'backhand-volley-practice': {
      id: 'backhand-volley-practice',
      name: 'Backhand volley practice',
      shotLabel: 'Backhand volley',
      subtitle: '',
      focusParts: ['racket', 'torso'],
      steps: steps('volea-reves', ['primary', 'secondary', 'final']),
    },
    'half-volley-practice': {
      id: 'half-volley-practice',
      name: 'Half volley practice',
      shotLabel: 'Half volley',
      subtitle: '',
      focusParts: ['foot', 'racket'],
      steps: steps('bote-pronto', ['primary', 'secondary', 'final']),
    },
    'serve-practice': {
      id: 'serve-practice',
      name: 'Serve practice',
      shotLabel: 'Serve',
      subtitle: '',
      focusParts: ['racket', 'torso'],
      steps: steps('saques', ['primary', 'secondary', 'final']),
    },
    'forehand-lob-practice': {
      id: 'forehand-lob-practice',
      name: 'Forehand lob practice',
      shotLabel: 'Forehand lob',
      subtitle: '',
      focusParts: ['racket', 'torso'],
      steps: steps('globo-derecha', ['primary', 'final']),
    },
    'backhand-lob-practice': {
      id: 'backhand-lob-practice',
      name: 'Backhand lob practice',
      shotLabel: 'Backhand lob',
      subtitle: '',
      focusParts: ['racket', 'torso'],
      steps: steps('globo-reves', ['primary', 'final']),
    },
    'forehand-lob-off-wall-practice': {
      id: 'forehand-lob-off-wall-practice',
      name: 'Forehand lob off the wall practice',
      shotLabel: 'Forehand lob off the wall',
      subtitle: '',
      focusParts: ['racket', 'foot'],
      steps: steps('globo-pared-derecha', ['primary']),
    },
    'backhand-lob-off-wall-practice': {
      id: 'backhand-lob-off-wall-practice',
      name: 'Backhand lob off the wall practice',
      shotLabel: 'Backhand lob off the wall',
      subtitle: '',
      focusParts: ['racket', 'foot'],
      steps: steps('globo-pared-reves', ['primary']),
    },
    'chiquita-off-wall-practice': {
      id: 'chiquita-off-wall-practice',
      name: 'Chiquita off the wall practice',
      shotLabel: 'Chiquita off the wall',
      subtitle: '',
      focusParts: ['racket'],
      steps: steps('chiquita-pared', ['primary'], {
        primary: {
          summary: 'First chiquita played off the wall.',
          task: 'Play a short chiquita using the wall.',
          focus: ['Soft hands.', 'Use the wall.'],
        },
      }),
    },
    'backhand-double-wall-practice': {
      id: 'backhand-double-wall-practice',
      name: 'Backhand double-wall practice',
      shotLabel: 'Backhand double-wall turn',
      subtitle: '',
      focusParts: ['foot', 'torso'],
      steps: steps('doble-pared-reves', ['primary', 'final']),
    },
    'side-to-back-wall-practice': {
      id: 'side-to-back-wall-practice',
      name: 'Forehand off the wall practice',
      shotLabel: 'Forehand off the wall (side and back)',
      subtitle: '',
      focusParts: ['foot', 'racket'],
      steps: steps('lateral-fondo-derecha', ['primary', 'final']),
    },
  }
  const serve = drills['serve-practice']!.steps[0]!
  const primaryUri = drillsMediaUrl('saques', '01-primary.mp4')
  serve.videoAngles = [
    { id: 'standard', label: COPY[lang].standard, uri: primaryUri },
    { id: 'front', label: COPY[lang].front, uri: drillsMediaUrl('saques', '01-primary-front.mp4') },
  ]
  return drills
}

const DRILLS_BY_LANG: Record<DrillLang, Record<string, DrillMediaPack>> = {
  en: buildDrills('en'),
  es: buildDrills('es'),
}
const DRILLS = DRILLS_BY_LANG.en

/** Ordered list of all real media-pack ids (no placeholders). */
export const SUGGESTED_DRILL_IDS = Object.keys(DRILLS) as readonly string[]

/** Empty placeholder pack — never invents content for unknown ids. */
function emptyMediaPack(drillId: string | null | undefined): DrillMediaPack {
  return {
    id: drillId?.trim() || 'drill',
    name: 'Drill',
    shotLabel: '',
    subtitle: '',
    steps: [],
  }
}

/** Exact pack for a drill slug, or null. */
export function findDrillMediaPack(drillId: string | null | undefined, language?: string | null): DrillMediaPack | null {
  if (!drillId) return null
  return DRILLS_BY_LANG[drillLang(language)][drillId] ?? null
}

/**
 * Resolve a media pack for overview / walkthrough.
 * Known Railway packs only — unknown ids get an empty placeholder.
 */
export function getDrillMediaPack(drillId: string | null | undefined, language?: string | null): DrillMediaPack {
  return findDrillMediaPack(drillId, language) ?? emptyMediaPack(drillId)
}

/** Re-resolves a known pack in the given language; other packs pass through. */
export function localizedDrillMediaPack(
  pack: DrillMediaPack | null | undefined,
  drillId: string | null | undefined,
  language?: string | null,
): DrillMediaPack {
  if (!pack) return getDrillMediaPack(drillId, language)
  return findDrillMediaPack(pack.id, language) ?? pack
}

function shotMatchText(shotLabel: string | null | undefined, strokePreset?: string | null): string {
  return `${shotLabel ?? ''} ${strokePreset ?? ''}`.toLowerCase().replace(/[_-]+/g, ' ').trim()
}

function pushUnique(out: DrillMediaPack[], pack: DrillMediaPack | undefined) {
  if (!pack) return
  if (out.some((p) => p.id === pack.id)) return
  out.push(DRILLS_BY_LANG[drillLang()][pack.id] ?? pack)
}

/**
 * Media packs that match this analysis shot.
 * Only real drillsMEDIA folders — never Recovery & Balance or borrowed clips.
 * Empty array → UI shows "Drill videos coming soon".
 */
export function mediaPacksForShot(
  shotLabel: string | null | undefined,
  strokePreset?: string | null,
): DrillMediaPack[] {
  const text = shotMatchText(shotLabel, strokePreset)
  if (!text) return []
  const out: DrillMediaPack[] = []
  const isVolley = /volley|volea/.test(text) && !/half\s*volley|semi\s*volea|bote\s*pronto|early\s*bounce/.test(text)
  const isBandeja = /bandeja/.test(text)
  // Match "topspin" plus legacy misspelling "topsin".
  const isTopsin = /topspin|topsin|liftado|kick\s*smash|remate\s*lift/.test(text)
  const isFlatSmash = /flat\s*smash|remate\s*plano|plano/.test(text)
  const isSmashFamily = /remate|smash|overhead|vibora|v[ií]bora/.test(text)
  const isForehand = /forehand|derecha|fh\b/.test(text)
  const isBackhand = /backhand|rev[eé]s|bh\b/.test(text)
  const isHalfVolley = /half\s*volley|semi\s*volea|bote\s*pronto|early\s*bounce/.test(text)
  const isServe = /\b(serve|saque)s?\b|slice\s*serve/.test(text)
  const isChiquita = /chiquita/.test(text)
  const isDoubleWall = /doble|double/.test(text) && /pared|wall/.test(text)
  const isSideToBack =
    (/lateral/.test(text) && /fondo|back/.test(text)) ||
    /side\s*(and|&)\s*back/.test(text) ||
    (/off\s*the\s*wall/.test(text) && isForehand && !/lob|globo|chiquita/.test(text))
  const isLobOffWall = (/globo|lob/.test(text) && /pared|wall/.test(text)) || /lob\s*off\s*the\s*wall/.test(text)
  const isLob = /lob|globo/.test(text)

  if (isBandeja) {
    pushUnique(out, DRILLS['bandeja-practice'])
    return out
  }

  if (isTopsin) {
    pushUnique(out, DRILLS['topspin-smash-practice'])
    return out
  }

  if (isFlatSmash || (isSmashFamily && !isTopsin)) {
    pushUnique(out, DRILLS['flat-smash-practice'])
    return out
  }

  if (isHalfVolley) {
    pushUnique(out, DRILLS['half-volley-practice'])
    return out
  }

  if (isServe) {
    pushUnique(out, DRILLS['serve-practice'])
    return out
  }

  if (isChiquita) {
    pushUnique(out, DRILLS['chiquita-off-wall-practice'])
    return out
  }

  if (isDoubleWall && isBackhand) {
    pushUnique(out, DRILLS['backhand-double-wall-practice'])
    return out
  }

  if (isSideToBack) {
    pushUnique(out, DRILLS['side-to-back-wall-practice'])
    return out
  }

  if (isLobOffWall) {
    if (isBackhand || /rev/.test(text)) pushUnique(out, DRILLS['backhand-lob-off-wall-practice'])
    else if (isForehand || /derecha/.test(text)) pushUnique(out, DRILLS['forehand-lob-off-wall-practice'])
    else {
      pushUnique(out, DRILLS['forehand-lob-off-wall-practice'])
      pushUnique(out, DRILLS['backhand-lob-off-wall-practice'])
    }
    return out
  }

  if (isLob) {
    if (isBackhand || /rev/.test(text)) pushUnique(out, DRILLS['backhand-lob-practice'])
    else if (isForehand || /derecha/.test(text)) pushUnique(out, DRILLS['forehand-lob-practice'])
    else {
      pushUnique(out, DRILLS['forehand-lob-practice'])
      pushUnique(out, DRILLS['backhand-lob-practice'])
    }
    return out
  }

  if (isVolley && isForehand) {
    pushUnique(out, DRILLS['forehand-volley-practice'])
    return out
  }
  if (isVolley && isBackhand) {
    pushUnique(out, DRILLS['backhand-volley-practice'])
    return out
  }
  if (isVolley) {
    pushUnique(out, DRILLS['forehand-volley-practice'])
    pushUnique(out, DRILLS['backhand-volley-practice'])
    return out
  }

  // Groundstroke drives (Excel: golpe de derecha / revés).
  const isDrive =
    /\bdrive\b/.test(text) ||
    /golpe\s*(de\s*)?(derecha|rev)/.test(text) ||
    (/ground\s*stroke/.test(text) && (isForehand || isBackhand))
  if (isDrive && isForehand) {
    pushUnique(out, DRILLS['forehand-drive-practice'])
    return out
  }
  if (isDrive && isBackhand) {
    pushUnique(out, DRILLS['backhand-drive-practice'])
    return out
  }
  if (isDrive) {
    pushUnique(out, DRILLS['forehand-drive-practice'])
    pushUnique(out, DRILLS['backhand-drive-practice'])
    return out
  }

  // Other shots with no drillsMEDIA folder → empty (coming soon).
  return out
}

/** Filtered suggested-drill ids for this shot (Next Drill cycles inside this list). */
export function suggestedDrillIdsForShot(
  shotLabel: string | null | undefined,
  strokePreset?: string | null,
): string[] {
  return mediaPacksForShot(shotLabel, strokePreset).map((p) => p.id)
}

/** Next drill id within `ids` (or within the shot-filtered list when ids omitted). */
export function getNextSuggestedDrillId(
  currentId: string | null | undefined,
  ids?: readonly string[] | null,
  shotLabel?: string | null,
  strokePreset?: string | null,
): string {
  const list =
    ids && ids.length
      ? [...ids]
      : suggestedDrillIdsForShot(shotLabel ?? null, strokePreset ?? null)
  if (!list.length) return currentId?.trim() || ''
  const idx = list.indexOf(currentId ?? '')
  const next = idx >= 0 ? (idx + 1) % list.length : 0
  return list[next]!
}

/** Turn a Railway media pack into the Drill shape used by DrillsView / DrillDetail / DrillStep. */
export function mediaPackToDrill(pack: DrillMediaPack, language?: string | null): Drill {
  const copy = COPY[drillLang(language)]
  const firstVideo = pack.steps.find((s) => s.videoUri)?.videoUri ?? null
  return {
    slug: pack.id,
    level: 'beginner',
    minutes: Math.max(1, pack.steps.length * 2),
    focus: pack.focusParts ?? [],
    videoUrl: firstVideo,
    title: pack.name,
    summary: pack.subtitle,
    focusLabel: pack.shotLabel,
    steps: pack.steps.map((s) => {
      const keyPoints: { title: string; text: string; icon: DrillKeyPointIcon }[] = [
        // The subtitle already carries the description when both are the same.
        ...(s.task === s.summary ? [] : [{ title: copy.task, text: s.task, icon: 'target' as const }]),
        ...s.focus.map((text, i) => ({
          title: i === 0 ? copy.focusOn : copy.focusN(i + 1),
          text,
          icon: 'eye' as const,
        })),
        { title: copy.practiceLabel, text: `${s.practice} · ${s.minutes}`, icon: 'split' },
      ]
      return { title: s.title, subtitle: s.summary, keyPoints }
    }),
  }
}

/** Suggested drills for this shot when Railway media packs exist; empty → coming soon. */
export function drillsFromMediaPacks(
  shotLabel: string | null | undefined,
  strokePreset?: string | null,
  language?: string | null,
): Drill[] {
  return mediaPacksForShot(shotLabel, strokePreset).map((pack) =>
    mediaPackToDrill(findDrillMediaPack(pack.id, language) ?? pack, language),
  )
}
