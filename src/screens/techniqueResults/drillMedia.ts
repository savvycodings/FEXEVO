import { DOMAIN } from '../../../constants'
import type { Drill, DrillFocus, DrillKeyPointIcon } from '../../lib/drillsApi'

export type DrillStepMedia = {
  title: string
  summary: string
  task: string
  focus: string[]
  practice: string
  minutes: string
  /** Absolute playback URL, or null for placeholder player. */
  videoUri: string | null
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

const BANDEJA_STEPS: DrillStepMedia[] = [
  {
    title: 'Prepare without the racket',
    summary:
      'Move backward while preparing the bandeja motion, loading weight onto the right leg and taking the ball at the would-be impact point, keeping the left hand close to the impact.',
    task: 'Perform the full movement without a racket, focusing on footwork and contact point.',
    focus: [
      'Move back early and stay balanced.',
      'Catch the ball in front and above your shoulder.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bandeja', '01-primary.mp4'),
  },
  {
    title: 'Without the ball',
    summary:
      'The player retreats sideways while preparing the bandeja, loading weight on the right leg and transferring weight forward. Impact point at head height, left hand near impact, and hip rotation.',
    task: 'Shadow the bandeja with racket: side retreat, load, and hip turn — no ball yet.',
    focus: [
      'Retreat sideways with racket ready.',
      'Impact shape at head height with hip rotation.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bandeja', '02-secondary.mp4'),
  },
  {
    title: 'Add the ball',
    summary:
      'The player waits at mid-court without moving backward, waits for the ball to arrive, and contacts it out in front (execution with ball).',
    task: 'Hit live bandejas from mid-court, contacting the ball out in front.',
    focus: [
      'Wait mid-court — do not force a late backpedal.',
      'Contact the ball in front of the body.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bandeja', '03-tertiary.mp4'),
  },
  {
    title: 'Put it together',
    summary:
      'Movement from the ready position at the net: retreat sideways, racket up, elbow at 90°, continental grip, and transfer weight from back to front.',
    task: 'Full pattern from net-ready into a finished bandeja.',
    focus: [
      'From net ready: side retreat, racket up, 90° elbow.',
      'Continental grip and weight through to the front foot.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bandeja', '04-final.mp4'),
  },
]

const OVERHEAD_STEPS: DrillStepMedia[] = [
  {
    title: 'High contact point',
    summary:
      'Initial flat-smash work seeking a high impact point where the player feels the ball above and in front of them.',
    task: 'Find a high contact point with the ball above and in front of you.',
    focus: [
      'Feel the ball above and in front.',
      'Keep the swing compact and controlled.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('remate-plano', '01-primary.mp4'),
  },
  {
    title: 'Move forward from the glass',
    summary:
      'Starting about 4 meters from the back glass, moving closer to the net each time while keeping the body sideways, the impact point in front, and a flat finish.',
    task: 'Start near the back glass and work toward the net with a sideways body and flat finish.',
    focus: [
      'Body sideways, impact in front.',
      'Finish flat as you move closer to the net.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('remate-plano', '02-secondary.mp4'),
  },
  {
    title: 'Shadow the swing path',
    summary:
      'The player hides the racket behind their head, loads weight on the right leg and transfers weight forward marking impact with the right hand, shoulders sideways, starting the shot on the right side and finishing out the left side.',
    task: 'Slow the swing path: load the back leg, mark contact, finish across the body.',
    focus: [
      'Hide the racket behind the head before swinging.',
      'Start right-side, finish out the left.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('remate-plano', '03-tertiary.mp4'),
  },
  {
    title: 'Finish detail',
    summary: 'Detail of the flat-smash finish in slow motion.',
    task: 'Lock in the flat-smash finish — follow through and recovery.',
    focus: [
      'Complete a flat finish.',
      'Recover ready for the next ball.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('remate-plano', '04-final.mp4'),
  },
]

const TOPSIN_SMASH_STEPS: DrillStepMedia[] = [
  {
    title: 'Lift and wrap the ball',
    summary:
      'The racket comes out hidden from behind the head and, without pronating the arm, continues lifting and wrapping the ball by going over it so it leaves with forward spin and climbs the glass.',
    task: 'Hide the racket behind the head, then lift and wrap over the ball for topspin.',
    focus: [
      'No arm pronation — lift and wrap over the ball.',
      'Finish so the ball climbs the glass with forward spin.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('remate-liftado', '01-primary.mp4'),
  },
]

const FOREHAND_VOLLEY_STEPS: DrillStepMedia[] = [
  {
    title: 'Demo without the racket',
    summary: 'Initial forehand-volley progression (demo without racket).',
    task: 'Shadow the forehand volley pattern without a racket.',
    focus: [
      'Compact preparation.',
      'Meet the ball out in front.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('volea-derecha', '01-primary.mp4'),
  },
  {
    title: 'Block the volley',
    summary: 'Forehand-volley progression focused on the block.',
    task: 'Practice a firm block on the forehand volley.',
    focus: [
      'Firm wrist and short contact.',
      'Absorb and redirect — do not swing big.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: null,
  },
  {
    title: 'Impact in front',
    summary:
      'Impact in front of the body while rotating the hip and transferring weight forward; the racket tip goes forward following the ball, then recover holding the racket with two hands.',
    task: 'Volley with impact in front, hip turn, and two-handed recovery.',
    focus: [
      'Impact in front with hip rotation.',
      'Recover holding the racket with two hands.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: null,
  },
]

const BOTE_PRONTO_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First bote pronto progression.',
    task: 'Play the ball early off the bounce and recover.',
    focus: ['Take the ball early.', 'Stay balanced through contact.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bote-pronto', '01-primary.mp4'),
  },
  {
    title: 'Secondary progression',
    summary: 'Second bote pronto progression.',
    task: 'Repeat the early-bounce pattern from the second progression.',
    focus: ['Same early contact.', 'Keep the finish compact.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('bote-pronto', '02-secondary.mp4'),
  },
]

const GLOBO_DERECHA_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First forehand lob, left side of the court.',
    task: 'Lift a forehand lob from the left side.',
    focus: ['Left side of the court.', 'Send the ball up and deep.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('globo-derecha', '01-primary.mp4'),
  },
  {
    title: 'Final lob',
    summary: 'Finished forehand lob from the left side of the court.',
    task: 'Play the full forehand lob and hold the finish.',
    focus: ['Left side of the court.', 'Complete the lob finish.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('globo-derecha', '04-final.mp4'),
  },
]

const GLOBO_PARED_DERECHA_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First forehand lob off the wall, left side of the court.',
    task: 'Use the wall and lift a forehand lob from the left side.',
    focus: ['Left side of the court.', 'Play the ball off the wall into the lob.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('globo-pared-derecha', '01-primary.mp4'),
  },
]

const GLOBO_REVES_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First backhand lob with no wall, left side of the court.',
    task: 'Lift a backhand lob from the left side without using the wall.',
    focus: ['Left side of the court.', 'No wall — lift the ball on the backhand.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('globo-reves', '01-primary.mp4'),
  },
]

const CHIQUITA_PARED_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First chiquita played off the wall.',
    task: 'Play a short chiquita using the wall.',
    focus: ['Use the wall.', 'Keep the ball short.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('chiquita-pared', '01-primary.mp4'),
  },
]

const DOBLE_PARED_REVES_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First backhand double-wall turn.',
    task: 'Turn the ball through the double wall on the backhand side.',
    focus: ['Backhand side.', 'Play both walls.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('doble-pared-reves', '01-primary.mp4'),
  },
  {
    title: 'Final double wall',
    summary: 'Finished backhand double-wall turn.',
    task: 'Complete the backhand double-wall turn.',
    focus: ['Backhand side.', 'Finish through both walls.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('doble-pared-reves', '04-final.mp4'),
  },
]

const GLOBO_PARED_REVES_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First backhand lob off the wall, right side of the court.',
    task: 'Lift a backhand lob off the wall from the right side.',
    focus: ['Right side of the court.', 'Play the ball off the wall into the lob.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('globo-pared-reves', '01-primary.mp4'),
  },
]

const LATERAL_FONDO_STEPS: DrillStepMedia[] = [
  {
    title: 'Primary progression',
    summary: 'First side-wall to back-wall ball on the right side.',
    task: 'Play the ball from the side wall into the back wall on the right.',
    focus: ['Right side of the court.', 'Side wall into the back wall.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('lateral-fondo-derecha', '01-primary.mp4'),
  },
]

const SAQUE_STEPS: DrillStepMedia[] = [
  {
    title: 'Final serve, left side',
    summary: 'Finished serve from the left side of the court.',
    task: 'Serve from the left side and hold the finish.',
    focus: ['Left side of the court.', 'Complete the serve finish.'],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('saques', '04-final.mp4'),
  },
]

const BACKHAND_VOLLEY_STEPS: DrillStepMedia[] = [
  {
    title: 'Hands together, hip turn',
    summary:
      'Hands-together drill rotating the hip without moving the legs, to transfer weight well through the hip and into the leg.',
    task: 'Keep hands together and rotate the hip without stepping.',
    focus: [
      'Hands stay together through the turn.',
      'Transfer weight through the hip into the leg.',
    ],
    practice: PRACTICE,
    minutes: MINUTES,
    videoUri: drillsMediaUrl('volea-reves', '01-primary.mp4'),
  },
]

const DRILLS: Record<string, DrillMediaPack> = {
  'bandeja-drill': {
    id: 'bandeja-drill',
    name: 'Bandeja Drill',
    shotLabel: 'Bandeja',
    subtitle: 'Build a more consistent bandeja with the right preparation and contact.',
    focusParts: ['foot', 'racket', 'torso'],
    steps: BANDEJA_STEPS,
  },
  'overhead-positioning': {
    id: 'overhead-positioning',
    name: 'Overhead Positioning',
    shotLabel: 'Overhead',
    subtitle: 'Improve your overhead position and spacing.',
    focusParts: ['elbow', 'racket', 'torso'],
    steps: OVERHEAD_STEPS,
  },
  'topspin-smash': {
    id: 'topspin-smash',
    name: 'Topsin Smash',
    shotLabel: 'Topsin smash',
    subtitle: 'Lift and wrap the ball so it climbs the glass with forward spin.',
    steps: TOPSIN_SMASH_STEPS,
  },
  'forehand-volley': {
    id: 'forehand-volley',
    name: 'Forehand Volley',
    shotLabel: 'Forehand volley',
    subtitle: 'Build a compact forehand volley from the block to impact in front.',
    steps: FOREHAND_VOLLEY_STEPS,
  },
  'backhand-volley': {
    id: 'backhand-volley',
    name: 'Backhand Volley',
    shotLabel: 'Backhand volley',
    subtitle: 'Train hip transfer on the sliced backhand volley.',
    steps: BACKHAND_VOLLEY_STEPS,
  },
  'bote-pronto': {
    id: 'bote-pronto',
    name: 'Bote Pronto',
    shotLabel: 'Bote pronto',
    subtitle: 'Early-bounce progressions. Tertiary and final clips are not in yet.',
    steps: BOTE_PRONTO_STEPS,
  },
  saques: {
    id: 'saques',
    name: 'Saques',
    shotLabel: 'Saque',
    subtitle: 'Serve finish from the left side. Primary, secondary, and tertiary clips are not in yet.',
    steps: SAQUE_STEPS,
  },
  'globo-derecha': {
    id: 'globo-derecha',
    name: 'Globo de derecha',
    shotLabel: 'Forehand lob',
    subtitle: 'Forehand lob from the left side. Secondary and tertiary clips are not in yet.',
    steps: GLOBO_DERECHA_STEPS,
  },
  'globo-pared-derecha': {
    id: 'globo-pared-derecha',
    name: 'Globo de pared derecha',
    shotLabel: 'Forehand lob off the wall',
    subtitle: 'Forehand lob off the wall, left side. Only the primary clip is in.',
    steps: GLOBO_PARED_DERECHA_STEPS,
  },
  'globo-reves': {
    id: 'globo-reves',
    name: 'Globo de revés',
    shotLabel: 'Backhand lob',
    subtitle: 'Backhand lob with no wall, left side. Only the primary clip is in.',
    steps: GLOBO_REVES_STEPS,
  },
  'chiquita-pared': {
    id: 'chiquita-pared',
    name: 'Chiquita con pared',
    shotLabel: 'Chiquita off the wall',
    subtitle: 'Chiquita off the wall. Only the primary clip is in.',
    steps: CHIQUITA_PARED_STEPS,
  },
  'doble-pared-reves': {
    id: 'doble-pared-reves',
    name: 'Giro de doble pared lado revés',
    shotLabel: 'Backhand double wall',
    subtitle: 'Backhand double-wall turn. Secondary and tertiary clips are not in yet.',
    steps: DOBLE_PARED_REVES_STEPS,
  },
  'globo-pared-reves': {
    id: 'globo-pared-reves',
    name: 'Globo de pared revés',
    shotLabel: 'Backhand lob off the wall',
    subtitle: 'Backhand lob off the wall, right side. Only the primary clip is in.',
    steps: GLOBO_PARED_REVES_STEPS,
  },
  'lateral-fondo-derecha': {
    id: 'lateral-fondo-derecha',
    name: 'Lado derecho, lateral fondo',
    shotLabel: 'Right side, side to back wall',
    subtitle: 'Side wall into the back wall on the right. Only the primary clip is in.',
    steps: LATERAL_FONDO_STEPS,
  },
  'recovery-balance': {
    id: 'recovery-balance',
    name: 'Recovery & Balance',
    shotLabel: 'Recovery',
    subtitle: 'Recover after the overhead and get ready for the next shot.',
    focusParts: ['foot', 'torso'],
    // No dedicated recovery clips on the media host yet — reuse remate-plano
    // (overhead) step videos so overview / walkthrough can be tested end-to-end.
    steps: [
      {
        title: 'Recover to ready',
        summary: 'Recover after the overhead and get ready for the next shot.',
        task: 'After contact, recover to a balanced ready position.',
        focus: ['Split-step after the smash.', 'Eyes up for the next ball.'],
        practice: PRACTICE,
        minutes: MINUTES,
        videoUri: drillsMediaUrl('remate-plano', '01-primary.mp4'),
      },
      {
        title: 'Balance through contact',
        summary: 'Stay balanced through the overhead contact.',
        task: 'Hold balance through contact without falling into the net.',
        focus: ['Stable base.', 'Controlled finish.'],
        practice: PRACTICE,
        minutes: MINUTES,
        videoUri: drillsMediaUrl('remate-plano', '02-secondary.mp4'),
      },
      {
        title: 'First step after smash',
        summary: 'Take a sharp first recovery step after the smash.',
        task: 'Explode into the first recovery step after finishing.',
        focus: ['Quick first step.', 'Racket up in ready.'],
        practice: PRACTICE,
        minutes: MINUTES,
        videoUri: drillsMediaUrl('remate-plano', '03-tertiary.mp4'),
      },
      {
        title: 'Link to next ball',
        summary: 'Link recovery into the next defensive or volley ball.',
        task: 'Finish the smash and immediately prepare for the reply.',
        focus: ['Eyes on the reply.', 'Ready stance early.'],
        practice: PRACTICE,
        minutes: MINUTES,
        videoUri: drillsMediaUrl('remate-plano', '04-final.mp4'),
      },
    ],
  },
}

/** Ordered list of all media-pack ids (legacy / tests). Prefer `suggestedDrillIdsForShot`. */
export const SUGGESTED_DRILL_IDS = [
  'bandeja-drill',
  'overhead-positioning',
  'topspin-smash',
  'forehand-volley',
  'backhand-volley',
  'bote-pronto',
  'saques',
  'globo-derecha',
  'globo-pared-derecha',
  'globo-reves',
  'chiquita-pared',
  'doble-pared-reves',
  'globo-pared-reves',
  'lateral-fondo-derecha',
  'recovery-balance',
] as const

/** Empty placeholder pack — never invents bandeja content for unknown ids. */
function emptyMediaPack(drillId: string | null | undefined): DrillMediaPack {
  return {
    id: drillId?.trim() || 'drill',
    name: 'Drill',
    shotLabel: '',
    subtitle: '',
    steps: [],
  }
}

/** Exact pack for a drill slug, or null (no bandeja fallback). */
export function findDrillMediaPack(drillId: string | null | undefined): DrillMediaPack | null {
  if (!drillId) return null
  return DRILLS[drillId] ?? null
}

/**
 * Resolve a media pack for overview / walkthrough.
 * Known Railway packs only — unknown ids get an empty placeholder (not bandeja).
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

/** Media packs that match this analysis shot (category-aware — bandeja only for bandeja). */
export function mediaPacksForShot(
  shotLabel: string | null | undefined,
  strokePreset?: string | null
): DrillMediaPack[] {
  const text = shotMatchText(shotLabel, strokePreset)
  if (!text) return []
  const out: DrillMediaPack[] = []
  const isVolley = /volley|volea/.test(text)
  const isBandeja = /bandeja/.test(text)
  const isOverheadFamily = /remate|smash|overhead|vibora|v[ií]bora|topspin/.test(text)
  const isForehand = /forehand|derecha|fh\b/.test(text)
  const isBackhand = /backhand|rev[eé]s|bh\b/.test(text)
  const isGround = /drive|ground|ground.?stroke/.test(text) || ((isForehand || isBackhand) && !isVolley)

  if (isBandeja) pushUnique(out, DRILLS['bandeja-drill'])

  if (isOverheadFamily && !isBandeja) {
    pushUnique(out, DRILLS['overhead-positioning'])
    pushUnique(out, DRILLS['recovery-balance'])
    if (/remate|smash|topspin/.test(text)) pushUnique(out, DRILLS['topspin-smash'])
  } else if (isOverheadFamily && isBandeja) {
    // Bandeja shots can still use recovery after the overhead pattern.
    pushUnique(out, DRILLS['recovery-balance'])
  }

  if (/bote pronto|early bounce/.test(text)) pushUnique(out, DRILLS['bote-pronto'])
  if (/\b(serve|saque)s?\b/.test(text)) pushUnique(out, DRILLS['saques'])
  if (/chiquita/.test(text) && /pared|wall/.test(text)) pushUnique(out, DRILLS['chiquita-pared'])
  if (/doble/.test(text) && /pared|wall/.test(text) && /rev/.test(text)) {
    pushUnique(out, DRILLS['doble-pared-reves'])
  }
  if (/lateral/.test(text) && /fondo|back/.test(text)) pushUnique(out, DRILLS['lateral-fondo-derecha'])
  if (/globo/.test(text) && /pared|wall/.test(text) && /rev/.test(text)) {
    pushUnique(out, DRILLS['globo-pared-reves'])
  } else if (/globo/.test(text) && /pared|wall/.test(text) && /derecha|forehand/.test(text)) {
    pushUnique(out, DRILLS['globo-pared-derecha'])
  } else if (/backhand lob/.test(text) || (/globo/.test(text) && /rev/.test(text))) {
    pushUnique(out, DRILLS['globo-reves'])
  } else if (/forehand lob/.test(text) || (/globo/.test(text) && /derecha|forehand/.test(text))) {
    pushUnique(out, DRILLS['globo-derecha'])
  }

  if (isVolley && isForehand) pushUnique(out, DRILLS['forehand-volley'])
  if (isVolley && isBackhand) pushUnique(out, DRILLS['backhand-volley'])
  if (isVolley && !isForehand && !isBackhand) {
    pushUnique(out, DRILLS['forehand-volley'])
    pushUnique(out, DRILLS['backhand-volley'])
  }

  // Ground strokes / drives: never bandeja or smash packs — recovery for footwork only.
  if (isGround && !isVolley && !isBandeja && !isOverheadFamily) {
    pushUnique(out, DRILLS['recovery-balance'])
  }

  return out
}

/** Filtered suggested-drill ids for this shot (Next Drill cycles inside this list). */
export function suggestedDrillIdsForShot(
  shotLabel: string | null | undefined,
  strokePreset?: string | null
): string[] {
  return mediaPacksForShot(shotLabel, strokePreset).map((p) => p.id)
}

/** Next drill id within `ids` (or within the shot-filtered list when ids omitted). */
export function getNextSuggestedDrillId(
  currentId: string | null | undefined,
  ids?: readonly string[] | null,
  shotLabel?: string | null,
  strokePreset?: string | null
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

/** Suggested drills for this shot when Railway media packs exist; empty → use the API catalogue. */
export function drillsFromMediaPacks(
  shotLabel: string | null | undefined,
  strokePreset?: string | null
): Drill[] {
  return mediaPacksForShot(shotLabel, strokePreset).map(mediaPackToDrill)
}
