import { describe, it, expect } from 'vitest'
import { normalizeDecimalInput } from '../normalize-decimal-input'

describe('normalizeDecimalInput', () => {
  it.each([
    ['', ''],
    ['0.', '0.'],
    ['1500.00', '1500.00'],
    ['1,500', '1500'],
    ['1,500.00', '1500.00'],
    ['$1,234,567.89', '1234567.89'],
    ['150,00', '150.00'],
    ['1,5', '1.5'],
    ['0,500', '0.500'],
    ['1.500,50', '1500.50'],
  ])('reads "%s" as "%s"', (input, expected) => {
    expect(normalizeDecimalInput(input)).toBe(expected)
  })

  it.each(['abc', '1.2.3', '-1', '1,50,00', '15,00.00', '1e5'])('rejects "%s"', (input) => {
    expect(normalizeDecimalInput(input)).toBeNull()
  })
})
