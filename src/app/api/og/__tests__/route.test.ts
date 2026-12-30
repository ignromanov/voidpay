import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { mockRenderInvoiceOG, mockCheckRateLimit } = vi.hoisted(() => ({
  mockRenderInvoiceOG: vi.fn(),
  mockCheckRateLimit: vi.fn(),
}))

vi.mock('@/features/og-image', () => ({
  OG_SIZES: {
    opengraph: { width: 1200, height: 630 },
    twitter: { width: 1200, height: 600 },
  },
  renderInvoiceOG: mockRenderInvoiceOG,
}))

vi.mock('@/shared/lib/edge-guard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/edge-guard')>()),
  checkRateLimit: mockCheckRateLimit,
}))

import { GET } from '../route'

const VALID = 'https://voidpay.xyz/api/og?og=INV-001_1250.00_USDC_arb_Acme_Client'

function expectBranding(res: Response, cacheControl: string) {
  expect(res.status).toBe(307)
  expect(res.headers.get('Location')).toBe('/og-image.png')
  expect(res.headers.get('Cache-Control')).toBe(cacheControl)
  expect(mockRenderInvoiceOG).not.toHaveBeenCalled()
}

describe('GET /api/og', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCheckRateLimit.mockResolvedValue({ kind: 'allow', limit: 60, remaining: 59, reset: 0 })
    mockRenderInvoiceOG.mockImplementation(async () => new Response('invoice-png', { status: 200 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['1200x630 by default', VALID, { width: 1200, height: 630 }],
    ['1200x600 for ?t=twitter', `${VALID}&t=twitter`, { width: 1200, height: 600 }],
  ])('renders a valid preview at %s', async (_label, url, size) => {
    const res = await GET(new Request(url))
    expect(mockRenderInvoiceOG).toHaveBeenCalledWith(
      { id: 'INV-001', amount: '1250.00', currency: 'USDC', networkCode: 'arb', from: 'Acme', to: 'Client' },
      size
    )
    expect(res.headers.get('Cache-Control')).toBe('public, immutable, max-age=31536000')
    expect(await res.text()).toBe('invoice-png')
  })

  it.each([
    ['is absent', 'https://voidpay.xyz/api/og'],
    ['is malformed', 'https://voidpay.xyz/api/og?og=corrupted'],
    ['is huge', `https://voidpay.xyz/api/og?og=a_1.00_USDC_arb_${'x'.repeat(5000)}`],
  ])('redirects to the static card, without the limiter or a render, when ?og= %s', async (_label, url) => {
    expectBranding(await GET(new Request(url)), 'public, max-age=86400')
    expect(mockCheckRateLimit).not.toHaveBeenCalled()
  })

  it.each([
    ['over budget', { kind: 'deny', limit: 60, remaining: 0, reset: 0 }],
    ['without a limiter (fail closed)', { kind: 'unavailable', cause: 'error' }],
  ])('does not render when %s', async (_label, decision) => {
    mockCheckRateLimit.mockResolvedValue(decision)
    expectBranding(await GET(new Request(VALID)), 'no-store')
    expect(mockCheckRateLimit).toHaveBeenCalledWith('og', expect.any(Headers))
  })

  it('falls back to an uncached branding card when rendering fails', async () => {
    mockRenderInvoiceOG.mockRejectedValue(new Error('Font request failed: HTTP 503'))
    const res = await GET(new Request(VALID))
    expect(res.headers.get('Location')).toBe('/og-image.png')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
})
