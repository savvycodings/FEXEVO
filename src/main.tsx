import { useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { StyleSheet, View, Text, Platform, useWindowDimensions, ActivityIndicator } from 'react-native'
import {
  Technique,
  Profile,
  ProfileSettingsScreen,
  PlayerProfileMediaScreen,
  AdminHub,
  AdminTrain,
  AdminFalLora,
  AdminAccuracy,
  AdminRetrievalBench,
  ActivitiesScreen,
  MyCoachScreen,
  CoachPlaylistScreen,
  ProgressScreen,
  DailyQuestScreen,
  RankingScreen,
  LeaderboardPlayerScreen,
  MainStackLeaderboardPlayerScreen,
  CountryRankingScreen,
  AllAchievementsScreen,
  NotificationsScreen,
  ProScreen,
  CoachAddPeopleScreen,
  CoachStudentChatScreen,
  CoachReviewsScreen,
  CoachWriteReviewScreen,
  CoachReviewSubmittedScreen,
  StudentProfileScreen,
  CoachStudentUploadScreen,
  StudentShotCategoryScreen,
  StudentShotSelectScreen,
  StudentReviewTagScreen,
  CoachReviewEditorScreen,
  StudentCoachReviewScreen,
  StudentCoachReviewsScreen,
  StudentSentVideoScreen,
  CoachPlaylistVideoScreen,
  AdminMembersScreen,
  InviteFriendScreen,
  FriendCompareScreen,
  DiscoverPeopleScreen,
  PlayerProfileScreen,
  ClubDetailScreen,
  CoachDetailScreen,
  CoachDetailView,
  CoachProfileSectionEditScreen,
  CoachSpecialtiesEditScreen,
  CoachCreateProfileIntroScreen,
  CoachCreateProfileBasicInfoScreen,
  CoachCreateProfileAboutScreen,
  CoachCreateProfileMediaScreen,
  CoachCreateProfileAvailabilityScreen,
  CoachCreateProfileReviewScreen,
  CoachYouMediaScreen,
  CoachPublicProfileScreen,
} from './screens'
import { AchievementDetailScreen } from './screens/AchievementDetailScreen'
import { FriendRequestDetailScreen } from './screens/FriendRequestDetailScreen'
import { AnalysisLocalHeader, Header } from './components'
import { MainTabBarBackground } from './components/MainTabBarBackground'
import { screenEntranceLayout } from './components/PageEntrance'
import { TAB_ACTIVE, TAB_INACTIVE, renderTabIcon, tabLabelActive } from './components/tabBarStyle'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ThemeContext } from './context'
import { vercel as defaultTheme } from './theme'
import { authClient } from './lib/auth-client'
import { isCoachCreateProfileCompleted } from './lib/coachCreateProfileDraft'
import { DOMAIN } from '../constants'
import { registerCorrectionNotificationDeepLink } from './lib/correctionImageNotifications'
import { watchPendingMagicShots } from './lib/magicShotJob'
import { useAiCoachFlowActive } from './lib/aiCoachFlowHeader'
import {
  ShellHeaderOverrideProvider,
  useShellHeaderOverride,
} from './lib/shellHeaderOverride'
import { getCachedProfile, setCachedProfile } from './lib/profile-cache'
import { SessionDataProvider, useSessionData } from './context/SessionDataContext'
import { CoachAssistantProvider, useCoachAssistant } from './context/CoachAssistantContext'
import { TAB_ICON_SLOT } from './components/CoachCharacterAvatar'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import type {
  NativeStackNavigationOptions,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack'
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { TEST_IDS } from './lib/testIds'
import type {
  ProgressTabStackParamList,
  YouTabStackParamList,
  MainTabParamList,
  MainStackParamList,
  MyCoachTabStackParamList,
  AICoachTabStackParamList,
} from './navigation/types'

export type {
  ProgressTabStackParamList,
  YouTabStackParamList,
  ClubId,
  CoachId,
  MainTabParamList,
  MainStackParamList,
  MyCoachTabStackParamList,
  AICoachTabStackParamList,
  CoachStudentChatParams,
} from './navigation/types'


const Tab = createBottomTabNavigator<MainTabParamList>()
const Stack = createNativeStackNavigator<MainStackParamList>()
const ProgressStack = createNativeStackNavigator<ProgressTabStackParamList>()
const YouStack = createNativeStackNavigator<YouTabStackParamList>()
const MyCoachStack = createNativeStackNavigator<MyCoachTabStackParamList>()
const AICoachStack = createNativeStackNavigator<AICoachTabStackParamList>()

function ProgressTabStack() {
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const stackBg = theme.backgroundColor ?? '#030A17'
  const screenOptions = useMemo(
    (): NativeStackNavigationOptions => ({
      headerShown: false,
      contentStyle: { backgroundColor: stackBg },
    }),
    [stackBg]
  )
  return (
    <ProgressStack.Navigator screenOptions={screenOptions}>
      <ProgressStack.Screen name="ProgressMain" component={ProgressScreen} />
      <ProgressStack.Screen name="DailyQuest" component={DailyQuestScreen} layout={screenEntranceLayout} />
      <ProgressStack.Screen name="AllAchievements" component={AllAchievementsScreen} layout={screenEntranceLayout} />
      <ProgressStack.Screen name="Ranking" component={RankingScreen} layout={screenEntranceLayout} />
      <ProgressStack.Screen name="LeaderboardPlayer" component={LeaderboardPlayerScreen} layout={screenEntranceLayout} />
      <ProgressStack.Screen
        name="AchievementDetail"
        component={AchievementDetailScreen}
        options={{ presentation: 'modal' }}
        layout={screenEntranceLayout}
      />
    </ProgressStack.Navigator>
  )
}

function MyCoachTabStack() {
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const stackBg = theme.backgroundColor ?? '#030A17'
  const screenOptions = useMemo(
    (): NativeStackNavigationOptions => ({
      headerShown: false,
      contentStyle: { backgroundColor: stackBg },
    }),
    [stackBg]
  )
  return (
    <MyCoachStack.Navigator initialRouteName="MyCoachMain" screenOptions={screenOptions}>
      <MyCoachStack.Screen name="MyCoachMain" component={MyCoachScreen} />
      <MyCoachStack.Screen name="CoachPlaylist" component={CoachPlaylistScreen} layout={screenEntranceLayout} />
      <MyCoachStack.Screen name="StudentProfile" component={StudentProfileScreen} />
      <MyCoachStack.Screen name="CoachStudentUpload" component={CoachStudentUploadScreen} />
      <MyCoachStack.Screen name="StudentShotCategory" component={StudentShotCategoryScreen} />
      <MyCoachStack.Screen name="StudentShotSelect" component={StudentShotSelectScreen} />
      <MyCoachStack.Screen name="StudentReviewTag" component={StudentReviewTagScreen} />
      <MyCoachStack.Screen name="CoachStudentChat" component={CoachStudentChatScreen} layout={screenEntranceLayout} />
    </MyCoachStack.Navigator>
  )
}

/** AI Coach shot picker steps cross-fade so category → stroke → view reads as one screen. */
const SHOT_FLOW_STEP_OPTIONS: NativeStackNavigationOptions = {
  animation: 'fade',
  animationDuration: 220,
}

function AICoachTabStack({ techniqueResetKey }: { techniqueResetKey: number }) {
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const stackBg = theme.backgroundColor ?? '#030A17'
  const screenOptions = useMemo(
    (): NativeStackNavigationOptions => ({
      headerShown: false,
      contentStyle: { backgroundColor: stackBg },
    }),
    [stackBg]
  )
  return (
    <AICoachStack.Navigator initialRouteName="AICoachMain" screenOptions={screenOptions}>
      <AICoachStack.Screen name="AICoachMain">
        {() => <Technique key={techniqueResetKey} />}
      </AICoachStack.Screen>
      <AICoachStack.Screen name="StudentShotCategory" component={StudentShotCategoryScreen} options={SHOT_FLOW_STEP_OPTIONS} />
      <AICoachStack.Screen name="StudentShotSelect" component={StudentShotSelectScreen} options={SHOT_FLOW_STEP_OPTIONS} />
      <AICoachStack.Screen name="StudentReviewTag" component={StudentReviewTagScreen} options={SHOT_FLOW_STEP_OPTIONS} />
      <AICoachStack.Screen name="StudentCoachReviews" component={StudentCoachReviewsScreen} layout={screenEntranceLayout} />
    </AICoachStack.Navigator>
  )
}

/** Coach You hub: Get Started until create-profile is completed, then the Figma profile. */
function YouCoachMain({
  coachUserId,
  coachName,
  coachImageUri,
}: {
  coachUserId: string
  coachName: string | null
  coachImageUri: string | null
}) {
  const [completed, setCompleted] = useState<boolean | null>(null)

  const refresh = useCallback(() => {
    void isCoachCreateProfileCompleted().then(setCompleted)
  }, [])

  useFocusEffect(
    useCallback(() => {
      refresh()
    }, [refresh]),
  )

  if (completed === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#030A17' }}>
        <ActivityIndicator color="#00B8FF" />
      </View>
    )
  }

  if (!completed) {
    return <CoachCreateProfileIntroScreen embeddedInYouTab />
  }

  return (
    <CoachDetailView
      coachId={coachUserId}
      coachName={coachName}
      coachImageUri={coachImageUri}
      embeddedInYouTab
    />
  )
}

