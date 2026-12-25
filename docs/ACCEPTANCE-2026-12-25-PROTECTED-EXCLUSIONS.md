# Friday Manager protected-project acceptance checkpoint — 2026-12-25

## Scope
Isolated candidate only: `lab/manager-hard-exclusions-clean-20261225`.
No merge, staging deployment, production deployment, or external action is authorized by this checkpoint.

## Protected exclusions
The runtime's `scopeAllowed` policy normalizes repository names to lowercase alphanumeric characters and rejects any target containing `veteran`, `trading`, or `reelbrain`, independently of the configurable owner deny-list.

## Evidence
- Earlier implementation head: `bf7685ae5af5f087235996af6252aa3100df40a7`.
- Exact CI run for that head: https://github.com/khushifridayagent/Friday/actions/runs/51683699696
- Job `159765020751`: logic/SQLite tests and Manager asset build both succeeded.
- Follow-up regression commit: `67bd5e32a5d28171d992efc64cf3004bfe2ced9f`.
- Added test covers case and separator normalization for VETERAN, trading, and ReelBrain aliases, with zero provider calls.
- Follow-up combined status was empty and no run was returned for the new head at checkpoint time. Therefore the new test is committed but NOT CI-verified yet.

## Acceptance checklist
- [x] Permanent exclusions independent of owner configuration.
- [x] Earlier exact-head test and build run passed.
- [x] Alias/case/separator regression test committed.
- [ ] Exact-head CI for `67bd5e32a5d28171d992efc64cf3004bfe2ced9f`.
- [ ] Review all PR changes and confirm clean base ancestry.
- [ ] Separate owner-approved staging deployment.
- [ ] Two independently observed native scheduled receipts.
- [ ] Failure incident remains open until a newer successful run of the same pinned workflow is independently verified.

## Safety
VETERAN/trading and ReelBrain must remain excluded. No protected repository contents or workflows are part of this change. No rerun, publication, or deployment was initiated.
