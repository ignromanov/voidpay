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

/** A missing or unparsable block time does not disqualify a transfer. */
function isOlderThanInvoice(transfer: TransferResult, issuedAt: number): boolean {
  const minedAt = Date.parse(transfer.blockTimestamp ?? '')
  return minedAt < issuedAt * 1000 - PRE_ISSUE_TOLERANCE_MS
}

/**
 * Find the first transfer matching the expected total, ignoring transfers mined
 * more than a day before `issuedAt` (unix seconds).
 * Defense-in-depth: optionally verifies contract address (ERC-20).
 */
export function matchTransfer(
  transfers: TransferResult[],
  exactTotal: bigint,
  issuedAt: number,
  expectedContract?: string,
): TransferResult | null {
  for (const t of transfers) {
    if (isOlderThanInvoice(t, issuedAt)) continue

    // Defense-in-depth: verify contract address matches (for ERC-20)
    if (expectedContract) {
      if (!t.rawContract.address || t.category !== 'erc20') continue
      try {
        if (!isAddressEqual(t.rawContract.address as Address, expectedContract as Address)) {
          continue
        }
      } catch {
        continue
      }
    }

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
