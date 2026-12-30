import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// Mock wagmi hooks
const mockSendTransaction = vi.fn()
const mockWriteContract = vi.fn()
const mockResetSend = vi.fn()
const mockResetWrite = vi.fn()
let mockSendData: `0x${string}` | undefined = undefined
let mockSendError: Error | null = null
let mockSendPending = false
let mockWriteData: `0x${string}` | undefined = undefined
let mockWriteError: Error | null = null
let mockWritePending = false
let mockReceiptLoading = false
let mockReceiptSuccess = false
let mockReceiptError: Error | null = null
let mockReceiptData: { status: string } | undefined = undefined
let mockIsConnected = true
let mockChainId: number | undefined = 1
const mockOpenConnectModal = vi.fn()
let mockConnectModalOpen = false

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({
    isConnected: mockIsConnected,
    address: '0xTestAddress',
    chainId: mockChainId,
    connector: { id: 'test' },
  })),
  useSendTransaction: vi.fn(() => ({
    data: mockSendData,
    isPending: mockSendPending,
    error: mockSendError,
    sendTransaction: mockSendTransaction,
    reset: mockResetSend,
  })),
  useWriteContract: vi.fn(() => ({
    data: mockWriteData,
    isPending: mockWritePending,
    error: mockWriteError,
    writeContract: mockWriteContract,
    reset: mockResetWrite,
  })),
  useWaitForTransactionReceipt: vi.fn(() => ({
    isLoading: mockReceiptLoading,
    isSuccess: mockReceiptSuccess,
    error: mockReceiptError,
    data: mockReceiptData,
  })),
  useChainId: vi.fn(() => mockChainId),
}))

// Mock RainbowKit
vi.mock('@rainbow-me/rainbowkit', () => ({
  useConnectModal: vi.fn(() => ({
    openConnectModal: mockOpenConnectModal,
    connectModalOpen: mockConnectModalOpen,
  })),
}))

// Mock entities/network
vi.mock('@/entities/network', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/entities/network')>()),
  useNetworkSwitch: vi.fn(() => ({
    switchToChain: vi.fn(),
    isSwitching: false,
    currentChainId: 1,
    error: null,
    chains: [],
  })),
  useNetworkMismatch: vi.fn(() => ({
    hasMismatch: false,
    expectedChainId: 1,
    actualChainId: 1,
    expectedChainName: 'Ethereum',
    actualChainName: 'Ethereum',
  })),
}))

// Mock toast
const mockToastInfo = vi.fn()
vi.mock('@/shared/lib/toast', () => ({
  toast: { info: (...args: unknown[]) => mockToastInfo(...args) },
}))

// Mock shared lib — useIsMobile (QW2: toast gating)
let mockIsMobile = false
vi.mock('@/shared/lib', () => ({
  useIsMobile: vi.fn(() => mockIsMobile),
}))

// Mock next/navigation — usePathname (QW3: error clearing on route change)
let mockPathname = '/pay'
vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => mockPathname),
}))

// Mock invoice store
const mockSetTxHash = vi.fn()
const mockSetError = vi.fn()
const mockResetPaymentState = vi.fn()
let mockLinkedTxHash: string | undefined

vi.mock('@/entities/invoice', () => ({
  useTrackedInvoiceStore: Object.assign(
    vi.fn((selector?: (s: Record<string, unknown>) => unknown) => {
      const store = {
        setTxHash: mockSetTxHash,
        setError: mockSetError,
        resetPaymentState: mockResetPaymentState,
      }
      return selector ? selector(store) : store
    }),
    { getState: () => ({ invoices: [{ contentHash: 'inv-hash', txHash: mockLinkedTxHash }] }) }
  ),
}))

import { usePaymentFlow } from '../use-payment-flow'
import type { Invoice } from '@/entities/invoice'

const mockInvoice = {
  invoiceId: 'INV-001',
  currency: 'ETH',
  networkId: 1,
  decimals: 18,
  from: {
    walletAddress: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  },
  items: [],
} as unknown as Invoice

