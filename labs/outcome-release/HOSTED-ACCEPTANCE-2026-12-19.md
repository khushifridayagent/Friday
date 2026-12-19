# Friday outcome-release hosted verification — 2026-12-19

## Scope
This isolated lab validates the existing bounded trust/release layer. It does not deploy Friday Manager, create a scheduler, connect providers, or modify the production app.

## Existing requirements inspected
- `labs/outcome-release/REQUIREMENTS.md`: outcome persistence, immutable goals, owner authorization, ambiguous action holds, context portability, proactive draft/hold policy, bounded capability evolution; broad connectors, live model routing and hosted uptime explicitly out of scope.
- `TEST-PLAN.md`: requires private owner-approved hosting, persistent storage, controlled restart, duplicate/retry and cancellation tests before any deployment.
- `README.md`: local-only standard-library implementation and explicit limitations.

## Change
- Branch: `lab/outcome-release-hosted-verification-20261219`
- Added isolated GitHub Actions matrix for Python 3.12 and 3.13.
- Runs existing unit/integration tests and the release verifier.
- No credentials, external network, deployment, schedule, messages or paid service.
- Existing source and production deployment untouched.

## Acceptance
- [ ] Hosted Python 3.12 test matrix passes.
- [ ] Hosted Python 3.13 test matrix passes.
- [x] First hosted attempt recorded: run `50458431137` was cancelled before any job steps were available; both jobs returned `steps: null`. Logs endpoint returned BlobNotFound, so no test execution is claimed. Cause is unknown; no blind rerun.
- [ ] Release verifier passes on both.
- [ ] Separate future gate: owner-approved private hosting, persistent storage across redeploy, real scheduled tick, missed-tick recovery, duplicate/retry/cancel and ambiguous outcome reconciliation.
- [ ] No claim of autonomous uptime until those live gates are independently evidenced.

## Safety
Fixture and hosted CI proof are not production autonomy. No external action is enabled.
