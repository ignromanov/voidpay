import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import { ComparisonTable } from '../ComparisonTable'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

describe('ComparisonTable', () => {
  describe('rendering', () => {
    it('renders section heading', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Crypto Invoice Tools Compared')).toBeInTheDocument()
    })

    it('renders subheading with competitors', () => {
      render(<ComparisonTable />)

      expect(
        screen.getByText('VoidPay vs Request Finance vs Basenode vs Traditional Invoicing')
      ).toBeInTheDocument()
    })

    it('renders table header with all providers', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Feature')).toBeInTheDocument()
      expect(screen.getByText('VoidPay')).toBeInTheDocument()
      expect(screen.getByText('Request')).toBeInTheDocument()
      expect(screen.getByText('Basenode')).toBeInTheDocument()
      expect(screen.getByText('Traditional')).toBeInTheDocument()
    })

    it('renders disclaimer text', () => {
      render(<ComparisonTable />)

      expect(
        screen.getByText(/Request as of October 2026, the rest as of April 2026/)
      ).toBeInTheDocument()
    })

    it('renders link to detailed comparison page', () => {
      render(<ComparisonTable />)
      const link = screen.getByRole('link', { name: /detailed.*comparison/i })
      expect(link).toHaveAttribute('href', '/compare/request-finance')
    })
  })

  describe('comparison features', () => {
    it('displays the No Sign-up feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('No Sign-up')).toBeInTheDocument()
    })

    it('displays the No KYC / KYB feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('No KYC / KYB')).toBeInTheDocument()
    })

    it('displays Data Storage feature with custom values', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Data Storage')).toBeInTheDocument()
      expect(screen.getByText('None (URL)')).toBeInTheDocument()
      expect(screen.getByText('Centralized')).toBeInTheDocument()
      // Server appears twice (Basenode and Traditional)
      expect(screen.getAllByText('Server')).toHaveLength(2)
    })

    it('displays Platform Fee feature with values', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Platform Fee')).toBeInTheDocument()
      expect(screen.getByText('$0')).toBeInTheDocument()
      expect(screen.getByText('$0–600/mo')).toBeInTheDocument()
      expect(screen.getByText('Freemium')).toBeInTheDocument()
      expect(screen.getByText('~6.6%')).toBeInTheDocument()
    })

    it('displays Free Invoices feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Free Invoices')).toBeInTheDocument()
      // VoidPay and the free plan of Request
      expect(screen.getAllByText('Unlimited')).toHaveLength(2)
      expect(screen.getByText('12/year')).toBeInTheDocument()
    })

    it('displays Settlement Time feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Settlement Time')).toBeInTheDocument()
      // 'Seconds' appears for VoidPay, Request, and Basenode
      expect(screen.getAllByText('Seconds')).toHaveLength(3)
      expect(screen.getByText('3-5 days')).toBeInTheDocument()
    })

    it('displays Setup Time feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Setup Time')).toBeInTheDocument()
      expect(screen.getByText('30 seconds')).toBeInTheDocument()
      expect(screen.getByText('~5 minutes')).toBeInTheDocument()
      expect(screen.getByText('~2 minutes')).toBeInTheDocument()
      expect(screen.getByText('1+ day')).toBeInTheDocument()
    })

    it('does not overclaim privacy or offline work', () => {
      render(<ComparisonTable />)

      expect(screen.queryByText('Maximum')).not.toBeInTheDocument()
      expect(screen.queryByText('Works Offline')).not.toBeInTheDocument()
      // The one exception to "can't read" is spelled out under the table
      expect(screen.getByText('Yes*')).toBeInTheDocument()
      expect(screen.getByText(/If you turn on the link preview card/)).toBeInTheDocument()
    })

    it('displays Self-Hostable feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Self-Hostable')).toBeInTheDocument()
    })

    it('displays Multi-Chain feature', () => {
      render(<ComparisonTable />)

      expect(screen.getByText('Multi-Chain')).toBeInTheDocument()
    })
  })

  describe('value cells', () => {
    it('renders check icons for yes values', () => {
      const { container } = render(<ComparisonTable />)

      // Check icons have specific classes
      const checkIcons = container.querySelectorAll('.text-emerald-400')
      expect(checkIcons.length).toBeGreaterThan(0)
    })

    it('renders X icons for no values', () => {
      const { container } = render(<ComparisonTable />)

      // X icons have specific classes
      const xIcons = container.querySelectorAll('.text-red-400')
      expect(xIcons.length).toBeGreaterThan(0)
    })

    it('renders minus icons for partial values', () => {
      const { container } = render(<ComparisonTable />)

      // Minus icons have specific classes
      const minusIcons = container.querySelectorAll('.text-amber-400')
      expect(minusIcons.length).toBeGreaterThan(0)
    })
  })

  describe('accessibility', () => {
    it.each(['No Sign-up', 'No KYC / KYB'])('marks "%s" as an advantage of VoidPay', (feature) => {
      render(<ComparisonTable />)

      const row = screen.getByRole('rowheader', { name: feature }).closest('tr')!
      expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('Yes')
    })

    it('gives every cell a text, not only an icon', () => {
      render(<ComparisonTable />)

      const cells = screen.getAllByRole('cell')
      expect(cells.length).toBeGreaterThan(0)
      cells.forEach((cell) => expect(cell.textContent).not.toBe(''))
    })

    it('has accessible heading id', () => {
      render(<ComparisonTable />)

      const heading = screen.getByRole('heading', { name: 'Crypto Invoice Tools Compared' })
      expect(heading).toHaveAttribute('id', 'comparison-heading')
    })
  })
})
