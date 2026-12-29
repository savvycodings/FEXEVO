import { useContext } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { ThemeContext } from '../context'
import { UI } from './ui'

type Props = {
  visible: boolean
  title: string
  body: string
  cancelLabel: string
  confirmLabel: string
  confirming?: boolean
  onCancel: () => void
  onConfirm: () => void
  /** Less button padding and shrinking labels, for longer button text. */
  fitLabels?: boolean
}

const CARD_W = 370
const CARD_H = 190
const BTN_W = 155
const BTN_H = 60

/** Confirm tile used before adding or removing a student. */
export function StudentConfirmModal({
  visible,
  title,
  body,
  cancelLabel,
  confirmLabel,
  confirming = false,
  onCancel,
  onConfirm,
  fitLabels = false,
}: Props) {
  const fit = fitLabels ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : {}
  const { theme } = useContext(ThemeContext)
  const { width: winW } = useWindowDimensions()
  const cardW = Math.min(CARD_W, winW - 24)

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={confirming ? undefined : onCancel} />
        <LinearGradient
          colors={['#006EFF', 'rgba(0, 110, 255, 0)', '#006EFF', 'rgba(0, 110, 255, 0)']}
          locations={[0, 0.33, 0.66, 1]}
          start={{ x: 0, y: 0.48 }}
          end={{ x: 1, y: 0.52 }}
          style={[styles.border, { width: cardW, minHeight: CARD_H }]}
        >
          <View style={styles.card}>
            <Text allowFontScaling={false} style={[styles.title, { fontFamily: theme.semiBoldFont }]}>
              {title}
            </Text>
            <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
              {body}
            </Text>
            <View style={styles.row}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={onCancel}
                disabled={confirming}
                style={[
                  styles.cancelBtn,
                  { width: Math.min(BTN_W, (cardW - 50 - 10) / 2) },
                  fitLabels && styles.fitPadding,
                ]}
                accessibilityRole="button"
                accessibilityLabel={cancelLabel}
              >
                <Text allowFontScaling={false} {...fit} style={[styles.cancelLabel, { fontFamily: theme.mediumFont }]}>
                  {cancelLabel}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={onConfirm}
                disabled={confirming}
                style={[styles.confirmBtn, { width: Math.min(BTN_W, (cardW - 50 - 10) / 2) }]}
                accessibilityRole="button"
                accessibilityLabel={confirmLabel}
              >
                <LinearGradient
                  colors={[...UI.btnPrimaryGradient]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={[styles.confirmFill, fitLabels && styles.fitPadding]}
                >
                  {confirming ? (
                    <ActivityIndicator color={UI.btnPrimaryText} />
                  ) : (
                    <Text
                      allowFontScaling={false}
                      {...fit}
                      style={[styles.confirmLabel, { fontFamily: theme.mediumFont }]}
                    >
                      {confirmLabel}
                    </Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </LinearGradient>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  border: {
    borderRadius: 30,
    padding: 2,
  },
  card: {
    flex: 1,
    minHeight: CARD_H - 4,
    borderRadius: 28,
    backgroundColor: '#030A17',
    padding: 25,
    gap: 30,
    justifyContent: 'center',
    boxShadow: '0px 0px 20px 0px #0048FF80 inset',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  body: {
    color: '#8FA6CC',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: -18,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  cancelBtn: {
    height: BTN_H,
    borderRadius: 20,
    paddingHorizontal: 35,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#041641',
    boxShadow: '0px 0px 16px 0px #0048FF40 inset',
  },
  cancelLabel: {
    color: '#FFFFFF',
    fontSize: 18,
  },
  confirmBtn: {
    height: BTN_H,
    borderRadius: 20,
    overflow: 'hidden',
  },
  confirmFill: {
    flex: 1,
    paddingHorizontal: 35,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fitPadding: { paddingHorizontal: 10 },
  confirmLabel: {
    color: UI.btnPrimaryText,
    fontSize: 18,
  },
})
