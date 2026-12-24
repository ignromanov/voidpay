/**
 * Block-rate constants and lookback helpers for EVM chains.
 *
 * Used by both server-side API routes and client-side polling.
 * No React dependencies — safe for Edge runtime.
 */

import { nowUnix } from '@/shared/lib/date-time'

// Mainnet values are mirrored in .github/workflows/synthetic-probe.yml (guarded by a test).
const AVG_BLOCK_TIME_MS: Record<number, number> = {
  1:     12_036,
  42161: 290, // measured ~285ms
  10:    2_000,
  137:   1_500,
  8453:  200,
  // Testnet
  11155111: 13_000, // measured: Sepolia runs ~13.05s/block, not theoretical 12s
  421614:   286,    // measured: Arbitrum Sepolia runs ~286ms/block, not theoretical 250ms
  11155420: 2_000,
  80002:    2_000,
  84532:    2_000,
}

const SECONDS_PER_DAY = 86_400
const MIN_LOOKBACK_DAYS = 3
const MAX_LOOKBACK_DAYS = 30

export function getAvgBlockTimeMs(chainId: number): number {
  const time = AVG_BLOCK_TIME_MS[chainId]
  if (time === undefined) throw new Error(`Unsupported chainId: ${chainId}`)
  return time
}

/**
 * Whole days of history /api/transfers should search for an invoice.
 * The only age information about the invoice that leaves the client.
 */
export function getLookbackDays(issuedAtUnix: number): number {
  const days = Math.ceil((nowUnix() - issuedAtUnix) / SECONDS_PER_DAY) + 1
  return Math.min(MAX_LOOKBACK_DAYS, Math.max(MIN_LOOKBACK_DAYS, days))
}
