/**
 * ComparisonTable - VoidPay vs competitors
 * Feature: 012-landing-page
 * Research: Honest comparison builds trust (23% conversion lift)
 */

import Link from 'next/link'

import { CheckIcon, XIcon, MinusIcon } from '@/shared/ui/icons'

import { Heading, Text } from '@/shared/ui/typography'

type ComparisonValue = 'yes' | 'no' | 'partial' | (string & {})

type ComparisonRow = {
  /** Worded so that 'yes' is always the good answer: a check never marks a drawback */
  feature: string
  voidpay: ComparisonValue
  requestNetwork: ComparisonValue
  basenode: ComparisonValue
  traditional: ComparisonValue
}

const PROVIDERS = [
  { key: 'voidpay', name: 'VoidPay', className: 'font-bold text-violet-400' },
  { key: 'requestNetwork', name: 'Request', className: 'font-medium text-zinc-400' },
  { key: 'basenode', name: 'Basenode', className: 'font-medium text-zinc-400' },
  { key: 'traditional', name: 'Traditional', className: 'font-medium text-zinc-400' },
] as const

/**
 * Request Finance: plans and KYB rules from its pricing page, October 2026.
 * Basenode and traditional invoicing: market research, April 2026.
 */
const COMPARISON_DATA: ComparisonRow[] = [
  {
    feature: 'No Sign-up',
    voidpay: 'yes',
    requestNetwork: 'no',
    basenode: 'no',
    traditional: 'no',
  },
  {
    feature: 'No KYC / KYB',
    voidpay: 'yes',
    requestNetwork: 'partial',
    basenode: 'yes',
    traditional: 'no',
  },
  {
    feature: 'Data Storage',
    voidpay: 'None (URL)',
    requestNetwork: 'Centralized',
    basenode: 'Server',
    traditional: 'Server',
  },
  {
    feature: 'Platform Fee',
    voidpay: '$0',
    requestNetwork: '$0–600/mo',
    basenode: 'Freemium',
    traditional: '~6.6%',
  },
  {
    feature: 'Free Invoices',
    voidpay: 'Unlimited',
    requestNetwork: 'Unlimited',
    basenode: '12/year',
    traditional: 'partial',
  },
  {
    feature: 'Settlement Time',
    voidpay: 'Seconds',
    requestNetwork: 'Seconds',
    basenode: 'Seconds',
    traditional: '3-5 days',
  },
  {
    feature: 'Setup Time',
    voidpay: '30 seconds',
    requestNetwork: '~5 minutes',
    basenode: '~2 minutes',
    traditional: '1+ day',
  },
  {
    feature: 'Provider Can’t Read Invoices',
    voidpay: 'Yes*',
    requestNetwork: 'no',
    basenode: 'no',
    traditional: 'no',
  },
  {
    feature: 'Data Survives a Shutdown',
    voidpay: 'yes',
    requestNetwork: 'no',
    basenode: 'no',
    traditional: 'partial',
  },
  {
    feature: 'Self-Hostable',
    voidpay: 'yes',
    requestNetwork: 'no',
    basenode: 'no',
    traditional: 'no',
  },
  {
    feature: 'Multi-Chain',
    voidpay: 'yes',
    requestNetwork: 'yes',
    basenode: 'yes',
    traditional: 'no',
  },
]

const MARKS = {
  yes: { label: 'Yes', Icon: CheckIcon, circle: 'bg-emerald-500/20', icon: 'text-emerald-400' },
  no: { label: 'No', Icon: XIcon, circle: 'bg-red-500/20', icon: 'text-red-400' },
  partial: { label: 'Partly', Icon: MinusIcon, circle: 'bg-amber-500/20', icon: 'text-amber-400' },
} as const

function isMark(value: ComparisonValue): value is keyof typeof MARKS {
  return Object.hasOwn(MARKS, value)
}

function ValueCell({ value }: { value: ComparisonValue }) {
  if (!isMark(value)) return <span className="text-sm text-zinc-300">{value}</span>

  const { label, Icon, circle, icon } = MARKS[value]
  return (
    <span className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full ${circle}`}>
      <Icon className={`h-4 w-4 ${icon}`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function ComparisonTable() {
  return (
    <section className="relative border-t border-zinc-900 bg-zinc-950/10 px-6 py-16 md:py-32">
      <div className="mx-auto max-w-4xl">
        {/* Section header - SEO: competitor comparison keywords */}
        <div className="mb-16 text-center">
          <Heading variant="h1" as="h2" id="comparison-heading" className="mb-4">
            Crypto Invoice Tools Compared
          </Heading>
          <Text variant="large" className="mx-auto max-w-xl text-zinc-400">
            VoidPay vs Request Finance vs Basenode vs Traditional Invoicing
          </Text>
        </div>

        {/* Comparison table - horizontally scrollable on mobile */}
        <div className="relative">
          <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/30">
            <table className="w-full min-w-[640px] table-fixed border-collapse">
              <caption className="sr-only">
                VoidPay, Request Finance, Basenode and traditional invoicing compared
              </caption>
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900/50">
                  <th scope="col" className="px-4 py-4 text-left text-sm font-medium text-zinc-400 md:px-6">
                    Feature
                  </th>
                  {PROVIDERS.map(({ key, name, className }) => (
                    <th key={key} scope="col" className={`px-2 py-4 text-center text-sm ${className}`}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_DATA.map((row) => (
                  <tr key={row.feature} className="border-b border-zinc-800/50 last:border-b-0">
                    <th scope="row" className="px-4 py-4 text-left text-sm font-medium text-zinc-100 md:px-6">
                      {row.feature}
                    </th>
                    {PROVIDERS.map(({ key }) => (
                      <td key={key} className="px-2 py-4 text-center">
                        <ValueCell value={row[key]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-zinc-950 to-transparent md:hidden" aria-hidden="true" />
        </div>

        {/* Disclaimer */}
        <Text variant="small" className="mt-6 text-center text-zinc-400">
          * If you turn on the link preview card, its details (number, amount, token, network, names,
          due date) pass through our server.
        </Text>
        <Text variant="small" className="mt-2 text-center text-zinc-400">
          Based on public documentation: Request as of October 2026, the rest as of April 2026.
          Features may vary.
        </Text>
        <div className="mt-4 text-center">
          <Link
            href="/compare/request-finance"
            className="text-sm text-violet-400 transition-colors hover:text-violet-300"
          >
            See detailed VoidPay vs Request Finance comparison →
          </Link>
        </div>
      </div>
    </section>
  )
}
