# Synthetic probe

`.github/workflows/synthetic-probe.yml` runs on `workflow_dispatch` against https://voidpay.xyz (#363). An external cron job starts it every 3 hours: GitHub's own schedule ran 44 of about 173 runs between 2026-11-27 and 2026-12-18, with gaps of up to 26 hours.

## Checks
- `/api/rpc`: `eth_getBlockByNumber("latest")` on chains 1, 8453, 42161, 10, 137. Expects 200 and a hex `number` and `timestamp`.
- Block rate: chains 1, 8453, 42161, 10, 137. Takes the latest header from the check above, reads one about 6 hours earlier with `eth_getBlockByNumber` via `/api/rpc`, and compares the measured block time with the coded one (`CODED_BLOCK_MS` in the workflow, kept equal to `getAvgBlockTimeMs` by a test).
- `/api/transfers`: chains 1, 8453, 42161, 10, 137, fixed public address, `lookbackDays: 3`. Expects 200. The body also carries `fromBlock` = head - 100 for a deployment that predates `lookbackDays`; drop it once that release is in production. A chain whose RPC check failed is recorded as `skipped no_head`.
- `/api/health`: GET. Expects 200 and `checks.rateLimiter.reachable == true`. The route answers 503 with `no-store` whenever RPC keys, Redis settings or Redis itself are missing.

## Alert classes
- `limiter_unavailable`: 503 outside `/api/transfers`, or health reports the limiter unreachable (Upstash down/archived).
- `unavailable`: 503 on `/api/transfers` (limiter or chain head unavailable; the health row tells which).
- `estimator_drift`: 400 on `/api/transfers`. The deployed server still models the chain head (predates `lookbackDays`) and its model is off. Remove this class after the release that ships `lookbackDays`.
- `provider_error`: 502 or other 5xx, or a missing, malformed or mismatched block header.
- `block_rate_drift`: the measured block time is below 95% of the coded one. The `/api/transfers` window (`lookbackDays` x coded rate x 1.1) stops covering the requested days at about 91%, so this alerts before that. Update `AVG_BLOCK_TIME_MS` in `src/entities/network/lib/block-estimates.ts` and `CODED_BLOCK_MS` in the workflow. `scripts/measure-block-times.ts` gives the current figures.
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
