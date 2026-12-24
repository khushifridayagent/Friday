# Protected-project exclusion isolation — 25 Dec 2026

## Purpose
Carry the narrowly scoped Friday Manager deny-policy change onto the independently validated Manager sidecar baseline without inheriting the entire accumulated PR #5 branch.

## Verified source ancestry
- Clean Manager sidecar baseline: `7b145b906c1bd53c2e7988b6dadd3f2b6f807a4c` (PR #3 candidate; 93/93 tests and asset build passed in run 51073456303).
- Accumulated security candidate: `b95a463c2d9f612790c8d401bc7287a0da5df682`.
- Compare result: security candidate is 17 commits ahead of main, but only 5 commits ahead of the sidecar baseline. The five-commit delta changes four files: runtime policy, regression test, CI branch filter, and acceptance record.
- Runtime policy commit: `19ee96c02d8b9855dfb5429ea6778eaadec0dfa0`.
- Regression test commit: `bb905b23cb8cf9b862cc60a61dea9e539d613a85`.

## Required implementation
1. Keep the Manager sidecar baseline intact.
2. Apply only the permanent deny-list addition in `manager-sidecar/manager/runtime.mjs`.
3. Apply the regression that clears `MANAGER_EXCLUDED_NAMES` and verifies VETERAN, trading variants and ReelBrain are rejected before any provider request.
4. Adjust CI branch filtering only for this isolated branch; retain existing protected branch filters.
5. Run exact-head Node/SQLite tests and asset build.

## Acceptance gates
- [ ] Code and regression test applied to this clean sidecar branch.
- [ ] Exact-head CI passes.
- [ ] Compare confirms no unrelated sidecar changes beyond the four-file security delta.
- [ ] No deployment, D1 creation, secrets, schedules, or provider access.
- [ ] Never access or modify VETERAN/trading or ReelBrain repositories.
- [ ] Keep PR draft until owner review and deployment authorization.

## Current state
This branch is based on the validated sidecar candidate. This commit records the isolation plan only; it does not claim the deny-list implementation has been applied or tested on this branch. The existing PR #5 implementation remains the reference patch pending safe transfer.
