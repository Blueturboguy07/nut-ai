import { mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'
import { APP_SLUG, APP_VERSION } from './inference/publik-core'

// "Report a Bug" (publik-report.tsx) without a screen. No test calls a server.
const mobile = join(__dirname, '..')
const source = readFileSync(join(__dirname, 'publik-report.tsx'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText

function load() {
  const packages: Record<string, unknown> = {
    react: {}, 'react/jsx-runtime': {}, 'react-native-safe-area-context': {},
    'react-native': {
      Platform: { OS: 'android', constants: { Release: '16', Brand: 'google', Model: 'Pixel 9' } },
      Dimensions: { get: () => ({ width: 411, height: 914 }) }, DeviceEventEmitter: { addListener: () => undefined },
      Linking: { addEventListener: () => undefined, getInitialURL: async () => null },
    },
    './build-flags': { PUBLIK_TEST_HOOKS: false }, './inference/credentials': {}, './inference/publik': {},
    './inference/publik-copy': { APP_NAME: 'publik Nut AI' },
    './inference/publik-core': { APP_SLUG, APP_VERSION }, './theme/tokens': { lightTheme: {}, darkTheme: {} },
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
