import type { Metadata } from 'next'
import { getNetworkNameByCode } from '@/entities/network'
import { decodeOGPreview } from '@/features/invoice-codec'
import { InvoiceWorkspace } from './InvoiceWorkspace'

/** Static on purpose: analytics records document.title, so invoice details must not reach it. */
const PAGE_TITLE = 'Track Invoice | VoidPay'

const DEFAULT_METADATA: Metadata = {
  title: PAGE_TITLE,
  description: 'Track your invoice payment status. No signup required.',
  robots: {
    index: false,
    follow: false,
  },
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ og?: string }>
}): Promise<Metadata> {
  const params = await searchParams
  const og = params.og

  if (!og) return DEFAULT_METADATA

  try {
    const preview = decodeOGPreview(og)
    if (!preview) return DEFAULT_METADATA

    const networkDisplayName = getNetworkNameByCode(preview.network)
    const previewTitle = `Invoice ${preview.id} | VoidPay`
    const description = `${preview.amount} ${preview.currency} on ${networkDisplayName}${preview.from ? ` from ${preview.from}` : ''}`

    return {
      title: PAGE_TITLE,
      description,
      openGraph: { title: previewTitle, description, type: 'website', siteName: 'VoidPay' },
      twitter: { card: 'summary', title: previewTitle, description },
      robots: { index: false, follow: false },
    }
  } catch {
    return DEFAULT_METADATA
  }
}

/**
 * Invoice Page — Creator/viewer invoice tracking
 *
 * Same hash fragment privacy model as /pay.
 * Renders InvoiceWorkspace (observation-only, no SmartPayButton).
 */
export default function InvoicePage() {
  return <InvoiceWorkspace />
}
