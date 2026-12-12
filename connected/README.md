# Friday connected edition

This entry point combines the workrooms, encrypted project shelf, and GitHub manager on a single origin. It uses one eight-hour owner session. The root and manager-only entry points remain available as independent deployments. The older capability register describes the original workrooms.

## First use

1. In the connected Worker's Settings → Variables and Secrets, create **FRIDAY_OWNER_TOKEN** as a Secret. Generate a random 32–128 character printable password without spaces and store it in your password manager. Save and deploy. Keep the session and encryption secrets already installed. Changing the encryption key without a migration makes saved notes unreadable.
2. Open Manager, unlock with the owner token, then add an ID, repository, branch and exact workflow filename or numeric ID. Use Check source once. Check the separate scheduler receipt after a scheduled interval. A clock receipt can exist even if no target succeeded.
3. Open Chat or Suggestions. Choose Read briefing to see the latest stored observations ranked by urgency. Expand a project and choose Add to prompt. Inspect the text before sending. This adds a snapshot, which can become stale. The model cannot write to GitHub.
4. In Projects, import selected notes or chat exports. Review them for secrets. Notes are encrypted in D1, while workflow metadata and file hashes are stored as structured records. A downloaded notes backup is plaintext. Chat transcripts are temporary. A previous deployment's shelf is separate. Export there and import the selected entries here if needed.
5. To confirm an exact file, enter a repository path and independently computed SHA-256. See [File checks](../manager-sidecar/docs/File-checks.md). An approved hash proves only byte equality at the observed commit.

## Provider choices

The connected Worker uses its AI binding for Llama 3.3 70B when both Anthropic settings are absent. The request review shows the specific provider and model. No automatic provider retries or failover. Workers AI uses account quota and may incur charges depending on the plan. The application limits user model requests to 12 per UTC day by default. Set FRIDAY_DAILY_CALL_LIMIT to 0 to stop interactive model calls or an integer up to 50. This is a call count, not a currency limit. The optional scheduled trial below has a separate budget.

To select Claude, set ANTHROPIC_API_KEY as a Secret from the Anthropic Console and ANTHROPIC_MODEL to an exact enabled Claude model ID. This deployment supports Console Messages keys beginning with sk-ant-api03-. One incomplete setting disables the provider. A model change after review prevents dispatch. No Groq or Gemini token is required.

## GitHub monitoring

Public reads need no token. For private reads, use a Secret named FRIDAY_PRIVATE_REPOS containing comma-separated owner/repo identifiers and a separate FRIDAY_GITHUB_READ_TOKEN fine-grained GitHub token scoped only to those repositories, with Actions read and Contents read for file checks. Metadata visibility is required. Only exact matching repositories receive the credential. Use MANAGER_EXCLUDED_NAMES to block additional projects, retaining any existing protections.

A 15-minute scheduler checks up to two due projects from a maximum of 16. The read budget is 48 per hour, shared with manual checks. Backoff, pauses and quota can delay observations. Historical observations are bounded. A workflow failure and a file mismatch are distinct. A passing workflow does not certify publication, deployment or business results.

## Optional recovery

Disabled unless both dedicated secrets below are configured. Do not enable for repositories where branch pushes trigger deployment or other unwanted actions. The GitHub token needs Contents write only on the selected repository. An existing watch must have both an earlier verified file and a fresh mismatch under the same goal. A scheduled pass can then create a new review branch and restore that file. No merge, PR, direct base-branch edit or deployment is performed. The review branch itself may trigger repository workflows. Only flat txt, md or csv files under docs/ or reports/ are eligible.

- FRIDAY_REPAIR_TOKEN is a separate fine-grained token.
- FRIDAY_REPAIR_SCOPE is one JSON object, for example `{"id":"example","repo":"owner/repository","branch":"main","workflow":"ci.yml","path":"docs/report.txt","digest":"replace-with-64-lowercase-hex-digits"}`.

The daily reservation limit is two. Ambiguous writes remain held, including a process that stops after reserving an operation. Inspect the branch and the latest recovery in Read briefing before changing the goal. Pausing prevents subsequent dispatches once observed. It cannot recall a request already sent. Remove both secrets to disable recovery.

## Optional model trial

The daily trial is off by default. To opt in, set FRIDAY_TRIAL_MODEL to @cf/meta/llama-3.1-8b-instruct-fp8 and FRIDAY_TRIAL_ID to a new 3–32 character lowercase alphanumeric or hyphen identifier. Claude settings must be absent. A successful midnight UTC scheduler tick runs two additional inference requests on synthetic inputs. Each round compares ten exact answers on basic arithmetic and operational rules. The stages are baseline, shadow and a synthetic canary. No project content goes to the candidate during these tests. The test family repeats with varied numbers and order, so it cannot establish general superiority.

Review the trial in Read briefing. Only after evaluating the model for your own use, set FRIDAY_PROMOTE_TRIAL equal to the trial ID to allow promotion after three perfect rounds. Subsequent daily monitoring, a candidate request error or evidence older than 30 hours can revert routing to the baseline. Remove the approval immediately to restore baseline routing. A failed or expired cycle needs a new ID. There is no automatic discovery or installation of arbitrary code or models.

## Build and verification

Use Node 24, esbuild 0.28.2 on PATH, and Playwright with Chromium for browser runs. From the repository root run

```sh
sh connected/build.sh
npm test
(cd manager-sidecar && npm test)
node --test test/ui-browser.cjs manager-sidecar/test/manager-browser.cjs
node connected/browser.cjs
(cd labs/outcome-release && python -B verify_release.py)
```

Set FRIDAY_CHROMIUM to the installed Chromium executable. The connected journey uses the built Worker with SQLite and a synthetic AI binding. Provider, private repository, recovery and upgrade tests use fixtures. The Python lab is independent of the deployed Worker.

For a fresh deployment, apply server/schema.sql, manager-sidecar/manager/schema.sql, manager-sidecar/manager/runtime-schema.sql, connected/repairs.sql and connected/evolution.sql in order to an isolated D1 database. Upload dist/connected.mjs as an ES module. Bind FRIDAY_DB and AI. Set a random independent FRIDAY_SESSION_SECRET and a separate FRIDAY_DATA_KEY containing exactly 32 random bytes encoded as unpadded base64url. Add the owner secret and configure the UTC cron expression `*/15 * * * *`. Never commit secret values.
