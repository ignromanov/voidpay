import type { Invoice } from '@/entities/invoice'
import { invoiceSchema } from '@/entities/invoice'
import type { TlvRecord } from '@/shared/lib/tlv-codec'
import {
  readTlv,
  validateCanonical,
  decodeBase64url,
  readVarInt,
  readMantissa,
  readQuantity,
  groupedInflate,
  isRequired,
} from '@/shared/lib/tlv-codec'
import {
  TlvType,
  decodeCurrency,
  decodeTokenAddress,
  COMPRESSED_TEXT_WHITELIST,
} from './tlv-map'
import { validateSecurity, deriveMagicDust } from './security'
import { decodeChainId } from './chain-dict'
import { reverseDict } from './app-dict'
import { decodeUtf8 } from './utf8'
import type { Address } from 'viem'

/** Pre-computed set of known TLV types (hoisted to avoid per-decode allocation) */
const KNOWN_TLV_TYPES = new Set<number>(Object.values(TlvType))

/** The value of a fixed-size field; any other size means a damaged or forged link */
function exactValue(record: TlvRecord, size: number, name: string): Uint8Array {
  assertConsumed(size, record.value, name)
  return record.value
}

function assertConsumed(consumed: number, value: Uint8Array, name: string): void {
  if (consumed !== value.length) {
    throw new Error(`Invalid ${name} length: ${value.length} bytes, expected ${consumed}`)
  }
}

/** Decode 20 raw bytes to 0x-prefixed hex address */
function bytesToAddress(bytes: Uint8Array): string {
  let hex = '0x'
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
  }
  return hex
}

/** Find a record by type, return undefined if not found */
function findRecord(records: TlvRecord[], type: number): TlvRecord | undefined {
  return records.find((r) => r.type === type)
}

/** Find a record by type, throw if not found */
function requireRecord(records: TlvRecord[], type: number, name: string): TlvRecord {
  const record = findRecord(records, type)
  if (!record) {
    throw new Error(`Missing required TLV type ${type} (${name})`)
  }
  return record
}

const MAX_ITEMS = 50 // hardening limit (schema may be stricter)

/** Unpack line items from Type 14 binary format */
function unpackItems(data: Uint8Array): Invoice['items'] {
  let offset = 0
  const countResult = readVarInt(data, offset)
  const count = countResult.value
  offset += countResult.bytesRead

  if (count > MAX_ITEMS) {
    throw new Error(`Item count ${count} exceeds max ${MAX_ITEMS}`)
  }

  const items: Invoice['items'] = []
  for (let i = 0; i < count; i++) {
    // description
    const descLenResult = readVarInt(data, offset)
    offset += descLenResult.bytesRead
    if (offset + descLenResult.value > data.length) {
      throw new Error(`Truncated description of item ${i}`)
    }
    const descBytes = data.slice(offset, offset + descLenResult.value)
    offset += descLenResult.value
    const description = decodeUtf8(reverseDict(descBytes))

    // quantity: scale + varint
    const qtyResult = readQuantity(data, offset)
    const quantity = qtyResult.value
    offset += qtyResult.bytesRead

    // rate: mantissa + trailing zeros
    const rateResult = readMantissa(data, offset)
    const rate = rateResult.value.toString()
    offset += rateResult.bytesRead

    items.push({ description, quantity, rate })
  }
  assertConsumed(offset, data, 'items')
  return items
}

/**
 * Decodes a TLV v1 compressed string into an invoice object.
 * Validates canonical ordering, security constraints, and schema.
 *
 * @param compressed The Base64url-encoded string from the URL hash fragment (no prefix)
 * @returns The decoded invoice object
 * @throws Error if decoding fails, security validation fails, or schema invalid
 */
