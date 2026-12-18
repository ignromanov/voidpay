# Synthetic probe

`.github/workflows/synthetic-probe.yml` runs on `workflow_dispatch` against https://voidpay.xyz (#363). An external cron job starts it every 3 hours: GitHub's own schedule ran 44 of about 173 runs between 2026-11-27 and 2026-12-18, with gaps of up to 26 hours.

## Checks
- `/api/rpc`: `eth_blockNumber` on chains 1, 8453, 42161, 10, 137. Expects 200 and a hex `result`.
- `/api/transfers`: chains 1, 8453, 42161, 10, 137, fixed public address, `fromBlock` = that chain's head (from the `eth_blockNumber` check above) - 100. Expects 200. A chain whose RPC check failed is recorded as `skipped no_head`.
- `/api/health`: GET. Expects 200 and `checks.rateLimiter.reachable == true`.

## Alert classes
- `limiter_unavailable`: 503, or health reports the limiter unreachable (Upstash down/archived).
- `provider_error`: 502 or other 5xx, or a missing `result`.
- `estimator_drift`: 400 on `/api/transfers` only. The probe body is fixed and valid, so the server's block model (`src/entities/network/lib/block-estimates.ts`) is behind or ahead of the real chain. Recalibrate the reference anchors and `AVG_BLOCK_TIME_MS` there. This check covers only the "estimate behind real head" direction; the "estimate ahead of real head" direction (client fromBlock past the head) is tracked by the structural follow-up issue.
- `rate_limited`: 429 on the probe (bucket exhaustion or broken limiter config).
- `blocked`: 403/415 (probe misconfiguration: Origin or Content-Type).
- `unreachable` / `unexpected`: no response / any other status.

Any non-ok result fails the job (GitHub failure notification) and opens or comments on the issue
`[probe] Payment path unhealthy` (`bug`, `area:rpc`, `p0`). A fully ok run comments "recovered" and closes it.
Response bodies are never logged (public repo).

## Dead-man's switch
The external timer can stop (an expired token, a dead host), so the probe can die silently.
Create a healthchecks.io check (period 3 h, grace 1 h: the timer is punctual, so one missed run alerts), then set the repo secret
`PROBE_HEARTBEAT_URL` to its ping URL. The step is a no-op until the secret exists and only pings after a fully healthy run.

## Privileges
None by design (Shade constraints): anonymous client, no secrets, no bypass headers, no IP allowlist,
no `?mock=`. `Origin` is an anti-browser control, not authentication, so sending it is not a bypass.
