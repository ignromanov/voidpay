import { isValidHexBlock, json } from './validate'
import type { TransfersRequest } from './validate'
import { stripTransfer } from './strip-transfer'

/** W3-015: hardcoded server-side, never from client */
const MAX_COUNT = '0x14'

function postRpc(url: string, id: number, method: string, params: unknown[]): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
}

/** Real chain head, or null when it cannot be established (caller fails closed). */
export async function fetchHead(url: string): Promise<number | null> {
  try {
    const response = await postRpc(url, 2, 'eth_blockNumber', [])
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
  let response: Response
  try {
    response = await postRpc(url, 1, 'alchemy_getAssetTransfers', [transferParams(request, fromBlock)])
  } catch {
    return json({ error: 'Upstream provider unreachable' }, 503)
  }
  if (!response.ok) return json({ error: 'Upstream provider error' }, 502)

  let payload: { result?: { transfers?: Record<string, unknown>[] }; error?: unknown }
  try {
    payload = (await response.json()) as typeof payload
  } catch {
    return json({ error: 'Invalid response from upstream provider' }, 502)
  }
  if (payload.error) return json({ error: 'Upstream provider returned an error' }, 502)

  // W3-009: strip lossy / privacy fields
  return json({ transfers: (payload.result?.transfers ?? []).map(stripTransfer) }, 200)
}
