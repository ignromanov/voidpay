/**
 * Varint Utilities
 *
 * Variable-length integer encoding for TLV codec.
 * Smaller numbers take fewer bytes (1-5 bytes for 32-bit, unlimited for BigInt).
 */

const UINT32_MAX = 0xffffffff
const UINT256_MAX = 2n ** 256n - 1n
const MAX_MANTISSA_ZEROS = 77 // 10^77 is the largest power of ten in a uint256

/**
 * Writes a uint32 varint (variable-length integer) to a number array buffer.
 * Throws outside the uint32 range: the bitwise steps below would wrap silently.
 */
export function writeVarInt(buffer: number[], value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
    throw new Error(`Varint value ${value} is not a uint32`)
  }
  while (value > 0x7F) {
    buffer.push((value & 0x7F) | 0x80)
    value >>>= 7
  }
  buffer.push(value & 0x7F)
}

/**
 * Reads a varint from a Uint8Array at the given offset.
 */
export function readVarInt(bytes: Uint8Array, offset: number): { value: number; bytesRead: number } {
  if (offset >= bytes.length) {
    throw new Error('Unexpected end of buffer reading varint')
  }
  const MAX_BYTES = 5 // max for uint32 (35 bits encoded)
  let value = 0
  let shift = 0
  let bytesRead = 0
  let terminated = false

  while (offset + bytesRead < bytes.length) {
    if (bytesRead >= MAX_BYTES) {
      throw new Error('Varint overflow: too many continuation bytes')
    }
    const byte = bytes[offset + bytesRead]!
    if (bytesRead === MAX_BYTES - 1 && (byte & 0x70) !== 0) {
      throw new Error('Varint overflow: value does not fit uint32')
    }
    bytesRead++
    value |= (byte & 0x7F) << shift
    if ((byte & 0x80) === 0) {
      terminated = true
      break
    }
    shift += 7
  }

  if (!terminated) {
    throw new Error('Truncated varint: continuation bit set at end of buffer')
  }

  return { value: value >>> 0, bytesRead }
}

/**
 * Writes a BigInt as a variable-length integer.
 *
 * Uses 7 bits data + 1 bit continuation per byte, same encoding as writeVarInt
 * but supports arbitrary precision.
 *
 * @example
 * const buffer: number[] = []
 * writeBigIntVarInt(buffer, 150000000n)  // $150.00 USDC in atomic units
 */
export function writeBigIntVarInt(buffer: number[], value: bigint): void {
  const ZERO = BigInt(0)
  const MASK_7BIT = BigInt(0x7F)
  const SEVEN = BigInt(7)

  if (value < ZERO) {
    throw new Error('writeBigIntVarInt: negative values not supported')
  }

  if (value === ZERO) {
    buffer.push(0)
    return
  }

  let remaining = value
  while (remaining > MASK_7BIT) {
    buffer.push(Number(remaining & MASK_7BIT) | 0x80)
    remaining = remaining >> SEVEN
  }
  buffer.push(Number(remaining & MASK_7BIT))
}

/**
 * Reads a BigInt varint from a Uint8Array at the given offset.
 *
 * @example
 * const bytes = new Uint8Array([128, 194, 215, 71])
 * const result = readBigIntVarInt(bytes, 0)
 * // result: { value: 150000000n, bytesRead: 4 }
 */
export function readBigIntVarInt(bytes: Uint8Array, offset: number): { value: bigint; bytesRead: number } {
  if (offset >= bytes.length) {
    throw new Error('Unexpected end of buffer reading BigInt varint')
  }
  const MAX_BYTES = 37 // ceil(256 / 7): enough for any uint256
  const ZERO = BigInt(0)
  const SEVEN = BigInt(7)

  let value = ZERO
  let shift = ZERO
  let bytesRead = 0
  let terminated = false

  while (offset + bytesRead < bytes.length) {
    if (bytesRead >= MAX_BYTES) {
      throw new Error('BigInt varint overflow: too many continuation bytes')
    }
    const byte = bytes[offset + bytesRead]!
    bytesRead++
    value = value | (BigInt(byte & 0x7F) << shift)
    if ((byte & 0x80) === 0) {
      terminated = true
      break
    }
    shift = shift + SEVEN
  }

  if (!terminated) {
    throw new Error('Truncated BigInt varint: continuation bit set at end of buffer')
  }
  if (value > UINT256_MAX) {
    throw new Error('BigInt varint overflow: value exceeds uint256')
  }

  return { value, bytesRead }
}

