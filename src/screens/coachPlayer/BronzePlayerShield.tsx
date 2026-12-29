import { useContext, useId } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { Asset } from 'expo-asset'
import Svg, { ClipPath, Defs, G, Image as SvgImage, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg'
import { ThemeContext } from '../../context'
import { LocalSvgAsset } from '../../components/LocalSvgAsset'
import {
  CURVE_PATH,
  LINE_PATH_A,
  LINE_PATH_B,
  LOWER_PATH,
  PHOTO_MASK,
  SHEEN_PATH,
  SHIELD_PATH,
  VB_H,
  VB_W,
  VB_X,
  VB_Y,
  VIGNETTE_PATH,
} from '../../components/PremiumCoachShield'
import { shieldFlagSource } from '../../components/shieldCardFlags'

const DEFAULT_PROFILE_PHOTO = require('../../../assets/shield-card/defultimg.png')
const XEVO_WHITE = require('../../../assets/coach-player/xevo-white.svg')
const GLOW = 14

export function BronzePlayerShield({
  width,
  name,
  imageUri,
  flagCode,
  score,
  scoreLabel,
}: {
  width: number
  name: string
  imageUri: string | null
  flagCode: string | null
  score: number | null
  scoreLabel: string
}) {
  const { theme } = useContext(ThemeContext)
  const height = Math.round((width * VB_H) / VB_W)
  const k = width / VB_W
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (s: string) => `bronze${s}${uid}`
  const photoUri = imageUri?.trim() || Asset.fromModule(DEFAULT_PROFILE_PHOTO).uri
  const bold = theme.boldFont ?? theme.semiBoldFont
  const flagW = 11.5 * k
  const logoW = 25 * k

  return (
    <View style={{ width, height }} pointerEvents="none">
      <Svg
        width={width + GLOW * 2}
        height={height + GLOW * 2}
        style={{ position: 'absolute', left: -GLOW, top: -GLOW }}
        viewBox={`${VB_X - GLOW / k} ${VB_Y - GLOW / k} ${VB_W + (GLOW * 2) / k} ${VB_H + (GLOW * 2) / k}`}
      >
        <Defs>
          <LinearGradient id={id('base')} x1="25.4" y1="25.4" x2="152.5" y2="194.2" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#E2B39E" />
            <Stop offset="0.4" stopColor="#BF8C60" />
            <Stop offset="1" stopColor="#8D4B28" />
          </LinearGradient>
          <LinearGradient id={id('lower')} x1="25.4" y1="117.7" x2="152.5" y2="194.2" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#D9A57C" />
            <Stop offset="0.28" stopColor="#C18A5B" />
            <Stop offset="0.62" stopColor="#9A5A2A" />
            <Stop offset="0.85" stopColor="#8D4B28" />
            <Stop offset="1" stopColor="#C08C6C" />
          </LinearGradient>
          <LinearGradient id={id('sheen')} x1="88.7" y1="120" x2="88.7" y2="170" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#E2B39E" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#E2B39E" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient
            id={id('vig')}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(88.94 60.65) rotate(90) scale(105.29 105.29)"
          >
            <Stop offset="0.2" stopColor="#000000" stopOpacity="0" />
            <Stop offset="0.8" stopColor="#000000" stopOpacity="0.4" />
            <Stop offset="1" stopColor="#8D4B28" stopOpacity="0.35" />
          </RadialGradient>
          <LinearGradient id={id('border')} x1="22.8" y1="-3" x2="142" y2="200.4" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#E2B39E" />
            <Stop offset="0.303" stopColor="#BF8C60" />
            <Stop offset="0.63" stopColor="#8D4B28" />
            <Stop offset="1" stopColor="#E2B39E" />
          </LinearGradient>
          <ClipPath id={id('photo')}>
            <Path d={PHOTO_MASK} />
          </ClipPath>
        </Defs>
        {[18, 13, 9, 6, 3.5].map((w) => (
          <Path key={w} d={SHIELD_PATH} fill="none" stroke="#D9823F" strokeOpacity={0.07} strokeWidth={w} />
        ))}
        <Path d={SHIELD_PATH} fill={`url(#${id('base')})`} />
        <Path d={LOWER_PATH} fill={`url(#${id('lower')})`} />
        <Path d={SHEEN_PATH} fill={`url(#${id('sheen')})`} />
        <Path d={CURVE_PATH} fill="#E2B39E" opacity={0.6} />
        <G opacity={0.16}>
          <Path d={LINE_PATH_A} fill="#E2B39E" />
          <Path d={LINE_PATH_B} fill="#E2B39E" />
        </G>
        <G clipPath={`url(#${id('photo')})`}>
          <SvgImage
            href={{ uri: photoUri }}
            x={25.397}
            y={21.2}
            width={127.086}
            height={104.028}
            preserveAspectRatio={imageUri ? 'xMidYMid slice' : 'xMidYMid meet'}
          />
        </G>
        <Path d={VIGNETTE_PATH} fill={`url(#${id('vig')})`} />
        <Path d={SHIELD_PATH} fill="none" stroke={`url(#${id('border')})`} strokeWidth={1.08} />
      </Svg>

      <View style={[styles.score, { top: 20 * k, right: 9 * k }]}>
        <Text allowFontScaling={false} style={[styles.white, { fontFamily: bold, fontSize: 25 * k, lineHeight: 27 * k }]}>
          {score ?? '—'}
        </Text>
        <Text allowFontScaling={false} style={[styles.white, { fontFamily: theme.mediumFont, fontSize: 6.5 * k, lineHeight: 8 * k }]}>
          {scoreLabel}
        </Text>
      </View>

      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[
          styles.white,
          styles.name,
          { top: 105 * k, left: 8 * k, right: 8 * k, fontFamily: theme.semiBoldFont, fontSize: 11 * k, lineHeight: 14 * k },
        ]}
      >
        {name}
      </Text>
      <Image
        source={shieldFlagSource(flagCode)}
        resizeMode="cover"
        style={{ position: 'absolute', width: flagW, height: flagW / 1.43, left: (width - flagW) / 2, top: 126 * k, borderRadius: 1 }}
      />
      <View style={{ position: 'absolute', left: (width - logoW) / 2, top: 146 * k, opacity: 0.75 }}>
        <LocalSvgAsset assetModule={XEVO_WHITE} width={logoW} height={(logoW * 52) / 145} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  score: { position: 'absolute', alignItems: 'center' },
  white: { color: '#FFFFFF', textAlign: 'center' },
  name: { position: 'absolute' },
})
