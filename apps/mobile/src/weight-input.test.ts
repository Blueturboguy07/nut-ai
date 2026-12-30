import type { ReactElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fromKg, toKg, WEIGHT_UNITS, weightRange, weightUnit, type UnitSystem } from './units'

/**
 * The number and the ruler of the weight pages: the stored weight is the one
 * that the person typed or chose, and a change of the units does not move it.
 * The real controls, called as functions, with a ruler that answers as the
 * one of a phone does: each scrollTo gives a scroll event. Not covered: the
 * keyboard of a phone.
 */
const h = vi.hoisted(() => ({ cells: new Map<string, unknown[]>(), cell: [] as unknown[], at: 0, after: [] as Array<() => void> }))
const cell = vi.hoisted(() => (make: () => unknown) => { const { cell: cells } = h, k = h.at++; if (!(k in cells)) cells[k] = make(); return [cells, k] as const })
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => { const [cells, k] = cell(() => first); return [cells[k], (v: unknown) => { cells[k] = v }] },
  useRef: (first: unknown) => { const [cells, k] = cell(() => ({ current: first })); return cells[k] },
  useMemo: (make: () => unknown) => make(),
  useCallback: (f: unknown) => f,
  useEffect: (run: () => void, deps?: unknown[]) => {
    const [cells, k] = cell(() => null)
    const old = cells[k] as unknown[] | null
    if (!old || !deps || deps.some((d, i) => typeof d !== 'function' && d !== old[i])) h.after.push(run)
    cells[k] = deps ?? []
  },
}))
vi.mock('react-native', () => ({
  Pressable: 'Pressable', ScrollView: 'ScrollView', StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 }, Text: 'Text', TextInput: 'TextInput', View: 'View',
}))
vi.mock('react-native-svg', () => ({ default: 'Svg', Defs: 'Defs', Pattern: 'Pattern', Rect: 'Rect' }))
vi.mock('expo-haptics', () => ({ selectionAsync: async () => undefined }))
vi.mock('./components/Icon', () => ({ Icon: () => null }))
vi.mock('./theme/ThemeProvider', () => ({ useTheme: () => ({}) }))

const { EditableValue, RulerPicker } = await import('./components/onboarding/Controls')

type Element = ReactElement<Record<string, unknown>>
const inside = (node: unknown): Element[] =>
  Array.isArray(node) ? node.flatMap(inside)
    : typeof node === 'object' && node !== null && 'props' in node ? [node as Element, ...inside((node as Element).props['children'])] : []

/** A page as Log weight is one: the weight in kg, the units, and the two controls. */
function page(startKg: number, startUnits: UnitSystem) {
  let kg = startKg, units = startUnits
  /** Draws one control. Its state is its own; another `key` starts it again, as React does. */
  const draw = (make: (p: never) => unknown, props: object, key = '') => {
    const name = make.name + key
    if (!h.cells.has(name)) h.cells.set(name, [])
    h.cell = h.cells.get(name)!
    h.at = 0
    const all = inside(make(props as never))
    return all
  }
  /** The field of an iPhone: the cursor stands behind a number of the app. Only focus() and setSelection() select it, autoFocus does not. */
  const phone = { text: '', from: 0, to: 0, focus: () => phone.setSelection(0, phone.text.length), setSelection: (from: number, to: number) => { phone.from = from; phone.to = to } }
  const number = () => {
    const all = draw(EditableValue, { value: fromKg(kg, units), unit: weightUnit(units), ...weightRange(units), onCommit: (v: number) => { kg = toKg(v, units) } })
    const input = find(all, 'TextInput')
    const text = String(input?.props['value'] ?? '')
    if (text !== phone.text) { phone.text = text; phone.setSelection(text.length, text.length) }
    const ref = input?.props['ref'] as { current: unknown } | undefined
    if (ref) ref.current = phone
    return all
  }
  const ruler = () => draw(RulerPicker, { ...weightRange(units), width: 390, step: 0.1, value: Number(fromKg(kg, units).toFixed(1)), onChange: (v: number) => { kg = toKg(v, units) } }, units)
  const find = (all: Element[], type: string) => all.find((e) => (e.type as unknown) === type)
  /** The phone: draws until nothing changes, and tells the ruler each place that it goes to. */
  const settle = () => {
    for (let i = 0; i < 6; i++) {
      const all = ruler()
      const scroll = find(all, 'ScrollView')!
      const ref = (scroll as unknown as { props: { ref?: { current: unknown } }; ref?: { current: unknown } })
      const at: number[] = []
      ;(ref.props.ref ?? ref.ref)!.current = { scrollTo: ({ x }: { x: number }) => at.push(x) }
      ;(all[0]!.props['onLayout'] as () => void)()
      number()
      for (const run of h.after.splice(0)) run()
      for (const x of at) (find(ruler(), 'ScrollView')!.props['onScroll'] as (e: unknown) => void)({ nativeEvent: { contentOffset: { x } } })
    }
  }
  settle()
  return {
    kg: () => kg,
    shown: () => `${fromKg(kg, units).toFixed(1)} ${weightUnit(units)}`,
    choose: (label: string) => { units = WEIGHT_UNITS.find((u) => u.label === label)!.value; settle() },
    drag: (x: number) => { (find(ruler(), 'ScrollView')!.props['onScroll'] as (e: unknown) => void)({ nativeEvent: { contentOffset: { x } } }); settle() },
    tapNumber: () => { (find(number(), 'Pressable')!.props['onPress'] as () => void)(); settle() },
    type: (text: string) => { for (let i = 1; i <= text.length; i++) (find(number(), 'TextInput')!.props['onChangeText'] as (t: string) => void)(text.slice(0, i)); settle() },
    /** The keys of the phone: each one replaces what is selected. */
    press: (keys: string) => {
      for (const k of keys) {
        const input = find(number(), 'TextInput')!
        phone.text = phone.text.slice(0, phone.from) + k + phone.text.slice(phone.to)
        phone.setSelection(phone.from + 1, phone.from + 1)
        ;(input.props['onChangeText'] as (t: string) => void)(phone.text)
        settle()
      }
    },
    clear: () => { (find(number(), 'TextInput')!.props['onChangeText'] as (t: string) => void)(''); settle() },
    field: () => find(number(), 'TextInput')!.props['value'],
    leave: () => { (find(number(), 'TextInput')!.props['onBlur'] as () => void)(); settle() },
  }
}
beforeEach(() => { h.cells.clear(); h.after = [] })

