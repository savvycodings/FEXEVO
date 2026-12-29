import { useContext, useEffect, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { DifficultyBar, difficultyColor, difficultyLabelKey } from '../components/DifficultyBar'
import { authClient } from '../lib/auth-client'
import { resolveTechniqueVideoUrl } from '../lib/mediaUrl'
import { displayTrainShotTitle } from '../lib/trainShotDisplay'
import { markNotificationReadLocally } from '../lib/unreadNotifications'
import type { MainStackParamList } from '../navigation/types'
import { CoachVideoLayout } from './coachPlaylist/CoachVideoLayout'

type Nav = NativeStackNavigationProp<MainStackParamList>
type R = RouteProp<MainStackParamList, 'StudentSentVideo'>

type SentVideoPayload = {
  id: string
  videoPath: string
  coachName: string
  category: string | null
  strokePreset: string | null
  shotLabel: string | null
  skillLevel: string | null
  viewId: string | null
  note: string | null
  difficulty?: number | null
  createdAt: string | null
}

export function StudentSentVideoScreen() {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const navigation = useNavigation<Nav>()
  const { sentVideoId, notificationId } = useRoute<R>().params
  const [sent, setSent] = useState<SentVideoPayload | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await authClient
        .$fetch(`/coach/sent-video/${encodeURIComponent(sentVideoId)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        })
        .catch(() => null)
      if (cancelled) return
      const body = (res as { data?: { sentVideo?: SentVideoPayload } | null } | null)?.data
      if (!body?.sentVideo) {
        Alert.alert(t('commonAlerts.unavailable'), t('coachFlow.couldNotLoadSentVideo'))
        navigation.goBack()
        return
      }
      setSent(body.sentVideo)
    })()
    return () => {
      cancelled = true
    }
  }, [navigation, sentVideoId, t])

  useEffect(() => {
    if (!notificationId) return
    markNotificationReadLocally(notificationId)
    void authClient
      .$fetch(`/profile/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'POST' })
      .catch(() => null)
  }, [notificationId])

  const fromCoach = sent ? t('coachFlow.sentVideoTitle', { coach: sent.coachName }) : ''
  const shot = sent?.shotLabel?.trim()
    ? displayTrainShotTitle({ strokeLabel: sent.shotLabel, strokePreset: sent.strokePreset })
    : null
  const difficulty = typeof sent?.difficulty === 'number' ? sent.difficulty : null

  return (
    <CoachVideoLayout
      tab="AICoach"
      loading={!sent}
      title={shot ?? fromCoach}
      subtitle={shot ? fromCoach : null}
      videoUri={resolveTechniqueVideoUrl(sent?.videoPath)}
    >
      {difficulty != null ? (
        <View style={styles.panel}>
          <Text
            allowFontScaling={false}
            style={[styles.level, { color: difficultyColor(difficulty), fontFamily: theme.mediumFont }]}
          >
            {t(difficultyLabelKey(difficulty))}
          </Text>
          <DifficultyBar value={difficulty} label={t('playlist.difficulty')} />
        </View>
      ) : null}
      {sent?.skillLevel?.trim() ? (
        <View style={styles.chip}>
          <Text allowFontScaling={false} style={[styles.chipText, { fontFamily: theme.mediumFont }]}>
            {sent.skillLevel}
          </Text>
        </View>
      ) : null}
      {sent?.note?.trim() ? (
        <View style={styles.panel}>
          <Text allowFontScaling={false} style={[styles.sectionTitle, { fontFamily: theme.mediumFont }]}>
            {t('coachFlow.sentVideoNote')}
          </Text>
          <Text allowFontScaling={false} style={[styles.body, { fontFamily: theme.regularFont }]}>
            {sent.note}
          </Text>
        </View>
      ) : null}
    </CoachVideoLayout>
  )
}

const styles = StyleSheet.create({
  panel: { borderRadius: 16, backgroundColor: '#041641', padding: 16, gap: 8 },
  level: { fontSize: 14 },
  chip: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0,187,255,0.4)',
    backgroundColor: 'rgba(8, 22, 58, 0.6)',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  chipText: { color: '#8BCBFF', fontSize: 12, lineHeight: 16 },
  sectionTitle: { color: 'rgba(255,255,255,0.88)', fontSize: 14 },
  body: { color: 'rgba(232,240,255,0.9)', fontSize: 15, lineHeight: 22 },
})
