import { describe, it, expect } from 'vitest'
import { matchTransfer, type TransferResult } from '../match-transfer'

const ISSUED_AT = Date.parse('2026-03-06T00:00:00Z') / 1000

const createTransfer = (
  value: string,
  hash = ('0x' + 'a'.repeat(64)) as `0x${string}`,
  address: string | null = null,
  category: TransferResult['category'] = 'external',
): TransferResult => ({
  hash,
  rawContract: { value, address, decimal: '0x12' },
  category,
  blockTimestamp: '2026-03-06T00:00:00Z',
})

describe('matchTransfer', () => {
  it('returns matching transfer when exact BigInt match', () => {
    const transfers = [createTransfer('0x3b9aca2a')] // 1000000042
    const result = matchTransfer(transfers, BigInt('1000000042'), ISSUED_AT)
    expect(result).not.toBeNull()
    expect(result?.hash).toBe('0x' + 'a'.repeat(64))
  })

  it('returns null when no match', () => {
    const transfers = [createTransfer('0x3b9aca00')] // 1000000000
    const result = matchTransfer(transfers, BigInt('1000000042'), ISSUED_AT)
    expect(result).toBeNull()
  })

  it('returns first match from multiple transfers', () => {
    const t1 = createTransfer('0x3b9aca00', ('0x' + 'b'.repeat(64)) as `0x${string}`)
    const t2 = createTransfer('0x3b9aca2a', ('0x' + 'c'.repeat(64)) as `0x${string}`)
    const t3 = createTransfer('0x3b9aca2a', ('0x' + 'd'.repeat(64)) as `0x${string}`)
    const result = matchTransfer([t1, t2, t3], BigInt('1000000042'), ISSUED_AT)
    expect(result?.hash).toBe('0x' + 'c'.repeat(64))
  })

  it('matches native token transfer (rawContract.address is null)', () => {
    const transfers = [createTransfer('0xde0b6b3a7640000', '0x' + 'e'.repeat(64) as `0x${string}`, null, 'external')]
    const result = matchTransfer(transfers, BigInt('0xde0b6b3a7640000'), ISSUED_AT) // 1 ETH in wei
    expect(result).not.toBeNull()
    expect(result?.rawContract.address).toBeNull()
  })

  it('matches ERC-20 token transfer by rawContract.value', () => {
    const erc20Address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
    const transfers = [
      createTransfer('0x5f5e100', '0x' + 'f'.repeat(64) as `0x${string}`, erc20Address, 'erc20'),
    ]
    const result = matchTransfer(transfers, BigInt('0x5f5e100'), ISSUED_AT, erc20Address) // 100 USDC (6 decimals)
    expect(result).not.toBeNull()
    expect(result?.category).toBe('erc20')
    expect(result?.rawContract.address).toBe(erc20Address)
  })

  it('handles edge case: zero value "0x0"', () => {
    const transfers = [createTransfer('0x0')]
    const result = matchTransfer(transfers, 0n, ISSUED_AT)
    expect(result).not.toBeNull()
  })

  it('handles edge case: large value 1 ETH in wei "0xDE0B6B3A7640000"', () => {
    const transfers = [createTransfer('0xDE0B6B3A7640000')]
    const result = matchTransfer(transfers, 1_000_000_000_000_000_000n, ISSUED_AT) // 1e18
    expect(result).not.toBeNull()
  })

  it('returns null when transfers array is empty', () => {
    const result = matchTransfer([], BigInt('1000000042'), ISSUED_AT)
    expect(result).toBeNull()
  })

  it('rejects null rawContract.address or non-erc20 category when expectedContract is provided', () => {
    const expectedContract = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
    const nativeTransfer = createTransfer(
      '0x3b9aca2a',
      ('0x' + '1'.repeat(64)) as `0x${string}`,
      null,
      'external',
    )
    const nonErc20WithAddress = createTransfer(
      '0x3b9aca2a',
      ('0x' + '2'.repeat(64)) as `0x${string}`,
      expectedContract,
      'external',
    )

    expect(
      matchTransfer([nativeTransfer, nonErc20WithAddress], BigInt('1000000042'), ISSUED_AT, expectedContract)
    ).toBeNull()
  })

  it.each([
    ['an ERC-20 transfer', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'erc20'],
    ['a category mix-up with a contract address', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'external'],
    ['an internal transfer', null, 'internal'],
  ])('does not take %s for a native payment', (_label, address, category) => {
    const transfer = createTransfer('0x1', undefined, address, category as TransferResult['category'])
    expect(matchTransfer([transfer], 1n, ISSUED_AT)).toBeNull()
  })

  describe('transfers older than the invoice', () => {
    const at = (offsetSeconds: number): TransferResult => ({
      ...createTransfer('0x1'),
      blockTimestamp: new Date((ISSUED_AT + offsetSeconds) * 1000).toISOString(),
    })

    it('skips a transfer mined 3 days before issuedAt', () => {
      expect(matchTransfer([at(-3 * 86_400)], 1n, ISSUED_AT)).toBeNull()
    })

    it('keeps searching past a too-old transfer', () => {
      const recent = at(60)
      expect(matchTransfer([at(-3 * 86_400), recent], 1n, ISSUED_AT)).toBe(recent)
    })

    it.each([-3600, -86_400])('matches a transfer %i s from issuedAt (24h tolerance)', (offset) => {
      expect(matchTransfer([at(offset)], 1n, ISSUED_AT)).not.toBeNull()
    })

    it.each([undefined, null, '', 'garbage'])('matches when blockTimestamp is %j', (blockTimestamp) => {
      const transfer = { ...createTransfer('0x1'), blockTimestamp: blockTimestamp as string | null }
      expect(matchTransfer([transfer], 1n, ISSUED_AT)).toBe(transfer)
    })
  })
})
