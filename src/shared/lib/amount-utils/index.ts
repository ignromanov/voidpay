/**
 * Amount Utilities - BigInt-based calculations for crypto amounts
 *
 * All monetary values are stored as atomic units (strings) to avoid
 * floating-point precision issues. This module provides conversion
 * utilities between human-readable amounts and atomic units.
 *
 * Example (USDC with 6 decimals):
 * - Human: "150.50"
 * - Atomic: "150500000"
 */

import { parseUnits, formatUnits } from 'viem'

/**
 * Converts human-readable amount to atomic units string
 *
 * @param humanAmount - Human readable amount (e.g., "150.50")
 * @param decimals - Token decimals (e.g., 6 for USDC, 18 for ETH)
 * @returns Atomic units as string (e.g., "150500000")
 *
 * @example
 * parseAmount("150.50", 6)  // "150500000"
 * parseAmount("1.5", 18)    // "1500000000000000000"
 * parseAmount("", 6)        // "0"
 */
export function parseAmount(humanAmount: string, decimals: number): string {
  if (!humanAmount || humanAmount === '') {
    return '0'
  }

  // Remove leading/trailing whitespace
  const trimmed = humanAmount.trim()
  if (trimmed === '' || trimmed === '.') {
    return '0'
  }

  try {
    const atomic = parseUnits(trimmed, decimals)
    return atomic.toString()
  } catch (e) {
    console.warn('[parseAmount] Failed to parse amount:', { input: humanAmount, decimals, error: e instanceof Error ? e.message : String(e) })
    return '0'
  }
}

/**
 * Options for formatAmount
 */
export interface FormatAmountOptions {
  /** Display precision (default: 2) */
  displayDecimals?: number
  /** Use thousand separators for UI (default: true) */
  useGrouping?: boolean
}

/**
 * Converts atomic units to human-readable amount
 *
 * @param atomicAmount - Atomic units as string (e.g., "150500000")
 * @param tokenDecimals - Token decimals (e.g., 6 for USDC)
 * @param options - Formatting options (displayDecimals, useGrouping)
 * @returns Formatted human-readable string (e.g., "150.50")
 *
 * @example
 * formatAmount("150500000", 6)                          // "150.50"
 * formatAmount("150500000", 6, { displayDecimals: 6 })  // "150.500000"
 * formatAmount("1000000000", 6, { useGrouping: false }) // "1000.00" (for URLs)
 * formatAmount("1000000000", 6)                         // "1,000.00" (for UI)
 */
export function formatAmount(
  atomicAmount: string,
  tokenDecimals: number,
  options: FormatAmountOptions | number = {}
): string {
  const opts: FormatAmountOptions =
    typeof options === 'number' ? { displayDecimals: options } : options

  const displayDecimals = opts.displayDecimals ?? 2
  const useGrouping = opts.useGrouping ?? true

  if (!atomicAmount || atomicAmount === '' || atomicAmount === '0') {
    return '0.00'
  }

  try {
    const human = formatUnits(BigInt(atomicAmount), tokenDecimals)

    // String-based formatting to preserve ALL significant digits
    const [intPart = '0', fracPart = ''] = human.split('.')

    // Count how many decimal places actually carry significant value
    const significantDecimals = fracPart.length > 0
      ? fracPart.split('').reduce((last, ch, i) => ch !== '0' ? i + 1 : last, 0)
      : 0
    const effectiveDecimals = Math.max(displayDecimals, significantDecimals)
    const finalDecimals = Math.min(effectiveDecimals, tokenDecimals)

    // Pad or trim fractional part to finalDecimals
    const adjustedFrac = fracPart.padEnd(finalDecimals, '0').slice(0, finalDecimals)

    // Add thousand separators to integer part
    const formattedInt = useGrouping
      ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      : intPart

    return adjustedFrac.length > 0
      ? `${formattedInt}.${adjustedFrac}`
      : formattedInt
  } catch (error) {
    console.error('[formatAmount] Failed to format amount:', {
      atomicAmount,
      tokenDecimals,
      error: error instanceof Error ? error.message : String(error),
    })
    return '—'
  }
}

