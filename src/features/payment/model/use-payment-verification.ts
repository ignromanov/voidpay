import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWaitForTransactionReceipt, useBlockNumber, usePublicClient } from 'wagmi'
import { useTrackedInvoiceStore } from '@/entities/invoice'
import { verifyNativeReceipt, verifyErc20Receipt } from '../lib/verify-receipt'
import type { VerificationResult } from '../lib/verify-receipt'
import { formatErrorMessage } from '../lib/error-messages'
import { getSoftConfirmations } from '@/entities/network'
import type { Invoice } from '@/entities/invoice'
import type { ConfirmationProgress } from '@/shared/lib/invoice-types'

// Stateless observer — we only log 'cancelled' here because usePaymentFlow
// owns the store write to avoid racing on txHash updates.
function handleVerificationReplaced(replacement: { reason: 'replaced' | 'repriced' | 'cancelled' }) {
  if (replacement.reason === 'cancelled') {
    console.warn('[usePaymentVerification] Transaction was cancelled during verification')
  }
}

export interface UsePaymentVerificationParams {
  invoice: Invoice
  contentHash: string
  txHash: `0x${string}`
  exactTotal: string
  enabled?: boolean
}

export interface UsePaymentVerificationResult {
  isVerifying: boolean
  isConfirming: boolean
  confirmations: ConfirmationProgress | undefined
  error: string | undefined
}

