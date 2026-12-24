/**
 * useBatchCheck — Batch discovery hook for history page
 * Feature: 023-payment-verification, Phase 8 (US7)
 *
 * Checks all pending invoices of a given source (no txHash) sequentially
 * against /api/transfers. If a match is found, calls setTxHash to trigger
 * the verification flow. Processes with 2s delay between requests.
 */

'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { useTrackedInvoiceStore, isTxLinkedToOtherInvoice, type InvoiceSource } from '@/entities/invoice'
import { matchTransfer } from '../lib/match-transfer'
import type { TransferResult } from '../lib/match-transfer'
import { getLookbackDays } from '@/entities/network'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const INTER_INVOICE_DELAY_MS = 2_000

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DecodedBatchInvoice {
  toAddress: string
  networkId: number
  tokenAddress?: string
  total: string
  issuedAt: number
}

export interface UseBatchCheckParams {
  source: InvoiceSource
  decodeInvoiceUrl: (url: string) => Promise<DecodedBatchInvoice | null> | DecodedBatchInvoice | null
}

export interface UseBatchCheckResult {
  isChecking: boolean
  progress: { checked: number; total: number }
  checkAll: () => void
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useBatchCheck({ source, decodeInvoiceUrl }: UseBatchCheckParams): UseBatchCheckResult {
  const invoices = useTrackedInvoiceStore((s) => s.invoices)
  const setTxHash = useTrackedInvoiceStore((s) => s.setTxHash)
  const setValidated = useTrackedInvoiceStore((s) => s.setValidated)

  const [isChecking, setIsChecking] = useState(false)
  const [progress, setProgress] = useState<{ checked: number; total: number }>({
    checked: 0,
    total: 0,
  })

  // Abort controller ref — cancelled on unmount or when a new checkAll is called
  const abortRef = useRef<AbortController | null>(null)

  // Abort on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const checkAll = useCallback(() => {
    // Cancel any in-flight run
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    // Filter: only pending invoices of the requested source (no txHash)
    const pending = invoices.filter(
      (inv) => inv.source === source && !inv.txHash,
    )

    if (pending.length === 0) {
      setIsChecking(false)
      setProgress({ checked: 0, total: 0 })
      return
    }

    setIsChecking(true)
    setProgress({ checked: 0, total: pending.length })

    // Run sequentially via async IIFE
    void (async () => {
      for (let i = 0; i < pending.length; i++) {
        if (controller.signal.aborted) break

        const invoice = pending[i]!

        // Add inter-invoice delay (skip for first)
        if (i > 0) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, INTER_INVOICE_DELAY_MS)
            controller.signal.addEventListener('abort', () => {
              clearTimeout(timer)
              resolve()
            })
          })
        }

        if (controller.signal.aborted) break

        try {
          // Decode invoice URL via injected decoder (FSD-compliant)
          if (!invoice.invoiceUrl) continue
          const decoded = await decodeInvoiceUrl(invoice.invoiceUrl)
          if (!decoded) continue

          const { toAddress, networkId, tokenAddress, total, issuedAt } = decoded
          if (!toAddress) continue

          const category: 'external' | 'erc20' = tokenAddress ? 'erc20' : 'external'
          const exactTotal = BigInt(total ?? '0')
          const lookbackDays = getLookbackDays(issuedAt)

          const response = await fetch('/api/transfers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              toAddress,
              chainId: networkId,
              category,
              lookbackDays,
              ...(tokenAddress ? { contractAddress: tokenAddress } : {}),
            }),
            signal: controller.signal,
          })

          if (response.ok) {
            const data = (await response.json()) as { transfers: TransferResult[] }
            // Read the store now: earlier iterations may have claimed a transfer
            const { invoices: current } = useTrackedInvoiceStore.getState()
            const candidates = data.transfers.filter(
              (t) => !isTxLinkedToOtherInvoice(current, t.hash, invoice.contentHash),
            )
            const match = matchTransfer(candidates, exactTotal, issuedAt, tokenAddress)
            if (match) {
              // Exact-amount match against an on-chain transfer is sufficient
              // proof-of-payment — upgrade directly to validated with the
              // block timestamp as paidAt. Without a block time the age of the
              // payment is unknown: leave it 'confirming' for receipt checks.
              setTxHash(invoice.contentHash, match.hash, false)
              const blockTimeMs = Date.parse(match.blockTimestamp ?? '')
              if (Number.isFinite(blockTimeMs)) {
                setValidated(invoice.contentHash, true, blockTimeMs)
              }
            }
          }
        } catch {
          // Ignore fetch errors (network, abort) — continue with next invoice
        }

        if (!controller.signal.aborted) {
          setProgress((prev) => ({ ...prev, checked: prev.checked + 1 }))
        }
      }

      if (!controller.signal.aborted) {
        setIsChecking(false)
      }
    })()
  }, [invoices, source, setTxHash, setValidated, decodeInvoiceUrl])

  return { isChecking, progress, checkAll }
}
