import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { PG, glow } from '../screens/progress/progressTheme'
import { type FrameView, useFrameZoomGesture, zoomedImageStyle } from './contactFrameZoom'
import { ZoomChips } from './ContactFrameZoomChips'

/** Frames decoded around the shown one so ‹ › swaps without waiting. */
const PREFETCH_AHEAD = 6
const PREFETCH_BEHIND = 3

type Props = {
  /**
   * Modal: frame to open on (null keeps the viewer closed).
   * Inline Contact step: starting frame (required while shown).
   */
  openIndex: number | null
  contactFrame: number
  firstFrame: number
  lastFrame: number
  /** Width / height of the video picture. */
  aspect: number
  /** Decoded frame URI (from the grid's cache, decoding on demand). */
  getFrame: (index: number) => Promise<string>
  /** Already-decoded frame URI, or null; lets stepping swap instantly. */
  peekFrame?: (index: number) => string | null
  view: FrameView
  onViewChange: (v: FrameView) => void
  onUse: (index: number) => void
  onClose: () => void
  fonts: { regular?: string; medium?: string; semiBold?: string }
  /**
   * `modal` = expand from the Set Clip grid (default).
   * `inline` = Set Clip's Contact step after Next (cropped frame + stepper in-page).
   */
  presentation?: 'modal' | 'inline'
  /**
   * Available height for the inline Contact step (parent scroll viewport).
   * When omitted, falls back to a share of the window height.
   */
  fillHeight?: number
}

/**
 * One contact frame with shared zoom, ‹ › stepping through the trimmed clip, and "Use this
 * frame". Modal expand from the grid, or the inline Contact step after Set Clip's Next.
 */