export function usePaymentVerification({
  invoice,
  contentHash,
  txHash,
  exactTotal,
  enabled = true,
}: UsePaymentVerificationParams): UsePaymentVerificationResult {
  const chainId = invoice.networkId
  const tokenAddress = invoice.tokenAddress
  const recipientAddress = invoice.from?.walletAddress

  const setValidated = useTrackedInvoiceStore((s) => s.setValidated)
  const setStoreError = useTrackedInvoiceStore((s) => s.setError)
  const setConfirmations = useTrackedInvoiceStore((s) => s.setConfirmations)
  const resetPaymentState = useTrackedInvoiceStore((s) => s.resetPaymentState)

  const publicClient = usePublicClient({ chainId })

  const receiptQuery = useMemo(() => ({ enabled: enabled !== false }), [enabled])

  const [verifyDone, setVerifyDone] = useState(false)
  const [verifyError, setVerifyError] = useState<string | undefined>(undefined)
  const [txBlockNumber, setTxBlockNumber] = useState<bigint | undefined>(undefined)
  const [blockTimestampMs, setBlockTimestampMs] = useState<number | undefined>(undefined)
  const [confirmations, setLocalConfirmations] = useState<ConfirmationProgress | undefined>(
    undefined,
  )

  // Both usePaymentFlow and usePaymentVerification consume useWaitForTransactionReceipt
  // in parallel on the same txHash. usePaymentFlow owns the store write (setTxHash);
  // writing here would race with it. viem's waitForTransactionReceipt internally swaps
  // to the new hash and continues polling, so we just observe via handleVerificationReplaced.
  const {
    data: receipt,
    isLoading: isReceiptLoading,
    isSuccess: isReceiptSuccess,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId,
    query: receiptQuery,
    onReplaced: handleVerificationReplaced,
  })

  // Stop watching blocks once soft-confirmation is reached or verification failed
  const needsBlockWatch = (!verifyDone && !verifyError) || (confirmations !== undefined && confirmations.current < confirmations.required)
  const { data: currentBlock } = useBlockNumber({ watch: true, chainId, query: { enabled: needsBlockWatch && enabled !== false } })

  // For native tokens: fetch tx value + to address asynchronously
  const [nativeTxValue, setNativeTxValue] = useState<bigint | undefined>(undefined)
  const [nativeTxTo, setNativeTxTo] = useState<string | undefined>(undefined)
  const [nativeFetchError, setNativeFetchError] = useState<string | undefined>(undefined)
  const nativeFetchAttempted = useRef(false)
  const receiptBlockStr = receipt?.blockNumber?.toString()

  useEffect(() => {
    if (!enabled) return
    if (tokenAddress) return
    if (!isReceiptSuccess || !receipt) return
    if (receipt.status === 'reverted') return
    if (nativeFetchAttempted.current) return

    if (!publicClient) return

    nativeFetchAttempted.current = true

    publicClient.getTransaction({ hash: txHash }).then(
      (tx) => { setNativeTxValue(tx.value); setNativeTxTo(tx.to ?? undefined) },
      (err) => {
        // We only reach here if the receipt fetch itself failed — always infra-level.
        // Never expose raw ABI-decoded text to users.
        const friendly = formatErrorMessage('RPC_ERROR')
        console.error('[usePaymentVerification] getTransaction failed:', err)
        setNativeFetchError(friendly)
      },
    )
  }, [enabled, isReceiptSuccess, receiptBlockStr, receipt, publicClient, tokenAddress, txHash])

  // Fetch the block's wall-clock timestamp once the receipt is known, so we can
  // record the transaction's actual on-chain time as paidAt instead of the
  // verifier's wall clock at confirmation time (which drifts by minutes for soft
  // confirmations and by days if the invoice was paid earlier and opened later).
  useEffect(() => {
    if (!enabled) return
    if (!isReceiptSuccess || !receipt || !publicClient) return
    if (blockTimestampMs !== undefined) return

    let cancelled = false
    publicClient.getBlock({ blockNumber: receipt.blockNumber }).then(
      (block) => {
        if (cancelled) return
        setBlockTimestampMs(Number(block.timestamp) * 1000)
      },
      (err) => {
        // Best-effort: store falls back to Date.now() if this never resolves.
        console.warn('[usePaymentVerification] getBlock for paidAt failed:', err)
      },
    )
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isReceiptSuccess, receiptBlockStr, publicClient])

  // Keep store action refs stable so async callbacks always use the latest.
  // Pattern: create ref once, update .current every render so async callbacks
  // always read the latest action without being listed as effect dependencies.
  const setStoreErrorRef = useRef(setStoreError)
  // eslint-disable-next-line react-hooks/refs -- intentional latest-ref pattern: async callbacks read .current at call time to avoid stale closures
  setStoreErrorRef.current = setStoreError
  const setConfirmationsRef = useRef(setConfirmations)
  // eslint-disable-next-line react-hooks/refs -- intentional latest-ref pattern
  setConfirmationsRef.current = setConfirmations
  const setValidatedRef = useRef(setValidated)
  // eslint-disable-next-line react-hooks/refs -- intentional latest-ref pattern
  setValidatedRef.current = setValidated

  const readyToVerify =
    isReceiptSuccess &&
    !!receipt &&
    !verifyDone &&
    verifyError === undefined &&
    nativeFetchError === undefined

  const nativeReady =
    readyToVerify && !tokenAddress && (receipt?.status === 'reverted' || nativeTxValue !== undefined)
  const erc20Ready = readyToVerify && !!tokenAddress

  // Shared post-verify logic for both ERC-20 and native
  const completeVerification = useCallback((receiptBlockNumber: bigint) => {
    const required = getSoftConfirmations(chainId)
    const current = currentBlock !== undefined
      ? Math.max(0, Number(currentBlock - receiptBlockNumber))
      : 0
    const progress: ConfirmationProgress = { current, required }
    setTxBlockNumber(receiptBlockNumber)
    setLocalConfirmations(progress)
    setConfirmationsRef.current(contentHash, progress)
    setVerifyDone(true)
  }, [chainId, currentBlock, contentHash])

  const handleVerifyError = useCallback((result: VerificationResult) => {
    // result.error is already a user-facing message produced by verifyErc20Receipt /
    // verifyNativeReceipt — not raw viem output. Safe to write directly to the store.
    const errorMsg = result.error ?? "Transaction amount doesn't match the expected total"
    // The transaction itself is wrong, so unlink it: a kept txHash would hold the invoice in
    // 'confirming' with no way to retry. RPC failures don't come through here and keep the link.
    // Skip if the store already moved to another tx (e.g. a wallet speed-up).
    const linked = useTrackedInvoiceStore.getState().getInvoice(contentHash)?.txHash
    if (linked?.toLowerCase() === txHash.toLowerCase()) resetPaymentState(contentHash)
    setStoreErrorRef.current(contentHash, `${errorMsg.replace(/\.$/, '')}. Check the transaction before paying again.`)
    setVerifyError(errorMsg)
  }, [contentHash, txHash, resetPaymentState])

  // Phase 1a: verify ERC-20 synchronously when receipt arrives
  useEffect(() => {
    if (!enabled) return
    if (!erc20Ready || !receipt) return

    if (receipt.status === 'reverted') {
      handleVerifyError({
        verified: false,
        actualAmount: 0n,
        expectedAmount: BigInt(exactTotal),
        error: 'Transaction reverted on-chain',
      })
      return
    }

    const erc20Receipt = {
      status: receipt.status,
      logs: receipt.logs as Array<{
        address: `0x${string}`
        topics: [`0x${string}`, ...`0x${string}`[]]
        data: `0x${string}`
      }>,
    }

    const result: VerificationResult = verifyErc20Receipt(
      erc20Receipt,
      tokenAddress!,
      recipientAddress ?? '',
      BigInt(exactTotal),
      invoice.decimals,
      invoice.currency ?? 'TOKEN',
    )

    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: verification state transition fires exactly once when erc20Ready flips; guard above ensures idempotency
    if (!result.verified) { handleVerifyError(result); return }
    completeVerification(receipt.blockNumber)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erc20Ready])

  // Phase 1b: verify native synchronously once tx value is fetched
  useEffect(() => {
    if (!enabled) return
    if (!nativeReady || !receipt) return

    if (receipt.status === 'reverted') {
      handleVerifyError({
        verified: false,
        actualAmount: 0n,
        expectedAmount: BigInt(exactTotal),
        error: 'Transaction reverted on-chain',
      })
      return
    }

    const result: VerificationResult = verifyNativeReceipt(
      { value: nativeTxValue!, to: nativeTxTo, status: receipt.status },
      recipientAddress ?? '',
      BigInt(exactTotal),
      invoice.decimals,
      invoice.currency ?? 'ETH',
    )

    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: verification state transition fires exactly once when nativeReady flips; guard above ensures idempotency
    if (!result.verified) { handleVerifyError(result); return }
    completeVerification(receipt.blockNumber)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativeReady, nativeTxValue])

  // Phase 1c: propagate native fetch error to store
  useEffect(() => {
    if (!enabled) return
    if (!nativeFetchError) return
    setStoreErrorRef.current(contentHash, nativeFetchError)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: propagates fetch error to local state exactly once when nativeFetchError becomes defined
    setVerifyError(nativeFetchError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativeFetchError])

  // Phase 2: count block confirmations after verification passes
  useEffect(() => {
    if (!enabled) return
    if (!verifyDone || txBlockNumber === undefined || currentBlock === undefined) return

    const requiredConfirmations = getSoftConfirmations(chainId)
    const current = Math.max(0, Number(currentBlock - txBlockNumber))
    const progress: ConfirmationProgress = { current, required: requiredConfirmations }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: confirmation counter drives UI progress bar; fires on every new block after verifyDone, no cascade risk
    setLocalConfirmations(progress)
    setConfirmationsRef.current(contentHash, progress)

    if (current >= requiredConfirmations) {
      setValidatedRef.current(contentHash, true, blockTimestampMs)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentBlock, verifyDone, txBlockNumber, blockTimestampMs])

  const isVerifying = isReceiptLoading && !isReceiptSuccess
  const isConfirming =
    verifyDone && !!(confirmations && confirmations.current < confirmations.required)

  return {
    isVerifying,
    isConfirming,
    confirmations,
    error: verifyError,
  }
}