function YouTabStack({
  onProfileUpdated,
  onDone,
}: {
  onProfileUpdated: () => void
  onDone: () => void
}) {
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const stackBg = theme.backgroundColor ?? '#030A17'
  const { viewerIsCoach, profileName, profileImageUri } = useSessionData()
  const { data: session } = authClient.useSession()
  const coachUserId =
    typeof session?.user?.id === 'string' ? session.user.id : null
  const screenOptions = useMemo(
    (): NativeStackNavigationOptions => ({
      headerShown: false,
      contentStyle: { backgroundColor: stackBg },
    }),
    [stackBg]
  )
  return (
    <YouStack.Navigator screenOptions={screenOptions}>
      <YouStack.Screen name="YouMain">
        {() =>
          viewerIsCoach && coachUserId ? (
            <YouCoachMain
              coachUserId={coachUserId}
              coachName={profileName}
              coachImageUri={profileImageUri}
            />
          ) : (
            <Profile onProfileUpdated={onProfileUpdated} onDone={onDone} />
          )
        }
      </YouStack.Screen>
      <YouStack.Screen
        name="CoachProfileSectionEdit"
        component={CoachProfileSectionEditScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachSpecialtiesEdit"
        component={CoachSpecialtiesEditScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileIntro"
        component={CoachCreateProfileIntroScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileBasicInfo"
        component={CoachCreateProfileBasicInfoScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileAbout"
        component={CoachCreateProfileAboutScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileMedia"
        component={CoachCreateProfileMediaScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileAvailability"
        component={CoachCreateProfileAvailabilityScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachCreateProfileReview"
        component={CoachCreateProfileReviewScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachYouMedia"
        component={CoachYouMediaScreen}
        layout={screenEntranceLayout}
      />
      <YouStack.Screen
        name="CoachPublicProfile"
        component={CoachPublicProfileScreen}
        layout={screenEntranceLayout}
      />
    </YouStack.Navigator>
  )
}

function AssistantTabPlaceholder() {
  return null
}

function MainTabsLayout(props: { profileRefreshTick: number; onProfileUpdated: () => void }) {
  return (
    <ShellHeaderOverrideProvider>
      <MainTabsLayoutInner {...props} />
    </ShellHeaderOverrideProvider>
  )
}

function MainTabsLayoutInner({
  profileRefreshTick,
  onProfileUpdated,
}: {
  profileRefreshTick: number
  onProfileUpdated: () => void
}) {
  const { t } = useTranslation()
  const { onTabFocus, viewerIsCoach } = useSessionData()
  const stackNavigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>()
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const insets = useSafeAreaInsets()
  const [techniqueResetKey, setTechniqueResetKey] = useState(0)
  const [profileName, setProfileName] = useState('Player')
  const [profileRank, setProfileRank] = useState('No rank yet')
  const [profileImageUri, setProfileImageUri] = useState<string | null>(null)
  const tabLabels: Record<keyof MainTabParamList, string> = {
    AICoach: t('tabs.aiCoach'),
    Playlist: t('tabs.playlist'),
    MyCoach: t('tabs.myStudents'),
    Activities: viewerIsCoach ? t('tabs.calendar') : t('tabs.activities'),
    Assistant: t('tabs.assistant'),
    Progress: t('tabs.progress'),
    You: t('tabs.you'),
  }
  const { open, openAssistant, closeAssistant } = useCoachAssistant()

  const goToTab = useCallback(
    (screen: keyof MainTabParamList) => {
      if (screen === 'Assistant') {
        if (open) closeAssistant()
        else openAssistant()
      } else if (screen === 'You') {
        stackNavigation.navigate('Main', {
          screen: 'You',
          params: { screen: 'YouMain' },
        })
      } else if (screen === 'Progress') {
        stackNavigation.navigate('Main', {
          screen: 'Progress',
          params: { screen: 'ProgressMain' },
        })
      } else if (screen === 'MyCoach') {
        stackNavigation.navigate('Main', {
          screen: 'MyCoach',
          params: { screen: 'MyCoachMain' },
        })
      } else if (screen === 'Playlist') {
        // Playlist lives under My Students now (not a bottom tab).
        stackNavigation.navigate('Main', {
          screen: 'MyCoach',
          params: { screen: 'CoachPlaylist' },
        })
      } else {
        stackNavigation.navigate('Main', { screen: screen as 'AICoach' | 'Activities' })
      }
    },
    [stackNavigation, open, openAssistant, closeAssistant]
  )

  useEffect(() => {
    let mounted = true
    async function loadProfileFromCache() {
      const cached = await getCachedProfile()
      if (!mounted || !cached?.user) return

      setProfileName(cached.user?.name || 'Player')
      const levelText =
        cached?.profile?.level ||
        (cached?.profile?.rankingOrg && cached?.profile?.rankingValue
          ? `${cached.profile.rankingOrg}: ${cached.profile.rankingValue}`
          : 'No rank yet')
      setProfileRank(levelText)

      const rawImage = cached.user?.image
      if (typeof rawImage === 'string' && rawImage.length > 0) {
        const normalized = rawImage.startsWith('http')
          ? rawImage
          : `${DOMAIN.replace(/\/+$/, '')}${rawImage}`
        setProfileImageUri(`${normalized}${normalized.includes('?') ? '&' : '?'}t=${Date.now()}`)
      } else {
        setProfileImageUri(null)
      }
    }
    void loadProfileFromCache()
    return () => {
      mounted = false
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    const res = await authClient.$fetch('/profile/me', { method: 'GET' }).catch(() => null)
    const body: any = (res as any)?.data ?? res
    if (!body?.user) return

    setProfileName(body.user?.name || 'Player')
    const levelText =
      body?.profile?.level ||
      (body?.profile?.rankingOrg && body?.profile?.rankingValue
        ? `${body.profile.rankingOrg}: ${body.profile.rankingValue}`
        : 'No rank yet')
    setProfileRank(levelText)

    const rawImage = body.user?.image
    if (typeof rawImage === 'string' && rawImage.length > 0) {
      const normalized = rawImage.startsWith('http')
        ? rawImage
        : `${DOMAIN.replace(/\/+$/, '')}${rawImage}`
      setProfileImageUri(`${normalized}${normalized.includes('?') ? '&' : '?'}t=${Date.now()}`)
    } else {
      setProfileImageUri(null)
    }

    void setCachedProfile({
      userId: body.user?.id ?? null,
      user: {
        name: body.user?.name || null,
        email: body.user?.email || null,
        image: body.user?.image || null,
      },
      profile: {
        username: body?.profile?.username || null,
        gender: body?.profile?.gender || null,
        level: body?.profile?.level || null,
        rankingOrg: body?.profile?.rankingOrg || null,
        rankingValue: body?.profile?.rankingValue || null,
        coachStudentRole: body?.profile?.coachStudentRole ?? null,
      },
    })
  }, [])

  useEffect(() => {
    void refreshProfile()
  }, [profileRefreshTick, refreshProfile])

  useFocusEffect(
    useCallback(() => {
      void refreshProfile()
    }, [refreshProfile])
  )

  const styles = getStyles(theme)

  // Track the focused tab from the tab navigator's own focus events. Reading it from the root
  // state came back null after a stacked screen jumped tabs with navigate('Main', { screen, params }),
  // so the header fell back to the AI Coach logo on Progress, Activities and You.
  const mainFocused = useIsFocused()
  const [focusedTab, setFocusedTab] = useState<keyof MainTabParamList | null>(null)
  const activeTabName = mainFocused ? focusedTab : null

  useEffect(() => {
    if (activeTabName === 'Activities' || activeTabName === 'You' || activeTabName === 'Progress') {
      onTabFocus()
    }
  }, [activeTabName, onTabFocus])

  useEffect(() => {
    if (viewerIsCoach && activeTabName === 'AICoach') {
      goToTab('MyCoach')
    } else if (!viewerIsCoach && activeTabName === 'MyCoach') {
      goToTab('AICoach')
    }
  }, [activeTabName, viewerIsCoach, goToTab])

  useEffect(() => {
    return registerCorrectionNotificationDeepLink(stackNavigation)
  }, [stackNavigation])

  useEffect(() => watchPendingMagicShots(), [])

  const aiCoachFlowActive = useAiCoachFlowActive()
  const shellHeaderOverride = useShellHeaderOverride()
  // Logo only on the AI Coach home; the upload flow (picker → Set Clip → results) shows the profile header.
  const coachHomeHeader =
    !viewerIsCoach && (activeTabName == null || activeTabName === 'AICoach') && !aiCoachFlowActive
  // Same magnifying-glass slot as You / Progress — home + You both open InviteSearch.
  const headerSearchLeft = activeTabName === 'You' || coachHomeHeader

  const { width: winW } = useWindowDimensions()
  /** Padding inside tab bar above home indicator — must fit inside explicit height below */
  const tabBarBottomPad = insets.bottom + 10

  const tabMetrics = useMemo(() => {
    const iconSize = winW < 340 ? 20 : winW < 400 ? 22 : 24
    const labelFontSize = winW < 340 ? 10 : winW < 380 ? 11 : 12
    return { iconSize, labelFontSize }
  }, [winW])

  /**
   * RN bottom-tabs default height is tight; explicit height must fit icon + label (incl. descenders).
   */
  const tabBarHeight = 66 + tabBarBottomPad

  const tabBg = theme.backgroundColor ?? '#030A17'

  /** Tab label; the active one is white. */
  const renderTabLabel = useCallback(
    (label: string) =>
      ({ color, focused }: { color: string; focused: boolean }) => (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={{
            color,
            fontFamily: theme.mediumFont,
            fontSize: tabMetrics.labelFontSize,
            lineHeight: tabMetrics.labelFontSize + (Platform.OS === 'android' ? 6 : 4),
            textAlign: 'center',
            marginTop: 0,
            marginBottom: 0,
            ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
            ...(focused ? tabLabelActive : null),
          }}
        >
          {label}
        </Text>
      ),
    [theme.mediumFont, tabMetrics.labelFontSize]
  )

  const tabScreenOptions = useMemo(
    () =>
      ({
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarShowLabel: true,
        tabBarLabelPosition: 'below-icon' as const,
        tabBarActiveTintColor: TAB_ACTIVE,
        tabBarInactiveTintColor: TAB_INACTIVE,
        tabBarBackground: () => <MainTabBarBackground />,
        /** Opaque — transparent scenes let the native stack default (often white) show through. */
        sceneStyle: {
          backgroundColor: tabBg,
          paddingBottom: 0,
          paddingTop: 0,
        },
        /** No extra bottom inset — tab bar already reserves space; padding here showed as a gap above the bar. */
        sceneContainerStyle: {
          backgroundColor: tabBg,
          paddingBottom: 0,
          paddingTop: 0,
        },
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
          height: tabBarHeight,
          paddingTop: 8,
          paddingBottom: tabBarBottomPad,
          paddingHorizontal: 4,
        },
        tabBarItemStyle: {
          paddingTop: 0,
          paddingBottom: 0,
          paddingHorizontal: 2,
          justifyContent: 'center',
        },
        tabBarIconStyle: {
          width: TAB_ICON_SLOT.width,
          height: TAB_ICON_SLOT.height,
          marginTop: 0,
          marginBottom: 4,
          overflow: 'visible',
        },
      }) as const,
    [tabBarHeight, tabBarBottomPad, tabBg]
  )

  return (
    <View style={styles.shell}>
      <View style={styles.container}>
      {shellHeaderOverride ? (
        <AnalysisLocalHeader
          title={shellHeaderOverride.title}
          onBack={shellHeaderOverride.onBack}
          profileImageUri={profileImageUri}
          onProfilePress={() => goToTab('You')}
        />
      ) : (
        <Header
          flatOverlay
          mark={coachHomeHeader ? 'logo' : 'pro'}
          onProPress={
            coachHomeHeader ? undefined : () => stackNavigation.navigate('ProSubscription')
          }
          onProfilePress={headerSearchLeft || coachHomeHeader ? undefined : () => goToTab('You')}
          profileName={profileName}
          profileRank={profileRank}
          profileImageUri={profileImageUri}
          onSettingsPress={() => stackNavigation.navigate('ProfileSettings')}
          onNotificationsPress={() => stackNavigation.navigate('Notifications')}
          headerLeftMode={headerSearchLeft ? 'search' : 'profile'}
          onSearchPress={headerSearchLeft ? () => stackNavigation.navigate('InviteSearch') : undefined}
        />
      )}
      <View style={styles.tabsShell}>
        <Tab.Navigator
          key={viewerIsCoach ? 'coach-tabs' : 'student-tabs'}
          screenOptions={({ route }) => ({
            ...tabScreenOptions,
            tabBarButtonTestID: TEST_IDS.tab(route.name),
            tabBarLabel: renderTabLabel(tabLabels[route.name as keyof MainTabParamList]),
            ...(route.name === 'AICoach' && viewerIsCoach
              ? {
                  tabBarButton: () => null,
                  tabBarItemStyle: {
                    width: 0,
                    minWidth: 0,
                    maxWidth: 0,
                    height: 0,
                    padding: 0,
                    margin: 0,
                    overflow: 'hidden',
                    display: 'none' as const,
                  },
                }
              : {}),
            // Playlist is opened from My Students — keep the tab registered but never show it.
            ...(route.name === 'Playlist'
              ? {
                  tabBarButton: () => null,
                  tabBarItemStyle: {
                    width: 0,
                    minWidth: 0,
                    maxWidth: 0,
                    height: 0,
                    padding: 0,
                    margin: 0,
                    overflow: 'hidden',
                    display: 'none' as const,
                  },
                }
              : {}),
            ...(route.name === 'MyCoach' && !viewerIsCoach
              ? {
                  tabBarButton: () => null,
                  tabBarItemStyle: {
                    width: 0,
                    minWidth: 0,
                    maxWidth: 0,
                    height: 0,
                    padding: 0,
                    margin: 0,
                    overflow: 'hidden',
                    display: 'none' as const,
                  },
                }
              : {}),
            tabBarLabelStyle: {
              fontFamily: theme.mediumFont,
              fontSize: tabMetrics.labelFontSize,
              lineHeight: tabMetrics.labelFontSize + (Platform.OS === 'android' ? 6 : 4),
              marginTop: 0,
              marginBottom: 0,
              ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
            },
            tabBarIcon: ({ focused }) =>
              renderTabIcon(route.name as keyof MainTabParamList, focused, tabMetrics.iconSize, viewerIsCoach),
          })}
          screenListeners={({ route }) => ({
            focus: () => setFocusedTab(route.name as keyof MainTabParamList),
            tabPress: () => {
              if (route.name !== 'Assistant') closeAssistant()
            },
          })}
        >
          <Tab.Screen name="AICoach" options={{ title: tabLabels.AICoach }}>
            {() => <AICoachTabStack techniqueResetKey={techniqueResetKey} />}
          </Tab.Screen>
          <Tab.Screen name="MyCoach" options={{ title: tabLabels.MyCoach }} component={MyCoachTabStack} />
          <Tab.Screen name="Activities" options={{ title: tabLabels.Activities }} component={ActivitiesScreen} layout={screenEntranceLayout} />
          <Tab.Screen
            name="Assistant"
            component={AssistantTabPlaceholder}
            options={{ title: tabLabels.Assistant }}
            listeners={{
              tabPress: (e) => {
                e.preventDefault()
                if (open) closeAssistant()
                else openAssistant()
              },
            }}
          />
          <Tab.Screen name="Playlist" component={CoachPlaylistScreen} layout={screenEntranceLayout} />
          <Tab.Screen name="Progress" options={{ title: tabLabels.Progress }} component={ProgressTabStack} />
          <Tab.Screen name="You" options={{ title: tabLabels.You }} layout={screenEntranceLayout}>
            {() => (
              <YouTabStack
                onProfileUpdated={onProfileUpdated}
                onDone={() => goToTab(viewerIsCoach ? 'MyCoach' : 'AICoach')}
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </View>
      </View>
    </View>
  )
}

function AuthenticatedStack() {
  const { theme: ctxTheme } = useContext(ThemeContext)
  const theme = ctxTheme?.backgroundColor != null ? ctxTheme : defaultTheme
  const stackContentBg = theme.backgroundColor ?? '#030A17'

  const [adminHubUnlocked, setAdminHubUnlocked] = useState(false)
  const [profileRefreshTick, setProfileRefreshTick] = useState(0)
  const onProfileUpdated = useCallback(() => setProfileRefreshTick((t) => t + 1), [])
  const { closeAssistant } = useCoachAssistant()

  return (
    <View style={{ flex: 1, backgroundColor: stackContentBg }}>
      <SessionDataProvider profileRefreshTick={profileRefreshTick}>
        <Stack.Navigator
          screenListeners={{ focus: closeAssistant }}
          screenOptions={{
            headerShown: false,
            /** Opaque route cards — default nav theme can still flash at edges if this is ever transparent. */
            contentStyle: {
              backgroundColor: stackContentBg,
            },
          }}
        >
      <Stack.Screen name="Main">
        {() => (
          <MainTabsLayout profileRefreshTick={profileRefreshTick} onProfileUpdated={onProfileUpdated} />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="InviteSearch"
        component={InviteFriendScreen}
        options={{
          headerShown: false,
          contentStyle: { backgroundColor: stackContentBg },
          /** Card push (not `fullScreenModal`) avoids per-tab modal transitions and light edges at rounded corners. */
          presentation: 'card',
        }}
        layout={screenEntranceLayout}
      />
      <Stack.Screen name="FriendRequestDetail" component={FriendRequestDetailScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="FriendCompare" component={FriendCompareScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="DiscoverPeople" component={DiscoverPeopleScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="PlayerProfile" component={PlayerProfileScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="ClubDetail" component={ClubDetailScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="LeaderboardPlayer" component={MainStackLeaderboardPlayerScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CountryRanking" component={CountryRankingScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachDetail" component={CoachDetailScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachReviews" component={CoachReviewsScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachWriteReview" component={CoachWriteReviewScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachReviewSubmitted" component={CoachReviewSubmittedScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachStudentChat" component={CoachStudentChatScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="FriendChat" component={CoachStudentChatScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="AdminHub" layout={screenEntranceLayout}>
        {({ navigation }) => (
          <AdminHub
            hubUnlocked={adminHubUnlocked}
            onHubUnlocked={() => setAdminHubUnlocked(true)}
            onClose={() => {
              setAdminHubUnlocked(false)
              navigation.goBack()
            }}
            onOpenProLibraryVideo={() => navigation.navigate('AdminTrain')}
            onOpenLora={() => navigation.navigate('AdminFalLora')}
            onOpenAccuracy={() => navigation.navigate('AdminAccuracy')}
            onOpenRetrievalBench={() => navigation.navigate('AdminRetrievalBench')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="AdminTrain" layout={screenEntranceLayout}>
        {({ navigation }) => <AdminTrain skipPasswordGate onClose={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="AdminFalLora" layout={screenEntranceLayout}>
        {({ navigation }) => <AdminFalLora skipPasswordGate onClose={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="AdminAccuracy" layout={screenEntranceLayout}>
        {({ navigation }) => (
          <AdminAccuracy
            skipPasswordGate
            onClose={() => navigation.goBack()}
            onOpenRetrievalBench={() => navigation.navigate('AdminRetrievalBench')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="AdminRetrievalBench">
        {({ navigation }) => (
          <AdminRetrievalBench skipPasswordGate onClose={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="ProfileSettings" layout={screenEntranceLayout}>
        {({ navigation }) => (
          <ProfileSettingsScreen onProfileUpdated={onProfileUpdated} onClose={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="PlayerProfileMedia"
        component={PlayerProfileMediaScreen}
        layout={screenEntranceLayout}
      />
      <Stack.Screen name="ProSubscription" layout={screenEntranceLayout}>
        {({ navigation }) => <ProScreen onClose={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Notifications" layout={screenEntranceLayout}>
        {({ navigation }) => <NotificationsScreen onClose={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="CoachAddPeople" component={CoachAddPeopleScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachReviewEditor" component={CoachReviewEditorScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="StudentCoachReview" component={StudentCoachReviewScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="StudentSentVideo" component={StudentSentVideoScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="CoachPlaylistVideo" component={CoachPlaylistVideoScreen} layout={screenEntranceLayout} />
      <Stack.Screen name="AdminMembers" component={AdminMembersScreen} layout={screenEntranceLayout} />
        </Stack.Navigator>
      </SessionDataProvider>
    </View>
  )
}

export function Main() {
  return (
    <SafeAreaProvider>
      <CoachAssistantProvider>
        <AuthenticatedStack />
      </CoachAssistantProvider>
    </SafeAreaProvider>
  )
}

const getStyles = (theme: { backgroundColor?: string }) =>
  StyleSheet.create({
    shell: {
      flex: 1,
      backgroundColor: theme.backgroundColor ?? '#030A17',
    },
    /** Opaque — `transparent` let the OS window show through during stack transitions (white “page” edges). */
    container: {
      flex: 1,
      zIndex: 1,
      backgroundColor: theme.backgroundColor ?? '#030A17',
    },
    tabsShell: {
      flex: 1,
      position: 'relative',
    },
  })
