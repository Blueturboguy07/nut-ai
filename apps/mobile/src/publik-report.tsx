/* eslint-disable @typescript-eslint/no-require-imports */
// "Report a Bug" for React Native 0.74 or later and Expo (publik). It needs react-native-safe-area-context.
// Change only the part "Your app".
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { BackHandler, DeviceEventEmitter, Dimensions, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Settings, Text, TextInput, View, useColorScheme, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import Storage from 'expo-sqlite/kv-store'
import { PUBLIK_TEST_HOOKS } from './build-flags'
import { loadCredential } from './inference/credentials'
import { publikBuildConfig } from './inference/publik'
import { APP_NAME } from './inference/publik-copy'
import { APP_SLUG, APP_VERSION, originOf } from './inference/publik-core'
import { darkTheme, lightTheme } from './theme/tokens'

// ---- Your app ----
/** The publik install key (pk_...), when the app has one. */
const installKey = async (): Promise<string | null | undefined> => (await loadCredential('publik'))?.value
const useDark = () => useColorScheme() === 'dark'
/** Background and text, with 6 digits. */
const COLORS = { light: [lightTheme.bg, lightTheme.text], dark: [darkTheme.bg, darkTheme.text] }
/** A CI test build sends to its own test server. Every other build sends to publikhq.com. */
const ORIGIN = PUBLIK_TEST_HOOKS ? originOf(publikBuildConfig().baseUrl) : undefined
/** The app's own settings store, for "the step was seen". */
const seenStore = Storage
/** The title and the height of the buttons of the step, as on the pages of the set-up. */
const STEP_LOOK = { title: { fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -1 } as const, button: 60 }
// ------------------

const TITLE = 'Report a Bug', LEAST = 10, MOST = 4000, PICTURES = 3, UNREACHABLE = 'publik is not reachable. Check your connection.'
const BUG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAA8BAMAAADI0sRBAAAAMFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABaPxwLAAAAEHRSTlMAESIzRFVmd4iZqrvM3e7/dpUBFQAAAZdJREFUeNrtlLFOwzAQhp02oVCEVJWpXSjiBQoRM11YoRLMhSdAfQOYWUpfgMLGRHgC8giwMnUBJOhQIUCkLenP2XFK3DgqiAEJcbIix5/t3F3uP8b+7XfNPDyrJFOrDfjVRNwCWS+JzkDYQQLeBDqXwEsCdtHLL7Yw0NMUMAS6QG6cFB9pyYI08t04P43gBu4YmwrxLmM1eBHsAE02G+ILVgD6qs9+pQE8bK8fA57ZVv1P03ufBnlg0E00/HLUt4K4tc6nGTFtqr7XMPocneWeKma4wFMwXQAGsdAprGvaRetzIrTx42Kx4YmNOV1KK3xPjplAKYbTQDny+AZesm17NYq3aGElpGGyP7FMfWA7evz6NTzh8gmu/TDuUVIF0SbV4BUqsKX7JayLowBnMdSowMFzgNeUKpWW4cUksCOLbryYUOd4Gppi2uB56s8Dy7wScatSfoRqvQOQgv2YyOnqt2woopN9qCq2uIhIiMI8xkVUVTEJ1rzi9J16U1HFzL0XfYv0dyM6157aIlIykrzMtlH64x38A0iYgV7auSCCAAAAAElFTkSuQmCC'

// ---- What goes with the report ----
// Functions, not "$1": a test of this app allows no "$" with a digit in a text (no-money.test.ts).
const HIDE: [RegExp, string | ((all: string, keep?: string) => string)][] = [
  [/bearer\s+\S+/gi, 'Bearer [key]'],
  [/(?<![a-z])(pk_|pat_|pbt_|sk-)[\w.-]+/gi, '[key]'],
  [/\S+@[^\s@]+\.\w+/g, '[mail]'],
  [/(https?:\/\/[^\s?#]+)[?#]\S*/gi, (_, url = '') => url],
  // A path to the next `"` or `: `, because a name of a file can have spaces.
  [/(\b(file|content|ph):\/{1,3}|\\\\(?=\w)|(?<![\w/.])((~|[a-z]:)[/\\]|[/\\](users|home|root|data|storage|sdcard|mnt|media|volumes|private|var|tmp)[/\\]))((?!: )[^"\n])*/gi, '[path]'],
  // The name of a file without its path, and every name in curly quotes.
  [/“[^”\n]*”|„[^“”\n]*[“”]|«[^»\n]*»/g, '“...”'],
  // "Couldn't open Anna Miller: denied": all up to ": " is a name, also with no ending. The error behind it often has the name again.
  [/\b((?:could(?: not|n['’]t)|can(?:not|['’]t)|failed to|unable to) (?:open|place|read|write) )(?!propert|a named|the ['"]|"?\[path\]"?:)(.+?)(?=:\s)(?:: \2(?=:\s|$))*/gi, (_, words = '') => `${words}[file]`],
  // A word with any ending, and the words before it. Not a version, a host, a type of error or a call in code.
  [/((?:^|\n|:\s|(?<!\w)'|"|["'`][^\w\s"'`]* |https?:\/\/\S+ )(?:(?:could(?: not|n['’]t)|can(?:not|['’]t)|failed to|unable to) \w+ )?)[^:"'`\n]*(?:(?:(?<=\w)'(?=\w)|:(?=[^\s/]))[^:"'`\n]*)*[^\s:"'`](?<!\b(?:java|kotlin|android)x?\.[\w.$]{0,80})\.(?!(?:com|org|net|io)\b|\w*(?:error|exception)\b)(?:[a-z][a-z\d]+|7z|3ds|3mf|3gp|3fr)(?![a-z\d_@/\\(-]|\.\w|:\d|\)? is (?:not (?:a (?:function|constructor)|defined|iterable|an object)|undefined|null))/gi, (_, words = '') => `${words}[file]`],
  [/((?<!\w)'|")?(?:(?<=['"])[^'"\n]*|[^\s"'`<>(]+)\.(?:pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|png|jpe?g|gif|webp|heic|svg|psd|mp3|wav|m4a|flac|midi?|mp4|mov|mkv|webm|zip|srt|epub)\b/gi, (_, quote = '') => `${quote}[file]`],
  [/\s+/g, ' '],
]
export const clean = (text: string) => HIDE.reduce((t, [find, put]) => t.replace(find, put as string), text.slice(0, 1000)).trim()

const pages: string[] = [], messages: string[] = []
const keep = (list: string[], text: string, most: number) => { if (text && list[list.length - 1] !== text) list.push(text); if (list.length > most) list.shift() }
/** Call it when a main page opens. Give the name of the page, never a text or a file name of the person. */
export const notePage = (name: string) => keep(pages, name.slice(0, 40), 8)
/** Call it when the app shows or catches an error. */
export const noteError = (e: unknown) => keep(messages, clean(String((e as Error)?.message ?? e ?? '')).slice(0, 160), 5)

export function details() {
  const c = Platform.constants as unknown as Record<string, string>, { width, height } = Dimensions.get('window')
  const phone = Platform.OS === 'ios' ? `${c.systemName} ${c.osVersion}, ${c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone'}` : `Android ${c.Release}, ${c.Brand} ${c.Model}`
  return [`${APP_NAME} ${APP_VERSION} on ${phone}, ${Math.round(width)} x ${Math.round(height)}`, pages.length && `Pages: ${pages.join(' > ')}`, messages.length && `Messages: ${messages.join(' | ')}`]
    .filter(Boolean).join('\n').slice(0, 950)
}

// ---- The report. It stays when the page closes, until it is sent. ----
type Picture = { uri: string; type: string; size?: number }
type Report = { open: boolean; shown: boolean; turns: number[]; place?: object; text: string; email: string; pictures: Picture[]; details: string; key: string; state: '' | 'sending' | 'sent'; error: string }
let now: Report = { open: false, shown: false, turns: [], text: '', email: '', pictures: [], details: '', key: '', state: '', error: '' }
const views = new Set<() => void>()
const set = (part: Partial<Report>) => { now = { ...now, ...part }; views.forEach(f => f()) }
const listen = (f: () => void) => { views.add(f); return () => { views.delete(f) } }
const useReport = () => useSyncExternalStore(listen, () => now, () => now)
/** The page is open, or it holds a report that is not sent. */
export const useReportOpen = () => { const r = useReport(); return r.open || r.state === 'sending' || !!r.text.trim() || r.pictures.length > 0 }

/** The <ReportPage /> that are there. The page opens from the last one: iOS shows nothing over a screen that lies under another. */
const places: object[] = [], last = () => places[places.length - 1]
let turn = 0

export function openReport() {
  // On the iPhone a page that is asked for and not there yet is on its way, or <ReportPage /> tries again.
  if (now.open && (now.shown || (Platform.OS === 'ios' && now.place === last()))) return
  // A new turn makes a new Modal, with the text that is there now.
  set({ open: true, shown: false, turns: [++turn], place: last(), details: details(), state: now.state === 'sending' ? 'sending' : '' })
  installKey().then(k => set({ key: /^pk_[\w.-]+$/.test(k ?? '') ? k! : '' }), () => set({ key: '' }))
}
// The next opening shows no old sentence. But a report that fails while the page is closed says so then.
const closeReport = () => set({ open: false, shown: false, error: '' })

/** Sends the report. XMLHttpRequest, because the `fetch` of Expo 57 refuses a picture that is a file. */
export const post = (r: Pick<Report, 'text' | 'email' | 'pictures' | 'details' | 'key'>, origin = 'https://publikhq.com') => new Promise<void>((done, fail) => {
  const form = new FormData(), x = new XMLHttpRequest(), add = (name: string, value: unknown) => form.append(name, value as string)
  add('appSlug', APP_SLUG); add('surface', 'in_app'); add('appVersion', APP_VERSION); add('platform', Platform.OS)
  add('description', `${r.text.trim()}\n\n${r.details}`)
  if (r.email.trim()) add('email', r.email.trim())
  r.pictures.forEach((p, i) => add('screenshots', { uri: p.uri, type: p.type, name: `screenshot-${i + 1}.${p.type.slice(6)}` }))
  x.open('POST', `${origin}/api/report`)
  x.timeout = 60_000; x.withCredentials = false // no cookies
  x.setRequestHeader('Accept', 'application/json')
  if (r.key) x.setRequestHeader('Authorization', `Bearer ${r.key}`)
  x.onload = () => {
    let a: { ok?: boolean; error?: unknown } | null = null
    try { a = JSON.parse(x.responseText) } catch { /* not from publik */ }
    if (a?.ok === true) done(); else fail(new Error(typeof a?.error === 'string' && a.error.includes(' ') ? a.error : UNREACHABLE))
  }
  x.onerror = x.ontimeout = () => fail(new Error(UNREACHABLE))
  x.send(form)
})
async function send() {
  if (now.state || now.text.trim().length < LEAST) return
  Keyboard.dismiss() // the fields are off while it sends: a text that comes now would not go out, and then it is lost
  set({ state: 'sending', error: '' })
  try { await post(now, ORIGIN); set({ state: 'sent', text: '', pictures: [] }) } catch (e) { set({ state: '', error: `${(e as Error).message} Your text stays here.` }) }
}

// ---- Pictures: with the picker that the app has. Without one, the page has no picture part. ----
/* eslint-disable @typescript-eslint/no-explicit-any */
let expo: any, bare: any, resizer: any
try { expo = require('expo-image-picker') } catch { /* the app does not have it */ }
try { bare = require('react-native-image-picker') } catch { /* the app does not have it */ }
try { resizer = require('expo-image-manipulator') } catch { /* the app does not have it */ }
const canPick = !!(expo?.launchImageLibraryAsync ?? bare?.launchImageLibrary)

/** publik's server takes 4.5 MB in one call. The size is only known for a picture that goes as it is. */
export const fits = (have: Picture[], next: Picture) => have.reduce((n, p) => n + (p.size ?? 0), next.size ?? 0) <= 4_000_000

async function addPictures() {
  const most = PICTURES - now.pictures.length
  const got = await (expo?.launchImageLibraryAsync ? expo.launchImageLibraryAsync({ allowsMultipleSelection: most > 1, selectionLimit: most, quality: 0.8 })
    : bare.launchImageLibrary({ mediaType: 'photo', selectionLimit: most, maxWidth: 1600, maxHeight: 1600, quality: 0.8 })).catch(() => null)
  for (const p of (got?.assets ?? []).slice(0, most)) {
    try { const small = await shrink(p); if (!fits(now.pictures, small)) throw new Error('size'); set({ pictures: [...now.pictures, small].slice(0, PICTURES), error: '' }) } catch { set({ error: 'This picture does not open, or it is too large.' }) }
  }
}
/** JPEG, at most 1600 px long, when the app has expo-image-manipulator. Else the picture as it is; all pictures together under 4 MB. */
export async function shrink(p: any): Promise<Picture> {
  if (resizer?.manipulateAsync) {
    const size = Math.max(p.width, p.height) > 1600 ? [{ resize: p.width > p.height ? { width: 1600 } : { height: 1600 } }] : []
    return { uri: (await resizer.manipulateAsync(p.uri, size, { compress: 0.8, format: 'jpeg' })).uri, type: 'image/jpeg' }
  }
  const type = String(p.mimeType ?? p.type).replace('jpg', 'jpeg')
  if (!/^image\/(jpeg|png|webp)$/.test(type) || (p.fileSize ?? 0) >= 5_000_000) throw new Error(type)
  return { uri: p.uri, type, size: p.fileSize }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---- The menu of the app's icon (long press). The native part is in publik-report-plugin. ----
if (Platform.OS === 'ios') {
  const asked = () => { if (Settings.get('publikReport')) { Settings.set({ publikReport: false }); openReport() } }
  Settings.watchKeys('publikReport', asked); asked()
} else if (Platform.OS === 'android') {
  const asked = (url?: string | null) => { if (Math.abs(Date.now() - Number(/^publik-report:.*[?]at=(\d+)/.exec(url ?? '')?.[1] ?? NaN)) < 60_000) openReport() }
  DeviceEventEmitter.addListener('publikReport', openReport)
  Linking.addEventListener('url', e => asked(e.url)); Linking.getInitialURL().then(asked, () => { /* no address */ })
}

// ---- The button and the page ----
const useColors = () => { const [back, text] = COLORS[useDark() ? 'dark' : 'light']; return { back, text, muted: `${text}AA`, line: `${text}40`, soft: `${text}0D` } }

/** The round button. In a bar: <BugButton />. On a page with no bar: <BugButton floating /> as its last part, top right under the safe area. */
export function BugButton({ floating, style }: { floating?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors(), edge = useSafeAreaInsets()
  return <Pressable accessibilityRole="button" accessibilityLabel={TITLE} hitSlop={4} onPress={openReport} style={({ pressed }) => [
    { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.back, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 },
    floating && { position: 'absolute', top: edge.top + 8, right: edge.right + 16, zIndex: 10 }, style]}>
    <Image source={{ uri: BUG }} tintColor={c.text} style={{ width: 20, height: 20 }} />
  </Pressable>
}

/** Put it one time into the root of the app, before the gate and the navigator. And one time into each screen or Modal that lies over the others. */
export function ReportPage() {
  const { open, shown, turns, place } = useReport(), [me] = useState(() => ({})), here = open && place === me
  useLayoutEffect(() => {
    places.push(me); if (!now.place) set({ place: me })
    return () => { places.splice(places.indexOf(me), 1); if (now.place === me) set({ place: last(), shown: false }) }
  }, [me])
  // iOS shows nothing over a sheet of the system (a browser page) and does not try again. So a new Modal tries every 3 seconds: the page comes when that sheet is closed.
  // The first Modal and the last ones before it stay: on a slow phone one of them can be on its way. When that one goes, iOS takes its page away,
  // and React Native tells `onShow` to another Modal, with nothing on the screen. `onDismiss` comes then, and the page tries again.
  useEffect(() => {
    if (Platform.OS !== 'ios' || !here || shown) return
    const again = setTimeout(() => { if (!now.shown) set({ turns: [...turns.slice(0, 1), ...turns.slice(1).slice(-2), ++turn] }) }, 3000)
    return () => clearTimeout(again)
  }, [here, shown, turns])
  // Only one can show, and then the others go: a Modal that iOS never showed does not close, and it lies over the app and takes every tap.
  return <>{turns.map(n => <Modal key={n} visible={here} animationType="slide" statusBarTranslucent {...{ navigationBarTranslucent: true }} supportedOrientations={['portrait', 'landscape']} onShow={() => { if (now.open && now.turns.includes(n)) set({ shown: true, turns: [n] }) }} onDismiss={() => { if (now.open) set({ shown: false }) }} onRequestClose={closeReport}>
    <SafeAreaProvider><Page /></SafeAreaProvider>
  </Modal>)}</>
}

function Page() {
  const { text, email, pictures, details, key, state, error } = useReport(), c = useColors(), edge = useSafeAreaInsets(), sent = state === 'sent', off = text.trim().length < LEAST || !!state
  // The fields hold their text themselves (`defaultValue`, not `value`). With `value` it goes to the app and back, and letters of a fast typist can get lost.
  const [first] = useState({ text, email })
  const label = { color: c.text, fontSize: 14, fontWeight: '600', marginTop: 20, marginBottom: 8 } as const
  const field = (name: string, more: TextInputProps) => <>
    <Text style={label}>{name}</Text>
    <TextInput editable={!state} accessibilityLabel={name} placeholderTextColor={c.muted} {...more} style={[{ color: c.text, backgroundColor: c.soft, borderColor: c.line, borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16 }, more.style]} />
  </>
  const button = (name: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ height: 48, borderRadius: 24, backgroundColor: c.text, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}><Text style={{ color: c.back, fontSize: 16, fontWeight: '600' }}>{name}</Text></Pressable>
  const small = (name: string, sign: string, onPress: () => void, style: ViewStyle, size = 24) => <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress} hitSlop={8}
    style={{ alignItems: 'center', justifyContent: 'center', ...style }}><Text style={{ color: c.text, fontSize: size, lineHeight: size * 1.2 }}>{sign}</Text></Pressable>

  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.back, paddingTop: edge.top, paddingLeft: edge.left, paddingRight: edge.right }}>
    <View style={{ height: 56, justifyContent: 'center' }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 16, fontWeight: '600', textAlign: 'center' }}>{TITLE}</Text>
      {small('Close', '×', closeReport, { position: 'absolute', left: 0, width: 56, height: 56 }, 28)}
    </View>
    {sent ? <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 26, fontWeight: '600' }}>Report sent</Text>
      <Text style={{ color: c.text, fontSize: 16, lineHeight: 23, textAlign: 'center' }}>Thank you. It is now with the people who build {APP_NAME}.</Text>
      {!!email.trim() && <Text style={{ color: c.text, fontSize: 16, lineHeight: 23, textAlign: 'center' }}>We will respond to you within 24 hours.</Text>}
    </View> : <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
      {field('What went wrong, or what is your idea?', { defaultValue: first.text, onChangeText: t => set({ text: t, error: '' }), maxLength: MOST, multiline: true, placeholder: 'What did you do? What happened? What do you want to see?', style: { height: 148, textAlignVertical: 'top', lineHeight: 23 } })}
      {canPick && <>
        <Text style={label}>Screenshots (optional)</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {pictures.map((p, i) => <View key={i}>
            <Image source={{ uri: p.uri }} accessible accessibilityLabel={`Screenshot ${i + 1}`} style={{ width: 72, height: 96, borderRadius: 10 }} />
            {!state && small(`Remove Screenshot ${i + 1}`, '×', () => set({ pictures: pictures.filter(q => q !== p) }), { position: 'absolute', right: -8, top: -8, width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.back }, 18)}
          </View>)}
          {!state && pictures.length < PICTURES && small('Add Screenshot', '+', () => { void addPictures() }, { width: 72, height: 96, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: c.muted })}
        </View>
      </>}
      {field('Email (optional)', { defaultValue: first.email, onChangeText: t => set({ email: t }), maxLength: 320, placeholder: 'We will respond to you within 24 hours', keyboardType: 'email-address', autoCapitalize: 'none', autoComplete: 'email', autoCorrect: false })}
      {/* Android gives the focus to a text that can be selected, and then the page opens at its end on a small phone. */}
      <Text selectable={Platform.OS === 'ios'} style={{ color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 20 }}>{`Also sent:\n${details}${key ? '\n\nYour publik sign-in goes with it, so that we can answer to your account.' : ''}`}</Text>
    </ScrollView>}
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(12, edge.bottom), gap: 10 }}>
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: c.text, fontSize: 14, lineHeight: 19 }}>{error}</Text>}
      {sent ? button('Done', closeReport) : button(state === 'sending' ? 'Sending...' : 'Send Report', () => { void send() }, off)}
    </View>
  </KeyboardAvoidingView>
}

