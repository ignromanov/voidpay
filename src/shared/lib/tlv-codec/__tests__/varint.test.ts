import { describe, it, expect } from 'vitest'
import {
  writeVarInt,
  readVarInt,
  writeBigIntVarInt,
  readBigIntVarInt,
  writeMantissa,
  readMantissa,
  writeQuantity,
  readQuantity,
} from '../varint'

describe('writeVarInt / readVarInt', () => {
  it.each([
    [0, [0x00]],
    [1, [0x01]],
    [127, [0x7f]],
    [128, [0x80, 0x01]],
    [16384, [0x80, 0x80, 0x01]],
    [4294967295, [0xff, 0xff, 0xff, 0xff, 0x0f]], // max uint32
  ])('roundtrips %i', (value, expectedBytes) => {
    const buffer: number[] = []
    writeVarInt(buffer, value)
    expect(buffer).toEqual(expectedBytes)
    const result = readVarInt(new Uint8Array(buffer), 0)
    expect(result.value).toBe(value)
    expect(result.bytesRead).toBe(expectedBytes.length)
  })
})

describe('writeBigIntVarInt / readBigIntVarInt', () => {
  it.each([
    [0n],
    [1n],
    [150000000n],  // $150 USDC
    [10n ** 18n],  // 1 ETH in wei
  ])('roundtrips %s', (value) => {
    const buffer: number[] = []
    writeBigIntVarInt(buffer, value)
    const result = readBigIntVarInt(new Uint8Array(buffer), 0)
    expect(result.value).toBe(value)
  })

  it('throws on negative', () => {
    expect(() => {
      const buf: number[] = []
      writeBigIntVarInt(buf, -1n)
    }).toThrow()
  })
})

describe('writeMantissa / readMantissa', () => {
  it.each([
    [100000000n, 1n, 8],        // USDC $100
    [1500000000n, 15n, 8],      // USDC $1500
    [10n ** 18n, 1n, 18],       // 1 ETH in wei
    [5n * 10n ** 17n, 5n, 17],  // 0.5 ETH in wei
    [42n, 42n, 0],              // no trailing zeros
    [0n, 0n, 0],                // zero
  ])('encodes %s → mantissa=%s zeros=%i', (value, expectedMantissa, expectedZeros) => {
    const buf: number[] = []
    writeMantissa(buf, value)
    const result = readMantissa(new Uint8Array(buf), 0)
    expect(result.mantissa).toBe(expectedMantissa)
    expect(result.zeros).toBe(expectedZeros)
    expect(result.value).toBe(value)
    expect(result.bytesRead).toBe(buf.length)
  })

  it('readMantissa rejects zeros byte > 77', () => {
    // Craft a byte array: mantissa=1 (single byte 0x01), zeros=78
    const buf = new Uint8Array([0x01, 78])
    expect(() => readMantissa(buf, 0)).toThrow(/exceeds maximum 77/)
  })

  it('readMantissa rejects zeros byte = 255 (max uint8)', () => {
    const buf = new Uint8Array([0x01, 255])
    expect(() => readMantissa(buf, 0)).toThrow(/exceeds maximum 77/)
  })

  it('readMantissa accepts zeros byte = 30 (boundary — valid)', () => {
    const buf: number[] = []
    writeMantissa(buf, 1n)
    // Overwrite the zeros byte (index 1) with 30
    buf[1] = 30
    const result = readMantissa(new Uint8Array(buf), 0)
    expect(result.zeros).toBe(30)
    expect(result.value).toBe(10n ** 30n)
  })

  it('mantissa encoding is more compact than raw varint for 10^18', () => {
    const value = 10n ** 18n

    const mantissaBuf: number[] = []
    writeMantissa(mantissaBuf, value)

    const rawBuf: number[] = []
    writeBigIntVarInt(rawBuf, value)

    expect(mantissaBuf.length).toBeLessThan(rawBuf.length)
  })
})

