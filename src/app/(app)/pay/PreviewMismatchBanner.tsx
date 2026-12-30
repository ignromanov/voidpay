'use client'

import { useEffect, useState } from 'react'
import { findPreviewMismatch } from '@/features/invoice-codec'
import type { PreviewMismatchField } from '@/features/invoice-codec'
import type { Invoice } from '@/shared/lib/invoice-types'

const FIELD_LABELS: Record<PreviewMismatchField, string> = {
  amount: 'amount',
  currency: 'token',
  network: 'network',
  sender: 'sender',
}

/**
 * Warns when the link's public preview (?og=) disagrees with the invoice itself (#hash).
 * It names the fields only: the preview's own text is untrusted and is not repeated.
 */
export function PreviewMismatchBanner({ invoice }: { invoice: Invoice }) {
  const [fields, setFields] = useState<PreviewMismatchField[]>([])

  useEffect(() => {
    const og = new URLSearchParams(window.location.search).get('og')
    setFields(og ? findPreviewMismatch(og, invoice) : [])
  }, [invoice])

  if (fields.length === 0) return null

  return (
    <div
      role="alert"
      className="mb-2 rounded-xl border border-amber-500/40 bg-zinc-900/95 px-4 py-2.5 text-sm text-amber-300 backdrop-blur-sm"
    >
      The preview card on this link shows a different{' '}
      {fields.map((field) => FIELD_LABELS[field]).join(', ')}. The invoice on this page is what you
      would pay. Check it with the sender first.
    </div>
  )
}
