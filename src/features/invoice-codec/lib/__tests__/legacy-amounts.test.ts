import { describe, it, expect } from 'vitest'
import { calculateTotalsBigInt, usesLegacyAmounts } from '@/shared/lib/amount-utils'
import { decodeInvoice, encodeInvoice, deriveMagicDust } from '../..'

// Links encoded by develop at 9218ad2, before the exact amount math of #441. Never regenerate:
// already issued links must keep opening with the same amounts.
const ISSUED_BEFORE_441: Array<{
  name: string
  hash: string
  total: string
  magicDust?: string
  subtotal: string
  taxAmount: string
  discountAmount: string
}> = [
  {
    name: '1.1 ETH',
    hash: 'VgENAgIAAQQEaSzagAYEgJqeAQgBEgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgAEDgwBBldvcmsgMQELARIQBUFsaWNlEgNCb2IUEAcHBwcHBwcHBwcHBwcHBwcWBU9MRC0wGAqTgrinwIX_oQ8AHyCl2HMo6nkDNH6WL3mTt7aP8NfSKXINCoy1fl-qylDZBw',
    total: '1100000000000000275',
    magicDust: '147',
    subtotal: '1100000000000000128',
    taxAmount: '0',
    discountAmount: '0',
  },
  {
    name: '10001 ETH',
    hash: 'VgENAgIAAQQEaSzagAYEgJqeAQgBEgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgAEDg0BBldvcmsgMQCRTgESEAVBbGljZRIDQm9iFBAICAgICAgICAgICAgICAgIFgVPTEQtMRgMgIGAzeWN4OCnvAgAHyBcWbGrcA33yqIe4TAXhUeGKUwtC7KZYGicQLLvx11UmQ',
    total: '10000999999999999737984',
    magicDust: '128',
    subtotal: '10000999999999999737856',
    taxAmount: '0',
    discountAmount: '0',
  },
  {
    name: '8.875% tax',
    hash: 'VgEOAgIAAQQEaSzagAYEgJqeAQgBEgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgAEDgwBBldvcmsgMQABARIQBUFsaWNlEgNCb2ITBTguODc1FBAJCQkJCQkJCQkJCQkJCQkJFgVPTEQtMhgKgYHI-8y6jI4PAB8gJ7BzJrqWMA9UtR-txRA-VnSz6QEmRzftY-Z1Nhf_zKk',
    total: '1088800000000000129',
    magicDust: '129',
    subtotal: '1000000000000000000',
    taxAmount: '88800000000000000',
    discountAmount: '0',
  },
  {
    name: '1.1 ETH without Magic Dust',
    hash: 'VgENAgIAAQQEaSzagAYEgJqeAQgBEgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgAEDgwBBldvcmsgMQELARIQBUFsaWNlEgNCb2IUEAoKCgoKCgoKCgoKCgoKCgoWBU9MRC0zGAqAgbinwIX_oQ8AHyD-wyYSLLdDs_RLG5zZ4Zw3JCa4hy7kHwYRjDsGhtX4-g',
    total: '1100000000000000128',
    subtotal: '1100000000000000128',
    taxAmount: '0',
    discountAmount: '0',
  },
  {
    name: 'tax with trailing text',
    hash: 'VgEOAgIAAQQEaSzagAYEgJqeAQgBBgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgABDgwBBldvcmsgMQACDwcQBUFsaWNlEgNCb2ITBTEwYWJjFBALCwsLCwsLCwsLCwsLCwsLFgVPTEQtNBgG3NKtnQEAHyDwkQJT4hmx2ctvwfsLCPF9Qg8rg7AqSSGPuNv1Uh99pg',
    total: '330000732',
    magicDust: '732',
    subtotal: '300000000',
    taxAmount: '30000000',
    discountAmount: '0',
  },
  {
    name: 'tax with a decimal comma',
    hash: 'VgEPAgIAAQQEaSzagAYEgJqeAQgBBgoU2Npr8mlkr51-7Z4D5TQV03qpYEUMAgABDgwBBldvcmsgMQACDwcQBUFsaWNlEgNCb2ITAzgsNRQQDAwMDAwMDAwMDAwMDAwMDBUDMS41FgVPTEQtNRgGwOCsmAEAHyDllzOjMuvIDxv3cEaai75LaOJ0RR72J_KIEtv6bT-yUg',
    total: '319500352',
    magicDust: '352',
    subtotal: '300000000',
    taxAmount: '24000000',
    discountAmount: '4500000',
  },
  {
    name: 'half a zero-decimal token',
    hash: 'VgENAgIAAQQEaSzagAYEgJqeAQgBAAoU2Npr8mlkr51-7Z4D5TQV03qpYEUMBQFaRVJPDgwBBldvcmsgMQEFAwIQBUFsaWNlEgNCb2IUEA0NDQ0NDQ0NDQ0NDQ0NDQ0WBU9MRC02GAO4BwAfIAF6WlpwjNZSjOSLBkhLD7EZSjQUcSom8eEvIYo5xEa0',
    total: '952',
    magicDust: '652',
    subtotal: '300',
    taxAmount: '0',
    discountAmount: '0',
  },
  {
    name: 'plain USDC',
    hash: 'VoEbnQD4ZWCcDlQXsxHNBP_pCWp3gqNKBdWs-KKSUDoAB-JBSYAHgQBACCQvOh-EQQan54EIIAxFOT0v_udT23P9r3nwk4p60F6NmTAgABDHAMHqIwfi8XCsAIDH3BACVLdPNxJYX02QQXIZhYAzoQLVNKjHaRRrGbDhm48hEIAveJ0XiqcsxB22S_CzH5Debi4uNcc1kNiFrVb9CUZc',
    total: '551219084',
    magicDust: '584',
    subtotal: '524970000',
    taxAmount: '52497000',
    discountAmount: '26248500',
  },
]

describe('links issued before #441', () => {
  it.each(ISSUED_BEFORE_441)('keeps every amount: $name', async (issued) => {
    const invoice = await decodeInvoice(issued.hash)

    expect(invoice.total).toBe(issued.total)
    expect(invoice.magicDust).toBe(issued.magicDust)

    const options = { decimals: invoice.decimals, tax: invoice.tax, discount: invoice.discount }
    const legacy = usesLegacyAmounts(invoice.items, options, invoice)
    const shown = calculateTotalsBigInt(invoice.items, { ...options, legacy })
    expect(shown.subtotal).toBe(issued.subtotal)
    expect(shown.taxAmount).toBe(issued.taxAmount)
    expect(shown.discountAmount).toBe(issued.discountAmount)
  })

  it('recognises Magic Dust on a new link with an exact total', async () => {
    const old = await decodeInvoice(ISSUED_BEFORE_441[0]!.hash)
    const salt = new Uint8Array(16).fill(3)
    const dust = BigInt(deriveMagicDust(salt))
    const total = (1_100_000_000_000_000_000n + dust).toString()

    const invoice = await decodeInvoice(await encodeInvoice({ ...old, total }, salt))

    expect(invoice.total).toBe(total)
    expect(invoice.magicDust).toBe(dust.toString())
    expect(usesLegacyAmounts(invoice.items, { decimals: 18 }, invoice)).toBe(false)
  })
})
