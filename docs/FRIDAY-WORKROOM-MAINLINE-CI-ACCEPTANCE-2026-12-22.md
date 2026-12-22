# Friday Workroom mainline CI acceptance — 2026-12-22

## Scope
This isolated change adds a hosted quality gate for the current default-branch Workroom. It does not alter application runtime, database schemas, secrets, deployment, or the historical Manager sidecar.

## Inspected baseline
- Repository: khushifridayagent/Friday
- Base branch: main
- Base commit: e118eb14c4c4d822855f4a775241121f3264d5d2
- package.json blob: 297269ca1c79f8b150836169ace1528e5e7f97b1
- Node engine: >=22.13
- Scripts: npm test (node --test test/*.test.mjs); npm run build (node scripts/build.mjs)
- No package-lock.json was present, so the workflow intentionally does not run npm ci or introduce dependency installation.

## Change
- Add .github/workflows/workroom-mainline-ci.yml.
- Trigger on pushes to this isolated branch and pull requests targeting main, scoped to Workroom source, tests, build script, package metadata, and this workflow.
- Run the existing test and build scripts on Node 22.13.0.
- Use read-only repository permissions and checkout without persisted credentials.
- No production secrets are supplied to CI.

## Hosted validation evidence
- PR workflow run: https://github.com/khushifridayagent/Friday/actions/runs/50942048159
- PR job: 157260308319 (verify); completed / success.
- PR merge ref: da2f20784eb11cad37bd4ac8973819d09d2763fb, combining PR head 78dbcd66b808c316ffdf00d7e0b7aba32a16fe58 with base e118eb14c4c4d822855f4a775241121f3264d5d2.
- Node: v22.13.0; npm: 10.9.2.
- PR test command: npm test; 115 passed, 0 failed, 0 skipped.
- PR build command: npm run build; completed successfully.
- Exact current branch-head push run: https://github.com/khushifridayagent/Friday/actions/runs/50951338344
- Exact push head: 77614779c0bc1a1d426a74e6a0bb6930a91f89f3; job 157291212583 (verify), completed / success. Checkout, Node setup, tests, build, and cleanup steps all completed successfully.

## Acceptance
- [x] Hosted PR workflow passes with the tested Workroom source head included in the merge ref.
- [x] Hosted push workflow passes on the exact current branch head.
- [x] Hosted test and build steps complete successfully; detailed PR test output recorded above.
- [x] No Workroom runtime or Manager deployment changed.
- [ ] Owner review before any merge.

## Explicitly out of scope
- No Cloudflare Worker deployment, D1 mutation, secret configuration, cron configuration, notifications, or live Manager action.
- The historical Manager remains a separate read-only sidecar. Two genuine native scheduled receipts and deployed-source lineage remain required before its acceptance can be claimed.
