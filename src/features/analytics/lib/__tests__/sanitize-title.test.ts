import { afterEach, describe, expect, it } from 'vitest'
import { sanitizeTitle } from '../sanitize-title'

const LEAKY = 'Pay 1250.00 USDC — Invoice INV-42 | VoidPay'

describe('sanitizeTitle', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it.each([
    ['/pay', 'Pay Invoice | VoidPay'],
    ['/pay/', 'Pay Invoice | VoidPay'],
    ['/pay?og=INV-42_1250.00_USDC_arb', 'Pay Invoice | VoidPay'],
    ['https://voidpay.xyz/invoice', 'Track Invoice | VoidPay'],
  ])('replaces the title for %s', (url, title) => {
    expect(sanitizeTitle('event', { url, title: LEAKY, name: 'pay-page-load' })).toEqual({
      url,
      title,
      name: 'pay-page-load',
    })
  })

  it('replaces the title when only the address bar is on an invoice page', () => {
    window.history.replaceState(null, '', '/pay')
    expect(sanitizeTitle('event', { url: '/create', title: LEAKY }).title).toBe(
      'Pay Invoice | VoidPay'
    )
  })

  it('leaves other pages alone', () => {
    const payload = { url: '/create', title: 'Create Invoice | VoidPay' }
    expect(sanitizeTitle('event', payload)).toBe(payload)
  })
})
