import { render, screen, waitFor } from '@/shared/lib/test-utils'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Stable mock store state — hoisted so it's available inside vi.mock factories
const mockStoreState = vi.hoisted(() => ({
  addInvoice: vi.fn(),
  trackView: vi.fn(),
  getInvoice: vi.fn(),
  setTxHash: vi.fn(),
  setError: vi.fn(),
  invoices: [] as never[],
}))

// Mock dependencies before importing component
vi.mock('@/shared/lib/hooks', () => ({
  useHashFragment: vi.fn(() => ''),
  useHydrated: vi.fn(() => true),
  useIsMobile: vi.fn(() => false),
}))

// Mock useReducedMotion used by VoidLogo
vi.mock('@/shared/ui/hooks/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => false),
}))

vi.mock('@/features/invoice-codec', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/invoice-codec')>()
  return {
    ...actual,
    parseInvoiceHash: vi.fn(() => Promise.resolve({ success: false as const, error: new Error('Mock not configured') })),
  }
})

vi.mock('@/entities/invoice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/entities/invoice')>()
  const hook = vi.fn((selector?: (s: typeof mockStoreState) => unknown) => {
    if (typeof selector === 'function') return selector(mockStoreState)
    return mockStoreState
  })
  // Static methods used by usePaymentPolling
  ;(hook as unknown as Record<string, unknown>).getState = () => mockStoreState
  ;(hook as unknown as Record<string, unknown>).persist = {
    hasHydrated: () => true,
    onFinishHydration: vi.fn(),
  }
  return {
    ...actual,
    useTrackedInvoiceStore: hook,
  }
})

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
  })),
}))

// Import mocked modules for manipulation
import { useHashFragment } from '@/shared/lib/hooks'
import { parseInvoiceHash } from '@/features/invoice-codec'
import { useTrackedInvoiceStore } from '@/entities/invoice'
import { useRouter } from 'next/navigation'

// Import component under test
import { PayWorkspace } from '../PayWorkspace'

// Test fixtures matching Invoice schema
const VALID_INVOICE = {
  invoiceId: 'INV-001',
  from: {
    name: 'Test Sender',
    email: 'sender@test.com',
    walletAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  },
  client: {
    name: 'Test Client',
    email: 'client@test.com',
  },
  items: [
    { description: 'Service', quantity: 1, rate: '100' },
  ],
  currency: 'USDC',
  decimals: 6,
  networkId: 42161, // Arbitrum
  issuedAt: 1706745600, // 2026-02-01
  dueAt: 1707955200, // 2026-02-15
}

