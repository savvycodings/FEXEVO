import { DOMAIN } from '../../../constants'
import type { Drill, DrillFocus, DrillKeyPointIcon } from '../../lib/drillsApi'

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

const PRACTICE = '3 sets x 8 repetitions'
const MINUTES = '~ 2 min'

type ProgressionKey = 'primary' | 'secondary' | 'tertiary' | 'final'

const PROGRESSION_META: Array<{
  key: ProgressionKey
  title: string
  file: string
}> = [
  { key: 'primary', title: 'Primary progression', file: '01-primary.mp4' },
  { key: 'secondary', title: 'Secondary progression', file: '02-secondary.mp4' },
  { key: 'tertiary', title: 'Tertiary progression', file: '03-tertiary.mp4' },
  { key: 'final', title: 'Final progression', file: '04-final.mp4' },
]

type ProgressionCopy = {
  summary: string
  task: string
  focus: string[]
}

/** Always four progressions. Missing uploads keep the slot with `videoUri: null`. */
function progressionSteps(
  folder: string,
  available: ProgressionKey[],
  copy: Partial<Record<ProgressionKey, ProgressionCopy>> = {},
): DrillStepMedia[] {
  const have = new Set(available)
  return PROGRESSION_META.map(({ key, title, file }) => {
    const c = copy[key]
    const ready = have.has(key)
    return {
      title,
      summary: c?.summary ?? (ready ? `${title} for this shot.` : 'Video coming soon for this progression.'),
      task: c?.task ?? (ready ? `Complete the ${title.toLowerCase()}.` : 'This progression video is not available yet.'),
      focus: c?.focus ?? (ready ? ['Follow the demo closely.', 'Match the contact and finish.'] : ['Video coming soon.']),
      practice: PRACTICE,
      minutes: MINUTES,
      videoUri: ready ? drillsMediaUrl(folder, file) : null,
    }
  })
}

const BANDEJA_COPY: Partial<Record<ProgressionKey, ProgressionCopy>> = {
  primary: {
    summary:
      'Move backward while preparing the bandeja motion, loading weight onto the right leg and taking the ball at the would-be impact point.',
    task: 'Perform the full movement without a racket, focusing on footwork and contact point.',
    focus: ['Move back early and stay balanced.', 'Catch the ball in front and above your shoulder.'],
  },
  secondary: {
    summary:
      'Retreat sideways while preparing the bandeja, loading the right leg and transferring weight forward — no ball yet.',
    task: 'Shadow the bandeja with racket: side retreat, load, and hip turn — no ball yet.',
    focus: ['Retreat sideways with racket ready.', 'Impact shape at head height with hip rotation.'],
  },
  tertiary: {
    summary: 'Wait at mid-court and contact the ball out in front.',
    task: 'Hit live bandejas from mid-court, contacting the ball out in front.',
    focus: ['Wait mid-court — do not force a late backpedal.', 'Contact the ball in front of the body.'],
  },
  final: {
    summary: 'Full pattern from net-ready into a finished bandeja.',
    task: 'From net ready: side retreat, racket up, finish the bandeja.',
    focus: ['From net ready: side retreat, racket up, 90° elbow.', 'Continental grip and weight through to the front foot.'],
  },
}

const FLAT_SMASH_COPY: Partial<Record<ProgressionKey, ProgressionCopy>> = {
  primary: {
    summary: 'Find a high impact point with the ball above and in front of you.',
    task: 'Find a high contact point with the ball above and in front of you.',
    focus: ['Feel the ball above and in front.', 'Keep the swing compact and controlled.'],
  },
  secondary: {
    summary: 'Start near the back glass and work toward the net with a sideways body and flat finish.',
    task: 'Start near the back glass and work toward the net with a sideways body and flat finish.',
    focus: ['Body sideways, impact in front.', 'Finish flat as you move closer to the net.'],
  },
  tertiary: {
    summary: 'Slow the swing path: load the back leg, mark contact, finish across the body.',
    task: 'Slow the swing path: load the back leg, mark contact, finish across the body.',
    focus: ['Hide the racket behind the head before swinging.', 'Start right-side, finish out the left.'],
  },
  final: {
    summary: 'Lock in the flat-smash finish — follow through and recovery.',
    task: 'Lock in the flat-smash finish — follow through and recovery.',
    focus: ['Complete a flat finish.', 'Recover ready for the next ball.'],
  },
}

