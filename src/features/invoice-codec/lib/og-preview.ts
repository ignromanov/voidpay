import type { Invoice } from '@/entities/invoice'
import { NETWORK_CODES, NETWORK_CODES_REVERSE, type NetworkId } from '@/entities/network'
import { calculateTotalsBigInt, formatAmount } from '@/shared/lib/amount-utils'
import { FIELD_LIMITS } from '@/shared/lib/invoice-types'

/**
 * OG Preview data structure for social sharing.
 * Contains minimal, non-sensitive invoice metadata.
 */
export interface OGPreviewData {
  /** Invoice ID (sanitized, up to 20 chars) */
  id: string
  /** Total amount (formatted with 2 decimal places) */
  amount: string
  /** Currency symbol */
  currency: string
  /** Network short code (eth, arb, op, poly) */
  network: string
  /** Sender name (optional, max 40 chars) */
  from?: string
  /** Recipient name (optional, max 40 chars) */
  to?: string
  /** Due date in MMDD format (optional) */
  due?: string
}

/**
 * Encodes minimal invoice metadata for OG preview.
 * Format: id_amount_currency_network[_from][_due]
 *
 * @param invoice The full invoice data
 * @returns URL-safe string for og query parameter
 *
 * @example
 * ```ts
 * encodeOGPreview(invoice)
 * // => "a1b2c3d4_1250.00_USDC_arb_Acme_1231"
 * ```
 */
export function encodeOGPreview(invoice: Invoice): string {
  const parts: string[] = []

  // 1. Sanitize invoice ID: preserve readability, protect _ field separator
  const shortId = invoice.invoiceId
    .replace(/_/g, '-')
    .replace(/[^a-zA-Z0-9.-]/g, '')
    .slice(0, 20)
  parts.push(shortId)

  // 2. Calculate total amount from line items
  const total = calculateTotal(invoice)
  parts.push(total)

  // 3. Currency symbol
  parts.push(invoice.currency)

  // 4. Network short code
  const networkCode = NETWORK_CODES[invoice.networkId as NetworkId] ?? String(invoice.networkId)
  parts.push(networkCode)

  // 5. Sender name (optional, truncate to 40 chars, URL-safe)
  //    Spaces encoded as ~ (tilde) to preserve hyphens in names like "Smith-Johnson"
  if (invoice.from.name) {
    const safeName = sanitizeOGName(invoice.from.name)
    if (safeName) {
      parts.push(safeName)

      // 5b. Recipient name (optional, only if from was encoded)
      if (invoice.client.name) {
        const safeToName = sanitizeOGName(invoice.client.name)
        if (safeToName) {
          parts.push(safeToName)
        }
      }
    }
  }

  // 6. Due date in MMDD format (optional)
  if (invoice.dueAt) {
    const date = new Date(invoice.dueAt * 1000)
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    parts.push(`${mm}${dd}`)
  }

  return parts.join('_')
}

/** id 20, amount 40, currency 10, network 8, names 40 + 40, due 4, separators 6 */
const MAX_OG_LENGTH = 168
const MAX_OG_PARTS = 7

/**
 * What encodeOGPreview can produce. ?og= is public input that ends up in a rendered image
 * and in page metadata, so anything else is refused.
 */
const OG_FIELD_PATTERNS = {
  id: /^[a-zA-Z0-9.-]{0,20}$/,
  amount: /^(?=.{1,40}$)\d+(\.\d+)?$/,
  // Letters, digits and currency signs of any script: USD₮0 is a real symbol
  currency: new RegExp(`^[\\p{L}\\p{N}\\p{Sc}.$+-]{1,${FIELD_LIMITS.currency}}$`, 'u'),
  name: /^[a-zA-Z0-9~-]{0,40}$/,
} as const

function isValidPreview(parts: string[]): boolean {
  const [id = '', amount = '', currency = '', network = '', ...extra] = parts
  return (
    OG_FIELD_PATTERNS.id.test(id) &&
    OG_FIELD_PATTERNS.amount.test(amount) &&
    OG_FIELD_PATTERNS.currency.test(currency) &&
    Object.hasOwn(NETWORK_CODES_REVERSE, network.toLowerCase()) &&
    extra.every((part) => OG_FIELD_PATTERNS.name.test(part)) &&
    // With three trailing parts the last one can only be the due date
    (extra.length < 3 || /^\d{4}$/.test(extra[2]!))
  )
}

/**
 * Decodes OG preview string back to preview data.
 *
 * @param ogString The og query parameter value (untrusted)
 * @returns Parsed preview data
 * @throws when the string is not something encodeOGPreview produces
 */
