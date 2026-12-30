import React, { useMemo } from 'react'
import { PartialItem } from '@/entities/invoice'
import { calculateLineTotalBigInt, formatAmount } from '@/shared/lib/amount-utils'

interface LineItemsTableProps {
  items: PartialItem[]
  /** Token decimals for formatting atomic units (default: 6 for USDC) */
  decimals?: number
  /** Use the pre-#441 formula, for links whose total was issued with it */
  legacyAmounts?: boolean
}

function calculateLineTotal(quantity: number, rate: string, decimals: number, legacy: boolean): string {
  try {
    return calculateLineTotalBigInt({ quantity, rate }, { decimals, legacy }).toString()
  } catch {
    // Invalid rate or quantity (e.g. NaN from a half-typed draft)
    return '0'
  }
}

/** Hoisted static gradient overlays — avoids re-creating on every render */
const leftGradientOverlay = (
  <div className="pointer-events-none absolute left-0 top-0 bottom-0 z-10 w-4 bg-gradient-to-r from-white to-transparent" />
)
const rightGradientOverlay = (
  <div className="pointer-events-none absolute right-0 top-0 bottom-0 z-10 w-4 bg-gradient-to-l from-white to-transparent" />
)

export const LineItemsTable = React.memo<LineItemsTableProps>(({ items, decimals = 6, legacyAmounts = false }) => {
  // Pre-calculate all line totals
  const itemsWithTotals = useMemo(() => {
    return items.map((item) => {
      const quantity = item.quantity ?? 0
      const qty = typeof quantity === 'string' ? parseFloat(quantity) : quantity
      const lineTotal = calculateLineTotal(qty, item.rate ?? '0', decimals, legacyAmounts)

      // Format quantity with thousand separators for large numbers
      const formattedQty = qty.toLocaleString('en-US', {
        maximumFractionDigits: 6,
        useGrouping: true,
      })

      return {
        ...item,
        qty,
        formattedQty,
        lineTotal,
        formattedRate: formatAmount(item.rate ?? '0', decimals),
        formattedTotal: formatAmount(lineTotal, decimals),
      }
    })
  }, [items, decimals, legacyAmounts])

  return (
    <section className="flex-1" aria-label="Line items">
      <div className="relative -mx-4">
        {leftGradientOverlay}
        {rightGradientOverlay}
        <div className="overflow-x-auto px-4">
        <table className="w-full min-w-[500px] border-collapse text-left">
          <caption className="sr-only">Invoice line items</caption>
          <thead>
            <tr className="border-b-2 border-zinc-700">
              <th scope="col" className="w-8 py-3 text-xs font-bold tracking-widest text-black uppercase">#</th>
              <th scope="col" className="w-1/2 py-3 text-xs font-bold tracking-widest text-black uppercase">
                Description
              </th>
              <th scope="col" className="py-3 text-center text-xs font-bold tracking-widest text-black uppercase">
                Qty
              </th>
              <th scope="col" className="py-3 text-right text-xs font-bold tracking-widest text-black uppercase">
                Rate (per unit)
              </th>
              <th scope="col" className="py-3 text-right text-xs font-bold tracking-widest text-black uppercase">
                Amount
              </th>
            </tr>
          </thead>
          <tbody className="text-sm">
            {itemsWithTotals.map((item, idx) => (
              <tr
                key={idx}
                className="group border-b border-zinc-200 transition-colors last:border-0 even:bg-zinc-50/50 hover:bg-zinc-100/50 print:even:bg-transparent print:hover:bg-transparent"
              >
                <th scope="row" className="py-4 pr-3 font-mono text-zinc-600 font-normal">{idx + 1}</th>
                <td className="py-4 pr-4 font-medium text-zinc-900 max-w-[200px] truncate" title={item.description ?? ''}>
                  {item.description ?? ''}
                </td>
                <td className="py-4 px-4 text-center font-mono text-zinc-700 tabular-nums whitespace-nowrap" title={String(item.qty)}>
                  {item.formattedQty}
                </td>
                <td className="py-4 px-4 text-right font-mono text-zinc-700 tabular-nums" title={item.formattedRate}>
                  <span className="block truncate max-w-[140px] ml-auto">{item.formattedRate}</span>
                </td>
                <td className="py-4 pl-4 text-right font-mono font-bold text-black tabular-nums" title={item.formattedTotal}>
                  <span className="block truncate max-w-[160px] ml-auto">{item.formattedTotal}</span>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="py-12">
                  <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-zinc-200 py-8">
                    <span className="text-sm text-zinc-400">No line items</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  )
})

LineItemsTable.displayName = 'LineItemsTable'
