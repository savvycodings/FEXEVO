import { useContext, useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { getThumbnailAsync } from 'expo-video-thumbnails'
import { ThemeContext } from '../../context'
import { PrimaryFill, UI } from '../../components/ui'
import { LocalSvgAsset, prefetchSvgAssets } from '../../components/LocalSvgAsset'
import { MockDrillPlayer } from './MockDrillPlayer'
import { getDrillMediaPack, type DrillMediaPack, type DrillStepMedia } from './drillMedia'

const RACKET_SVG = require('../../../assets/drillspage/tennisracket.svg')
const STEPS_SVG = require('../../../assets/drillspage/steps.svg')
const DURATION_SVG = require('../../../assets/drillspage/duration.svg')
const PARTNER_SVG = require('../../../assets/drillspage/partner.svg')
const FOCUS_SVG = require('../../../assets/drillspage/yourfocus.svg')
/** Fallback only when a step has no clip yet. */
const STEP_THUMB_FALLBACK = require('../../../assets/drillspage/overheadpositining.png')
/** Grab a frame ~1s in so we skip black/fade-in opens. */
const STEP_THUMB_TIME_MS = 1000

prefetchSvgAssets([RACKET_SVG, STEPS_SVG, DURATION_SVG, PARTNER_SVG, FOCUS_SVG])

const RACKET = 64
const FOCUS_GOLD = '#FFBB00'
const FOCUS_BORDER = '#FFBB0080'
const FOCUS_DISC = '#FFBB0026'
/** Per-digit optical nudge in the small overview circles (x right, y down). Narrow glyphs need a left nudge. */
const STEP_NUM_NUDGE: Record<number, { x: number; y: number }> = {
  1: { x: -1, y: -1.5 },
  2: { x: 0, y: -1.5 },
  3: { x: 0, y: -1.5 },
  4: { x: 0, y: -1.5 },
}

type Props = {
  onClose: () => void
  /** Opens the step walkthrough (Figma “Next”). */
  onNext?: () => void
  /** Suggested-drills card id (bandeja-practice, flat-smash-practice, …). */
  drillId?: string
  /** When set (e.g. local-catalogue synthetic pack), preferred over id lookup. */
  mediaPack?: DrillMediaPack | null
  shotLabel?: string
  subtitle?: string
}

/** Still from that step’s video (or a coming-soon tile when the clip is missing). */
function StepVideoThumb({
  videoUri,
  fontFamily,
}: {
  videoUri: string | null
  fontFamily: string
}) {
  const [uri, setUri] = useState<string | null>(null)
  useEffect(() => {
    if (!videoUri) {
      setUri(null)
      return
    }
    let cancelled = false
    setUri(null)
    getThumbnailAsync(videoUri, { time: STEP_THUMB_TIME_MS, quality: 0.65 })
      .then(({ uri: next }) => {
        if (!cancelled) setUri(next)
      })
      .catch(() => {
        if (!cancelled) setUri(null)
      })
    return () => {
      cancelled = true
    }
  }, [videoUri])
  if (!videoUri) {
    return (
      <View style={[styles.stepThumb, styles.stepThumbSoon]}>
        <Text allowFontScaling={false} style={[styles.stepThumbSoonText, { fontFamily }]}>
          Coming soon
        </Text>
      </View>
    )
  }
  return (
    <View style={styles.stepThumb}>
      <Image
        source={uri ? { uri } : STEP_THUMB_FALLBACK}
        style={styles.stepThumbImage}
        resizeMode="cover"
      />
    </View>
  )
}

/**
 * Figma drill overview: hero, video chrome, stats, progression, focus, CTAs.
 * Opened from SuggestedDrillsPage when a selected card is tapped again.
 */
export function DrillOverviewPage({
  onClose,
  onNext,
  drillId,
  mediaPack,
  shotLabel,
  subtitle,
}: Props) {
  const { theme } = useContext(ThemeContext)
  const font = theme.regularFont
  const fontSemi = theme.semiBoldFont ?? theme.regularFont
  const fontMed = theme.mediumFont ?? theme.regularFont
  const pack = mediaPack ?? getDrillMediaPack(drillId)
  const steps: DrillStepMedia[] = pack.steps
  const heroShot = shotLabel ?? pack.shotLabel
  const heroSubtitle = subtitle ?? pack.subtitle
  // Prefer the first available clip (e.g. serve only has final progression today).
  const overviewUri = steps.find((s) => s.videoUri)?.videoUri ?? null

  return (
    <View style={[styles.shell, { backgroundColor: UI.pageBg }]} testID="drill-overview">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={12}
          onPress={onClose}
          style={styles.back}
          testID="drill-overview-back"
        >
          <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
        </Pressable>

        <View style={styles.heroRow}>
          <View style={styles.racketBadge}>
            <LocalSvgAsset assetModule={RACKET_SVG} width={32} height={32} />
          </View>
          <View style={styles.heroCopy}>
            <Text allowFontScaling={false} style={[styles.heroTitle, { fontFamily: fontSemi }]}>
              {heroShot}
            </Text>
            {heroSubtitle.trim() ? (
              <Text allowFontScaling={false} style={[styles.heroSubtitle, { fontFamily: font }]}>
                {heroSubtitle}
              </Text>
            ) : null}
          </View>
        </View>

        <MockDrillPlayer
          fontFamily={font}
          uri={overviewUri}
          testID="drill-overview-player"
        />

        <View style={styles.statRow}>
          <View style={styles.statChip}>
            <View style={styles.statInner}>
              <LocalSvgAsset assetModule={STEPS_SVG} width={26} height={26} />
              <Text allowFontScaling={false} style={[styles.statText, { fontFamily: font }]}>
                {steps.length} Steps
              </Text>
            </View>
          </View>
          <View style={styles.statChip}>
            <View style={styles.statInner}>
              <LocalSvgAsset assetModule={DURATION_SVG} width={26} height={26} />
              <View style={styles.statStack}>
                <Text allowFontScaling={false} style={[styles.statText, { fontFamily: font }]}>
                  Duration
                </Text>
                <Text allowFontScaling={false} style={[styles.statAccent, { fontFamily: fontSemi }]}>
                  8 min
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.statChip}>
            <View style={styles.statInnerFill}>
              <LocalSvgAsset assetModule={PARTNER_SVG} width={26} height={26} />
              <Text
                allowFontScaling={false}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[styles.statPartnerText, { fontFamily: font }]}
              >
                {'Partner or ball\nmachine'}
              </Text>
            </View>
          </View>
        </View>

        <Text allowFontScaling={false} style={[styles.sectionTitle, { fontFamily: fontSemi }]}>
          Drill Progression
        </Text>

        <View style={styles.stepList}>
          {steps.map((step, i) => (
            <Pressable
              key={step.title}
              accessibilityRole="button"
              accessibilityLabel={`Step ${i + 1}: ${step.title}`}
              style={styles.stepCard}
              testID={`drill-overview-step-${i + 1}`}
            >
              <View style={styles.stepNum}>
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.stepNumText,
                    { fontFamily: fontSemi },
                    STEP_NUM_NUDGE[i + 1]
                      ? {
                          transform: [
                            { translateX: STEP_NUM_NUDGE[i + 1]!.x },
                            { translateY: STEP_NUM_NUDGE[i + 1]!.y },
                          ],
                        }
                      : null,
                  ]}
                >
                  {i + 1}
                </Text>
              </View>
              <View style={styles.stepCopy}>
                <Text
                  allowFontScaling={false}
                  numberOfLines={2}
                  style={[styles.stepTitle, { fontFamily: fontMed }]}
                >
                  {step.title}
                </Text>
              </View>
              <StepVideoThumb videoUri={step.videoUri} fontFamily={font} />
            </Pressable>
          ))}
        </View>

        <View style={styles.focusBox}>
          <View style={styles.focusIconDisc}>
            <LocalSvgAsset assetModule={FOCUS_SVG} width={34} height={34} />
          </View>
          <View style={styles.focusCopy}>
            <Text allowFontScaling={false} style={[styles.focusLabel, { fontFamily: fontSemi }]}>
              Your focus
            </Text>
            <Text allowFontScaling={false} style={[styles.focusBody, { fontFamily: font }]}>
              {`Improve your contact position and movement for a more consistent ${heroShot.toLowerCase()}`}
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start Full Drill"
            style={styles.startBtn}
            onPress={onNext}
            testID="drill-overview-start"
          >
            <PrimaryFill radius={UI.radiusPill} />
            <View style={styles.startCluster}>
              <View style={styles.playBadge}>
                <Ionicons name="play" size={16} color="#FFFFFF" style={styles.playIcon} />
              </View>
              <Text allowFontScaling={false} style={[styles.startLabel, { fontFamily: fontSemi }]}>
                Start Full Drill
              </Text>
              <Ionicons name="arrow-forward" size={22} color={UI.btnPrimaryText} />
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            style={styles.nextBtn}
            onPress={onNext}
            testID="drill-overview-next"
          >
            <Text allowFontScaling={false} style={[styles.nextLabel, { fontFamily: fontMed }]}>
              Next
            </Text>
            <Ionicons name="arrow-forward" size={20} color="#86A7D2" />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  back: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingRight: 8,
    marginBottom: 8,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  racketBadge: {
    width: RACKET,
    height: RACKET,
    borderRadius: RACKET / 2,
    backgroundColor: '#07256D',
    borderWidth: 2.5,
    borderColor: '#00B8FF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 0px 20px 0px #0048FF inset, 0px 0px 20px 0px #0048FF',
  },
  heroCopy: { flex: 1, gap: 4, paddingRight: 4 },
  heroTitle: { color: UI.text, fontSize: 28, lineHeight: 32 },
  heroSubtitle: { color: '#86A7D2', fontSize: 13, lineHeight: 18 },

  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 22,
  },
  /**
   * Three equal boxes. Content cluster is centered in the chip (not left-pinned).
   */
  statChip: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#0048FF',
    backgroundColor: '#041641',
  },
  /** Icon + text as one centered group (steps / duration). */
  statInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  /** Partner: use full chip width, still vertically centered. */
  statInnerFill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    paddingHorizontal: 2,
  },
  statStack: {
    justifyContent: 'center',
    gap: 0,
  },
  statText: { color: UI.text, fontSize: 11, lineHeight: 14 },
  /** Forced two lines via `\n` — won’t wrap into a third line. */
  statPartnerText: {
    flex: 1,
    minWidth: 0,
    color: UI.text,
    fontSize: 11,
    lineHeight: 14,
  },
  statAccent: { color: '#5BE8C8', fontSize: 12, lineHeight: 14 },

  sectionTitle: {
    color: UI.text,
    fontSize: 20,
    lineHeight: 24,
    marginBottom: 14,
  },
  stepList: { gap: 12, marginBottom: 18 },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    /** Tighter vertical pad — content sizes unchanged, box a bit shorter. */
    paddingVertical: 6,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 20,
    backgroundColor: '#0048FF0D',
    borderWidth: 1,
    borderColor: '#07256D',
    boxShadow: '0px 0px 30px 0px #0048FF80 inset',
  },
  stepNum: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#00B8FF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#07256D',
    boxShadow: '0px 0px 10px 0px #0048FF',
    /** Extra air between the circle and the title copy. */
    marginRight: 4,
  },
  stepNumText: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 40,
    textAlign: 'center',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  stepCopy: { flex: 1, justifyContent: 'center', minWidth: 0 },
  stepTitle: { color: UI.text, fontSize: 15, lineHeight: 19 },
  stepThumb: {
    width: 64,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#0B1F57',
    overflow: 'hidden',
  },
  stepThumbImage: {
    width: '100%',
    height: '100%',
  },
  stepThumbSoon: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: 'rgba(61, 139, 255, 0.45)',
  },
  stepThumbSoonText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 9,
    lineHeight: 11,
    textAlign: 'center',
  },

  focusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: FOCUS_BORDER,
    /** Same as page — no separate fill. */
    backgroundColor: UI.pageBg,
    marginBottom: 22,
  },
  focusIconDisc: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: FOCUS_DISC,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Tight gap so a larger heading grows into the space below, not above the icon. */
  focusCopy: { flex: 1, gap: 2, minWidth: 0 },
  focusLabel: { color: FOCUS_GOLD, fontSize: 19, lineHeight: 22 },
  focusBody: { color: UI.text, fontSize: 13, lineHeight: 17 },

  actions: { gap: 12 },
  startBtn: {
    width: '100%',
    height: UI.buttonHeight,
    borderRadius: UI.radiusPill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Play + label + arrow as one centered cluster (not pinned to the left edge). */
  startCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    zIndex: 1,
  },
  playBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#050B1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: { marginLeft: 2 },
  startLabel: {
    color: UI.btnPrimaryText,
    fontSize: 18,
  },
  nextBtn: {
    height: UI.buttonHeight,
    borderRadius: UI.radiusPill,
    borderWidth: 1,
    borderColor: '#336AB3',
    backgroundColor: UI.btnSecondaryBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    boxShadow: '0px 0px 20px 0px #0048FF inset',
  },
  nextLabel: { color: '#86A7D2', fontSize: 18 },
})
