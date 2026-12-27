# Friday Manager protected-project acceptance checkpoint — 2026-12-25

## Scope
Isolated candidate only: `lab/manager-hard-exclusions-clean-20261225`.
No merge, staging deployment, production deployment, or external action is authorized by this checkpoint.

## Protected exclusions
The runtime's `scopeAllowed` policy normalizes repository names to lowercase alphanumeric characters and rejects any target containing `veteran`, `trading`, or `reelbrain`, independently of the configurable owner deny-list.

## Evidence
- Implementation/runtime and alias regression commit: `67bd5e32a5d28171d992efc64cf3004bfe2ced9f`.
- Exact push workflow run: https://github.com/khushifridayagent/Friday/actions/runs/51691789854
- Run `51691789854`, job `159791727208`: completed successfully.
- Job log confirms Manager logic/SQLite test suite: 95 tests, 0 failures.
- Manager asset build step completed successfully.
- The PR head also contains the acceptance-document commit `848ceec02bfe346aa0e6301261f60760f7010681`; the tested code commit is an ancestor in the same isolated branch.
- PR #8 remains draft and unmerged: https://github.com/khushifridayagent/Friday/pull/8.

## Acceptance checklist
- [x] Permanent exclusions independent of owner configuration.
- [x] Alias/case/separator regression test committed.
- [x] Exact code-head CI passed: 95 tests, zero failures.
- [x] Manager asset build passed.
- [x] Isolated PR ancestry and four-file scope reviewed.
- [ ] Separate owner-approved staging deployment.
- [ ] Two independently observed native scheduled receipts.
- [ ] Failure incident remains open until a newer successful run of the same pinned workflow is independently verified.

## Safety
VETERAN/trading and ReelBrain remain hard-excluded. No protected repository contents or workflows are part of this change. No merge, deployment, publication, secret change, or provider write was initiated.
