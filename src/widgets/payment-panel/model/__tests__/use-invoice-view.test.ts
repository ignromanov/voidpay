import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor, TEST_INVOICES } from '@/shared/lib/test-utils'

let mockHash = ''
vi.mock('@/shared/lib/hooks', () => ({
  useHashFragment: () => mockHash,
}))

const mockParseInvoiceHash = vi.fn()
const mockMapParseError = vi.fn((..._args: unknown[]) => 'CORRUPTED_DATA' as const)
vi.mock('@/features/invoice-codec', () => ({
  parseInvoiceHash: (...args: unknown[]) => mockParseInvoiceHash(...args),
  mapParseErrorToDecodeType: (...args: unknown[]) => mockMapParseError(...args),
}))

const mockTrack = vi.fn()
vi.mock('@/features/analytics', () => ({
  track: (...args: unknown[]) => mockTrack(...args),
  AnalyticsEvent: {
    ERROR_DECODE: 'error_decode',
    INVOICE_VIEW: 'invoice_view',
    PAY_VERIFY: 'pay_verify',
    PAY_PAGE_LOAD: 'pay_page_load',
  },
  getReferrerDomain: () => 'direct',
}))

vi.mock('@/features/payment', () => ({
  usePaymentPolling: () => ({
    mode: 'idle',
    isLoading: false,
    startAutoCheck: vi.fn(),
    startManualCheck: vi.fn(),
    startAggressivePolling: vi.fn(),
    startWatching: vi.fn(),
    stop: vi.fn(),
  }),
}))

const mockToast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }))
vi.mock('@/shared/lib/toast', () => ({ toast: mockToast }))

import { useInvoiceView } from '../use-invoice-view'
import { useTrackedInvoiceStore } from '@/entities/invoice'

describe('useInvoiceView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHash = ''
    useTrackedInvoiceStore.setState({ invoices: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sets EMPTY_HASH error after hydration when hash is empty', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useInvoiceView({ source: 'received' }))

    act(() => {
      vi.advanceTimersByTime(250)
    })

    expect(result.current.errorType).toBe('EMPTY_HASH')
    expect(result.current.invoice).toBeNull()
    expect(mockTrack).toHaveBeenCalledWith('error_decode', {
      error_type: 'EMPTY_HASH',
      page: 'pay',
    })
  })

  it('decodes valid hash and populates invoice and contentHash', async () => {
    const invoice = TEST_INVOICES.minimal()
    mockHash = 'valid-hash-fragment'
    mockParseInvoiceHash.mockResolvedValue({
      success: true,
      data: invoice,
      contentHash: '0xcontenthash123',
    })

    const { result } = renderHook(() => useInvoiceView({ source: 'received' }))

    await waitFor(() => {
      expect(result.current.invoice).toEqual(invoice)
    })
    expect(result.current.contentHash).toBe('0xcontenthash123')
    expect(result.current.errorType).toBeNull()
    expect(result.current.panelStatus).toBe('pending')
  })

  it('maps decode error when parseInvoiceHash fails', async () => {
    mockHash = 'corrupted-hash'
    mockParseInvoiceHash.mockResolvedValue({
      success: false,
      error: new Error('bad payload'),
    })

    const { result } = renderHook(() => useInvoiceView({ source: 'created' }))

    await waitFor(() => {
      expect(result.current.errorType).toBe('CORRUPTED_DATA')
    })
    expect(result.current.invoice).toBeNull()
    expect(mockMapParseError).toHaveBeenCalledWith('bad payload')
    expect(mockTrack).toHaveBeenCalledWith('error_decode', {
      error_type: 'CORRUPTED_DATA',
      page: 'invoice',
    })
  })

  describe('manual txHash', () => {
    const HASH = `0x${'a'.repeat(64)}` as const
    const UPPER = `0x${'A'.repeat(64)}` as const
    const CONTENT_HASH = '0xcontenthash123'

    async function renderDecoded() {
      mockHash = 'valid-hash-fragment'
      mockParseInvoiceHash.mockResolvedValue({
        success: true,
        data: TEST_INVOICES.minimal(),
        contentHash: CONTENT_HASH,
      })
      const hook = renderHook(() => useInvoiceView({ source: 'received' }))
      await waitFor(() => expect(hook.result.current.contentHash).toBe(CONTENT_HASH))
      return hook
    }

    const trackedInvoice = () =>
      useTrackedInvoiceStore.getState().invoices.find((inv) => inv.contentHash === CONTENT_HASH)

    it('rejects a tx already linked to another invoice (W3-006)', async () => {
      const { result } = await renderDecoded()
      act(() => {
        const store = useTrackedInvoiceStore.getState()
        store.trackView({
          contentHash: 'other-invoice',
          invoiceId: 'INV-OTHER',
          invoiceUrl: 'http://localhost/pay#other',
          source: 'received',
          viewedAt: '2026-01-01T00:00:00.000Z',
        })
        store.setTxHash('other-invoice', HASH, true)
      })

      act(() => result.current.verifyTxHash({ txHash: HASH }))

      expect(trackedInvoice()?.txHash).toBeUndefined()
      expect(mockToast.error).toHaveBeenCalledWith('This transaction is already linked to another invoice')
    })

    it('recognises its own tx in a different hex case', async () => {
      const { result } = await renderDecoded()
      act(() => useTrackedInvoiceStore.getState().setTxHash(CONTENT_HASH, HASH, true))

      act(() => result.current.verifyTxHash({ txHash: UPPER }))

      expect(trackedInvoice()?.txHash).toBe(HASH)
      expect(mockToast.info).toHaveBeenCalledWith('This transaction is already linked to this invoice')
    })

    it('only requests an on-chain check and leaves the invoice pending (#440)', async () => {
      const { result } = await renderDecoded()
      act(() => result.current.verifyTxHash({ txHash: HASH }))

      expect(result.current.manualTxHash).toBe(HASH)
      expect(trackedInvoice()?.txHash).toBeUndefined()
      expect(result.current.panelStatus).toBe('pending')
    })

    it('surfaces a failed check and allows a retry with the same hash', async () => {
      const { result } = await renderDecoded()
      act(() => result.current.verifyTxHash({ txHash: HASH }))
      act(() => result.current.onManualVerifySettled(CONTENT_HASH, { ok: false, error: 'Reverted' }))

      expect(result.current.manualTxHash).toBeNull()
      expect(result.current.storedError).toBe('Reverted')
      expect(result.current.panelStatus).toBe('pending')

      act(() => result.current.verifyTxHash({ txHash: HASH }))
      expect(result.current.manualTxHash).toBe(HASH)
      expect(result.current.storedError).toBeNull()
    })
  })
})
