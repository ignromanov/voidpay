/**
 * FAQ content for landing page
 * Feature: 012-landing-page
 * SEO: Used for JSON-LD FAQPage schema
 */

import type { FaqItem } from '@/shared/lib/faq-types'

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Is VoidPay really free?',
    answer:
      "Yes, forever. We don't store your data on any server, so there's nothing to charge for. You only pay network gas fees when sending payments.",
  },
  {
    question: "Why don't you have a token?",
    answer:
      "Because we're a tool, not speculation. VoidPay does one thing: invoices. No governance token, no staking, no 'utility' gimmicks. Just send the link.",
  },
  {
    question: 'What if VoidPay shuts down?',
    answer:
      "Your invoices keep working. The data is in the URL, not on our servers. You can even self-host VoidPay — it's open source.",
  },
  {
    question: 'Can I self-host this?',
    answer:
      "Yes. Clone the repo, deploy anywhere. We're just a Next.js app — no database, no lock-in. If we disappear, you don't.",
  },
  {
    question: 'Do you collect any data?',
    answer:
      "Not your invoices. They live in the part of the link after #, which browsers never send to a server. The one exception is yours to choose: if you turn on the link preview card, its invoice number, amount, token, network, names and due date pass through our server. We use cookie-free analytics to understand how people use VoidPay (page views, button clicks), but we never track amounts, wallet addresses, or personal data. You can opt out anytime via the eye icon in the footer.",
  },
  {
    question: 'What happens if the link breaks?',
    answer:
      "It can't break. Your invoice data IS the link — it's encoded directly in the URL. As long as you have the URL saved, your invoice exists forever.",
  },
  {
    question: 'Which wallets are supported?',
    answer:
      'Any EVM-compatible wallet works — MetaMask, Rainbow, Coinbase Wallet, WalletConnect, Rabby, and many more. If it connects to Ethereum, it works with VoidPay.',
  },
  {
    question: 'Is this secure?',
    answer:
      'Payments go straight from the payer’s wallet to yours, so we never hold funds. The invoice is encoded in the link, not encrypted: anyone who has the link can read it, so share it only with the people it is for.',
  },
  {
    question: 'Can I export to PDF?',
    answer:
      'Yes! Every invoice can be exported as a professional PDF document. The PDF includes all invoice details, QR code, and payment information.',
  },
  {
    question: 'What networks are supported?',
    answer:
      'VoidPay supports Ethereum, Base, Arbitrum, Optimism, and Polygon. Missing one? Open an issue on our GitHub.',
  },
  {
    question: 'How do I get paid?',
    answer:
      'Share your invoice link with your client. They connect their wallet, review the invoice, and pay with one click. The payment goes directly to your wallet address.',
  },
  {
    question: 'Who builds VoidPay?',
    answer:
      "Open source contributors who believe invoicing shouldn't require surveillance. Check our GitHub.",
  },
]
