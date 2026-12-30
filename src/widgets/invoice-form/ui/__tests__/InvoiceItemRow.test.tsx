import { useEffect, useState } from 'react'
import { describe, it, expect } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@/shared/lib/test-utils'
import type { LineItem } from '@/shared/lib/invoice-types'
import { InvoiceItemRow } from '../InvoiceItemRow'

const state: { current: LineItem | undefined } = { current: undefined }

function Harness({ initial }: { initial: Partial<LineItem> }) {
  const [item, setItem] = useState<LineItem>({
    id: 'a', description: 'Work', quantity: 1, rate: '0', ...initial,
  })
  useEffect(() => {
    state.current = item
  }, [item])
  return (
    <InvoiceItemRow
      item={item}
      decimals={6}
      onUpdate={(updates) => setItem((prev) => ({ ...prev, ...updates }))}
      onRemove={() => {}}
      canRemove={false}
      showErrors
    />
  )
}

const price = () => screen.getByLabelText('Price')
const qty = () => screen.getByLabelText('Qty')

describe('InvoiceItemRow (#441)', () => {
  it('keeps $1,500 when an existing price is edited after blur', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{ rate: '1500000000' }} />)
    expect(price()).toHaveValue('1500.00')

    await user.click(price())
    await user.keyboard('5')
    await user.tab()

    expect(state.current?.rate).toBe('1500005000')
  })

  it('reads a typed or pasted "1,500" as 1500, not 1.5', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{}} />)

    await user.type(price(), '1,500')
    expect(state.current?.rate).toBe('1500000000')

    await user.tab()
    expect(price()).toHaveValue('1500.00')
  })

  it('accepts a fractional quantity typed key by key', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{ rate: '10000000' }} />)

    await user.clear(qty())
    await user.type(qty(), '0.5')

    expect(qty()).toHaveValue('0.5')
    expect(state.current?.quantity).toBe(0.5)
    expect(screen.getByTitle('5.00')).toBeInTheDocument()
  })

  it('restores 1 when the quantity is left empty, and flags 0', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{ quantity: 3 }} />)

    await user.clear(qty())
    await user.tab()
    expect(state.current?.quantity).toBe(1)

    await user.clear(qty())
    await user.type(qty(), '0')
    expect(screen.getByText('Must be greater than 0')).toBeInTheDocument()
  })

  it('does not crash on a malformed stored rate (#367)', () => {
    render(<Harness initial={{ rate: '0.125' }} />)
    expect(screen.getByTitle('0.00')).toBeInTheDocument()
  })
})
