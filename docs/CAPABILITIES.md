# Friday capability register

This release hosts a bounded Claude workspace and carries the independent, disconnected outcome/release lab. A feature being specified here does not mean the web app performs it.

| # | Requested capability | Status and boundary |
|---|---|---|
| 1 | Proactive opportunity discovery | Draft suggestions on demand only. No proactive surveillance. |
| 2 | Context-sensitive personalization | Owner selects private saved notes for the active reply. General learned personalization is not implemented. |
| 3 | Reusable preference acquisition | Manual saved context only; no preference inference or writeback. |
| 4 | Model-independent identity | Owner session and library do not depend on Claude. Protected role/goal contracts are lab-only. |
| 5 | Context-loss prevention | Private project persistence and plaintext export; current window transcript is temporary. Lab checks goal recovery from local durable state. |
| 6 | Changing user intentions | Authenticated requests explicit; lab fences paused/cancelled and superseded goals. No running hosted agents to replan. |
| 7 | Permission propagation | Scoped owner login, each request requires consent to send selected material. No downstream integrations or delegated grants. |
| 8 | Intelligent uncertainty | Prompt asks for evidence and unknowns; malformed/unreliable provider output is rejected. No claimed calibration or independent fact checking. |
| 9 | Learning reusable procedures | Not implemented. |
| 10 | Internal strategy optimization | Fixed-fixture upgrade experiments and rollback in lab only. No automatic model swap. |
| 11 | Memory-poisoning protection | Imports and model output are user-visible content, never policy or tool permissions. No claim of perfect prompt-injection resistance. |
| 12 | Skill-poisoning protection | No skill execution surface. Lab candidate gates and quarantine are not a hosted skill manager. |
| 13 | Background reflection | Not enabled. |
| 14 | Dynamic tool discovery | Not implemented. |
| 15 | Wide parallel research | Not implemented. |
| 16 | Research contradiction resolution | Not implemented. Selected documents can be compared in a reply, not researched independently. |
| 17 | Resource allocation | Daily atomic model-call cap and bounded input/output. Lab has a separate explicit reserve. No global multi-project cost optimizer. |
| 18 | Duplicate external-action prevention | No external actions beyond a requested model call; no automatic retry. Lab reconciles ambiguous outcomes locally. |
| 19 | Consistency measurement | Deterministic fixture smoke and release gates in lab. No live Claude correctness or cross-model quality benchmark yet. |
| 20 | Long-duration supervision | Not deployed for the web app. No recurring worker or uptime guarantee. |
| 21 | Cross-device continuity | Saved owner library follows authenticated devices using the same deployment; transcripts do not. Physical mobile or resumed assistant sessions are not claimed. |
| 22 | Intelligent interruption handling | Lab has quiet hours and draft/hold only. No website push or external notification. |
| 23 | Data correction and deletion | Reviewed import, explicit deletion, reimport, and owner export. No deletion at downstream providers or physical erasure/backups claim. |
| 24 | Workflow replay and inspection | Offline verifier and synthetic release/rollback receipts. No web job replay. |
| 25 | Independent governance | Separate Astra Max release review and runtime assertions; no live governance agent or auto-promotion. |

The lab needs Python 3.12 or 3.13; run `cd labs/outcome-release && python -B verify_release.py`. It is not reachable from any web route. A hosted job system, authorized connectors, and exact real-model evidence would be a separate acceptance scope.
