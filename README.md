# Friday / Saturday

A single-owner workspace for private project context, bounded Claude-assisted replies, and separate local engineering experiments.

**Friday is not a general autonomous agent.** The shipped web workspace has explicit owner authentication, a private encrypted project library, separate Chat and Suggestions pages, and per-request consent before selected project material is sent to Anthropic. It does not run background agents, discover opportunities proactively, execute tools, or sync ChatGPT/Claude accounts.

## What is included

- **Private project library:** import a reviewed visible text branch from supported ChatGPT conversation JSON or Friday snapshot exports; the raw export stays in the browser.
- **Separate workrooms:** Chat and Suggestions use separate temporary transcripts and can draw on owner-curated saved project notes.
- **Explicit Claude requests:** only the prompt, approved prior turns, and selected project text are sent, within request caps. A Claude API key and enabled model are optional and must be configured by the owner.
- **Encrypted storage:** project titles and bodies are AES-GCM encrypted in Cloudflare D1. Record IDs and timestamps remain operational metadata. Plaintext exports must be protected.
- **Disconnected outcome/release lab:** `labs/outcome-release` is a separate Python experiment, not a hosted web capability.

## Run locally

Requirements: Node 22.13 or newer and its built-in SQLite module. The app has no npm runtime dependencies.

```sh
npm test
npm run build
node scripts/local.mjs
```

For the broader local acceptance path, including loopback HTTP and restart persistence checks:

```sh
sh scripts/verify-local.sh
```

The optional Chromium suite requires a separately installed Playwright/Chromium setup; see [release verification](docs/VERIFICATION.md).

## Deployment and security boundaries

The production entry point is `server/worker.mjs` with generated `dist/assets.mjs`. Apply `server/schema.sql` to a dedicated Cloudflare D1 database bound as `FRIDAY_DB`. Configure the owner token, session secret and 32-byte data key only in deployment secret settings. Keep protected backups of the data key; losing it makes encrypted titles and bodies unreadable.

An Anthropic API key is optional. Claude inference occurs only after explicit consent and may incur API charges; a Claude chat subscription does not provide API quota. Do not put secrets, owner-specific deployment instructions, or private project data in this public repository.

## Honest capability limits

The capability register distinguishes shipped web features from disconnected lab work and unimplemented ideas. Offline tests do not prove live Anthropic behavior, production hosting, physical-device acceptance, or all proposed capabilities.

- [Operator-neutral documentation](docs/README.md)
- [Capability register and boundaries](docs/CAPABILITIES.md)
- [Release verification evidence](docs/VERIFICATION.md)
- [API and request contracts](docs/API.md)
- [Outcome/release lab](labs/outcome-release/README.md)
