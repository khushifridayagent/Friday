# Jarvis / Friday: verified staging core

A runnable, isolated build of the outcome, identity and capability-upgrade layers from the Jarvis Dot Comparison discussion. Existing Jarvis systems and both original labs are untouched. The upgrade lane was built using GPT-6.2 Astra Max. The release tests were executed as code on Python, not answered by a model.

## Run it

Run from this directory. With Python 3.12 or 3.13 and the system time-zone database (Asia/Kolkata):

    python -B run_demo.py
    python -B verify_release.py

No packages, login, API key, or paid account are required.

The demo runs three separate outcome phases and reopens persisted state. It verifies a real local demo file: the first file is incomplete (WAIT), the second matches both checks (DONE). It also reopens the upgrade ledger before monitoring. A duration-parser profile passes four distinct fixture tranches and stays active. Another passes offline, shadow and canary fixtures, then regresses on the separate monitoring pack; it rolls back and quarantines jobs pinned to that candidate. Existing jobs are not silently repinned. During quiet hours, the demo defers an unsolicited draft.

## Scope and trust boundaries

- **outcomes.py:** Immutable goal contracts, retry and no-progress limits, revision-bound leases, explicit pause/cancel, ambiguous-action hold and recorded reconciliation. Only a trusted host may supply timestamps, receipt fields, owner actions or open the ledger. The demo has no side-effect sender.
- **policy.py:** Model-independent owner revision, fixed grants, preferences, quiet hours, goals and resource reserve. A stale policy or unverified source cannot request a proactive action. It returns draft/hold decisions only.
- **evolution_lane.py:** Two local capability types, content digests, separate ground-truth fixtures, staged scheduling with an injected clock, per-task version pinning, a provisional local switch and rollback. Neither public updates nor a worker can install software, broaden grants or invoke a real provider.
- **Verification:** Unit tests deny socket operations in the interpreter. The demo subprocesses use Python's standard library plus these files and do not contact external systems. The ledgers use transactional SQLite and audit chains; they are not tamper-proof if their trusted host or entire filesystem is compromised.

The proof is deliberately bounded to local fixtures and runtime behavior. It does not prove unattended cloud operation, actual model upgrades, broad reliability, voice quality, autonomous skills, external reconciliation or months of uptime. Review [requirements coverage](REQUIREMENTS.md) and the [hosted acceptance plan](TEST-PLAN.md) before any integration.
