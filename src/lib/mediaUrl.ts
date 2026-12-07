import { DOMAIN } from '../../constants'

/** Ngrok free interstitial blocks bare `<Image>` loads; query bypass matches authClient headers. */
function withNgrokSkip(url: string): string {
  if (!/ngrok/i.test(url)) return url
  if (/[?&]ngrok-skip-browser-warning=/i.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}ngrok-skip-browser-warning=69420`
}

function apiHost(): string {
  return DOMAIN.replace(/\/+$/, '')
}

/**
 * Filmed / curated media (train clips, pro-library source). When the API is ngrok'd to a laptop
 * without the Railway volume, fall back to production so Save & Track still plays.
 */
function filmedMediaHost(): string {
  const explicit = (process.env.EXPO_PUBLIC_TRAIN_MEDIA_URL || process.env.EXPO_PUBLIC_MEDIA_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
  if (explicit) return explicit
  const api = apiHost()
  if (/ngrok/i.test(api)) return 'https://bexevo-production.up.railway.app'
  return api
}

/** Student technique uploads are written on the API host (`/technique/upload` → disk there). */
function techniqueVideoHost(): string {
  return apiHost()
}

/**
 * Seedance / hologram outputs are written on the API machine. Behind ngrok that is the laptop —
 * rewriting these to Railway 404s ExoPlayer (InvalidResponseCodeException).
 * Optional EXPO_PUBLIC_MEDIA_BASE_URL overrides (same as filmed when set).
 */
function generatedMediaHost(): string {
  const explicit = (process.env.EXPO_PUBLIC_MEDIA_BASE_URL || '').trim().replace(/\/+$/, '')
  if (explicit) return explicit
  return apiHost()
}

/** Player/Ideal Seedance stills + orbits written by the API process. */
function isGeneratedHologramPath(p: string): boolean {
  if (p.startsWith('/uploads/technique-holograms/')) return true
  // Shared Ideal renders under /pro-library/*.mp4 — not /pro-library/source filmed clips.
  if (p.startsWith('/pro-library/') && !p.startsWith('/pro-library/source/')) return true
  return false
}

/**
 * Resolve `/uploads/...` paths to absolute URLs for `<Image />` / ExoPlayer.
 * Hologram orbits stay on the API host; filmed train/pro-library source may use Railway.
 */
export function resolveUploadUrl(path: string | null | undefined): string | null {
  if (!path) return null
  const trimmed = path.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return withNgrokSkip(trimmed)
  if (isGeneratedHologramPath(trimmed)) {
    return withNgrokSkip(`${generatedMediaHost()}${trimmed}`)
  }
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/pro-library/')) {
    return withNgrokSkip(`${filmedMediaHost()}${trimmed}`)
  }
  return trimmed
}

/** Any `/path` on the API host, including `/train/video/:id`. */
export function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null
  const trimmed = path.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    // Keep student technique clips on whatever host the URL already names. Do not rewrite
    // ngrok → Railway: uploads land on the API machine, so Railway 404s blank the player.
    return withNgrokSkip(trimmed)
  }
  if (isGeneratedHologramPath(trimmed)) {
    return withNgrokSkip(`${generatedMediaHost()}${trimmed}`)
  }
  // Your-shot MP4s: always the API host (ngrok/laptop or production), where /technique/upload writes.
  if (trimmed.startsWith('/technique/video/')) {
    return withNgrokSkip(`${techniqueVideoHost()}${trimmed}`)
  }
  if (trimmed.startsWith('/train/') || trimmed.startsWith('/pro-library/')) {
    return withNgrokSkip(`${filmedMediaHost()}${trimmed}`)
  }
  if (trimmed.startsWith('/')) return withNgrokSkip(`${apiHost()}${trimmed}`)
  return resolveUploadUrl(trimmed)
}

/**
 * Playback URL for a saved analysis / activities clip (`/technique/video/:id` or `/uploads/...`).
 * Student clips stream from the API host; curated train/pro media still use the media host.
 */
export function resolveTechniqueVideoUrl(path: string | null | undefined): string | null {
  return resolveMediaUrl(path)
}

type ProShotHint = {
  strokePreset?: string | null
  viewId?: string | null
} | null | undefined

/**
 * Playback URL for the matched pro clip (physical filmed video — not the orange hologram).
 * Prefer the curated pro-library source (same files hologram reads), then train_video neighbors.
 */
export function proLibraryVideoUrl(retrieval: unknown, shot?: ProShotHint): string | null {
  const block = retrieval as {
    neighbors?: Array<{ train_video_id?: unknown; train_sample_id?: unknown }>
    train_video_id?: unknown
    shot_hypothesis?: { stroke_preset?: unknown }
  } | null

  const presetFromShot =
    typeof shot?.strokePreset === 'string' && shot.strokePreset.trim() ? shot.strokePreset.trim() : ''
  const presetFromHyp =
    typeof block?.shot_hypothesis?.stroke_preset === 'string' && block.shot_hypothesis.stroke_preset.trim()
      ? block.shot_hypothesis.stroke_preset.trim()
      : ''
  const preset = presetFromShot || presetFromHyp
  const view =
    typeof shot?.viewId === 'string' && shot.viewId.trim() ? shot.viewId.trim() : 'front'

  // Same curated filmed clip hologram uses — raw mp4, never the `/pro-library/*.mp4` Seedance render.
  // Server falls back across camera angles when this view file is missing.
  if (preset) {
    return resolveMediaUrl(
      `/pro-library/source/${encodeURIComponent(preset)}/${encodeURIComponent(view || 'front')}`
    )
  }

  const fromNeighbor = block?.neighbors?.[0]?.train_video_id
  const topLevel = block?.train_video_id
  const id =
    typeof fromNeighbor === 'string' && fromNeighbor.trim()
      ? fromNeighbor.trim()
      : typeof topLevel === 'string' && topLevel.trim()
        ? topLevel.trim()
        : ''
  if (!id) return null
  return resolveMediaUrl(`/train/video/${encodeURIComponent(id)}`)
}
