# Friday protected-project exclusions — acceptance checkpoint

Date: 2026-12-23

## Scope
The Friday Manager must never enroll or inspect the protected project repositories VETERAN/trading or ReelBrain, even if the configurable owner exclusion list is empty. This is a guard in Friday's own project registry path; it does not inspect those protected repositories.

## Implementation
- Runtime commit: `19ee96c02d8b9855dfb5429ea6778eaadec0dfa0`.
- Regression test commit: `bb905b23cb8cf9b862cc60a61dea9e539d613a85`.
- CI workflow branch-filter correction: `b95a463c2d9f612790c8d401bc7287a0da5df682`.
- Protected names and trading variants are rejected before any outbound provider call.
- Regression test empties `MANAGER_EXCLUDED_NAMES`, tries four protected repository variants, expects HTTP 400 for each and asserts zero outbound calls.

## Exact validation
- [GitHub Actions run 51294826426](https://github.com/khushifridayagent/Friday/actions/runs/51294826426).
- Exact head: `b95a463c2d9f612790c8d401bc7287a0da5df682`.
- Result: success.
- Node/SQLite Manager suite: 94 tests, 94 passed.
- Manager asset build: passed.
- Runner: ubuntu-24.04; Node 22.13.0.
- No deployment, D1 migration, scheduled activation or secret mutation was performed.

## Remaining acceptance
- [ ] Review and reconcile this branch's inherited history before merging. Current draft PR contains 17 commits and 26 files; do not merge wholesale.
- [ ] Isolate the minimal protected-name runtime/test/workflow diff against main.
- [ ] Run exact-head CI on that clean branch.
- [ ] Verify deployed Manager code and D1 lineage only after a reviewed merge.
- [ ] Prove two distinct native scheduled receipts and incident recovery before claiming autonomous operation.

## Safety boundary
- No VETERAN/trading or ReelBrain repository was accessed or modified.
- ReelBrain monitoring was not restored.
- No GitHub writes were attempted against protected repositories.
- No credentials were printed, changed or added.