export function decodeOGPreview(ogString: string): OGPreviewData {
  if (ogString.length > MAX_OG_LENGTH) {
    throw new Error('Invalid OG preview format: too long')
  }

  const parts = ogString.split('_')

  if (parts.length < 4 || parts.length > MAX_OG_PARTS) {
    throw new Error('Invalid OG preview format: 4 to 7 parts required')
  }

  if (!isValidPreview(parts)) {
    throw new Error('Invalid OG preview format: unexpected field value')
  }

  const result: OGPreviewData = {
    id: parts[0] ?? '',
    amount: parts[1] ?? '0',
    currency: parts[2] ?? '',
    network: parts[3] ?? '',
  }

  // Parse optional trailing parts: [from[_to]][_due]
  // Due is always 4 digits (MMDD), distinguishable from name fields.
  const extra = parts.slice(4)

  if (extra.length === 1) {
    // 5 parts: if 4 digits → due, else → from
    if (/^\d{4}$/.test(extra[0]!)) {
      result.due = extra[0]!
    } else {
      result.from = restoreOGName(extra[0]!)
    }
  } else if (extra.length === 2) {
    // 6 parts: if last is 4 digits → from + due, else → from + to
    if (/^\d{4}$/.test(extra[1]!)) {
      result.from = restoreOGName(extra[0]!)
      result.due = extra[1]!
    } else {
      result.from = restoreOGName(extra[0]!)
      result.to = restoreOGName(extra[1]!)
    }
  } else if (extra.length >= 3) {
    // 7+ parts: from + to + due (last 4 digits)
    result.from = restoreOGName(extra[0]!)
    result.to = restoreOGName(extra[1]!)
    const lastPart = extra[extra.length - 1]
    if (lastPart && /^\d{4}$/.test(lastPart)) {
      result.due = lastPart
    }
  }

  return result
}

/**
 * Gets network chain ID from short code.
 */
export function getNetworkIdFromCode(code: string): number | undefined {
  const key = code.toLowerCase()
  return Object.hasOwn(NETWORK_CODES_REVERSE, key) ? NETWORK_CODES_REVERSE[key] : undefined
}

/**
 * Sanitize a name for OG URL encoding.
 * Spaces → ~ (tilde, URL-safe, preserves hyphens in names like "Smith-Johnson").
 * Only alphanumeric, hyphens, and tildes allowed.
 */
function sanitizeOGName(name: string): string {
  return name
    .slice(0, 40)
    .replace(/[\s_]+/g, '~')          // Spaces and underscores → ~ (both are word separators)
    .replace(/[^a-zA-Z0-9~-]/g, '')   // Allowlist: alphanumeric, ~, -
    .replace(/~+/g, '~')              // Collapse multiple tildes
    .replace(/^[~-]+|[~-]+$/g, '')    // Trim leading/trailing separators
}

/** Restore ~ back to spaces in decoded OG name */
function restoreOGName(encoded: string): string {
  return encoded.replace(/~/g, ' ')
}

/**
 * Calculates total invoice amount from line items using BigInt precision.
 * Returns formatted string with 2 decimal places.
 *
 * Rates are stored as atomic units (e.g., "150000000" = $150.00 for 6 decimals).
 * Uses BigInt arithmetic to avoid floating-point precision issues.
 */
function calculateTotal(invoice: Invoice): string {
  const decimals = invoice.decimals ?? 6

  // OG preview URLs should NOT use thousand separators (avoid URL parsing issues)
  const formatOpts = { useGrouping: false }

  // Use pre-calculated total if available, but subtract MagicDust
  // OG preview should show the "clean" amount the user set, not the MagicDust-enhanced one
  if (invoice.total) {
    if (invoice.magicDust && invoice.magicDust !== '0') {
      const subtotal = (BigInt(invoice.total) - BigInt(invoice.magicDust)).toString()
      return formatAmount(subtotal, decimals, formatOpts)
    }
    return formatAmount(invoice.total, decimals, formatOpts)
  }

  // Calculate using BigInt arithmetic
  const items = invoice.items.map((item) => ({
    quantity: typeof item.quantity === 'number' ? item.quantity : parseFloat(String(item.quantity)) || 0,
    rate: item.rate || '0',
  }))

  // Extract tax/discount percentages (strip % suffix if present)
  const tax = invoice.tax?.endsWith('%') ? invoice.tax.slice(0, -1) : invoice.tax
  const discount = invoice.discount?.endsWith('%') ? invoice.discount.slice(0, -1) : invoice.discount

  const result = calculateTotalsBigInt(items, { tax, discount, decimals })

  return formatAmount(result.total, decimals, formatOpts)
}

export type PreviewMismatchField = 'amount' | 'currency' | 'network' | 'sender'

/** Total calculation got more precise over time, so links issued earlier may differ in the last digits */
const AMOUNT_TOLERANCE = 0.001

function isSameAmount(a: string, b: string): boolean {
  const [x, y] = [Number(a), Number(b)]
  return Math.abs(x - y) <= Math.max(x, y) * AMOUNT_TOLERANCE
}

/**
 * Compare the public ?og= preview with the invoice from the #hash.
 *
 * Anyone can edit ?og= without touching the hash, so a chat could show a "10 USDC" card on a
 * link to a 10,000 USDC invoice. A preview that does not decode is never drawn as a card,
 * so there is nothing to compare.
 */
export function findPreviewMismatch(og: string, invoice: Invoice): PreviewMismatchField[] {
  let preview: OGPreviewData
  try {
    preview = decodeOGPreview(og)
  } catch {
    return []
  }

  const sender = sanitizeOGName(invoice.from.name)
  const checks: Record<PreviewMismatchField, boolean> = {
    amount: isSameAmount(preview.amount, calculateTotal(invoice)),
    currency: preview.currency === invoice.currency.replace(/_/g, '-'),
    network: getNetworkIdFromCode(preview.network) === invoice.networkId,
    // A card without a sender claims nothing
    sender: preview.from === undefined || preview.from === restoreOGName(sender),
  }
  return (Object.keys(checks) as PreviewMismatchField[]).filter((field) => !checks[field])
}
