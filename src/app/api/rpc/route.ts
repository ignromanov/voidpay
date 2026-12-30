/**
 * RPC Proxy Edge API Route
 * Feature: 004-rpc-proxy-failover
 *
 * This route handles all blockchain RPC requests with:
 * - Automatic failover between Alchemy (primary) and Infura (fallback)
 * - Privacy-preserving proxy (no logging, secure API keys)
 * - Rate limiting (100 req/min per IP, fail-closed via shared/lib/edge-guard)
 * - Mock mode for development (never in production)
 *
 * Order: Origin gate → Content-Type → rate limit → body size → JSON-RPC shape → chainId.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ALL_CHAIN_IDS_SET } from '@/entities/network'
import type { JsonRpcResponse } from '@/features/rpc-proxy'
import {
  checkRateLimit,
  isJsonContentType,
  limitResponse,
  passesOriginGate,
  rateLimitHeaders,
  readTextWithLimit,
} from '@/shared/lib/edge-guard'

export const runtime = 'nodejs'

/** The app's largest calls are a few KB */
const MAX_BODY_BYTES = 16 * 1024

function rpcError(
  status: number,
  code: number,
  message: string,
  { id = null, headers = {} }: { id?: JsonRpcResponse['id']; headers?: Record<string, string> } = {}
): NextResponse {
  const body: JsonRpcResponse = { jsonrpc: '2.0', error: { code, message }, id }
  return NextResponse.json(body, { status, headers })
}

/** undefined = not valid JSON (JSON itself has no undefined) */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * POST /api/rpc
 * Proxy JSON-RPC requests to blockchain providers
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  // Same-origin policy (production only) — no ACAO, the API is not cross-origin
  if (!passesOriginGate(request.headers)) {
    return rpcError(403, -32600, 'Invalid origin')
  }

  if (!isJsonContentType(request.headers.get('content-type'))) {
    return rpcError(415, -32600, 'Content-Type must be application/json')
  }

  // Rate limit before reading the body; applies to mock mode too
  const rateLimit = await checkRateLimit('rpc', request.headers)
  const blocked = limitResponse(rateLimit)
  if (blocked) {
    return blocked.status === 503
      ? rpcError(503, -32603, 'Service temporarily unavailable. Please try again later.', blocked)
      : rpcError(429, 429, 'Rate limit exceeded. Please try again later.', blocked)
  }

  try {
    const text = await readTextWithLimit(request, MAX_BODY_BYTES)
    if (text === null) return rpcError(413, -32600, 'Request body too large')

    const body = parseJson(text)
    if (body === undefined) return rpcError(400, -32700, 'Parse error: invalid JSON')

    const { getMockMode, handleMockRequest, parseRpcRequest, proxyRequest, shouldUseMock } = await import(
      '@/features/rpc-proxy'
    )

    const parsed = parseRpcRequest(body)
    if (!parsed.ok) return rpcError(400, parsed.error.code, parsed.error.message, { id: parsed.id })
    const rpcRequest = parsed.request

    // chainId comes from the query string (default: Ethereum mainnet)
    const url = new URL(request.url)
    const chainId = Number(url.searchParams.get('chainId') ?? 1)
    if (!ALL_CHAIN_IDS_SET.has(chainId)) {
      return rpcError(400, -32602, 'Invalid chainId parameter: unsupported chain', { id: rpcRequest.id })
    }

    // Check if mock mode should be enabled
    if (shouldUseMock(url)) {
      const mockMode = getMockMode(url)
      const mockResponse = await handleMockRequest(rpcRequest, mockMode, chainId)

      return NextResponse.json(mockResponse, {
        status: mockResponse.error ? 400 : 200,
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          'X-Mock-Mode': mockMode,
        },
      })
    }

    // Proxy the request with automatic failover
    const result = await proxyRequest(rpcRequest, chainId)

    const budgetHeaders = rateLimitHeaders(rateLimit)

    // Check if both providers failed (HTTP 503)
    if (result.response.error && result.response.error.message.includes('unavailable')) {
      return NextResponse.json(result.response, {
        status: 503,
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          'Retry-After': '60', // Suggest retry after 60 seconds
          ...budgetHeaders,
        },
      })
    }

    // Return successful response or provider-specific error
    return NextResponse.json(result.response, {
      status: result.response.error ? 400 : 200,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        ...budgetHeaders,
      },
    })
  } catch (error) {
    console.error('RPC proxy error:', error instanceof Error ? error.name : 'UnknownError')
    return rpcError(500, -32603, 'Internal server error')
  }
}

/**
 * CORS Preflight Handler — same-origin only, so no Access-Control-Allow-Origin
 */
export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: { Allow: 'POST, OPTIONS' } })
}

/**
 * Reject non-POST requests
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST.' },
    { status: 405, headers: { Allow: 'POST' } }
  )
}

export async function PUT(): Promise<NextResponse> {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST.' },
    { status: 405, headers: { Allow: 'POST' } }
  )
}

export async function DELETE(): Promise<NextResponse> {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST.' },
    { status: 405, headers: { Allow: 'POST' } }
  )
}

export async function PATCH(): Promise<NextResponse> {
  return NextResponse.json(
    { error: 'Method not allowed. Use POST.' },
    { status: 405, headers: { Allow: 'POST' } }
  )
}
