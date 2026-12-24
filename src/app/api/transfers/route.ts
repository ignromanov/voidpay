/**
 * Transfers Proxy Edge API Route
 * Feature: 023-payment-verification, Phase 4 (US3)
 *
 * Security markers implemented:
 *   W3-009  response strips lossy value/from/to/asset/blockNum fields
 *   W3-015  maxCount hardcoded server-side ("0x14"), never from client
 *   W3-016  toAddress normalised via getAddress() before forwarding
 *
 * Order (#368): Origin gate → Content-Type → rate limit → body parse.
 */

import { ALCHEMY_NETWORK_SLUG } from '@/entities/network'
import { checkRateLimit, limitResponse, passesOriginGate } from '@/shared/lib/edge-guard'
import { fetchHead, fetchTransfers } from './alchemy'
import { isJsonContentType, json, parseTransfersRequest } from './validate'
import { isPlausibleHead, resolveFromBlock } from './window'

export const runtime = 'nodejs'

/** Origin gate → Content-Type → rate limit. Returns the rejection, or null to proceed. */
async function guard(request: Request): Promise<Response | null> {
  // Same-origin only (production) — blocks cross-site simple POSTs; no ACAO
  if (!passesOriginGate(request.headers)) {
    return json({ error: 'Forbidden' }, 403)
  }

  if (!isJsonContentType(request.headers.get('content-type'))) {
    return json({ error: 'Content-Type must be application/json' }, 415)
  }

  // Rate limiting (fail-closed) before reading the body
  const blocked = limitResponse(await checkRateLimit('transfers', request.headers))
  if (!blocked) return null
  const error =
    blocked.status === 503 ? 'Service temporarily unavailable' : 'Rate limit exceeded. Please try again later.'
  return json({ error }, blocked.status, blocked.headers)
}

export async function POST(request: Request): Promise<Response> {
  const rejected = await guard(request)
  if (rejected) return rejected

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  const parsed = parseTransfersRequest(body)
  if (!parsed.ok) return json({ error: parsed.error }, 400)

  const apiKey = process.env.ALCHEMY_API_KEY
  if (!apiKey) return json({ error: 'Service temporarily unavailable' }, 503)
  const { chainId, window } = parsed.value
  const url = `https://${ALCHEMY_NETWORK_SLUG[chainId]}.g.alchemy.com/v2/${apiKey}`

  // The window is anchored to the real head: no modelled fallback (fail closed)
  const head = await fetchHead(url)
  if (head === null || !isPlausibleHead(chainId, head)) {
    return json({ error: 'Service temporarily unavailable' }, 503)
  }

  return fetchTransfers(url, parsed.value, resolveFromBlock(chainId, head, window))
}
