/** W3-006: one transaction settles at most one invoice. */
export function isTxLinkedToOtherInvoice(
  invoices: ReadonlyArray<{ contentHash: string; txHash?: string | undefined }>,
  txHash: string,
  contentHash: string
): boolean {
  return invoices.some((inv) => inv.txHash === txHash && inv.contentHash !== contentHash)
}
