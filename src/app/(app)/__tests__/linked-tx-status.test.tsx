import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, TEST_INVOICES } from '@/shared/lib/test-utils'

// Both workspaces must agree: only a validated tx is "paid" (#440).
const { view } = vi.hoisted(() => ({ view: { current: {} as Record<string, unknown> } }))

vi.mock('@/widgets/payment-panel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/widgets/payment-panel')>()),
  useInvoiceView: () => view.current,
}))
vi.mock('../pay/use-pay-invoice', () => ({ usePayInvoice: () => view.current }))
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/pay',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/widgets/share-modal', () => ({ ShareModal: () => null }))

import { PayWorkspace } from '../pay/PayWorkspace'
import { InvoiceWorkspace } from '../invoice/InvoiceWorkspace'

const TX = `0x${'a'.repeat(64)}`

function setView(overrides: Record<string, unknown>) {
  view.current = {
    invoice: TEST_INVOICES.minimal(),
    contentHash: 'content-hash',
    errorType: null,
    isLoading: false,
    panelStatus: 'pending',
    source: 'received',
    txHash: undefined,
    confirmations: undefined,
    storedError: null,
    finalized: false,
    exactTotal: '1000000',
    subtotal: '1000000',
    polling: { mode: 'idle', isLoading: false, startAutoCheck: vi.fn(), startManualCheck: vi.fn(), startAggressivePolling: vi.fn(), stop: vi.fn() },
    verifyTxHash: vi.fn(),
    manualTxHash: null,
    onManualVerifySettled: vi.fn(),
    dismissError: vi.fn(),
    isSyncing: false,
    ...overrides,
  }
}

describe.each([
  ['/pay', PayWorkspace],
  ['/invoice', InvoiceWorkspace],
])('%s with a linked transaction', (_route, Workspace) => {
  beforeEach(() => setView({}))

  it('never reads as paid while confirming', () => {
    setView({ panelStatus: 'confirming', txHash: TX })
    render(<Workspace />)

    expect(screen.getByText('Confirming payment')).toBeInTheDocument()
    expect(screen.queryByText('Payment Successful')).toBeNull()
    expect(screen.queryByText('PAID')).toBeNull()
    expect(screen.getByText('Unverified')).toBeInTheDocument()
  })

  it('reads as paid once validated', () => {
    setView({ panelStatus: 'paid', txHash: TX })
    render(<Workspace />)

    expect(screen.getByText('Payment Successful')).toBeInTheDocument()
    expect(screen.getByText('PAID')).toBeInTheDocument()
    expect(screen.queryByText('Unverified')).toBeNull()
  })

  it('shows the error with the pay options after a failed check', () => {
    setView({ storedError: 'Transaction reverted on-chain' })
    render(<Workspace />)

    expect(screen.getByRole('alert')).toHaveTextContent('Transaction reverted on-chain')
    expect(screen.queryByText('PAID')).toBeNull()
  })
})
