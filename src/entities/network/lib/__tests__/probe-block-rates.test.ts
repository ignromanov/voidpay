import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { getAvgBlockTimeMs } from '../block-estimates'

const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/synthetic-probe.yml'), 'utf8')

describe('synthetic probe block rates', () => {
  it('mirrors getAvgBlockTimeMs for every mainnet chain', () => {
    const pairs = /CODED_BLOCK_MS: '([\d: ]+)'/.exec(workflow)?.[1]?.split(' ') ?? []
    const rates = pairs.map((pair) => pair.split(':').map(Number))

    expect(rates.map(([chainId]) => chainId).sort((a, b) => a! - b!)).toEqual([1, 10, 137, 8453, 42161])
    for (const [chainId, ms] of rates) {
      expect(ms).toBe(getAvgBlockTimeMs(chainId!))
    }
  })
})
