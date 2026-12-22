# Friday / Project Manager

An isolated, read-only operations desk. It continuously owns one narrowly defined responsibility per registered target: observe the latest eligible GitHub Actions run for **one repository + branch + workflow**, investigate a recorded failure using bounded job metadata, keep a durable open incident until a newer independently corroborated green run is seen, and expose a private evidence timeline. The routine uses GitHub's public read-only endpoints and does not require a model.

It does not modify repositories, dispatch actions, merge, deploy, read logs, send notifications, or inherit ChatGPT/Dot tools or sessions. It is **not** a general developer agent or verified replacement for Dot.

## Run and deploy

1. Read [Scope and evidence](docs/ACCEPTANCE.md).
2. With Node 22.13 or newer: `npm test`, then `npm run build`. Integration tests use real SQLite, Web Crypto, and test doubles for provider responses. Browser tests are separate: install Playwright in a scratch dev environment, point `NODE_PATH` to its modules, set `FRIDAY_CHROMIUM` if needed, and run `node --test test/manager-browser.cjs`.
3. Deploy to an isolated Worker with both `manager/schema.sql` and `manager/runtime-schema.sql` applied to a dedicated D1 named in its `MANAGER_DB` binding. Use the example deployment file or upload equivalent modules. The Worker exposes no HTTP scheduler trigger.
4. Store independent random `FRIDAY_OWNER_TOKEN` and `FRIDAY_SESSION_SECRET` as Worker secrets (each 32–128 printable non-space ASCII characters). For each run `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` separately. Only the owner token is typed into the site. Optional `MANAGER_GITHUB_TOKEN` is a fine-grained GitHub token stored only as a Worker secret, scoped to the selected repositories with **Actions: read-only** and **Metadata: read-only**. It is sent only to the fixed `api.github.com` endpoints and is never returned or logged. If omitted, only public repositories can be monitored. Optional `MANAGER_EXCLUDED_NAMES` is a comma-separated internal deny list of 3–80 alphanumeric characters per entry after folding punctuation; never expose sensitive private names in the repo. No model API key is required.
5. Add a unique label, public or private GitHub repo, intended branch and exact workflow filename or numeric ID. Private repos require the optional read-only token above. Enable a native `*/15 * * * *` Cron Trigger. Read `/api/manager/health` after sign-in or check the desk: only a real recorded scheduled callback is native execution evidence. “Check now” is manual and cannot count as a scheduled receipt.

Sources: [GitHub Actions workflow-runs API](https://docs.github.com/en/rest/actions/workflow-runs), [workflow jobs API](https://docs.github.com/en/rest/actions/workflow-jobs), [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).


## Hosted source verification

- Exact pre-documentation test head: `53204c129cd8167b7ae0b0a49feda9313e9e3522`.
- [GitHub Actions run 51068615507](https://github.com/khushifridayagent/Friday/actions/runs/51068615507) passed 89/89 Manager tests and the asset build on Node 22.13.
- This verifies source and simulated SQLite/runtime behavior only. No Worker, dedicated D1 database, secret, native Cron Trigger, or production deployment has been configured or verified.
- The deployment acceptance gate still requires two distinct native scheduled receipts and owner-only access verification before claiming unattended operation.
