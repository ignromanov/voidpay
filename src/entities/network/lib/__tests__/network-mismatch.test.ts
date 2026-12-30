/**
 * T033-test: Unit test for network mismatch detection
 *
 * Tests detection when invoice network doesn't match connected network.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// Chain the wallet is really on (useAccount) vs. the one wagmi's config state is clamped to (useChainId)
let mockChainId: number | undefined = 1
let mockConfigChainId = 1

// Mock wagmi with all required exports
vi.mock('wagmi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wagmi')>()
  return {
    ...actual,
    useAccount: vi.fn(() => ({ chainId: mockChainId, isConnected: mockChainId !== undefined })),
    useChainId: vi.fn(() => mockConfigChainId),
  }
})

describe('network-mismatch', () => {
  beforeEach(() => {
    vi.resetModules()
    mockChainId = 1
    mockConfigChainId = 1
  })

  describe('detectNetworkMismatch', () => {
    it('should export detectNetworkMismatch function', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      expect(detectNetworkMismatch).toBeDefined()
    }, 60000) // Increase timeout for dynamic import with coverage

    it('should return false when networks match', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 1,
        connectedChainId: 1,
      })
      expect(result.hasMismatch).toBe(false)
    })

    it('should return true when networks differ', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 1,
        connectedChainId: 137,
      })
      expect(result.hasMismatch).toBe(true)
    })

    it('should include expected and actual chain IDs', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 42161,
        connectedChainId: 10,
      })
      expect(result.expectedChainId).toBe(42161)
      expect(result.actualChainId).toBe(10)
    })

    it('should handle undefined connected chain', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 1,
        connectedChainId: undefined,
      })
      expect(result.hasMismatch).toBe(true)
      expect(result.actualChainId).toBeUndefined()
    })

    it('should include chain names for known chains', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 1,
        connectedChainId: 137,
      })
      expect(result.expectedChainName).toBe('Ethereum')
      expect(result.actualChainName).toBe('Polygon')
    })

    it('should return "Unknown" for unknown invoice chain', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 999999,
        connectedChainId: 1,
      })
      expect(result.expectedChainName).toBe('Unknown')
    })

    it('should return undefined for unknown connected chain', async () => {
      const { detectNetworkMismatch } = await import('../network-mismatch')
      const result = detectNetworkMismatch({
        invoiceChainId: 1,
        connectedChainId: 999999,
      })
      expect(result.actualChainName).toBeUndefined()
    })
  })

  describe('useNetworkMismatch', () => {
    it('should export useNetworkMismatch hook', async () => {
      const { useNetworkMismatch } = await import('../network-mismatch')
      expect(useNetworkMismatch).toBeDefined()
    })

    it('should detect no mismatch when chains match', async () => {
      mockChainId = 1
      const { useNetworkMismatch } = await import('../network-mismatch')
      const { result } = renderHook(() => useNetworkMismatch(1))

      expect(result.current.hasMismatch).toBe(false)
      expect(result.current.expectedChainId).toBe(1)
      expect(result.current.actualChainId).toBe(1)
    })

    it('should detect mismatch when chains differ', async () => {
      mockChainId = 137
      const { useNetworkMismatch } = await import('../network-mismatch')
      const { result } = renderHook(() => useNetworkMismatch(1))

      expect(result.current.hasMismatch).toBe(true)
      expect(result.current.expectedChainId).toBe(1)
      expect(result.current.actualChainId).toBe(137)
    })

    it.each([56, 43114, 324])(
      'flags a wallet on unconfigured chain %i although useChainId() still reports the invoice chain',
      async (walletChainId) => {
        mockChainId = walletChainId
        mockConfigChainId = 1
        const { useNetworkMismatch } = await import('../network-mismatch')
        const { result } = renderHook(() => useNetworkMismatch(1))

        expect(result.current.hasMismatch).toBe(true)
        expect(result.current.actualChainId).toBe(walletChainId)
      },
    )

    it('fails closed when the wallet chain is unknown', async () => {
      mockChainId = undefined
      const { useNetworkMismatch } = await import('../network-mismatch')
      const { result } = renderHook(() => useNetworkMismatch(1))

      expect(result.current.hasMismatch).toBe(true)
    })
  })
})