/**
 * Result of BigInt total calculation
 */
export interface BigIntTotals {
  /** Subtotal before tax/discount (atomic units) */
  subtotal: string
  /** Tax amount (atomic units) */
  taxAmount: string
  /** Discount amount (atomic units) */
  discountAmount: string
  /** Final total (atomic units) */
  total: string
  /** Raw BigInt values for further calculations */
  raw: {
    subtotal: bigint
    taxAmount: bigint
    discountAmount: bigint
    total: bigint
  }
}

/**
 * Line item for calculation (rate in atomic units)
 */
export interface LineItemForCalc {
  quantity: number
  rate: string // Atomic units
}

/**
 * Options for total calculation
 */
export interface CalcOptions {
  /** Tax percentage as string (e.g., "10" for 10%) */
  tax?: string | undefined
  /** Discount percentage as string (e.g., "5" for 5%) */
  discount?: string | undefined
  /** Token decimals (only the legacy formula scales by them) */
  decimals: number
  /**
   * Reproduce the float-based formula used before #441. Only for links issued back then:
   * their total is baked into the URL, and the breakdown has to add up to it.
   */
  legacy?: boolean | undefined
}

/** Quantities are encoded in the URL with at most 9 decimals (see writeQuantity) */
const QUANTITY_DECIMALS = 9
const QUANTITY_SCALE = 10n ** BigInt(QUANTITY_DECIMALS)

const PERCENT_DECIMALS = 4
/** 100% expressed in parsePercent units */
const PERCENT_BASE = 100n * 10n ** BigInt(PERCENT_DECIMALS)
const PERCENT_REGEX = /^(?:\d+(?:\.\d{1,4})?|\.\d{1,4})%?$/

/** Exact quantity as an integer scaled by QUANTITY_SCALE */
function scaleQuantity(quantity: number): bigint {
  const text = String(quantity)
  // Exponent form ("1e-7", "1e+21") is not accepted by parseUnits
  const decimal = text.includes('e')
    ? Math.abs(quantity) < 1
      ? quantity.toFixed(QUANTITY_DECIMALS)
      : BigInt(quantity).toString()
    : text
  return parseUnits(decimal, QUANTITY_DECIMALS)
}

/** Parses "8.875" or "8.875%" into an exact integer; undefined when it is not a plain percentage */
function parsePercent(value: string): bigint | undefined {
  const trimmed = value.trim()
  if (!PERCENT_REGEX.test(trimmed)) return undefined
  return parseUnits(trimmed.replace('%', ''), PERCENT_DECIMALS)
}

/** Whether a tax/discount string is a plain percentage from 0 to 100, with up to 4 decimals */
export function isValidPercent(value: string): boolean {
  const percent = parsePercent(value)
  return percent !== undefined && percent <= PERCENT_BASE
}

/** Percentage of an amount, rounded down to atomic units */
function percentOf(amount: bigint, percent: string | undefined, legacy: boolean): bigint {
  if (!percent) return 0n
  if (legacy) {
    const value = parseFloat(percent)
    return value > 0 ? (amount * BigInt(Math.round(value * 100))) / 10000n : 0n
  }
  return (amount * (parsePercent(percent) ?? 0n)) / PERCENT_BASE
}

/**
 * Line total in atomic units: quantity × rate, rounded down.
 *
 * @throws if rate is not an integer string or quantity is not finite
 */
export function calculateLineTotalBigInt(
  { quantity, rate }: LineItemForCalc,
  { decimals, legacy = false }: Pick<CalcOptions, 'decimals' | 'legacy'>
): bigint {
  const atomicRate = BigInt(rate || '0')
  if (legacy) {
    const scale = 10n ** BigInt(decimals)
    return (BigInt(Math.round(quantity * Number(scale))) * atomicRate) / scale
  }
  return (scaleQuantity(quantity) * atomicRate) / QUANTITY_SCALE
}

