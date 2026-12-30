/**
 * RPC Proxy Logic with Failover
 * Feature: 004-rpc-proxy-failover
 */

import type { JsonRpcRequest, JsonRpcResponse, ProxyResult } from '../model/types'
import { loadRpcConfig, validateServerSideOnly } from './config'
import { isAllowedMethod } from './validate-request'

/**
 * Proxy an RPC request with automatic failover
 * @param request JSON-RPC request
 * @param chainId Target chain ID (default: 1 = Ethereum mainnet)
 * @returns Proxy result with response and metadata
 */
export async function proxyRequest(
  request: JsonRpcRequest,
  chainId: number = 1
): Promise<ProxyResult> {
  validateServerSideOnly()

  // Second line of defence: the route already validates the body with parseRpcRequest
  if (!isAllowedMethod(request.method)) {
    const requestId = generateRequestId()
    return {
      response: {
        jsonrpc: '2.0',
        error: {
          code: -32601,
          message: `Method not allowed: ${request.method}`,
        },
        id: request.id,
      },
      provider: 'primary',
      requestId,
    }
  }

  const config = loadRpcConfig(chainId)
  const requestId = generateRequestId()

  // Try primary provider (Alchemy)
  try {
    const response = await fetchProvider(
      config.providers.primary.url,
      request,
      2000 // 2 second timeout for failover
    )

    return {
      response,
      provider: 'primary',
      requestId,
    }
  } catch (primaryError) {
    console.error('RPC provider primary failed:', describeProviderError(primaryError))
    // Primary failed - try fallback (Infura)
    try {
      const response = await fetchProvider(
        config.providers.fallback.url,
        request,
        5000 // 5 second timeout for fallback
      )

      return {
        response,
        provider: 'fallback',
        requestId,
      }
    } catch (fallbackError) {
      console.error('RPC provider fallback failed:', describeProviderError(fallbackError))
      // Both providers failed
      return {
        response: {
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'All RPC providers unavailable. Please try again later.',
          },
          id: request.id,
        },
        provider: 'fallback',
        requestId,
      }
    }
  }
}

// Provider errors can carry the provider URL (API key) or echoed request params: log a static code only
function describeProviderError(error: unknown): string {
  if (error instanceof Error) {
    const status = /^HTTP \d{3}$/.exec(error.message)
    return status ? status[0] : error.name
  }
  return 'UnknownError'
}

/** Known keys only: extra keys from the client never reach a paid provider */
function serializeRequest({ id, method, params }: JsonRpcRequest): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params })
}

/**
 * Fetch from a specific RPC provider with timeout
 */
async function fetchProvider(
  url: string,
  request: JsonRpcRequest,
  timeoutMs: number
): Promise<JsonRpcResponse> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: serializeRequest(request),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const data = (await response.json()) as JsonRpcResponse

    // Check for JSON-RPC error response
    if (data.error) {
      // Classify error - if it's a retryable error, throw to trigger failover
      if (isRetryableError(data.error.code)) {
        throw new Error(`RPC Error ${data.error.code}: ${data.error.message}`)
      }
    }

    return data
  } catch (error) {
    clearTimeout(timeoutId)
    throw error
  }
}

/**
 * Determine if an error code is retryable (should trigger failover)
 */
const RETRYABLE_CODES = new Set([-32603, -32000, 429])

function isRetryableError(code: number): boolean {
  return RETRYABLE_CODES.has(code)
}

/**
 * Generate anonymous request ID for operational metrics
 * No user linkage - just for monitoring request flow
 */
function generateRequestId(): string {
  return `req_${crypto.randomUUID()}`
}
