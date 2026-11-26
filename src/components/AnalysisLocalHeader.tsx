import { useContext } from 'react'
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ThemeContext } from '../context'
import { HEADER_BELOW_CONTENT_GAP, PAGE_TOP_EXTRA_PADDING } from '../../constants'
import { profileImageSource } from '../lib/defaultProfilePicture'
import { useCoachAssistant } from '../context/CoachAssistantContext'

const HEADER_HEIGHT = 44
const HORIZONTAL_PADDING = 16
const HEADER_BOTTOM_STROKE = 'rgba(0, 102, 255, 0.3)'
const BACK_CHEVRON = '#86A7D2'

type Props = {
  title: string
  onBack: () => void
  profileImageUri?: string | null
  onProfilePress?: () => void
}

/** Page-local shell: back + title left, profile avatar right. No notifs / settings / PRO. */
export function AnalysisLocalHeader({
  title,
  onBack,
  profileImageUri,
  onProfilePress,
}: Props) {
  const insets = useSafeAreaInsets()
  const { theme } = useContext(ThemeContext)
  const { reportHeaderHeight } = useCoachAssistant()
  const bgBottom = theme.backgroundColor ?? '#030A17'
  const horizontalPadding = Math.max(HORIZONTAL_PADDING, insets.left, insets.right)

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => reportHeaderHeight(e.nativeEvent.layout.height)}
    >
      <LinearGradient
        pointerEvents="none"
        colors={['#071D47', bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + PAGE_TOP_EXTRA_PADDING,
            paddingLeft: horizontalPadding,
            paddingRight: horizontalPadding,
          },
        ]}
      >
        <View style={styles.leftRow}>
          <TouchableOpacity
            style={styles.backButton}
            activeOpacity={0.8}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            testID="analysis-local-header-back"
          >
            <Ionicons name="chevron-back" size={26} color={BACK_CHEVRON} />
          </TouchableOpacity>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.title, { fontFamily: theme.semiBoldFont }]}
            testID="analysis-local-header-title"
          >
            {title}
          </Text>
        </View>
        {onProfilePress ? (
          <TouchableOpacity
            style={styles.avatarWrap}
            activeOpacity={0.8}
            onPress={onProfilePress}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            testID="analysis-local-header-profile"
          >
            <Image
              source={profileImageSource(profileImageUri)}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.avatarWrap}>
            <Image
              source={profileImageSource(profileImageUri)}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          </View>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    zIndex: 100,
    overflow: 'visible',
    borderBottomWidth: 1,
    borderBottomColor: HEADER_BOTTOM_STROKE,
    elevation: 0,
    shadowOpacity: 0,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: HEADER_HEIGHT,
    paddingBottom: 8 + HEADER_BELOW_CONTENT_GAP,
    backgroundColor: 'transparent',
    gap: 12,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 4,
    paddingRight: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
  },
  title: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 22,
  },
  avatarWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 94, 255, 0.35)',
    borderWidth: 1.5,
    borderColor: 'rgba(0, 187, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 36,
    height: 36,
  },
})
