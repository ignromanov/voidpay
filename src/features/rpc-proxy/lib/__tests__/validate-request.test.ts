import { describe, expect, it } from 'vitest'
import { parseRpcRequest } from '../validate-request'

const CALL = { to: '0x0000000000000000000000000000000000000001', data: '0x' }

function parse(method: string, params?: unknown, extra: Record<string, unknown> = {}) {
  return parseRpcRequest({ jsonrpc: '2.0', id: 7, method, ...(params === undefined ? {} : { params }), ...extra })
}

describe('parseRpcRequest', () => {
  it('drops unknown keys', () => {
    expect(parse('eth_call', [CALL, 'latest'], { extra: 1, __proto__x: 2 })).toEqual({
      ok: true,
      request: { jsonrpc: '2.0', id: 7, method: 'eth_call', params: [CALL, 'latest'] },
    })
  })

  it('treats missing params as an empty list (viem omits them)', () => {
    expect(parse('eth_chainId')).toEqual({
      ok: true,
      request: { jsonrpc: '2.0', id: 7, method: 'eth_chainId', params: [] },
    })
  })

  it.each([
    ['an object', { a: 1 }],
    ['null', null],
    ['a string', 'latest'],
  ])('rejects params given as %s', (_label, params) => {
    expect(parse('eth_blockNumber', params)).toMatchObject({ ok: false, error: { code: -32602 } })
  })

  it.each([{ nested: true }, [1], true])('rejects a non-scalar id: %j', (id) => {
    expect(parse('eth_blockNumber', [], { id })).toMatchObject({ ok: false, id: null, error: { code: -32600 } })
  })

  it.each(['eth_sendRawTransaction', 'eth_getLogs', 'debug_traceCall', 'toString', '__proto__'])(
    'rejects method %s',
    (method) => {
      expect(parse(method, [])).toMatchObject({ ok: false, id: 7, error: { code: -32601 } })
    }
  )

  it.each(['eth_call', 'eth_estimateGas'])('rejects state overrides on %s', (method) => {
    expect(parse(method, [CALL, 'latest'])).toMatchObject({ ok: true })
    expect(parse(method, [CALL, 'latest', { [CALL.to]: { balance: '0x1' } }])).toMatchObject({
      ok: false,
      error: { code: -32602 },
    })
  })

  it('rejects full-transaction blocks and allows headers', () => {
    expect(parse('eth_getBlockByNumber', ['finalized', false])).toMatchObject({ ok: true })
    expect(parse('eth_getBlockByNumber', ['latest', true])).toMatchObject({ ok: false })
    expect(parse('eth_getBlockByNumber', ['latest', 'true'])).toMatchObject({ ok: false })
  })

  it.each([1, 4, 100, '0x1', '0x64'])('allows eth_feeHistory with %j blocks', (count) => {
    expect(parse('eth_feeHistory', [count, 'latest', [10, 50, 90]])).toMatchObject({ ok: true })
  })

  it.each([0, -1, 1.5, 101, 1024, '0x65', '0x400', '0x', '100', null, undefined])(
    'rejects eth_feeHistory with %j blocks',
    (count) => {
      expect(parse('eth_feeHistory', [count, 'latest', []])).toMatchObject({ ok: false, error: { code: -32602 } })
    }
  )

  it('caps eth_feeHistory percentiles', () => {
    const percentiles = Array.from({ length: 11 }, (_, i) => i)
    expect(parse('eth_feeHistory', ['0x4', 'latest', percentiles])).toMatchObject({ ok: false })
  })
})
