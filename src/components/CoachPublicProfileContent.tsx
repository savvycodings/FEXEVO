import React, { useContext, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
  type ImageSourcePropType,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { UI } from './ui'
import { CoachReviewStarsRow } from './CoachReviewStars'
import { DEFAULT_PROFILE_PICTURE } from '../lib/defaultProfilePicture'
import { TEST_IDS } from '../lib/testIds'
import type { RelationshipStatus } from '../lib/friendsApi'

const ICON_LOCATION = require('../../assets/coachs/create-profile/icon-location.png')
const ICON_ABOUT = require('../../assets/coachs/create-profile/icon-review-basic.png')
const ICON_MEDIA = require('../../assets/coachs/create-profile/icon-photos-videos.png')
const ICON_REVIEW_STAR = require('../../assets/coachs/create-profile/icon-star-hollow-blue.png')
const ICON_FOLLOW = require('../../assets/coachs/icon-follow.png')

const PRO_PILL_COLORS = ['#00BBFF', '#003CFF', '#0022FF'] as const
const PRO_PILL_LOCS = [0.0907, 0.7715, 0.9093] as const
const AVATAR_SIZE = 96
const NEON = ['#00BBFF', '#0022FF'] as const

export type PublicMediaThumb = {
  id: string
  uri: string
  kind: 'video' | 'photo'
  durationSec?: number | null
  /** Optional bundled asset when there is no remote uri (DEV demo thumbs). */
  localSource?: ImageSourcePropType
}

export type PublicReviewPreview = {
  authorName: string
  authorImageUri?: string | null
  whenLabel: string
  body: string
  stars: number
}

export type CoachPublicProfileContentProps = {
  name: string
  roleLabel: string
  location: string | null
  imageUri: string | null
  yearsExp: string
  followerCountLabel: string
  followingCountLabel: string
  ratingLabel: string
  about: string | null
  media: PublicMediaThumb[]
  /** Total review count for the header. */
  reviewCount: number
  averageRating: number | null
  latestReview: PublicReviewPreview | null
  following: boolean
  /** Player profiles use Add friend / Requested / Friends instead of Follow. */
  friendStatus?: RelationshipStatus | null
  /** Hide Follow / Message / Book when the signed-in user is viewing their own profile. */
  hideSocialActions?: boolean
  /**
   * `player` drops PRO pill, ratings, Book, and Reviews; keeps friend action + Message + About + media.
   * First stat label becomes Level (via `yearsExpLabel` override when provided).
   */
  variant?: 'coach' | 'player'
  /** Override the first stats column label (default Years Exp / Level for player). */
  yearsExpLabel?: string
  onFollowPress: () => void
  onMessagePress: () => void
  onBookPress: () => void
  onSeeAllMedia?: () => void
  onSeeAllReviews?: () => void
  onOpenMedia?: (item: PublicMediaThumb) => void
  contentWidth: number
}

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '0:00'
  const total = Math.max(0, Math.round(sec))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Player-facing coach profile body (Figma): hero, actions, about / media / reviews tiles. */
export function CoachPublicProfileContent({
  name,
  roleLabel,
  location,
  imageUri,
  yearsExp,
  followerCountLabel,
  followingCountLabel,
  ratingLabel,
  about,
  media,
  reviewCount,
  averageRating,
  latestReview,
  following,
  friendStatus = null,
  hideSocialActions = false,
  variant = 'coach',
  yearsExpLabel,
  onFollowPress,
  onMessagePress,
  onBookPress,
  onSeeAllMedia,
  onSeeAllReviews,
  onOpenMedia,
  contentWidth,
}: CoachPublicProfileContentProps) {
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const styles = useMemo(() => getStyles(theme), [theme])
  const none = t('coachProfile.noneForNow')
  const isPlayer = variant === 'player'
  const previewMedia = media.slice(0, 3)
  const thumbGap = 8
  /** Tile has 16px padding each side — keep thumbs inside the glowing card. */
  const thumbW = Math.max(72, (contentWidth - 32 - thumbGap * 2) / 3)
  const firstStatLabel =
    yearsExpLabel ?? (isPlayer ? t('inviteExtra.playerLevelStat') : t('coachProfile.yearsExp'))

  return (
    <View style={styles.wrap}>
      <View style={styles.heroRow}>
        <View style={styles.avatarRing}>
          <Image
            source={imageUri ? { uri: imageUri } : DEFAULT_PROFILE_PICTURE}
            style={styles.avatar}
            resizeMode="cover"
          />
        </View>
        <View style={styles.heroText}>
          <View style={styles.nameRow}>
            <Text
              style={[styles.name, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
              numberOfLines={1}
            >
              {name}
            </Text>
            {isPlayer ? null : (
              <View style={styles.proPill} accessibilityLabel="PRO">
                <LinearGradient
                  colors={[...PRO_PILL_COLORS]}
                  locations={[...PRO_PILL_LOCS]}
                  start={{ x: 0.05, y: 0.15 }}
                  end={{ x: 0.95, y: 0.85 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <Text
                  allowFontScaling={false}
                  style={[styles.proPillText, { fontFamily: theme.oswaldMedium }]}
                >
                  PRO
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.role}>{roleLabel}</Text>
          {location ? (
            <View style={styles.locationRow}>
              <Image source={ICON_LOCATION} style={styles.locationIcon} resizeMode="contain" />
              <Text style={styles.locationText} numberOfLines={1}>
                {location}
              </Text>
            </View>
          ) : null}
          {isPlayer ? null : (
            <Pressable
              style={styles.ratingRow}
              onPress={() => onSeeAllReviews?.()}
              disabled={!onSeeAllReviews}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={t('coachProfile.reviewsPageTitle')}
              testID="coach-profile-open-reviews"
            >
              <CoachReviewStarsRow rating={averageRating ?? 0} size={14} gap={3} />
              <Text style={styles.ratingText}>{ratingLabel}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCol}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            style={[styles.statValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
          >
            {yearsExp}
          </Text>
          <Text style={styles.statLabel}>{firstStatLabel}</Text>
        </View>
        {isPlayer ? (
          <View style={styles.statCol}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.statValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
            >
              {followerCountLabel}
            </Text>
            <Text style={styles.statLabel}>{t('friends.friends')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.statCol}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.statValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                testID={TEST_IDS.coachFollowerCount}
              >
                {followerCountLabel}
              </Text>
              <Text style={styles.statLabel}>{t('common.followers')}</Text>
            </View>
            <View style={styles.statCol}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.statValue, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
              >
                {followingCountLabel}
              </Text>
              <Text style={styles.statLabel}>{t('common.following')}</Text>
            </View>
          </>
        )}
      </View>

      {hideSocialActions ? null : (
        <View style={styles.actionsBlock}>
          <View style={styles.actionRow}>
            <Pressable
              onPress={onFollowPress}
              style={[
                styles.halfBtn,
                (isPlayer
                  ? friendStatus === 'friends' || friendStatus === 'outgoing_pending'
                  : following)
                  ? styles.followingBtn
                  : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                isPlayer
                  ? friendStatus === 'friends'
                    ? t('friends.friends')
                    : friendStatus === 'outgoing_pending'
                      ? t('friends.requested')
                      : friendStatus === 'incoming_pending'
                        ? t('friends.accept')
                        : t('friends.addFriend')
                  : following
                    ? t('follow.following')
                    : t('follow.follow')
              }
              accessibilityState={{
                selected: isPlayer ? friendStatus === 'friends' : following,
              }}
              testID={TEST_IDS.coachDetailFollow}
            >
              {(isPlayer
                ? friendStatus === 'friends' || friendStatus === 'outgoing_pending'
                : following) ? (
                <>
                  <Ionicons
                    name={isPlayer && friendStatus === 'outgoing_pending' ? 'time-outline' : 'checkmark'}
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text
                    allowFontScaling={false}
                    style={[styles.followingLabel, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                  >
                    {isPlayer
                      ? friendStatus === 'outgoing_pending'
                        ? t('friends.requested')
                        : t('friends.friends')
                      : t('follow.following')}
                  </Text>
                </>
              ) : (
                <LinearGradient
                  colors={[...NEON]}
                  locations={[...UI.gradientLocations]}
                  start={UI.gradientStart}
                  end={UI.gradientEnd}
                  style={styles.followBtn}
                >
                  {isPlayer ? (
                    <Ionicons name="person-add" size={16} color="#FFFFFF" />
                  ) : (
                    <Image source={ICON_FOLLOW} style={styles.followIcon} resizeMode="contain" />
                  )}
                  <Text
                    allowFontScaling={false}
                    style={[styles.followLabel, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                  >
                    {isPlayer
                      ? friendStatus === 'incoming_pending'
                        ? t('friends.accept')
                        : t('friends.addFriend')
                      : t('follow.follow')}
                  </Text>
                </LinearGradient>
              )}
            </Pressable>

            <Pressable
              onPress={onMessagePress}
              style={[styles.halfBtn, styles.messageBtn]}
              accessibilityRole="button"
              accessibilityLabel={t('coachProfile.message')}
            >
              <Text
                allowFontScaling={false}
                style={[styles.messageLabel, { fontFamily: theme.mediumFont }]}
              >
                {t('coachProfile.message')}
              </Text>
            </Pressable>
          </View>

          {isPlayer ? null : (
            <Pressable
              onPress={onBookPress}
              style={styles.bookBtn}
              accessibilityRole="button"
              accessibilityLabel={t('coachProfile.bookSession')}
            >
              <LinearGradient
                colors={[...NEON]}
                locations={[...UI.gradientLocations]}
                start={UI.gradientStart}
                end={UI.gradientEnd}
                style={styles.bookFill}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.bookLabel, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
                >
                  {t('coachProfile.bookSession')}
                </Text>
              </LinearGradient>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.tile}>
        <View style={styles.tileHead}>
          <Image source={ICON_ABOUT} style={styles.tileIcon} resizeMode="contain" />
          <Text style={styles.tileTitle}>{t('coachProfile.aboutSection')}</Text>
        </View>
        <Text style={about ? styles.tileBody : styles.tileEmpty}>{about?.trim() || none}</Text>
      </View>

      <View style={styles.tile}>
        <View style={styles.tileHead}>
          <Image source={ICON_MEDIA} style={styles.tileIcon} resizeMode="contain" />
          <Text style={[styles.tileTitle, { flex: 1 }]}>{t('coachProfile.photos')}</Text>
          {previewMedia.length > 0 ? (
            <Pressable onPress={onSeeAllMedia} hitSlop={8}>
              <Text style={styles.seeAll}>{t('coachProfile.seeAll')}</Text>
            </Pressable>
          ) : null}
        </View>
        {previewMedia.length > 0 ? (
          <View style={[styles.mediaRow, { gap: thumbGap }]}>
            {previewMedia.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => onOpenMedia?.(item)}
                style={[styles.mediaThumb, { width: thumbW, height: thumbW * 1.25 }]}
              >
                <Image
                  source={item.localSource ?? { uri: item.uri }}
                  style={styles.mediaImage}
                  resizeMode="cover"
                />
                {item.kind === 'video' ? (
                  <>
                    <View style={styles.playBadge}>
                      <Ionicons name="play" size={11} color="#FFFFFF" style={{ marginLeft: 1 }} />
                    </View>
                    <View style={styles.durationPill}>
                      <Text allowFontScaling={false} style={styles.durationText}>
                        {formatDuration(item.durationSec)}
                      </Text>
                    </View>
                  </>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={styles.tileEmpty}>{none}</Text>
        )}
      </View>

      {isPlayer ? null : (
        <View style={styles.tile}>
          <View style={styles.tileHead}>
            <Image source={ICON_REVIEW_STAR} style={styles.tileIcon} resizeMode="contain" />
            <Text style={[styles.tileTitle, { flex: 1 }]}>
              {t('coachProfile.reviewsTitle', { count: reviewCount })}
            </Text>
            {reviewCount > 0 ? (
              <Pressable onPress={onSeeAllReviews} hitSlop={8}>
                <Text style={styles.seeAll}>{t('coachProfile.seeAll')}</Text>
              </Pressable>
            ) : null}
          </View>

          {reviewCount > 0 && averageRating != null ? (
            <View style={styles.reviewRow}>
              <View style={styles.reviewScoreCol}>
                <Text style={[styles.reviewScore, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}>
                  {averageRating.toFixed(1)}
                </Text>
                <CoachReviewStarsRow rating={averageRating} size={12} gap={2} />
              </View>

              <View style={styles.reviewDivider} />

              {latestReview ? (
                <View style={styles.reviewCard}>
                  <View style={styles.reviewAuthorRow}>
                    <View style={styles.reviewAvatarRing}>
                      <Image
                        source={
                          latestReview.authorImageUri
                            ? { uri: latestReview.authorImageUri }
                            : DEFAULT_PROFILE_PICTURE
                        }
                        style={styles.reviewAvatar}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.reviewNameWhen}>
                        <Text style={styles.reviewAuthor} numberOfLines={1}>
                          {latestReview.authorName}
                        </Text>
                        <Text style={styles.reviewWhen}>{latestReview.whenLabel}</Text>
                      </View>
                      <CoachReviewStarsRow rating={latestReview.stars} size={11} gap={2} />
                    </View>
                  </View>
                  <Text style={styles.reviewBody}>{latestReview.body}</Text>
                </View>
              ) : (
                <Text style={[styles.tileEmpty, { flex: 1 }]}>{none}</Text>
              )}
            </View>
          ) : (
            <Text style={styles.tileEmpty}>{none}</Text>
          )}
        </View>
      )}
    </View>
  )
}

function getStyles(theme: {
  regularFont?: string
  mediumFont?: string
  semiBoldFont?: string
  oswaldMedium?: string
}) {
  return StyleSheet.create({
    wrap: { gap: 0 },
    heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginBottom: 18 },
    avatarRing: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      borderWidth: 2,
      borderColor: '#07256D',
      overflow: 'hidden',
      backgroundColor: '#061428',
      boxShadow: '0px 0px 10px 0px #0048FF80',
    },
    avatar: { width: '100%', height: '100%' },
    heroText: { flex: 1, minWidth: 0, gap: 4, paddingTop: 2 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    name: { flexShrink: 1, color: '#FFFFFF', fontSize: 22, lineHeight: 28 },
    proPill: {
      height: 26,
      minWidth: 48,
      paddingHorizontal: 10,
      borderRadius: 999,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0px 0px 16px 0px #35C7FF inset, 0px 0px 15px 0px #0015D4',
    },
    proPillText: { zIndex: 1, color: '#FFFFFF', fontSize: 11, letterSpacing: 1.1 },
    role: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
      lineHeight: 18,
    },
    locationRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    locationIcon: { width: 16, height: 16 },
    locationText: {
      flexShrink: 1,
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
    },
    ratingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 3,
      marginTop: 4,
      paddingVertical: 6,
      minHeight: 32,
    },
    ratingRowCompact: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 },
    ratingText: {
      marginLeft: 6,
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 13,
    },
    statsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 14,
      paddingHorizontal: 4,
    },
    statCol: { flex: 1, alignItems: 'center', gap: 4 },
    statValue: {
      color: '#FFFFFF',
      fontSize: 22,
      lineHeight: 28,
      minHeight: 28,
      textAlign: 'center',
      width: '100%',
    },
    statLabel: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 13,
    },
    actionsBlock: {
      alignSelf: 'stretch',
      gap: 20,
      marginBottom: 4,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 10,
      alignSelf: 'stretch',
    },
    halfBtn: { flex: 1 },
    followBtn: {
      height: 36,
      borderRadius: 20,
      paddingHorizontal: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      boxShadow: '0px 0px 18px 0px #00B8FF66',
    },
    followIcon: { width: 16, height: 16, tintColor: '#FFFFFF' },
    followLabel: { color: '#FFFFFF', fontSize: 14 },
    followingBtn: {
      height: 36,
      borderRadius: 20,
      paddingHorizontal: 20,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#041641',
      boxShadow: '0px 0px 16px 0px #0048FF40 inset',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    followingLabel: { color: '#FFFFFF', fontSize: 14 },
    messageBtn: {
      height: 36,
      borderRadius: 20,
      paddingHorizontal: 20,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#041641',
      boxShadow: '0px 0px 16px 0px #0048FF40 inset',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    messageLabel: { color: '#FFFFFF', fontSize: 14 },
    bookBtn: {
      alignSelf: 'stretch',
      borderRadius: 20,
      overflow: 'hidden',
      boxShadow: '0px 0px 20px 0px #00B8FF66',
    },
    bookFill: {
      height: 38,
      borderRadius: 20,
      paddingHorizontal: 35,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bookLabel: { color: '#FFFFFF', fontSize: 15 },
    tile: {
      marginTop: 14,
      padding: 16,
      gap: 12,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: '#07256D',
      backgroundColor: '#030A17',
      boxShadow: '0px 0px 30px 0px #0048FF80 inset',
      overflow: 'hidden',
    },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    tileIcon: { width: 28, height: 28 },
    tileTitle: {
      color: '#FFFFFF',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 16,
    },
    tileBody: {
      color: '#FFFFFF',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
      lineHeight: 20,
    },
    tileEmpty: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 14,
      lineHeight: 20,
    },
    seeAll: {
      color: '#86A7D2',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 13,
      lineHeight: 13,
      textAlign: 'center',
    },
    mediaRow: { flexDirection: 'row' },
    mediaThumb: {
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: '#041028',
      borderWidth: 1,
      borderColor: '#07256D',
    },
    mediaImage: { width: '100%', height: '100%' },
    playBadge: {
      position: 'absolute',
      left: 8,
      bottom: 8,
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: '#FFFFFF',
      backgroundColor: 'rgba(3,10,23,0.75)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    durationPill: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: 'rgba(3,10,23,0.75)',
    },
    durationText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
    reviewRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
    reviewScoreCol: {
      alignItems: 'center',
      justifyContent: 'flex-start',
      minWidth: 64,
      paddingTop: 0,
      gap: 10,
    },
    reviewScore: { color: '#FFFFFF', fontSize: 40, lineHeight: 44 },
    reviewDivider: {
      width: 2,
      alignSelf: 'stretch',
      backgroundColor: '#006FFF',
      borderRadius: 1,
    },
    reviewCard: { flex: 1, minWidth: 0, gap: 6 },
    reviewAuthorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    reviewAvatarRing: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: '#07256D',
      overflow: 'hidden',
      backgroundColor: '#061428',
      boxShadow: '0px 0px 10px 0px #0048FF80',
    },
    reviewAvatar: {
      width: '100%',
      height: '100%',
    },
    reviewNameWhen: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    reviewAuthor: {
      flexShrink: 1,
      color: '#FFFFFF',
      fontFamily: theme.mediumFont ?? 'System',
      fontSize: 14,
    },
    reviewWhen: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 12,
    },
    reviewBody: {
      color: '#86A7D2',
      fontFamily: theme.regularFont ?? 'System',
      fontSize: 13,
      lineHeight: 18,
    },
  })
}
