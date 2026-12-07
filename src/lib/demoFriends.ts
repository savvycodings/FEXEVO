import type { Friend } from './friendsApi'

/** Local preview friends so the spill / compare UI is visible before real friendships exist. */
export type DemoFriendScores = {
  overall: number
  categories: Array<{ id: string; thisWeek: number; lastWeek: number }>
  /** Synthetic week trend for the Progress-style line chart. */
  trend: number[]
}

export type DemoFriend = Friend & { demo: true; scores: DemoFriendScores }

export const DEMO_FRIEND_ID_PREFIX = 'demo-friend-'

export function isDemoFriendId(id: string): boolean {
  return id.startsWith(DEMO_FRIEND_ID_PREFIX)
}

export const DEMO_FRIENDS: DemoFriend[] = [
  {
    id: `${DEMO_FRIEND_ID_PREFIX}maya`,
    name: 'Maya Chen',
    username: 'maya_c',
    imageUri: null,
    areaLocation: 'Barcelona, ES',
    relation: 'friend',
    demo: true,
    scores: {
      overall: 78,
      categories: [
        { id: 'save_return', thisWeek: 82, lastWeek: 74 },
        { id: 'ground_strokes', thisWeek: 71, lastWeek: 68 },
        { id: 'net_play', thisWeek: 88, lastWeek: 80 },
        { id: 'defence_glass', thisWeek: 64, lastWeek: 58 },
        { id: 'overhead', thisWeek: 76, lastWeek: 72 },
      ],
      trend: [58, 62, 65, 68, 71, 74, 78],
    },
  },
  {
    id: `${DEMO_FRIEND_ID_PREFIX}leo`,
    name: 'Leo Martins',
    username: 'leo_m',
    imageUri: null,
    areaLocation: 'Lisbon, PT',
    relation: 'friend',
    demo: true,
    scores: {
      overall: 71,
      categories: [
        { id: 'save_return', thisWeek: 68, lastWeek: 65 },
        { id: 'ground_strokes', thisWeek: 79, lastWeek: 73 },
        { id: 'net_play', thisWeek: 62, lastWeek: 60 },
        { id: 'defence_glass', thisWeek: 74, lastWeek: 70 },
        { id: 'overhead', thisWeek: 69, lastWeek: 66 },
      ],
      trend: [52, 55, 59, 61, 64, 68, 71],
    },
  },
  {
    id: `${DEMO_FRIEND_ID_PREFIX}sofia`,
    name: 'Sofia Ruiz',
    username: 'sofia_r',
    imageUri: null,
    areaLocation: 'Madrid, ES',
    relation: 'friend',
    demo: true,
    scores: {
      overall: 84,
      categories: [
        { id: 'save_return', thisWeek: 90, lastWeek: 84 },
        { id: 'ground_strokes', thisWeek: 81, lastWeek: 78 },
        { id: 'net_play', thisWeek: 86, lastWeek: 82 },
        { id: 'defence_glass', thisWeek: 77, lastWeek: 72 },
        { id: 'overhead', thisWeek: 85, lastWeek: 80 },
      ],
      trend: [66, 70, 73, 76, 79, 82, 84],
    },
  },
  {
    id: `${DEMO_FRIEND_ID_PREFIX}noah`,
    name: 'Noah Berg',
    username: 'noah_b',
    imageUri: null,
    areaLocation: 'Berlin, DE',
    relation: 'friend',
    demo: true,
    scores: {
      overall: 66,
      categories: [
        { id: 'save_return', thisWeek: 60, lastWeek: 55 },
        { id: 'ground_strokes', thisWeek: 72, lastWeek: 68 },
        { id: 'net_play', thisWeek: 58, lastWeek: 54 },
        { id: 'defence_glass', thisWeek: 70, lastWeek: 66 },
        { id: 'overhead', thisWeek: 63, lastWeek: 60 },
      ],
      trend: [48, 52, 55, 58, 61, 64, 66],
    },
  },
  {
    id: `${DEMO_FRIEND_ID_PREFIX}ava`,
    name: 'Ava Costa',
    username: 'ava_c',
    imageUri: null,
    areaLocation: 'Valencia, ES',
    relation: 'friend',
    demo: true,
    scores: {
      overall: 75,
      categories: [
        { id: 'save_return', thisWeek: 74, lastWeek: 70 },
        { id: 'ground_strokes', thisWeek: 77, lastWeek: 72 },
        { id: 'net_play', thisWeek: 80, lastWeek: 76 },
        { id: 'defence_glass', thisWeek: 69, lastWeek: 65 },
        { id: 'overhead', thisWeek: 72, lastWeek: 70 },
      ],
      trend: [55, 58, 62, 66, 69, 72, 75],
    },
  },
]

export function getDemoFriend(id: string): DemoFriend | undefined {
  return DEMO_FRIENDS.find((f) => f.id === id)
}

const DEMO_LIST_MIN = 5

/** Pad real friends with demo rows so My Friends / spill always have faces to show. */
export function withDemoFriends(friends: Friend[]): Friend[] {
  if (friends.length >= DEMO_LIST_MIN) return friends
  const ids = new Set(friends.map((f) => f.id))
  const pad = DEMO_FRIENDS.filter((d) => !ids.has(d.id)).slice(0, DEMO_LIST_MIN - friends.length)
  return [...pad, ...friends]
}
