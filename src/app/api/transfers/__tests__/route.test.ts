/**
 * Tests for POST /api/transfers proxy route
 * Feature: 023-payment-verification, Phase 4 (US3)
 * TDD Red phase — route.ts does not exist yet, all tests must FAIL.
 *
 * Security markers verified:
 *   W3-009  response strips lossy value/from/to/asset fields
 *   W3-015  maxCount hardcoded server-side ("0x14"), never from client
 *   W3-016  toAddress normalised via getAddress() before forwarding
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

// ---------------------------------------------------------------------------
// Module mocks — must be declared before dynamic imports of route.ts
// ---------------------------------------------------------------------------

// Real header/origin helpers; only the Redis-backed decision is mocked.
// End-to-end fail-closed coverage lives in fail-closed.test.ts.
const { ALLOW } = vi.hoisted(() => ({
  ALLOW: { kind: 'allow', limit: 10, remaining: 9, reset: 0 } as const,
}))
vi.mock('@/shared/lib/edge-guard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/edge-guard')>()),
  checkRateLimit: vi.fn(async () => ALLOW),
}))

// Spy on global fetch so we can intercept Alchemy calls
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Minimal valid Alchemy-style transfer record (raw, unstripped). */
function makeAlchemyTransfer(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hash: '0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1' as `0x${string}`,
    rawContract: {
      value: '0xde0b6b3a7640000', // 1 ETH in hex
      address: null,
      decimal: '0x12',
    },
    category: 'external',
    metadata: { blockTimestamp: '2026-01-01T00:00:00Z' },
    // Lossy / privacy fields that MUST be stripped
    value: 1.0,
    from: '0xSenderAddress',
    to: '0xRecipientAddress',
    asset: 'ETH',
    blockNum: '0x1234',
    ...overrides,
  }
}

/** Real chain head returned by the mocked eth_blockNumber. */
const HEAD = 500_000_000

function mockHead(blockHex: unknown = `0x${HEAD.toString(16)}`) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ jsonrpc: '2.0', id: 2, result: blockHex }),
  })
}

/** Enqueues the two upstream calls in route order: eth_blockNumber, then transfers. */
function mockAlchemySuccess(transfers: Record<string, unknown>[] = [makeAlchemyTransfer()]) {
  mockHead()
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ jsonrpc: '2.0', id: 1, result: { transfers } }),
  })
}

/** Params of the alchemy_getAssetTransfers call (second upstream fetch). */
function sentParams(): Record<string, unknown> {
  const [, init] = mockFetch.mock.calls[1] as [string, RequestInit]
  return (JSON.parse(init.body as string) as { params: [Record<string, unknown>] }).params[0]
}