// ---- The step "Found a bug? Have an idea?". One time for each install. ----
const STEP_KEY = 'publik-feedback-step'
let stepSeen = false
export async function feedbackStepSeen() {
  if (stepSeen) return true
  try { return (await seenStore?.getItem(STEP_KEY)) === '1' } catch { return false }
}
export function markFeedbackStepSeen() {
  stepSeen = true
  try { void Promise.resolve(seenStore?.setItem(STEP_KEY, '1')).catch(() => { /* one time for this start */ }) } catch { /* the same */ }
}

let held = false
/** Call it when a menu or a picker opens over the main page and `quiet` does not say so: the step waits until `quiet` was false and is true again. iOS shows no second Modal, and one that it never showed takes every tap. */
export const holdFeedbackStep = () => { held = true }

/** For a main page: `quiet` = this page is in front and nothing else runs or lies over it. Gives [show it, close it]. */
export function useFeedbackStep(quiet: boolean): [boolean, () => void] {
  const [show, setShow] = useState(false), { open } = useReport()
  useEffect(() => {
    if (!quiet) held = false
    if (!quiet || open || show) return
    let alive = true
    const wait = setTimeout(() => { void feedbackStepSeen().then(seen => { if (alive && !seen && !held) setShow(true) }) }, 600)
    return () => { alive = false; clearTimeout(wait) }
  }, [quiet, open, show])
  return [show, () => { markFeedbackStepSeen(); setShow(false) }]
}

