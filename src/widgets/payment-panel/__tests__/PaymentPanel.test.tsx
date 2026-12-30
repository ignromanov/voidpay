import { render, screen, userEvent } from '@/shared/lib/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PaymentPanel } from '../ui/PaymentPanel'
import type { Invoice } from '@/shared/lib/invoice-types'

const mockUseIsMobile = vi.hoisted(() => vi.fn(() => false))

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>()
  return { ...actual, useIsMobile: mockUseIsMobile }
})

const mockInvoice: Invoice = {
  invoiceId: 'INV-TEST-001',
  issuedAt: 1704067200,
  dueAt: 1706745600,
  networkId: 1,
  currency: 'USDC',
  tokenAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  decimals: 6,
  from: {
    name: 'Sender',
    walletAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  },
  client: { name: 'Client' },
  items: [{ description: 'Service', quantity: 1, rate: '1500000000' }],
  total: '1500000042',
  magicDust: '42',
}

/** Helper: open "More options" disclosure inside the panel */
async function expandMoreOptions() {
  const toggle = screen.getByTestId('more-options-toggle')
  await userEvent.click(toggle)
}

describe('PaymentPanel', () => {
  describe('network chip', () => {
    it('renders network chip in pending state', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const chip = screen.getByTestId('payment-network-chip')
      expect(chip).toBeInTheDocument()
      expect(chip).toHaveTextContent('Ethereum')
    })

    it('renders network chip in paid state', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      expect(screen.getByTestId('payment-network-chip')).toHaveTextContent('Ethereum')
    })

    it('renders network chip in overdue state', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="overdue" />
      )
      expect(screen.getByTestId('payment-network-chip')).toHaveTextContent('Ethereum')
    })

    it('reflects Arbitrum network', () => {
      const arbInvoice = { ...mockInvoice, networkId: 42161 }
      render(<PaymentPanel invoice={arbInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByTestId('payment-network-chip')).toHaveTextContent('Arbitrum')
    })

    it('reflects Base network', () => {
      const baseInvoice = { ...mockInvoice, networkId: 8453 }
      render(<PaymentPanel invoice={baseInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByTestId('payment-network-chip')).toHaveTextContent('Base')
    })
  })

  describe('pending state', () => {
    it('renders payment panel with data-testid', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByTestId('payment-panel')).toBeInTheDocument()
    })

    it('shows AmountDisplay with correct values', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText('USDC')).toBeInTheDocument()
    })

    it('renders violet gradient bar for pending', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const panel = screen.getByTestId('payment-panel')
      const gradientBar = panel.querySelector('[data-testid="gradient-bar"]')
      expect(gradientBar).toBeInTheDocument()
      expect(gradientBar!.className).toContain('from-violet-500')
    })

    it('shows Magic Dust exact amount when present', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText(/Exact amount/i)).toBeInTheDocument()
    })

    it('renders data-status attribute', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const panel = screen.getByTestId('payment-panel')
      expect(panel.getAttribute('data-status')).toBe('pending')
    })
  })

  describe('paid state', () => {
    it('shows green gradient bar', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).toContain('from-emerald-500')
    })

    it('shows PaidConfirmation with success heading', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      expect(screen.getByText('Payment Successful')).toBeInTheDocument()
    })

    it('does not show ActionSlot when paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        >
          <button>Pay Now</button>
        </PaymentPanel>
      )
      expect(screen.queryByText('Pay Now')).toBeNull()
      expect(screen.queryByText('Connect Wallet to Pay')).toBeNull()
    })

    it('adds emerald border when paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      const panel = screen.getByTestId('payment-panel')
      expect(panel.className).toContain('border-emerald-500/30')
    })

    it('does not show pulse when paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).not.toContain('animate-pulse')
    })
  })

  describe('confirming state', () => {
    it('shows blue gradient bar', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="confirming" txHash="0xabc123" />
      )
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).toContain('from-blue-500')
    })

    it('shows pulse animation', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="confirming" txHash="0xabc123" />
      )
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).toContain('animate-pulse')
    })

    it('shows PaidConfirmation', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="confirming" txHash="0xabc123" />
      )
      expect(screen.getByText('Payment Successful')).toBeInTheDocument()
    })

    it('does not show ActionSlot when confirming', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="confirming" txHash="0xabc123">
          <button>Pay Now</button>
        </PaymentPanel>
      )
      expect(screen.queryByText('Pay Now')).toBeNull()
    })

    it('does not show error banner when confirming', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="confirming"
          txHash="0xabc123"
          error="Some error"
          onDismissError={() => {}}
        />
      )
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('overdue state', () => {
    it('shows red gradient bar', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="overdue" />)
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).toContain('from-red-500')
    })

    it('shows ExpiredState with expired message', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="overdue" />)
      expect(screen.getByText('This invoice has expired')).toBeInTheDocument()
    })

    it('does not show ActionSlot when overdue', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="overdue">
          <button>Pay Now</button>
        </PaymentPanel>
      )
      expect(screen.queryByText('Pay Now')).toBeNull()
      expect(screen.queryByText('Connect Wallet to Pay')).toBeNull()
    })
  })

  describe('action slot (US4)', () => {
    it('renders children in ActionSlot when pending', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending">
          <button>Pay Now</button>
        </PaymentPanel>
      )
      expect(screen.getByText('Pay Now')).toBeInTheDocument()
    })

    it('shows default prompt when no children on pending', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText('Connect Wallet to Pay')).toBeInTheDocument()
    })
  })

  describe('error banner (US5)', () => {
    it('shows error banner when error prop is set on pending', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          error="Transaction failed"
          onDismissError={() => {}}
        />
      )
      expect(screen.getByText('Transaction failed')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('fires onDismissError when error is dismissed', async () => {
      const onDismiss = vi.fn()
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          error="Test error"
          onDismissError={onDismiss}
        />
      )
      const dismissButton = screen.getByRole('button', { name: /dismiss/i })
      await userEvent.click(dismissButton)
      expect(onDismiss).toHaveBeenCalledOnce()
    })

    it('does not show error banner when no error', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('does not show error banner when paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
          error="Some error"
          onDismissError={() => {}}
        />
      )
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('QR code button', () => {
    it('renders Show QR button when pending', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByRole('button', { name: /show qr/i })).toBeInTheDocument()
    })

    it('hides Show QR button when status is paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      expect(screen.queryByRole('button', { name: /show qr/i })).toBeNull()
    })

    it('hides Show QR button when status is overdue', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="overdue" />)
      expect(screen.queryByRole('button', { name: /show qr/i })).toBeNull()
    })

    it('Show QR button is always visible on all screen sizes', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const btn = screen.getByRole('button', { name: /show qr/i })
      expect(btn.className).not.toContain('hidden')
    })
  })

  describe('footer', () => {
    it('renders Download PDF button (enabled)', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const downloadBtn = screen.getByRole('button', { name: /download pdf/i })
      expect(downloadBtn).toBeInTheDocument()
      expect(downloadBtn).not.toBeDisabled()
    })

    it('renders Report abuse button', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const reportBtn = screen.getByRole('button', { name: /report abuse/i })
      expect(reportBtn).toBeInTheDocument()
    })

    it('Report button opens mailto link', async () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const reportBtn = screen.getByRole('button', { name: /report abuse/i })
      const hrefSpy = vi.spyOn(window.location, 'href', 'set')
      await userEvent.click(reportBtn)
      expect(hrefSpy).toHaveBeenCalledWith(
        expect.stringContaining('mailto:abuse@voidpay.xyz')
      )
      hrefSpy.mockRestore()
    })

    it('renders View Tx link in footer when paid', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      const link = screen.getByRole('link', { name: /view tx/i })
      expect(link).toBeInTheDocument()
    })

    it('does not render View Tx link in footer when pending', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByRole('link', { name: /view tx/i })).toBeNull()
    })

    it('renders gradient separator', () => {
      const { container } = render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />
      )
      const separator = container.querySelector('.via-zinc-800')
      expect(separator).toBeInTheDocument()
    })
  })

  describe('edge cases', () => {
    it('calculates total from items when no total field', () => {
      const invoiceNoTotal: Invoice = {
        ...mockInvoice,
        total: undefined,
        magicDust: undefined,
      }
      render(<PaymentPanel invoice={invoiceNoTotal} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText('Manual verification required')).toBeInTheDocument()
    })

    it('handles decimals=0', () => {
      const integerInvoice: Invoice = {
        ...mockInvoice,
        decimals: 0,
        total: '100',
        magicDust: '5',
      }
      render(<PaymentPanel invoice={integerInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText('Exact amount:')).toBeInTheDocument()
    })

    it('handles magicDust in total but magicDust field absent', () => {
      const noMagicDust: Invoice = {
        ...mockInvoice,
        total: '1500000000',
        magicDust: undefined,
      }
      render(<PaymentPanel invoice={noMagicDust} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText('Manual verification required')).toBeInTheDocument()
    })

    it('defaults unknown status to pending behavior', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status={'unknown' as any}
        />
      )
      expect(screen.getByText('Exact amount:')).toBeInTheDocument()
    })

    it('renders paid state without txHash with fallback', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
        />
      )
      const panel = screen.getByTestId('payment-panel')
      expect(panel.getAttribute('data-status')).toBe('paid')
      expect(screen.queryByText('Payment Successful')).toBeNull()
      expect(screen.getByTestId('paid-fallback')).toBeInTheDocument()
      expect(screen.getByText('Payment detected')).toBeInTheDocument()
      expect(screen.getByText('Verifying transaction...')).toBeInTheDocument()
    })
  })

  describe('secondary actions: horizontal row', () => {
    it("renders I've paid and Check payment side-by-side when both provided", () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onIvePaid={vi.fn()}
          onCheckPayment={vi.fn()}
        />
      )
      expect(screen.getByTestId('ive-paid-button')).toBeInTheDocument()
      expect(screen.getByTestId('check-payment-button')).toBeInTheDocument()
      // Both should share a flex parent
      const ivePaid = screen.getByTestId('ive-paid-button')
      const check = screen.getByTestId('check-payment-button')
      expect(ivePaid.parentElement).toBe(check.parentElement)
    })

    it("renders only I've paid when onCheckPayment is not provided", () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" onIvePaid={vi.fn()} />
      )
      expect(screen.getByTestId('ive-paid-button')).toBeInTheDocument()
      expect(screen.queryByTestId('check-payment-button')).toBeNull()
    })

    it("does not render I've paid button when onIvePaid is not provided", () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByTestId('ive-paid-button')).toBeNull()
    })

    it("does not render I've paid button for paid status", () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
          onIvePaid={vi.fn()}
        />
      )
      expect(screen.queryByTestId('ive-paid-button')).toBeNull()
    })

    it("calls onIvePaid when button is clicked", async () => {
      const onIvePaid = vi.fn()
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" onIvePaid={onIvePaid} />
      )
      await userEvent.click(screen.getByTestId('ive-paid-button'))
      expect(onIvePaid).toHaveBeenCalledOnce()
    })

    it('calls onCheckPayment when button is clicked', async () => {
      const onCheckPayment = vi.fn()
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onCheckPayment={onCheckPayment}
        />
      )
      await userEvent.click(screen.getByTestId('check-payment-button'))
      expect(onCheckPayment).toHaveBeenCalledOnce()
    })

    it('is disabled and shows countdown when cooldownUntil is in the future', () => {
      const cooldownUntil = Date.now() + 25_000
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onCheckPayment={vi.fn()}
          cooldownUntil={cooldownUntil}
        />
      )
      const btn = screen.getByTestId('check-payment-button')
      expect(btn).toBeDisabled()
      expect(btn.textContent).toMatch(/\d+s/)
    })

    it('is enabled when cooldownUntil is in the past', () => {
      const cooldownUntil = Date.now() - 1000
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onCheckPayment={vi.fn()}
          cooldownUntil={cooldownUntil}
        />
      )
      const btn = screen.getByTestId('check-payment-button')
      expect(btn).not.toBeDisabled()
      expect(btn.textContent).toContain('Check')
    })

    it('does not render Check payment button for paid status', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
          onCheckPayment={vi.fn()}
        />
      )
      expect(screen.queryByTestId('check-payment-button')).toBeNull()
    })
  })

  describe('tertiary actions: "More options" disclosure', () => {
    it('renders "More" toggle when watch or verify is provided', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
        />
      )
      expect(screen.getByTestId('more-options-toggle')).toBeInTheDocument()
      expect(screen.getByText('More')).toBeInTheDocument()
    })

    it('does not render "More options" when neither watch nor verify is provided', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByTestId('more-options-toggle')).toBeNull()
    })

    it('has aria-expanded=false by default', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      const toggle = screen.getByTestId('more-options-toggle')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
    })

    it('expands on click and sets aria-expanded=true', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
        />
      )
      const toggle = screen.getByTestId('more-options-toggle')
      await userEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(screen.getByTestId('start-watching-button')).toBeInTheDocument()
    })

    it('collapses on second click', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
        />
      )
      const toggle = screen.getByTestId('more-options-toggle')
      await userEvent.click(toggle)
      expect(screen.getByTestId('start-watching-button')).toBeInTheDocument()
      await userEvent.click(toggle)
      expect(screen.queryByTestId('start-watching-button')).toBeNull()
    })
  })

  describe('Watch for payment toggle (inside More options)', () => {
    it('renders Watch for payment button after expanding More options', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
        />
      )
      await expandMoreOptions()
      expect(screen.getByTestId('start-watching-button')).toBeInTheDocument()
      expect(screen.getByText('Watch for payment')).toBeInTheDocument()
    })

    it('calls onStartWatching when Watch for payment is clicked', async () => {
      const onStartWatching = vi.fn()
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={onStartWatching}
        />
      )
      await expandMoreOptions()
      await userEvent.click(screen.getByTestId('start-watching-button'))
      expect(onStartWatching).toHaveBeenCalledOnce()
    })

    it('shows Stop watching button and PollingStatus when pollingMode is watching', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
          onStopWatching={vi.fn()}
          pollingMode="watching"
        />
      )
      await expandMoreOptions()
      expect(screen.getByTestId('stop-watching-button')).toBeInTheDocument()
      expect(screen.getByText('Watching...')).toBeInTheDocument()
      expect(screen.getByText('Watching for payment...')).toBeInTheDocument()
    })

    it('calls onStopWatching when Stop watching is clicked', async () => {
      const onStopWatching = vi.fn()
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onStartWatching={vi.fn()}
          onStopWatching={onStopWatching}
          pollingMode="watching"
        />
      )
      await expandMoreOptions()
      await userEvent.click(screen.getByTestId('stop-watching-button'))
      expect(onStopWatching).toHaveBeenCalledOnce()
    })

    it('does not render Watch button for paid status', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
          onStartWatching={vi.fn()}
        />
      )
      expect(screen.queryByTestId('more-options-toggle')).toBeNull()
      expect(screen.queryByTestId('start-watching-button')).toBeNull()
    })
  })

  describe('PollingStatus filtering', () => {
    it('does not show PollingStatus when pollingMode is auto-check', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" pollingMode="auto-check" />)
      expect(screen.queryByText('Checking...')).toBeNull()
    })

    it('shows searching state inline for aggressive mode', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          pollingMode="aggressive"
          onIvePaid={vi.fn()}
          onStopPolling={vi.fn()}
        />
      )
      // Aggressive mode shows "Searching..." inline in the I've paid button, not as standalone PollingStatus
      expect(screen.getByText('Searching...')).toBeInTheDocument()
    })

    it('shows PollingStatus for watching mode', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" pollingMode="watching" />)
      expect(screen.getByText('Watching for payment...')).toBeInTheDocument()
    })

    it('does not show PollingStatus for idle mode', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" pollingMode="idle" />)
      expect(screen.queryByText('Checking...')).toBeNull()
      expect(screen.queryByText('Watching for payment...')).toBeNull()
    })
  })

  describe('Single PollingStatus render', () => {
    it('renders only one PollingStatus when both onIvePaid and watching are active', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onIvePaid={vi.fn()}
          onStartWatching={vi.fn()}
          onStopWatching={vi.fn()}
          pollingMode="watching"
        />
      )
      const watchingTexts = screen.getAllByText('Watching for payment...')
      expect(watchingTexts).toHaveLength(1)
    })
  })

  describe('Verify by txHash (inside More options)', () => {
    it('shows txHash input and verify button after expanding More options', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      expect(screen.getByTestId('txhash-input')).toBeInTheDocument()
      expect(screen.getByText('Verify by transaction hash')).toBeInTheDocument()
    })

    it('does not render when onVerifyTxHash is not provided', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByTestId('more-options-toggle')).toBeNull()
    })

    it('Verify button is disabled with invalid txHash input', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      await userEvent.type(screen.getByTestId('txhash-input'), 'not-a-hash')
      expect(screen.getByTestId('verify-txhash-button')).toBeDisabled()
    })

    it('shows helper text for invalid input', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      await userEvent.type(screen.getByTestId('txhash-input'), 'bad')
      expect(screen.getByText(/Enter a valid 66-character/)).toBeInTheDocument()
    })

    it('shows default helper text when input is empty', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      expect(screen.getByText(/Paste a transaction hash/)).toBeInTheDocument()
    })

    it('Verify button is enabled with valid 0x + 64 hex chars', async () => {
      const validHash = '0x' + 'a'.repeat(64)
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      await userEvent.type(screen.getByTestId('txhash-input'), validHash)
      expect(screen.getByTestId('verify-txhash-button')).not.toBeDisabled()
    })

    it('calls onVerifyTxHash with txHash when Verify is clicked', async () => {
      const validHash = '0x' + 'b'.repeat(64)
      const onVerifyTxHash = vi.fn()
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={onVerifyTxHash}
        />
      )
      await expandMoreOptions()
      await userEvent.type(screen.getByTestId('txhash-input'), validHash)
      await userEvent.click(screen.getByTestId('verify-txhash-button'))
      expect(onVerifyTxHash).toHaveBeenCalledWith({ txHash: validHash })
    })

    it('does not render for paid status', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
          onVerifyTxHash={vi.fn()}
        />
      )
      expect(screen.queryByTestId('more-options-toggle')).toBeNull()
    })

    it('txHash input has visible label', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      const input = screen.getByTestId('txhash-input')
      const label = screen.getByText('Verify by transaction hash')
      expect(label.tagName).toBe('LABEL')
      expect(label.getAttribute('for')).toBe(input.getAttribute('id'))
    })

    it('txHash input has aria-describedby for helper text', async () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          onVerifyTxHash={vi.fn()}
        />
      )
      await expandMoreOptions()
      const input = screen.getByTestId('txhash-input')
      expect(input.getAttribute('aria-describedby')).toBe('txhash-hint')
    })
  })

  describe('mobile layout (AC-10)', () => {
    beforeEach(() => { mockUseIsMobile.mockReturnValue(true) })
    afterEach(() => { mockUseIsMobile.mockReturnValue(false) })

    it('renders WalletDeepLinkButtons in pending state on mobile', () => {
      const { tokenAddress: _omitted, ...withoutToken } = mockInvoice
      const nativeInvoice = { ...withoutToken, currency: 'ETH', decimals: 18 }
      render(<PaymentPanel invoice={nativeInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByRole('link', { name: /metamask/i })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /use a different wallet/i })).toBeInTheDocument()
    })

    it('MetaMask deep-link appears before ActionSlot content in DOM (tier-1 above WalletConnect)', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      const mmLink = screen.getByRole('link', { name: /metamask/i })
      const actionSlot = screen.getByText('Connect Wallet to Pay')
      // actionSlot must follow mmLink in DOM order
      expect(
        mmLink.compareDocumentPosition(actionSlot) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it('shows WC iOS note on mobile pending', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText(/WalletConnect requires manually returning/i)).toBeInTheDocument()
    })

    it('does not render WalletDeepLinkButtons on desktop (isMobile=false)', () => {
      mockUseIsMobile.mockReturnValue(false)
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.queryByRole('link', { name: /metamask/i })).toBeNull()
    })

    it('does not render WalletDeepLinkButtons when paid', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="paid" txHash="0xabc123" />
      )
      expect(screen.queryByRole('link', { name: /metamask/i })).toBeNull()
    })
  })

  describe('accessibility', () => {
    it('error banner has role="alert"', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          error="Network error"
          onDismissError={() => {}}
        />
      )
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('dismiss button has aria-label', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="pending"
          error="Test"
          onDismissError={() => {}}
        />
      )
      expect(screen.getByRole('button', { name: /dismiss/i })).toBeInTheDocument()
    })

    it('MagicDustBadge renders for pending state with dust', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByText(/Exact amount/i)).toBeInTheDocument()
    })

    it('Download PDF button has aria-label', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByRole('button', { name: /download pdf/i })).toBeInTheDocument()
    })

    it('Report abuse button has aria-label', () => {
      render(<PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" />)
      expect(screen.getByRole('button', { name: /report abuse/i })).toBeInTheDocument()
    })

    it('View Tx link opens in new tab', () => {
      render(
        <PaymentPanel
          invoice={mockInvoice}
          contentHash="test-content-hash"
          status="paid"
          txHash="0xabc123"
        />
      )
      const link = screen.getByRole('link', { name: /view tx/i })
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    })

    it("I've paid button has descriptive aria-label", () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="pending" onIvePaid={vi.fn()} />
      )
      const btn = screen.getByTestId('ive-paid-button')
      expect(btn.getAttribute('aria-label')).toContain('already paid')
    })

    it('gradient bar respects reduced motion', () => {
      render(
        <PaymentPanel invoice={mockInvoice} contentHash="test-content-hash" status="confirming" txHash="0xabc123" />
      )
      const gradientBar = screen.getByTestId('gradient-bar')
      expect(gradientBar.className).toContain('motion-safe:animate-pulse')
      // Must NOT have bare `animate-pulse` without `motion-safe:` prefix
      expect(gradientBar.className).not.toMatch(/(?<!motion-safe:)animate-pulse/)
    })

    it('renders unverified-token-warning for unknown tokenAddress', () => {
      render(
        <PaymentPanel
          invoice={{
            ...mockInvoice,
            tokenAddress: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
          }}
          contentHash="test-content-hash"
          status="pending"
        />
      )
      const warning = screen.getByTestId('unverified-token-warning')
      expect(warning).toHaveAttribute('role', 'alert')
    })

    it('says what is really sent when a native invoice is labeled as a token', () => {
      const { tokenAddress: _omitted, ...withoutToken } = mockInvoice
      render(
        <PaymentPanel
          invoice={{ ...withoutToken, decimals: 18, total: '1000000000000000000000', magicDust: '0' }}
          contentHash="test-content-hash"
          status="pending"
        />
      )
      const warning = screen.getByTestId('unverified-token-warning')
      expect(warning).toHaveTextContent('Paying it sends 1,000.00 ETH on Ethereum, not USDC')
    })

    it('does not render unverified-token-warning for a legacy Polygon MATIC invoice', () => {
      const { tokenAddress: _omitted, ...withoutToken } = mockInvoice
      render(
        <PaymentPanel
          invoice={{ ...withoutToken, networkId: 137, currency: 'MATIC', decimals: 18 }}
          contentHash="test-content-hash"
          status="pending"
        />
      )
      expect(screen.queryByTestId('unverified-token-warning')).not.toBeInTheDocument()
    })

    it('does not render unverified-token-warning for verified tokenAddress', () => {
      render(
        <PaymentPanel
          invoice={{
            ...mockInvoice,
            tokenAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          }}
          contentHash="test-content-hash"
          status="pending"
        />
      )
      expect(screen.queryByTestId('unverified-token-warning')).not.toBeInTheDocument()
    })
  })
})
