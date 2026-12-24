import { isAddress, getAddress } from 'viem'
import { ALL_CHAIN_IDS_SET } from '@/entities/network'

// ---------------------------------------------------------------------------
// Request types
// ---------------------------------------------------------------------------

/** How far back the client wants to look. */
export type TransfersWindow =
  | { kind: 'lookback'; days: number }
  /** Legacy wire format. Remove after the release that ships lookbackDays. */
  | { kind: 'legacy'; fromBlock: number }

export interface TransfersRequest {
  chainId: number
  toAddress: `0x${string}`
  contractAddress?: string
  category: 'external' | 'erc20'
  window: TransfersWindow
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

const MIN_LOOKBACK_DAYS = 1
const MAX_LOOKBACK_DAYS = 30

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Max 12 hex digits (2^48) — far above any real block number, exact as a JS number */
export function isValidHexBlock(value: string): boolean {
  return /^0x[0-9a-fA-F]{1,12}$/.test(value)
}

/** media type must be application/json (parameters such as charset allowed) */
export function isJsonContentType(value: string | null): boolean {
  return value?.split(';')[0]?.trim().toLowerCase() === 'application/json'
}

export function json(data: unknown, status: number, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  })
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error }
}

function isAddressString(value: unknown): value is string {
  return typeof value === 'string' && isAddress(value, { strict: false })
}

/** lookbackDays wins over the legacy fromBlock when both are sent. */
function parseWindow(lookbackDays: unknown, fromBlock: unknown): Parsed<TransfersWindow> {
  if (lookbackDays !== undefined) {
    const valid =
      typeof lookbackDays === 'number' &&
      Number.isInteger(lookbackDays) &&
      lookbackDays >= MIN_LOOKBACK_DAYS &&
      lookbackDays <= MAX_LOOKBACK_DAYS
    if (!valid) return fail('Invalid lookbackDays: must be an integer from 1 to 30')
    return { ok: true, value: { kind: 'lookback', days: lookbackDays } }
  }

  if (typeof fromBlock !== 'string' || !isValidHexBlock(fromBlock)) {
    return fail('Invalid request: lookbackDays (or a 0x-prefixed hex fromBlock) is required')
  }
  const block = parseInt(fromBlock, 16)
  if (block === 0) return fail('Invalid fromBlock: must be greater than zero')
  return { ok: true, value: { kind: 'legacy', fromBlock: block } }
}

export function parseTransfersRequest(body: unknown): Parsed<TransfersRequest> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return fail('Invalid request body: expected a JSON object')
  }
  const { chainId, toAddress, contractAddress, category, lookbackDays, fromBlock } = body as Record<string, unknown>

  if (typeof chainId !== 'number' || !Number.isInteger(chainId)) {
    return fail('Invalid chainId: must be an integer')
  }
  if (!ALL_CHAIN_IDS_SET.has(chainId)) return fail(`Unsupported chainId: ${chainId}`)

  // W3-016: accept any valid hex address regardless of checksum case
  if (!isAddressString(toAddress)) return fail('Invalid toAddress: must be a valid Ethereum address')

  const hasContract = contractAddress !== undefined && contractAddress !== null
  if (hasContract && !isAddressString(contractAddress)) {
    return fail('Invalid contractAddress: must be a valid Ethereum address')
  }

  const window = parseWindow(lookbackDays, fromBlock)
  if (!window.ok) return window

  if (category !== 'external' && category !== 'erc20') {
    return fail('Invalid category: must be "external" or "erc20"')
  }

  return {
    ok: true,
    value: {
      chainId,
      toAddress: getAddress(toAddress),
      category,
      window: window.value,
      ...(isAddressString(contractAddress) ? { contractAddress } : {}),
    },
  }
}
