import { useCallback, useEffect, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
  TouchableOpacity,
  Alert,
  type LayoutChangeEvent,
} from 'react-native'
import { PrimaryFill, UI } from '../../components/ui'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useSharedValue, useAnimatedStyle, withSpring, runOnJS } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'
import { DEFAULT_PROFILE_PICTURE } from '../../lib/defaultProfilePicture'
import type { MyCoachStudent } from './types'
import { MyCoachScoreRing } from './ScoreRing'

const SWIPE_MSG_SVG = require('../../../assets/mystudents/message.svg')
const SWIPE_VIDEO_SVG = require('../../../assets/mystudents/videocall.svg')
const SWIPE_PIN_SVG = require('../../../assets/mystudents/pin.svg')
const SWIPE_REMOVE_SVG = require('../../../assets/mystudents/remove.svg')
const STUDENT_PIN_ICON = require('../../../assets/mystudents/pinicon.svg')
const NEWVIDEO_SVG = require('../../../assets/mystudents/newvideo.svg')
const STUDENT_MESSAGE_ICON = require('../../../assets/mystudents/student-message.svg')
const SWIPE_ACTION_ICON_SIZE = 36
const NEWVIDEO_ROW_ICON = 12
const BADGE_ICON = 13
/** Single badge row under location — fixed height so all cards match. */
const BADGE_ROW_SLOT_HEIGHT = 18
const BADGE_ROW_SLOT_MARGIN_TOP = 6

const SPRING_CFG = { damping: 22, stiffness: 220, mass: 0.8 } as const
const ACTION_BTN_WIDTH = 72
const ACTION_COUNT = 4
const ACTIONS_WIDTH = ACTION_BTN_WIDTH * ACTION_COUNT
const BAR_EDGE_WIDTH = 5
const BAR_EDGE_HEIGHT = 36
const BAR_EDGE_CENTER_OFFSET = BAR_EDGE_HEIGHT / 2
const STUDENT_AVATAR_SIZE = 56
const STUDENT_AVATAR_RING = 2
const STUDENT_TILE_HEIGHT = 90

type ThemeFonts = {
  semiBoldFont: string
  regularFont: string
}

function SwipeActionCell({
  iconModule,
  label,
  onPress,
  regularFont,
}: {
  iconModule: number
  label: string
  onPress: () => void
  regularFont: string
}) {
  return (
    <Pressable style={styles.actionBtn} android_ripple={{ color: 'rgba(255,255,255,0.2)' }} onPress={onPress}>
      <View style={styles.actionBtnInner}>
        <LocalSvgAsset assetModule={iconModule} width={SWIPE_ACTION_ICON_SIZE} height={SWIPE_ACTION_ICON_SIZE} />
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[styles.actionLabel, { fontFamily: regularFont }]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  )
}

