import { getNativeToken, getNetworkName, isVerifiedToken } from '@/entities/network'
import { formatAmount } from '@/shared/lib/amount-utils'
import type { Invoice } from '@/shared/lib/invoice-types'

interface UnverifiedTokenWarningProps {
  invoice: Invoice
  /** Exact total in atomic units: what the wallet will really send */
  exactTotal: string
}

/**
 * Warns when the invoice's token is not a known one.
 * The dangerous case has no contract at all: the link says "1,000 USDC" but, without a token
 * address, the wallet sends 1,000 of the network's own coin.
 */
export function UnverifiedTokenWarning({ invoice, exactTotal }: UnverifiedTokenWarningProps) {
  const { networkId, currency, tokenAddress, decimals } = invoice
  if (isVerifiedToken(networkId, currency, tokenAddress, decimals)) return null

  const native = getNativeToken(networkId)

  return (
    <div
      role="alert"
      data-testid="unverified-token-warning"
      className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
    >
      {tokenAddress || !native ? (
        <>
          Unverified token contract ({tokenAddress?.slice(0, 6)}...{tokenAddress?.slice(-4)}). Verify
          the token address before paying.
        </>
      ) : (
        <>
          Do not trust the token name on this invoice. Paying it sends{' '}
          <strong>
            {formatAmount(exactTotal, native.decimals)} {native.symbol}
          </strong>{' '}
          on {getNetworkName(networkId)}, not {currency}.
        </>
      )}
    </div>
  )
}
