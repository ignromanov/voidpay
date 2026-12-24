import { describe, it, expect, vi, afterEach } from 'vitest'
import { getAvgBlockTimeMs, getLookbackDays } from '../block-estimates'

const NOW_SEC = 1_800_000_000
const DAY = 86_400

describe('block-estimates', () => {
  describe('getAvgBlockTimeMs', () => {
    it('returns correct average block time', () => {
      expect(getAvgBlockTimeMs(1)).toBe(12_036)
      expect(getAvgBlockTimeMs(8453)).toBe(200)
      expect(getAvgBlockTimeMs(10)).toBe(2_000)
      expect(getAvgBlockTimeMs(137)).toBe(1_500)
      expect(getAvgBlockTimeMs(42161)).toBe(290)
    })

    it('throws for unknown chainId', () => {
      expect(() => getAvgBlockTimeMs(999)).toThrow()
    })
  })

  describe('getLookbackDays', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it.each([
      ['issued now', 0, 3],
      ['issued in the future', -10 * DAY, 3],
      ['one day old', DAY, 3],
      ['just over 2 days old', 2 * DAY + 1, 4],
      ['10 days old', 10 * DAY, 11],
      ['45 days old', 45 * DAY, 30],
    ])('%s → %i seconds of age gives %i days', (_name, age, expected) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(NOW_SEC * 1000)
      expect(getLookbackDays(NOW_SEC - age)).toBe(expected)
    })
  })
})
