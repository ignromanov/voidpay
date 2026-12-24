/** W3-006: one transaction settles at most one invoice. */
export function isTxLinkedToOtherInvoice(
  invoices: ReadonlyArray<{ contentHash: string; txHash?: string | undefined }>,
  txHash: string,
  contentHash: string
): boolean {
  const needle = txHash.toLowerCase()
  return invoices.some((inv) => inv.txHash?.toLowerCase() === needle && inv.contentHash !== contentHash)
}