const TOPSIN_COPY: Partial<Record<ProgressionKey, ProgressionCopy>> = {
  primary: {
    summary: 'Hide the racket behind the head, then lift and wrap over the ball for topspin.',
    task: 'Hide the racket behind the head, then lift and wrap over the ball for topspin.',
    focus: ['No arm pronation — lift and wrap over the ball.', 'Finish so the ball climbs the glass with forward spin.'],
  },
  secondary: {
    summary: 'Second topspin-smash progression — build the lift and wrap with more pace.',
    task: 'Repeat the topspin smash pattern from the second progression.',
    focus: ['Keep the lift path over the ball.', 'Add pace without flattening the finish.'],
  },
  final: {
    summary: 'Full topspin smash finish — lift, wrap, and recover.',
    task: 'Hit the finished topspin smash and hold the recovery.',
    focus: ['Complete the wrap finish.', 'Recover ready for the next ball.'],
  },
}

const FOREHAND_VOLLEY_COPY: Partial<Record<ProgressionKey, ProgressionCopy>> = {
  primary: {
    summary: 'Initial forehand-volley progression (demo without racket).',
    task: 'Shadow the forehand volley pattern without a racket.',
    focus: ['Compact preparation.', 'Meet the ball out in front.'],
  },
  secondary: {
    summary: 'Second forehand-volley progression.',
    task: 'Repeat the forehand volley from the second progression.',
    focus: ['Keep the racket out in front.', 'Short, firm punch through contact.'],
  },
  tertiary: {
    summary: 'Third forehand-volley progression.',
    task: 'Hit live forehand volleys from the third progression.',
    focus: ['Stay compact at the net.', 'Recover ready for the next ball.'],
  },
}

const BACKHAND_VOLLEY_COPY: Partial<Record<ProgressionKey, ProgressionCopy>> = {
  primary: {
    summary: 'Hands-together drill rotating the hip without moving the legs.',
    task: 'Keep hands together and rotate the hip without stepping.',
    focus: ['Hands stay together through the turn.', 'Transfer weight through the hip into the leg.'],
  },
  secondary: {
    summary: 'Second backhand-volley (slice) progression.',
    task: 'Repeat the backhand volley from the second progression.',
    focus: ['Keep the slice face stable.', 'Meet the ball out in front.'],
  },
  final: {
    summary: 'Finished backhand volley (slice).',
    task: 'Hit the full backhand slice volley and recover.',
    focus: ['Complete the slice finish.', 'Recover ready for the next ball.'],
  },
}

