import { cn } from '@/shared/lib/utils'
import { ShieldCheckIcon } from '@/shared/ui/icons'
import { motion } from '@/shared/ui/motion'

import type { ConfirmationProgress } from '../types'

interface ConfirmationProgressBarProps {
  confirmations: ConfirmationProgress
}

export function ConfirmationProgressBar({ confirmations }: ConfirmationProgressBarProps) {
  const progressPercent = Math.min((confirmations.current / confirmations.required) * 100, 100)

  return (
    <div className="bg-blue-900/10 border border-blue-500/20 rounded-lg p-3 flex items-start gap-3">
      <span
        className={cn(
          'p-1.5 bg-blue-500/10 rounded-full shrink-0',
          progressPercent < 100 && 'motion-safe:animate-pulse',
        )}
      >
        <ShieldCheckIcon size={16} className="text-blue-400" />
      </span>
      <div className="flex-1 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-blue-300">Protecting against chain reorgs</span>
          <span className="font-mono text-blue-400 text-xs">
            {confirmations.current} / {confirmations.required}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={confirmations.current}
          aria-valuemin={0}
          aria-valuemax={confirmations.required}
          aria-label="Block confirmations"
          className="w-full h-1 bg-blue-900/30 rounded-full overflow-hidden"
        >
          <motion.div
            className="h-full bg-blue-500"
            initial={{ width: 0 }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ ease: 'linear' }}
          />
        </div>
      </div>
    </div>
  )
}
