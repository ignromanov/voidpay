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

  it('is false for an unused hash', () => {
    expect(isTxLinkedToOtherInvoice(invoices, `0x${'b'.repeat(64)}`, 'two')).toBe(false)
  })
})
