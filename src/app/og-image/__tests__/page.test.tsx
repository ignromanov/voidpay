import { afterEach, describe, expect, it, vi } from 'vitest'
import OgImagePage from '../page'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  useSearchParams: () => new URLSearchParams(),
}))

describe('/og-image', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is a 404 in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(() => OgImagePage()).toThrow('NEXT_NOT_FOUND')
  })

  it('renders in development', () => {
    vi.stubEnv('NODE_ENV', 'development')
    expect(OgImagePage()).toBeTruthy()
  })
})
