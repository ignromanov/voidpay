import { getAvgBlockTimeMs } from '@/entities/network'
import type { TransfersWindow } from './validate'

const MS_PER_DAY = 86_400_000
/** Legacy clients are clamped to this range of lookbacks. */
const LEGACY_MIN_DAYS = 3
const LEGACY_MAX_DAYS = 30

/** Blocks covering `days`, with a 1.1 safety factor for block-rate drift (integer math). */
export function windowBlocks(chainId: number, days: number): number {
  return Math.ceil((days * MS_PER_DAY * 11) / (10 * getAvgBlockTimeMs(chainId)))
}

/** First block to search, anchored to the real chain head. */
export function resolveFromBlock(chainId: number, head: number, window: TransfersWindow): number {
  if (window.kind === 'lookback') {
    return Math.max(1, head - windowBlocks(chainId, window.days))
  }
  // Legacy fromBlock: clamp instead of rejecting.
  const oldest = head - windowBlocks(chainId, LEGACY_MAX_DAYS)
  const newest = head - windowBlocks(chainId, LEGACY_MIN_DAYS)
  return Math.max(1, Math.min(Math.max(window.fromBlock, oldest), newest))
}