/**
 * Calculates invoice totals using BigInt arithmetic
 *
 * Quantity and percentages are read from their decimal notation, never multiplied as floats.
 *
 * @param items - Line items with rate in atomic units
 * @param options - Tax, discount, and decimals configuration
 * @returns Calculated totals in atomic units
 *
 * @example
 * const totals = calculateTotalsBigInt(
 *   [{ quantity: 2, rate: "150000000" }],  // 2 × $150.00
 *   { tax: "10", discount: "5", decimals: 6 }
 * )
 * // subtotal: "300000000" ($300.00)
 * // taxAmount: "30000000" ($30.00)
 * // discountAmount: "15000000" ($15.00)
 * // total: "315000000" ($315.00)
 */
export function calculateTotalsBigInt(
  items: LineItemForCalc[],
  options: CalcOptions
): BigIntTotals {
  const { decimals, tax, discount, legacy = false } = options
  const ZERO = 0n

  let subtotal = ZERO
  for (const item of items) {
    try {
      subtotal += calculateLineTotalBigInt(item, { decimals, legacy })
    } catch {
      console.warn('[calculateTotalsBigInt] Skipping invalid item:', item)
    }
  }

  const taxAmount = percentOf(subtotal, tax, legacy)
  const discountAmount = percentOf(subtotal, discount, legacy)

  // Final total (clamped to zero — discount cannot exceed subtotal+tax)
  const rawTotal = subtotal + taxAmount - discountAmount
  const total = rawTotal < ZERO ? ZERO : rawTotal

  return {
    subtotal: subtotal.toString(),
    taxAmount: taxAmount.toString(),
    discountAmount: discountAmount.toString(),
    total: total.toString(),
    raw: {
      subtotal,
      taxAmount,
      discountAmount,
      total,
    },
  }
}

/**
 * Whether an issued invoice carries a total from the pre-#441 float formula.
 *
 * The payable amount always comes from `total`. This only tells display code which formula
 * reproduces it, so an old link keeps showing the same line items, subtotal and tax.
 */
export function usesLegacyAmounts(
  items: LineItemForCalc[],
  options: Omit<CalcOptions, 'legacy'>,
  issued: { total?: string | undefined; magicDust?: string | undefined }
): boolean {
  if (!issued.total) return false
  try {
    const expected = BigInt(issued.total) - BigInt(issued.magicDust || '0')
    if (calculateTotalsBigInt(items, options).raw.total === expected) return false
    return calculateTotalsBigInt(items, { ...options, legacy: true }).raw.total === expected
  } catch {
    return false
  }
}

/**
 * Generates a random Magic Dust amount (1-999 atomic units)
 *
 * Magic Dust is a small random amount added to invoices for
 * unique payment identification without backend.
 *
 * @returns Random number between 1 and 999
 */
export function generateMagicDust(): number {
  const arr = new Uint16Array(1)
  crypto.getRandomValues(arr)
  const value = arr[0]
  if (value === undefined) {
    throw new Error('Failed to generate random value')
  }
  return (value % 999) + 1
}

/**
 * Adds Magic Dust to a total
 *
 * @param total - Current total in atomic units
 * @param magicDust - Magic Dust amount (1-999)
 * @returns New total with Magic Dust added
 */
export function addMagicDust(total: string, magicDust: number): string {
  if (!Number.isInteger(magicDust) || magicDust < 1 || magicDust > 1000) {
    throw new RangeError(
      `[addMagicDust] magicDust must be integer 1-1000, got ${magicDust}`
    )
  }
  try {
    const totalBigInt = BigInt(total || '0')
    const dustBigInt = BigInt(magicDust)
    return (totalBigInt + dustBigInt).toString()
  } catch (error) {
    throw new Error(
      `[addMagicDust] Failed to convert total "${total}" to BigInt: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}
