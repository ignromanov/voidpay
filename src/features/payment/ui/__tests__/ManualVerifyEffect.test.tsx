import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor, TEST_INVOICES } from '@/shared/lib/test-utils'

const mockVerify = vi.hoisted(() => vi.fn())
vi.mock('../../model/use-manual-verify', () => ({
  useManualVerify: () => ({ verify: mockVerify, isLoading: false }),
}))

import { ManualVerifyEffect } from '../ManualVerifyEffect'

const props = {
  invoice: TEST_INVOICES.minimal(),
  contentHash: 'content-hash',
  txHash: `0x${'a'.repeat(64)}`,
  exactTotal: '1000000',
}

describe('ManualVerifyEffect', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reports the outcome once, also under StrictMode', async () => {
    const outcome = { ok: false, error: 'Reverted' } as const
    mockVerify.mockResolvedValue(outcome)
    const onSettled = vi.fn()
    render(<StrictMode><ManualVerifyEffect {...props} onSettled={onSettled} /></StrictMode>)

    await waitFor(() => expect(onSettled).toHaveBeenCalledWith('content-hash', outcome))
    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('stays silent when unmounted before the check ends', async () => {
    let resolve!: (v: unknown) => void
    mockVerify.mockReturnValue(new Promise((r) => { resolve = r }))
    const onSettled = vi.fn()
    const { unmount } = render(<ManualVerifyEffect {...props} onSettled={onSettled} />)
    unmount()
    resolve({ ok: true })
    await Promise.resolve()

    expect(onSettled).not.toHaveBeenCalled()
  })
})
