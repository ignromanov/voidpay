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

  // elapsed * 100000 must stay inside signed 64-bit shell arithmetic
  it('accepts timestamps of at most 10 hex digits', () => {
    const source = /is_ts\(\) \{ \[\[ "\$1" =~ (\S+) \]\]; \}/.exec(workflow)?.[1]
    expect(source).toBeDefined()
    const pattern = new RegExp(source!)
    expect(pattern.test(`0x${'f'.repeat(10)}`)).toBe(true)
    expect(pattern.test(`0x${'f'.repeat(11)}`)).toBe(false)
  })
})
