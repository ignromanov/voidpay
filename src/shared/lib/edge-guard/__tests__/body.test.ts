import { describe, expect, it, vi } from 'vitest'
import { readTextWithLimit } from '../body'

function streamed(chunks: string[], cancel = vi.fn()) {
  const queue = chunks.map((c) => new TextEncoder().encode(c))
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = queue.shift()
      if (next) controller.enqueue(next)
      else controller.close()
    },
    cancel,
  })
  return { request: { headers: new Headers(), body } as unknown as Request, cancel, queue }
}

describe('readTextWithLimit', () => {
  it('returns the text at exactly the limit', async () => {
    expect(await readTextWithLimit(streamed(['abc', 'de']).request, 5)).toBe('abcde')
  })

  it('stops reading a body without Content-Length once it is over the limit', async () => {
    const { request, cancel, queue } = streamed(['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee'])
    expect(await readTextWithLimit(request, 5)).toBeNull()
    expect(cancel).toHaveBeenCalled()
    expect(queue.length).toBeGreaterThan(0)
  })

  it('counts bytes, not characters', async () => {
    expect(await readTextWithLimit(streamed(['éé']).request, 3)).toBeNull()
  })

  it('rejects by Content-Length without reading', async () => {
    const getReader = vi.fn()
    const request = { headers: new Headers({ 'content-length': '6' }), body: { getReader } } as unknown as Request
    expect(await readTextWithLimit(request, 5)).toBeNull()
    expect(getReader).not.toHaveBeenCalled()
  })

  it('returns an empty string when there is no body', async () => {
    expect(await readTextWithLimit({ headers: new Headers(), body: null } as unknown as Request, 5)).toBe('')
  })
})
