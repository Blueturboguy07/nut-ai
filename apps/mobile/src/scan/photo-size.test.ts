import { expect, it } from 'vitest'
import { MEAL_SHORT_SIDE, PRINT_SHORT_SIDE, sizeToSend } from './photo-size'

it.each([
  ['an upright 12-megapixel photo', 3024, 4032, MEAL_SHORT_SIDE, { width: 768, height: 1024 }],
  ['the same on its side', 4032, 3024, MEAL_SHORT_SIDE, { width: 1024, height: 768 }],
  ['a 50-megapixel photo', 6120, 8160, MEAL_SHORT_SIDE, { width: 768, height: 1024 }],
  ['a label keeps its small print', 3024, 4032, PRINT_SHORT_SIDE, { width: 1024, height: 1365 }],
  ['a screenshot of a phone stays readable', 1080, 2400, MEAL_SHORT_SIDE, { width: 768, height: 1707 }],
  ['a very long screenshot has an end', 1080, 9000, MEAL_SHORT_SIDE, { width: 246, height: 2048 }],
  ['a small photo is not made larger', 640, 480, MEAL_SHORT_SIDE, null],
])('%s', (_name, w, h, side, size) => {
  expect(sizeToSend(w, h, side)).toEqual(size)
})
