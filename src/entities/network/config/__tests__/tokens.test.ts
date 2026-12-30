import { describe, it, expect } from 'vitest'
import { findTokenForNetwork, getNativeToken, isVerifiedToken, NETWORK_TOKENS } from '../tokens'

describe('findTokenForNetwork', () => {
  it('finds USDC on Ethereum (chainId 1)', () => {
    const token = findTokenForNetwork(1, 'USDC')
    expect(token).toBeDefined()
    expect(token!.symbol).toBe('USDC')
    expect(token!.decimals).toBe(6)
    expect(token!.address).toBeTruthy()
  })

  it('finds USDC on Arbitrum (chainId 42161)', () => {
    const token = findTokenForNetwork(42161, 'USDC')
    expect(token).toBeDefined()
    expect(token!.symbol).toBe('USDC')
    expect(token!.address).toBe('0xaf88d065e77c8cc2239327c5edb3a432268e5831')
  })

  it('finds USDC on Optimism (chainId 10)', () => {
    const token = findTokenForNetwork(10, 'USDC')
    expect(token).toBeDefined()
    expect(token!.symbol).toBe('USDC')
  })

  it('finds USDC on Polygon (chainId 137)', () => {
    const token = findTokenForNetwork(137, 'USDC')
    expect(token).toBeDefined()
    expect(token!.symbol).toBe('USDC')
  })

  it('returns undefined for unknown symbol', () => {
    const token = findTokenForNetwork(1, 'NONEXISTENT')
    expect(token).toBeUndefined()
  })

  it('returns undefined for unknown chainId', () => {
    const token = findTokenForNetwork(99999, 'USDC')
    expect(token).toBeUndefined()
  })

  it('finds native token (ETH) with null address', () => {
    const token = findTokenForNetwork(1, 'ETH')
    expect(token).toBeDefined()
    expect(token!.address).toBeNull()
    expect(token!.decimals).toBe(18)
  })
})

describe('isVerifiedToken — native coin', () => {
  it.each([
    [1, 'ETH', 18],
    [8453, 'eth', 18],
    [137, 'POL', 18],
    [137, 'MATIC', 18],
    [80002, 'MATIC', undefined],
  ])('chain %i accepts %s', (chainId, symbol, decimals) => {
    expect(isVerifiedToken(chainId, symbol, undefined, decimals)).toBe(true)
  })

  it.each([
    [1, 'USDC', 18],
    [1, 'MATIC', 18],
    [137, 'ETH', 18],
    [1, 'ETH', 6],
    [56, 'BNB', 18],
  ])('chain %i rejects %s with %i decimals', (chainId, symbol, decimals) => {
    expect(isVerifiedToken(chainId, symbol, undefined, decimals)).toBe(false)
  })
})

describe('isVerifiedToken — well-known tokens outside the form', () => {
  it.each([
    [42161, 'WETH', '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', 18],
    [10, 'WETH', '0x4200000000000000000000000000000000000006', 18],
    [8453, 'WETH', '0x4200000000000000000000000000000000000006', 18],
    [137, 'WBTC', '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', 8],
    [8453, 'DAI', '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', 18],
  ])('chain %i accepts %s', (chainId, symbol, address, decimals) => {
    expect(isVerifiedToken(chainId, symbol, address, decimals)).toBe(true)
    expect(isVerifiedToken(chainId, 'USDC', address, decimals)).toBe(false)
    expect(findTokenForNetwork(chainId, symbol)).toBeUndefined()
  })

  it('does not carry an address over to another chain', () => {
    expect(isVerifiedToken(1, 'WETH', '0x4200000000000000000000000000000000000006', 18)).toBe(false)
  })
})

describe('getNativeToken', () => {
  it('returns the coin of every supported chain', () => {
    for (const chainId of Object.keys(NETWORK_TOKENS)) {
      expect(getNativeToken(Number(chainId))?.decimals).toBe(18)
    }
    expect(getNativeToken(56)).toBeUndefined()
  })
})
