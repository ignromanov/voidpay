import type { MutableRefObject, Dispatch } from 'react'
import { isTxLinkedToOtherInvoice, useTrackedInvoiceStore } from '@/entities/invoice'
import { matchTransfer } from '../../lib/match-transfer'
import type { TransferResult } from '../../lib/match-transfer'
import { getLookbackDays } from '@/entities/network'
import { MAX_CONSECUTIVE_429 } from './constants'
import type { Action } from './reducer'

/** Drops transfers that already settle another invoice, so the search can continue. */
function unclaimed(transfers: TransferResult[], contentHash: string): TransferResult[] {
  const { invoices } = useTrackedInvoiceStore.getState()
  return transfers.filter((t) => !isTxLinkedToOtherInvoice(invoices, t.hash, contentHash))
}

// ---------------------------------------------------------------------------
// Fetch one batch of transfers
// ---------------------------------------------------------------------------

export interface DoFetchParams {
  contentHash: string
  toAddress: string
  chainId: number
  category: 'external' | 'erc20'
  issuedAt: number
  contractAddress?: string
  exactTotal: bigint
}

export interface DoFetchRefs {
  abortRef: MutableRefObject<AbortController | null>
  consec429Ref: MutableRefObject<number>
}

/**
 * Creates a doFetch callback that fetches transfers from `/api/transfers`
 * and matches against the expected total.
 */
export function createDoFetch(
  params: DoFetchParams,
  refs: DoFetchRefs,
  dispatch: Dispatch<Action>,
  flushStop: (isError?: boolean, errorMsg?: string) => void,
): () => Promise<TransferResult | null> {
  const { contentHash, toAddress, chainId, category, issuedAt, contractAddress, exactTotal } = params
  const { abortRef, consec429Ref } = refs

  return async (): Promise<TransferResult | null> => {
    if (abortRef.current) abortRef.current.abort()
    const controller = new AbortController()
    abortRef.current = controller

    dispatch({ type: 'SET_LOADING', payload: true })

    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toAddress,
          chainId,
          category,
          // Computed per fetch so a long-open tab does not slide past the issue date
          lookbackDays: getLookbackDays(issuedAt),
          ...(contractAddress ? { contractAddress } : {}),
        }),
        signal: controller.signal,
      })

      if (res.status === 429) {
        consec429Ref.current += 1
        dispatch({ type: 'SET_LOADING', payload: false })
        if (consec429Ref.current >= MAX_CONSECUTIVE_429) {
          flushStop(true, '429 Too Many Requests — polling stopped')
        }
        return null
      }

      consec429Ref.current = 0

      if (!res.ok) {
        dispatch({ type: 'SET_LOADING', payload: false })
        return null
      }

      const data = (await res.json()) as { transfers: TransferResult[] }
      const candidates = unclaimed(data.transfers, contentHash)
      const matched = matchTransfer(candidates, exactTotal, issuedAt, contractAddress)
      dispatch({ type: 'SET_LOADING', payload: false })
      return matched
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null
      dispatch({ type: 'SET_LOADING', payload: false })
      return null
    }
  }
}