describe('PayWorkspace', () => {
  const mockRouter = { push: vi.fn() }
  const mockAddInvoice = vi.fn()
  const mockTrackView = vi.fn()
  const mockGetInvoice = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useRouter).mockReturnValue(mockRouter as unknown as ReturnType<typeof useRouter>)
    // Sync test-local mocks into the shared store state
    mockStoreState.addInvoice = mockAddInvoice
    mockStoreState.trackView = mockTrackView
    mockStoreState.getInvoice = mockGetInvoice
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  describe('US1: View Invoice from Shared Link', () => {
    describe('Loading state (hydration)', () => {
      it('shows skeleton when hash is empty (SSR hydration)', () => {
        vi.mocked(useHashFragment).mockReturnValue('')

        render(<PayWorkspace />)

        // Should show loading indicator during hydration
        expect(screen.getByTestId('pay-workspace-skeleton')).toBeInTheDocument()
      })
    })

    describe('Valid invoice decoding', () => {
      it('decodes valid hash and displays invoice', async () => {
        vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
        vi.mocked(parseInvoiceHash).mockResolvedValue({
          success: true,
          data: VALID_INVOICE,
          contentHash: 'mock-content-hash',
        })

        render(<PayWorkspace />)

        await waitFor(() => {
          // Invoice content should be visible (invoice ID shown as #INV-001)
          expect(screen.getByText(/INV-001/)).toBeInTheDocument()
        })
      })

      it.each([
        ['warns when the ?og= preview shows another amount', '?og=INV-001_10.00_USDC_arb', true],
        ['stays quiet without a preview', '', false],
      ])('%s', async (_label, search, warned) => {
        window.history.replaceState(null, '', `/pay${search}`)
        vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
        vi.mocked(parseInvoiceHash).mockResolvedValue({
          success: true,
          data: VALID_INVOICE,
          contentHash: 'mock-content-hash',
        })

        render(<PayWorkspace />)

        await screen.findByText(/INV-001/)
        await waitFor(() => {
          expect(!!screen.queryByText(/preview card on this link shows a different amount/)).toBe(warned)
        })
        window.history.replaceState(null, '', '/pay')
      })

      it('displays invoice from/client information', async () => {
        vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
        vi.mocked(parseInvoiceHash).mockResolvedValue({
          success: true,
          data: VALID_INVOICE,
          contentHash: 'mock-content-hash',
        })

        render(<PayWorkspace />)

        await waitFor(() => {
          expect(screen.getByText('Test Sender')).toBeInTheDocument()
          expect(screen.getByText('Test Client')).toBeInTheDocument()
        })
      })
    })

    describe('Network data attribute', () => {
      it('sets data-network attribute from decoded invoice networkId', async () => {
        vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
        vi.mocked(parseInvoiceHash).mockResolvedValue({
          success: true,
          data: { ...VALID_INVOICE, networkId: 42161 }, // Arbitrum
          contentHash: 'mock-content-hash',
        })

        render(<PayWorkspace />)

        await waitFor(() => {
          // Content container should have data-network for theme coordination
          const container = screen.getByTestId('invoice-preview-clickable').closest('[data-network]')
          expect(container).toHaveAttribute('data-network', '42161')
        })
      })

      it('sets data-network for Ethereum chainId 1', async () => {
        vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
        vi.mocked(parseInvoiceHash).mockResolvedValue({
          success: true,
          data: { ...VALID_INVOICE, networkId: 1 }, // Ethereum
          contentHash: 'mock-content-hash',
        })

        render(<PayWorkspace />)

        await waitFor(() => {
          const container = screen.getByTestId('invoice-preview-clickable').closest('[data-network]')
          expect(container).toHaveAttribute('data-network', '1')
        })
      })
    })
  })

  describe('US2: Fullscreen Invoice Preview', () => {
    it('opens InvoicePreviewModal when invoice is clicked', async () => {
      const user = userEvent.setup()
      vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: true,
        data: VALID_INVOICE,
        contentHash: 'mock-content-hash',
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(screen.getByText(/INV-001/)).toBeInTheDocument()
      })

      // Click on the invoice (inner element with tabIndex=0)
      const invoiceWrapper = screen.getByTestId('invoice-preview-clickable')
      const clickableInvoice = invoiceWrapper.querySelector('[tabindex="0"]')
      expect(clickableInvoice).toBeInTheDocument()
      await user.click(clickableInvoice!)

      // Modal should be open (Radix Dialog uses role="dialog")
      await waitFor(() => {
        // Look for the modal container or fullscreen dialog
        expect(screen.getAllByText(/INV-001/).length).toBeGreaterThan(1)
      })
    })

    it('closes modal when close button is clicked', async () => {
      const user = userEvent.setup()
      vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: true,
        data: VALID_INVOICE,
        contentHash: 'mock-content-hash',
      })

      render(<PayWorkspace />)

      // Wait for invoice to render
      await waitFor(() => {
        expect(screen.getByText(/INV-001/)).toBeInTheDocument()
      })
      // Click on the invoice wrapper (has tabIndex=0 for accessibility)
      const invoiceWrapper = screen.getByTestId('invoice-preview-clickable')
      const clickableInvoice = invoiceWrapper.querySelector('[tabindex="0"]')
      expect(clickableInvoice).toBeInTheDocument()
      await user.click(clickableInvoice!)

      // Wait for modal to open
      await waitFor(() => {
        expect(screen.getAllByText(/INV-001/).length).toBeGreaterThan(1)
      })

      // Find and click close button (X button in modal)
      const closeButtons = screen.getAllByRole('button')
      const closeButton = closeButtons.find(
        (btn) => btn.getAttribute('aria-label')?.includes('close') ||
                 btn.textContent?.toLowerCase().includes('close')
      )

      if (closeButton) {
        await user.click(closeButton)
      } else {
        // Click outside to close (Radix overlay)
        await user.keyboard('{Escape}')
      }

      // Modal should be closed (back to single invoice display)
      await waitFor(() => {
        expect(screen.getAllByText(/INV-001/).length).toBe(1)
      })
    })
  })

  describe('US3: Handle Invalid Invoice URLs', () => {
    it('shows EMPTY_HASH error when hash is missing after hydration timeout', async () => {
      vi.mocked(useHashFragment).mockReturnValue('')

      render(<PayWorkspace />)

      // After hydration timeout, should show error
      await waitFor(() => {
        expect(screen.getByText('No Invoice Data')).toBeInTheDocument()
      }, { timeout: 2000 })
    })

    it('shows INVALID_FORMAT error for malformed hash', async () => {
      vi.mocked(useHashFragment).mockReturnValue('invalid_hash')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: false,
        error: new Error('Invalid format'),
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(screen.getByText('Invalid Invoice Link')).toBeInTheDocument()
      })
    })

    it('shows CORRUPTED_DATA error for corrupted hash', async () => {
      vi.mocked(useHashFragment).mockReturnValue('H_corrupted')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: false,
        error: new Error('Data corrupted'),
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(screen.getByText('Corrupted Data')).toBeInTheDocument()
      })
    })

    it('navigates to home when Return Home button is clicked', async () => {
      const user = userEvent.setup()
      vi.mocked(useHashFragment).mockReturnValue('invalid')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: false,
        error: new Error('Invalid'),
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(screen.getByText('Invalid Invoice Link')).toBeInTheDocument()
      })

      const returnHomeButton = screen.getByRole('button', { name: /return home/i })
      await user.click(returnHomeButton)

      expect(mockRouter.push).toHaveBeenCalledWith('/')
    })

    it('renders error screen with data-network attribute', async () => {
      vi.mocked(useHashFragment).mockReturnValue('invalid')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: false,
        error: new Error('Invalid'),
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        // Error screen should be visible (NetworkBackground is in root layout)
        expect(screen.getByTestId('decode-error-screen')).toBeInTheDocument()
        // Container should have data-network for theme coordination
        const container = screen.getByTestId('decode-error-screen').closest('[data-network]')
        expect(container).toBeInTheDocument()
      })
    })
  })

  describe('US5: Track Viewed Invoices', () => {
    it('calls trackView on successful decode', async () => {
      vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: true,
        data: VALID_INVOICE,
        contentHash: 'mock-content-hash',
      })
      mockGetInvoice.mockReturnValue(undefined)

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(mockStoreState.trackView).toHaveBeenCalledWith(
          expect.objectContaining({
            contentHash: expect.any(String),
            invoiceId: 'INV-001',
            source: 'received',
            viewedAt: expect.any(String),
            invoiceUrl: expect.stringContaining('/pay#H_valid_hash'),
          })
        )
      })
    })

    it('calls trackView as upsert even when invoice already exists', async () => {
      vi.mocked(useHashFragment).mockReturnValue('H_valid_hash')
      vi.mocked(parseInvoiceHash).mockResolvedValue({
        success: true,
        data: VALID_INVOICE,
        contentHash: 'mock-content-hash',
      })
      mockGetInvoice.mockReturnValue({
        invoiceId: 'INV-001',
        invoiceUrl: '/pay#mock_encoded',
        source: 'received',
        createdAt: '2026-02-01T00:00:00Z',
      })

      render(<PayWorkspace />)

      await waitFor(() => {
        expect(screen.getByText(/INV-001/)).toBeInTheDocument()
      })

      expect(mockStoreState.trackView).toHaveBeenCalledWith(
        expect.objectContaining({
          contentHash: expect.any(String),
          invoiceId: 'INV-001',
          source: 'received',
        })
      )
    })
  })
})
