# Friday staging: acceptance scope

The requested Jarvis / Friday design is broader than this release. It contains two existing offline reference artifacts and a later 25-item capability register. This build advances the **trust and release layer**, not all integrations or production autonomy. The two original ZIPs are unchanged.

| Design requirement | This build | How to verify / what remains |
|---|---|---|
| Outcome persistence | Built locally | Separate Python processes run a worker and independently check their actual file. A claimed partial artifact is not done. Restart consumes durable goal state. |
| Immutable goals, versioned owner authorization | Built locally | SQLite transactions fence stale attempts and old revisions; pause/cancel affects future local submissions. Cannot recall an action dispatched externally. |
| Safe handling of ambiguous or duplicate actions | Built as offline decision logic | Stable keys and hold/reconcile semantics tested. No provider calls, external outcome reconciliation, or idempotency guarantees across services. |
| Context portability and protected permissions | Model-independent data model and pin | Pin includes owner revision, grants, quiet hours, preferences and open goals. Real model swap with live tasks, private storage/backup and migration still need verification. |
| Proactive action and interruptions | Local policy decision | Holds unverified evidence, respects Asia/Kolkata quiet hours and reserve, drafts only. Nothing sends a message or creates a system task. |
| Capability discovery and evolution | Offline candidate evaluation and rollout rehearsal | Synthetic packs exercise policy, schedule, and safety gates. See evolution lane and verification results for exact stages. |
| Learning and memory poisoning | Limited trust boundary | External claims are treated as data, not as grants or direct authority. No memory trainer, vector store, or autonomous skill execution. |
| Research breadth, contradictions, MCP and browser | Not implemented here | Requires source connectors, provenance/cost controls and an independent evaluation corpus. |
| Dynamic tool registry, generalized routing and learning | Not implemented here | Canary preferences apply only to bounded fixture adapters, not live models or tools. |
| Deployment, coding, voice and cross-device operation | Not implemented here | No production repo changes, provider credentials, payment, notifications, cloud jobs or install step. |
| Long-running uptime, hosted backup, outcome SLA | Not demonstrated | Requires owner-approved hosting and a separately verified watchdog and recovery rehearsal. |

## Acceptance reasoning

- Independent checks read actual artifacts, rather than treating worker confidence as proof. [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents).
- A failed call does not prove the external effect did not occur. Retry only under verified absence or proven idempotency; this local prototype implements the former as a trusted host evidence handoff. [Temporal Activity definitions](https://docs.temporal.io/activity-definition).
- A local transaction and a hash chain catch classes of errors but are not signatures or protection from an attacker with write access to the journal.
- No indiscriminate permissions, paid fallback, arbitrary code execution, web hooks, or upgrade auto-install. Model authorization lives outside model output.
