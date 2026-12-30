import { mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, test, vi } from 'vitest'
import { APP_SLUG, APP_VERSION } from './inference/publik-core'

// "Report a Bug" (publik-report.tsx) without a screen. No test calls a server.
const mobile = join(__dirname, '..')
const source = readFileSync(join(__dirname, 'publik-report.tsx'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText

function load(OS = 'android', has: Record<string, unknown> = {}) {
  const packages: Record<string, unknown> = {
    react: {}, 'react/jsx-runtime': {}, 'react-native-safe-area-context': {},
    'react-native': {
      Platform: { OS, constants: { Release: '16', Brand: 'google', Model: 'Pixel 9' } },
      Dimensions: { get: () => ({ width: 411, height: 914 }) }, DeviceEventEmitter: { addListener: () => undefined },
      Linking: { addEventListener: () => undefined, getInitialURL: async () => null },
      Settings: { get: () => undefined, watchKeys: () => undefined },
    },
    './build-flags': { PUBLIK_TEST_HOOKS: false }, './inference/credentials': { loadCredential: async () => null }, './inference/publik': {},
    './inference/publik-copy': { APP_NAME: 'publik Nut AI' },
    'expo-sqlite/kv-store': { getItem: async () => null, setItem: async () => undefined },
    './inference/publik-core': { APP_SLUG, APP_VERSION }, './theme/tokens': { lightTheme: {}, darkTheme: {} }, ...has,
  }
  const out: Record<string, any> = {}
  new Function('require', 'exports', code)((name: string) => {
    if (!(name in packages)) throw new Error(`no ${name}`)
    return packages[name]
  }, out)
  return out
}

/** Sends one report to a pretended XMLHttpRequest. */
async function post(answer: string) {
  const form: [string, unknown][] = [], headers: Record<string, string> = {}
  let to: string[] = []
  Object.assign(globalThis, {
    FormData: class { append(k: string, v: unknown) { form.push([k, v]) } },
    XMLHttpRequest: class {
      responseText = ''; onload = () => {}
      open(...a: string[]) { to = a }
      setRequestHeader(k: string, v: string) { headers[k] = v }
      send() { queueMicrotask(() => { this.responseText = answer; this.onload() }) }
    },
  })
  const report = { text: ' The app stops at the plan ', email: 'a@b.co', pictures: [{ uri: 'file:///1.jpg', type: 'image/jpeg' }], details: 'x', key: 'pk_1' }
  const fault: string | null = await load().post(report).then(() => null, (e: Error) => e.message)
  return { form, headers, to, fault }
}

test('a report goes to publik with the slug and the version of this app', async () => {
  const r = await post('{"ok":true}')
  expect(r.fault).toBeNull()
  expect(r.to).toEqual(['POST', 'https://publikhq.com/api/report'])
  expect(r.headers.Authorization).toBe('Bearer pk_1')
  expect(r.form).toEqual([['appSlug', 'nut-ai'], ['surface', 'in_app'], ['appVersion', APP_VERSION], ['platform', 'android'],
    ['description', 'The app stops at the plan\n\nx'], ['email', 'a@b.co'], ['screenshots', { uri: 'file:///1.jpg', type: 'image/jpeg', name: 'screenshot-1.jpeg' }]])
  expect((await post('{"ok":false,"error":"Too many reports. Try again in an hour."}')).fault).toBe('Too many reports. Try again in an hour.')
  expect((await post('<html>')).fault).toBe('publik is not reachable. Check your connection.')
})

test('"Also sent" has no key, no path and no food', () => {
  const a = load()
  a.notePage('(tabs)/progress'); a.noteError(new Error('Bearer pk_abc refused at /data/user/0/com.nutai.app/files/x.db'))
  expect(a.details()).toBe(`publik Nut AI ${APP_VERSION} on Android 16, google Pixel 9, 411 x 914\nPages: (tabs)/progress\nMessages: Bearer [key] refused at [path]`)
  // The sentence of a failed scan can name the food ("could not find nutrition for: rice"): only its kind goes out.
  const result = readFileSync(join(mobile, 'app/result.tsx'), 'utf8')
  expect(result).toContain('noteError(fault)')
  expect(result).not.toMatch(/fault = [^\n]*phase\.message/)
})

/** <ReportPage /> on an iPhone, with a pretended React. `draw` gives the Modals that are there. */
function phone() {
  const hooks: any[] = [], effects: (() => void)[] = [], jsx = (type: unknown, props: any, key: string) => ({ type, props, key: Number(key) })
  let i = 0
  const effect = (f: () => unknown, deps: unknown[]) => { const k = i++, old = hooks[k]; if (old && deps.every((d, n) => d === old.deps[n])) return; hooks[k] = { deps }; effects.push(() => { old?.end?.(); hooks[k].end = f() }) }
  const a = load('ios', {
    react: { useState: (f: () => unknown) => [(hooks[i] ??= { v: f() }, hooks[i++].v)], useEffect: effect, useLayoutEffect: effect, useSyncExternalStore: (_: unknown, get: () => unknown) => get() },
    'react/jsx-runtime': { jsx, jsxs: jsx },
  })
  const draw = (): any[] => { i = 0; const { children } = a.ReportPage().props; effects.splice(0).forEach(f => f()); return children }
  draw()
  return { open: () => { a.openReport(); return draw() }, draw }
}

test('iPhone: a page that is slow, or that iOS takes away, leaves no button that does nothing', () => {
  vi.useFakeTimers()
  const { open, draw } = phone(), wait = () => { vi.advanceTimersByTime(3000); return draw() }, first = open()[0].key
  let modals: any[] = []
  for (let i = 0; i < 9; i++) { modals = wait(); expect(modals[0].key).toBe(first); expect(modals.length).toBeLessThan(5) } // the first one can be on its way: it stays
  modals[0].props.onShow(); modals = draw()
  expect(modals.map(m => m.key)).toEqual([first]) // the page is there: the other Modals go
  expect(wait()).toHaveLength(1)
  modals[0].props.onDismiss(); draw()
  expect(wait()).toHaveLength(2) // the page went and nobody closed it: it comes again
  modals = draw(); modals[1].props.onShow(); modals = draw(); modals[0].props.onRequestClose(); draw(); modals[0].props.onDismiss(); draw()
  expect(wait()).toHaveLength(1); expect(draw()[0].props.visible).toBe(false)
  vi.useRealTimers()
})

test('the page can open over a modal screen and over the + menu', () => {
  expect(readFileSync(join(mobile, 'app/_layout.tsx'), 'utf8')).toMatch(/screenLayout=.*<ReportPage \/>/)
  expect(readFileSync(join(mobile, 'app/(tabs)/_layout.tsx'), 'utf8')).toMatch(/<ReportPage \/>\s*<\/Modal>/)
})

test('the menu of the app icon has "Report a Bug"', () => {
  expect(readFileSync(join(mobile, 'app.config.ts'), 'utf8')).toContain("'./plugins/publik-report-plugin/index.js'")
  const plugin = createRequire(__filename)('../plugins/publik-report-plugin/index.js')
  const main = mkdtempSync(join(tmpdir(), 'nut-plugin-'))
  plugin.writeAndroidFiles(main, 'com.nutai.app')
  expect(readFileSync(join(main, 'res/xml/shortcuts.xml'), 'utf8')).toContain('android:targetClass="com.nutai.app.ReportShortcut"')
  expect(readFileSync(join(main, 'res/values/publik_report.xml'), 'utf8')).toContain('Report a Bug')
  expect(readFileSync(join(main, 'java/com/nutai/app/ReportShortcut.kt'), 'utf8')).toMatch(/^package com\.nutai\.app\n/)
})

// The step "Found a bug? Have an idea?": one time for each install (STEP.md).
test('the set-up ends with the step, and Home shows it one time to people who update', async () => {
  const kept = new Map<string, string>()
  const store = { getItem: async (k: string) => kept.get(k) ?? null, setItem: async (k: string, v: string) => { kept.set(k, v) } }
  const first = load('android', { 'expo-sqlite/kv-store': { default: store } })
  expect(await first.feedbackStepSeen()).toBe(false)
  first.markFeedbackStepSeen()
  expect(kept.get('publik-feedback-step')).toBe('1')
  expect(await load('android', { 'expo-sqlite/kv-store': { default: store } }).feedbackStepSeen()).toBe(true)

  const file = (p: string) => readFileSync(join(mobile, p), 'utf8')
  expect(file('app/onboarding/plan.tsx')).toContain("(await feedbackStepSeen()) ? '/(tabs)' : '/onboarding/feedback'")
  expect(file('app/onboarding/feedback.tsx')).toContain('<FeedbackStep')
  expect(file('app/(tabs)/index.tsx')).toContain('<FeedbackStepOnce quiet={inFront} />')
})

test('the step does not come over the + menu: iOS shows no second Modal, and then it takes every tap', async () => {
  vi.useFakeTimers()
  const hooks: any[] = [], effects: (() => void)[] = []
  let i = 0
  const a = load('ios', { 'expo-sqlite/kv-store': { default: { getItem: async () => null } }, react: {
    useState: (v: unknown) => { const h = (hooks[i++] ??= { v }); return [h.v, (n: unknown) => { h.v = n }] },
    useEffect: (f: () => unknown, deps: unknown[]) => { const k = i++, old = hooks[k]; if (old && deps.every((d, n) => d === old.deps[n])) return; hooks[k] = { deps }; effects.push(() => { old?.end?.(); hooks[k].end = f() }) },
    useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
  } })
  const home = (quiet: boolean): boolean => { i = 0; const [show] = a.useFeedbackStep(quiet); effects.splice(0).forEach(f => f()); return show }
  home(true); await vi.advanceTimersByTimeAsync(300); a.holdFeedbackStep(); await vi.advanceTimersByTimeAsync(3000)
  expect(home(true)).toBe(false)
  home(false); home(true); await vi.advanceTimersByTimeAsync(600) // back from another page
  expect(home(true)).toBe(true)
  vi.useRealTimers()
  expect(readFileSync(join(mobile, 'app/(tabs)/_layout.tsx'), 'utf8')).toMatch(/holdFeedbackStep\(\)\s*setSheetOpen\(true\)/)
})
