import type { BrotliWasmType } from 'brotli-wasm'
import { writeVarInt, readVarInt } from './varint'
import { COMPRESSED_FLAG, MAX_INFLATE_SIZE, MAX_PAYLOAD_SIZE } from './types'

let brotliReady: Promise<BrotliWasmType> | null = null

function loadBrotli(): Promise<BrotliWasmType> {
  return import('brotli-wasm').then((m) => m.default)
}

// Lazy init: nothing runs at import time (Workers/SSR bundles must not fetch the
// WASM or hold a promise across requests). The promise is cached only in the
// browser; a failed init is dropped so the next call retries. Server-side callers
// (build scripts) get a fresh load per call and never share a promise.
async function getBrotli(): Promise<BrotliWasmType> {
  if (typeof window === 'undefined') return loadBrotli()
  if (!brotliReady) {
    brotliReady = loadBrotli().catch((err: unknown) => {
      brotliReady = null
      throw err
    })
  }
  return brotliReady
}

/**
 * Decompress with a hard output limit. The one-shot `decompress()` allocates the
 * whole output before its size can be checked, so a 300-byte bomb takes 200 MB.
 * Bytes after the end of the Brotli stream are ignored, as `decompress()` does:
 * rejecting them could stop an already shared link from opening.
 */
async function inflateWithLimit(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const { DecompressStream, BrotliStreamResultCode } = await getBrotli()
  const stream = new DecompressStream()
  try {
    const result = stream.decompress(data, limit + 1)
    const { code, buf } = result
    result.free()
    if (code === BrotliStreamResultCode.NeedsMoreOutput || buf.length > limit) {
      throw new Error(`Inflated size exceeds max ${limit}`)
    }
    if (code !== BrotliStreamResultCode.ResultSuccess) {
      throw new Error('Truncated Brotli data')
    }
    return buf
  } finally {
    stream.free()
  }
}

export interface CompressedField {
  typeId: number
  value: Uint8Array
}

/**
 * Compress multiple text fields into a single Brotli block.
 * Format: [field_count: uint8] per field: [type_id: uint8] [value_len: varint] [value: bytes]
 * Returns null if compression not beneficial (< 100 bytes raw, or compressed >= raw).
 */
export async function groupedDeflate(
  fields: CompressedField[],
  opts?: { maxInflateSize?: number },
): Promise<Uint8Array | null> {
  if (fields.length === 0) return null

  const rawParts: number[] = [fields.length]
  for (const field of fields) {
    rawParts.push(field.typeId)
    writeVarInt(rawParts, field.value.length)
    for (let i = 0; i < field.value.length; i++) rawParts.push(field.value[i]!)
  }

  const raw = new Uint8Array(rawParts)
  const maxInflate = opts?.maxInflateSize ?? MAX_INFLATE_SIZE
  if (raw.length > maxInflate) {
    throw new Error(`Raw size ${raw.length} exceeds max inflate size ${maxInflate}`)
  }
  if (raw.length < 100) return null

  const compressed = (await getBrotli()).compress(raw, { quality: 11 })
  if (compressed.length >= raw.length) return null

  return compressed
}

/**
 * Decompress a Brotli block back to fields.
 * Throws if inflated size exceeds limit (decompression bomb protection).
 */
export async function groupedInflate(
  data: Uint8Array,
  opts?: { maxInflateSize?: number },
): Promise<CompressedField[]> {
  const maxInflate = opts?.maxInflateSize ?? MAX_INFLATE_SIZE

  if (data.length > MAX_PAYLOAD_SIZE) {
    throw new Error(`Compressed size ${data.length} exceeds max ${MAX_PAYLOAD_SIZE}`)
  }

  const inflated = await inflateWithLimit(data, maxInflate)

  const fieldCount = inflated[0]!
  const fields: CompressedField[] = []
  let offset = 1

  for (let i = 0; i < fieldCount; i++) {
    if (offset >= inflated.length) throw new Error(`Truncated compressed block at field ${i}`)
    const typeId = inflated[offset]!
    offset++
    const { value: valueLen, bytesRead } = readVarInt(inflated, offset)
    offset += bytesRead
    if (offset + valueLen > inflated.length) throw new Error(`Truncated value at field ${i}`)
    const value = inflated.slice(offset, offset + valueLen)
    offset += valueLen
    fields.push({ typeId, value })
  }

  if (offset !== inflated.length) {
    throw new Error(`Trailing bytes in compressed block: ${inflated.length - offset} unconsumed`)
  }

  return fields
}

// ---------------------------------------------------------------------------
// Whole-payload compression (Brotli on entire TLV body)
// ---------------------------------------------------------------------------

/**
 * Compress entire TLV payload.
 * Input:  [MAGIC][VERSION][COUNT][TLV records...]
 * Output: [MAGIC][VERSION|0x80][brotli([COUNT][TLV records...])]
 * Falls back to uncompressed if Brotli expands the data.
 * Throws if the output exceeds MAX_PAYLOAD_SIZE, the part of a link it may take.
 */
export async function compressPayload(tlvBytes: Uint8Array): Promise<Uint8Array> {
  const result = await compressBody(tlvBytes)
  if (result.length > MAX_PAYLOAD_SIZE) {
    throw new Error(`Payload size ${result.length} exceeds max ${MAX_PAYLOAD_SIZE}`)
  }
  return result
}

async function compressBody(tlvBytes: Uint8Array): Promise<Uint8Array> {
  if (tlvBytes.length < 3) return tlvBytes

  const body = tlvBytes.slice(2) // [COUNT][TLV records...]
  const compressed = (await getBrotli()).compress(body, { quality: 11 })

  if (compressed.length >= body.length) return tlvBytes

  const result = new Uint8Array(2 + compressed.length)
  result[0] = tlvBytes[0]! // MAGIC
  result[1] = tlvBytes[1]! | COMPRESSED_FLAG // VERSION | 0x80
  result.set(compressed, 2)
  return result
}

/**
 * Decompress whole-payload Brotli if VERSION high bit is set.
 * Returns standard [MAGIC][VERSION][COUNT][TLV...] format.
 * Passes through uncompressed payloads unchanged.
 */
export async function decompressPayload(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 3) return bytes

  const versionByte = bytes[1]!
  if (!(versionByte & COMPRESSED_FLAG)) {
    if (bytes.length > MAX_INFLATE_SIZE) {
      throw new Error(`Uncompressed payload ${bytes.length} exceeds max ${MAX_INFLATE_SIZE}`)
    }
    return bytes
  }

  const compressedBody = bytes.slice(2)

  if (compressedBody.length > MAX_PAYLOAD_SIZE) {
    throw new Error(`Compressed payload ${compressedBody.length} exceeds max ${MAX_PAYLOAD_SIZE}`)
  }

  const decompressed = await inflateWithLimit(compressedBody, MAX_INFLATE_SIZE)

  const result = new Uint8Array(2 + decompressed.length)
  result[0] = bytes[0]! // MAGIC
  result[1] = versionByte & 0x7f // clean VERSION (strip compression flag)
  result.set(decompressed, 2)
  return result
}
