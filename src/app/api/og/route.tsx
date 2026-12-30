/**
 * Dynamic OG Image Route Handler
 *
 * Validates ?og=, then rate-limits, then renders: Satori + resvg are the expensive part, so
 * nothing but a well-formed preview from a client within its budget reaches them.
 * Everything else is redirected to the static branding image.
 *
 * Routes:
 *   /api/og?og=a1b2c3d4_1250.00_USDC_arb_Acme_Client  → 1200x630 (OpenGraph)
 *   /api/og?og=...&t=twitter                            → 1200x600 (Twitter)
 *   /api/og, or an invalid ?og=                         → /og-image.png
 */

import { decodeOGPreview } from '@/features/invoice-codec'
import { renderInvoiceOG, OG_SIZES } from '@/features/og-image'
import type { InvoiceOGData } from '@/features/og-image'
import { checkRateLimit, limitResponse } from '@/shared/lib/edge-guard'

// Workers isolate limit is 128 MB (Satori + resvg WASM): measure on preview before DNS cutover.
// Fallbacks: dedicated OG worker (workers-og) or keep OG on a Vercel subdomain. See docs/deploy-cloudflare.md.
export const runtime = 'nodejs'

// OG images are deterministic (?og= is content-derived) — cache aggressively.
// Crawlers (Telegram, Discord, Facebook) re-fetch on every share without this.
const CACHE_HEADER = 'public, immutable, max-age=31536000'

const BRANDING_IMAGE = '/og-image.png'

function redirectToBranding(cacheControl: string): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: BRANDING_IMAGE, 'Cache-Control': cacheControl },
  })
}

function parsePreview(og: string | null): InvoiceOGData | null {
  if (!og) return null
  try {
    const { network, id, amount, currency, from, to } = decodeOGPreview(og)
    return { id, amount, currency, networkCode: network, from, to }
  } catch {
    return null
  }
}

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url)
  const data = parsePreview(searchParams.get('og'))
  if (!data) return redirectToBranding('public, max-age=86400')

  // Fail closed: over budget or without a limiter there is no render, but a shared link
  // still gets the branding card. Temporary states, so never cached.
  const blocked = limitResponse(await checkRateLimit('og', request.headers))
  if (blocked) return redirectToBranding('no-store')

  try {
    const response = await renderInvoiceOG(data, OG_SIZES[searchParams.has('t') ? 'twitter' : 'opengraph'])
    response.headers.set('Cache-Control', CACHE_HEADER)
    return response
  } catch (error) {
    console.error('OG render error:', error instanceof Error ? error.name : 'UnknownError')
    return redirectToBranding('no-store')
  }
}
