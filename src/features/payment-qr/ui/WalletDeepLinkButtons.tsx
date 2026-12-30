'use client'

import { buildWalletDeepLink } from '../lib/build-wallet-deeplink'
import { assertAmountParity, isAmountParityOk } from '../lib/assert-amount-parity'

/** null when the invoice data cannot be put into a link: then no link is offered at all */
function buildLinks(params: Parameters<typeof buildWalletDeepLink>[1]) {
  try {
    return {
      metamask: buildWalletDeepLink('metamask', params),
      generic: buildWalletDeepLink('generic', params),
    }
  } catch {
    return null
  }
}

interface WalletDeepLinkButtonsProps {
  recipientAddress: string
  chainId: number
  /** atomic exactTotal — same value passed to buildPaymentUri */
  amount: string
  /** displayed exactTotal from computeAmounts — Shade S1 parity check */
  displayedExactTotal: string
  tokenAddress?: string
}

export function WalletDeepLinkButtons({
  recipientAddress,
  chainId,
  amount,
  displayedExactTotal,
  tokenAddress,
}: WalletDeepLinkButtonsProps) {
  const links = buildLinks({ recipientAddress, chainId, amount, tokenAddress })
  if (!links) return null

  if (!isAmountParityOk(links.metamask, displayedExactTotal)) {
    // Fail closed: never offer a deep link whose amount Magic-Dust can't match.
    if (process.env.NODE_ENV !== 'production') {
      assertAmountParity(links.metamask, displayedExactTotal)
    }
    return null
  }

  return (
    <div className="flex flex-col gap-2">
      <a
        href={links.metamask}
        className="flex items-center justify-center rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 active:scale-[0.98]"
      >
        Open in MetaMask
      </a>
      {!tokenAddress && (
        <a
          href={links.generic}
          className="inline-flex min-h-11 items-center justify-center text-xs text-zinc-400 underline"
        >
          Use a different wallet
        </a>
      )}
      <p className="text-center text-xs text-zinc-400">
        Do not change the amount — we use it to find your payment.
      </p>
    </div>
  )
}
