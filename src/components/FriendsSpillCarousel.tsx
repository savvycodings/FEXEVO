import React, { useContext } from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { profileImageSource } from '../lib/defaultProfilePicture'
import type { Friend } from '../lib/friendsApi'
import { UI } from './ui'
import { PG } from '../screens/progress/progressTheme'

const AVATAR = 56
const RING = 3
const SPILL_MAX = 3

type Props = {
  friends: Friend[]
  onPressFriend: (friend: Friend) => void
  onPressDiscover: () => void
  myScore?: number | null
}

/**
 * Horizontal “Friends spill” — up to 3 avatar circles + a plus tile that opens Discover.
 * Blue card fill stays; avatars sit in a row under the Friends / You header.
 */
export function FriendsSpillCarousel({ friends, onPressFriend, onPressDiscover, myScore }: Props) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const shown = friends.slice(0, SPILL_MAX)

  const scoreLabel =
    myScore != null && Number.isFinite(myScore) ? String(Math.round(myScore)) : null

  return (
    // Outer shell holds the soft halo; inner keeps inset glow + clip.
    // Putting both boxShadows on one rounded view bleeds bright blue pips at the corners on iOS.
    <View style={styles.glowShell} testID="friends-spill">
      {/*
        The rounded clip is a plain View; the gradient is a square child inside it. On iOS a
        LinearGradient that is itself rounded + overflow:hidden + inset-shadowed does not clip its
        gradient layer, so the light top corners showed through as sharp squares.
      */}
      <View style={styles.wrap}>
        <LinearGradient
          colors={[PG.cardTop, PG.cardBottom]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.insetGlow} pointerEvents="none" />
        <View style={styles.header}>
          <Text allowFontScaling={false} style={[styles.title, { fontFamily: theme.semiBoldFont }]}>
            {t('inviteExtra.friendsSpillTitle')}
          </Text>
          {scoreLabel ? (
            <View style={styles.youPill}>
              <Text allowFontScaling={false} style={[styles.youLabel, { fontFamily: theme.mediumFont }]}>
                {t('inviteExtra.friendsSpillYou')}
              </Text>
              <View style={styles.scoreChip}>
                <Text allowFontScaling={false} style={[styles.scoreText, { fontFamily: theme.semiBoldFont }]}>
                  {scoreLabel}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
        <View style={styles.row}>
          {shown.map((f) => (
            <TouchableOpacity
              key={f.id}
              style={styles.item}
              onPress={() => onPressFriend(f)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={f.name}
            >
              <View style={styles.avatarRing}>
                <Image source={profileImageSource(f.imageUri)} style={styles.avatar} />
              </View>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.item}
            onPress={onPressDiscover}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t('inviteExtra.friendsSpillDiscover')}
            testID="friends-spill-discover"
          >
            <View style={[styles.avatarRing, styles.plusRing]}>
              <Ionicons name="add" size={28} color={UI.accent} />
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  glowShell: {
    marginTop: 14,
    borderRadius: UI.radiusCard,
    // Opaque fill so Android boxShadow follows the rounded card, not a transparent rectangle.
    backgroundColor: PG.cardTop,
    overflow: 'visible',
    // Outer halo only — must not share a view with overflow:'hidden' / inset glow.
    boxShadow: '0px 0px 20px 0px #0048FF33',
  },
  wrap: {
    borderRadius: UI.radiusCard,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    paddingTop: 12,
    paddingBottom: 14,
    // Opaque base + clip: nothing inside can paint outside the rounded corners.
    backgroundColor: PG.cardTop,
    overflow: 'hidden',
  },
  /** Inset glow (CARD_GLOW's inner half) on its own layer, above the gradient, below the content. */
  insetGlow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: UI.radiusCard,
    boxShadow: '0px 0px 30px 0px #0048FF80 inset',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 12,
    gap: 8,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  youPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  youLabel: {
    color: UI.textMuted,
    fontSize: 12,
  },
  scoreChip: {
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 187, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(0, 187, 255, 0.55)',
  },
  scoreText: {
    color: UI.accent,
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: 8,
  },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    width: AVATAR + RING * 2,
    height: AVATAR + RING * 2,
    borderRadius: (AVATAR + RING * 2) / 2,
    borderWidth: RING,
    borderColor: 'rgba(0, 187, 255, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PG.cardTop,
  },
  plusRing: {
    borderStyle: 'dashed',
    borderColor: 'rgba(0, 187, 255, 0.85)',
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
  },
})
