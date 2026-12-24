/**
 * Block-time drift diagnostic
 *
 * Measures the real block time of every supported chain via Alchemy and compares
 * it with the coded rates that size the /api/transfers window. The window carries
 * a 1.1 safety factor; a measured block time below 95% of coded fails the run,
 * before that margin is used up.
 *
 * Run:  npx tsx scripts/measure-block-times.ts
 * Env:  ALCHEMY_API_KEY (loaded from .env.local if present)
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ALCHEMY_NETWORK_SLUG } from '../src/entities/network/config/provider-slugs'
import { getAvgBlockTimeMs } from '../src/entities/network/lib/block-estimates'

/** Sample span per chain: several hours of blocks. */
const SAMPLE_BLOCKS: Record<number, number> = {
  1: 7_200,
  42161: 345_600,
  10: 43_200,
  137: 43_200,
  8453: 43_200,
  11155111: 6_650,
  421614: 302_400,
  11155420: 43_200,
  80002: 43_200,
  84532: 43_200,
}

/** Same threshold as the synthetic probe. */
const MIN_MEASURED_PERCENT = 95

function loadAlchemyKey(): string | undefined {
  if (process.env.ALCHEMY_API_KEY) return process.env.ALCHEMY_API_KEY
  try {
    const envFile = readFileSync(resolve(process.cwd(), '.env.local'), 'utf8')
    const match = envFile.match(/^ALCHEMY_API_KEY=(.+)$/m)
    if (match?.[1]) return match[1].trim().replace(/^["']|["']$/g, '')
  } catch {
    // fall through
  }
  return undefined
}

async function rpcCall<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`RPC ${method} HTTP ${res.status}`)
  const json = (await res.json()) as { result?: T; error?: { message: string } }
  if (json.error) throw new Error(`RPC ${method} error: ${json.error.message}`)
  if (json.result === undefined) throw new Error(`RPC ${method} returned no result`)
  return json.result
}

async function blockTimestamp(url: string, block: number): Promise<number> {
  const header = await rpcCall<{ timestamp: string }>(url, 'eth_getBlockByNumber', [`0x${block.toString(16)}`, false])
  return parseInt(header.timestamp, 16)
}

/** Returns true when the chain is within tolerance. */
async function checkChain(chainId: number, sample: number, apiKey: string): Promise<boolean> {
  const url = `https://${ALCHEMY_NETWORK_SLUG[chainId]}.g.alchemy.com/v2/${apiKey}`
  const head = parseInt(await rpcCall<string>(url, 'eth_blockNumber', []), 16)
  const [latest, earlier] = await Promise.all([blockTimestamp(url, head), blockTimestamp(url, head - sample)])

  const codedMs = getAvgBlockTimeMs(chainId)
  const measuredMs = ((latest - earlier) * 1000) / sample
  const ok = measuredMs * 100 >= codedMs * MIN_MEASURED_PERCENT
  console.log(`${chainId}\tcoded=${codedMs}ms\tmeasured=${measuredMs.toFixed(2)}ms\t${ok ? 'OK' : 'DRIFT'}`)
  return ok
}

async function main(): Promise<void> {
  const apiKey = loadAlchemyKey()
  if (!apiKey) {
    console.error('ALCHEMY_API_KEY not found in env or .env.local')
    process.exit(1)
  }
  const results = await Promise.all(
    Object.entries(SAMPLE_BLOCKS).map(([id, sample]) =>
      checkChain(Number(id), sample, apiKey).catch((err) => {
        // Name only: the message can carry the keyed RPC URL
        console.error(`${id}\tFAILED: ${(err as Error).name}`)
        return false
      }),
    ),
  )
  if (results.includes(false)) {
    console.error('Check AVG_BLOCK_TIME_MS in src/entities/network/lib/block-estimates.ts')
    process.exit(1)
  }
  console.log('All chains OK.')
}

main().catch((err) => {
  console.error((err as Error).name)
  process.exit(1)
})
