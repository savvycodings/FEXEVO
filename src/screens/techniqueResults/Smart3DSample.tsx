import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { Asset } from 'expo-asset'
import * as FileSystem from 'expo-file-system/legacy'
import { WebView } from 'react-native-webview'
import { sampleAsset, sampleBytes, sampleMd5, sampleRevision } from './smart3dSampleAsset'

const palette = {
  stage: '#030A17', panel: '#020A1C', border: '#0066FF', action: '#0048FF',
  selected: '#7AECFF', text: '#FFFFFF', muted: '#BFE6FF',
}

let preparing: Promise<string> | undefined
async function checkDocument(uri: string) {
  const info = await FileSystem.getInfoAsync(uri)
  if (!info.exists || info.isDirectory || info.size !== sampleBytes) return false
  const checked = await FileSystem.getInfoAsync(uri, { md5: true })
  return checked.exists && checked.md5?.toLowerCase() === sampleMd5
}
async function prepareDocument() {
  if (!FileSystem.cacheDirectory) throw new Error('Local storage is unavailable.')
  const file = FileSystem.cacheDirectory + 'axevo-360-' + sampleRevision + '.html'
  if (await checkDocument(file)) return file
  let asset = Asset.fromModule(sampleAsset)
  // Expo can retain a downloaded Asset instance after the OS evicts its cached file.
  // Refresh only our copy so another screen can keep using its own Asset instance.
  if (asset.downloaded && (!asset.localUri || !(await checkDocument(asset.localUri)))) {
    asset = new Asset({ name: asset.name, type: asset.type, uri: asset.uri, hash: asset.hash })
    asset.downloaded = false
    asset.localUri = null
  }
  await asset.downloadAsync()
  if (!asset.localUri) throw new Error('The sample asset is unavailable.')
  // Keep the HTML, model and textures in one local document, including during offline use.
  // A .html extension also gives both native WebViews the correct MIME type.
  const staging = file + '.' + Date.now() + '.tmp'
  try {
    await FileSystem.copyAsync({ from: asset.localUri, to: staging })
    if (!(await checkDocument(staging))) throw new Error('The sample asset failed verification.')
    await FileSystem.deleteAsync(file, { idempotent: true })
    await FileSystem.moveAsync({ from: staging, to: file })
  } finally {
    await FileSystem.deleteAsync(staging, { idempotent: true }).catch(() => undefined)
  }
  return file
}
function documentUri() {
  if (!preparing) preparing = prepareDocument().finally(() => { preparing = undefined })
  return preparing
}

type Props = { onClose?: () => void; fontFamily?: string }
export function Smart3DSample({ onClose, fontFamily }: Props) {
  const web = useRef<WebView<object>>(null)
  const [uri, setUri] = useState<string>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    documentUri().then(path => { if (active) setUri(path) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [attempt])
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') web.current?.injectJavaScript('window.AXEVO_PAUSE?.(); true;')
    })
    return () => sub.remove()
  }, [])

  const font = fontFamily ? { fontFamily } : undefined
  return (
    <View style={styles.screen}>
      <View style={styles.bar}>
        <Text accessibilityRole="header" style={[styles.heading, font]}>AXEVO · 360° Vision</Text>
        {onClose && <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
          <Text style={[styles.label, font]}>Close</Text>
        </Pressable>}
      </View>
      {error ? <View style={styles.center}>
        <Text style={[styles.message, font]}>The sample could not load.</Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
          setError(false); setUri(undefined); setAttempt(value => value + 1)
        }}><Text style={[styles.label, font]}>Try again</Text></Pressable>
      </View> : !uri ? <View style={styles.center}><ActivityIndicator color={palette.selected} />
        <Text style={[styles.message, font]}>Opening the sample swing…</Text></View> :
        <WebView<object> key={attempt} ref={web} source={{ uri }} style={styles.web}
          originWhitelist={['file://*', 'about:blank']}
          onShouldStartLoadWithRequest={request => request.url === uri || request.url === 'about:blank'}
          javaScriptEnabled allowFileAccess allowingReadAccessToURL={uri}
          allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
          setSupportMultipleWindows={false} showsHorizontalScrollIndicator={false}
          bounces={false} overScrollMode="never" automaticallyAdjustContentInsets={false}
          onError={() => setError(true)} onRenderProcessGone={() => setError(true)}
          onContentProcessDidTerminate={() => setError(true)}
          onMessage={event => {
            try {
              if (JSON.parse(event.nativeEvent.data).type === 'viewer-error') setError(true)
            } catch { /* Ignore messages outside the local viewer protocol. */ }
          }}
        />}
    </View>
  )
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.stage },
  bar: { minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: palette.panel, borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth },
  heading: { color: palette.text, fontWeight: '700', fontSize: 17 },
  button: { minHeight: 44, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.action },
  label: { color: palette.text, fontWeight: '600' },
  center: { flex: 1, gap: 12, alignItems: 'center', justifyContent: 'center', padding: 20 },
  message: { color: palette.muted, textAlign: 'center' },
  web: { flex: 1, backgroundColor: palette.stage },
})
