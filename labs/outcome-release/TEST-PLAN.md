# From staging to a real deployment

**No live deployment is authorized or implied by running this package.**

1. Confirm which isolated private repo and staging account should host Friday. Compare against the existing Jarvis queue, private canary receipts, restore mechanism, and owners without editing the existing runtime.
2. Install only audited adapters for one benign read-only user task. Start with a fixed expected artifact, two independently verified cases, and explicit latency, correctness, and no-action budgets. Confirm zero paid fallback, no raw private data in output, provider permissions and quotas, and one credential lifetime.
3. Freeze candidate IDs, versions and fixed cases before running. Use a different monitoring set after a staged promotion. Keep identity, goals, grants and unfinished work outside model sessions; a model change must not silently expand privileges.
4. Prove scheduler delivery and storage survival in private staging after a controlled restart. Record scheduled vs actual time, misses, and last healthy receipt. Observe both retry and duplicate cases. Separately test cancellation while a worker is active, quota exhaustion, disk errors and unknown provider outcomes.
5. Keep the prior adapter and a verified recovery checkpoint available. Run shadow mode and then canary with an independent supervisor. Roll back on a hard regression, missing evidence, permission expansion, or drift. Require an owner decision before any production write, external communication, paid call, or permission change.
6. Treat prolonged operation as an evidence claim only after real-user authorized tests and independent uptime measurements. Do not extrapolate months of availability from a local run, a single successful cron, or a synthetic pass.

The build distinguishes fixture proof, hosted proof, and production proof. It does not treat them as equivalent.
