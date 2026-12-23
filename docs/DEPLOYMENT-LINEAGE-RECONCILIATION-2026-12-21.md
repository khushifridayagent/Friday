# Friday deployment-lineage reconciliation — 2026-12-21

## Scope and safety

This is an isolated documentation checkpoint based on the reviewed Manager source commit
`078e973f6810e8daef9b514177e824b4c225dba9`. It does not change Cloudflare, D1, the
staging or connected Worker, schedules, secrets, or the original Friday Workroom.

## Evidence fetched

- Historical Manager README:
  `manager-sidecar/README.md` at the reviewed commit; blob
  `fe8a2dea2fa01963b887ca203f9c9ddd93c88902`.
- Historical acceptance contract:
  `manager-sidecar/docs/ACCEPTANCE.md` at the reviewed commit; blob
  `8d02f1d86b26cbe59a103436150c6c641ba392c0`.
- Current `main` root README: only the two-line placeholder
  `# Friday / Saturday`; blob `966fb695bca96c5a92bee146612d7b3b4bd925c1`.
- The historical `manager-sidecar/README.md` is not present at the current default-branch
  path (GitHub contents API returned 404).
- The historical acceptance document specifies a native 15-minute Cloudflare Cron Trigger,
  dedicated D1 binding, owner/session secrets, and a real scheduled receipt. A manual
  `Check now` is explicitly not a native scheduler receipt.
- The transcript's 2026-12-13 connected-Worker inspection reported a configured 15-minute
  schedule but zero scheduler receipts and zero monitoring runs at that inspection time.
  That is historical evidence, not a current live read.

## What is not established

- Which source commit currently backs `friday-connected` or the staging Worker.
- Whether the current Worker still has the documented D1 schema and binding.
- Whether the native Cron Trigger is currently attached and invoking the deployed code.
- Any current native scheduled receipt, or the two independent unattended receipts required
  by the later project decision.
- Whether the owner token has since been configured. Secret values must never be retrieved
  or recorded here.

## Safe reconciliation procedure

1. Obtain Cloudflare's current Worker deployment metadata and exact deployed version ID.
2. Compare its deployed asset/module bytes or reproducible build hash with the reviewed source
   commit before making any code or configuration change.
3. Read only non-secret trigger metadata and D1 health/receipt counts; never read secret values.
4. If source lineage differs, recover the matching source into a separate branch and review
   the diff. Do not overwrite the live Worker or reattach a schedule speculatively.
5. After the owner has configured the required secret in Cloudflare, observe two distinct
   native scheduled callbacks against the same explicitly approved public GitHub workflow.
   Each receipt must identify the scheduled event and exact GitHub run/attempt evidence.
6. A manual check, synthetic clock test, simulated soak, direct GitHub API request, or
   deployment success does not substitute for a native scheduled receipt.

## Acceptance ledger

- [x] Historical source README fetched at the exact reviewed commit.
- [x] Historical acceptance contract fetched at the exact reviewed commit.
- [x] Current default-branch root README fetched.
- [x] Historical source-path absence on current `main` confirmed by 404.
- [ ] Current Cloudflare deployment version and source lineage independently verified.
- [ ] Current native trigger and D1 binding metadata verified.
- [ ] Two distinct native scheduled receipts independently verified.
- [ ] No production or original Workroom changes made.

## Prohibited actions retained

No GitHub workflow dispatch, repository write, deployment, D1 mutation, external notification,
or private-project monitoring target registration is authorized by this checkpoint.
No secrets, tokens, private repository names, or user data belong in this document.
