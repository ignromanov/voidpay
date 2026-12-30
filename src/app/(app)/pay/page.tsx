import type { Metadata } from 'next'
import { getNetworkNameByCode } from '@/entities/network'
import { decodeOGPreview } from '@/features/invoice-codec'
import { defaultOgImages, dynamicOgImages } from '@/features/og-image'
import { PayWorkspace } from './PayWorkspace'

const DEFAULT_OG = defaultOgImages()

/** Static on purpose: analytics records document.title, so invoice details must not reach it. */
const PAGE_TITLE = 'Pay Invoice | VoidPay'

const DEFAULT_METADATA: Metadata = {
  title: PAGE_TITLE,
  description: 'View and pay crypto invoices securely. No signup required.',
  openGraph: { images: DEFAULT_OG.openGraph },
  twitter: { images: DEFAULT_OG.twitter },
  robots: { index: false, follow: false },
}

/**
 * Generate dynamic OG metadata from ?og= query parameter.
 *
 * OG preview format: id_amount_currency_network[_from][_due]
 * Example: INV-001_100_USDC_arb_Acme_2026-02-15
 *
 * Privacy: Only minimal data is in ?og= param. It feeds the social card tags,
 * never the page <title>.
 * Full invoice data stays in hash fragment (never sent to server).
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ og?: string }>
}): Promise<Metadata> {
  const params = await searchParams
  const og = params.og

  if (!og) {
    return DEFAULT_METADATA
  }

  try {
    const preview = decodeOGPreview(og)

    if (!preview) {
      return DEFAULT_METADATA
    }

    const networkDisplayName = getNetworkNameByCode(preview.network)
    const fromTo = [
      preview.from ? `from ${preview.from}` : '',
      preview.to ? `to ${preview.to}` : '',
    ].filter(Boolean).join(' ')
    const previewTitle = `Pay ${preview.amount} ${preview.currency} — Invoice ${preview.id} | VoidPay`
    const description = `Crypto invoice for ${preview.amount} ${preview.currency} on ${networkDisplayName}${fromTo ? ` ${fromTo}` : ''}. Pay instantly with your wallet — no signup, no KYC. Powered by VoidPay.`

    const images = dynamicOgImages(og)

    return {
      title: PAGE_TITLE,
      description,
      openGraph: {
        title: previewTitle,
        description,
        type: 'website',
        siteName: 'VoidPay',
        images: images.openGraph,
      },
      twitter: {
        card: 'summary_large_image',
        title: previewTitle,
        description,
        images: images.twitter,
      },
      robots: {
        index: false,
        follow: false,
      },
    }
  } catch {
    // Silently fall back to default on parse errors
    return DEFAULT_METADATA
  }
}

/**
 * Pay Page — View invoices from shared links
 *
 * This is a Server Component that:
 * 1. Generates OG metadata from ?og= param (for social previews)
 * 2. Sets noindex/nofollow (privacy: don't index payment pages)
 * 3. Renders PayWorkspace client component
 *
 * Invoice data is NOT read here — it's in the hash fragment
 * which is never sent to the server (privacy-first design).
 */
export default function PayPage() {
  return <PayWorkspace />
}
