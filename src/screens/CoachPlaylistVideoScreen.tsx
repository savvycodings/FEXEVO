import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { DifficultySlider } from '../components/DifficultyBar'
import {
  fetchCoachPlaylistVideo,
  saveCoachPlaylistDifficulty,
  type CoachPlaylistVideo,
} from '../lib/coachPlaylistApi'
import { resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import type { MainStackParamList } from '../navigation/types'
import { CoachVideoLayout } from './coachPlaylist/CoachVideoLayout'

type R = RouteProp<MainStackParamList, 'CoachPlaylistVideo'>

export function CoachPlaylistVideoScreen() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>()
  const { videoId } = useRoute<R>().params
  const [video, setVideo] = useState<CoachPlaylistVideo | null>(null)
  const [difficulty, setDifficulty] = useState(50)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const saved = useRef(50)
  const latest = useRef(50)
  const saving = useRef(false)

  useEffect(() => {
    let cancelled = false
    void fetchCoachPlaylistVideo(videoId).then((row) => {
      if (cancelled) return
      if (!row) {
        Alert.alert(t('commonAlerts.unavailable'), t('coachFlow.couldNotLoadSentVideo'))
        navigation.goBack()
        return
      }
      saved.current = row.difficulty
      latest.current = row.difficulty
      setDifficulty(row.difficulty)
      setVideo(row)
    })
    return () => {
      cancelled = true
    }
  }, [navigation, t, videoId])

  // One request at a time, so the last value the coach picked is the one stored.
  const save = useCallback(
    async (value: number) => {
      latest.current = value
      if (saving.current || value === saved.current) return
      saving.current = true
      setSaveState('saving')
      while (latest.current !== saved.current) {
        const next = latest.current
        if (!(await saveCoachPlaylistDifficulty(videoId, next))) {
          saving.current = false
          setSaveState('failed')
          return
        }
        saved.current = next
      }
      saving.current = false
      setSaveState('saved')
    },
    [videoId]
  )

  const status =
    saveState === 'saving'
      ? t('playlist.saving')
      : saveState === 'saved'
        ? t('playlist.saved')
        : saveState === 'failed'
          ? t('playlist.saveFailed')
          : t('playlist.difficultyHint')

  return (
    <CoachVideoLayout
      tab="MyCoach"
      loading={!video}
      title={video ? displayTrainShotTitle({ strokeLabel: video.shotLabel, strokePreset: video.strokePreset }) : ''}
      subtitle={t('playlist.sharedWithStudents')}
      videoUri={resolveTechniqueVideoUrl(video?.videoPath)}
    >
      <View style={styles.panel}>
        <DifficultySlider value={difficulty} onChange={setDifficulty} onChangeEnd={(v) => void save(v)} />
        <Text
          allowFontScaling={false}
          onPress={saveState === 'failed' ? () => void save(latest.current) : undefined}
          style={[styles.status, saveState === 'failed' && styles.failed, { fontFamily: theme.regularFont }]}
        >
          {status}
        </Text>
      </View>
    </CoachVideoLayout>
  )
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: 16,
    backgroundColor: '#041641',
    padding: 16,
    gap: 12,
  },
  status: { color: '#86A7D2', fontSize: 12, lineHeight: 16 },
  failed: { color: '#FF6B6B' },
})
