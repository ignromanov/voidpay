/**
 * Health Check API Route
 * Feature: P0.19 Deploy prep
 *
 * Reports service health for monitoring and alerting.
 * Checks: RPC provider config, Redis rate limiter availability.
 * Anything but `ok` is a 503: without Redis the fail-closed limiter takes /api/rpc and
 * /api/transfers offline, so nobody can pay. Only `ok` is cached at the CDN (30 s);
 * the Redis ping is memoized per isolate.
 */

import { NextResponse } from 'next/server'
import { isRedisHealthy } from '@/shared/lib/edge-guard'

export const runtime = 'nodejs'

interface HealthStatus {
  status: 'ok' | 'degraded' | 'unavailable'
  checks: {
    rpc: { configured: boolean }
    rateLimiter: { configured: boolean; reachable: boolean }
  }
  timestamp: string
}

export async function GET(): Promise<NextResponse<HealthStatus>> {
  const rpcConfigured = !!(process.env.ALCHEMY_API_KEY && process.env.INFURA_API_KEY)

  const rateLimiterConfigured = !!(
    process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN
  )

  // Memoized per isolate (30 s) — unauthenticated GETs must not burn Upstash quota
  const rateLimiterReachable = rateLimiterConfigured && (await isRedisHealthy())

  const allHealthy = rpcConfigured && rateLimiterConfigured && rateLimiterReachable
  const partiallyHealthy = rpcConfigured && (!rateLimiterConfigured || !rateLimiterReachable)

  const status: HealthStatus = {
    status: allHealthy ? 'ok' : partiallyHealthy ? 'degraded' : 'unavailable',
    checks: {
      rpc: { configured: rpcConfigured },
      rateLimiter: { configured: rateLimiterConfigured, reachable: rateLimiterReachable },
    },
    timestamp: new Date().toISOString(),
  }

  return NextResponse.json(status, {
    status: allHealthy ? 200 : 503,
    headers: {
      'Cache-Control': allHealthy ? 'public, s-maxage=30' : 'no-store',
    },
  })
}
