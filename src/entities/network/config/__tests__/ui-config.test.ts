import { describe, expect, it } from 'vitest'

import { getNetworkNameByCode } from '../ui-config'

describe('getNetworkNameByCode', () => {
  it.each([
    ['arb', 'Arbitrum'],
    ['ARB', 'Arbitrum'],
    ['op', 'Optimism'],
    ['poly', 'Polygon'],
  ])('names %s as %s', (code, name) => {
    expect(getNetworkNameByCode(code)).toBe(name)
  })

  it.each(['zzz', 'constructor'])('returns the unknown code %s in upper case', (code) => {
    expect(getNetworkNameByCode(code)).toBe(code.toUpperCase())
  })
})
