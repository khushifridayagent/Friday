# Friday dual-track acceptance and recovery note — 2026-12-21

## Scope correction

Friday has two distinct deliverables. They must not be conflated.

### 1. Friday Workroom (current default-branch application)

Inspected on `main`:
- `server/core.mjs` blob: `ed6e52111d6bbf2b1f165dba72d07cb101964d9b`
- `package.json` blob: `297269ca1c79f8b150836169ace1528e5e7f97b1`
- Package scripts: `npm test`, `npm run build`; Node engine >=22.13.

The inspected core implements a single-owner encrypted project workspace with D1-backed sessions/projects, strict request validation, bounded inputs, quota reservation, optional Anthropic chat/suggestions, and no execution tools. Its system prompt explicitly forbids claiming that it accessed other projects, sent messages, changed files, or executed tasks.

Do not modify this component merely to solve Manager deployment uncertainty. Its own tests/build must be run against an available checked-out source tree before any proposed change.

### 2. Friday Manager (historical sidecar)

Inspected at historical commit `078e973f6810e8daef9b514177e824b4c225dba9`, path `manager-sidecar/README.md`.

Its documented scope is a read-only monitor for one repository + branch + workflow per target. It investigates recorded failures using bounded job metadata and retains incidents until a newer independently corroborated success. It must not dispatch/rerun workflows, modify repositories, merge, deploy, or send notifications.

The historical README requires:
- Node 22.13+;
- `npm test`, then `npm run build`;
- separate Manager D1 schema/runtime-schema application;
- independent owner/session secrets stored as Worker secrets;
- native Cloudflare `*/15 * * * *` Cron Trigger;
- a recorded scheduled callback as proof of native execution. Manual “Check now” is not a scheduled receipt.

## Lineage and deployment gate

The current `main` README is only a placeholder (`# Friday / Saturday`). The historical `manager-sidecar/README.md` is readable at the historical commit, but its path was not available on current `main` during the prior reconciliation.

This does not prove that the live Workroom or Manager deployment is broken. It means source-to-deployment lineage is not established.

Before any Manager deployment change:
1. Identify the exact live Worker script/version and deployed asset manifest using read-only inspection.
2. Compare deployed source/build hashes with the historical Manager source.
3. Verify the D1 binding points to the intended dedicated database without reading or exposing secrets or private records.
4. Verify Cron Trigger configuration and inspect existing scheduled receipts.
5. Reconcile any divergence on an isolated branch and run the historical test/build commands.
6. Only promote after owner authorization and a verified rollback path.

Never infer deployed source from a staging URL, README, or a simulated soak.

## Acceptance checklist

- [ ] Workroom current-main test suite executed on exact commit.
- [ ] Workroom build executed on exact commit.
- [ ] Manager deployed-source lineage verified.
- [ ] Manager D1 schema/binding verified without exposing data.
- [ ] Native Cron Trigger verified.
- [ ] Two independent native scheduled receipts observed.
- [ ] Failure investigation remains read-only and bounded.
- [ ] Incident closure requires a newer corroborated success.
- [ ] No simulated soak represented as real uptime.

## Evidence and limitations

This note records source inspection, not a deployment or runtime test. No Worker, D1 database, secret, schedule, repository setting, or external notification was changed. The historical Manager's documented simulated 180-day soak is not proof of 180 days of real uptime.


## 22 Dec 2026 source-only Manager CI
- Added a private, branch-scoped CI workflow only; no Workroom files, Worker, D1 database, secrets, Cron Trigger, or deployment were changed.
- Exact branch head: 53204c129cd8167b7ae0b0a49feda9313e9e3522.
- [Run 51068615507](https://github.com/khushifridayagent/Friday/actions/runs/51068615507) completed successfully: 89/89 Manager tests passed and the asset build completed.
- This proves the checked-out Manager sidecar source and its simulated SQLite/runtime tests build on Node 22.13. It does not prove a deployed Worker, dedicated D1 binding, configured native Cron Trigger, or two real unattended scheduled receipts. Those remain release blockers.