describe('writeQuantity / readQuantity', () => {
  it.each([
    [1],
    [10],
    [1.5],
    [0.25],
    [99.99],
  ])('roundtrips %f', (qty) => {
    const buf: number[] = []
    writeQuantity(buf, qty)
    const result = readQuantity(new Uint8Array(buf), 0)
    expect(result.value).toBeCloseTo(qty, 4)
    expect(result.bytesRead).toBe(buf.length)
  })

  it('qty=1 uses scale=0 (1 byte overhead vs 4 bytes float32)', () => {
    const buf: number[] = []
    writeQuantity(buf, 1)
    expect(buf[0]).toBe(0)   // scale
    expect(buf[1]).toBe(1)   // value=1
    expect(buf.length).toBe(2)
  })

  it('qty=10 uses scale=0', () => {
    const buf: number[] = []
    writeQuantity(buf, 10)
    expect(buf[0]).toBe(0)
    expect(buf[1]).toBe(10)
  })

  it('qty=1.5 uses scale=1 value=15', () => {
    const buf: number[] = []
    writeQuantity(buf, 1.5)
    expect(buf[0]).toBe(1)
    expect(buf[1]).toBe(15)
  })

  it('qty=0.25 uses scale=2 value=25', () => {
    const buf: number[] = []
    writeQuantity(buf, 0.25)
    expect(buf[0]).toBe(2)
    expect(buf[1]).toBe(25)
  })

  it('qty=99.99 uses scale=2 value=9999', () => {
    const buf: number[] = []
    writeQuantity(buf, 99.99)
    expect(buf[0]).toBe(2)
    const { value: scaled } = readQuantity(new Uint8Array(buf), 0)
    expect(scaled).toBeCloseTo(99.99, 4)
  })
})

describe('TLV varint/mantissa/quantity EOF and bounds guards', () => {
  it('readVarInt throws on EOF or trailing continuation bit', () => {
    expect(() => readVarInt(new Uint8Array([]), 0)).toThrow()
    expect(() => readVarInt(new Uint8Array([0x80]), 0)).toThrow()
  })

  it('readBigIntVarInt throws on EOF or trailing continuation bit', () => {
    expect(() => readBigIntVarInt(new Uint8Array([]), 0)).toThrow()
    expect(() => readBigIntVarInt(new Uint8Array([0x81, 0x80]), 0)).toThrow()
  })

  it('readMantissa throws on missing trailing zero-count byte', () => {
    expect(() => readMantissa(new Uint8Array([]), 0)).toThrow()
    expect(() => readMantissa(new Uint8Array([0x05]), 0)).toThrow()
  })

  it('readQuantity throws on EOF or scale > 9', () => {
    expect(() => readQuantity(new Uint8Array([]), 0)).toThrow()
    expect(() => readQuantity(new Uint8Array([10, 1]), 0)).toThrow()
  })
})

describe('range checks', () => {
  const U256_MAX = 2n ** 256n - 1n

  it.each([-1, 2 ** 32, 1.5, NaN, Infinity])('writeVarInt rejects %s', (value) => {
    expect(() => writeVarInt([], value)).toThrow(/uint32/)
  })

  it('writeVarInt and readVarInt carry the uint32 maximum', () => {
    const buf: number[] = []
    writeVarInt(buf, 0xffffffff)
    expect(buf).toEqual([0xff, 0xff, 0xff, 0xff, 0x0f])
    expect(readVarInt(new Uint8Array(buf), 0).value).toBe(0xffffffff)
  })

  it.each([0x10, 0x20, 0x40, 0x70])('readVarInt rejects a fifth byte of %s', (fifth) => {
    expect(() => readVarInt(new Uint8Array([0x80, 0x80, 0x80, 0x80, fifth]), 0)).toThrow(/overflow/)
  })

  it('BigInt varint and mantissa carry the uint256 maximum and nothing above', () => {
    const buf: number[] = []
    writeBigIntVarInt(buf, U256_MAX)
    expect(buf).toHaveLength(37)
    expect(readBigIntVarInt(new Uint8Array(buf), 0)).toEqual({ value: U256_MAX, bytesRead: 37 })

    const over: number[] = []
    writeBigIntVarInt(over, U256_MAX + 1n)
    expect(() => readBigIntVarInt(new Uint8Array(over), 0)).toThrow(/uint256/)
    expect(() => writeMantissa([], U256_MAX + 1n)).toThrow(/uint256/)
    // 9 * 10^77 passes the zeros limit but not uint256
    expect(() => readMantissa(new Uint8Array([9, 77]), 0)).toThrow(/uint256/)
  })

  it.each([99999.12345, 42949672.96, 4294967296])('quantity %s survives a roundtrip', (qty) => {
    const buf: number[] = []
    writeQuantity(buf, qty)
    expect(readQuantity(new Uint8Array(buf), 0)).toEqual({ value: qty, bytesRead: buf.length })
  })

  it('writeQuantity rejects what a double cannot hold exactly', () => {
    expect(() => writeQuantity([], 2 ** 53)).toThrow(/exactly/)
    expect(() => writeQuantity([], -1)).toThrow(/exactly/)
  })
})
