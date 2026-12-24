/**
 * Guards between a matched transfer and the invoice it may settle (#397).
 * Real tracked-invoice store and real matchTransfer; only fetch is mocked.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useTrackedInvoiceStore } from '@/entities/invoice'
import { useBatchCheck } from '../use-batch-check'
import { usePaymentPolling } from '../use-payment-polling'

const mockFetch = vi.fn()

const ISSUED_AT = Math.floor(Date.now() / 1000) - 3600
const TOTAL = '1000000000000000000'
const RECIPIENT = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
const TX_A = `0x${'a'.repeat(64)}` as const
const TX_B = `0x${'b'.repeat(64)}` as const

const transfer = (hash: `0x${string}`, offsetSeconds: number | null) => ({
  hash,
  rawContract: { value: TOTAL, address: null, decimal: '18' },
  category: 'external' as const,
  blockTimestamp:
    offsetSeconds === null ? null : new Date((ISSUED_AT + offsetSeconds) * 1000).toISOString(),
})

function respondWith(...transfers: ReturnType<typeof transfer>[]) {
  mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ transfers }) })
}

function track(...ids: string[]) {
  for (const id of ids) {
    useTrackedInvoiceStore.getState().addInvoice({
      contentHash: id,
      invoiceId: id,
      invoiceUrl: `https://voidpay.xyz/pay#${id}`,
      source: 'created',
    })
  }
}

const tracked = (id: string) => useTrackedInvoiceStore.getState().getInvoice(id)

async function runBatch() {
  const { result } = renderHook(() =>
    useBatchCheck({
      source: 'created',
      decodeInvoiceUrl: () => ({
        toAddress: RECIPIENT,
        networkId: 1,
        total: TOTAL,
        issuedAt: ISSUED_AT,
      }),
    })
  )
  act(() => result.current.checkAll())
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000)
  })
  await waitFor(() => expect(result.current.isChecking).toBe(false))
}

async function runPolling(contentHash: string) {
  const { result } = renderHook(() =>
    usePaymentPolling({
      contentHash,
      toAddress: RECIPIENT,
      chainId: 1,
      category: 'external',
      exactTotal: BigInt(TOTAL),
      issuedAt: ISSUED_AT,
    })
  )
  await waitFor(() => expect(mockFetch).toHaveBeenCalled())
  await waitFor(() => expect(result.current.mode).toBe('idle'))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', mockFetch)
  mockFetch.mockReset()
  useTrackedInvoiceStore.getState().clearAll()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a payment made before the invoice was issued', () => {
  it('is ignored by the batch check', async () => {
    track('one')
    respondWith(transfer(TX_A, -3 * 86_400))
    await runBatch()
    expect(tracked('one')?.txHash).toBeUndefined()
  })

  it('is ignored by polling', async () => {
    track('one')
    respondWith(transfer(TX_A, -3 * 86_400))
    await runPolling('one')
    expect(tracked('one')?.txHash).toBeUndefined()
  })

  it('still counts 1 h before issuedAt, in the batch check', async () => {
    track('one')
    respondWith(transfer(TX_A, -3600))
    await runBatch()
    expect(tracked('one')).toMatchObject({ txHash: TX_A, txHashValidated: true })
  })

  it('still counts 1 h before issuedAt, in polling', async () => {
    track('one')
    respondWith(transfer(TX_A, -3600))
    await runPolling('one')
    expect(tracked('one')?.txHash).toBe(TX_A)
  })
})

describe('a transfer without a block time', () => {
  it('is linked but not validated by the batch check', async () => {
    track('one')
    respondWith(transfer(TX_A, null))
    await runBatch()
    expect(tracked('one')).toMatchObject({ txHash: TX_A, txHashValidated: false })
    expect(tracked('one')?.paidAt).toBeUndefined()
  })
})

describe('one transaction, two invoices (W3-006)', () => {
  it('links only one of them in the batch check', async () => {
    track('one', 'two')
    respondWith(transfer(TX_A, 60))
    await runBatch()
    const linked = useTrackedInvoiceStore.getState().invoices.filter((inv) => inv.txHash === TX_A)
    expect(linked).toHaveLength(1)
  })

  it('does not link it again from polling', async () => {
    track('one', 'two')
    useTrackedInvoiceStore.getState().setTxHash('one', TX_A)
    respondWith(transfer(TX_A, 60))
    await runPolling('two')
    expect(tracked('two')?.txHash).toBeUndefined()
  })

  it('polling takes the next free transfer', async () => {
    track('one', 'two')
    useTrackedInvoiceStore.getState().setTxHash('one', TX_A)
    respondWith(transfer(TX_A, 120), transfer(TX_B, 60))
    await runPolling('two')
    expect(tracked('two')?.txHash).toBe(TX_B)
  })
})
