import { decodeEventLog, isAddressEqual } from 'viem'
import type { Address } from 'viem'
import { formatAmount } from '@/shared/lib/amount-utils'

export interface VerificationResult {
  verified: boolean
  actualAmount: bigint
  expectedAmount: bigint
  error?: string
}

const transferEvent = {
  type: 'event',
  name: 'Transfer',
  inputs: [
    { name: 'from', type: 'address', indexed: true },
    { name: 'to', type: 'address', indexed: true },
    { name: 'value', type: 'uint256', indexed: false },
  ],
} as const

interface NativeTx {
  value: bigint
  to?: string | undefined
  status?: 'success' | 'reverted' | undefined
}

interface Erc20Receipt {
  status?: 'success' | 'reverted' | undefined
  logs: Array<{
    address: `0x${string}`
    topics: [`0x${string}`, ...`0x${string}`[]]
    data: `0x${string}`
  }>
}

export function verifyNativeReceipt(
  tx: NativeTx,
  recipient: string,
  expectedTotal: bigint,
  decimals = 18,
  tokenSymbol = 'ETH',
): VerificationResult {
  const actualAmount = tx.value
  const expectedAmount = expectedTotal

  if (tx.status === 'reverted') {
    return {
      verified: false,
      actualAmount: 0n,
      expectedAmount,
      error: 'Transaction reverted on-chain',
    }
  }

  // W3-016: Verify recipient address
  if (!tx.to) {
    return { verified: false, actualAmount, expectedAmount, error: 'Transaction has no recipient' }
  }
  try {
    if (!isAddressEqual(tx.to as Address, recipient as Address)) {
      return { verified: false, actualAmount, expectedAmount, error: `Recipient mismatch: expected ${recipient}, got ${tx.to}` }
    }
  } catch {
    return { verified: false, actualAmount, expectedAmount, error: 'Invalid recipient address format' }
  }

  if (actualAmount === expectedAmount) {
    return { verified: true, actualAmount, expectedAmount }
  }

  return {
    verified: false,
    actualAmount,
    expectedAmount,
    error: `Amount mismatch: expected ${formatAmount(expectedAmount.toString(), decimals)} ${tokenSymbol}, got ${formatAmount(actualAmount.toString(), decimals)} ${tokenSymbol}`,
  }
}

export function verifyErc20Receipt(
  receipt: Erc20Receipt,
  tokenAddress: string,
  recipient: string,
  expectedTotal: bigint,
  decimals = 18,
  tokenSymbol = 'TOKEN',
): VerificationResult {
  const expectedAmount = expectedTotal

  if (receipt.status === 'reverted') {
    return {
      verified: false,
      actualAmount: 0n,
      expectedAmount,
      error: 'Transaction reverted on-chain',
    }
  }

  // W3-005: filter logs strictly by token contract address first
  const tokenLogs = receipt.logs.filter((log) => {
    try {
      return isAddressEqual(log.address as Address, tokenAddress as Address)
    } catch {
      return false
    }
  })

  // Batch payouts (Safe, Multisend) can pay one recipient several times in a single
  // transaction, so an exact match in any log wins over an earlier mismatch.
  let mismatch: bigint | undefined

  for (const log of tokenLogs) {
    try {
      const decoded = decodeEventLog({
        abi: [transferEvent],
        data: log.data,
        topics: log.topics,
      })

      if (decoded.eventName !== 'Transfer') continue

      const args = decoded.args as { from: Address; to: Address; value: bigint }

      if (!isAddressEqual(args.to, recipient as Address)) continue

      const actualAmount = args.value

      if (actualAmount === expectedAmount) {
        return { verified: true, actualAmount, expectedAmount }
      }

      mismatch ??= actualAmount
    } catch {
      continue
    }
  }

  if (mismatch !== undefined) {
    const expected = formatAmount(expectedAmount.toString(), decimals)
    const actual = formatAmount(mismatch.toString(), decimals)
    // W3-004: mention fee-on-transfer when actual < expected
    const hint = mismatch < expectedAmount ? '. This may be a fee-on-transfer token.' : ''
    return {
      verified: false,
      actualAmount: mismatch,
      expectedAmount,
      error: `Amount mismatch: expected ${expected} ${tokenSymbol}, got ${actual} ${tokenSymbol}${hint}`,
    }
  }

  return {
    verified: false,
    actualAmount: BigInt(0),
    expectedAmount,
    error: 'No matching Transfer log found for the given token and recipient',
  }
}
