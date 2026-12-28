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
  useWindowDimensions,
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
import { GlowButton, UI } from '../components/ui'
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
import {
  DEFAULT_PROFILE_PICTURE,
  hasProfileImage,
} from '../lib/defaultProfilePicture'
import type { YouTabStackParamList } from '../navigation/types'

const ICON_USER = require('../../assets/coachs/create-profile/icon-user.png')
const ICON_LOCATION = require('../../assets/coachs/create-profile/icon-location.png')
const ICON_CAMERA = require('../../assets/coachsignup/camra.png')
/** CSS 102.5° → LinearGradient endpoints. */
const CAMERA_GRAD_START = { x: 0.01, y: 0.39 }
const CAMERA_GRAD_END = { x: 0.99, y: 0.61 }

type Nav = NativeStackNavigationProp<YouTabStackParamList, 'CoachCreateProfileBasicInfo'>

const TOGGLE_ON = {
  colors: ['#00BBFF', '#003CFF', '#0022FF'] as const,
  locations: [0.0907, 0.7715, 0.9093] as const,
  start: UI.gradientStart,
  end: UI.gradientEnd,
}
/** Ring diameter; scales lightly with phone width. */
const AVATAR_PHOTO_BASE = 188
const AVATAR_RING_BORDER = 5
const CAMERA_SIZE_BASE = 48
/** Bottom-right on the ring; y-down coords so +sin is downward. */
const CAMERA_ANGLE_RAD = (45 * Math.PI) / 180

/**
 * Place the camera so the ring stroke runs through the button center.
 * All sizes scale together so the alignment holds across phone widths.
 */
function avatarCameraOffset(
  frameW: number,
  frameH: number,
  photoSize: number,
  cameraSize: number,
  border: number,
) {
  const r = photoSize / 2 - border / 2
  const cx = frameW / 2 + r * Math.cos(CAMERA_ANGLE_RAD)
  const cy = frameH / 2 + r * Math.sin(CAMERA_ANGLE_RAD)
  return { left: cx - cameraSize / 2, top: cy - cameraSize / 2 }
}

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
  const { profileName, profileAreaLocation, profileImageUri } = useSessionData()

  const sessionArea = useMemo(
    () => splitAreaLocation(profileAreaLocation),
    [profileAreaLocation],
  )
  const sessionAvatarUri = hasProfileImage(profileImageUri) ? profileImageUri!.trim() : null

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
  /** Local pick / draft URI; falls back to the account profile photo when empty. */
  const [avatarUri, setAvatarUri] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const cityInputRef = useRef<TextInput>(null)
  /** Once the user edits the name, an empty field must stay empty so they can retype. */
  const nameEditedRef = useRef(false)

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
    if (nameEditedRef.current) return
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

  /** Local pick, else the account photo already on the profile. */
  const resolvedAvatarUri = avatarUri ?? sessionAvatarUri

  const saveDraft = useCallback(async () => {
    await saveCoachCreateProfileDraft({
      basic: {
        fullName: fullName.trim(),
        areaLocation,
        availableOnline,
        avatarUri: resolvedAvatarUri,
      },
    })
  }, [areaLocation, availableOnline, fullName, resolvedAvatarUri])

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

  const { width: winW } = useWindowDimensions()
  /** Scale from a ~390pt phone so the ring/button stay aligned on larger/smaller screens. */
  const avatarScale = Math.min(1.12, Math.max(0.88, winW / 390))
  const avatarLayout = useMemo(() => {
    // Frame matches the ring (not the old tall asset box) so vertical gaps stay tight.
    const photoSize = Math.round(AVATAR_PHOTO_BASE * avatarScale)
    const frameW = photoSize
    const frameH = photoSize
    const cameraSize = Math.round(CAMERA_SIZE_BASE * avatarScale)
    const border = Math.max(4, Math.round(AVATAR_RING_BORDER * avatarScale))
    const cameraPos = avatarCameraOffset(frameW, frameH, photoSize, cameraSize, border)
    return { frameW, frameH, photoSize, cameraSize, border, cameraPos }
  }, [avatarScale])

  const stylesThemed = useMemo(() => getStyles(theme, avatarLayout), [theme, avatarLayout])
  // City is only collected in a post-country modal (not a field on this page), so it is not required to continue.
  const canContinue =
    !!resolvedAvatarUri && fullName.trim().length > 0 && locationCountry != null
  const avatarSource = resolvedAvatarUri
    ? { uri: resolvedAvatarUri }
    : DEFAULT_PROFILE_PICTURE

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
          <View style={stylesThemed.avatarRing}>
            <Image source={avatarSource} style={stylesThemed.avatarImage} />
          </View>
          <View style={stylesThemed.cameraBtn} pointerEvents="none">
            <LinearGradient
              colors={['#00BBFF', '#003CFF', '#0022FF']}
              locations={[0.0907, 0.7715, 0.9093]}
              start={CAMERA_GRAD_START}
              end={CAMERA_GRAD_END}
              style={stylesThemed.cameraFill}
            >
              <Image source={ICON_CAMERA} style={stylesThemed.cameraIcon} resizeMode="contain" />
            </LinearGradient>
          </View>
        </Pressable>

        <View style={stylesThemed.fields}>
          <CoachCreateProfileFieldFrame selected>
            <View style={styles.fieldRow}>
              <Image source={ICON_USER} style={styles.fieldIcon} resizeMode="contain" />
              <TextInput
                allowFontScaling={false}
                value={fullName}
                onChangeText={(value) => {
                  nameEditedRef.current = true
                  setFullName(value)
                }}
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
                <Ionicons name="chevron-down" size={18} color="#006FFF" />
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

function getStyles(
  theme: {
    backgroundColor?: string
    mediumFont?: string
    regularFont?: string
    semiBoldFont?: string
  },
  avatar: {
    frameW: number
    frameH: number
    photoSize: number
    cameraSize: number
    border: number
    cameraPos: { left: number; top: number }
  },
) {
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
      marginBottom: 24,
    },
    avatarWrap: {
      width: avatar.frameW,
      height: avatar.frameH,
      marginTop: 0,
      marginBottom: 24,
      alignItems: 'center',
      justifyContent: 'center',
      // Camera badge sits on the ring edge and may overhang the box.
      overflow: 'visible',
    },
    avatarRing: {
      width: avatar.photoSize,
      height: avatar.photoSize,
      borderRadius: avatar.photoSize / 2,
      borderWidth: avatar.border,
      borderColor: '#006FFF',
      overflow: 'hidden',
      backgroundColor: '#061428',
      boxShadow: '0px 0px 18px 0px #006FFF66',
    },
    avatarImage: {
      width: '100%',
      height: '100%',
    },
    cameraBtn: {
      position: 'absolute',
      left: avatar.cameraPos.left,
      top: avatar.cameraPos.top,
      width: avatar.cameraSize,
      height: avatar.cameraSize,
      borderRadius: avatar.cameraSize / 2,
      overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
      boxShadow: '0px 0px 15px 0px #0015D4',
    },
    cameraFill: {
      flex: 1,
      borderRadius: avatar.cameraSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: 'inset 0px 0px 16px 0px #35C7FF',
    },
    cameraIcon: {
      width: Math.round(avatar.cameraSize * 0.48),
      height: Math.round(avatar.cameraSize * 0.48),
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
