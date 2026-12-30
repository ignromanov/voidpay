import { formatAmount } from '@/shared/lib/amount-utils'
import { Loader2Icon } from '@/shared/ui/icons'

import type { ConfirmationProgress } from '../types'
import { ConfirmationProgressBar } from './ConfirmationProgressBar'
import { NetworkChip } from './NetworkChip'

interface ConfirmingStateProps {
  subtotal: string
  decimals: number
  currency: string
  networkId: number
  confirmations?: ConfirmationProgress | undefined
}

/** A transaction is linked but not yet validated on-chain — must never read as "paid". */
export function ConfirmingState({
  subtotal,
  decimals,
  currency,
  networkId,
  confirmations,
}: ConfirmingStateProps) {
  return (
    <div className="space-y-4" data-testid="confirming-state">
      <div className="flex items-center gap-3 pr-12">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-blue-500/20 bg-blue-500/10 text-blue-400">
          <Loader2Icon size={24} className="motion-safe:animate-spin" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-blue-300">Confirming payment</h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <NetworkChip networkId={networkId} />
            <p className="text-xs text-zinc-400">
              Transaction found. Checking it on-chain, so don&apos;t pay again.
            </p>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 items-baseline gap-2 rounded-r-lg border-l-2 border-blue-500/30 bg-blue-500/5 py-2 pl-4">
        <span className="min-w-0 truncate font-mono text-2xl font-black tracking-tight text-white sm:text-4xl">
          {formatAmount(subtotal, decimals)}
        </span>
        <span className="text-xl text-blue-300/80">{currency}</span>
      </div>

      {confirmations && confirmations.required > 0 && (
        <ConfirmationProgressBar confirmations={confirmations} />
      )}
    </div>
  )
}
