import { authClient } from './auth-client'

/** Follow targets the backend accepts (`/follows/:targetType/:targetId`). */
export type FollowTargetType = 'coach' | 'country' | 'player'

export type FollowState = {
  following: boolean
  followerCount: number
  /** Present for coach and player targets: how many people/countries that user follows. */
  followingCount?: number
}
export type MyFollows = { coaches: string[]; countries: string[] }

function errorMessage(err: unknown): string | null {
  if (err == null) return null
  if (typeof err === 'string' && err.trim()) return err.trim()
  if (typeof err === 'object') {
    const o = err as { message?: unknown; error?: unknown; statusText?: unknown }
    if (typeof o.message === 'string' && o.message.trim()) return o.message.trim()
    if (typeof o.error === 'string' && o.error.trim()) return o.error.trim()
    if (typeof o.statusText === 'string' && o.statusText.trim()) return o.statusText.trim()
  }
  return null
}

function unwrap<T>(res: unknown): (T & { error?: unknown }) | null {
  if (res == null) return null
  const r = res as { data?: unknown; error?: unknown }
  if (r.error) return null
  return ((r.data ?? res) as T & { error?: unknown }) ?? null
}

function targetPath(type: FollowTargetType, id: string): string {
  return `/follows/${type}/${encodeURIComponent(id.trim())}`
}

function toState(body: Partial<FollowState> | null): FollowState | null {
  if (!body || typeof body.following !== 'boolean') return null
  const state: FollowState = {
    following: body.following,
    followerCount: Number(body.followerCount) || 0,
  }
  if (typeof body.followingCount === 'number' && Number.isFinite(body.followingCount)) {
    state.followingCount = Math.max(0, body.followingCount)
  }
  return state
}

/** Everything the signed-in user follows. Empty lists on any error, so lists still load. */
export async function fetchMyFollows(): Promise<MyFollows> {
  const res = await authClient
    .$fetch<MyFollows>('/follows/me', { method: 'GET', headers: { Accept: 'application/json' } })
    .catch(() => null)
  const body = unwrap<MyFollows>(res)
  return {
    coaches: Array.isArray(body?.coaches) ? body!.coaches : [],
    countries: Array.isArray(body?.countries) ? body!.countries : [],
  }
}

/** Whether the signed-in user follows one target, and its follower count. Null on error. */
export async function fetchFollowState(type: FollowTargetType, id: string): Promise<FollowState | null> {
  const res = await authClient
    .$fetch<FollowState>(targetPath(type, id), { method: 'GET', headers: { Accept: 'application/json' } })
    .catch(() => null)
  return toState(unwrap<FollowState>(res))
}

const followChangeListeners = new Set<() => void>()

/** Fires after a follow or unfollow succeeds, so profile counts can refresh immediately. */
export function subscribeFollowChanges(listener: () => void): () => void {
  followChangeListeners.add(listener)
  return () => {
    followChangeListeners.delete(listener)
  }
}

function notifyFollowChanges() {
  followChangeListeners.forEach((listener) => listener())
}

async function write(method: 'PUT' | 'DELETE', type: FollowTargetType, id: string): Promise<FollowState> {
  let res: unknown = null
  let catchErr: unknown = null
  try {
    res = await authClient.$fetch<FollowState>(targetPath(type, id), {
      method,
      headers: { Accept: 'application/json' },
    })
  } catch (e) {
    catchErr = e
    res = null
  }
  const state = toState(unwrap<FollowState>(res))
  if (state) {
    notifyFollowChanges()
    return state
  }
  const fromBody =
    errorMessage((res as { error?: unknown } | null)?.error) ||
    errorMessage((res as { data?: { error?: unknown } } | null)?.data?.error) ||
    errorMessage(catchErr)
  throw new Error(fromBody || (method === 'PUT' ? 'Follow failed' : 'Unfollow failed'))
}

/** Follow a coach, player, or country. Throws on failure. */
export function followTarget(type: FollowTargetType, id: string): Promise<FollowState> {
  return write('PUT', type, id)
}

/** Unfollow a coach, player, or country. Throws on failure. */
export function unfollowTarget(type: FollowTargetType, id: string): Promise<FollowState> {
  return write('DELETE', type, id)
}
