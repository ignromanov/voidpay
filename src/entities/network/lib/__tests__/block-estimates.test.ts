import { describe, it, expect, vi } from 'vitest'
import {
  getMaxBlockAge,
  getAvgBlockTimeMs,
  estimateCurrentBlock,
  estimateFromBlockHex,
  estimateBlockFromTimestamp,
} from '../block-estimates'

const MAINNET_CHAIN_IDS = [1, 8453, 10, 137, 42161]
const THIRTY_DAYS_MS = 30 * 86_400 * 1000

describe('block-estimates', () => {
  describe('getMaxBlockAge', () => {
    it('returns chain-specific ~30 day DoS caps', () => {
      expect(getMaxBlockAge(1)).toBe(215_000)
      expect(getMaxBlockAge(8453)).toBe(12_960_000)
      expect(getMaxBlockAge(10)).toBe(1_296_000)
      expect(getMaxBlockAge(137)).toBe(1_728_000)
      expect(getMaxBlockAge(42161)).toBe(8_940_000)
    })

    it.each(MAINNET_CHAIN_IDS)('keeps maxBlockAge x avgBlockTime within 5%% of 30 days (chain %i)', (chainId) => {
      const spanMs = getMaxBlockAge(chainId) * getAvgBlockTimeMs(chainId)
      expect(Math.abs(spanMs - THIRTY_DAYS_MS) / THIRTY_DAYS_MS).toBeLessThanOrEqual(0.05)
    })

    it('throws for unknown chainId', () => {
      expect(() => getMaxBlockAge(999)).toThrow()
    })
  })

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

  describe('estimateCurrentBlock', () => {
    it('returns a positive number for supported chains', () => {
      const result = estimateCurrentBlock(1)
      expect(result).toBeTypeOf('number')
      expect(result!).toBeGreaterThan(0)
    })

    it('returns null for unsupported chain', () => {
      expect(estimateCurrentBlock(999)).toBeNull()
    })

    // Anchors measured via eth_getBlockByNumber on 2026-12-05 (unix seconds).
    it.each([
      [1, 26_562_194, 1_796_452_307],
      [8453, 66_309_702, 1_796_452_316],
      [10, 160_426_773, 1_796_452_323],
      [137, 98_497_892, 1_796_452_328],
      [42161, 530_359_548, 1_796_452_335],
    ])('returns the anchor block at the anchor timestamp (chain %i)', (chainId, block, unixSec) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(unixSec * 1000)
      try {
        expect(estimateCurrentBlock(chainId)).toBe(block)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('estimateFromBlockHex', () => {
    it('returns 0x-prefixed hex string for supported chains', () => {
      const now = Math.floor(Date.now() / 1000)
      const result = estimateFromBlockHex(1, now - 3600) // 1h ago
      expect(result).toMatch(/^0x[0-9a-f]+$/)
    })

    it('returns 0x1 for unsupported chains', () => {
      expect(estimateFromBlockHex(999, Math.floor(Date.now() / 1000))).toBe('0x1')
    })

    it('returns 0x1 for very old timestamps', () => {
      // A timestamp far before the reference block should clamp to 0x1
      const result = estimateFromBlockHex(1, 0)
      expect(result).toBe('0x1')
    })
  })

  describe('estimateBlockFromTimestamp', () => {
    it('computes correct fromBlock from createdAt', () => {
      const now = Date.now()
      const createdAt = Math.floor((now - 3_600_000) / 1000) // 1 hour ago (unix seconds)
      const currentBlock = 20_000_000n

      // For ETH (12.036s blocks): floor(3600s / 12.036s) = 299 blocks ago
      const result = estimateBlockFromTimestamp(createdAt, 1, currentBlock)
      expect(result).toBe(currentBlock - 299n)
    })

    it('never returns negative block number', () => {
      const veryOldCreatedAt = Math.floor((Date.now() - 365 * 24 * 3600 * 1000) / 1000) // 1 year ago
      const currentBlock = 100n
      const result = estimateBlockFromTimestamp(veryOldCreatedAt, 1, currentBlock)
      expect(result >= 0n).toBe(true)
    })
  })
})
