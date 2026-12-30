/** Decode bytes to a string; malformed UTF-8 is an error, not a replacement character */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Invalid UTF-8 in a text field')
  }
}
