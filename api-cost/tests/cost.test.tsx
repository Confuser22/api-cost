import { expect, test } from 'claude-code/testing'

import { rateOf } from '../hooks/cost'

// The longest matching key wins, so a new model without a row of its own is
// quietly priced as an older one. Each current model is checked by its id.

test('current models are priced from their own rows', () => {
  expect(rateOf('claude-fable-5-2')).toEqual({ input: 8, output: 40, cacheRead: 0.2 })
  expect(rateOf('claude-opus-5-6')).toEqual({ input: 4, output: 20, cacheRead: 0.2 })
  expect(rateOf('claude-sonnet-5-6')).toEqual({ input: 2, output: 10, cacheRead: 0.1 })
  expect(rateOf('claude-haiku-5-5')).toEqual({ input: 0.1, output: 0.5, cacheRead: 0.01 })
})

test('older models keep their own prices', () => {
  expect(rateOf('claude-opus-5')).toEqual({ input: 5, output: 25, cacheRead: 0.5 })
  expect(rateOf('claude-opus-4-8')).toEqual({ input: 5, output: 25, cacheRead: 0.5 })
  expect(rateOf('claude-opus-4-1-20250805')).toEqual({ input: 15, output: 75, cacheRead: 1.5 })
  expect(rateOf('claude-sonnet-5')).toEqual({ input: 2, output: 10, cacheRead: 0.2 })
})

test('a suffix on the id does not hide the price, and an unknown model has none', () => {
  expect(rateOf('claude-opus-5-6[1m]')).toEqual({ input: 4, output: 20, cacheRead: 0.2 })
  expect(rateOf('some-other-model')).toBe(undefined)
})
