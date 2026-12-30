import { describe, it, expect, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@/shared/lib/test-utils'

const metadata = vi.hoisted(() => ({ current: { name: 'Token', symbol: 'TKN', decimals: 18 } }))
vi.mock('@/entities/token', () => ({
  useTokenMetadata: () => ({ data: metadata.current, isLoading: false, isError: false }),
}))

import { CustomTokenForm } from '../CustomTokenForm'

async function renderWith(overrides: Partial<typeof metadata.current>) {
  metadata.current = { name: 'Token', symbol: 'TKN', decimals: 18, ...overrides }
  render(<CustomTokenForm chainId={1} onSubmit={vi.fn()} onCancel={vi.fn()} />)
  await userEvent.type(screen.getByLabelText('Contract Address'), '0xabc')
  return screen.getByRole('button', { name: 'Add Token' })
}

describe('CustomTokenForm limits (#441)', () => {
  it('accepts a token the link can carry', async () => {
    expect(await renderWith({})).toBeEnabled()
  })

  it.each([
    [{ decimals: 24 }, /more than 18 decimals/],
    [{ symbol: 'VERYLONGSYM' }, /longer than 10 characters/],
  ])('blocks %o with a reason', async (overrides, reason) => {
    expect(await renderWith(overrides)).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent(reason)
  })
})
