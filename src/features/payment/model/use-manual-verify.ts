import { useState, useCallback } from 'react'
import { isAddressEqual } from 'viem'
import type { Address } from 'viem'
import { usePublicClient } from 'wagmi'
import { useTrackedInvoiceStore, isTxLinkedToOtherInvoice } from '@/entities/invoice'
import { isReceiptNotFound } from '@/shared/lib/web3-errors'
import { formatErrorMessage } from '../lib/error-messages'
import { verifyNativeReceipt, verifyErc20Receipt } from '../lib/verify-receipt'

export interface UseManualVerifyParams {
  contentHash: string
  networkId: number
  recipient: string
  exactTotal: bigint
  tokenAddress?: string
  decimals?: number
  tokenSymbol?: string
}

export interface ManualVerifyResult {
  verified: boolean
  actualAmount: bigint
  expectedAmount: bigint
}

export type ManualVerifyOutcome = { ok: true } | { ok: false; error: string }

export interface UseManualVerifyResult {
  verify: (txHash: string) => Promise<ManualVerifyOutcome>
  isLoading: boolean
  result?: ManualVerifyResult
  error?: string
}

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/

export function useManualVerify({
  contentHash,
  networkId,
  recipient,
  exactTotal,
  tokenAddress,
  decimals = 18,
  tokenSymbol,
}: UseManualVerifyParams): UseManualVerifyResult {
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<ManualVerifyResult | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const publicClient = usePublicClient({ chainId: networkId })

  const setTxHash = useTrackedInvoiceStore((s) => s.setTxHash)

  const verify = useCallback(async (txHash: string): Promise<ManualVerifyOutcome> => {
    const fail = (message: string): ManualVerifyOutcome => {
      setError(message)
      return { ok: false, error: message }
    }

    setError(undefined)
    setResult(undefined)

    // FR-030: format validation first — before any network call
    if (!TX_HASH_REGEX.test(txHash)) {
      return fail('Invalid transaction hash format')
    }

    // W3-006: uniqueness check — reject if linked to a different invoice
    const { invoices } = useTrackedInvoiceStore.getState()
    if (isTxLinkedToOtherInvoice(invoices, txHash, contentHash)) {
      return fail('Transaction hash is already linked to another invoice')
    }

    if (!publicClient) {
      return fail('No wallet client available for this network')
    }

    setIsLoading(true)
    try {
      const hash = txHash as `0x${string}`

      // W3-007: fetch receipt on the invoice's networkId only
      const receipt = await publicClient.getTransactionReceipt({ hash })

      if (!receipt) {
        return fail('Transaction is still pending')
      }

      if (receipt.status === 'reverted') {
        setResult({ verified: false, actualAmount: 0n, expectedAmount: exactTotal })
        return fail('Transaction reverted on-chain')
      }

      let verifyResult: { verified: boolean; actualAmount: bigint; expectedAmount: bigint; error?: string }

      if (tokenAddress) {
        // ERC-20: verify via logs, skip tx.to recipient check (tx.to is the token contract)
        const erc20Receipt = {
          status: receipt.status,
          logs: receipt.logs as Array<{
            address: `0x${string}`
            topics: [`0x${string}`, ...`0x${string}`[]]
            data: `0x${string}`
          }>,
        }
        verifyResult = verifyErc20Receipt(erc20Receipt, tokenAddress, recipient, exactTotal, decimals, tokenSymbol ?? 'TOKEN')
      } else {
        // Native: fetch tx for value, then check recipient (FR-033)
        const tx = await publicClient.getTransaction({ hash })

        if (!tx.to || !isAddressEqual(tx.to as Address, recipient as Address)) {
          return fail('Transaction recipient address does not match invoice recipient')
        }

        verifyResult = verifyNativeReceipt({ value: tx.value, to: tx.to ?? undefined, status: receipt.status }, recipient, exactTotal, decimals, tokenSymbol ?? 'ETH')
      }

      const finalResult: ManualVerifyResult = {
        verified: verifyResult.verified,
        actualAmount: verifyResult.actualAmount,
        expectedAmount: verifyResult.expectedAmount,
      }

      setResult(finalResult)

      if (!verifyResult.verified) {
        return fail(verifyResult.error ?? "Transaction amount doesn't match the expected total")
      }

      // Re-read after the awaits: discovery may have validated a payment, or another invoice taken this tx.
      const { invoices: latest } = useTrackedInvoiceStore.getState()
      if (isTxLinkedToOtherInvoice(latest, hash, contentHash)) {
        return fail('Transaction hash is already linked to another invoice')
      }
      if (!latest.find((inv) => inv.contentHash === contentHash)?.txHashValidated) {
        setTxHash(contentHash, hash, false)
      }
      return { ok: true }
    } catch (err) {
      if (isReceiptNotFound(err)) {
        return fail('Transaction not found on the invoice network, or still pending. Check the hash, or try again once it is mined.')
      }
      return fail(formatErrorMessage('RPC_ERROR'))
    } finally {
      setIsLoading(false)
    }
  }, [contentHash, recipient, exactTotal, tokenAddress, publicClient, setTxHash, decimals, tokenSymbol])

  const ret: UseManualVerifyResult = { verify, isLoading }
  if (result !== undefined) ret.result = result
  if (error !== undefined) ret.error = error
  return ret
}
