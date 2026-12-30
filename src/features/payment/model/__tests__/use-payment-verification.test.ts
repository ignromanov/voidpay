import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

// Mock state for wagmi hooks
let mockReceiptData: {
  blockNumber: bigint
  status: string
  logs: Array<{ topics: string[]; data: string; address: string }>
  transactionHash: `0x${string}`
} | undefined = undefined
let mockReceiptLoading = false
let mockReceiptSuccess = false
let mockReceiptError: Error | null = null
let mockCurrentBlockNumber: bigint = 100n

// Fixed block timestamp returned by getBlock mock.
// 1_700_000_000 seconds (2023-11-14 UTC) → 1_700_000_000_000 ms.
const MOCK_BLOCK_TIMESTAMP_S = 1_700_000_000n
const MOCK_BLOCK_TIMESTAMP_MS = 1_700_000_000_000

vi.mock('wagmi', () => ({
  useWaitForTransactionReceipt: vi.fn(() => ({
    data: mockReceiptData,
    isLoading: mockReceiptLoading,
    isSuccess: mockReceiptSuccess,
    error: mockReceiptError,
  })),
  useBlockNumber: vi.fn(() => ({
    data: mockCurrentBlockNumber,
  })),
  usePublicClient: vi.fn(() => ({
    getTransaction: vi.fn().mockResolvedValue({
      hash: '0xabc123' as `0x${string}`,
      value: 1000000000000000000n,
    }),
    getTransactionReceipt: vi.fn().mockResolvedValue(mockReceiptData),
    getBlock: vi.fn().mockResolvedValue({ timestamp: MOCK_BLOCK_TIMESTAMP_S }),
  })),
}))

// Mock verify functions (modules to implement)
const mockVerifyNativeReceipt = vi.fn()
const mockVerifyErc20Receipt = vi.fn()

vi.mock('../../lib/verify-receipt', () => ({
  verifyNativeReceipt: (...args: unknown[]) => mockVerifyNativeReceipt(...args),
  verifyErc20Receipt: (...args: unknown[]) => mockVerifyErc20Receipt(...args),
}))

// Mock invoice store
const mockSetValidated = vi.fn()
const mockSetError = vi.fn()
const mockSetConfirmations = vi.fn()

const mockResetPaymentState = vi.fn()
let mockLinkedTxHash: string | undefined

vi.mock('@/entities/invoice', () => {
  const getState = () => ({
    setValidated: mockSetValidated,
    setError: mockSetError,
    setConfirmations: mockSetConfirmations,
    resetPaymentState: mockResetPaymentState,
    getInvoice: () => ({ txHash: mockLinkedTxHash }),
  })
  const hook = (selector?: (s: Record<string, unknown>) => unknown) =>
    selector ? selector(getState()) : getState()
  return { useTrackedInvoiceStore: Object.assign(hook, { getState }) }
})

import { usePaymentVerification } from '../use-payment-verification'
import type { Invoice } from '@/entities/invoice'

const MOCK_TX_HASH = '0xdeadbeef00000000000000000000000000000000000000000000000000000001' as `0x${string}`

const mockNativeInvoice = {
  version: 2,
  invoiceId: 'INV-NATIVE-001',
  currency: 'ETH',
  networkId: 1,
  decimals: 18,
  from: {
    walletAddress: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  },
  items: [],
} as unknown as Invoice

const mockErc20Invoice = {
  version: 2,
  invoiceId: 'INV-ERC20-001',
  currency: 'USDC',
  networkId: 1,
  decimals: 6,
  tokenAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  from: {
    walletAddress: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  },
  items: [],
} as unknown as Invoice

