'use client'

import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { Trash2Icon } from '@/shared/ui/icons'
import { motion } from '@/shared/ui/motion'

import { Button } from '@/shared/ui/button'
import { type LineItem, FIELD_LIMITS } from '@/shared/lib/invoice-types'
import { calculateLineTotalBigInt, parseAmount, formatAmount } from '@/shared/lib/amount-utils'
import { cn } from '@/shared/lib/utils'

import { normalizeDecimalInput } from '../lib/normalize-decimal-input'

/** No thousand separators in the editable field, so its text can be edited and parsed again */
const RATE_INPUT_FORMAT = { useGrouping: false } as const

export interface InvoiceItemRowProps {
  item: LineItem
  /** Token decimals for amount conversion (default: 6 for USDC) */
  decimals?: number
  onUpdate: (updates: Partial<Omit<LineItem, 'id'>>) => void
  onRemove: () => void
  canRemove: boolean
  /** When true, highlight invalid fields (empty description, zero quantity or rate) */
  showErrors?: boolean | undefined
}

/**
 * InvoiceItemRow Component
 *
 * Single line item row with description, quantity, and price inputs.
 * Handles conversion between human-readable input and atomic units storage.
 * Uses Framer Motion for layout animations.
 */
export function InvoiceItemRow({
  item,
  decimals = 6,
  onUpdate,
  onRemove,
  canRemove,
  showErrors = false,
}: InvoiceItemRowProps) {
  const qtyId = `qty-${item.id}`
  const priceId = `price-${item.id}`
  // Local state for human-readable rate input
  // This allows users to type intermediate values like "150." without immediate conversion
  const [rateInput, setRateInput] = useState(() => {
    // Initialize with formatted value from atomic units
    if (item.rate && item.rate !== '0') {
      return formatAmount(item.rate, decimals, RATE_INPUT_FORMAT)
    }
    return ''
  })

  // Sync rateInput display when decimals change (token switch).
  // After PaymentSection re-converts atomic rates, this updates the displayed value.
  const prevDecimalsRef = useRef(decimals)
  useEffect(() => {
    if (prevDecimalsRef.current !== decimals) {
      prevDecimalsRef.current = decimals
      if (item.rate && item.rate !== '0' && item.rate !== '') {
        setRateInput(formatAmount(item.rate, decimals, RATE_INPUT_FORMAT))
      }
    }
  }, [decimals, item.rate])

  // Local text so that intermediate values like "0." survive while typing
  const [quantityInput, setQuantityInput] = useState(() => String(item.quantity))
  const lastQuantityRef = useRef(item.quantity)
  useEffect(() => {
    // Quantity changed from outside this input (template, draft restore)
    if (item.quantity !== lastQuantityRef.current) {
      lastQuantityRef.current = item.quantity
      setQuantityInput(String(item.quantity))
    }
  }, [item.quantity])

  const handleQuantityChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const normalized = normalizeDecimalInput(e.target.value)
      if (normalized === null) return
      setQuantityInput(e.target.value)
      const quantity = Number(normalized) || 0
      lastQuantityRef.current = quantity
      onUpdate({ quantity })
    },
    [onUpdate]
  )

  const handleQuantityBlur = useCallback(() => {
    if (quantityInput.trim() === '') {
      lastQuantityRef.current = 1
      setQuantityInput('1')
      onUpdate({ quantity: 1 })
      return
    }
    setQuantityInput(String(item.quantity))
  }, [quantityInput, item.quantity, onUpdate])

  // Handle rate input change
  const handleRateChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value

      // Allow empty input
      if (value === '') {
        setRateInput('')
        onUpdate({ rate: '0' })
        return
      }

      const normalized = normalizeDecimalInput(value)
      if (normalized === null) return // Reject invalid input

      // Keep what the user typed: "1,5" only turns out to be 1,500 two keystrokes later.
      // Blur replaces it with the interpreted number.
      setRateInput(value)

      // Convert to atomic units and update parent
      const atomicRate = parseAmount(normalized, decimals)
      onUpdate({ rate: atomicRate })
    },
    [decimals, onUpdate]
  )

  // Handle blur - format the input properly
  const handleRateBlur = useCallback(() => {
    if (item.rate && item.rate !== '0') {
      // Re-format to ensure consistent display
      setRateInput(formatAmount(item.rate, decimals, RATE_INPUT_FORMAT))
    }
  }, [item.rate, decimals])

  // Field-level validation for error highlighting
  const descriptionEmpty = showErrors && !item.description
  const quantityInvalid = showErrors && !(item.quantity > 0)
  const rateZero = showErrors && (!item.rate || item.rate === '0')

  const lineTotal = useMemo(() => {
    try {
      const total = calculateLineTotalBigInt({ quantity: item.quantity, rate: item.rate }, { decimals })
      return formatAmount(total.toString(), decimals)
    } catch {
      return '0.00' // Malformed rate in a stored draft must not crash /create
    }
  }, [item.quantity, item.rate, decimals])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      data-field-error={(descriptionEmpty || quantityInvalid || rateZero) || undefined}
      className="overflow-hidden rounded-lg border border-transparent bg-zinc-900/40 p-3 transition-colors hover:border-zinc-800"
    >
      {/* Top row: Description + Delete */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          placeholder="Item description"
          value={item.description}
          maxLength={FIELD_LIMITS.description}
          onChange={(e) => onUpdate({ description: e.target.value })}
          aria-label="Item description"
          autoComplete="off"
          className={cn(
            'min-w-0 flex-1 border-b bg-transparent py-1 text-base text-zinc-200 transition-colors outline-none placeholder:text-zinc-700 focus:border-violet-500 focus-visible:ring-2 focus-visible:ring-violet-500/50',
            descriptionEmpty ? 'border-red-500/50' : 'border-zinc-800'
          )}
        />
        <Button
          onClick={onRemove}
          variant="ghost"
          size="icon"
          aria-label="Remove item"
          className={cn(
            'min-h-[44px] min-w-[44px] p-0 text-zinc-500 opacity-50 transition-opacity hover:bg-red-500/10 hover:text-red-400 hover:opacity-100',
            !canRemove && 'invisible'
          )}
        >
          <Trash2Icon className="h-3.5 w-3.5" />
        </Button>
      </div>
      {descriptionEmpty && (
        <p className="mt-1 text-xs text-red-400">Description is required</p>
      )}

      {/* Bottom row: Qty + Price + Total (full-width grid with inline labels) */}
      <div className="mt-2 grid grid-cols-3 gap-3">
        <div>
          <label htmlFor={qtyId} className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Qty
          </label>
          <input
            id={qtyId}
            type="text"
            inputMode="decimal"
            placeholder="1"
            value={quantityInput}
            onChange={handleQuantityChange}
            onBlur={handleQuantityBlur}
            autoComplete="off"
            className={cn(
              'w-full border-b bg-transparent py-2 tabular-nums text-base text-zinc-200 transition-colors outline-none focus:border-violet-500 focus-visible:ring-2 focus-visible:ring-violet-500/50',
              quantityInvalid ? 'border-red-500/50' : 'border-zinc-800'
            )}
          />
          {quantityInvalid && (
            <p className="mt-1 text-xs text-red-400">Must be greater than 0</p>
          )}
        </div>
        <div>
          <label htmlFor={priceId} className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Price
          </label>
          <input
            id={priceId}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={rateInput}
            maxLength={FIELD_LIMITS.rate}
            onChange={handleRateChange}
            onBlur={handleRateBlur}
            autoComplete="off"
            className={cn(
              'w-full border-b bg-transparent py-2 text-right tabular-nums text-base text-zinc-200 transition-colors outline-none focus:border-violet-500 focus-visible:ring-2 focus-visible:ring-violet-500/50',
              rateZero ? 'border-red-500/50' : 'border-zinc-800'
            )}
          />
          {rateZero && (
            <p className="mt-1 text-xs text-red-400">Price is required</p>
          )}
        </div>
        <div>
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Total
          </span>
          <div
            className="truncate border-b border-zinc-800 py-2 text-right font-mono tabular-nums text-sm text-zinc-400"
            title={lineTotal}
          >
            {lineTotal}
          </div>
        </div>
      </div>
    </motion.div>
  )
}
