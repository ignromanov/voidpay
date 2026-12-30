import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DeferredDemo } from '../DeferredDemo'

vi.mock('@/widgets/landing/demo-section/DemoSection', () => ({
  DemoSection: () => <div data-testid="demo" />,
}))

let intersect: () => void

describe('DeferredDemo', () => {
  beforeEach(() => {
    vi.stubGlobal('requestIdleCallback', () => 1)
    vi.stubGlobal('cancelIdleCallback', () => {})
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          intersect = () =>
            cb(
              [{ isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver
            )
        }
        observe() {}
        disconnect() {}
      }
    )
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 100_000,
    } as DOMRect)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the heading before the demo is near, then the demo itself', async () => {
    render(<DeferredDemo />)

    expect(screen.getByRole('heading', { name: 'See Real Invoices' })).toBeInTheDocument()
    expect(screen.queryByTestId('demo')).not.toBeInTheDocument()

    act(() => intersect())

    await waitFor(() => expect(screen.getByTestId('demo')).toBeInTheDocument())
  })
})
