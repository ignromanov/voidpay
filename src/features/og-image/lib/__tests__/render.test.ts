import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { imageOptions } = vi.hoisted(() => ({ imageOptions: [] as { fonts: { data: ArrayBuffer }[] }[] }))

vi.mock('next/og', () => ({
  ImageResponse: class extends Response {
    constructor(_element: unknown, options: { fonts: { data: ArrayBuffer }[] }) {
      super('png')
      imageOptions.push(options)
    }
  },
}))

const DATA = { id: 'INV-1', amount: '10.00', currency: 'USDC', networkCode: 'base' }
const SIZE = { width: 1200, height: 630 }

const font = () => new Response(new Uint8Array([1, 2, 3]))

describe('renderInvoiceOG — font cache', () => {
  beforeEach(() => {
    vi.resetModules()
    imageOptions.length = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads the three fonts once and reuses the data', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async () => font())
    const { renderInvoiceOG } = await import('../render')
    await renderInvoiceOG(DATA, SIZE)
    await renderInvoiceOG(DATA, SIZE)
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    expect(imageOptions[1]!.fonts).toHaveLength(3)
  })

  it('rejects a non-200 font response instead of using its body', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async () => new Response('<html>', { status: 404 }))
    const { renderInvoiceOG } = await import('../render')
    await expect(renderInvoiceOG(DATA, SIZE)).rejects.toThrow('HTTP 404')
    expect(imageOptions).toHaveLength(0)
  })

  it.each([
    ['a non-200', () => Promise.resolve(new Response('', { status: 503 }))],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
  ])('recovers on the next request after %s', async (_label, failure) => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(failure)
    const { renderInvoiceOG } = await import('../render')
    await expect(renderInvoiceOG(DATA, SIZE)).rejects.toThrow()

    fetchSpy.mockImplementation(async () => font())
    await expect(renderInvoiceOG(DATA, SIZE)).resolves.toBeInstanceOf(Response)
  })

  it('does not hand one request another request’s pending fetch', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async () => font())
    const { renderInvoiceOG } = await import('../render')
    await Promise.all([renderInvoiceOG(DATA, SIZE), renderInvoiceOG(DATA, SIZE)])
    expect(fetchSpy).toHaveBeenCalledTimes(6)
  })
})

describe('getOgNetwork', () => {
  it('knows Base and ignores prototype keys', async () => {
    const { getOgNetwork } = await import('../og-utils')
    expect(getOgNetwork('BASE')).toEqual({ name: 'Base', color: '#3B82F6' })
    expect(getOgNetwork('constructor')).toEqual({ name: 'CONSTRUCTOR', color: '#A1A1AA' })
  })
})
