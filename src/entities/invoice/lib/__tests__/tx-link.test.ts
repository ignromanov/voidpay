import { describe, it, expect } from 'vitest'
import { isTxLinkedToOtherInvoice } from '../tx-link'

const HASH = `0x${'a'.repeat(64)}` as const
const invoices = [{ contentHash: 'one', txHash: HASH }, { contentHash: 'two' }]

describe('isTxLinkedToOtherInvoice (W3-006)', () => {
  it('is true for a different invoice', () => {
    expect(isTxLinkedToOtherInvoice(invoices, HASH, 'two')).toBe(true)
  })

  it('is false for the invoice that owns the tx', () => {
    expect(isTxLinkedToOtherInvoice(invoices, HASH, 'one')).toBe(false)
  })

  it.each([
    ['stored upper-case', `0x${'A'.repeat(64)}`, HASH],
    ['incoming upper-case', HASH, `0x${'A'.repeat(64)}`],
  ])('ignores hex case (%s)', (_name, stored, incoming) => {
    const linked = [{ contentHash: 'one', txHash: stored }]
    expect(isTxLinkedToOtherInvoice(linked, incoming, 'two')).toBe(true)
  })

  it('is false for an unused hash', () => {
    expect(isTxLinkedToOtherInvoice(invoices, `0x${'b'.repeat(64)}`, 'two')).toBe(false)
  })
})
