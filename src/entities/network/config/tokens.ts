/**
 * Token Registry
 *
 * Network-specific token lists for all supported chains.
 * Token addresses are chain-specific and MUST NOT be reused across networks.
 * Native tokens (ETH, POL) have address = null.
 */

export interface TokenInfo {
  /** Token symbol (e.g., "USDC") */
  symbol: string

  /** Human-readable name (e.g., "USD Coin") */
  name: string

  /** Contract address, null for native tokens */
  address: `0x${string}` | null

  /** Token decimals (e.g., 6 for USDC, 18 for ETH) */
  decimals: number

  /** Tailwind color class for icon background */
  iconColor: string

  /** Whether this is a custom/unverified token (optional) */
  isCustom?: boolean
}

export const NETWORK_TOKENS: Record<number, TokenInfo[]> = {
  // Ethereum Mainnet (chainId: 1)
  1: [
    {
      symbol: 'ETH',
      name: 'Ethereum',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
    {
      symbol: 'USDT',
      name: 'Tether',
      address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      decimals: 6,
      iconColor: 'bg-emerald-500',
    },
    {
      symbol: 'DAI',
      name: 'Dai',
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      decimals: 18,
      iconColor: 'bg-yellow-500',
    },
  ],

  // Arbitrum One (chainId: 42161)
  42161: [
    {
      symbol: 'ETH',
      name: 'Ethereum',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
    {
      symbol: 'USDT',
      name: 'Tether',
      address: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
      decimals: 6,
      iconColor: 'bg-emerald-500',
    },
    {
      symbol: 'ARB',
      name: 'Arbitrum',
      address: '0x912ce59144191c1204e64559fe8253a0e49e6548',
      decimals: 18,
      iconColor: 'bg-cyan-500',
    },
  ],

  // Optimism (chainId: 10)
  10: [
    {
      symbol: 'ETH',
      name: 'Ethereum',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
    {
      symbol: 'USDT',
      name: 'Tether',
      address: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58',
      decimals: 6,
      iconColor: 'bg-emerald-500',
    },
    {
      symbol: 'OP',
      name: 'Optimism',
      address: '0x4200000000000000000000000000000000000042',
      decimals: 18,
      iconColor: 'bg-red-500',
    },
  ],

  // Polygon PoS (chainId: 137)
  137: [
    {
      symbol: 'POL',
      name: 'Polygon',
      address: null,
      decimals: 18,
      iconColor: 'bg-purple-500',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
    {
      symbol: 'USDT',
      name: 'Tether',
      address: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f',
      decimals: 6,
      iconColor: 'bg-emerald-500',
    },
  ],

  // Base (chainId: 8453)
  8453: [
    {
      symbol: 'ETH',
      name: 'Ethereum',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
  ],

  // --- Testnets ---

  // Sepolia (chainId: 11155111)
  11155111: [
    {
      symbol: 'ETH',
      name: 'Sepolia ETH',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin (Test)',
      address: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
    {
      symbol: 'EURC',
      name: 'Euro Coin (Test)',
      address: '0x08210f9170f89ab7658f0b5e3ff39b0e03c594d4',
      decimals: 6,
      iconColor: 'bg-blue-400',
    },
  ],

  // Arbitrum Sepolia (chainId: 421614)
  421614: [
    {
      symbol: 'ETH',
      name: 'Arbitrum Sepolia ETH',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin (Test)',
      address: '0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
  ],

  // Optimism Sepolia (chainId: 11155420)
  11155420: [
    {
      symbol: 'ETH',
      name: 'Optimism Sepolia ETH',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin (Test)',
      address: '0x5fd84259d66cd46123540766be93dfe6d43130d7',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
  ],

  // Polygon Amoy (chainId: 80002)
  80002: [
    {
      symbol: 'POL',
      name: 'Amoy POL',
      address: null,
      decimals: 18,
      iconColor: 'bg-purple-500',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin (Test)',
      address: '0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
  ],
  // Base Sepolia (chainId: 84532)
  // Note: no USDT test contract available on Base Sepolia
  84532: [
    {
      symbol: 'ETH',
      name: 'Base Sepolia ETH',
      address: null,
      decimals: 18,
      iconColor: 'bg-zinc-100',
    },
    {
      symbol: 'USDC',
      name: 'USD Coin (Test)',
      address: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
      decimals: 6,
      iconColor: 'bg-blue-500',
    },
  ],
}

/**
 * Well-known tokens that are not offered in the form but must not look unverified on /pay.
 * Same addresses as TOKEN_DICT in the codec, each checked against its EIP-55 checksum.
 *
 * WBTC on Base is left out on purpose: the frozen v1 dictionary (code 44) holds
 * 0x…c0ed47230d2b9c, which is not the real contract 0x…c0db47230d2b9c.
 */
const RECOGNIZED_TOKENS: Record<number, Pick<TokenInfo, 'symbol' | 'address' | 'decimals'>[]> = {
  1: [
    { symbol: 'WETH', address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', decimals: 18 },
    { symbol: 'WBTC', address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', decimals: 8 },
    { symbol: 'EURC', address: '0x1abaea1f7c830bd89acc67ec4af516284b1bc33c', decimals: 6 },
  ],
  42161: [
    { symbol: 'WETH', address: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', decimals: 18 },
    { symbol: 'DAI', address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1', decimals: 18 },
    { symbol: 'WBTC', address: '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f', decimals: 8 },
  ],
  10: [
    { symbol: 'WETH', address: '0x4200000000000000000000000000000000000006', decimals: 18 },
    { symbol: 'DAI', address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1', decimals: 18 },
    { symbol: 'WBTC', address: '0x68f180fcce6836688e9084f035309e29bf0a2095', decimals: 8 },
  ],
  137: [
    { symbol: 'WETH', address: '0x7ceb23fd6bc0add59e62ac25578270cff1b9f619', decimals: 18 },
    { symbol: 'DAI', address: '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063', decimals: 18 },
    { symbol: 'WBTC', address: '0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6', decimals: 8 },
  ],
  8453: [
    { symbol: 'WETH', address: '0x4200000000000000000000000000000000000006', decimals: 18 },
    { symbol: 'DAI', address: '0x50c5725949a6f0c72e6c4a641f24049a917db0cb', decimals: 18 },
    { symbol: 'EURC', address: '0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42', decimals: 6 },
  ],
}

/** Polygon renamed its native coin; invoices issued before that say MATIC */
const FORMER_NATIVE_SYMBOLS: Record<number, string> = { 137: 'MATIC', 80002: 'MATIC' }

/** The network's own coin (ETH, POL) */
export function getNativeToken(chainId: number): TokenInfo | undefined {
  return NETWORK_TOKENS[chainId]?.find((t) => t.address === null)
}

/**
 * Find a token by symbol on a specific network.
 * Returns undefined if not found.
 */
export function findTokenForNetwork(chainId: number, symbol: string): TokenInfo | undefined {
  return NETWORK_TOKENS[chainId]?.find((t) => t.symbol === symbol)
}

/**
 * Check whether an invoice's token matches a curated entry on the given chain.
 * Without a contract address the invoice is paid in the native coin, so its symbol and
 * decimals must be the native ones: "USDC" with no address is a request for ETH.
 */
export function isVerifiedToken(
  chainId: number,
  symbol: string,
  tokenAddress?: string,
  decimals?: number,
): boolean {
  const wanted = symbol.toUpperCase()

  if (!tokenAddress) {
    const native = getNativeToken(chainId)
    if (!native) return false
    const isNativeSymbol = wanted === native.symbol || wanted === FORMER_NATIVE_SYMBOLS[chainId]
    return isNativeSymbol && (decimals === undefined || native.decimals === decimals)
  }

  const normalized = tokenAddress.toLowerCase()
  return [...(NETWORK_TOKENS[chainId] ?? []), ...(RECOGNIZED_TOKENS[chainId] ?? [])].some(
    (t) =>
      t.address?.toLowerCase() === normalized &&
      t.symbol.toUpperCase() === wanted &&
      (decimals === undefined || t.decimals === decimals),
  )
}
