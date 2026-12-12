# Friday HTTP contract

Friday is a single-owner workspace. The public site is not an anonymous Claude proxy. It cannot open a ChatGPT or Dot account; only records that the owner separately imports into this workspace are available.

**Runtime.** The backend uses Web Crypto, Fetch and a bound D1 SQLite database. Apply `server/schema.sql` once; keep the data key backed up securely. See [operations](README.md) for server-side configuration. There is no automatic schema creation on web requests. The API's status booleans indicate **configuration**, not a successful provider call or a verified database migration.

## Requests

Return values are JSON; all responses are marked no-store. The only anonymous operations are status and token login. POST and DELETE require the exact same Origin as the request URL; JSON-bearing POST requests require `Content-Type: application/json`. The server never accepts query-string credentials or a URL for a provider. Unknown or override fields in input objects are rejected. Use HTTPS.

| Method and path | Body or return |
| --- | --- |
| GET /api/status | Configuration flags and `authenticated`. No project names or owner credentials. |
| POST /api/login | `{token}` → `{authenticated:true}` and a Secure, HttpOnly, SameSite=Strict, host-only session cookie. |
| POST /api/logout | Revokes that session server-side and expires its cookie. |
| GET /api/projects | `{projects:[{id,title,excerpt,revision}]}`. Excerpts are at most 120 Unicode code points. |
| POST /api/import | `{projectId,title,text}`; 201 for creation, 200 for an existing identical import, 409 for a conflict/full vault. Different content never overwrites. |
| GET /api/projects/:id | `{project:{id,title,text,revision}}` for a full-text consent preview, without downloading unrelated items. |
| DELETE /api/projects/:id | Explicitly removes the current record. Cannot recall downloads, in-flight provider calls, provider copies or hosting backups. |
| POST /api/search | `{q}` → `{results:[{id,title,excerpt,revision}]}`. Case-insensitive, accent-preserving, Unicode NFC literal substring over project ID, title and body. Query does not enter the URL. |
| GET /api/export | Plaintext owner backup `{version:1,projects:[{projectId,title,text}]}`; keep it out of shared folders or version control. |
| POST /api/chat | `{prompt,contextIds,contextRevisions,history,consent:true}` → `{text,model,contextIds}`. |
| POST /api/suggestions | Same shape, but history must be empty. Outputs are drafts, never executable commands. |

**Consent payload:** `contextIds` is an ordered set of up to eight IDs; `contextRevisions` maps each ID to the 43-character revision returned when it was selected. With no sources, use an empty list and object. Never retrieve replacement revisions as a substitute for consent. Each selected **full text and title**, the prompt, and any explicitly included chat history are sent to Anthropic for that request. Deleted or changed versions fail closed. Project IDs must be lower-case ASCII letters/digits with optional hyphens/underscores after the first character (max 64). Prefer opaque IDs for sensitive subjects: IDs are visible in storage and individual preview/delete paths.

**Bounds:** 64 stored projects, each 120 UTF-16 units of title and 12,000 of text. Prompt up to 4,000 units. Chat may include four complete prior user/assistant pairs (up to 4,000 units per turn). The combined serialized context and history must fit 64 KiB UTF-8; an over-limit request fails rather than cutting sources silently. The day-wide request quota is shared across both windows, counted in UTC; default 12, allowed range 0–50. Failed/uncertain outbound requests still consume a slot and are never automatically retried. A slot limit is not a currency cap or guarantee that the provider will accept a key/model; configure a provider budget separately. The transport has a 15-second timeout and capped output.

## Privacy and recovery boundaries

- Project title and body are AES-256-GCM sealed using a random nonce per insertion and the record ID as authenticated data. Changes or a wrong key cause a visible error rather than empty or fabricated records. ID, timing, sizes, counts and access patterns are not hidden; providers controlling the runtime may access data while the owner uses it. This is **not end-to-end encryption**.
- The data key, owner token, session secret and provider key are separate. A lost data key cannot decrypt previous records. Rotating the session secret or owner token invalidates outstanding sessions, without changing the data key. A session expires after eight hours. The documented owner token is a strong randomly generated secret, not a human password.
- Only the fixed Anthropic HTTPS Messages endpoint can receive an inference call; redirects are not allowed. Dedicated Console Messages keys matching the supported `sk-ant-api03-` form are accepted. An admin key, browser session token, unrelated service credential or client-supplied model/endpoint is not used. A prefix check alone is not proof of entitlement or credit.
- Model output is text data, not an independent verifier. Friday has no execution tools, model authority to change goals, or API endpoints to post messages on the owner's behalf. Truncation, rejection, malformed responses and upstream failures are not shown as a completed reply.
- Chat transcripts are not auto-persisted by the API. Browser windows are separate; only explicitly saved library items are shared across authenticated devices. There is no account scraping, background learning, or automatic upload of opened exports.

## Evidence

`node --test test/core.test.mjs` runs distinct owner session, vault import/deletion, search/export/preview, chat, suggestion, and provider/limits cases against real in-memory SQLite, authenticated encryption, and a **synthetic** HTTP provider. Multiple independent handlers, races, revocations, tampered/replaced records, malformed responses and budget boundaries are covered. These cases are not measured model quality, live Anthropic inference, managed D1 durability or a physical device test.

Official provider references: [Messages](https://platform.claude.com/docs/en/api/messages/create), [API version history](https://platform.claude.com/docs/en/api/versioning), [dedicated Console API-key form](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/authentication).