export async function decodeInvoice(compressed: string): Promise<Invoice> {
  if (!compressed) {
    throw new Error('Empty invoice data')
  }

  try {
    // 1. Base64url → binary (no mix prefix to strip)
    const bytes = decodeBase64url(compressed)

    // 2. Parse TLV structure
    const { records } = await readTlv(bytes)

    // 3. Validate canonical ordering (ascending by type, no duplicates)
    validateCanonical(records)

    // 4. Security validation (salt, domain separator)
    validateSecurity(records)

    // 5. Handle compressed text block (Type 253)
    let allRecords = [...records]
    const compressedRecord = findRecord(allRecords, TlvType.COMPRESSED_TEXT)
    if (compressedRecord) {
      const inflatedFields = await groupedInflate(compressedRecord.value)
      // Validate whitelist — reject spoofed type_ids
      for (const field of inflatedFields) {
        if (!COMPRESSED_TEXT_WHITELIST.has(field.typeId)) {
          throw new Error(
            `Type spoofing: type_id ${field.typeId} not allowed in compressed block`
          )
        }
      }
      // Merge inflated fields as TLV records, remove Type 253
      allRecords = allRecords.filter((r) => r.type !== TlvType.COMPRESSED_TEXT)
      const existingTypes = new Set(allRecords.map((r) => r.type))
      for (const field of inflatedFields) {
        if (existingTypes.has(field.typeId)) {
          throw new Error(`Duplicate type after decompression: ${field.typeId}`)
        }
        existingTypes.add(field.typeId)
        allRecords.push({ type: field.typeId, value: field.value })
      }
    }

    // 6. Check for unknown required (even) types
    for (const record of allRecords) {
      if (isRequired(record.type) && !KNOWN_TLV_TYPES.has(record.type)) {
        throw new Error(`Unknown required TLV type: ${record.type}`)
      }
    }

    // 7. Extract required fields
    const chainIdRecord = requireRecord(allRecords, TlvType.CHAIN_ID, 'chainId')
    const issuedAtRecord = requireRecord(allRecords, TlvType.ISSUED_AT, 'issuedAt')
    const dueAtRecord = requireRecord(allRecords, TlvType.DUE_AT, 'dueAt')
    const decimalsRecord = requireRecord(allRecords, TlvType.DECIMALS, 'decimals')
    const fromWalletRecord = requireRecord(allRecords, TlvType.FROM_WALLET, 'fromWallet')
    const currencyRecord = requireRecord(allRecords, TlvType.CURRENCY, 'currency')
    const itemsRecord = requireRecord(allRecords, TlvType.ITEMS, 'items')
    const invoiceIdRecord = requireRecord(allRecords, TlvType.INVOICE_ID, 'invoiceId')
    const fromNameRecord = requireRecord(allRecords, TlvType.FROM_NAME, 'fromName')
    const clientNameRecord = requireRecord(allRecords, TlvType.CLIENT_NAME, 'clientName')
    const saltRecord = requireRecord(allRecords, TlvType.SALT, 'salt')
    const totalRecord = requireRecord(allRecords, TlvType.TOTAL, 'total')

    // 8. Decode required fields

    // chainId: dict code for known chains, raw varint for unknown
    const chainIdResult = decodeChainId(chainIdRecord.value, 0)
    assertConsumed(chainIdResult.bytesRead, chainIdRecord.value, 'chainId')
    const networkId = chainIdResult.chainId

    const issuedAtBytes = exactValue(issuedAtRecord, 4, 'issuedAt')
    const issuedAt =
      ((issuedAtBytes[0]! << 24) |
        (issuedAtBytes[1]! << 16) |
        (issuedAtBytes[2]! << 8) |
        issuedAtBytes[3]!) >>> 0

    // dueAt: delta from issuedAt (varint)
    const dueDeltaResult = readVarInt(dueAtRecord.value, 0)
    assertConsumed(dueDeltaResult.bytesRead, dueAtRecord.value, 'dueAt')
    const dueAt = issuedAt + dueDeltaResult.value

    const decimals = exactValue(decimalsRecord, 1, 'decimals')[0]!

    const fromWalletAddress = bytesToAddress(exactValue(fromWalletRecord, 20, 'fromWallet'))

    // Currency: prefix 0x00=dict, 0x01=raw
    let currency: string
    if (currencyRecord.value[0] === 0x00) {
      if (currencyRecord.value.length !== 2) {
        throw new Error('Invalid currency dictionary record length')
      }
      const code = currencyRecord.value[1]!
      const decodedCurrency = decodeCurrency(code)
      if (!decodedCurrency) {
        throw new Error(`Unknown currency dictionary code: ${code}`)
      }
      currency = decodedCurrency
    } else if (currencyRecord.value[0] === 0x01) {
      if (currencyRecord.value.length < 2) {
        throw new Error('Empty raw currency symbol')
      }
      currency = decodeUtf8(currencyRecord.value.slice(1))
    } else {
      throw new Error(`Invalid currency prefix byte: 0x${currencyRecord.value[0]?.toString(16)}`)
    }

    const items = unpackItems(itemsRecord.value)
    const invoiceId = decodeUtf8(invoiceIdRecord.value)

    // Text fields: reverse app-level dictionary substitution
    const fromName = decodeUtf8(reverseDict(fromNameRecord.value))
    const clientName = decodeUtf8(reverseDict(clientNameRecord.value))

    // Total: read as-is — it IS the final payment amount (may include magicDust)
    const totalResult = readMantissa(totalRecord.value, 0)
    assertConsumed(totalResult.bytesRead, totalRecord.value, 'total')
    const totalAtomic = totalResult.value
    const total = totalAtomic.toString()

    // Derive possibleDust from salt and check if dust was actually applied.
    //
    // Replicates calculateTotalsBigInt (amount-utils) formula exactly:
    //   subtotal = Σ(qtyScaled * rate / scale)
    //   taxAmount = subtotal * round(taxPct * 100) / 10000
    //   discountAmount = subtotal * round(discPct * 100) / 10000
    //   expectedTotal = subtotal + taxAmount - discountAmount
    //   dust = totalAtomic - expectedTotal
    //
    // PRECISION NOTE: Uses the same float-to-BigInt conversion as the encoder:
    // BigInt(Math.round(qty * Number(scale))). Both sides share this formula.
    const possibleDustRaw = deriveMagicDust(saltRecord.value)
    const possibleDustAtomic = BigInt(possibleDustRaw)
    const scale = BigInt(10 ** decimals)
    const HUNDRED_SQUARED = 10000n
    const itemsSubtotal = items.reduce((acc, item) => {
      const rate = BigInt(item.rate || '0')
      const qtyScaled = BigInt(Math.round(item.quantity * Number(scale)))
      return acc + (qtyScaled * rate) / scale
    }, 0n)

    // Read tax/discount early (also decoded below for the invoice object)
    const taxRecordEarly = findRecord(allRecords, TlvType.TAX)
    const discountRecordEarly = findRecord(allRecords, TlvType.DISCOUNT)
    const taxPct = taxRecordEarly ? parseFloat(decodeUtf8(taxRecordEarly.value)) : 0
    const discPct = discountRecordEarly ? parseFloat(decodeUtf8(discountRecordEarly.value)) : 0

    let expectedTotal = itemsSubtotal
    if (taxPct > 0) {
      expectedTotal += (itemsSubtotal * BigInt(Math.round(taxPct * 100))) / HUNDRED_SQUARED
    }
    if (discPct > 0) {
      expectedTotal -= (itemsSubtotal * BigInt(Math.round(discPct * 100))) / HUNDRED_SQUARED
    }
    if (expectedTotal < 0n) expectedTotal = 0n

    const diff = totalAtomic - expectedTotal
    const magicDust = diff === possibleDustAtomic ? possibleDustAtomic.toString() : undefined

    // 9. Decode optional fields
    const tokenAddressRecord = findRecord(allRecords, TlvType.TOKEN_ADDRESS)
    let tokenAddress: string | undefined
    if (tokenAddressRecord) {
      if (tokenAddressRecord.value[0] === 0x00) {
        if (tokenAddressRecord.value.length !== 2) {
          throw new Error('Invalid token dictionary record length')
        }
        const code = tokenAddressRecord.value[1]!
        const entry = decodeTokenAddress(code)
        if (!entry) {
          throw new Error(`Unknown token dictionary code: ${code}`)
        }
        if (entry.decimals !== decimals) {
          throw new Error(
            `Token decimals mismatch: dictionary expects ${entry.decimals}, record has ${decimals}`,
          )
        }
        tokenAddress = entry.address
      } else if (tokenAddressRecord.value[0] === 0x01) {
        if (tokenAddressRecord.value.length !== 21) {
          throw new Error(`Invalid raw token address length: ${tokenAddressRecord.value.length}`)
        }
        tokenAddress = bytesToAddress(tokenAddressRecord.value.slice(1))
      } else {
        throw new Error(
          `Invalid token address prefix byte: 0x${tokenAddressRecord.value[0]?.toString(16)}`,
        )
      }
    }

    const clientWalletRecord = findRecord(allRecords, TlvType.CLIENT_WALLET)
    const clientWalletAddress = clientWalletRecord
      ? bytesToAddress(exactValue(clientWalletRecord, 20, 'clientWallet'))
      : undefined

    const notesRecord = findRecord(allRecords, TlvType.NOTES)
    const notes = notesRecord ? decodeUtf8(reverseDict(notesRecord.value)) : undefined

    const fromEmailRecord = findRecord(allRecords, TlvType.FROM_EMAIL)
    const fromEmail = fromEmailRecord ? decodeUtf8(reverseDict(fromEmailRecord.value)) : undefined

    const fromPhoneRecord = findRecord(allRecords, TlvType.FROM_PHONE)
    const fromPhone = fromPhoneRecord ? decodeUtf8(reverseDict(fromPhoneRecord.value)) : undefined

    const fromAddressRecord = findRecord(allRecords, TlvType.FROM_ADDRESS)
    const fromPhysicalAddress = fromAddressRecord ? decodeUtf8(reverseDict(fromAddressRecord.value)) : undefined

    const fromTaxIdRecord = findRecord(allRecords, TlvType.FROM_TAX_ID)
    const fromTaxId = fromTaxIdRecord ? decodeUtf8(reverseDict(fromTaxIdRecord.value)) : undefined

    const clientEmailRecord = findRecord(allRecords, TlvType.CLIENT_EMAIL)
    const clientEmail = clientEmailRecord ? decodeUtf8(reverseDict(clientEmailRecord.value)) : undefined

    const clientPhoneRecord = findRecord(allRecords, TlvType.CLIENT_PHONE)
    const clientPhone = clientPhoneRecord ? decodeUtf8(reverseDict(clientPhoneRecord.value)) : undefined

    const clientAddressRecord = findRecord(allRecords, TlvType.CLIENT_ADDRESS)
    const clientPhysicalAddress = clientAddressRecord
      ? decodeUtf8(reverseDict(clientAddressRecord.value))
      : undefined

    const clientTaxIdRecord = findRecord(allRecords, TlvType.CLIENT_TAX_ID)
    const clientTaxId = clientTaxIdRecord ? decodeUtf8(reverseDict(clientTaxIdRecord.value)) : undefined

    const taxRecord = findRecord(allRecords, TlvType.TAX)
    const tax = taxRecord ? decodeUtf8(taxRecord.value) : undefined

    const discountRecord = findRecord(allRecords, TlvType.DISCOUNT)
    const discount = discountRecord ? decodeUtf8(discountRecord.value) : undefined

    // 10. Construct invoice
    const invoice: Invoice = {
      invoiceId,
      issuedAt,
      dueAt,
      networkId,
      currency,
      decimals,
      from: {
        name: fromName,
        walletAddress: fromWalletAddress as Address,
        ...(fromEmail && { email: fromEmail }),
        ...(fromPhysicalAddress && { physicalAddress: fromPhysicalAddress }),
        ...(fromPhone && { phone: fromPhone }),
        ...(fromTaxId && { taxId: fromTaxId }),
      },
      client: {
        name: clientName,
        ...(clientWalletAddress && { walletAddress: clientWalletAddress as Address }),
        ...(clientEmail && { email: clientEmail }),
        ...(clientPhysicalAddress && { physicalAddress: clientPhysicalAddress }),
        ...(clientPhone && { phone: clientPhone }),
        ...(clientTaxId && { taxId: clientTaxId }),
      },
      items,
      ...(tokenAddress && { tokenAddress: tokenAddress as Address }),
      ...(notes && { notes }),
      ...(tax && { tax }),
      ...(discount && { discount }),
      total,
      ...(magicDust !== undefined && { magicDust }),
    }

    // 11. Validate against schema
    return validateInvoice(invoice)
  } catch (error) {
    if (error instanceof Error) {
      throw error
    }
    throw new Error('Failed to decode invoice data')
  }
}

/**
 * Validates decoded invoice against schema.
 */
function validateInvoice(data: unknown): Invoice {
  const result = invoiceSchema.safeParse(data)

  if (!result.success) {
    const errors = result.error.issues
      .map((e) => `${e.path.join('.')}: ${e.message}`)
      .join(', ')
    throw new Error(`Invalid invoice data: ${errors}`)
  }

  return result.data
}