/** Build a valid POST Request to /api/transfers. */
function makeRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Request {
  return new Request('http://localhost/api/transfers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

import { getAvgBlockTimeMs } from '@/entities/network'
import { checkRateLimit } from '@/shared/lib/edge-guard'

/** Valid request body. */
const VALID_BODY = {
  chainId: 1,
  toAddress: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', // vitalik.eth checksummed
  lookbackDays: 3,
  category: 'external' as const,
}

const MAINNETS = [1, 8453, 10, 137, 42161]

const expectedWindow = (chainId: number, days: number): number =>
  Math.ceil((days * 86_400_000 * 11) / (10 * getAvgBlockTimeMs(chainId)))

// ---------------------------------------------------------------------------
// Import the route handler — will fail until route.ts is created (Red phase)
// ---------------------------------------------------------------------------

let POST: (req: Request) => Promise<Response>

beforeEach(async () => {
  vi.clearAllMocks()
  vi.mocked(checkRateLimit).mockResolvedValue(ALLOW)
  // Ensure ALCHEMY_API_KEY is set for happy-path tests
  process.env.ALCHEMY_API_KEY = 'test-key'
  // Dynamic import so the module is re-evaluated after mocks are set up
  const mod = await import('../route')
  POST = mod.POST
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------

describe('POST /api/transfers', () => {
  // -------------------------------------------------------------------------
  // TC-1  Happy path — valid request returns stripped TransferResult[]
  // -------------------------------------------------------------------------
  describe('TC-1: valid request returns stripped TransferResult[]', () => {
    it('returns 200 with transfers array', async () => {
      mockAlchemySuccess()

      const response = await POST(makeRequest(VALID_BODY))

      expect(response.status).toBe(200)
      const data = await response.json() as { transfers: unknown[] }
      expect(Array.isArray(data.transfers)).toBe(true)
    })

    it('strips lossy value, from, to, asset, blockNum fields (W3-009)', async () => {
      mockAlchemySuccess([makeAlchemyTransfer()])

      const response = await POST(makeRequest(VALID_BODY))
      const { transfers } = await response.json() as { transfers: Record<string, unknown>[] }

      expect(transfers).toHaveLength(1)
      const t = transfers[0]
      // Must NOT contain any of the lossy / privacy fields
      expect(t).not.toHaveProperty('value')
      expect(t).not.toHaveProperty('from')
      expect(t).not.toHaveProperty('to')
      expect(t).not.toHaveProperty('asset')
      expect(t).not.toHaveProperty('blockNum')
    })

    it('response includes only hash, rawContract, category, blockTimestamp', async () => {
      mockAlchemySuccess([makeAlchemyTransfer()])

      const response = await POST(makeRequest(VALID_BODY))
      const { transfers } = await response.json() as { transfers: Record<string, unknown>[] }

      const t = transfers[0]
      const allowedKeys = new Set(['hash', 'rawContract', 'category', 'blockTimestamp'])
      const actualKeys = Object.keys(t)
      expect(actualKeys.every(k => allowedKeys.has(k))).toBe(true)
    })

    it('preserves rawContract.value hex BigInt unchanged', async () => {
      const hexValue = '0xde0b6b3a7640000'
      mockAlchemySuccess([makeAlchemyTransfer({ rawContract: { value: hexValue, address: null, decimal: '0x12' } })])

      const response = await POST(makeRequest(VALID_BODY))
      const { transfers } = await response.json() as { transfers: { rawContract: { value: string } }[] }

      expect(transfers[0].rawContract.value).toBe(hexValue)
    })

    it('rawContract contains only value, address, decimal — extra fields stripped', async () => {
      mockAlchemySuccess([makeAlchemyTransfer({
        rawContract: {
          value: '0xde0b6b3a7640000',
          address: null,
          decimal: '0x12',
          // Extra field that must NOT appear in output
          extraField: 'should-be-stripped',
        },
      })])

      const response = await POST(makeRequest(VALID_BODY))
      const { transfers } = await response.json() as { transfers: { rawContract: Record<string, unknown> }[] }

      const rc = transfers[0].rawContract
      expect(Object.keys(rc).sort()).toEqual(['address', 'decimal', 'value'])
      expect(rc).not.toHaveProperty('extraField')
    })
  })

  // -------------------------------------------------------------------------
  // TC-2  Validation: invalid chainId → 400
  // -------------------------------------------------------------------------
  describe('TC-2: invalid chainId → 400', () => {
    it('rejects unsupported chainId 99999', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, chainId: 99999 }))

      expect(response.status).toBe(400)
      const data = await response.json() as { error: string }
      expect(data.error).toBeDefined()
    })

    it('rejects non-integer chainId', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, chainId: 'mainnet' }))

      expect(response.status).toBe(400)
    })

    it('rejects missing chainId', async () => {
      const { chainId: _, ...bodyWithoutChainId } = VALID_BODY
      const response = await POST(makeRequest(bodyWithoutChainId))

      expect(response.status).toBe(400)
    })

    it('accepts all five mainnet chainIds', async () => {
      for (const chainId of MAINNETS) {
        mockAlchemySuccess()
        const response = await POST(makeRequest({ ...VALID_BODY, chainId }))
        expect(response.status).toBe(200)
      }
    })
  })

  // -------------------------------------------------------------------------
  // TC-3  Validation: invalid toAddress → 400
  // -------------------------------------------------------------------------
  describe('TC-3: invalid toAddress → 400', () => {
    it('rejects non-address string', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, toAddress: 'not-an-address' }))

      expect(response.status).toBe(400)
    })

    it('rejects empty string', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, toAddress: '' }))

      expect(response.status).toBe(400)
    })

    it('rejects missing toAddress', async () => {
      const { toAddress: _, ...body } = VALID_BODY
      const response = await POST(makeRequest(body))

      expect(response.status).toBe(400)
    })

    it('accepts lowercase address (normalises via getAddress)', async () => {
      mockAlchemySuccess()
      const lowercaseAddr = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045'
      const response = await POST(makeRequest({ ...VALID_BODY, toAddress: lowercaseAddr }))

      expect(response.status).toBe(200)
    })
  })

  // -------------------------------------------------------------------------
  // TC-4  Window anchored to the real chain head (#397)
  // -------------------------------------------------------------------------
  describe('TC-4: window anchored to the real head', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it.each(MAINNETS)('sends fromBlock = head - window (chain %i)', async (chainId) => {
      mockAlchemySuccess()
      const response = await POST(makeRequest({ ...VALID_BODY, chainId, lookbackDays: 7 }))
      expect(response.status).toBe(200)
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(sentParams().fromBlock).toBe(`0x${(HEAD - expectedWindow(chainId, 7)).toString(16)}`)
    })

    it.each(['2020-01-01', '2040-01-01'])('does not depend on the clock (%s)', async (date) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(date))
      mockAlchemySuccess()
      await POST(makeRequest(VALID_BODY))
      expect(sentParams().fromBlock).toBe(`0x${(HEAD - expectedWindow(1, 3)).toString(16)}`)
    })

    it('503 and no transfers call when head is not above the 30-day window', async () => {
      mockHead(`0x${expectedWindow(1, 30).toString(16)}`)
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(503)
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('accepts a head just above the 30-day window', async () => {
      mockHead(`0x${(expectedWindow(1, 30) + 1).toString(16)}`)
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ result: { transfers: [] } }) })
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(200)
    })

    it('rejects an invalid lookbackDays even with a valid fromBlock', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, lookbackDays: 31, fromBlock: '0x100' }))
      expect(response.status).toBe(400)
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it.each([null, [], 'text', 7])('rejects a non-object body %j', async (body) => {
      const response = await POST(makeRequest(body as unknown as Record<string, unknown>))
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'Invalid request body: expected a JSON object' })
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it.each([0, 31, 1.5, '7', null])('rejects lookbackDays %j with no upstream fetch', async (lookbackDays) => {
      const response = await POST(makeRequest({ ...VALID_BODY, lookbackDays }))
      expect(response.status).toBe(400)
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('rejects a body with neither lookbackDays nor fromBlock', async () => {
      const { lookbackDays: _, ...body } = VALID_BODY
      const response = await POST(makeRequest(body))
      expect(response.status).toBe(400)
      expect(mockFetch).not.toHaveBeenCalled()
    })
  })

  describe('head lookup fails closed', () => {
    const failures: [string, () => void][] = [
      ['network error', () => mockFetch.mockRejectedValueOnce(new Error('secret upstream text'))],
      ['HTTP 500', () => mockFetch.mockResolvedValueOnce({ ok: false, status: 500 })],
      ['non-JSON body', () => mockFetch.mockResolvedValueOnce({ ok: true, json: async () => { throw new Error('bad') } })],
      ['garbage result', () => mockHead('latest')],
      ['missing result', () => mockHead(null)],
      ['zero head', () => mockHead('0x0')],
      ['null body', () => mockFetch.mockResolvedValueOnce({ ok: true, json: async () => null })],
    ]

    it.each(failures)('%s → 503 and no transfers call', async (_name, arrange) => {
      arrange()
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'Service temporarily unavailable' })
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })
  })

  describe('blockTimestamp comes from transfer metadata', () => {
    const timestampFor = async (overrides: Record<string, unknown>): Promise<unknown> => {
      mockAlchemySuccess([makeAlchemyTransfer(overrides)])
      const response = await POST(makeRequest(VALID_BODY))
      const { transfers } = (await response.json()) as { transfers: { blockTimestamp: unknown }[] }
      return transfers[0]!.blockTimestamp
    }

    it('forwards metadata.blockTimestamp', async () => {
      expect(await timestampFor({})).toBe('2026-01-01T00:00:00Z')
    })

    it.each([undefined, {}, { blockTimestamp: 5 }])('returns null for metadata %j', async (metadata) => {
      expect(await timestampFor({ metadata })).toBeNull()
    })
  })

  describe('upstream timeouts', () => {
    /** Every signal times out on the next tick; the requested budgets are recorded. */
    const fastTimeouts = () =>
      vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
        const controller = new AbortController()
        setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), 0)
        return controller.signal
      })
    const hung = (_url: string, init: RequestInit): Promise<never> =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal!.reason))
      })
    const hungBody = async (_url: string, init: RequestInit) => ({ ok: true, json: () => hung('', init) })

    it.each([
      ['request', hung],
      ['body', hungBody],
    ])('hung head %s → 503 and no transfers call', async (_name, impl) => {
      const timeout = fastTimeouts()
      mockFetch.mockImplementationOnce(impl)
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(503)
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(timeout.mock.calls).toEqual([[2_000]])
    })

    it.each([
      ['request', hung],
      ['body', hungBody],
    ])('hung transfers %s → 503', async (_name, impl) => {
      const timeout = fastTimeouts()
      mockHead()
      mockFetch.mockImplementationOnce(impl)
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(503)
      expect(timeout.mock.calls).toEqual([[2_000], [5_000]])
    })
  })

  describe('malformed transfers payload', () => {
    it.each([
      ['null body', null],
      ['number body', 7],
      ['string body', 'ok'],
      ['array body', []],
      ['object transfers', { result: { transfers: {} } }],
      ['string transfers', { result: { transfers: 'none' } }],
      ['null transfers', { result: { transfers: null } }],
    ])('%s → 502', async (_name, payload) => {
      mockHead()
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => payload })
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({ error: 'Invalid response from upstream provider' })
    })
  })

  describe('API key never leaks', () => {
    const KEY = 'leak-canary-key'
    const leaking = new Error(`fetch failed: https://eth-mainnet.g.alchemy.com/v2/${KEY}`)

    it.each([
      ['head', () => mockFetch.mockRejectedValueOnce(leaking)],
      ['transfers', () => { mockHead(); mockFetch.mockRejectedValueOnce(leaking) }],
    ])('a rejected %s call exposes it neither in the body nor in console', async (_name, arrange) => {
      process.env.ALCHEMY_API_KEY = KEY
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => {}),
      )
      arrange()
      const response = await POST(makeRequest(VALID_BODY))
      expect(response.status).toBe(503)
      expect(await response.text()).not.toContain(KEY)
      expect(spies.flatMap((spy) => spy.mock.calls).map(String).join()).not.toContain(KEY)
    })
  })

  describe('legacy fromBlock (transition)', () => {
    const { lookbackDays: _, ...LEGACY } = VALID_BODY
    const lo = HEAD - expectedWindow(1, 30)
    const hi = HEAD - expectedWindow(1, 3)
    const mid = lo + 1_000
    const hex = (n: number): string => `0x${n.toString(16)}`

    it.each([
      ['ahead of head', HEAD + 1_000_000, hi],
      ['just under head', HEAD - 100, hi],
      ['older than 30 days', 5, lo],
      ['inside the range', mid, mid],
    ])('%s → 200 and clamped', async (_name, sent, expected) => {
      mockAlchemySuccess()
      const response = await POST(makeRequest({ ...LEGACY, fromBlock: hex(sent) }))
      expect(response.status).toBe(200)
      expect(sentParams().fromBlock).toBe(hex(expected))
    })

    it.each(['0x0', '20000000', '0x1234567890abc', '', 5])('rejects fromBlock %j with no upstream fetch', async (fromBlock) => {
      const response = await POST(makeRequest({ ...LEGACY, fromBlock }))
      expect(response.status).toBe(400)
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('lookbackDays wins when both are sent', async () => {
      mockAlchemySuccess()
      await POST(makeRequest({ ...VALID_BODY, lookbackDays: 10, fromBlock: hex(HEAD - 100) }))
      expect(sentParams().fromBlock).toBe(hex(HEAD - expectedWindow(1, 10)))
    })
  })

  // -------------------------------------------------------------------------
  describe('TC-5: invalid category → 400', () => {
    it('rejects unknown category "internal"', async () => {
      const response = await POST(makeRequest({ ...VALID_BODY, category: 'internal' }))

      expect(response.status).toBe(400)
    })

    it('rejects missing category', async () => {
      const { category: _, ...body } = VALID_BODY
      const response = await POST(makeRequest(body))

      expect(response.status).toBe(400)
    })

    it('accepts "external" category', async () => {
      mockAlchemySuccess()
      const response = await POST(makeRequest({ ...VALID_BODY, category: 'external' }))

      expect(response.status).toBe(200)
    })

    it('accepts "erc20" category', async () => {
      mockAlchemySuccess()
      const response = await POST(makeRequest({
        ...VALID_BODY,
        category: 'erc20',
        contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', // USDC
      }))

      expect(response.status).toBe(200)
    })
  })

  // -------------------------------------------------------------------------
  // TC-6  W3-009 — response EXCLUDES lossy value, from, to, asset fields
  //        (already covered in TC-1 but isolated here for clarity)
  // -------------------------------------------------------------------------
  describe('TC-6: W3-009 — lossy field stripping', () => {
    it('never returns the float "value" field from Alchemy', async () => {
      mockAlchemySuccess([makeAlchemyTransfer({ value: 1.999999 })])

      const response = await POST(makeRequest(VALID_BODY))
      const body = await response.json() as { transfers: Record<string, unknown>[] }
      const json = JSON.stringify(body)

      // Float value must not appear (only rawContract.value is allowed)
      expect(json).not.toContain('"value":1.999999')
    })

    it('never returns "from" address field', async () => {
      mockAlchemySuccess([makeAlchemyTransfer({ from: '0xSomeFrom' })])

      const response = await POST(makeRequest(VALID_BODY))
      const body = await response.json() as Record<string, unknown>
      const json = JSON.stringify(body)

      expect(json).not.toContain('"from"')
    })

    it('never returns "to" address field', async () => {
      mockAlchemySuccess([makeAlchemyTransfer({ to: '0xSomeTo' })])

      const response = await POST(makeRequest(VALID_BODY))
      const body = await response.json() as Record<string, unknown>
      const json = JSON.stringify(body)

      expect(json).not.toContain('"to"')
    })

    it('never returns "asset" symbol field', async () => {
      mockAlchemySuccess([makeAlchemyTransfer({ asset: 'ETH' })])

      const response = await POST(makeRequest(VALID_BODY))
      const body = await response.json() as Record<string, unknown>
      const json = JSON.stringify(body)

      expect(json).not.toContain('"asset"')
    })
  })

  // -------------------------------------------------------------------------
  // TC-7  W3-015 — maxCount hardcoded to "0x14", never taken from client
  // -------------------------------------------------------------------------
  describe('TC-7: W3-015 — maxCount hardcoded server-side', () => {
    it('forwards maxCount "0x14" to Alchemy regardless of client body', async () => {
      mockAlchemySuccess()

      await POST(makeRequest({
        ...VALID_BODY,
        // Client tries to request a huge count — must be ignored
        maxCount: '0xff',
      }))

      expect(mockFetch).toHaveBeenCalledTimes(2)
            expect(sentParams().maxCount).toBe('0x14')
    })

    it('always sends maxCount "0x14" even without client override', async () => {
      mockAlchemySuccess()

      await POST(makeRequest(VALID_BODY))

            expect(sentParams().maxCount).toBe('0x14')
    })
  })

  // -------------------------------------------------------------------------
  // TC-8  W3-016 — toAddress normalised via getAddress() before forwarding
  // -------------------------------------------------------------------------
  describe('TC-8: W3-016 — toAddress normalised via getAddress()', () => {
    it('forwards checksummed address even when client sends lowercase', async () => {
      mockAlchemySuccess()
      const lowercase = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045'
      const checksummed = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'

      await POST(makeRequest({ ...VALID_BODY, toAddress: lowercase }))

            expect(sentParams().toAddress).toBe(checksummed)
    })

    it('forwards checksummed address when client sends mixed-case', async () => {
      mockAlchemySuccess()
      const mixedCase = '0xD8DA6BF26964AF9D7EED9E03E53415D37AA96045'
      const checksummed = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'

      await POST(makeRequest({ ...VALID_BODY, toAddress: mixedCase }))

            expect(sentParams().toAddress).toBe(checksummed)
    })
  })

  // -------------------------------------------------------------------------
  // TC-9  Rate limiting → 429 with Retry-After header
  // -------------------------------------------------------------------------
  describe('TC-9: rate limit (edge-guard, fail-closed)', () => {
    it('returns 429 with Retry-After computed from reset and an error body', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000)
      vi.mocked(checkRateLimit).mockResolvedValue({
        kind: 'deny',
        limit: 10,
        remaining: 0,
        reset: 1_800_000_000_000 + 59_200,
      })

      const response = await POST(makeRequest(VALID_BODY))

      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('60')
      expect(response.headers.get('X-RateLimit-Limit')).toBe('10')
      const data = (await response.json()) as { error: string }
      expect(data.error).toBeDefined()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it.each(['unconfigured', 'error', 'timeout'] as const)(
      'returns 503 with Retry-After: 30 when the limiter is unavailable (%s)',
      async (cause) => {
        vi.mocked(checkRateLimit).mockResolvedValue({ kind: 'unavailable', cause })

        const response = await POST(makeRequest(VALID_BODY))

        expect(response.status).toBe(503)
        expect(response.headers.get('Retry-After')).toBe('30')
        expect(await response.json()).toEqual({ error: 'Service temporarily unavailable' })
        expect(mockFetch).not.toHaveBeenCalled()
      }
    )

    it('checks the transfers policy with the request headers', async () => {
      mockAlchemySuccess()
      await POST(makeRequest(VALID_BODY))
      expect(vi.mocked(checkRateLimit)).toHaveBeenCalledWith('transfers', expect.any(Headers))
    })

    it('rate-limits before parsing the body', async () => {
      vi.mocked(checkRateLimit).mockResolvedValue({ kind: 'deny', limit: 10, remaining: 0, reset: 0 })
      const response = await POST(
        new Request('http://localhost/api/transfers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: 'not-json{{{',
        })
      )
      expect(response.status).toBe(429)
    })
  })

  // -------------------------------------------------------------------------
  // Origin gate + Content-Type (#368)
  // -------------------------------------------------------------------------
  describe('origin gate (production)', () => {
    /** NextRequest keeps origin/host; a plain Request strips them as forbidden headers */
    function makeBrowserRequest(headers: Record<string, string>): Request {
      const req = new NextRequest('https://voidpay.xyz/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_BODY),
      })
      for (const [k, v] of Object.entries(headers)) req.headers.set(k, v)
      return req
    }

    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it('rejects a request without Origin/Referer with 403, before the limiter', async () => {
      vi.stubEnv('NODE_ENV', 'production')
      const response = await POST(makeBrowserRequest({ host: 'voidpay.xyz' }))
      expect(response.status).toBe(403)
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull()
      expect(vi.mocked(checkRateLimit)).not.toHaveBeenCalled()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('rejects a cross-site Origin with 403', async () => {
      vi.stubEnv('NODE_ENV', 'production')
      const req = makeBrowserRequest({ origin: 'https://evil.com', host: 'voidpay.xyz' })
      expect(req.headers.get('origin')).toBe('https://evil.com')
      const response = await POST(req)
      expect(response.status).toBe(403)
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull()
    })

    it('accepts a same-site Origin', async () => {
      vi.stubEnv('NODE_ENV', 'production')
      mockAlchemySuccess()
      const response = await POST(makeBrowserRequest({ origin: 'https://voidpay.xyz', host: 'voidpay.xyz' }))
      expect(response.status).toBe(200)
    })
  })

  describe('Content-Type', () => {
    it.each([['text/plain'], ['application/x-www-form-urlencoded'], ['multipart/form-data'], ['application/jsonp']])(
      'rejects %s with 415 before the limiter',
      async (contentType) => {
        const response = await POST(makeRequest(VALID_BODY, { 'Content-Type': contentType }))
        expect(response.status).toBe(415)
        expect(vi.mocked(checkRateLimit)).not.toHaveBeenCalled()
        expect(mockFetch).not.toHaveBeenCalled()
      }
    )

    it('rejects a missing Content-Type with 415', async () => {
      const response = await POST(
        new Request('http://localhost/api/transfers', {
          method: 'POST',
          body: new Blob([JSON.stringify(VALID_BODY)]),
        })
      )
      expect(response.status).toBe(415)
    })

    it('accepts application/json with parameters, case-insensitively', async () => {
      mockAlchemySuccess()
      const response = await POST(makeRequest(VALID_BODY, { 'Content-Type': 'Application/JSON; charset=utf-8' }))
      expect(response.status).toBe(200)
    })
  })

  // -------------------------------------------------------------------------
  // TC-11 Missing ALCHEMY_API_KEY → 503
  // -------------------------------------------------------------------------
  describe('TC-11: missing ALCHEMY_API_KEY → 503', () => {
    it('returns 503 when ALCHEMY_API_KEY is not set', async () => {
      const originalKey = process.env.ALCHEMY_API_KEY
      delete process.env.ALCHEMY_API_KEY
      vi.resetModules()

      try {
        const mod = await import('../route')
        const localPost = mod.POST
        const response = await localPost(makeRequest(VALID_BODY))

        expect(response.status).toBe(503)
        const data = await response.json() as { error: string }
        expect(data.error).toBeDefined()
        // Must NOT leak internal detail
        expect(JSON.stringify(data)).not.toContain('detail')
      } finally {
        process.env.ALCHEMY_API_KEY = originalKey
      }
    })

    it('does not leak upstream error detail field in 502 responses', async () => {
      mockHead()
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ jsonrpc: '2.0', id: 1, error: { code: -32600, message: 'Invalid API key' } }),
      })

      const response = await POST(makeRequest(VALID_BODY))

      expect(response.status).toBe(502)
      const data = await response.json() as Record<string, unknown>
      expect(data).not.toHaveProperty('detail')
    })
  })

  // -------------------------------------------------------------------------
  // TC-10 contractAddress optional — only included for erc20 category
  // -------------------------------------------------------------------------
  describe('TC-10: contractAddresses only forwarded for erc20 category', () => {
    it('does not forward contractAddresses for external transfers', async () => {
      mockAlchemySuccess()

      await POST(makeRequest({ ...VALID_BODY, category: 'external' }))

            const ca = sentParams().contractAddresses as string[] | undefined
      expect(!ca || ca.length === 0).toBe(true)
    })

    it('forwards contractAddresses array for erc20 category', async () => {
      mockAlchemySuccess()
      const contractAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

      await POST(makeRequest({
        ...VALID_BODY,
        category: 'erc20',
        contractAddress,
      }))

            expect(sentParams().contractAddresses).toContain(contractAddress)
    })
  })

})
