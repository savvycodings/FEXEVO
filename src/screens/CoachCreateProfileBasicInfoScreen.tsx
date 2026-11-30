import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  Image,
  Alert,
  Platform,
  Animated,
  Modal,
  Keyboard,
} from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LinearGradient } from 'expo-linear-gradient'
import * as ImagePicker from 'expo-image-picker'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../context'
import { useSessionData } from '../context/SessionDataContext'
import { GlowButton, TextButton, UI } from '../components/ui'
import { CoachCreateProfileProgress } from '../components/CoachCreateProfileProgress'
import { CoachCreateProfileFieldFrame } from '../components/CoachCreateProfileFieldFrame'
import { CountryPickerModal } from '../components/CountryPickerModal'
import {
  findCountry,
  joinAreaLocation,
  splitAreaLocation,
  type Country,
} from '../lib/countries'
import {
  loadCoachCreateProfileDraft,
  saveCoachCreateProfileDraft,
} from '../lib/coachCreateProfileDraft'
import { useCoachCreateProfileLeaveGuard } from '../hooks/useCoachCreateProfileLeaveGuard'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_USER = require('../../assets/coachs/create-profile/icon-user.png')
const ICON_LOCATION = require('../../assets/coachs/create-profile/icon-location.png')
/** Figma avatar control (ring + camera). Placeholder until the user uploads. */
const AVATAR_UPLOAD = require('../../assets/coachs/create-profile/avatar-upload.png')

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileBasicInfo'>

const TOGGLE_ON = {
  colors: ['#00BBFF', '#003CFF', '#0022FF'] as const,
  locations: [0.0907, 0.7715, 0.9093] as const,
  start: UI.gradientStart,
  end: UI.gradientEnd,
}
/** Match intro avatar scale (~210); asset is 235×220. */
const AVATAR_FRAME_W = 210
const AVATAR_FRAME_H = Math.round((210 * 220) / 235)
const AVATAR_PHOTO_SIZE = 176
const CAMERA_SIZE = 46

function OnlineToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const thumb = useRef(new Animated.Value(value ? 1 : 0)).current
  useEffect(() => {
    Animated.timing(thumb, {
      toValue: value ? 1 : 0,
      duration: 180,
      useNativeDriver: false,
    }).start()
  }, [thumb, value])

  const translateX = thumb.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  })

  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      hitSlop={8}
      style={[styles.toggleHit, value && styles.toggleHitOn]}
    >
      <View style={[styles.toggleTrackOff, value && styles.toggleTrackOnShadow]}>
        {value ? (
          <LinearGradient
            colors={[...TOGGLE_ON.colors]}
            locations={[...TOGGLE_ON.locations]}
            start={TOGGLE_ON.start}
            end={TOGGLE_ON.end}
            style={StyleSheet.absoluteFillObject}
            pointerEvents="none"
          />
        ) : null}
        <Animated.View style={[styles.toggleThumb, { transform: [{ translateX }] }]} />
      </View>
    </Pressable>
  )
}

