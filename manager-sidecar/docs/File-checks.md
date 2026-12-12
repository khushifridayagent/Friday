# Verify a file at a workflow commit

Apply manager/schema.sql followed by manager/runtime-schema.sql to a dedicated D1 database before enabling the Worker. For an existing manager database the second script is additive and can be reapplied. Build the assets with `npm run build`. Keep the existing owner authentication and exclusion settings. No new secret is needed.

Choose **Add a file check** under a watched public workflow. Enter a repository path and the SHA-256 of independently approved bytes, for example from `sha256sum out/report.json`. Save and select **Check source** or wait for the next eligible poll. Only pin public paths. A single check can be revised or removed. Refresh after a conflicting edit.

After corroborating a successful attempt, Friday requests the file at its exact commit under the same GitHub request budget. It checks a base64 response for a nonempty file of at most 393,216 bytes. The bounded JSON response must also fit in 600,000 bytes. Each path component must use letters, numbers, underscores, periods or hyphens. File bytes are discarded after hashing.

**Matched** applies only to the recorded commit. **Mismatch** means the bytes differ. **Unavailable** means the file could not be verified and Friday will try again on a later eligible pass. **Pending** means current evidence is missing or an incident remains open. A paused watch cannot confirm a new result. A green run and a mismatched file may coexist. The clock counters describe workflow observations only.

History retains up to 96 distinct observations per target, including file checks and their expected and observed hashes. Removing a check stops future verification and preserves history. Checks cannot prove deployment, publication, file authorship or semantic quality. This release does not read private repositories or write to GitHub.

Run `npm test` in this directory using Node 24. With Playwright available, set FRIDAY_CHROMIUM to a Chromium executable and run `node --test test/manager-browser.cjs`. Test provider and browser API responses are synthetic. Verify real scheduler receipts separately after deployment.
