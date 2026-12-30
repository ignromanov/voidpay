import { useCallback, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { motion, AnimatePresence } from '@/shared/ui/motion'
import { computeAmounts } from '../lib/compute-amounts'
import { STATUS_CONFIG } from './status-config'
import { useCooldown } from '../model/use-cooldown'
import { AmountDisplay } from './AmountDisplay'
import { PaidConfirmation } from './PaidConfirmation'
import { ConfirmingState } from './ConfirmingState'
import { ExpiredState } from './ExpiredState'
import { ActionSlot } from './ActionSlot'
import { ErrorBanner } from './ErrorBanner'
import { PollingStatus } from './PollingStatus'
import { SecondaryActions } from './SecondaryActions'
import { MoreOptionsPanel } from './MoreOptionsPanel'
import { PanelFooter } from './PanelFooter'
import { CheckCircleIcon, ChevronDownIcon } from '@/shared/ui/icons'
import { NetworkChip } from './NetworkChip'
import { formatAmount } from '@/shared/lib/amount-utils'
import { cn } from '@/shared/lib/utils'
import { useIsMobile } from '@/shared/lib'
import type { PaymentPanelProps } from '../types'
import { exportInvoicePdf } from '@/features/pdf-export'
import { track, AnalyticsEvent } from '@/features/analytics'
import { useTrackedInvoiceStore } from '@/entities/invoice'
import { WalletDeepLinkButtons } from '@/features/payment-qr'
import { isVerifiedToken } from '@/entities/network'

const QRModal = dynamic(
  () => import('@/features/payment-qr').then(mod => ({ default: mod.QRModal })),
  { ssr: false }
)

export function PaymentPanel({
  invoice,
  contentHash,
  status,
  txHash,
  confirmations,
  error,
  onDismissError,
  source,
  children,
  onIvePaid,
  pollingMode,
  onStopPolling,
  onCheckPayment,
  cooldownUntil,
  onStartWatching,
  onStopWatching,
  onVerifyTxHash,
  isVerifyingTxHash,
  finalized,
  reorgDetected,
  onShareOpen,
  onMinimize,
  checkmarkOpacity,
}: PaymentPanelProps) {
  const [qrOpen, setQrOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const paidAtISO = useTrackedInvoiceStore((s) =>
    contentHash ? s.getInvoice(contentHash)?.paidAt : undefined
  )

  const handlePdfExport = useCallback(() => {
    track(AnalyticsEvent.PDF_EXPORT, { source: 'button' })
    const invoiceUrl = typeof window !== 'undefined' ? window.location.href : undefined
    const tracked = contentHash
      ? useTrackedInvoiceStore.getState().getInvoice(contentHash)
      : undefined
    const paidAt = tracked?.paidAt
      ? Math.floor(new Date(tracked.paidAt).getTime() / 1000)
      : undefined
    void exportInvoicePdf(invoice, {
      status: status === 'confirming' ? undefined : status,
      txHash,
      invoiceUrl,
      paidAt,
    })
  }, [contentHash, invoice, status, txHash])

  const isMobile = useIsMobile()
  const cooldownSeconds = useCooldown(cooldownUntil)

  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending
  const amounts = useMemo(() => computeAmounts(invoice), [invoice])
  const isPaid = status === 'paid'
  const isConfirming = status === 'confirming'
  const isExpired = status === 'overdue'
  const isPending = !isPaid && !isConfirming && !isExpired

  const isWatching = pollingMode === 'watching'
  const isSearching = pollingMode === 'aggressive'
  const isChecking = pollingMode === 'manual'

  const hasMoreOptions = !!(onStartWatching || onStopWatching || onVerifyTxHash)
  const isUnverifiedToken = Boolean(
    invoice.tokenAddress &&
      !isVerifiedToken(invoice.networkId, invoice.currency, invoice.tokenAddress, invoice.decimals),
  )

  return (
    <div
      data-testid="payment-panel"
      data-status={status}
      className={cn(
        'w-full rounded-xl bg-zinc-950/95 overflow-hidden relative shadow-[0_-10px_50px_-15px_rgba(0,0,0,0.8)] backdrop-blur-sm transition-all duration-500',
        isPaid && 'border border-emerald-500/30'
      )}
    >
      {/* Top gradient bar */}
      <div
        data-testid="gradient-bar"
        className={cn(
          'absolute top-0 left-0 right-0 h-1 bg-gradient-to-r transition-all duration-700',
          config.gradient,
          isConfirming && 'motion-safe:animate-pulse'
        )}
      />

      {/* Minimize button — owned by the panel, sits in the top-right corner */}
      {onMinimize && (
        <button
          type="button"
          data-testid="minimize-panel"
          onClick={onMinimize}
          className="absolute top-1.5 right-1.5 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-white"
          title="Minimize"
          aria-label="Minimize payment panel"
        >
          <ChevronDownIcon size={14} />
        </button>
      )}

      {/* Content */}
      <div className="p-4 space-y-4 pt-5">
        {/* Creator badge — leaves room on the right for minimize button */}
        {source === 'created' && isPending && (
          <p className="text-center text-xs text-violet-400 pr-12">
            Your invoice · Awaiting payment
          </p>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {/* Pending state */}
          {isPending && (
            <motion.div
              key="pending"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="space-y-4"
            >
              <AmountDisplay
                subtotal={amounts.subtotal}
                magicDust={amounts.magicDust}
                exactTotal={amounts.exactTotal}
                decimals={invoice.decimals}
                currency={invoice.currency}
                networkId={invoice.networkId}
                dueAt={invoice.dueAt}
              />

              {isUnverifiedToken && (
                <div
                  role="alert"
                  data-testid="unverified-token-warning"
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                >
                  Unverified token contract ({invoice.tokenAddress?.slice(0, 6)}...
                  {invoice.tokenAddress?.slice(-4)}). Verify the token address before paying.
                </div>
              )}

              {isMobile && (
                <WalletDeepLinkButtons
                  recipientAddress={invoice.from.walletAddress}
                  chainId={invoice.networkId}
                  amount={amounts.exactTotal}
                  displayedExactTotal={amounts.exactTotal}
                  {...(invoice.tokenAddress ? { tokenAddress: invoice.tokenAddress } : {})}
                />
              )}

              <ActionSlot>{children}</ActionSlot>

              {isMobile && (
                <p className="text-xs text-zinc-500 text-center">
                  WalletConnect requires manually returning to this browser after approving.
                </p>
              )}

              <SecondaryActions
                onIvePaid={onIvePaid}
                onCheckPayment={onCheckPayment}
                onStopPolling={onStopPolling}
                isSearching={isSearching}
                isChecking={isChecking}
                cooldownSeconds={cooldownSeconds}
                hasMoreOptions={hasMoreOptions}
                moreOpen={moreOpen}
                onToggleMore={() => setMoreOpen(v => !v)}
              />

              {moreOpen && hasMoreOptions && (
                <MoreOptionsPanel
                  isWatching={isWatching}
                  onStartWatching={onStartWatching}
                  onStopWatching={onStopWatching}
                  onVerifyTxHash={onVerifyTxHash}
                  isVerifyingTxHash={isVerifyingTxHash}
                />
              )}

              {/* Watching status — only for watching mode */}
              {isWatching && (
                <PollingStatus mode="watching" />
              )}
            </motion.div>
          )}

          {/* Confirming: tx linked, not validated yet */}
          {isConfirming && (
            <motion.div
              key="confirming"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <ConfirmingState
                subtotal={amounts.subtotal}
                decimals={invoice.decimals}
                currency={invoice.currency}
                networkId={invoice.networkId}
                confirmations={confirmations}
              />
            </motion.div>
          )}

          {/* Paid state: PaidConfirmation */}
          {isPaid && txHash && (
            <motion.div
              key="paid"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <PaidConfirmation
                subtotal={amounts.subtotal}
                magicDust={amounts.magicDust}
                exactTotal={amounts.exactTotal}
                decimals={invoice.decimals}
                currency={invoice.currency}
                networkId={invoice.networkId}
                paidAt={paidAtISO}
                confirmations={confirmations}
                finalized={finalized}
                reorgDetected={reorgDetected}
                checkmarkOpacity={checkmarkOpacity ?? 1}
              />
            </motion.div>
          )}

          {/* Paid without txHash: fallback */}
          {isPaid && !txHash && (
            <motion.div
              key="paid-fallback"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <div className="text-center py-6" data-testid="paid-fallback">
                <CheckCircleIcon className="text-emerald-400 mx-auto mb-2" size={32} />
                <p className="text-sm text-zinc-200">Payment detected</p>
                <p className="text-xs text-zinc-400">Verifying transaction...</p>
                <div className="mt-3 flex justify-center">
                  <NetworkChip networkId={invoice.networkId} />
                </div>
              </div>
            </motion.div>
          )}

          {/* Expired state */}
          {isExpired && (
            <motion.div
              key="expired"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <ExpiredState
                subtotal={amounts.subtotal}
                magicDust={amounts.magicDust}
                exactTotal={amounts.exactTotal}
                decimals={invoice.decimals}
                currency={invoice.currency}
                networkId={invoice.networkId}
                dueAt={invoice.dueAt}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error banner — outside AnimatePresence */}
        {!isPaid && error && onDismissError && (
          <ErrorBanner error={error} onDismiss={onDismissError} />
        )}
      </div>

      <PanelFooter
        isPending={isPending}
        showTxLink={isPaid || isConfirming}
        txHash={txHash}
        networkId={invoice.networkId}
        onQrOpen={() => setQrOpen(true)}
        onShareOpen={onShareOpen}
        onPdfExport={handlePdfExport}
      />

      {/* QR Modal — desktop users scan with mobile wallet */}
      {isPending && (
        <QRModal
          open={qrOpen}
          onOpenChange={setQrOpen}
          invoice={invoice}
          amount={formatAmount(amounts.subtotal, invoice.decimals)}
          exactTotal={amounts.exactTotal}
          magicDustAmount={
            amounts.magicDust !== '0'
              ? formatAmount(amounts.exactTotal, invoice.decimals, { displayDecimals: invoice.decimals, useGrouping: true })
              : undefined
          }
        />
      )}
    </div>
  )
}
