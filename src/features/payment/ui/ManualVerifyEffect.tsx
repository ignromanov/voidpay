import { useEffect, useRef } from 'react'
import type { Invoice } from '@/shared/lib/invoice-types'
import { useManualVerify } from '../model/use-manual-verify'
import type { ManualVerifyOutcome } from '../model/use-manual-verify'

export interface ManualVerifyEffectProps {
  invoice: Invoice
  contentHash: string
  txHash: string
  exactTotal: string
  onSettled: (contentHash: string, outcome: ManualVerifyOutcome) => void
}

/**
 * Headless: checks one user-entered txHash on-chain, reports once, renders nothing.
 * Needs a WagmiProvider above it. Mount it only while a check is requested.
 */
export function ManualVerifyEffect({
  invoice,
  contentHash,
  txHash,
  exactTotal,
  onSettled,
}: ManualVerifyEffectProps) {
  const { verify } = useManualVerify({
    contentHash,
    networkId: invoice.networkId,
    recipient: invoice.from.walletAddress,
    exactTotal: BigInt(exactTotal),
    decimals: invoice.decimals,
    ...(invoice.tokenAddress ? { tokenAddress: invoice.tokenAddress } : {}),
    ...(invoice.currency ? { tokenSymbol: invoice.currency } : {}),
  })

  const verifyRef = useRef(verify)
  const onSettledRef = useRef(onSettled)
  useEffect(() => {
    verifyRef.current = verify
    onSettledRef.current = onSettled
  })

  useEffect(() => {
    let cancelled = false
    void verifyRef.current(txHash).then((outcome) => {
      if (!cancelled) onSettledRef.current(contentHash, outcome)
    })
    return () => {
      cancelled = true
    }
  }, [contentHash, txHash])

  return null
}
