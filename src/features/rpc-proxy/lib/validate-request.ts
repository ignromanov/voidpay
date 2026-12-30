/**
 * JSON-RPC request validation for the public proxy (#445)
 *
 * The proxy spends VoidPay's paid RPC quota, so it forwards only what the app needs:
 * a rebuilt `{ jsonrpc, id, method, params }` with bounded parameters.
 */

import type { JsonRpcRequest, RpcMethod } from '../model/types'

/**
 * Permitted methods and the most positional parameters each one takes.
 * The caps also reject `eth_call` / `eth_estimateGas` state and block overrides.
 *
 * `eth_sendRawTransaction` is left out on purpose: payers broadcast through their own
 * wallet (`eth_sendTransaction`), and the app has no local accounts that sign.
 */
const MAX_PARAMS: Record<RpcMethod, number> = {
  eth_blockNumber: 0,
  eth_call: 2,
  eth_getBalance: 2,
  eth_getGasPrice: 0,
  eth_maxPriorityFeePerGas: 0,
  eth_feeHistory: 3,
  eth_estimateGas: 2,
  eth_getTransactionCount: 2,
  eth_getTransactionByHash: 1,
  eth_getTransactionReceipt: 1,
  eth_getBlockByNumber: 2,
  eth_getCode: 2,
  eth_chainId: 0,
  net_version: 0,
}

/** Wallets ask for 1 to 20 blocks; providers allow up to 1024 */
const MAX_FEE_HISTORY_BLOCKS = 100
const MAX_FEE_HISTORY_PERCENTILES = 10

const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602

type RequestId = JsonRpcRequest['id']

export type ParsedRpcRequest =
  | { ok: true; request: JsonRpcRequest }
  | { ok: false; id: RequestId; error: { code: number; message: string } }

export function isAllowedMethod(method: string): method is RpcMethod {
  return Object.hasOwn(MAX_PARAMS, method)
}

function isRequestId(value: unknown): value is RequestId {
  return value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

function isFeeHistoryCount(value: unknown): boolean {
  const isHex = typeof value === 'string' && /^0x[0-9a-fA-F]{1,4}$/.test(value)
  const count = isHex ? Number(value) : value
  return Number.isInteger(count) && Number(count) >= 1 && Number(count) <= MAX_FEE_HISTORY_BLOCKS
}

/** Returns the reason the parameters are rejected, or null when they are fine. */
function findParamsProblem(method: RpcMethod, params: unknown[]): string | null {
  const max = MAX_PARAMS[method]
  if (params.length > max) return `${method} accepts at most ${max} parameters`

  if (method === 'eth_getBlockByNumber' && params[1] !== undefined && params[1] !== false) {
    return 'eth_getBlockByNumber with full transactions is not supported'
  }

  if (method === 'eth_feeHistory') {
    if (!isFeeHistoryCount(params[0])) {
      return `eth_feeHistory block count must be from 1 to ${MAX_FEE_HISTORY_BLOCKS}`
    }
    const percentiles = params[2]
    if (Array.isArray(percentiles) && percentiles.length > MAX_FEE_HISTORY_PERCENTILES) {
      return `eth_feeHistory accepts at most ${MAX_FEE_HISTORY_PERCENTILES} percentiles`
    }
  }

  return null
}

/** Validate an untrusted body and rebuild the request with known keys only. */
export function parseRpcRequest(body: unknown): ParsedRpcRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return {
      ok: false,
      id: null,
      error: { code: INVALID_REQUEST, message: 'Invalid Request: expected a JSON object' },
    }
  }

  const { jsonrpc, method, params = [], id: rawId = null } = body as Record<string, unknown>
  const id = isRequestId(rawId) ? rawId : null
  const reject = (code: number, message: string): ParsedRpcRequest => ({ ok: false, id, error: { code, message } })

  if (!isRequestId(rawId)) return reject(INVALID_REQUEST, 'Invalid Request: id must be a string, number or null')
  if (jsonrpc !== '2.0') return reject(INVALID_REQUEST, 'Invalid Request: jsonrpc must be "2.0"')
  if (typeof method !== 'string' || method === '') {
    return reject(INVALID_REQUEST, 'Invalid Request: method is required')
  }
  if (!isAllowedMethod(method)) return reject(METHOD_NOT_FOUND, 'Method not allowed')
  if (!Array.isArray(params)) return reject(INVALID_PARAMS, 'Invalid params: expected an array')

  const problem = findParamsProblem(method, params)
  if (problem) return reject(INVALID_PARAMS, `Invalid params: ${problem}`)

  return { ok: true, request: { jsonrpc: '2.0', id, method, params } }
}