export function MyCoachSwipeableStudentCard({
  student,
  openId,
  onOpen,
  fonts,
  onOpenCoachReview,
  onOpenChat,
  onOpenProfile,
  onTogglePin,
  onRemove,
  viewerIsCoach,
  onMakeCoach,
}: {
  student: MyCoachStudent
  openId: string | null
  onOpen: (id: string | null) => void
  fonts: ThemeFonts
  /** When student has a pending coach video review, tap strip opens the editor. */
  onOpenCoachReview?: (reviewId: string) => void
  /** Swipe “Message” — private coach ↔ student thread. */
  onOpenChat?: (student: MyCoachStudent) => void
  /** Tap avatar or name — student profile page. */
  onOpenProfile?: (student: MyCoachStudent) => void
  /** Swipe pin / unpin — toggles roster pin and card badge. */
  onTogglePin?: (student: MyCoachStudent) => void
  /** Swipe “Remove” — asks the parent to confirm, then drop this student. */
  onRemove?: (student: MyCoachStudent) => void
  viewerIsCoach?: boolean
  onMakeCoach?: (studentUserId: string) => void
}) {
  const { t } = useTranslation()
  const translateX = useSharedValue(0)
  const startX = useSharedValue(0)
  const cardWidthSV = useSharedValue(0)
  const [cardWidth, setCardWidth] = useState(0)
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    setAvatarFailed(false)
  }, [student.avatar])

  const isOpen = openId === student.id
  const threshold = Math.max(48, cardWidth * 0.35)

  useEffect(() => {
    if (!isOpen) {
      translateX.value = withSpring(0, SPRING_CFG)
    }
  }, [isOpen, translateX])

  const close = useCallback(() => onOpen(null), [onOpen])
  const open = useCallback(() => onOpen(student.id), [onOpen, student.id])

  const onSwipeAction = useCallback(
    (label: string) => {
      close()
      Alert.alert(label, `Action for ${student.name} — connect calls / pins here.`)
    },
    [close, student.name]
  )

  const onMessagePress = useCallback(() => {
    close()
    onOpenChat?.(student)
  }, [close, onOpenChat, student])

  const onProfilePress = useCallback(() => {
    close()
    onOpenProfile?.(student)
  }, [close, onOpenProfile, student])

  const onPinPress = useCallback(() => {
    close()
    onTogglePin?.(student)
  }, [close, onTogglePin, student])

  const onRemovePress = useCallback(() => {
    close()
    onRemove?.(student)
  }, [close, onRemove, student])

  const isPinned = student.pinned === true

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-10, 10])
    .onStart(() => {
      startX.value = translateX.value
    })
    .onUpdate((e) => {
      const next = startX.value + e.translationX
      translateX.value = Math.min(0, Math.max(-ACTIONS_WIDTH, next))
    })
    .onEnd((e) => {
      const shouldOpen = translateX.value < -threshold || e.velocityX < -500
      if (shouldOpen) {
        translateX.value = withSpring(-ACTIONS_WIDTH, SPRING_CFG)
        runOnJS(open)()
      } else {
        translateX.value = withSpring(0, SPRING_CFG)
        runOnJS(close)()
      }
    })

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }))

  const actionsRowStyle = useAnimatedStyle(() => {
    const swipeT = Math.min(1, Math.max(0, -translateX.value) / ACTIONS_WIDTH)
    return {
      backgroundColor: swipeT > 0 ? '#E94560' : '#001435',
    }
  })

  const pinkLeftBarStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    left: cardWidthSV.value + translateX.value,
    top: '50%' as const,
    height: BAR_EDGE_HEIGHT,
    marginTop: -BAR_EDGE_CENTER_OFFSET,
    width: BAR_EDGE_WIDTH,
  }))

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width
    setCardWidth(w)
    cardWidthSV.value = w
  }

  const pendingReviewId = student.pendingCoachReviewId ?? null
  const hasNewVideo = student.notiRow !== 'none'
  const hasUnreadMessage = student.hasUnreadMessage === true
  const showBadgeRow = isPinned || hasUnreadMessage || hasNewVideo
  const avatarSource = avatarFailed ? DEFAULT_PROFILE_PICTURE : student.avatar

  return (
    <View style={styles.swipeOuter} onLayout={handleLayout}>
      <Animated.View style={[styles.actionsRow, actionsRowStyle]}>
        <Animated.View style={pinkLeftBarStyle} pointerEvents="none">
          <View style={styles.pinkBarEdge} />
        </Animated.View>
        <View style={[styles.actionsStrip, { width: ACTIONS_WIDTH }]}>
          <SwipeActionCell
            iconModule={SWIPE_MSG_SVG}
            label={t('myCoach.swipeMessage')}
            onPress={onOpenChat ? onMessagePress : () => onSwipeAction('Message')}
            regularFont={fonts.regularFont}
          />
          <SwipeActionCell
            iconModule={SWIPE_VIDEO_SVG}
            label={t('myCoach.swipeVideoCall')}
            onPress={() => onSwipeAction('Video call')}
            regularFont={fonts.regularFont}
          />
          <SwipeActionCell
            iconModule={SWIPE_PIN_SVG}
            label={isPinned ? t('myCoach.unpin') : t('myCoach.pin')}
            onPress={onTogglePin ? onPinPress : () => onSwipeAction('Pin')}
            regularFont={fonts.regularFont}
          />
          <SwipeActionCell
            iconModule={SWIPE_REMOVE_SVG}
            label={t('myCoach.swipeRemove')}
            onPress={onRemove ? onRemovePress : () => onSwipeAction('Remove')}
            regularFont={fonts.regularFont}
          />
        </View>
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.studentCard, cardAnimStyle]}>
          <Pressable onPress={onOpenProfile ? onProfilePress : undefined} accessibilityRole="button">
            <View style={styles.studentAvatarRing}>
              <Image
                source={avatarSource}
                style={styles.studentAvatar}
                resizeMode="cover"
                onError={() => setAvatarFailed(true)}
              />
            </View>
          </Pressable>
          <View style={styles.studentInfo}>
            <Pressable onPress={onOpenProfile ? onProfilePress : undefined} accessibilityRole="button">
              <Text allowFontScaling={false} style={[styles.studentName, { fontFamily: fonts.semiBoldFont }]}>
                {student.name}
              </Text>
            </Pressable>
            <Text allowFontScaling={false} style={[styles.studentLocation, { fontFamily: fonts.regularFont }]}>
              {student.location}
            </Text>
            <View style={styles.studentBadgeSlot}>
              {showBadgeRow ? (
                <View style={styles.studentBadgeRow}>
                  {isPinned ? (
                    <LocalSvgAsset assetModule={STUDENT_PIN_ICON} width={BADGE_ICON} height={BADGE_ICON} />
                  ) : null}
                  {hasUnreadMessage ? (
                    <View style={styles.studentMessageBadge}>
                      <LocalSvgAsset
                        assetModule={STUDENT_MESSAGE_ICON}
                        width={BADGE_ICON}
                        height={BADGE_ICON}
                      />
                      <View style={styles.studentMessageDot} />
                    </View>
                  ) : null}
                  {hasNewVideo ? (
                    <Pressable
                      style={styles.studentNewVideoGroup}
                      onPress={
                        pendingReviewId && onOpenCoachReview
                          ? () => onOpenCoachReview(pendingReviewId)
                          : undefined
                      }
                      disabled={!pendingReviewId || !onOpenCoachReview}
                      accessibilityRole={pendingReviewId && onOpenCoachReview ? 'button' : undefined}
                      accessibilityLabel={t('myCoach.newVideo')}
                    >
                      <LocalSvgAsset
                        assetModule={NEWVIDEO_SVG}
                        width={NEWVIDEO_ROW_ICON}
                        height={NEWVIDEO_ROW_ICON}
                      />
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={[styles.studentVideo, { fontFamily: fonts.regularFont }]}
                      >
                        {t('myCoach.newVideo')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
            {viewerIsCoach && onMakeCoach && student.coachStudentRole !== 'coach' ? (
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => onMakeCoach(student.id)}
                style={styles.makeCoachOuter}
                accessibilityLabel="Make this person a coach"
              >
                <View style={styles.makeCoachInner}>
                  <PrimaryFill radius={12} />
                  <Text allowFontScaling={false} style={[styles.makeCoachText, { fontFamily: fonts.semiBoldFont }]}>
                    Make coach
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={styles.studentTrailing}>
            <MyCoachScoreRing
              actualScore={student.actualScore}
              lastScore={student.lastScore}
              semiBoldFont={fonts.semiBoldFont}
              size={52}
            />
            <View style={styles.studentBarRightEdge} pointerEvents="none">
              <View style={styles.blueBarEdge} />
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  swipeOuter: {
    marginBottom: 12,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  actionsRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
    backgroundColor: '#E94560',
  },
  actionsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E94560',
  },
  actionBtn: {
    width: ACTION_BTN_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    backgroundColor: 'transparent',
  },
  actionBtnInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    lineHeight: 12,
    marginTop: 4,
    textAlign: 'center',
    maxWidth: ACTION_BTN_WIDTH - 8,
    includeFontPadding: false,
  },
  pinkBarEdge: {
    width: '100%',
    height: '100%',
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    backgroundColor: '#F472B6',
  },
  blueBarEdge: {
    width: '100%',
    height: '100%',
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#0048FF',
  },
  studentTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 4,
    marginRight: -4,
  },
  studentBarRightEdge: {
    height: BAR_EDGE_HEIGHT,
    width: BAR_EDGE_WIDTH,
    zIndex: 10,
    elevation: 4,
  },
  makeCoachOuter: {
    marginTop: 10,
    alignSelf: 'flex-start',
    borderRadius: 12,
    overflow: 'hidden',
  },
  makeCoachInner: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  makeCoachText: {
    color: UI.btnPrimaryText,
    fontSize: 11,
    letterSpacing: 0.2,
  },
  studentCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#001435',
    borderWidth: 2,
    borderColor: '#062C7B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: STUDENT_TILE_HEIGHT,
    boxShadow: '0px 0px 20px 0px #0048FF80 inset',
  },
  studentAvatarRing: {
    width: STUDENT_AVATAR_SIZE + STUDENT_AVATAR_RING * 2,
    height: STUDENT_AVATAR_SIZE + STUDENT_AVATAR_RING * 2,
    borderRadius: (STUDENT_AVATAR_SIZE + STUDENT_AVATAR_RING * 2) / 2,
    borderWidth: STUDENT_AVATAR_RING,
    borderColor: '#00BBFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  studentAvatar: {
    width: STUDENT_AVATAR_SIZE,
    height: STUDENT_AVATAR_SIZE,
    borderRadius: STUDENT_AVATAR_SIZE / 2,
    overflow: 'hidden',
  },
  studentInfo: {
    flex: 1,
    minWidth: 0,
  },
  studentName: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  studentLocation: {
    color: '#8FA6CC',
    fontSize: 12,
    marginTop: 1,
  },
  studentBadgeSlot: {
    height: BADGE_ROW_SLOT_HEIGHT,
    marginTop: BADGE_ROW_SLOT_MARGIN_TOP,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  studentBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 6,
    minWidth: 0,
  },
  studentNewVideoGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
    minWidth: 0,
  },
  studentVideo: {
    color: '#C5D4EE',
    fontSize: 12,
    flexShrink: 1,
  },
  studentMessageBadge: {
    width: BADGE_ICON + 2,
    height: BADGE_ICON + 2,
    justifyContent: 'center',
  },
  studentMessageDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E60017',
  },
})
