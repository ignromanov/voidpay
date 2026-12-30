/**
 * Invoice Validation for URL Generation
 *
 * Validates invoice data before generating shareable URLs.
 * Checks required fields and estimates URL size.
 */

import { isValidAddress } from '@/shared/lib/validation'
import { isValidPercent } from '@/shared/lib/amount-utils'
import { FIELD_LIMITS } from '@/shared/lib/invoice-types'
import type { PartialInvoice, LineItem } from '@/shared/lib/invoice-types'
import { readQuantity, writeQuantity } from '@/shared/lib/tlv-codec'
import type { ValidationResult, ValidationError } from './types'

/** URL size limit in bytes */
const URL_SIZE_LIMIT = 2000

/** Warning threshold for URL size (90% of limit) */
const URL_SIZE_WARNING_THRESHOLD = 1800

/**
 * Whether the URL can carry this quantity unchanged. The codec keeps 9 decimals in a
 * 32-bit integer, so e.g. 4.333333333 wraps around and the payer would see another number.
 */
function survivesEncoding(quantity: number): boolean {
  const buf: number[] = []
  writeQuantity(buf, quantity)
  try {
    return readQuantity(new Uint8Array(buf), 0).value === quantity
  } catch {
    return false
  }
}

/**
 * Validate invoice data before URL generation
 *
 * Checks all required fields and estimates the resulting URL size.
 * Returns validation result with errors and size estimation.
 *
 * @param draft - Partial invoice data from form
 * @param lineItems - Line items with tempId for form tracking
 * @returns ValidationResult with isValid, errors, and size estimation
 */
export function validateInvoiceForGeneration(
  draft: PartialInvoice,
  lineItems: LineItem[]
): ValidationResult {
  const errors: ValidationError[] = []

  // Required field validations
  if (!draft.invoiceId?.trim()) {
    errors.push({
      field: 'invoiceId',
      message: 'Invoice number is required',
    })
  }

  // From (sender) validations
  if (!draft.from?.name?.trim()) {
    errors.push({
      field: 'from.name',
      message: 'Sender name is required',
    })
  }

  if (!draft.from?.walletAddress?.trim() || !isValidAddress(draft.from.walletAddress)) {
    errors.push({
      field: 'from.walletAddress',
      message: 'Valid sender wallet address required',
    })
  }

  // Client validations
  if (!draft.client?.name?.trim()) {
    errors.push({
      field: 'client.name',
      message: 'Client name is required',
    })
  }

  // Line items validations
  if (!lineItems || lineItems.length === 0) {
    errors.push({
      field: 'items',
      message: 'At least one line item is required',
    })
  } else {
    lineItems.forEach((item, index) => {
      if (!item.description?.trim()) {
        errors.push({
          field: `items[${index}].description`,
          message: 'Item description is required',
        })
      }

      if (!(item.quantity > 0)) {
        errors.push({
          field: `items[${index}].quantity`,
          message: 'Item quantity must be greater than 0',
        })
      } else if (!survivesEncoding(item.quantity)) {
        errors.push({
          field: `items[${index}].quantity`,
          message: 'Item quantity has too many digits',
        })
      }

      // Rate must be positive (stored as bigint string in atomic units)
      let rate: bigint
      try {
        rate = BigInt(item.rate || '0')
      } catch {
        errors.push({
          field: `items[${index}].rate`,
          message: 'Item rate is not a valid number',
        })
        return
      }
      if (rate <= BigInt(0)) {
        errors.push({
          field: `items[${index}].rate`,
          message: 'Item rate must be greater than 0',
        })
      }
    })
  }

  // Network and token validations
  if (draft.networkId === undefined || draft.networkId === null) {
    errors.push({
      field: 'networkId',
      message: 'Network must be selected',
    })
  }

  if (!draft.currency?.trim()) {
    errors.push({
      field: 'currency',
      message: 'Token must be selected',
    })
  } else if (draft.currency.length > FIELD_LIMITS.currency) {
    errors.push({
      field: 'currency',
      message: `Token symbol is longer than ${FIELD_LIMITS.currency} characters`,
    })
  }

  if (draft.decimals === undefined || draft.decimals === null) {
    errors.push({
      field: 'decimals',
      message: 'Token decimals required',
    })
  } else if (
    !Number.isInteger(draft.decimals) ||
    draft.decimals < 0 ||
    draft.decimals > FIELD_LIMITS.maxDecimals
  ) {
    errors.push({
      field: 'decimals',
      message: `Token decimals must be between 0 and ${FIELD_LIMITS.maxDecimals}`,
    })
  }

  if (draft.tax && !isValidPercent(draft.tax)) {
    errors.push({ field: 'tax', message: 'Tax must be 0-100%, up to 4 decimals' })
  }

  if (draft.discount && !isValidPercent(draft.discount)) {
    errors.push({ field: 'discount', message: 'Discount must be 0-100%, up to 4 decimals' })
  }

  if (draft.issuedAt && draft.dueAt && draft.dueAt < draft.issuedAt) {
    errors.push({ field: 'dueAt', message: 'Due date must be on or after issue date' })
  }

  // Estimate URL size
  const estimatedSize = estimateUrlSize(draft, lineItems)

  // Size warning (but not error - actual check happens during generation)
  const result: ValidationResult = {
    isValid: errors.length === 0,
    errors,
    estimatedSize,
  }

  if (estimatedSize > URL_SIZE_WARNING_THRESHOLD && estimatedSize <= URL_SIZE_LIMIT) {
    result.sizeWarning = `URL size (${estimatedSize} bytes) is approaching the ${URL_SIZE_LIMIT} byte limit. Consider reducing notes or line items.`
  }

  return result
}

/**
 * Estimate the URL size for an invoice
 *
 * Uses a simplified calculation based on field lengths.
 * Actual URL size depends on compression, but this gives a reasonable estimate.
 */
function estimateUrlSize(draft: PartialInvoice, lineItems: LineItem[]): number {
  // Base URL: https://voidpay.xyz/pay#
  let size = 25

  // Estimate compressed size (roughly 60-70% of raw JSON)
  const jsonSize = JSON.stringify({
    ...draft,
    items: lineItems.map(({ id: _id, ...item }) => item),
  }).length

  // Binary encoding + Brotli + Base64url typically achieves ~60% of JSON size
  size += Math.ceil(jsonSize * 0.6)

  return size
}
