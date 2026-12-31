# Friday private-repository read-only observation — isolated acceptance

Date: 2026-12-31
Branch: `lab/private-github-readonly-20261231`
Base: `078e973f6810e8daef9b514177e824b4c225dba9`

## Change
- Added optional `MANAGER_GITHUB_TOKEN` owner secret to the existing read-only GitHub Actions observer.
- Public repository observation remains credential-free.
- When configured, the same token is used for the list, exact-attempt corroboration, and bounded jobs-metadata request.
- Authorization is attached only to requests built against the fixed `https://api.github.com` origin. Redirects remain rejected.
- Malformed tokens fail closed before network access.
- No repository write, workflow dispatch, rerun, merge, deployment, logs read, email, or notification capability was added.
- Private access requires a fine-grained token restricted to the exact private repositories in the owner's watchlist, with Actions: read and Metadata: read. Never use a broad classic token.

## Files
- `manager-sidecar/manager/github.mjs`
- `manager-sidecar/manager/runtime.mjs`
- `manager-sidecar/test/github.test.mjs`
- `manager-sidecar/test/manager-runtime.test.mjs`
- `.github/workflows/friday-manager-ci.yml`
- `manager-sidecar/README.md`

## Acceptance checklist
- [x] Existing source and tests inspected before edits.
- [x] Isolated branch created from the verified base commit.
- [x] Token optional; public access remains unchanged.
- [x] Token syntax validated; invalid token is rejected before fetch.
- [x] Authorization added only to fixed GitHub API requests.
- [x] Same auth context passed to exact attempt corroboration and bounded job metadata.
- [x] Regression tests added for authorized listing, invalid token, corroboration and diagnosis.
- [x] Exact candidate commit `688ee045d5bd21d2089f16ffed0c05eea5f36d5f` passed CI run #52892065411: 94/94 offline tests and Worker asset build; https://github.com/khushifridayagent/Friday/actions/runs/52892065411.
- [ ] Owner provisions a narrowly scoped read-only token; no token was created or requested in this change.
- [ ] One owner-authorized private repository is observed without any write action.
- [ ] Hosted deployment and scheduled receipt are independently verified.

## Security and outcome boundary
This is a code candidate, not proof of private repository access or deployment. No credential is present in this branch. Until the owner configures the secret, private repository API responses remain unknown/held. Existing public observer behavior and D1 deployment are not changed.
