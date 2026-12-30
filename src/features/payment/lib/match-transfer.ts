import { isAddressEqual } from 'viem'
import type { Address } from 'viem'

export interface TransferResult {
  hash: `0x${string}`
  rawContract: {
    value: string
    address: string | null
    decimal: string
  }
  category: 'external' | 'erc20'
  blockTimestamp?: string | null
}

/** The issue date is editable in the form, so allow a day of slack. */
const PRE_ISSUE_TOLERANCE_MS = 86_400_000

/**
 * A missing or unparsable block time does not disqualify a transfer: callers link it
 * without marking the invoice as paid, and the receipt check decides (#397).
 */
function isOlderThanInvoice(transfer: TransferResult, issuedAt: number): boolean {
  const minedAt = Date.parse(transfer.blockTimestamp ?? '')
  return minedAt < issuedAt * 1000 - PRE_ISSUE_TOLERANCE_MS
}

/** ERC-20 invoices need a transfer of that very token, native ones a plain coin transfer. */
function isExpectedAsset(transfer: TransferResult, expectedContract?: string): boolean {
  const { address } = transfer.rawContract
  if (!expectedContract) return transfer.category === 'external' && !address
  if (transfer.category !== 'erc20' || !address) return false
  try {
    return isAddressEqual(address as Address, expectedContract as Address)
  } catch {
    return false
  }
}

/**
 * Find the first transfer of the invoiced asset that matches the expected total, ignoring
 * transfers mined more than a day before `issuedAt` (unix seconds).
 */
export function matchTransfer(
  transfers: TransferResult[],
  exactTotal: bigint,
  issuedAt: number,
  expectedContract?: string,
): TransferResult | null {
  for (const t of transfers) {
    if (isOlderThanInvoice(t, issuedAt)) continue
    if (!isExpectedAsset(t, expectedContract)) continue

    // Safe BigInt conversion — skip malformed values
    try {
      const transferValue = BigInt(t.rawContract.value)
      if (transferValue === exactTotal) {
        return t
      }
    } catch {
      continue
    }
  }
  return null
}
