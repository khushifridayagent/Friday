# Scope, state and acceptance

| Design expectation | What ships in this increment | What it does not prove |
|---|---|---|
| Continue after the chat stops | Native scheduled Cloudflare callback, persistent D1 claims, next due and a distinct scheduled receipt; no manual HTTP schedule impersonation. | Exact interval, unlimited uptime, an owner-authorized private repo, or a 30/90/180-day soak. |
| Track an expected outcome, not progress | An open incident for the pinned workflow. Success requires run-list evidence and a separate exact attempt read. Close only on a later distinct corroborated green run from the same identity. | A GitHub workflow is not the project outcome. It does not prove current branch HEAD, deployment health or long-term reliability. Same-run reruns conservatively leave incidents open in this release. |
| Investigate without being told again | A new failed run automatically triggers a bounded jobs-metadata read for the exact attempt. Invalid/unavailable details do not become permanent; retry under normal scheduling. | No logs, source content, arbitrary navigation, automatic fixing or repo writes. A diagnostic sample cannot count uninspected jobs. |
| Preserve control across failures | Revision and time-fenced leases, runtime target exclusion, pause/resume, bounded quotas, unknown backoff, append-only logical evidence timeline with deduplication and bounded retention. | The journal isn't a signed long-term audit store. Paused targets keep their records and count against capacity. In-flight public reads cannot be recalled; stale results are fenced from state. |
| Keep data and goals independent of model state | Owner-only UI, scoped HTTP routes, opaque server sessions, D1 records. No prompts or model, no external notifications. | The watchlist and operational metadata are not app-encrypted; the host and DB administrators remain trusted. No credential is inherited from ChatGPT or another connector. Private repository reads require an explicitly configured, least-privilege `MANAGER_GITHUB_TOKEN` Worker secret. |
| Make better decisions than a general assistant | Specific, inspectable project-ops gates and reproducible failure/permission regressions. | No parallel comparison with Dot on identical tasks, no voice/general research/browser/coding parity, and no claim that the original broader requirements are shipped. |

## Bounds

- One owner per deployment. Up to 16 pinned scopes (including paused); at most 2 per 15-minute native callback. Full 16-item nominal sweep takes about two hours, longer with schedule delays, quota holds or provider backoff. A missing receipt is unknown. No auto-repair or messaging.
- At most 48 anonymous GitHub HTTP calls per hour per deployment; same-target manual cooldown and global manual budget. A 403/429 or network failure is unknown, not a proven fail or success. Back off from 30 minutes up to six hours; most work uses one read plus one constrained verification or diagnostic read.
- Reports only a recent (seven-day window) scoped run. Scanning up to five listing entries is a bounded sample; known fork pull-request runs do not replace the pinned repository's evidence. Jobs: up to five from the exact attempt. Displayed UTC provider timestamps and the watch check time are separate. Workflow run details can be independently opened on GitHub.
- Timeline retains 96 distinct observed states per target. Native tick receipts retain 14 days; bounded diagnostic metadata retains 60 days. The opening incident retains its opening run link; diagnostic counts, when present, are for the latest failed run and attempt in that incident, not necessarily the opening run. Earlier attempt diagnostics are not substituted.
- State and failure closure are deterministic. Work continues when permitted; a revoked scope fences stale results. Manual triggers cause no messaging or writes to GitHub.
- Continuous capability upgrades still need a separate discovery, test, shadow/canary, independently verified rollout and rollback pipeline. The earlier offline lab is not wired to production changes in this increment.


## Exact-head hosted source verification — 23 Dec 2026
- Branch head: `7b145b906c1bd53c2e7988b6dadd3f2b6f807a4c`.
- [GitHub Actions run 51073456303](https://github.com/khushifridayagent/Friday/actions/runs/51073456303), job `157699795596`, completed successfully.
- The exact job log confirms 93 tests, all passed, and the Manager asset build succeeded.
- This remains source/CI evidence only. No Cloudflare Worker deployment, D1 migration, scheduled callback receipt, or unattended recovery was verified.
- Owner configuration blocker remains `MANAGER_GITHUB_TOKEN` in the private Cloudflare Worker environment. Do not request or expose it in chat; do not activate hosted operations until the owner configures it and the D1 binding/migrations are verified.
