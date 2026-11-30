import React, { useEffect, useMemo, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
  type ListRenderItemInfo,
} from 'react-native'

const ITEM_H = 40
const VISIBLE = 5
const PAD = ((VISIBLE - 1) / 2) * ITEM_H
/** Short loop — enough to feel infinite without freezing on open. */
const LOOP_COPIES = 3

type Props = {
  values: readonly (string | number)[]
  selectedIndex: number
  onChangeIndex: (index: number) => void
  width?: number
  fontFamily?: string
  pad?: boolean
  loop?: boolean
}

type Row = { key: string; value: string | number; logical: number; abs: number }

function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}

/**
 * Apple-style snap wheel. FlatList + short loop keeps open cost low
 * (minutes = 3×60 rows, not thousands of Views).
 */
export function CoachCreateProfileWheelColumn({
  values,
  selectedIndex,
  onChangeIndex,
  width = 72,
  fontFamily,
  pad = false,
  loop = false,
}: Props) {
  const n = values.length
  const midCopy = Math.floor(LOOP_COPIES / 2)
  const listRef = useRef<FlatList<Row>>(null)
  const indexRef = useRef(selectedIndex)
  const absRef = useRef(loop ? midCopy * n + selectedIndex : selectedIndex)
  const syncingRef = useRef(false)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(false)

  const rows = useMemo<Row[]>(() => {
    if (!loop || n === 0) {
      return values.map((value, logical) => ({
        key: `s-${logical}`,
        value,
        logical,
        abs: logical,
      }))
    }
    const out: Row[] = []
    for (let c = 0; c < LOOP_COPIES; c++) {
      for (let logical = 0; logical < n; logical++) {
        const abs = c * n + logical
        out.push({ key: `${c}-${logical}`, value: values[logical]!, logical, abs })
      }
    }
    return out
  }, [loop, n, values])

  function beginSync(ms = 100) {
    syncingRef.current = true
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(() => {
      syncingRef.current = false
      syncTimer.current = null
    }, ms)
  }

  function scrollToAbs(abs: number, animated: boolean) {
    absRef.current = abs
    beginSync()
    listRef.current?.scrollToOffset({ offset: abs * ITEM_H, animated })
  }

  function recenterIfNeeded(abs: number) {
    if (!loop || n === 0) return
    const copy = Math.floor(abs / n)
    if (copy <= 0 || copy >= LOOP_COPIES - 1) {
      const logical = mod(abs, n)
      scrollToAbs(midCopy * n + logical, false)
    }
  }

  useEffect(() => {
    if (selectedIndex === indexRef.current) return
    indexRef.current = selectedIndex
    const abs = loop ? midCopy * n + selectedIndex : selectedIndex
    scrollToAbs(abs, false)
  }, [selectedIndex, loop, midCopy, n])

  useEffect(() => {
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current)
    }
  }, [])

  function settle(offsetY: number) {
    if (syncingRef.current) return
    let abs = Math.round(offsetY / ITEM_H)
    abs = Math.max(0, Math.min(rows.length - 1, abs))
    const logical = loop ? mod(abs, n) : abs
    const target = abs * ITEM_H

    if (logical === indexRef.current) {
      if (Math.abs(offsetY - target) > 1) {
        beginSync()
        listRef.current?.scrollToOffset({ offset: target, animated: true })
      }
      recenterIfNeeded(abs)
      return
    }

    indexRef.current = logical
    absRef.current = abs
    beginSync()
    listRef.current?.scrollToOffset({ offset: target, animated: true })
    onChangeIndex(logical)
    setTimeout(() => recenterIfNeeded(abs), 120)
  }

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    settle(e.nativeEvent.contentOffset.y)
  }

  function onListLayout() {
    if (mountedRef.current) return
    mountedRef.current = true
    const abs = loop ? midCopy * n + indexRef.current : indexRef.current
    scrollToAbs(abs, false)
  }

  const renderItem = ({ item }: ListRenderItemInfo<Row>) => {
    const on = item.logical === selectedIndex
    const label =
      typeof item.value === 'number'
        ? pad
          ? String(item.value).padStart(2, '0')
          : String(item.value)
        : item.value
    return (
      <View style={styles.item}>
        <Text
          allowFontScaling={false}
          style={[styles.label, on && styles.labelOn, fontFamily ? { fontFamily } : null]}
        >
          {label}
        </Text>
      </View>
    )
  }

  const spacer = useMemo(() => <View style={{ height: PAD }} />, [])

  return (
    <View style={[styles.wrap, { width }]}>
      <View style={styles.highlight} pointerEvents="none" />
      <FlatList
        ref={listRef}
        data={rows}
        extraData={selectedIndex}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        snapToAlignment="start"
        disableIntervalMomentum
        decelerationRate="fast"
        nestedScrollEnabled
        getItemLayout={(_, index) => ({ length: ITEM_H, offset: ITEM_H * index, index })}
        windowSize={3}
        initialNumToRender={VISIBLE + 2}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={false}
        ListHeaderComponent={spacer}
        ListFooterComponent={spacer}
        onLayout={onListLayout}
        onMomentumScrollEnd={onScrollEnd}
        onScrollEndDrag={(e) => {
          const vy = e.nativeEvent.velocity?.y ?? 0
          if (Math.abs(vy) < 0.05) onScrollEnd(e)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    height: ITEM_H * VISIBLE,
    overflow: 'hidden',
  },
  highlight: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: PAD,
    height: ITEM_H,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 184, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(0, 184, 255, 0.35)',
    zIndex: 1,
  },
  item: {
    height: ITEM_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: 'rgba(134, 167, 210, 0.55)',
    fontSize: 18,
  },
  labelOn: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
  },
})

export const WHEEL_ITEM_H = ITEM_H