/** The step as a full page: the last of the app's first pages. `onClose(true)` = the person wants to write: call `openReport()`. */
export function FeedbackStep({ onClose, ok = 'Got It' }: { onClose: (send: boolean) => void; ok?: string }) {
  const c = useColors(), edge = useSafeAreaInsets(), close = (send: boolean) => { markFeedbackStepSeen(); onClose(send) }
  // The back key of Android. In a Modal the Modal gets it, not this.
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(false); return true })
    return () => back.remove()
  })
  const words = { color: c.text, fontSize: 16, lineHeight: 23, textAlign: 'center' } as const
  const button = (name: string, main: boolean) => <Pressable accessibilityRole="button" onPress={() => close(!main)}
    style={({ pressed }) => ({ minHeight: STEP_LOOK.button, borderRadius: STEP_LOOK.button / 2, borderWidth: 1, borderColor: main ? c.text : c.line, backgroundColor: main ? c.text : c.back, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
    <Text style={{ color: main ? c.back : c.text, fontSize: 17, fontWeight: '600' }}>{name}</Text>
  </Pressable>
  return <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: c.back, paddingTop: edge.top, paddingLeft: edge.left, paddingRight: edge.right }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: c.line, backgroundColor: c.back, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={{ uri: BUG }} tintColor={c.text} style={{ width: 30, height: 30 }} />
      </View>
      <Text accessibilityRole="header" style={[{ color: c.text, textAlign: 'center' }, STEP_LOOK.title]}>Found a bug? Have an idea?</Text>
      <Text style={words}>Press this button at the top right at any time. Tell us what is broken, what you miss, or what you think of {APP_NAME}.</Text>
      <Text style={[words, { fontWeight: '700' }]}>Leave your email, and we will respond to you within 24 hours.</Text>
    </ScrollView>
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(16, edge.bottom), gap: 10 }}>
      {button('Send Feedback', false)}
      {button(ok, true)}
    </View>
  </View>
}

/** For people who have the app already: put it on the first main page after the sign-in. */
export function FeedbackStepOnce({ quiet }: { quiet: boolean }) {
  const [show, close] = useFeedbackStep(quiet), wants = useRef(false)
  const write = () => { if (wants.current) { wants.current = false; openReport() } }
  const done = (send: boolean) => { wants.current = send; close(); if (Platform.OS !== 'ios') write() }
  // On the iPhone the report page comes when this Modal is gone (`onDismiss`): two cannot move at one time.
  return <Modal visible={show} animationType="fade" statusBarTranslucent {...{ navigationBarTranslucent: true }} supportedOrientations={['portrait', 'landscape']} onRequestClose={() => done(false)} onDismiss={write}>
    <SafeAreaProvider>
      <FeedbackStep onClose={done} />
      {/* "Report a Bug" from the menu of the app's icon opens over the step too. */}
      {show && <ReportPage />}
    </SafeAreaProvider>
  </Modal>
}