describe('usePaymentFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSendData = undefined
    mockSendError = null
    mockSendPending = false
    mockWriteData = undefined
    mockWriteError = null
    mockWritePending = false
    mockReceiptLoading = false
    mockReceiptSuccess = false
    mockReceiptError = null
    mockReceiptData = undefined
    mockIsConnected = true
    mockChainId = 1
    mockConnectModalOpen = false
    mockIsMobile = false
    mockPathname = '/pay'
  })

  it('returns initial idle state', () => {
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )
    expect(result.current.step).toBe('idle')
  })

  it('handlePay dispatches START(sending) for native token on correct network', () => {
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    act(() => {
      result.current.handlePay()
    })

    expect(result.current.step).toBe('sending')

  })

  it('calls sendTransaction for native token when step is sending', () => {
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    act(() => {
      result.current.handlePay()
    })

    // The hook should call sendTransaction when entering sending state
    expect(mockSendTransaction).toHaveBeenCalled()
  })

  it('calls writeContract for ERC-20 token when step is sending', () => {
    const erc20Invoice = {
      ...mockInvoice,
      currency: 'USDC',
      tokenAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      decimals: 6,
    } as Invoice

    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: erc20Invoice, contentHash: 'inv001hash', exactTotal: '1000000' })
    )

    act(() => {
      result.current.handlePay()
    })

    expect(mockWriteContract).toHaveBeenCalled()
  })

  it('provides idleSubState derived from wallet context', () => {
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )
    expect(result.current.idleSubState).toBe('ready')
  })

  // US2: Auto-connect from disconnected
  it('dispatches START(connecting) when disconnected', () => {
    mockIsConnected = false
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    expect(result.current.idleSubState).toBe('disconnected')

    act(() => {
      result.current.handlePay()
    })

    expect(result.current.step).toBe('connecting')

  })

  // Regression: stuck-at-connecting race. User clicks during wagmi's
  // pre-hydration gap with a persisted connection. handlePay sees
  // isConnected=false, enters 'connecting', opens the Rainbow modal.
  // Then wagmi finishes the background reconnect while the modal is
  // still open. The flow must progress to 'switching' based on the
  // isConnected signal, not wait for connectModalOpen to flip.
  it('progresses from connecting to switching when wallet reconnects in background', () => {
    mockIsConnected = false
    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    // User click — starts connecting
    act(() => {
      result.current.handlePay()
    })
    expect(result.current.step).toBe('connecting')

    // Rainbow modal opens
    mockConnectModalOpen = true
    rerender()
    expect(result.current.step).toBe('connecting')

    // Background reconnect finishes while modal is still technically open.
    // Without the isConnected-first reordering, this stays stuck at 'connecting'.
    mockIsConnected = true
    rerender()

    // CONNECTED → switching → (no mismatch) → sending
    expect(result.current.step).not.toBe('connecting')
  })

  // US3: Auto-switch from wrong network
  it('dispatches START(switching) when connected on wrong network', async () => {
    mockIsConnected = true
    mockChainId = 1

    // Need to re-mock useNetworkMismatch to return hasMismatch=true
    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: true,
      expectedChainId: 137,
      actualChainId: 1,
      expectedChainName: 'Polygon',
      actualChainName: 'Ethereum',
    })

    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: { ...mockInvoice, networkId: 137 }, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    expect(result.current.idleSubState).toBe('wrong-network')

    act(() => {
      result.current.handlePay()
    })

    expect(result.current.step).toBe('switching')

  })

  it('error during sending resets to idle with error', async () => {
    // Ensure we're testing the normal flow (connected, correct network)
    mockIsConnected = true
    mockChainId = 1

    // Ensure useNetworkMismatch returns no mismatch
    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false,
      expectedChainId: 1,
      actualChainId: 1,
      expectedChainName: 'Ethereum',
      actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    // Start payment
    act(() => {
      result.current.handlePay()
    })
    expect(result.current.step).toBe('sending')

    // Simulate wagmi error
    mockSendError = Object.assign(new Error('User rejected the request.'), {
      shortMessage: 'User rejected the request.',
      name: 'UserRejectedRequestError',
    })
    rerender()

    // Should silently reset to idle (no error state) and show toast
    expect(result.current.step).toBe('idle')
    expect(result.current.error).toBeNull()
    expect(mockToastInfo).toHaveBeenCalledWith('Payment canceled', { duration: 4000 })
  })

  it('calls store.setError when error occurs', async () => {
    // Ensure we're testing the normal flow (connected, correct network)
    mockIsConnected = true
    mockChainId = 1

    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false,
      expectedChainId: 1,
      actualChainId: 1,
      expectedChainName: 'Ethereum',
      actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    act(() => {
      result.current.handlePay()
    })

    mockSendError = new Error('Something went wrong')
    rerender()

    expect(mockSetError).toHaveBeenCalledWith(
      'inv001hash',
      'Something went wrong: Try again.',
    )
  })

  it('error resets step to idle', async () => {
    mockIsConnected = true
    mockChainId = 1

    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false,
      expectedChainId: 1,
      actualChainId: 1,
      expectedChainName: 'Ethereum',
      actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    act(() => {
      result.current.handlePay()
    })
    expect(result.current.step).toBe('sending')

    mockSendError = new Error('Insufficient funds')
    rerender()

    expect(result.current.step).toBe('idle')
    expect(result.current.error).not.toBeNull()
  })

  it('calls resetSend and resetWrite when handlePay is called after an error', async () => {
    mockIsConnected = true
    mockChainId = 1

    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false,
      expectedChainId: 1,
      actualChainId: 1,
      expectedChainName: 'Ethereum',
      actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    // Trigger initial payment
    act(() => {
      result.current.handlePay()
    })
    expect(result.current.step).toBe('sending')

    // Simulate error to return to idle
    mockSendError = new Error('Insufficient funds')
    rerender()
    expect(result.current.step).toBe('idle')

    // Clear error so it doesn't re-fire the error effect
    mockSendError = null
    rerender()

    // Retry — should call reset functions
    act(() => {
      result.current.handlePay()
    })

    expect(mockResetSend).toHaveBeenCalled()
    expect(mockResetWrite).toHaveBeenCalled()
  })

  it('dispatches ERROR when receipt status is reverted', async () => {
    mockIsConnected = true
    mockChainId = 1

    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false,
      expectedChainId: 1,
      actualChainId: 1,
      expectedChainName: 'Ethereum',
      actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv001hash', exactTotal: '1000000000000000000' })
    )

    // Start payment and get to sending state
    act(() => {
      result.current.handlePay()
    })
    expect(result.current.step).toBe('sending')

    // Simulate TX hash arriving → confirming
    mockSendData = '0xdeadbeef' as `0x${string}`
    rerender()
    expect(result.current.step).toBe('confirming')

    // Simulate reverted receipt
    mockReceiptSuccess = true
    mockReceiptData = { status: 'reverted' }
    rerender()

    expect(result.current.step).toBe('idle')
    expect(result.current.error).not.toBeNull()
    expect(result.current.error?.message).toContain('rejected by the blockchain')
  })

  // QW2 — mobile toast gating
  it('handleCancel fires toast only on desktop (isMobile=false)', () => {
    mockIsMobile = false
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'qw2hash', exactTotal: '1000000000000000000' })
    )
    act(() => { result.current.handleCancel() })
    expect(mockToastInfo).toHaveBeenCalledWith('Payment canceled', { duration: 3000 })
  })

  it('handleCancel suppresses toast on mobile (isMobile=true)', () => {
    mockIsMobile = true
    const { result } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'qw2hash-mobile', exactTotal: '1000000000000000000' })
    )
    act(() => { result.current.handleCancel() })
    expect(mockToastInfo).not.toHaveBeenCalledWith('Payment canceled', { duration: 3000 })
  })

  // QW3 — error clears on reconnect
  it('clears error on reconnect when idle with error', async () => {
    mockIsConnected = true
    mockChainId = 1
    const { useNetworkMismatch } = await import('@/entities/network')
    vi.mocked(useNetworkMismatch).mockReturnValue({
      hasMismatch: false, expectedChainId: 1, actualChainId: 1,
      expectedChainName: 'Ethereum', actualChainName: 'Ethereum',
    })

    const { result, rerender } = renderHook(() =>
      usePaymentFlow({ invoice: mockInvoice, contentHash: 'qw3hash', exactTotal: '1000000000000000000' })
    )

    // Cause an error
    act(() => { result.current.handlePay() })
    mockSendError = new Error('Insufficient funds')
    rerender()
    expect(result.current.error).not.toBeNull()

    // Disconnect then reconnect — error must clear
    mockSendError = null
    mockIsConnected = false
    rerender()
    mockIsConnected = true
    rerender()

    expect(result.current.error).toBeNull()
  })

  describe('transaction cancelled in the wallet', () => {
    const HASH = '0xaaaa' as `0x${string}`
    const CANCEL_HASH = '0xcccc' as `0x${string}`

    async function cancelWith(linked: string | undefined) {
      mockLinkedTxHash = linked
      const { useWaitForTransactionReceipt } = await import('wagmi')
      renderHook(() =>
        usePaymentFlow({ invoice: mockInvoice, contentHash: 'inv-hash', exactTotal: '1000000000000000000' })
      )
      const options = vi.mocked(useWaitForTransactionReceipt).mock.lastCall?.[0]
      act(() => {
        options?.onReplaced?.({
          reason: 'cancelled',
          replacedTransaction: { hash: HASH },
          transaction: { hash: CANCEL_HASH },
        } as never)
      })
    }

    it.each([HASH, CANCEL_HASH])('unlinks it when the invoice points at %s', async (linked) => {
      await cancelWith(linked)
      expect(mockResetPaymentState).toHaveBeenCalledWith('inv-hash')
    })

    it.each([undefined, '0xdddd'])('leaves the invoice alone when it points at %s', async (linked) => {
      await cancelWith(linked)
      expect(mockResetPaymentState).not.toHaveBeenCalled()
    })
  })
})
