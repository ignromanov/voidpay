'use client'

import { Web3Provider } from '@/features/wallet-connect/providers'
import { ManualVerifyEffect } from '@/features/payment'
import type { ManualVerifyEffectProps } from '@/features/payment'

/** Scoped Web3 wrapper: checks a user-entered txHash before it is linked to the invoice. */
export function ManualTxVerifier(props: ManualVerifyEffectProps) {
  return (
    <Web3Provider>
      <ManualVerifyEffect {...props} />
    </Web3Provider>
  )
}
