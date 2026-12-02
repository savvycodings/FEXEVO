import React, { useCallback, useEffect, useState } from 'react'
import { View, StyleSheet, Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import {
  CoachPublicProfileContent,
  type PublicMediaThumb,
} from '../components/CoachPublicProfileContent'
import { loadCoachCreateProfileDraft } from '../lib/coachCreateProfileDraft'
import {
  experienceI18nKey,
  isCoachExperienceKey,
  type CoachExperienceKey,
} from '../lib/coachCreateProfileCatalog'
import type { MainStackParamList, YouTabStackParamList } from '../navigation/types'
import { getMainStackNavigation } from '../lib/mainStackNavigation'

const DEMO_THUMB = require('../../assets/coachs/create-profile/avatar-setup.png')

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachPublicProfile'>
type R = RouteProp<YouTabStackParamList, 'CoachPublicProfile'>

const DEMO_MEDIA: PublicMediaThumb[] = [
  { id: 'demo-1', uri: '', kind: 'video', durationSec: 32, localSource: DEMO_THUMB },
  { id: 'demo-2', uri: '', kind: 'video', durationSec: 32, localSource: DEMO_THUMB },
  { id: 'demo-3', uri: '', kind: 'video', durationSec: 45, localSource: DEMO_THUMB },
]

/**
 * DEV preview of the player-facing coach profile with demo content.
 * Real discovery still uses CoachDetailScreen (empty tiles when no data).
 */
export function CoachPublicProfileScreen() {
  const navigation = useNavigation<Nav>()
  const route = useRoute<R>()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { t } = useTranslation()

  const [name, setName] = useState(route.params?.name?.trim() || 'David Golman')
  const [location, setLocation] = useState(
    route.params?.location?.trim() || t('coachProfile.demoLocation'),
  )
  const [imageUri, setImageUri] = useState<string | null>(route.params?.imageUri ?? null)
  const [about, setAbout] = useState(t('coachProfile.demoAbout'))
  const [yearsExp, setYearsExp] = useState('12+')
  const [media, setMedia] = useState<PublicMediaThumb[]>(DEMO_MEDIA)
  const [following, setFollowing] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled || !draft) return
      if (draft.basic?.fullName?.trim()) setName(draft.basic.fullName.trim())
      if (draft.basic?.areaLocation?.trim()) setLocation(draft.basic.areaLocation.trim())
      if (draft.basic?.avatarUri) setImageUri(draft.basic.avatarUri)
      if (draft.about?.about?.trim()) setAbout(draft.about.about.trim())
      if (isCoachExperienceKey(draft.about?.experience)) {
        const key = draft.about.experience as CoachExperienceKey
        if (key === '12_plus') setYearsExp('12+')
        else if (key === '15_plus') setYearsExp('15+')
        else setYearsExp(t(experienceI18nKey(key)))
      }
      const nextMedia: PublicMediaThumb[] = []
      let i = 0
      for (const v of draft.media?.videos ?? []) {
        if (!v.uri) continue
        nextMedia.push({
          id: `v-${i++}`,
          uri: v.thumbUri || v.uri,
          kind: 'video',
          durationSec: v.durationSec,
        })
      }
      for (const p of draft.media?.photos ?? []) {
        if (!p.uri) continue
        nextMedia.push({ id: `p-${i++}`, uri: p.thumbUri || p.uri, kind: 'photo' })
      }
      if (nextMedia.length > 0) setMedia(nextMedia)
    })()
    return () => {
      cancelled = true
    }
  }, [t])

  const pad = 20
  const contentWidth = width - pad * 2
  const onFollow = useCallback(() => setFollowing((v) => !v), [])

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: Math.max(28, insets.bottom + 24),
          paddingTop: 8,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.goBack')}
        >
          <Ionicons name="chevron-back" size={28} color="#86A7D2" />
        </Pressable>

        <CoachPublicProfileContent
          name={name}
          roleLabel={t('coachCreateProfile.reviewRole')}
          location={location}
          imageUri={imageUri}
          yearsExp={yearsExp}
          followerCountLabel="3K"
          followingCountLabel="165"
          ratingLabel={t('coachCreateProfile.reviewRatingEmpty')}
          about={about}
          media={media}
          reviewCount={0}
          averageRating={null}
          latestReview={null}
          following={following}
          onFollowPress={onFollow}
          onMessagePress={() => {}}
          onBookPress={() => {}}
          onSeeAllReviews={() => {
            const params = {
              coachId: 'demo',
              coachName: name,
              coachImageUri: imageUri,
            }
            const stack = getMainStackNavigation(navigation)
            if (stack) {
              stack.navigate('CoachReviews', params)
              return
            }
            ;(navigation as unknown as NativeStackNavigationProp<MainStackParamList>).navigate(
              'CoachReviews',
              params,
            )
          }}
          contentWidth={contentWidth}
        />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#030A17' },
  scroll: { flex: 1 },
  backBtn: { alignSelf: 'flex-start', marginBottom: 8, marginLeft: -4 },
})
