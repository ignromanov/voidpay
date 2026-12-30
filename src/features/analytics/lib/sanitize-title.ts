/** Name the Umami tracker looks up on window (data-before-send) */
export const SANITIZER_NAME = 'voidpayBeforeSend'

type Payload = Record<string, unknown>

/** Pages that open an invoice. Their title is replaced whatever it holds. */
const STATIC_TITLES: Record<string, string> = {
  '/pay': 'Pay Invoice | VoidPay',
  '/invoice': 'Track Invoice | VoidPay',
}

function staticTitleFor(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined
  try {
    const path = new URL(url, window.location.origin).pathname.replace(/\/+$/, '')
    return STATIC_TITLES[path]
  } catch {
    return undefined
  }
}

/**
 * Umami attaches document.title to every event. On invoice pages replace it,
 * so invoice details cannot reach analytics even if a title becomes dynamic again.
 *
 * Checks the address bar too: during client navigation the payload URL and
 * the title can briefly belong to different pages.
 */
export function sanitizeTitle(_type: string, payload: Payload): Payload {
  const title = staticTitleFor(payload?.url) ?? staticTitleFor(window.location.pathname)
  return title ? { ...payload, title } : payload
}

export function installTitleSanitizer(): void {
  if (typeof window === 'undefined') return
  ;(window as unknown as Record<string, unknown>)[SANITIZER_NAME] = sanitizeTitle
}
