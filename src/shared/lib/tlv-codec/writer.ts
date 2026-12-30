import type { TlvRecord } from './types'
import { MAGIC, VERSION, MAX_TLV_COUNT, MAX_VALUE_SIZE, MAX_INFLATE_SIZE } from './types'
import { writeVarInt } from './varint'

/**
 * Serialize TLV records into binary format.
 * Header: [MAGIC(1), VERSION(1), COUNT(1)]
 * Each TLV: [TYPE(1), LENGTH(varint), VALUE(length)]
 */
export function writeTlv(records: TlvRecord[]): Uint8Array {
  if (records.length > MAX_TLV_COUNT) {
    throw new Error(`TLV count ${records.length} exceeds max ${MAX_TLV_COUNT}`)
  }

  for (const record of records) {
    if (record.value.length > MAX_VALUE_SIZE) {
      throw new Error(`TLV value size ${record.value.length} exceeds max ${MAX_VALUE_SIZE}`)
    }
  }

  // Build output as number[] then convert to Uint8Array
  const bytes: number[] = []

  // Header
  bytes.push(MAGIC)
  bytes.push(VERSION)
  bytes.push(records.length)

  // TLV records
  for (const record of records) {
    bytes.push(record.type)
    writeVarInt(bytes, record.value.length)
    for (const b of record.value) {
      bytes.push(b)
    }
  }

  // The size of a link is limited after compression (compressPayload)
  if (bytes.length > MAX_INFLATE_SIZE) {
    throw new Error(`Payload size ${bytes.length} exceeds max ${MAX_INFLATE_SIZE}`)
  }

  return new Uint8Array(bytes)
}
