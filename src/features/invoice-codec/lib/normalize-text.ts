import type { Invoice } from '@/entities/invoice'

// Everything below space except the line feed, and DEL
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR = /[\u0000-\u0009\u000b-\u001f\u007f]/

/**
 * Prepare typed or pasted text for the codec.
 *
 * The v1 dictionary uses control characters as codes (tab is ".com", carriage
 * return is "development") and that is frozen, so text copied from a spreadsheet
 * or from Windows cannot be encoded as it is. Tabs become spaces, every kind of
 * line break becomes a line feed, and what is left is an error with the field name.
 */
function normalizeText(text: string, field: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/\r\n?|[\u000b\u000c]/g, '\n').replaceAll('\t', ' ')
  const hidden = CONTROL_CHAR.exec(clean)
  if (hidden) {
    const code = hidden[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
    throw new Error(
      `Hidden control character in the ${field} (U+${code}). Delete the text and type it again.`
    )
  }
  return clean
}

type Party = Invoice['from'] | Invoice['client']

function normalizeParty<T extends Party>(party: T, who: string): T {
  const result = { ...party }
  result.name = normalizeText(party.name, `${who} name`)
  if (party.email) result.email = normalizeText(party.email, `${who} email`)
  if (party.phone) result.phone = normalizeText(party.phone, `${who} phone`)
  if (party.taxId) result.taxId = normalizeText(party.taxId, `${who} tax ID`)
  if (party.physicalAddress) {
    result.physicalAddress = normalizeText(party.physicalAddress, `${who} address`)
  }
  return result
}

export function normalizeInvoiceText(invoice: Invoice): Invoice {
  return {
    ...invoice,
    invoiceId: normalizeText(invoice.invoiceId, 'invoice number'),
    from: normalizeParty(invoice.from, 'sender'),
    client: normalizeParty(invoice.client, 'client'),
    items: invoice.items.map((item, i) => ({
      ...item,
      description: normalizeText(item.description, `description of item ${i + 1}`),
    })),
    ...(invoice.notes && { notes: normalizeText(invoice.notes, 'notes') }),
  }
}
