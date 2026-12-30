import { describe, expect, it } from 'vitest'

import type { Invoice } from '@/entities/invoice'
import {
  decodeBase64url,
  encodeBase64url,
  readTlv,
  sortCanonical,
  writeTlv,
  type TlvRecord,
} from '@/shared/lib/tlv-codec'

import { decodeInvoice } from '../decode'
import { encodeInvoice, generateInvoiceUrl } from '../encode'
import { computeDomainSeparator } from '../security'
import { TlvType } from '../tlv-map'
import issuedLinks from './issued-links.json'

const INVOICE: Invoice = {
  invoiceId: 'INV-7',
  issuedAt: 1704067200,
  dueAt: 1706745600,
  networkId: 1,
  currency: 'USDC',
  decimals: 6,
  from: { name: 'Alice', walletAddress: '0x1234567890123456789012345678901234567890' },
  client: {
    name: 'Bob',
    walletAddress: '0x2222222222222222222222222222222222222222',
  },
  items: [{ description: 'Work', quantity: 1, rate: '100000000' }],
  total: '100000000',
}

/** Re-encode the invoice with one record changed and a matching domain separator */
async function withRecord(type: number, change: (value: Uint8Array) => Uint8Array) {
  const { records } = await readTlv(decodeBase64url(await encodeInvoice(INVOICE)))
  const changed: TlvRecord[] = records
    .filter((r) => r.type !== TlvType.DOMAIN_SEPARATOR)
    .map((r) => (r.type === type ? { type, value: change(r.value) } : r))
  const all = [
    ...changed,
    { type: TlvType.DOMAIN_SEPARATOR, value: computeDomainSeparator(changed) },
  ]
  return encodeBase64url(writeTlv(sortCanonical(all)))
}

const append = (value: Uint8Array) => new Uint8Array([...value, 0])
const dropLast = (value: Uint8Array) => value.slice(0, -1)

// Made by develop at the commit before #444. Never regenerate: these stand for links in use.
describe('links issued before the strict checks', () => {
  it.each(issuedLinks)('still opens the same: $name', async ({ link, invoice }) => {
    expect(await decodeInvoice(link)).toEqual(invoice)
  })
})

describe('strict decoding', () => {
  it('opens a re-encoded link when nothing is changed', async () => {
    const link = await withRecord(TlvType.TOTAL, (v) => v)
    expect((await decodeInvoice(link)).invoiceId).toBe('INV-7')
  })

  it.each([
    ['chainId', TlvType.CHAIN_ID],
    ['issuedAt', TlvType.ISSUED_AT],
    ['dueAt', TlvType.DUE_AT],
    ['decimals', TlvType.DECIMALS],
    ['fromWallet', TlvType.FROM_WALLET],
    ['clientWallet', TlvType.CLIENT_WALLET],
    ['items', TlvType.ITEMS],
    ['total', TlvType.TOTAL],
  ])('rejects %s with an extra or a missing byte', async (name, type) => {
    await expect(decodeInvoice(await withRecord(type, append))).rejects.toThrow(
      `Invalid ${name} length`
    )
    await expect(decodeInvoice(await withRecord(type, dropLast))).rejects.toThrow()
  })

  it('rejects an empty chain ID', async () => {
    const link = await withRecord(TlvType.CHAIN_ID, () => new Uint8Array(0))
    await expect(decodeInvoice(link)).rejects.toThrow('Empty chain ID')
  })

  it('rejects a description longer than the record', async () => {
    const link = await withRecord(TlvType.ITEMS, () => new Uint8Array([1, 100, 65]))
    await expect(decodeInvoice(link)).rejects.toThrow('Truncated description')
  })

  it.each([
    ['invoiceId', TlvType.INVOICE_ID],
    ['fromName', TlvType.FROM_NAME],
  ])('rejects malformed UTF-8 in %s', async (_name, type) => {
    const link = await withRecord(type, () => new Uint8Array([0x41, 0xff]))
    await expect(decodeInvoice(link)).rejects.toThrow('Invalid UTF-8')
  })
})

describe('encoding limits', () => {
  it('refuses a due date before the issue date', async () => {
    await expect(encodeInvoice({ ...INVOICE, dueAt: INVOICE.issuedAt - 1 })).rejects.toThrow(
      'Due date must be on or after issue date'
    )
  })

  it('accepts a compressible invoice above 1,481 raw bytes', async () => {
    const long = 'Design and build of the landing page. '
    const invoice: Invoice = {
      ...INVOICE,
      notes: long.repeat(7),
      items: Array.from({ length: 5 }, () => ({
        description: long.repeat(5),
        quantity: 1,
        rate: '100000000',
      })),
      from: { ...INVOICE.from, physicalAddress: long.repeat(5) },
      client: { ...INVOICE.client, physicalAddress: long.repeat(5) },
    }
    const decoded = await decodeInvoice(await encodeInvoice(invoice))
    expect(decoded.notes).toBe(invoice.notes)
    expect(decoded.items).toEqual(invoice.items)
  })
})

describe('pasted text', () => {
  const open = async (invoice: Invoice) =>
    decodeInvoice((await generateInvoiceUrl(invoice, { baseUrl: 'https://x.test' })).split('#')[1]!)

  it('turns tabs into spaces and any line break into a line feed', async () => {
    const decoded = await open({
      ...INVOICE,
      notes: 'a\r\nb\rc\u000bd\ne',
      items: [{ ...INVOICE.items[0]!, description: 'Design\t2 days' }],
      client: { ...INVOICE.client, physicalAddress: 'Street 1\r\nCity' },
    })
    expect(decoded.notes).toBe('a\nb\nc\nd\ne')
    expect(decoded.items[0]!.description).toBe('Design 2 days')
    expect(decoded.client.physicalAddress).toBe('Street 1\nCity')
  })

  it('names the field of any other control character', async () => {
    await expect(open({ ...INVOICE, notes: 'a\u0002b' })).rejects.toThrow(
      'Hidden control character in the notes (U+0002)'
    )
  })
})
