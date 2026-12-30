const GROUPED_BY_COMMA = /^[1-9]\d{0,2}(?:,\d{3})+$/
const PLAIN_DECIMAL = /^\d*\.?\d*$/

/**
 * Normalizes a typed or pasted number to plain "1234.56" notation.
 *
 * A comma before exactly three digits separates thousands ("1,500" is 1500), any other single
 * comma is a decimal one ("150,00" is 150.00). With both separators the last one is decimal.
 *
 * @returns the normalized string ('' for empty input), or null if it is not a number
 */
export function normalizeDecimalInput(input: string): string | null {
  const value = input.replace(/[$€£\s]/g, '')
  const lastComma = value.lastIndexOf(',')
  const lastDot = value.lastIndexOf('.')

  let normalized = value
  if (lastComma !== -1 && lastDot !== -1) {
    const isDotDecimal = lastDot > lastComma
    const integerPart = value.slice(0, Math.max(lastComma, lastDot))
    const fraction = value.slice(integerPart.length + 1)
    const grouped = isDotDecimal ? integerPart : integerPart.replaceAll('.', ',')
    if (!GROUPED_BY_COMMA.test(grouped)) return null
    normalized = `${grouped.replaceAll(',', '')}.${fraction}`
  } else if (GROUPED_BY_COMMA.test(value)) {
    normalized = value.replaceAll(',', '')
  } else {
    normalized = value.replace(',', '.')
  }

  return PLAIN_DECIMAL.test(normalized) ? normalized : null
}
