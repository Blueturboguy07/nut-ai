import type { ReactElement } from 'react'
import { expect, it, vi } from 'vitest'

/**
 * The menu of the + button, for VoiceOver and TalkBack. The dark part behind
 * the buttons was a button around all of them, so a screen reader read the
 * menu as ONE button, and the page behind it too. The real layout, called as a
 * function. Not covered: what VoiceOver says on a phone.
 */
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), useState: () => [true, () => undefined] }))
vi.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', Text: 'Text', View: 'View',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1, absoluteFill: {} },
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }))
vi.mock('expo-router', () => ({ router: {}, Tabs: Object.assign(() => null, { Screen: 'Screen' }) }))
vi.mock('./components/Icon', () => ({ Icon: () => null }))
vi.mock('./publik-report', () => ({ holdFeedbackStep: () => undefined, ReportPage: () => null }))
vi.mock('./scan/orchestrator', () => ({ startScan: () => undefined }))
vi.mock('./scan/pick-photo', () => ({ pickMealPhoto: () => undefined }))
vi.mock('./theme/ThemeProvider', () => ({ useTheme: () => ({}) }))

type Element = ReactElement<Record<string, unknown>>
const inside = (node: unknown): Element[] =>
  Array.isArray(node) ? node.flatMap(inside)
    : typeof node === 'object' && node !== null && 'props' in node ? [node as Element, ...inside((node as Element).props['children'])] : []
const is = (type: string) => (e: Element) => (e.type as unknown) === type

it('a screen reader finds each button of the + menu, and not the page behind it', async () => {
  const { default: TabLayout } = await import('../app/(tabs)/_layout')
  const menu = inside(TabLayout()).find(is('Modal'))!
  const buttons = inside(menu.props['children']).filter(is('Pressable'))
  // Six actions, Close, and the dark part.
  expect(buttons).toHaveLength(8)
  for (const b of buttons) expect(inside(b.props['children']).filter(is('Pressable'))).toEqual([])
  expect(buttons.filter((b) => b.props['accessible'] === false && !b.props['accessibilityRole'])).toHaveLength(1)
  const page = (menu.props['children'] as Element[])[0]!
  expect(page.props['accessibilityViewIsModal']).toBe(true)
})

it('the cards of the + menu get their height from minHeight: aspectRatio cut off the space below the label', async () => {
  const { default: TabLayout } = await import('../app/(tabs)/_layout')
  const cards = inside(inside(TabLayout()).find(is('Modal'))!.props['children']).filter(is('Pressable'))
    .map((b) => Object.assign({}, ...[b.props['style']].flat()) as Record<string, unknown>).filter((s) => s['width'] === '47%')
  expect(cards).toHaveLength(6)
  for (const c of cards) expect([c['minHeight'], c['aspectRatio']]).toEqual([110, undefined])
})