describe('usePaymentVerification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockLinkedTxHash = MOCK_TX_HASH
    mockReceiptData = undefined
    mockReceiptLoading = false
    mockReceiptSuccess = false
    mockReceiptError = null
    mockCurrentBlockNumber = 100n

    mockVerifyNativeReceipt.mockReturnValue({ verified: true, actualAmount: '1000000000000000000' })
    mockVerifyErc20Receipt.mockReturnValue({ verified: true, actualAmount: '1000000' })
  })

  // Test case 1: Native tx verified → soft confirm counting → setValidated called after threshold
  it('native tx: calls setValidated after reaching ETH soft confirmation threshold (3 blocks)', async () => {
    // ETH needs 3 blocks confirmation (FR-008)
    const receiptBlockNumber = 97n // mined at block 97
    mockReceiptData = {
      blockNumber: receiptBlockNumber,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    // Current block = 100, receipt block = 97, delta = 3 — threshold met
    mockCurrentBlockNumber = 100n

    renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    await waitFor(() => {
      expect(mockSetValidated).toHaveBeenCalledWith('native-001-hash', true, MOCK_BLOCK_TIMESTAMP_MS)
    })

    expect(mockSetError).not.toHaveBeenCalled()
  })

  // Test case 2: ERC-20 tx verified → soft confirm → setValidated
  it('ERC-20 tx: calls setValidated after soft confirmation threshold', async () => {
    // Arbitrum/Optimism needs 1 block, but we test with networkId=1 (ETH) here via ERC-20
    const receiptBlockNumber = 97n
    mockReceiptData = {
      blockNumber: receiptBlockNumber,
      status: 'success',
      logs: [
        {
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          topics: [
            '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
            '0x0000000000000000000000000000000000000000000000000000000000000001',
            '0x000000000000000000000000d8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
          ],
          data: '0x00000000000000000000000000000000000000000000000000000000000f4240',
        },
      ],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n // delta = 3, ETH threshold met

    renderHook(() =>
      usePaymentVerification({
        invoice: mockErc20Invoice,
        contentHash: 'erc20-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000',
      })
    )

    await waitFor(() => {
      expect(mockSetValidated).toHaveBeenCalledWith('erc20-001-hash', true, MOCK_BLOCK_TIMESTAMP_MS)
    })

    expect(mockSetError).not.toHaveBeenCalled()
  })

  // Test case 3: Amount mismatch → error state (no setValidated called)
  it('amount mismatch: calls setError and does NOT call setValidated', async () => {
    mockVerifyNativeReceipt.mockReturnValue({
      verified: false,
      actualAmount: '900000000000000000', // wrong amount
    })

    mockReceiptData = {
      blockNumber: 97n,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n

    renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    await waitFor(() => {
      expect(mockSetError).toHaveBeenCalledWith(
        'native-001-hash',
        expect.stringContaining("amount doesn't match"),
      )
    })

    expect(mockSetValidated).not.toHaveBeenCalled()
    // Unlinked, so the invoice leaves 'confirming' and the payer can retry
    expect(mockResetPaymentState).toHaveBeenCalledWith('native-001-hash')
    expect(mockSetError).toHaveBeenCalledWith(
      'native-001-hash',
      expect.stringContaining('before paying again'),
    )
  })

  it('does not unlink a newer tx when the old one fails verification', async () => {
    mockLinkedTxHash = `0x${'b'.repeat(64)}`
    mockVerifyNativeReceipt.mockReturnValue({ verified: false, actualAmount: 1n, expectedAmount: 2n })
    mockReceiptData = { blockNumber: 97n, status: 'success', logs: [], transactionHash: MOCK_TX_HASH }
    mockReceiptSuccess = true

    renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    await waitFor(() => expect(mockSetError).toHaveBeenCalled())
    expect(mockResetPaymentState).not.toHaveBeenCalled()
  })

  // Test case 4: Confirmation progress updates (e.g., "2/3" exposed by hook)
  it('exposes confirmation progress with current/required counts', async () => {
    const receiptBlockNumber = 98n // mined at block 98
    mockReceiptData = {
      blockNumber: receiptBlockNumber,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    // current block = 99, delta = 1 — only 1 of 3 blocks confirmed
    mockCurrentBlockNumber = 99n

    const { result } = renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    await waitFor(() => {
      expect(result.current.confirmations).toBeDefined()
      expect(result.current.confirmations?.current).toBeGreaterThanOrEqual(1)
      expect(result.current.confirmations?.required).toBe(3) // ETH threshold
    })
  })

  // Test case 5: Block counting until threshold reached (ETH needs 3 blocks)
  it('does NOT call setValidated until block threshold is reached', async () => {
    const receiptBlockNumber = 98n
    mockReceiptData = {
      blockNumber: receiptBlockNumber,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    // current block = 99, delta = 1 — ETH needs 3, threshold NOT met
    mockCurrentBlockNumber = 99n

    const { rerender } = renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    // Wait a tick — threshold not met, setValidated must NOT be called yet
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(mockSetValidated).not.toHaveBeenCalled()

    // Advance to block 101 (delta = 3, threshold met)
    mockCurrentBlockNumber = 101n
    rerender()

    await waitFor(() => {
      expect(mockSetValidated).toHaveBeenCalledWith('native-001-hash', true, MOCK_BLOCK_TIMESTAMP_MS)
    })
  })

  // Test case: enabled=false prevents all verification side effects
  it('enabled=false: does not verify or count confirmations', async () => {
    mockReceiptData = {
      blockNumber: 97n,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n

    const { result } = renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
        enabled: false,
      })
    )

    // Wait a tick to let any effects fire
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(mockSetValidated).not.toHaveBeenCalled()
    expect(mockSetError).not.toHaveBeenCalled()
    expect(mockSetConfirmations).not.toHaveBeenCalled()
    expect(result.current.isVerifying).toBe(false)
  })

  // Test case: enabled false→true starts verification
  it('enabled false→true: starts verification on re-enable', async () => {
    mockReceiptData = {
      blockNumber: 97n,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n

    const { rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        usePaymentVerification({
          invoice: mockNativeInvoice,
          contentHash: 'native-001-hash',
          txHash: MOCK_TX_HASH,
          exactTotal: '1000000000000000000',
          enabled,
        }),
      { initialProps: { enabled: false } }
    )

    // Nothing called yet
    expect(mockSetValidated).not.toHaveBeenCalled()

    // Re-enable
    rerender({ enabled: true })

    await waitFor(() => {
      expect(mockSetValidated).toHaveBeenCalledWith('native-001-hash', true, MOCK_BLOCK_TIMESTAMP_MS)
    })
  })

  // Test case 6: Page reload during soft-confirm → re-fetches receipt and resumes from current block
  it('resumes soft-confirmation progress from current block height on re-mount (page reload)', async () => {
    // Simulate: tx was submitted, page reloaded, now we re-mount the hook.
    // Receipt already exists (block 97), current block is already 99 (2/3 confirmed).
    const receiptBlockNumber = 97n
    mockReceiptData = {
      blockNumber: receiptBlockNumber,
      status: 'success',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    // current block = 99: delta = 2, NOT yet at threshold 3
    mockCurrentBlockNumber = 99n

    const { result, rerender } = renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-001-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    // Hook should reflect 2 confirmations out of 3 (re-fetched from chain)
    await waitFor(() => {
      expect(result.current.confirmations).toBeDefined()
      expect(result.current.confirmations?.current).toBe(2)
      expect(result.current.confirmations?.required).toBe(3)
    })

    // Still NOT validated yet
    expect(mockSetValidated).not.toHaveBeenCalled()

    // Block advances to 100 — delta = 3, threshold met
    mockCurrentBlockNumber = 100n
    rerender()

    await waitFor(() => {
      expect(mockSetValidated).toHaveBeenCalledWith('native-001-hash', true, MOCK_BLOCK_TIMESTAMP_MS)
    })
  })

  it('native tx: rejects reverted receipt and does NOT call setValidated', async () => {
    mockReceiptData = {
      blockNumber: 97n,
      status: 'reverted',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n

    renderHook(() =>
      usePaymentVerification({
        invoice: mockNativeInvoice,
        contentHash: 'native-reverted-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000000000000000',
      })
    )

    await waitFor(() => {
      expect(mockSetError).toHaveBeenCalledWith(
        'native-reverted-hash',
        'Transaction reverted on-chain. Check the transaction before paying again.',
      )
    })

    expect(mockSetValidated).not.toHaveBeenCalled()
    expect(mockVerifyNativeReceipt).not.toHaveBeenCalled()
  })

  it('ERC-20 tx: rejects reverted receipt and does NOT call setValidated', async () => {
    mockReceiptData = {
      blockNumber: 97n,
      status: 'reverted',
      logs: [],
      transactionHash: MOCK_TX_HASH,
    }
    mockReceiptSuccess = true
    mockCurrentBlockNumber = 100n

    renderHook(() =>
      usePaymentVerification({
        invoice: mockErc20Invoice,
        contentHash: 'erc20-reverted-hash',
        txHash: MOCK_TX_HASH,
        exactTotal: '1000000',
      })
    )

    await waitFor(() => {
      expect(mockSetError).toHaveBeenCalledWith(
        'erc20-reverted-hash',
        'Transaction reverted on-chain. Check the transaction before paying again.',
      )
    })

    expect(mockSetValidated).not.toHaveBeenCalled()
    expect(mockVerifyErc20Receipt).not.toHaveBeenCalled()
  })
})
