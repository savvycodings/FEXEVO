import { useContext } from 'react'
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'

export function InvitationSentModal({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const { width } = useWindowDimensions()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDone} />
        <View style={[styles.frame, { width: Math.min(360, width - 24) }]}>
          <LinearGradient
            colors={['#006EFF', 'rgba(0, 110, 255, 0)', '#006EFF', 'rgba(0, 110, 255, 0)']}
            locations={[0, 0.33, 0.66, 1]}
            start={{ x: 0, y: 0.48 }}
            end={{ x: 1, y: 0.52 }}
            style={styles.border}
          >
            <View style={styles.card}>
              <Text allowFontScaling={false} style={[styles.title, { fontFamily: theme.mediumFont }]}>
                {t('coachPlayer.invitationSent')}
              </Text>
              <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
                {t('coachPlayer.invitationSentBody')}
              </Text>
              <TouchableOpacity activeOpacity={0.88} onPress={onDone} accessibilityRole="button" style={styles.btn}>
                <LinearGradient
                  colors={[...UI.btnPrimaryGradient]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={styles.btnFill}
                >
                  <Text allowFontScaling={false} style={[styles.btnLabel, { fontFamily: theme.semiBoldFont }]}>
                    {t('coachPlayer.done')}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.62)', alignItems: 'center', justifyContent: 'center' },
  frame: { borderRadius: 30, backgroundColor: 'rgba(24, 72, 186, 0.5)' },
  border: { borderRadius: 30, padding: 2 },
  card: {
    borderRadius: 28,
    backgroundColor: '#030A17',
    paddingHorizontal: 22,
    paddingVertical: 24,
    boxShadow: '0px 0px 20px 0px #0048FF60 inset',
  },
  title: { color: '#FFFFFF', fontSize: 22, lineHeight: 28, textAlign: 'center' },
  body: { color: '#8FA6CC', fontSize: 13, lineHeight: 17, textAlign: 'center', marginTop: 10 },
  btn: { height: 60, borderRadius: 20, overflow: 'hidden', marginTop: 28 },
  btnFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  btnLabel: { color: UI.btnPrimaryText, fontSize: 18 },
})
