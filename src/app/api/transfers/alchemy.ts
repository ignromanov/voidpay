import { isValidHexBlock, json } from './validate'
import type { TransfersRequest } from './validate'
import { stripTransfer } from './strip-transfer'

/**
 * W3-015: hardcoded server-side, never from client.
 * 100 newest transfers: with 20, a cheap run of dust on an L2 could push a payment out of sight.
 */
const MAX_COUNT = '0x64'
/** Upstream budgets; each signal also covers reading the body. */
const HEAD_TIMEOUT_MS = 2_000
const TRANSFERS_TIMEOUT_MS = 5_000

function postRpc(
  url: string,
  id: number,
  method: string,
  params: unknown[],
  timeoutMs: number,
): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalidUpstream(): Response {
  return json({ error: 'Invalid response from upstream provider' }, 502)
}

/** Real chain head, or null when it cannot be established (caller fails closed). */
export async function fetchHead(url: string): Promise<number | null> {
  try {
    const response = await postRpc(url, 2, 'eth_blockNumber', [], HEAD_TIMEOUT_MS)
    if (!response.ok) return null
    const { result } = (await response.json()) as { result?: unknown }
    if (typeof result !== 'string' || !isValidHexBlock(result)) return null
    return parseInt(result, 16) || null
  } catch {
    return null
  }
}

function transferParams(request: TransfersRequest, fromBlock: number): Record<string, unknown> {
  const { toAddress, category, contractAddress } = request
  return {
    fromBlock: `0x${fromBlock.toString(16)}`,
    toAddress, // W3-016: normalized via getAddress()
    maxCount: MAX_COUNT,
    withMetadata: true,
    excludeZeroValue: true,
    order: 'desc',
    category: [category],
    // contractAddresses only for erc20 (TC-10)
    ...(category === 'erc20' && contractAddress ? { contractAddresses: [contractAddress] } : {}),
  }
}

export async function fetchTransfers(url: string, request: TransfersRequest, fromBlock: number): Promise<Response> {
  let payload: unknown
  try {
    const params = [transferParams(request, fromBlock)]
    const response = await postRpc(url, 1, 'alchemy_getAssetTransfers', params, TRANSFERS_TIMEOUT_MS)
    if (!response.ok) return json({ error: 'Upstream provider error' }, 502)
    payload = await response.json()
  } catch (error) {
    // Never log or echo the error: its message can carry the keyed URL
    if (error instanceof SyntaxError) return invalidUpstream()
    return json({ error: 'Upstream provider unreachable' }, 503)
  }
  if (!isObject(payload)) return invalidUpstream()
  if (payload.error) return json({ error: 'Upstream provider returned an error' }, 502)

  const result = payload.result as { transfers?: unknown } | undefined
  const transfers = result?.transfers === undefined ? [] : result.transfers
  if (!Array.isArray(transfers)) return invalidUpstream()

  // W3-009: strip lossy / privacy fields
  return json({ transfers: (transfers as Record<string, unknown>[]).map(stripTransfer) }, 200)
}
