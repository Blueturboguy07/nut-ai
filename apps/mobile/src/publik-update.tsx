import { requireOptionalNativeModule } from 'expo'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Platform, Pressable, StyleSheet, Switch, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from './theme/ThemeProvider'
import { radius, space, tap, type } from './theme/tokens'

/**
 * Updates on Android, from publikhq.com. PublikUpdate.java (modules/publik-launch) asks, downloads,
 * checks and installs. This file shows its state, and tells it when the app may not close.
 * On an iPhone nothing of it shows: Iris installs the updates there.
 */
export interface UpdateState {
  /** false: the app came from a store. */
  offered: boolean
  /** The card shows on Home. */
  card: boolean
  /** The same on Profile, where the person asked. */
  settings: boolean
  step: 'none' | 'ready' | 'allow' | 'loading' | 'installing' | 'failed' | 'updated'
  title: string
  detail: string
  /** In percent. */
  progress: number
  /** The version, or the answer to "Check for updates". */
  line: string
  automatic: boolean
  automaticDetail: string
}
type Act = 'state' | 'update' | 'later' | 'ok' | 'check' | 'automatic' | 'by hand'

const phone =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{
        act(what: Act): Promise<string>
        free(yes: boolean): void
        addListener(event: 'change', hear: (e: { state: string }) => void): unknown
      }>('PublikUpdate')
    : null

let state: UpdateState = { offered: false, card: false, settings: false, step: 'none', title: '', detail: '', progress: 0, line: '', automatic: true, automaticDetail: '' }
const views = new Set<() => void>()
const hear = (json: string) => {
  state = JSON.parse(json) as UpdateState
  views.forEach((f) => f())
}
const act = (what: Act) => void phone?.act(what).then(hear, () => undefined)
phone?.addListener('change', (e) => hear(e.state))
act('state')

const useUpdate = () =>
  useSyncExternalStore((f) => { views.add(f); return () => views.delete(f) }, () => state, () => state)

/** For Profile. */
export function useUpdates(): { offered: boolean; line: string; check: () => void } {
  const { offered, line } = useUpdate()
  return { offered, line, check: () => act('check') }
}

/**
 * true: nothing runs or stands open that ends when Android closes the app. Everything on the disk is written at once
 * (SQLite), so no change waits. null: another page says it.
 */
export function useUpdateFree(free: boolean | null): void {
  useEffect(() => {
    if (free === null) return
    phone?.free(free)
    return () => phone?.free(false)
  }, [free])
}

/** "Version X is ready", and the steps after it. Nothing while there is nothing to say. */
export function UpdateCard({ always, style }: { always?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme()
  const now = useUpdate()
  // "Updated to X" stays until OK, and does not come again after the next start.
  const [done, setDone] = useState<UpdateState | null>(null)
  const told = useRef(false)
  useEffect(() => {
    if (now.step !== 'updated' || told.current) return
    told.current = true
    setDone(now)
    act('ok')
  }, [now])

  const s = done ?? now
  if (!done && (!now.offered || !(always ? now.settings : now.card))) return null
  const button = (label: string, press: () => void, main = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      style={[tap, styles.button, { backgroundColor: main ? theme.text : 'transparent' }]}
    >
      <Text style={[type.bodyStrong, { color: main ? theme.bg : theme.text }]}>{label}</Text>
    </Pressable>
  )
  return (
    <View accessibilityLiveRegion="polite" style={[styles.card, { backgroundColor: theme.bgSunken }, style]}>
      <Text style={[type.bodyStrong, { color: theme.text }]}>{s.title}</Text>
      {s.detail ? <Text numberOfLines={6} style={[type.caption, { color: theme.textMuted, marginTop: space.xs, lineHeight: 19 }]}>{s.detail}</Text> : null}
      {s.step === 'loading' ? (
        <View style={[styles.bar, { backgroundColor: theme.ringTrack }]}>
          <View style={{ width: `${s.progress}%`, height: 6, backgroundColor: theme.text }} />
        </View>
      ) : null}
      {s.step === 'loading' || s.step === 'installing' ? null : (
        <View style={styles.buttons}>
          {s.step === 'updated' || s.step === 'failed' ? (
            button('OK', () => (done ? setDone(null) : act('ok')))
          ) : (
            <>
              {button('Later', () => act('later'))}
              {button(s.step === 'allow' ? 'Open settings' : 'Update', () => act('update'), true)}
            </>
          )}
        </View>
      )}
    </View>
  )
}

export function UpdateSwitch({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme()
  const now = useUpdate()
  return (
    <>
      <View style={[style, { borderBottomWidth: 0 }]}>
        <Text style={[type.body, { color: theme.text, flex: 1 }]}>Update automatically</Text>
        <Switch accessibilityLabel="Update automatically" value={now.automatic} onValueChange={(on) => act(on ? 'automatic' : 'by hand')} />
      </View>
      <Text style={[type.caption, { color: theme.textFaint, paddingHorizontal: space.lg, paddingBottom: space.lg, lineHeight: 18 }]}>
        {now.automaticDetail}
      </Text>
    </>
  )
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, padding: space.lg, borderRadius: radius.xl },
  bar: { height: 6, borderRadius: 3, marginTop: space.md, overflow: 'hidden' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.sm },
  button: { paddingHorizontal: space.lg, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
})
