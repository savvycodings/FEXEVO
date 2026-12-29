import { useCallback, useContext, useState } from 'react'
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Video, ResizeMode } from 'expo-av'
import * as ImagePicker from 'expo-image-picker'
import { usePreventRemove } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { DifficultySlider } from '../../components/DifficultyBar'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'
import { GlowButton } from '../../components/ui'
import { uploadCoachPlaylistVideo } from '../../lib/coachSentVideoUpload'
import { DOMAIN } from '../../../constants'

const UPLOAD_ICON = require('../../../assets/reviewandtags/uploudicon.svg')
const MAX_BYTES = 50 * 1024 * 1024

type Picked = { uri: string; fileName: string; mimeType: string }

export function PlaylistUploadPanel({
  category,
  strokePreset,
  shotLabel,
  onDone,
}: {
  category: string
  strokePreset: string
  shotLabel: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [difficulty, setDifficulty] = useState(50)
  const [progress, setProgress] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const uploading = progress != null
  usePreventRemove(uploading && !done, () => undefined)

  const pick = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) {
        Alert.alert(t('commonAlerts.permissionNeeded'), t('coachFlow.permissionPhotos'))
        return
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 })
      const asset = result.canceled ? null : result.assets?.[0]
      if (!asset?.uri) return
      if (asset.fileSize && asset.fileSize > MAX_BYTES) {
        Alert.alert(t('coachFlow.videoSentErrorTitle'), t('playlist.tooLarge'))
        return
      }
      const fileName = asset.fileName || `coach-video-${Date.now()}.mp4`
      const isMov = asset.mimeType === 'video/quicktime' || fileName.toLowerCase().endsWith('.mov')
      setPicked({ uri: asset.uri, fileName, mimeType: isMov ? 'video/quicktime' : 'video/mp4' })
    } catch {
      Alert.alert(t('coachFlow.videoSentErrorTitle'), t('coachFlow.videoSentErrorBody'))
    }
  }, [t])

  const upload = useCallback(async () => {
    if (!picked || uploading) return
    setProgress(0)
    try {
      const { studentCount } = await uploadCoachPlaylistVideo({
        ...picked,
        apiBase: DOMAIN,
        fields: { category, strokePreset, shotLabel, difficulty },
        onProgress: setProgress,
      })
      setDone(true)
      Alert.alert(
        t('playlist.uploadedTitle'),
        studentCount > 0 ? t('playlist.uploadedBody', { count: studentCount }) : t('playlist.uploadedNoStudents'),
        [{ text: t('commonAlerts.ok'), onPress: onDone }],
        { cancelable: false }
      )
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : t('coachFlow.videoSentErrorBody')
      Alert.alert(t('coachFlow.videoSentErrorTitle'), message)
      setProgress(null)
    }
  }, [category, difficulty, onDone, picked, shotLabel, strokePreset, t, uploading])

  return (
    <View style={styles.panel}>
      {picked ? (
        <View style={styles.preview}>
          <Video
            source={{ uri: picked.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode={ResizeMode.CONTAIN}
            useNativeControls
            shouldPlay={false}
          />
        </View>
      ) : null}
      <TouchableOpacity
        onPress={() => void pick()}
        disabled={uploading}
        activeOpacity={0.85}
        style={[styles.pick, !picked && styles.pickLarge]}
        accessibilityRole="button"
      >
        <LocalSvgAsset assetModule={UPLOAD_ICON} width={24} height={24} strokeColor="#00B8FF" />
        <Text allowFontScaling={false} style={[styles.pickText, { fontFamily: theme.mediumFont }]}>
          {t(picked ? 'playlist.changeVideo' : 'playlist.chooseVideo')}
        </Text>
      </TouchableOpacity>

      <View style={styles.slider}>
        <DifficultySlider value={difficulty} onChange={setDifficulty} disabled={uploading} />
      </View>

      <Text allowFontScaling={false} style={[styles.hint, { fontFamily: theme.regularFont }]}>
        {uploading ? t('playlist.uploading', { percent: progress }) : t('playlist.sendHint')}
      </Text>

      <GlowButton
        label={t('playlist.sendToStudents')}
        onPress={() => void upload()}
        disabled={!picked}
        loading={uploading}
        style={styles.send}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: 14 },
  preview: { height: 320, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000000' },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#1848BA',
    backgroundColor: 'rgba(0, 39, 132, 0.5)',
  },
  pickLarge: { minHeight: 140, flexDirection: 'column' },
  pickText: { color: '#00B8FF', fontSize: 14 },
  slider: { marginTop: 6 },
  hint: { color: '#86A7D2', fontSize: 12, lineHeight: 17 },
  send: { marginTop: 4 },
})
