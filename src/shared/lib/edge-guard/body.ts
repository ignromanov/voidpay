/**
 * Request body guards for public POST routes (#445)
 */

/** media type must be application/json (parameters such as charset allowed) */
export function isJsonContentType(value: string | null): boolean {
  return value?.split(';')[0]?.trim().toLowerCase() === 'application/json'
}

/**
 * Read the body as UTF-8 text, giving up as soon as it exceeds `maxBytes`.
 * Content-Length is only a shortcut: it can be absent or wrong, so the bytes are counted too.
 *
 * @returns the text, or null when the body is too large
 */
export async function readTextWithLimit(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBytes) return null
  if (!request.body) return ''

  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let received = 0
  let text = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    received += value.byteLength
    if (received > maxBytes) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}
