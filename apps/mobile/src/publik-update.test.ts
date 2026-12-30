import type { ReactElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

/** Updates on Android: what the page shows and asks. The phone here answers as PublikUpdateModule.kt does. No test calls a server. */
const phone = vi.hoisted(() => ({ os: 'android', asked: [] as string[], state: {} as Record<string, unknown>, tell: (_: { state: string }) => {}, cells: [] as unknown[], at: 0 }))
const cell = vi.hoisted(() => (first: unknown) => { const k = phone.at++; if (!(k in phone.cells)) phone.cells[k] = first; return k })
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => { const k = cell(first); return [phone.cells[k], (v: unknown) => { phone.cells[k] = v }] },
  useRef: (first: unknown) => phone.cells[cell({ current: first })],
  useEffect: (run: () => unknown) => { run() },
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
}))
vi.mock('react-native', () => ({
  Platform: { get OS() { return phone.os } }, Pressable: 'Pressable', Switch: 'Switch', Text: 'Text', View: 'View', StyleSheet: { create: (s: unknown) => s },
}))
vi.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    act: async (what: string) => { phone.asked.push(what); return JSON.stringify(phone.state) },
    free: (yes: boolean) => phone.asked.push(yes ? 'free' : 'not free'),
    addListener: (_: string, hear: typeof phone.tell) => { phone.tell = hear },
  }),
}))
vi.mock('./theme/ThemeProvider', () => ({ useTheme: () => ({}) }))

type Element = ReactElement<Record<string, unknown>>
const inside = (node: unknown): Element[] =>
  Array.isArray(node) ? node.flatMap(inside)
    : typeof node === 'object' && node !== null && 'props' in node ? [node as Element, ...inside((node as Element).props['children'])] : []
const NONE = { offered: true, card: false, settings: false, step: 'none', title: '', detail: '', progress: 0, line: 'You have version 0.1.14.', automatic: true, automaticDetail: '' }
const READY = { ...NONE, card: true, settings: true, step: 'ready', title: 'Version 0.1.99 is ready', detail: 'Kilograms.' }

async function start(state: object, os = 'android') {
  Object.assign(phone, { os, state, asked: [], cells: [] })
  vi.resetModules()
  const page = await import('./publik-update')
  await Promise.resolve()
  await Promise.resolve()
  const draw = (always = false) => { phone.at = 0; return inside(page.UpdateCard({ always })) }
  return {
    ...page,
    text: (always?: boolean) => draw(always).filter((e) => (e.type as unknown) === 'Text').map((e) => e.props['children']),
    press: (label: string) => (draw().find((e) => (e.type as unknown) === 'Pressable' && inside(e.props['children'])[0]!.props['children'] === label)!.props['onPress'] as () => void)(),
  }
}
beforeEach(() => { phone.asked = [] })

it('an iPhone asks nothing and shows nothing', async () => {
  const p = await start(READY, 'ios')
  p.useUpdateFree(true)
  expect([p.text(), p.text(true), p.useUpdates().offered, phone.asked]).toEqual([[], [], false, []])
})

it('the card has Later and Update, then Open settings', async () => {
  const p = await start(READY)
  expect(p.text()).toEqual(['Version 0.1.99 is ready', 'Kilograms.', 'Later', 'Update'])
  phone.state = { ...READY, step: 'allow', detail: 'To update, Android must allow Nut AI to install apps.' }
  p.press('Update')
  await vi.waitFor(() => expect(p.text()).toContain('Open settings'))
  phone.tell({ state: JSON.stringify({ ...READY, step: 'loading', title: 'Downloading version 0.1.99', detail: '' }) })
  expect(p.text()).toEqual(['Downloading version 0.1.99'])
  expect(phone.asked).toEqual(['state', 'update'])
})

it('a version that installs with no question shows only on Profile, an app from a store shows nothing', async () => {
  const p = await start({ ...READY, card: false })
  expect([p.text().length, p.text(true).length]).toEqual([0, 4])
  expect((await start({ ...READY, offered: false })).text(true)).toEqual([])
})

it('"Updated to X" stays until OK, and the phone forgets it at once', async () => {
  const p = await start({ ...NONE, card: true, settings: true, step: 'updated', title: 'Updated to 0.1.99' })
  phone.state = NONE
  p.text()
  await vi.waitFor(() => expect(phone.asked).toEqual(['state', 'ok']))
  expect(p.text()).toEqual(['Updated to 0.1.99', 'OK'])
  p.press('OK')
  expect(p.text()).toEqual([])
})
