import type { ReactNode } from 'react'
import { StyleSheet, TouchableOpacity, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'

export const TOOL_ICONS = {
  undo: require('../../../assets/videoanalysis/editor/back.svg'),
  redo: require('../../../assets/videoanalysis/editor/forward.svg'),
  zoomIn: require('../../../assets/videoanalysis/editor/zoomin.svg'),
  zoomOut: require('../../../assets/videoanalysis/editor/zoomout.svg'),
  saveGood: require('../../../assets/videoanalysis/editor/savegoodcomment.svg'),
  saveBad: require('../../../assets/videoanalysis/editor/savebadcomment.svg'),
  bin: require('../../../assets/videoanalysis/editor/bin.svg'),
}

const IDLE_BG = '#041641'
const IDLE_FG = '#86A7D2'
const ACTIVE_BG = '#00B8FF'
const ACTIVE_FG = '#000000'

export function ToolGroup({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>
}

export function ToolButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: number
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={disabled ? styles.disabled : undefined}
    >
      <LocalSvgAsset assetModule={icon} width={32} height={32} />
    </TouchableOpacity>
  )
}

export function ToolToggle({
  kind,
  active,
  label,
  onPress,
}: {
  kind: 'pencil' | 'eraser'
  active: boolean
  label: string
  onPress: () => void
}) {
  const fg = active ? ACTIVE_FG : IDLE_FG
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={[styles.toggle, { backgroundColor: active ? ACTIVE_BG : IDLE_BG }]}
    >
      {kind === 'eraser' ? (
        <Svg width={32} height={32} viewBox="0 0 32 32" fill="none">
          <Path
            d="M18.4929 17.8841L21.2092 15.1108C22.2362 14.0622 22.7498 13.538 22.75 12.8876C22.7501 12.2372 22.2369 11.7126 21.2105 10.6634L20.6532 10.0937C19.6139 9.03134 19.0942 8.5002 18.447 8.5C17.7999 8.49981 17.28 9.03053 16.2403 10.092L16.2399 10.0923L13.5534 12.8352L10.6352 15.818L10.6352 15.8181C9.75791 16.7148 9.31927 17.1631 9.25947 17.7101C9.24684 17.8257 9.24684 17.9424 9.25947 18.058C9.31926 18.6049 9.75784 19.0532 10.635 19.9499L10.6352 19.9501L10.747 20.0643C11.2154 20.5431 11.4496 20.7825 11.7298 20.9433C11.8927 21.0368 12.0661 21.1101 12.2463 21.1615C12.5562 21.25 12.8886 21.25 13.5534 21.25C14.2183 21.25 14.5507 21.25 14.8606 21.1615C15.0407 21.1101 15.2142 21.0368 15.3771 20.9433C15.6573 20.7825 15.8916 20.5431 16.3598 20.0643L18.4929 17.8841ZM13.5534 12.8352L18.4929 17.8841"
            stroke={fg}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path d="M14.5 23.5H22.75" stroke={fg} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : (
        <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
          <Path
            d="M10.85 2.15a1.2 1.2 0 0 1 1.7 0l1.3 1.3a1.2 1.2 0 0 1 0 1.7L6.2 12.8 3.2 13.5l.7-3L10.85 2.15Z"
            stroke={fg}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <Path d="M9.7 3.3 12.7 6.3" stroke={fg} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      )}
    </TouchableOpacity>
  )
}

export function ColorDot({
  color,
  selected,
  label,
  onPress,
}: {
  color: string
  selected: boolean
  label: string
  onPress: () => void
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[styles.colorRing, selected && styles.colorRingOn]}
    >
      <View style={[styles.colorDot, { backgroundColor: color }]} />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#030A17',
  },
  disabled: { opacity: 0.4 },
  toggle: { width: 32, height: 32, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  colorRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRingOn: { borderColor: '#00B8FF' },
  colorDot: { width: 18, height: 18, borderRadius: 9 },
})