/** Coach create-profile step 1 / 5 — Basic Information. */
export function CoachCreateProfileBasicInfoScreen() {
  const navigation = useNavigation<Nav>()
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { t } = useTranslation()
  const { profileName, profileAreaLocation } = useSessionData()

  const sessionArea = useMemo(
    () => splitAreaLocation(profileAreaLocation),
    [profileAreaLocation],
  )

  const [fullName, setFullName] = useState(profileName?.trim() ?? '')
  const [locationCountry, setLocationCountry] = useState<Country | null>(
    () => sessionArea.country,
  )
  const [locationCity, setLocationCity] = useState(sessionArea.city)
  const [cityDraft, setCityDraft] = useState('')
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)
  const [cityModalOpen, setCityModalOpen] = useState(false)
  const [cityKeyboardH, setCityKeyboardH] = useState(0)
  const [availableOnline, setAvailableOnline] = useState(true)
  /** Local pick only — session avatar does not count until they upload in this flow. */
  const [avatarUri, setAvatarUri] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const cityInputRef = useRef<TextInput>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadCoachCreateProfileDraft()
      if (cancelled) return
      const b = draft?.basic
      if (b) {
        if (b.fullName != null && b.fullName.length > 0) setFullName(b.fullName)
        if (b.availableOnline != null) setAvailableOnline(b.availableOnline)
        if (b.avatarUri) setAvatarUri(b.avatarUri)
        if (b.areaLocation) {
          const area = splitAreaLocation(b.areaLocation)
          if (area.country) setLocationCountry(area.country)
          if (area.city) setLocationCity(area.city)
        }
      }
      setHydrated(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!fullName && profileName?.trim()) setFullName(profileName.trim())
  }, [fullName, profileName])

  useEffect(() => {
    if (!locationCountry && sessionArea.country) {
      setLocationCountry(sessionArea.country)
    }
    if (!locationCity && sessionArea.city) {
      setLocationCity(sessionArea.city)
    }
  }, [locationCity, locationCountry, sessionArea.city, sessionArea.country])

  const areaLocation = useMemo(
    () => joinAreaLocation(locationCity, locationCountry?.name) || null,
    [locationCity, locationCountry],
  )

  const saveDraft = useCallback(async () => {
    await saveCoachCreateProfileDraft({
      basic: {
        fullName: fullName.trim(),
        areaLocation,
        availableOnline,
        avatarUri,
      },
    })
  }, [areaLocation, avatarUri, availableOnline, fullName])

  const sessionName = profileName?.trim() ?? ''
  const sessionJoined =
    joinAreaLocation(sessionArea.city, sessionArea.country?.name) || null
  const dirty =
    !!avatarUri ||
    fullName.trim() !== sessionName ||
    areaLocation !== sessionJoined ||
    availableOnline !== true

  useCoachCreateProfileLeaveGuard({ dirty: hydrated && dirty, onSaveDraft: saveDraft })

  const openCityModal = useCallback((prefill: string) => {
    setCityDraft(prefill)
    setCityKeyboardH(0)
    setCityModalOpen(true)
    // Focus after the sheet paints so KeyboardAvoidingView can lift with it.
    setTimeout(() => cityInputRef.current?.focus(), 400)
  }, [])

  const closeCityModal = useCallback(() => {
    Keyboard.dismiss()
    setCityModalOpen(false)
    setCityKeyboardH(0)
  }, [])

  /** Only the Done button saves — keyboard return / backdrop do not. */
  const commitCity = useCallback(() => {
    const next = cityDraft.replace(/,/g, '').trim()
    if (!next) return
    Keyboard.dismiss()
    setLocationCity(next)
    setCityModalOpen(false)
    setCityKeyboardH(0)
  }, [cityDraft])

  useEffect(() => {
    if (!cityModalOpen) return
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const onShow = Keyboard.addListener(showEvt, (e) => {
      setCityKeyboardH(e.endCoordinates.height)
    })
    const onHide = Keyboard.addListener(hideEvt, () => setCityKeyboardH(0))
    return () => {
      onShow.remove()
      onHide.remove()
    }
  }, [cityModalOpen])

  const pickAvatar = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (permission.status !== 'granted') {
      Alert.alert(
        t('coachCreateProfile.photoPermissionTitle'),
        t('coachCreateProfile.photoPermissionBody'),
      )
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.9,
      aspect: [1, 1],
    })
    if (result.canceled || !result.assets?.[0]?.uri) return
    setAvatarUri(result.assets[0].uri)
  }, [t])

  const onContinue = useCallback(() => {
    void saveDraft().then(() => navigation.navigate('CoachCreateProfileAbout'))
  }, [navigation, saveDraft])

  const stylesThemed = useMemo(() => getStyles(theme), [theme])
  const canContinue =
    !!avatarUri &&
    fullName.trim().length > 0 &&
    locationCountry != null &&
    locationCity.trim().length > 0

  const locationLabel = areaLocation || t('coachCreateProfile.location')

  return (
    <View style={stylesThemed.root}>
      <KeyboardAwareScrollView
        style={stylesThemed.scroll}
        contentContainerStyle={[
          stylesThemed.scrollInner,
          { paddingBottom: Math.max(28, insets.bottom + 24) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={stylesThemed.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.goBack')}
        >
          <Ionicons name="chevron-back" size={28} color="#86A7D2" />
        </Pressable>

        <Text
          allowFontScaling={false}
          style={[stylesThemed.title, { fontFamily: theme.semiBoldFont ?? theme.mediumFont }]}
        >
          {t('coachCreateProfile.basicInfo')}
        </Text>

        <CoachCreateProfileProgress step={1} style={stylesThemed.progress} />

        <Pressable
          onPress={() => void pickAvatar()}
          style={stylesThemed.avatarWrap}
          accessibilityRole="button"
          accessibilityLabel={t('coachCreateProfile.uploadPhoto')}
        >
          {avatarUri ? (
            <>
              <View style={stylesThemed.avatarRing}>
                <Image source={{ uri: avatarUri }} style={stylesThemed.avatarImage} />
              </View>
              <View style={stylesThemed.cameraBtn} pointerEvents="none">
                <LinearGradient
                  colors={['#00BBFF', '#003CFF', '#0022FF']}
                  locations={[0.0907, 0.7715, 0.9093]}
                  start={UI.gradientStart}
                  end={UI.gradientEnd}
                  style={stylesThemed.cameraFill}
                >
                  <Ionicons name="camera" size={18} color="#FFFFFF" />
                </LinearGradient>
              </View>
            </>
          ) : (
            <Image source={AVATAR_UPLOAD} style={stylesThemed.avatarAsset} resizeMode="contain" />
          )}
        </Pressable>

        <View style={stylesThemed.fields}>
          <CoachCreateProfileFieldFrame selected>
            <View style={styles.fieldRow}>
              <Image source={ICON_USER} style={styles.fieldIcon} resizeMode="contain" />
              <TextInput
                allowFontScaling={false}
                value={fullName}
                onChangeText={setFullName}
                placeholder={t('coachCreateProfile.fullName')}
                placeholderTextColor="#86A7D2"
                style={[styles.fieldInput, { fontFamily: theme.regularFont }]}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
                testID="coach-create-profile-full-name"
              />
            </View>
          </CoachCreateProfileFieldFrame>

          <Pressable
            onPress={() => setCountryPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('coachCreateProfile.location')}
          >
            <CoachCreateProfileFieldFrame selected={false}>
              <View style={styles.fieldRow}>
                <Image source={ICON_LOCATION} style={styles.fieldIcon} resizeMode="contain" />
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.fieldValue,
                    !areaLocation && styles.fieldPlaceholder,
                    { fontFamily: theme.regularFont },
                  ]}
                >
                  {locationLabel}
                </Text>
                <Ionicons name="chevron-down" size={18} color="#86A7D2" />
              </View>
            </CoachCreateProfileFieldFrame>
          </Pressable>
        </View>

        <View style={stylesThemed.onlineRow}>
          <Text
            allowFontScaling={false}
            style={[stylesThemed.onlineLabel, { fontFamily: theme.mediumFont }]}
          >
            {t('coachCreateProfile.availableOnline')}
          </Text>
          <OnlineToggle value={availableOnline} onChange={setAvailableOnline} />
        </View>

        <GlowButton
          label={t('coachCreateProfile.continue')}
          variant="accent"
          onPress={onContinue}
          disabled={!canContinue}
          style={stylesThemed.continue}
          testID="coach-create-profile-continue"
        />
        {/* TEMP: remove before ship — lets us walk the wizard without filling every step. */}
        <TextButton
          label={t('coachCreateProfile.skipDev')}
          onPress={onContinue}
          testID="coach-create-profile-skip"
          style={stylesThemed.skip}
        />
      </KeyboardAwareScrollView>

      <CountryPickerModal
        visible={countryPickerOpen}
        selected={locationCountry}
        onSelect={(country) => {
          setLocationCountry(country)
          setCountryPickerOpen(false)
          // After country, ask for a typed city (same "City, Country" shape as settings).
          openCityModal(locationCity)
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <Modal
        visible={cityModalOpen}
        transparent
        animationType="fade"
        onRequestClose={closeCityModal}
      >
        <View style={styles.cityModalRoot}>
          <Pressable style={styles.cityModalBackdrop} onPress={closeCityModal} />
          <View
            style={[
              styles.cityModalSheet,
              {
                // Lift the sheet above the keyboard (Modal + KAV is unreliable on Android).
                marginBottom: cityKeyboardH,
                paddingBottom: Math.max(16, insets.bottom + 8),
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              style={[
                styles.cityModalTitle,
                { fontFamily: theme.semiBoldFont ?? theme.mediumFont },
              ]}
            >
              {t('coachCreateProfile.city')}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.cityModalHint, { fontFamily: theme.regularFont }]}
            >
              {t('coachCreateProfile.cityHint', {
                country: locationCountry?.name ?? '',
              })}
            </Text>
            <TextInput
              ref={cityInputRef}
              allowFontScaling={false}
              value={cityDraft}
              onChangeText={(v) => setCityDraft(v.replace(/,/g, ''))}
              placeholder={t('coachCreateProfile.cityPlaceholder')}
              placeholderTextColor="#86A7D2"
              style={[styles.cityInput, { fontFamily: theme.regularFont }]}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
              blurOnSubmit
              onSubmitEditing={() => Keyboard.dismiss()}
              testID="coach-create-profile-city"
            />
            <GlowButton
              label={t('coachCreateProfile.done')}
              variant="accent"
              onPress={commitCity}
              disabled={cityDraft.replace(/,/g, '').trim().length === 0}
              style={styles.cityDone}
            />
          </View>
        </View>
      </Modal>
    </View>
  )
}

function getStyles(theme: {
  backgroundColor?: string
  mediumFont?: string
  regularFont?: string
  semiBoldFont?: string
}) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.backgroundColor ?? UI.pageBg,
    },
    scroll: { flex: 1 },
    scrollInner: {
      paddingHorizontal: 20,
      paddingTop: 4,
      alignItems: 'center',
    },
    backBtn: {
      alignSelf: 'flex-start',
      marginBottom: 4,
      marginLeft: -4,
    },
    title: {
      color: '#FFFFFF',
      fontSize: 26,
      lineHeight: 32,
      textAlign: 'center',
      marginBottom: 14,
    },
    progress: {
      marginBottom: 36,
    },
    avatarWrap: {
      width: AVATAR_FRAME_W,
      height: AVATAR_FRAME_H,
      marginTop: 8,
      marginBottom: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarAsset: {
      width: AVATAR_FRAME_W,
      height: AVATAR_FRAME_H,
    },
    avatarRing: {
      width: AVATAR_PHOTO_SIZE,
      height: AVATAR_PHOTO_SIZE,
      borderRadius: AVATAR_PHOTO_SIZE / 2,
      borderWidth: 5,
      borderColor: '#00B8FF',
      overflow: 'hidden',
      backgroundColor: '#061428',
      boxShadow: '0px 0px 18px 0px #00B8FF66',
    },
    avatarImage: {
      width: '100%',
      height: '100%',
    },
    cameraBtn: {
      position: 'absolute',
      right: 6,
      bottom: 4,
      width: CAMERA_SIZE,
      height: CAMERA_SIZE,
      borderRadius: CAMERA_SIZE / 2,
      overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
      boxShadow: '0px 0px 12px 0px #00B8FFAA',
    },
    cameraFill: {
      flex: 1,
      borderRadius: CAMERA_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fields: {
      alignSelf: 'stretch',
      gap: 12,
      marginBottom: 22,
    },
    onlineRow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 28,
      paddingHorizontal: 2,
    },
    onlineLabel: {
      color: '#FFFFFF',
      fontSize: 15,
      lineHeight: 20,
    },
    continue: {
      alignSelf: 'stretch',
    },
    skip: {
      marginTop: 10,
      alignSelf: 'stretch',
    },
  })
}

const styles = StyleSheet.create({
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 55,
    paddingHorizontal: 15,
  },
  fieldIcon: {
    width: 20,
    height: 20,
  },
  fieldInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
  },
  fieldValue: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
  },
  fieldPlaceholder: {
    color: '#86A7D2',
  },
  toggleHit: {
    width: 40,
    height: 20,
  },
  toggleHitOn: {
    boxShadow: '0px 0px 15px 0px #0015D4',
  },
  toggleTrackOff: {
    width: 40,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#0B1F57',
    borderWidth: 1,
    borderColor: 'rgba(0, 102, 255, 0.35)',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  toggleTrackOnShadow: {
    borderWidth: 0,
    // Inset glow on the track; outer glow lives on the hit target so overflow:hidden
    // doesn't clip it.
    boxShadow: '0px 0px 16px 0px #35C7FF inset',
  },
  toggleThumb: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 1px 3px 0px rgba(0,0,0,0.35)',
  },
  cityModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  cityModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  cityModalSheet: {
    backgroundColor: '#030A17',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: '#07256D',
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  cityModalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 26,
    marginBottom: 6,
  },
  cityModalHint: {
    color: '#86A7D2',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  cityInput: {
    alignSelf: 'stretch',
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#07256D',
    backgroundColor: '#041028',
    paddingHorizontal: 14,
    color: '#FFFFFF',
    fontSize: 15,
    marginBottom: 16,
  },
  cityDone: {
    alignSelf: 'stretch',
  },
})