const DRILLS: Record<string, DrillMediaPack> = {
  'bandeja-practice': {
    id: 'bandeja-practice',
    name: 'Bandeja practice',
    shotLabel: 'Bandeja',
    subtitle: '',
    focusParts: ['foot', 'racket', 'torso'],
    steps: progressionSteps('bandeja', ['primary', 'secondary', 'tertiary', 'final'], BANDEJA_COPY),
  },
  'forehand-drive-practice': {
    id: 'forehand-drive-practice',
    name: 'Forehand drive practice',
    shotLabel: 'Forehand drive',
    subtitle: '',
    focusParts: ['racket', 'torso', 'foot'],
    steps: progressionSteps('drive-derecha', ['final'], {
      final: {
        summary: 'Finished forehand drive from the left side of the court.',
        task: 'Hit the full forehand drive and hold the finish.',
        focus: ['Left side of the court.', 'Complete the drive finish.'],
      },
    }),
  },
  'backhand-drive-practice': {
    id: 'backhand-drive-practice',
    name: 'Backhand drive practice',
    shotLabel: 'Backhand drive',
    subtitle: '',
    focusParts: ['racket', 'torso', 'foot'],
    steps: progressionSteps('drive-reves', ['primary', 'secondary', 'final'], {
      primary: {
        summary: 'First backhand drive progression.',
        task: 'Shadow or hit the first backhand drive pattern.',
        focus: ['Compact preparation.', 'Meet the ball out in front.'],
      },
      secondary: {
        summary: 'Second backhand drive progression.',
        task: 'Repeat the backhand drive from the second progression.',
        focus: ['Stay balanced through contact.', 'Finish across the body.'],
      },
      final: {
        summary: 'Finished backhand drive from the left side of the court.',
        task: 'Hit the full backhand drive and hold the finish.',
        focus: ['Left side of the court.', 'Complete the drive finish.'],
      },
    }),
  },
  'flat-smash-practice': {
    id: 'flat-smash-practice',
    name: 'Flat smash practice',
    shotLabel: 'Flat smash',
    subtitle: '',
    focusParts: ['elbow', 'racket', 'torso'],
    steps: progressionSteps('remate-plano', ['primary', 'secondary', 'tertiary', 'final'], FLAT_SMASH_COPY),
  },
  'topspin-smash-practice': {
    id: 'topspin-smash-practice',
    name: 'Topspin smash practice',
    shotLabel: 'Topspin smash',
    subtitle: '',
    focusParts: ['elbow', 'racket'],
    steps: progressionSteps('remate-liftado', ['primary', 'secondary', 'final'], TOPSIN_COPY),
  },
  'forehand-volley-practice': {
    id: 'forehand-volley-practice',
    name: 'Forehand volley practice',
    shotLabel: 'Forehand volley',
    subtitle: '',
    focusParts: ['racket', 'elbow'],
    steps: progressionSteps('volea-derecha', ['primary', 'secondary', 'tertiary'], FOREHAND_VOLLEY_COPY),
  },
  'backhand-volley-practice': {
    id: 'backhand-volley-practice',
    name: 'Backhand volley practice',
    shotLabel: 'Backhand volley',
    subtitle: '',
    focusParts: ['racket', 'torso'],
    steps: progressionSteps('volea-reves', ['primary', 'secondary', 'final'], BACKHAND_VOLLEY_COPY),
  },
  'half-volley-practice': {
    id: 'half-volley-practice',
    name: 'Half volley practice',
    shotLabel: 'Half volley',
    subtitle: '',
    focusParts: ['foot', 'racket'],
    steps: progressionSteps('bote-pronto', ['primary', 'secondary', 'final'], {
      primary: {
        summary: 'First early-bounce / half-volley progression.',
        task: 'Play the ball early off the bounce and recover.',
        focus: ['Take the ball early.', 'Stay balanced through contact.'],
      },
      secondary: {
        summary: 'Second early-bounce / half-volley progression.',
        task: 'Repeat the early-bounce pattern from the second progression.',
        focus: ['Same early contact.', 'Keep the finish compact.'],
      },
      final: {
        summary: 'Finished half volley / early bounce.',
        task: 'Hit the full half volley and recover ready.',
        focus: ['Take the ball early.', 'Complete the finish and recover.'],
      },
    }),
  },
  'serve-practice': {
    id: 'serve-practice',
    name: 'Serve practice',
    shotLabel: 'Serve',
    subtitle: '',
    focusParts: ['racket', 'torso'],
    steps: (() => {
      const steps = progressionSteps('saques', ['primary', 'secondary', 'final'], {
        primary: {
          summary: 'First serve progression — pick a camera angle below.',
          task: 'Work the first serve progression from the chosen angle.',
          focus: ['Watch the toss and trophy pose.', 'Match the contact and finish.'],
        },
        secondary: {
          summary: 'Second serve progression.',
          task: 'Repeat the serve from the second progression.',
          focus: ['Keep the toss consistent.', 'Finish through the ball.'],
        },
        final: {
          summary: 'Finished serve from the left side of the court.',
          task: 'Serve from the left side and hold the finish.',
          focus: ['Left side of the court.', 'Complete the serve finish.'],
        },
      })
      const primaryUri = drillsMediaUrl('saques', '01-primary.mp4')
      const frontUri = drillsMediaUrl('saques', '01-primary-front.mp4')
      return steps.map((step, index) =>
        index === 0
          ? {
              ...step,
              videoUri: primaryUri,
              videoAngles: [
                { id: 'standard', label: 'Standard angle', uri: primaryUri },
                { id: 'front', label: 'Front angle', uri: frontUri },
              ],
            }
          : step,
      )
    })(),
  },
  'forehand-lob-practice': {
    id: 'forehand-lob-practice',
    name: 'Forehand lob practice',
    shotLabel: 'Forehand lob',
    subtitle: '',
    focusParts: ['racket', 'torso'],
    steps: progressionSteps('globo-derecha', ['primary', 'final'], {
      primary: {
        summary: 'First forehand lob, left side of the court.',
        task: 'Lift a forehand lob from the left side.',
        focus: ['Left side of the court.', 'Send the ball up and deep.'],
      },
      final: {
        summary: 'Finished forehand lob from the left side.',
        task: 'Complete the forehand lob finish from the left side.',
        focus: ['Full lob shape.', 'Hold the finish.'],
      },
    }),
  },
  'backhand-lob-practice': {
    id: 'backhand-lob-practice',
    name: 'Backhand lob practice',
    shotLabel: 'Backhand lob',
    subtitle: '',
    focusParts: ['racket', 'torso'],
    steps: progressionSteps('globo-reves', ['primary', 'final'], {
      primary: {
        summary: 'First backhand lob with no wall, left side of the court.',
        task: 'Lift a backhand lob from the left side without using the wall.',
        focus: ['Left side of the court.', 'No wall — lift the ball on the backhand.'],
      },
      final: {
        summary: 'Finished backhand lob from the left side of the court.',
        task: 'Complete the backhand lob finish from the left side.',
        focus: ['Full lob shape.', 'Hold the finish.'],
      },
    }),
  },
  'forehand-lob-off-wall-practice': {
    id: 'forehand-lob-off-wall-practice',
    name: 'Forehand lob off the wall practice',
    shotLabel: 'Forehand lob off the wall',
    subtitle: '',
    focusParts: ['racket', 'foot'],
    steps: progressionSteps('globo-pared-derecha', ['primary'], {
      primary: {
        summary: 'First forehand lob off the wall, left side of the court.',
        task: 'Lift a forehand lob off the wall from the left side.',
        focus: ['Use the wall.', 'Send the ball up and deep.'],
      },
    }),
  },
  'backhand-lob-off-wall-practice': {
    id: 'backhand-lob-off-wall-practice',
    name: 'Backhand lob off the wall practice',
    shotLabel: 'Backhand lob off the wall',
    subtitle: '',
    focusParts: ['racket', 'foot'],
    steps: progressionSteps('globo-pared-reves', ['primary'], {
      primary: {
        summary: 'First backhand lob off the wall, right side of the court.',
        task: 'Lift a backhand lob off the wall from the right side.',
        focus: ['Use the wall.', 'Right side of the court.'],
      },
    }),
  },
  'chiquita-off-wall-practice': {
    id: 'chiquita-off-wall-practice',
    name: 'Chiquita off the wall practice',
    shotLabel: 'Chiquita off the wall',
    subtitle: '',
    focusParts: ['racket'],
    steps: progressionSteps('chiquita-pared', ['primary'], {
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
    steps: progressionSteps('doble-pared-reves', ['primary', 'final'], {
      primary: {
        summary: 'First backhand double-wall turn.',
        task: 'Turn the ball through the double wall on the backhand side.',
        focus: ['Read both walls.', 'Stay balanced through the turn.'],
      },
      final: {
        summary: 'Finished backhand double-wall turn.',
        task: 'Complete the backhand double-wall turn.',
        focus: ['Full turn pattern.', 'Recover ready.'],
      },
    }),
  },
  'side-to-back-wall-practice': {
    id: 'side-to-back-wall-practice',
    name: 'Forehand off the wall practice',
    shotLabel: 'Forehand off the wall (side and back)',
    subtitle: '',
    focusParts: ['foot', 'racket'],
    steps: progressionSteps('lateral-fondo-derecha', ['primary', 'final'], {
      primary: {
        summary: 'Side wall into the back wall on the right.',
        task: 'Play the ball from the side wall into the back wall on the right.',
        focus: ['Right side of the court.', 'Side into back wall.'],
      },
      final: {
        summary: 'Finished forehand after the side-and-back wall exit.',
        task: 'Hit the full forehand off the wall and recover.',
        focus: ['Read the wall exit.', 'Complete the forehand finish.'],
      },
    }),
  },
}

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
export function findDrillMediaPack(drillId: string | null | undefined): DrillMediaPack | null {
  if (!drillId) return null
  return DRILLS[drillId] ?? null
}

/**
 * Resolve a media pack for overview / walkthrough.
 * Known Railway packs only — unknown ids get an empty placeholder.
 */
export function getDrillMediaPack(drillId: string | null | undefined): DrillMediaPack {
  return findDrillMediaPack(drillId) ?? emptyMediaPack(drillId)
}

function shotMatchText(shotLabel: string | null | undefined, strokePreset?: string | null): string {
  return `${shotLabel ?? ''} ${strokePreset ?? ''}`.toLowerCase().replace(/[_-]+/g, ' ').trim()
}

function pushUnique(out: DrillMediaPack[], pack: DrillMediaPack | undefined) {
  if (!pack) return
  if (out.some((p) => p.id === pack.id)) return
  out.push(pack)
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
export function mediaPackToDrill(pack: DrillMediaPack): Drill {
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
        { title: 'Your task', text: s.task, icon: 'target' },
        ...s.focus.map((text, i) => ({
          title: i === 0 ? 'Focus on' : `Focus ${i + 1}`,
          text,
          icon: 'eye' as const,
        })),
        { title: 'Practice', text: `${s.practice} · ${s.minutes}`, icon: 'split' },
      ]
      return { title: s.title, subtitle: s.summary, keyPoints }
    }),
  }
}

/** Suggested drills for this shot when Railway media packs exist; empty → coming soon. */
export function drillsFromMediaPacks(
  shotLabel: string | null | undefined,
  strokePreset?: string | null,
): Drill[] {
  return mediaPacksForShot(shotLabel, strokePreset).map(mediaPackToDrill)
}
