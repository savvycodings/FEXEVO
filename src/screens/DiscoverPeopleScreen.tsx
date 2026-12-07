import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { Header } from '../components/Header'
import { MainTabBarChrome } from '../components/MainTabBarChrome'
import { PersonCard } from '../components/PersonCard'
import { UI } from '../components/ui'
import { authClient } from '../lib/auth-client'
import { fetchDirectoryUsers, type DirectoryUser } from '../lib/directoryApi'
import type { MainStackParamList } from '../navigation/types'

type Nav = NativeStackNavigationProp<MainStackParamList, 'DiscoverPeople'>

const PAGE = 10

export function DiscoverPeopleScreen() {
  const { t } = useTranslation()
  const navigation = useNavigation<Nav>()
  const { theme } = useContext(ThemeContext)
  const styles = useMemo(() => getStyles(theme), [theme])
  const { data: session } = authClient.useSession()
  const selfId = (session as { user?: { id?: string } } | null)?.user?.id ?? null

  const [users, setUsers] = useState<DirectoryUser[] | null>(null)
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const list = await fetchDirectoryUsers(selfId)
      setUsers(list)
    } catch {
      setUsers([])
      setError(t('inviteExtra.discoverLoadFailed'))
    }
  }, [selfId, t])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    if (users == null) return null
    const needle = query.trim().toLowerCase()
    if (!needle) return users
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(needle) ||
        (u.username?.toLowerCase().includes(needle) ?? false),
    )
  }, [users, query])

  useEffect(() => {
    setVisibleCount(PAGE)
  }, [query])

  const shown = filtered?.slice(0, visibleCount) ?? null
  const canSeeMore = filtered != null && visibleCount < filtered.length

  const openUser = (u: DirectoryUser) => {
    if (u.coachStudentRole === 'coach') {
      navigation.navigate('CoachDetail', {
        coachId: u.id,
        coachName: u.name,
        coachImageUri: u.imageUri,
      })
      return
    }
    navigation.navigate('PlayerProfile', {
      userId: u.id,
      name: u.name,
      imageUri: u.imageUri,
      areaLocation: null,
    })
  }

  const screenBg = theme.backgroundColor ?? UI.pageBg

  return (
    <View style={[styles.root, { backgroundColor: screenBg }]}>
      <StatusBar style="light" />
      <Header
        flatOverlay
        onBackPress={() => navigation.goBack()}
        onProPress={() => navigation.navigate('ProSubscription')}
        onSettingsPress={() => navigation.navigate('ProfileSettings')}
        onNotificationsPress={() => navigation.navigate('Notifications')}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text allowFontScaling={false} style={[styles.title, { fontFamily: theme.semiBoldFont }]}>
          {t('inviteExtra.discoverTitle')}
        </Text>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={UI.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('inviteExtra.discoverSearchHint')}
            placeholderTextColor="rgba(255,255,255,0.45)"
            style={[styles.searchInput, { fontFamily: theme.regularFont }]}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8} accessibilityLabel={t('inviteExtra.clearSearch')}>
              <Ionicons name="close-circle" size={18} color={UI.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {shown == null ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={UI.accent} />
        ) : error ? (
          <Text style={styles.empty}>{error}</Text>
        ) : shown.length === 0 ? (
          <Text style={styles.empty}>{t('inviteExtra.discoverEmpty')}</Text>
        ) : (
          <View style={styles.list}>
            {shown.map((u) => (
              <PersonCard
                key={u.id}
                name={u.name}
                imageUri={u.imageUri}
                location={null}
                verified={u.coachStudentRole === 'coach'}
                onPress={() => openUser(u)}
              />
            ))}
            {canSeeMore ? (
              <TouchableOpacity
                style={styles.seeMore}
                onPress={() => setVisibleCount((n) => n + PAGE)}
                accessibilityRole="button"
              >
                <Text allowFontScaling={false} style={[styles.seeMoreText, { fontFamily: theme.semiBoldFont }]}>
                  {t('inviteExtra.discoverSeeMore')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </ScrollView>
      <MainTabBarChrome />
    </View>
  )
}

function getStyles(theme: { regularFont?: string; mediumFont?: string; semiBoldFont?: string }) {
  return StyleSheet.create({
    root: { flex: 1 },
    scroll: { flex: 1 },
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28 },
    title: { color: '#FFFFFF', fontSize: 22, marginBottom: 14 },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 42,
      borderRadius: 999,
      paddingHorizontal: 14,
      backgroundColor: 'rgba(0, 10, 30, 0.6)',
      borderWidth: 1,
      borderColor: UI.trackBorder,
      marginBottom: 16,
    },
    searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 0 },
    list: { gap: 12 },
    empty: {
      marginTop: 24,
      color: UI.textMuted,
      fontSize: 14,
      textAlign: 'center',
      fontFamily: theme.regularFont,
    },
    seeMore: {
      marginTop: 8,
      alignSelf: 'center',
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(0, 187, 255, 0.45)',
      backgroundColor: 'rgba(0, 187, 255, 0.14)',
    },
    seeMoreText: { color: UI.accent, fontSize: 14 },
  })
}