/**
 * Writes a BigInt amount as mantissa + trailing zero count.
 *
 * Format: [mantissa: BigInt varint][trailing_zero_count: uint8]
 * Saves bytes for amounts like 10^18 (1 ETH) or 10^8 (1 USDC).
 *
 * @example
 * const buf: number[] = []
 * writeMantissa(buf, 100000000n)  // $100 USDC → mantissa=1, zeros=8 → 2 bytes
 */
export function writeMantissa(buf: number[], value: bigint): void {
  if (value > UINT256_MAX) throw new Error('Amount exceeds uint256')
  if (value === 0n) {
    writeBigIntVarInt(buf, 0n)
    buf.push(0)
    return
  }
  let zeros = 0
  let mantissa = value
  while (mantissa > 0n && mantissa % 10n === 0n) {
    mantissa /= 10n
    zeros++
  }
  writeBigIntVarInt(buf, mantissa)
  buf.push(zeros)
}

/**
 * Reads a mantissa-encoded BigInt from a Uint8Array at the given offset.
 *
 * @returns mantissa, zeros, reconstructed value, and total bytes consumed
 */
export function readMantissa(
  bytes: Uint8Array,
  offset: number,
): { mantissa: bigint; zeros: number; value: bigint; bytesRead: number } {
  const { value: mantissa, bytesRead: mBytes } = readBigIntVarInt(bytes, offset)
  if (offset + mBytes >= bytes.length) {
    throw new Error('Truncated mantissa: missing trailing zero count byte')
  }
  const zeros = bytes[offset + mBytes]!
  if (zeros > MAX_MANTISSA_ZEROS) {
    throw new Error(`Mantissa trailing zeros ${zeros} exceeds maximum ${MAX_MANTISSA_ZEROS}`)
  }
  const value = mantissa * 10n ** BigInt(zeros)
  if (value > UINT256_MAX) throw new Error('Mantissa amount exceeds uint256')
  return { mantissa, zeros, value, bytesRead: mBytes + 1 }
}

/**
 * Writes a fractional quantity as [scale: uint8][scaled_value: varint].
 *
 * Finds minimum scale (0–9) such that qty * 10^scale is an integer.
 * The scaled value may pass uint32 (99999.12345 does), so it is written as a BigInt
 * varint. Values up to uint32 keep the bytes they always had.
 *
 * @example
 * const buf: number[] = []
 * writeQuantity(buf, 1.5)   // scale=1, value=15 → 2 bytes
 * writeQuantity(buf, 0.25)  // scale=2, value=25 → 2 bytes
 */
export function writeQuantity(buf: number[], qty: number): void {
  let scale = 0
  let scaled = qty
  while (scale < 9 && Math.round(scaled) !== scaled) {
    scale++
    scaled = qty * Math.pow(10, scale)
  }
  scaled = Math.round(scaled)
  if (!Number.isSafeInteger(scaled) || scaled < 0) {
    throw new Error(`Quantity ${qty} cannot be encoded exactly`)
  }
  buf.push(scale)
  writeBigIntVarInt(buf, BigInt(scaled))
}

/**
 * Reads a quantity-encoded number from a Uint8Array at the given offset.
 */
export function readQuantity(
  bytes: Uint8Array,
  offset: number,
): { value: number; bytesRead: number } {
  if (offset >= bytes.length) {
    throw new Error('Truncated quantity: missing scale byte')
  }
  const scale = bytes[offset]!
  if (scale > 9) {
    throw new Error(`Quantity scale ${scale} exceeds maximum 9`)
  }
  const { value: scaled, bytesRead } = readBigIntVarInt(bytes, offset + 1)
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Quantity exceeds the safe integer range')
  }
  return { value: Number(scaled) / Math.pow(10, scale), bytesRead: 1 + bytesRead }
}
