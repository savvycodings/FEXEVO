import { authClient } from './auth-client'
import { resolveUploadUrl } from './mediaUrl'

export type DirectoryUser = {
  id: string
  name: string
  imageUri: string | null
  username: string | null
  coachStudentRole: string | null
  coachSpecialties: string[]
}

type RawUser = {
  id?: string
  name?: string
  image?: string | null
  username?: string | null
  coachStudentRole?: string | null
  coachSpecialties?: string[]
}

/** All directory users except the signed-in account (when `excludeUserId` is set). */
export async function fetchDirectoryUsers(excludeUserId?: string | null): Promise<DirectoryUser[]> {
  const res = await authClient
    .$fetch<{ users?: RawUser[]; error?: string }>('/profile/directory', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    .catch(() => null)

  const body = ((res as { data?: unknown } | null)?.data ?? res) as { users?: RawUser[] } | null
  const rows = Array.isArray(body?.users) ? body!.users : []
  return rows
    .filter((u): u is RawUser & { id: string; name: string } => !!u?.id && typeof u.name === 'string')
    .filter((u) => !excludeUserId || u.id !== excludeUserId)
    .map((u) => ({
      id: u.id,
      name: u.name,
      imageUri: resolveUploadUrl(u.image ?? null),
      username: u.username ?? null,
      coachStudentRole: u.coachStudentRole ?? null,
      coachSpecialties: Array.isArray(u.coachSpecialties) ? u.coachSpecialties : [],
    }))
}
