/**
 * Build an EIP-681 payment URI for mobile wallet QR scanning.
 *
 * @see https://eips.ethereum.org/EIPS/eip-681
 *
 * Native token (ETH/MATIC):
 *   ethereum:0xRecipient@chainId?value=amountInWei
 *
 * ERC-20 token (USDC/USDT/DAI):
 *   ethereum:0xTokenAddress@chainId/transfer?address=0xRecipient&uint256=amount
 */

interface PaymentUriParams {
  /** Recipient wallet address */
  recipientAddress: string
  /** Chain ID (1 = Ethereum, 42161 = Arbitrum, etc.) */
  chainId: number
  /** Total amount in atomic units (bigint string) */
  amount: string
  /** ERC-20 token contract address (undefined = native token) */
  tokenAddress?: string | undefined
}

/**
 * Strict formats: these values are pasted into a URI that a wallet acts on, so an address
 * like `0x…?value=1` must not pass, nor an amount like `-1`, `0`, `0x10` or ` 5 ` that
 * BigInt() would accept. Error messages leave the values out (privacy invariant).
 */
const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/
const POSITIVE_INTEGER = /^[1-9]\d*$/

function assertAddress(value: string, label: string): void {
  if (!HEX_ADDRESS.test(value)) {
    throw new Error(`[buildPaymentUri] Invalid ${label}: expected 0x and 40 hex characters`)
  }
}

export function buildPaymentUri({
  recipientAddress,
  chainId,
  amount,
  tokenAddress,
}: PaymentUriParams): string {
  assertAddress(recipientAddress, 'recipientAddress')

  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error(
      `[buildPaymentUri] Invalid chainId: expected positive integer, got ${chainId}`
    )
  }

  if (!POSITIVE_INTEGER.test(amount)) {
    throw new Error('[buildPaymentUri] Invalid amount: expected a positive integer in atomic units')
  }

  if (tokenAddress) {
    assertAddress(tokenAddress, 'tokenAddress')
    // ERC-20: ethereum:0xToken@chainId/transfer?address=0xRecipient&uint256=amount
    return `ethereum:${tokenAddress}@${chainId}/transfer?address=${recipientAddress}&uint256=${amount}`
  }

  // Native: ethereum:0xRecipient@chainId?value=amount
  return `ethereum:${recipientAddress}@${chainId}?value=${amount}`
}

/** For rendering: null instead of a throw when the invoice data cannot be put into a URI. */
export function tryBuildPaymentUri(params: PaymentUriParams): string | null {
  try {
    return buildPaymentUri(params)
  } catch {
    return null
  }
}