it('opening the page and changing the units do not change the weight', () => {
  for (const lb of [66.2, 99.9, 154.4, 187.3, 300.4, 499.9]) {
    h.cells.clear()
    const p = page(toKg(lb, 'imperial'), 'imperial')
    expect(p.shown()).toBe(`${lb.toFixed(1)} lbs`)
    for (const u of ['kg', 'lbs', 'kg', 'lbs']) p.choose(u)
    expect(p.shown()).toBe(`${lb.toFixed(1)} lbs`)
    expect(p.kg()).toBe(toKg(lb, 'imperial'))
  }
})

it('a person moves the ruler: the weight follows', () => {
  const p = page(70, 'metric')
  p.drag((72.5 - 30) * 12)
  expect(p.kg()).toBeCloseTo(72.5, 9)
  p.drag((70 - 30) * 12)
  expect(p.kg()).toBeCloseTo(70, 9)
})

it('a typed number counts before the keyboard closes: Save does not close it first', () => {
  const p = page(70, 'metric')
  p.tapNumber()
  expect(p.kg()).toBe(70)
  p.type('72,5')
  expect(p.kg()).toBeCloseTo(72.5, 9)
  p.leave()
  expect(p.shown()).toBe('72.5 kg')
})

it('a typed number counts in the units that stand beside it', () => {
  const p = page(70, 'imperial')
  p.tapNumber()
  p.type('72')
  p.choose('kg')
  expect(p.shown()).toBe('72.0 kg')
  p.leave()
  expect(p.kg()).toBe(72)
})

it('the field is open and the units change: the number that stood there is converted', () => {
  const p = page(70, 'imperial')
  p.tapNumber()
  expect(p.field()).toBe('154.3')
  p.choose('kg')
  expect(p.field()).toBe('70.0')
  p.leave()
  expect(p.kg()).toBe(70)
})

it('an empty field keeps the old weight, and a number that cannot be goes to the limit', () => {
  const p = page(70, 'metric')
  p.tapNumber()
  p.type('72')
  p.clear()
  p.leave()
  expect(p.kg()).toBe(70)
  p.tapNumber()
  p.type('900')
  p.leave()
  expect(p.shown()).toBe('227.0 kg')
})

it('a typed number replaces the number that stood there, also after a change of the units', () => {
  const p = page(70, 'imperial')
  p.tapNumber()
  p.press('150.4')
  expect(p.field()).toBe('150.4')
  p.leave()
  expect(p.shown()).toBe('150.4 lbs')
  p.tapNumber()
  p.choose('kg')
  p.press('72.5')
  expect(p.field()).toBe('72.5')
  p.leave()
  expect(p.kg()).toBe(72.5)
})
