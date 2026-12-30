/**
 * OG Preview Tests
 * Tests for Open Graph preview encoding/decoding
 *
 * All rates are in atomic units (e.g., $1000 with 6 decimals = "1000000000")
 */

import { describe, it, expect } from 'vitest'
import { encodeOGPreview, decodeOGPreview, findPreviewMismatch, getNetworkIdFromCode } from '../og-preview'
import type { Invoice } from '@/entities/invoice'

// Mock invoice factory with atomic units
function createMockInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    version: 3,
    invoiceId: '550e8400-e29b-41d4-a716-446655440000',
    issuedAt: Math.floor(Date.now() / 1000),
    networkId: 42161, // Arbitrum
    currency: 'USDC',
    decimals: 6, // USDC has 6 decimals
    from: {
      name: 'Acme Inc',
      walletAddress: '0x1234567890123456789012345678901234567890',
    },
    client: {
      name: 'Client Corp',
    },
    items: [
      {
        description: 'Service',
        quantity: 1,
        rate: '1000000000', // $1000 in atomic units (6 decimals)
      },
    ],
    ...overrides,
  } as Invoice
}

describe('og-preview', () => {
  describe('encodeOGPreview', () => {
    it('encodes basic invoice to OG string', () => {
      const invoice = createMockInvoice()
      const result = encodeOGPreview(invoice)

      expect(result).toContain('550e8400-e29b-41d4-a') // sanitized ID (up to 20 chars, dashes preserved)
      expect(result).toContain('1000.00') // formatted amount
      expect(result).toContain('USDC') // currency
      expect(result).toContain('arb') // network code
    })

    it('preserves dashes in user-set invoice IDs', () => {
      const invoice = createMockInvoice({ invoiceId: 'INV-2024-001234' })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('INV-2024-001234')
    })

    it('replaces underscores with dashes to protect field separator', () => {
      const invoice = createMockInvoice({ invoiceId: 'INV_2024_001' })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('INV-2024-001')
      expect(result).not.toContain('INV_')
    })

    it('truncates invoice ID at 20 chars', () => {
      const invoice = createMockInvoice({ invoiceId: 'ABCDEFGHIJ-1234567890-XYZ' })
      const encoded = encodeOGPreview(invoice)
      const decoded = decodeOGPreview(encoded)

      expect(decoded.id).toBe('ABCDEFGHIJ-123456789')
      expect(decoded.id).toHaveLength(20)
    })

    it('includes sender name when present (spaces replaced with tildes)', () => {
      const invoice = createMockInvoice({
        from: { name: 'Acme Inc', walletAddress: '0x1234567890123456789012345678901234567890' },
      })
      const result = encodeOGPreview(invoice)

      // Spaces are replaced with tildes to preserve hyphens in names like "Smith-Johnson"
      expect(result).toContain('Acme~Inc')
    })

    it('truncates long sender names to 40 chars', () => {
      const invoice = createMockInvoice({
        from: {
          name: 'Very Long Company Name That Exceeds Limit',
          walletAddress: '0x1234567890123456789012345678901234567890',
        },
      })
      const result = encodeOGPreview(invoice)

      // Should contain truncated name
      expect(result.length).toBeLessThan(100)
    })

    it('removes unsafe URL characters from sender name', () => {
      const invoice = createMockInvoice({
        from: { name: 'Test & Co', walletAddress: '0x1234567890123456789012345678901234567890' },
      })
      const result = encodeOGPreview(invoice)

      expect(result).not.toContain('&')
    })

    it('includes due date in MMDD format when present', () => {
      // Dec 25, 2024 at noon UTC (avoid timezone edge cases)
      const dueAt = Math.floor(Date.UTC(2024, 11, 25, 12, 0, 0) / 1000)
      const invoice = createMockInvoice({ dueAt })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('1225') // MMDD format
    })

    it('calculates total correctly with multiple items', () => {
      const invoice = createMockInvoice({
        items: [
          { description: 'Item 1', quantity: 2, rate: '100000000' }, // $100 × 2 = $200
          { description: 'Item 2', quantity: 1, rate: '50000000' }, // $50 × 1 = $50
        ],
      })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('250.00') // 2*100 + 1*50
    })

    it('applies tax to total', () => {
      const invoice = createMockInvoice({
        items: [{ description: 'Service', quantity: 1, rate: '100000000' }], // $100
        tax: '10', // 10%
      })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('110.00') // 100 + 10% tax
    })

    it('applies discount to total', () => {
      const invoice = createMockInvoice({
        items: [{ description: 'Service', quantity: 1, rate: '100000000' }], // $100
        discount: '10', // 10%
      })
      const result = encodeOGPreview(invoice)

      expect(result).toContain('90.00') // 100 - 10% discount
    })
  })

  describe('decodeOGPreview', () => {
    it('decodes basic OG string', () => {
      const ogString = 'a1b2c3d4_1250.00_USDC_arb'
      const result = decodeOGPreview(ogString)

      expect(result.id).toBe('a1b2c3d4')
      expect(result.amount).toBe('1250.00')
      expect(result.currency).toBe('USDC')
      expect(result.network).toBe('arb')
    })

    it('parses sender name when present', () => {
      const ogString = 'a1b2c3d4_1250.00_USDC_arb_Acme'
      const result = decodeOGPreview(ogString)

      expect(result.from).toBe('Acme')
    })

    it('parses due date when present', () => {
      const ogString = 'a1b2c3d4_1250.00_USDC_arb_Acme_1231'
      const result = decodeOGPreview(ogString)

      expect(result.from).toBe('Acme')
      expect(result.due).toBe('1231')
    })

    it('handles due date without sender name', () => {
      const ogString = 'a1b2c3d4_1250.00_USDC_arb_1231'
      const result = decodeOGPreview(ogString)

      expect(result.from).toBeUndefined()
      expect(result.due).toBe('1231')
    })

    it('throws on invalid format (less than 4 parts)', () => {
      expect(() => decodeOGPreview('a1b2c3d4_1250.00_USDC')).toThrow('Invalid OG preview format')
    })

    it('handles empty parts gracefully', () => {
      const ogString = '_1250.00_USDC_arb'
      const result = decodeOGPreview(ogString)

      expect(result.id).toBe('')
    })
  })

  describe('decodeOGPreview — untrusted input', () => {
    const LONGEST_NAME = 'N'.repeat(40)

    it('accepts the longest preview the encoder can produce', () => {
      const encoded = encodeOGPreview(
        createMockInvoice({
          invoiceId: 'X'.repeat(50),
          networkId: 421614,
          currency: 'LONGSYMBOL',
          decimals: 18,
          total: (10n ** 38n + 1n).toString(),
          from: { name: LONGEST_NAME, walletAddress: '0x1234567890123456789012345678901234567890' },
          client: { name: LONGEST_NAME },
          dueAt: Math.floor(Date.UTC(2026, 11, 25, 12) / 1000),
        } as Partial<Invoice>)
      )
      expect(decodeOGPreview(encoded)).toMatchObject({ from: LONGEST_NAME, to: LONGEST_NAME, due: '1225' })
    })

    it.each(['USD₮0', 'USDC.e', 'aUSDC', 'UNI-V2', 'ÆTH'])('accepts the token symbol %s', (currency) => {
      expect(decodeOGPreview(`INV-1_10.00_${currency}_arb`).currency).toBe(currency)
    })

    it.each([
      ['too long', `INV-1_10.00_USDC_arb_${'A'.repeat(200)}`],
      ['too many parts', 'INV-1_10.00_USDC_arb_a_b_1231_x'],
      ['long id', `${'A'.repeat(21)}_10.00_USDC_arb`],
      ['markup in id', '<b>_10.00_USDC_arb'],
      ['non-numeric amount', 'INV-1_free_USDC_arb'],
      ['negative amount', 'INV-1_-10_USDC_arb'],
      ['exponent amount', 'INV-1_1e9_USDC_arb'],
      ['empty amount', 'INV-1__USDC_arb'],
      ['long currency', 'INV-1_10.00_ABCDEFGHIJK_arb'],
      ['spaces in currency', 'INV-1_10.00_US DC_arb'],
      ['unknown network', 'INV-1_10.00_USDC_solana'],
      ['prototype key as network', 'INV-1_10.00_USDC_constructor'],
      ['non-ASCII name', 'INV-1_10.00_USDC_arb_Асme'],
      ['7 parts without a due date', 'INV-1_10.00_USDC_arb_a_b_c'],
    ])('rejects: %s', (_label, og) => {
      expect(() => decodeOGPreview(og)).toThrow('Invalid OG preview format')
    })
  })

  describe('findPreviewMismatch', () => {
    it.each([
      ['a plain invoice', {}],
      ['magic dust', { total: '1000000042', magicDust: '42' }],
      ['a non-Latin sender', { from: { name: 'Студия X', walletAddress: '0x1' } }],
      ['a sender with separators', { from: { name: ' Smith-Johnson_& Co. ', walletAddress: '0x1' } }],
      ['a long sender', { from: { name: 'Very Long Company Name That Exceeds The Limit', walletAddress: '0x1' } }],
      ['a due date', { dueAt: 1_800_000_000 }],
      ['another network and token', { networkId: 8453, currency: 'ETH', decimals: 18 }],
    ])('accepts its own preview: %s', (_label, overrides) => {
      const invoice = createMockInvoice(overrides as Partial<Invoice>)
      expect(findPreviewMismatch(encodeOGPreview(invoice), invoice)).toEqual([])
    })

    it.each([
      ['amount', 'INV-1_10.00_USDC_arb_Acme~Inc', ['amount']],
      ['token', 'INV-1_1000.00_USDT_arb_Acme~Inc', ['currency']],
      ['network', 'INV-1_1000.00_USDC_eth_Acme~Inc', ['network']],
      ['sender', 'INV-1_1000.00_USDC_arb_Coinbase', ['sender']],
      ['everything', 'INV-1_1.00_DAI_op_Coinbase', ['amount', 'currency', 'network', 'sender']],
    ])('reports a different %s', (_label, og, fields) => {
      expect(findPreviewMismatch(og, createMockInvoice())).toEqual(fields)
    })

    it('ignores a missing sender, last-digit differences and previews that do not decode', () => {
      const invoice = createMockInvoice()
      expect(findPreviewMismatch('INV-1_1000.00_USDC_arb', invoice)).toEqual([])
      expect(findPreviewMismatch('INV-1_1000.000001_USDC_arb', invoice)).toEqual([])
      expect(findPreviewMismatch('garbage', invoice)).toEqual([])
    })
  })

  describe('getNetworkIdFromCode', () => {
    it('returns chain ID for eth', () => {
      expect(getNetworkIdFromCode('eth')).toBe(1)
    })

    it('returns chain ID for arb', () => {
      expect(getNetworkIdFromCode('arb')).toBe(42161)
    })

    it('returns chain ID for op', () => {
      expect(getNetworkIdFromCode('op')).toBe(10)
    })

    it('returns chain ID for poly', () => {
      expect(getNetworkIdFromCode('poly')).toBe(137)
    })

    it('is case-insensitive', () => {
      expect(getNetworkIdFromCode('ETH')).toBe(1)
      expect(getNetworkIdFromCode('Arb')).toBe(42161)
    })

    it('returns undefined for unknown code', () => {
      expect(getNetworkIdFromCode('unknown')).toBeUndefined()
    })
  })

  describe('roundtrip encoding', () => {
    it('encodes and decodes correctly', () => {
      const invoice = createMockInvoice({
        from: {
          name: 'TestCo',
          walletAddress: '0x1234567890123456789012345678901234567890',
        },
        // June 15, 2024 at noon UTC (avoid timezone edge cases)
        dueAt: Math.floor(Date.UTC(2024, 5, 15, 12, 0, 0) / 1000),
      })

      const encoded = encodeOGPreview(invoice)
      const decoded = decodeOGPreview(encoded)

      expect(decoded.currency).toBe('USDC')
      expect(decoded.network).toBe('arb')
      expect(decoded.from).toBe('TestCo')
      expect(decoded.due).toBe('0615')
    })
  })
})
