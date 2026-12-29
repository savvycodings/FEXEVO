import { useCallback, useId, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Asset } from 'expo-asset'
import Svg, {
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg'
import { authClient } from '../lib/auth-client'
import type { TrainCategory } from '../lib/train-taxonomy'
import { TRAIN_CATEGORIES } from '../lib/train-taxonomy'
import { DEFAULT_SHIELD_FLAG, shieldFlagSource, type ShieldFlagCode } from './shieldCardFlags'

const DEFAULT_PROFILE_PHOTO = require('../../assets/shield-card/defultimg.png')

/** Figma shield.svg canvas. The shield itself is 127.086 × 168.83, same aspect as the old card. */
export const VB_X = 25.397
export const VB_Y = 25.3965
export const VB_W = 127.086
export const VB_H = 168.8295

export const SHIELD_PATH =
  'M88.7082 25.3965C111.307 25.3965 132.851 28.4314 152.483 33.9275V163.936C152.483 170.716 147.614 176.511 140.965 177.837C124.5 181.12 95.4935 187.673 88.9403 194.226C82.387 187.673 53.3801 181.12 36.9149 177.837C30.2658 176.511 25.397 170.716 25.397 163.936V33.7988C44.9046 28.3843 66.2867 25.3965 88.7082 25.3965Z'
export const LOWER_PATH =
  'M88.7082 117.696C111.201 117.696 132.709 120.365 152.483 125.228V163.935C152.483 170.715 147.614 176.511 140.965 177.837C124.5 181.119 95.4938 187.673 88.9403 194.226C82.3868 187.673 53.38 181.119 36.9149 177.837C30.2658 176.511 25.397 170.715 25.397 163.935V125.114C45.0434 120.323 66.3908 117.696 88.7082 117.696Z'
export const SHEEN_PATH =
  'M88.7082 119.552C111.699 119.552 133.384 123.031 152.483 129.188V163.935C152.483 170.715 147.614 176.511 140.965 177.837C124.5 181.119 95.4938 187.673 88.9403 194.226C82.3868 187.673 53.38 181.119 36.9149 177.837C30.2658 176.511 25.397 170.715 25.397 163.935V129.038C44.3827 122.974 65.9038 119.552 88.7082 119.552Z'
export const CURVE_PATH =
  'M88.9403 121.086C111.83 121.086 133.428 125.431 152.483 133.124V133.747C133.446 126.029 111.844 121.664 88.9403 121.664C66.0363 121.664 44.4342 126.028 25.397 133.747V133.124C44.4518 125.431 66.0505 121.086 88.9403 121.086Z'
export const LINE_PATH_A =
  'M152.483 150.709C128.691 155.152 106.425 165.423 87.2492 179.794C90.8535 182.82 94.3333 185.991 97.6769 189.298C97.1763 189.5 96.6896 189.703 96.2179 189.907C92.9123 186.733 89.4778 183.693 85.9291 180.793C82.8817 183.124 79.9146 185.559 77.0339 188.092C72.8274 186.577 67.9491 185.122 62.9028 183.777C67.064 180.043 71.3922 176.501 75.8685 173.169C60.5008 162.385 43.3903 154.121 25.397 148.997V146.515C44.0167 151.955 61.6373 160.707 77.3517 172.076C99.5942 155.867 125.391 144.811 152.483 140.964V150.709Z'
export const LINE_PATH_B =
  'M152.483 159.447C139.705 165.826 127.752 173.877 116.95 183.259C113.834 184.066 110.756 184.917 107.834 185.799C121.074 173.415 136.175 163.051 152.483 155.341V159.447Z'
export const PHOTO_MASK =
  'M88.7082 27.3242C111.527 27.3242 133.147 31.1518 152.483 37.9913V125.228C132.709 120.365 111.201 117.697 88.7082 117.697C66.3908 117.697 45.0434 120.324 25.397 125.115V37.827C44.6144 31.0899 66.0723 27.3242 88.7082 27.3242Z'
export const VIGNETTE_PATH =
  'M88.7083 27.3242C111.527 27.3243 133.147 31.1518 152.483 37.9913V125.228C132.709 120.365 111.201 117.697 88.7083 117.697C66.3909 117.697 45.0429 120.324 25.3965 125.115V37.827C44.6139 31.0899 66.0723 27.3242 88.7083 27.3242Z'

const PILLAR_ORDER: TrainCategory[] = [
  'save_return',
  'ground_strokes',
  'net_play',
  'defence_glass',
  'overhead',
]

const ABBR_BY_CATEGORY = Object.fromEntries(TRAIN_CATEGORIES.map((c) => [c.id, c.progressCode])) as Record<
  string,
  string
>

type ApiCategoryRow = { id: string; thisWeek: number; lastWeek: number }

function pillarScorePercent(thisWeekRaw: number): number {
  return Math.round(Math.max(0, Math.min(100, Number(thisWeekRaw) || 0)))
}

function defaultPillarDisplay(): { abbr: string; value: number }[] {
  return PILLAR_ORDER.map((id) => ({ abbr: ABBR_BY_CATEGORY[id] ?? id, value: 0 }))
}

function mapCategoriesToPillars(rows: ApiCategoryRow[]): { abbr: string; value: number }[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  return PILLAR_ORDER.map((id) => {
    const r = byId.get(id)
    return {
      abbr: ABBR_BY_CATEGORY[id] ?? id,
      value: pillarScorePercent(typeof r?.thisWeek === 'number' ? r.thisWeek : 0),
    }
  })
}

type Props = {
  coachName: string
  coachImageUri?: string | null
  width: number
  flagCode?: ShieldFlagCode | null
  ratingUserId?: string
}

/**
 * Gold coach shield for My Students, drawn from the Figma `shield.svg` layers.
 * Photo, name, flag, and pillar scores stay live. The original blue shield is unchanged.
 */
export function PremiumCoachShield({
  coachName,
  coachImageUri,
  width,
  flagCode = DEFAULT_SHIELD_FLAG,
  ratingUserId,
}: Props) {
  const height = Math.round((width * VB_H) / VB_W)
  const nameSize = Math.max(11, Math.min(16, Math.round(width * 0.118)))
  const abbrFs = Math.max(7, Math.min(10, Math.round(width * 0.062)))
  const valFs = Math.max(10, Math.min(14, Math.round(width * 0.09)))
  const captionTop = height * 0.605
  const nameBlock = coachName.trim().length > 0 ? nameSize + 2 : 0
  const scoresBottom = captionTop + nameBlock + 2 + (abbrFs + 1) + 1 + (valFs + 1) + 4
  const flagW = width * 0.084
  const flagH = flagW / (11.5645 / 8.09511)
  const flagTop = Math.min(
    scoresBottom + Math.max(4, height * 0.024),
    height - flagH - height * 0.06
  )
  const photoUri =
    coachImageUri && String(coachImageUri).trim().length > 0
      ? String(coachImageUri).trim()
      : Asset.fromModule(DEFAULT_PROFILE_PHOTO).uri
  const flagSource = shieldFlagSource(flagCode)
  const nameLabel = coachName.trim()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const baseId = `goldBase${uid}`
  const lowerId = `goldLower${uid}`
  const sheenId = `goldSheen${uid}`
  const vignetteId = `goldVignette${uid}`
  const borderId = `goldBorder${uid}`
  const clipId = `goldPhoto${uid}`

  const [pillarScores, setPillarScores] = useState<{ abbr: string; value: number }[] | null>(null)

  const loadPillarScores = useCallback(async () => {
    try {
      const query = ratingUserId ? `?userId=${encodeURIComponent(ratingUserId)}` : ''
      const res = await authClient
        .$fetch<{ categories?: ApiCategoryRow[] }>(`/profile/rating-by-category${query}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        })
        .catch(() => null)
      const body: { categories?: ApiCategoryRow[] } | null = (res as { data?: { categories?: ApiCategoryRow[] } } | null)?.data ?? (res as { categories?: ApiCategoryRow[] } | null)
      if (Array.isArray(body?.categories)) {
        setPillarScores(mapCategoriesToPillars(body.categories))
      } else {
        setPillarScores(defaultPillarDisplay())
      }
    } catch {
      setPillarScores(defaultPillarDisplay())
    }
  }, [ratingUserId])

  useFocusEffect(
    useCallback(() => {
      void loadPillarScores()
    }, [loadPillarScores])
  )

  return (
    <View style={{ width, height }} pointerEvents="none">
      <Svg width={width} height={height} viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`}>
        <Defs>
          <LinearGradient id={baseId} x1="25.3397" y1="29.7329" x2="152.54" y2="79.4568" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFFCF4" />
            <Stop offset="0.192308" stopColor="#FFAE00" />
            <Stop offset="0.432692" stopColor="#FFFDFA" />
            <Stop offset="0.682692" stopColor="#D99400" />
            <Stop offset="1" stopColor="#FFE79A" />
          </LinearGradient>
          <LinearGradient id={lowerId} x1="-20.3371" y1="74.5421" x2="157.455" y2="247.998" gradientUnits="userSpaceOnUse">
            <Stop offset="0.15" stopColor="#FFE1AA" />
            <Stop offset="0.275171" stopColor="#FFFDF4" />
            <Stop offset="0.39613" stopColor="#FFE16B" />
            <Stop offset="0.605769" stopColor="#DB991E" />
            <Stop offset="0.764423" stopColor="#FFD342" />
          </LinearGradient>
          <LinearGradient id={sheenId} x1="88.708" y1="122.532" x2="88.708" y2="182.085" gradientUnits="userSpaceOnUse">
            <Stop offset="0.1" stopColor="#FFE681" />
            <Stop offset="1" stopColor="#FFB42A" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient
            id={vignetteId}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(88.9398 60.6467) rotate(90) scale(105.287 105.287)"
          >
            <Stop offset="0.2" stopColor="#000000" stopOpacity="0" />
            <Stop offset="0.788462" stopColor="#000000" stopOpacity="0.38" />
            <Stop offset="1" stopColor="#0051FF" stopOpacity="0.28" />
          </RadialGradient>
          <LinearGradient id={borderId} x1="6.83774" y1="6.89457" x2="152.72" y2="194.226" gradientUnits="userSpaceOnUse">
            <Stop offset="0.134114" stopColor="#FFFFFF" />
            <Stop offset="0.203974" stopColor="#FFDD57" />
            <Stop offset="0.311679" stopColor="#FFC525" />
            <Stop offset="0.495192" stopColor="#FFFFFF" />
            <Stop offset="0.787403" stopColor="#EBAD00" />
            <Stop offset="0.874515" stopColor="#FFF3E5" />
            <Stop offset="0.926913" stopColor="#FFE6A1" />
          </LinearGradient>
          <ClipPath id={clipId}>
            <Path d={PHOTO_MASK} />
          </ClipPath>
        </Defs>
        <Path d={SHIELD_PATH} fill={`url(#${baseId})`} />
        <Path d={LOWER_PATH} fill={`url(#${lowerId})`} />
        <Path d={SHEEN_PATH} fill={`url(#${sheenId})`} fillOpacity={0.5} />
        <Path d={CURVE_PATH} fill="#FFE478" opacity={0.5} />
        <G opacity={0.3}>
          <Path d={LINE_PATH_A} fill="#FFE343" />
          <Path d={LINE_PATH_B} fill="#FFE343" />
        </G>
        <G clipPath={`url(#${clipId})`}>
          <SvgImage
            href={{ uri: photoUri }}
            x={25.397}
            y={21.2}
            width={127.086}
            height={104.028}
            preserveAspectRatio={coachImageUri ? 'xMidYMid slice' : 'xMidYMid meet'}
          />
        </G>
        <Path d={VIGNETTE_PATH} fill={`url(#${vignetteId})`} />
        <Path d={SHIELD_PATH} fill="none" stroke={`url(#${borderId})`} strokeWidth={1.26984} />
      </Svg>
      <View style={[styles.caption, { top: captionTop }]}>
        {nameLabel.length > 0 ? (
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.name, { fontSize: nameSize, lineHeight: nameSize + 2 }]}>
            {nameLabel}
          </Text>
        ) : null}
        <View style={styles.pillarRow}>
          {(pillarScores ?? defaultPillarDisplay()).map((p) => (
            <View key={p.abbr} style={styles.pillarCol}>
              <Text allowFontScaling={false} style={[styles.pillarAbbr, { fontSize: abbrFs, lineHeight: abbrFs + 1 }]}>
                {p.abbr}
              </Text>
              <Text allowFontScaling={false} style={[styles.pillarValue, { fontSize: valFs, lineHeight: valFs + 1 }]}>
                {pillarScores === null ? '—' : String(p.value)}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.flag, { width: flagW, left: (width - flagW) / 2, top: flagTop }]}>
        <Image source={flagSource} style={styles.flagImage} resizeMode="contain" />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  caption: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    alignItems: 'center',
  },
  name: {
    color: '#191919',
    fontWeight: '700',
    textAlign: 'center',
    width: '100%',
  },
  pillarRow: {
    flexDirection: 'row',
    width: '100%',
    marginTop: 2,
  },
  pillarCol: {
    flex: 1,
    alignItems: 'center',
  },
  pillarAbbr: {
    color: '#2A2A2A',
    fontWeight: '500',
    textAlign: 'center',
  },
  pillarValue: {
    color: '#2A2A2A',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 1,
  },
  flag: {
    position: 'absolute',
    aspectRatio: 11.5645 / 8.09511,
    overflow: 'hidden',
  },
  flagImage: {
    width: '100%',
    height: '100%',
  },
})