export function ContactFrameViewer({
  openIndex,
  contactFrame,
  firstFrame,
  lastFrame,
  aspect,
  getFrame,
  peekFrame,
  view,
  onViewChange,
  onUse,
  onClose,
  fonts,
  presentation = 'modal',
  fillHeight,
}: Props) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { width: winW, height: winH } = useWindowDimensions()
  const inline = presentation === 'inline'
  const [index, setIndex] = useState(openIndex ?? contactFrame)
  /** Last decoded frame; stays up while the next one decodes so stepping never blanks. */
  const [shown, setShown] = useState<{ index: number; uri: string } | null>(null)
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 })

  // Padding scales with the screen so phones of different sizes stay evenly spaced.
  const padX = Math.max(16, Math.round(winW * 0.045))
  const sectionGap = Math.max(12, Math.round(winH * 0.018))
  const controlH = Math.max(44, Math.round(winH * 0.055))
  const useBtnH = Math.max(48, Math.round(winH * 0.065))
  // Match ZoomChips row: padding 3+3, chip pad 5+5, 14px text (~18), border 2 ≈ 36.
  const topCtrlH = 36

  const inlineHeight = useMemo(() => {
    if (!inline) return undefined
    if (fillHeight != null && fillHeight > 0) return fillHeight
    // Fallback: window minus safe areas and a flexible bottom-tab band (~9% of height).
    const tabBand = Math.max(64, Math.round(winH * 0.09))
    return Math.max(360, winH - insets.top - insets.bottom - tabBand)
  }, [inline, fillHeight, winH, insets.top, insets.bottom])

  useEffect(() => {
    if (openIndex != null) setIndex(openIndex)
  }, [openIndex])

  useEffect(() => {
    if (!inline && openIndex == null) return
    let cancelled = false
    // Neighbours after the current frame, biased forward since stepping mostly goes ›.
    const ahead: number[] = []
    for (let d = 1; d <= Math.max(PREFETCH_AHEAD, PREFETCH_BEHIND); d++) {
      if (d <= PREFETCH_AHEAD && index + d <= lastFrame) ahead.push(index + d)
      if (d <= PREFETCH_BEHIND && index - d >= firstFrame) ahead.push(index - d)
    }
    void (async () => {
      try {
        const u = await getFrame(index)
        if (!cancelled) setShown({ index, uri: u })
      } catch {
        /* keep the previous image */
      }
      for (const i of ahead) {
        if (cancelled) return
        try {
          await getFrame(i)
        } catch {
          /* prefetch is best-effort */
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [index, openIndex, getFrame, inline, firstFrame, lastFrame])

  const readyUri = peekFrame?.(index) ?? (shown?.index === index ? shown.uri : null)
  const uri = readyUri ?? shown?.uri ?? null
  const decoding = readyUri == null

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setStageSize((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }))
  }

  // Size the picture from the measured stage so it adapts instead of a hard-coded chrome budget.
  const box = useMemo(() => {
    const maxW = stageSize.w > 0 ? stageSize.w : Math.max(0, winW - padX * 2)
    const maxH =
      stageSize.h > 0
        ? stageSize.h
        : Math.max(160, winH - insets.top - insets.bottom - Math.round(winH * 0.28))
    if (maxW <= 0 || maxH <= 0 || aspect <= 0) return { w: 0, h: 0 }
    const byWidth = { w: maxW, h: maxW / aspect }
    if (byWidth.h <= maxH) return byWidth
    return { w: maxH * aspect, h: maxH }
  }, [stageSize, winW, winH, padX, aspect, insets.top, insets.bottom])

  const gesture = useFrameZoomGesture({
    view,
    onViewChange,
    width: Math.max(1, box.w),
    height: Math.max(1, box.h),
  })

  const offset = index - contactFrame
  const label = offset === 0 ? t('technique.contactLabel') : offset > 0 ? `+${offset}` : `${offset}`

  const body = (
    <GestureHandlerRootView
      style={[
        styles.root,
        inline && styles.rootInline,
        inline && inlineHeight != null ? { height: inlineHeight } : null,
        { paddingHorizontal: padX, gap: sectionGap },
      ]}
      testID="contact-frame-viewer"
    >
      <View style={[styles.top, !inline && { paddingTop: insets.top + sectionGap }]}>
        <View style={[styles.badge, { height: topCtrlH, paddingHorizontal: 12 }]}>
          <Text allowFontScaling={false} style={[styles.badgeText, { fontFamily: fonts.medium }]}>
            {label}
          </Text>
        </View>
        <ZoomChips view={view} onViewChange={onViewChange} font={fonts.medium} testIDPrefix="contact-frame-viewer-zoom" />
        <TouchableOpacity
          onPress={onClose}
          style={[styles.iconBtn, { width: topCtrlH, height: topCtrlH, borderRadius: topCtrlH / 2 }]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={t('technique.setClipScreen.closeViewer')}
          testID="contact-frame-viewer-close"
        >
          <Ionicons name="close" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <View style={styles.stage} onLayout={onStageLayout}>
        {box.w > 0 ? (
          <GestureDetector gesture={gesture}>
            <View style={[styles.picture, { width: box.w, height: box.h }]}>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={zoomedImageStyle(view, box.w, box.h)}
                  resizeMode="stretch"
                  fadeDuration={0}
                />
              ) : null}
              {decoding ? (
                <View style={[StyleSheet.absoluteFill, styles.decoding, uri ? styles.decodingOver : null]}>
                  <ActivityIndicator color={PG.labelBlue} />
                </View>
              ) : null}
            </View>
          </GestureDetector>
        ) : (
          <ActivityIndicator color={PG.labelBlue} />
        )}
      </View>

      <View
        style={[
          styles.bottom,
          {
            gap: sectionGap,
            paddingBottom: inline ? sectionGap : insets.bottom + sectionGap,
          },
        ]}
      >
        <View style={styles.stepRow}>
          <TouchableOpacity
            style={[
              styles.stepBtn,
              { width: controlH, height: controlH, borderRadius: controlH / 2 },
              index <= firstFrame && styles.disabled,
            ]}
            onPress={() => setIndex((i) => Math.max(firstFrame, i - 1))}
            disabled={index <= firstFrame}
            accessibilityRole="button"
            accessibilityLabel={t('technique.setClipScreen.previousFrame')}
            testID="contact-frame-viewer-prev"
          >
            <Ionicons name="chevron-back" size={Math.round(controlH * 0.5)} color={PG.labelBlue} />
          </TouchableOpacity>
          <Text allowFontScaling={false} style={[styles.frameText, { fontFamily: fonts.regular }]}>
            {t('technique.setClipScreen.frameN', { n: index })}
          </Text>
          <TouchableOpacity
            style={[
              styles.stepBtn,
              { width: controlH, height: controlH, borderRadius: controlH / 2 },
              index >= lastFrame && styles.disabled,
            ]}
            onPress={() => setIndex((i) => Math.min(lastFrame, i + 1))}
            disabled={index >= lastFrame}
            accessibilityRole="button"
            accessibilityLabel={t('technique.setClipScreen.nextFrame')}
            testID="contact-frame-viewer-next"
          >
            <Ionicons name="chevron-forward" size={Math.round(controlH * 0.5)} color={PG.labelBlue} />
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onUse(index)}
          accessibilityRole="button"
          testID="contact-frame-viewer-use"
          style={[styles.useWrap, glow(14, 0.6)]}
        >
          <LinearGradient
            colors={['#5BB8FF', '#2C6BFF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.useBtn, { height: useBtnH }]}
          >
            <Text allowFontScaling={false} style={[styles.useText, { fontFamily: fonts.semiBold }]}>
              {t('technique.setClipScreen.useFrame')}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </GestureHandlerRootView>
  )

  if (inline) {
    if (openIndex == null) return null
    return body
  }

  return (
    <Modal visible={openIndex != null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {body}
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#020814', justifyContent: 'space-between' },
  rootInline: { alignSelf: 'stretch', borderRadius: 20, overflow: 'hidden', marginTop: 0 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexShrink: 0,
  },
  badge: {
    borderRadius: 10,
    backgroundColor: '#2A88F4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 14, color: '#FFFFFF' },
  iconBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  stage: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 0,
  },
  picture: {
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: '#0A1E5C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  decoding: { alignItems: 'center', justifyContent: 'center' },
  decodingOver: { backgroundColor: 'rgba(2,8,20,0.35)' },
  bottom: { flexShrink: 0 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A1E5C',
    borderWidth: 1.5,
    borderColor: PG.border,
  },
  disabled: { opacity: 0.35 },
  frameText: { fontSize: 14, color: PG.muted, flex: 1, textAlign: 'center' },
  useWrap: { borderRadius: 16 },
  useBtn: { borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  useText: { fontSize: 17, color: '#FFFFFF' },
})
