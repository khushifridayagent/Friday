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

## Acceptance
- [ ] Hosted push workflow passes on exact branch head.
- [ ] Hosted PR workflow passes on exact PR head.
- [ ] Test output and build output are inspected.
- [ ] No Workroom runtime or Manager deployment changed.
- [ ] Owner review before any merge.

## Explicitly out of scope
- No Cloudflare Worker deployment, D1 mutation, secret configuration, cron configuration, notifications, or live Manager action.
- The historical Manager remains a separate read-only sidecar. Two genuine native scheduled receipts and deployed-source lineage remain required before its acceptance can be claimed.
