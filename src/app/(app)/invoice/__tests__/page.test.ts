import { describe, it, expect, vi } from 'vitest'

vi.mock('@/features/invoice-codec', () => ({
  decodeOGPreview: vi.fn((og: string) => {
    if (og === 'INV-001_100_USDC_arb_Acme') {
      return { id: 'INV-001', amount: '100', currency: 'USDC', network: 'arb', from: 'Acme' }
    }
    return null
  }),
}))

// Mock InvoiceWorkspace to avoid pulling in full component tree
vi.mock('../InvoiceWorkspace', () => ({
  InvoiceWorkspace: () => null,
}))

import { generateMetadata } from '../page'

describe('Invoice page metadata', () => {
  it('sets noindex/nofollow by default', async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({}) })
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })

  it('sets noindex/nofollow even with OG params', async () => {
    const metadata = await generateMetadata({
      searchParams: Promise.resolve({ og: 'INV-001_100_USDC_arb_Acme' }),
    })
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })

  it('keeps the page title static and puts the invoice ID in the social tags only', async () => {
    const metadata = await generateMetadata({
      searchParams: Promise.resolve({ og: 'INV-001_100_USDC_arb_Acme' }),
    })
    expect(metadata.title).toBe('Track Invoice | VoidPay')
    expect(metadata.openGraph?.title).toBe('Invoice INV-001 | VoidPay')
    expect(metadata.twitter?.title).toBe('Invoice INV-001 | VoidPay')
  })

  it('returns default title when no OG param', async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({}) })
    expect(metadata.title).toBe('Track Invoice | VoidPay')
  })

  it('returns default metadata when OG param is invalid', async () => {
    const metadata = await generateMetadata({
      searchParams: Promise.resolve({ og: 'invalid-og-string' }),
    })
    expect(metadata.title).toBe('Track Invoice | VoidPay')
  })
})
