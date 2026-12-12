# Friday: operator-neutral documentation

Friday is a single-owner workspace. **Chat** and **Suggestions** are separate pages with separate, temporary transcripts. Both can use the same owner-curated project library. The library is not the owner's ChatGPT account or a connector to old project systems.

- **Projects:** paste a curated project summary, or open a supported ChatGPT conversation JSON or Friday snapshot export, review a selected visible text branch, and save it as a private snapshot. The raw export stays in the browser. No ZIP, account sign-in, automatic background sync, media, tools, or ChatGPT Projects mapping.
- **Claude:** explicit per-request consent. Friday sends the prompt, any approved earlier turns, and only the selected project text within request caps. Treat responses as advice, not verified outcomes. No action tools, no background calls. An unset or rejected key is not an AI fallback.
- **Data:** authenticated AES-GCM encrypted project titles and bodies in Cloudflare D1; record IDs/timestamps operational metadata are not encrypted by the app. Early code reviews, mock tests, and encrypted-at-rest storage are not a guarantee against compromise. A downloaded project export is plaintext; protect it. Deletion in Friday does not erase previously sent provider data or override provider backup retention.
- **Key handling:** put secret values only in your deployment's secret settings, not in the repo, chat, logs, or frontend. The model ID is configuration, not a key. Using Claude may incur Anthropic API usage charges; login and project editing do not call Claude.
- **Review:** repo visibility is not an authorization boundary, and nested Markdown is public. Owner-specific instructions and deployment access details do not belong in the repository.

## Run and verify

Use Node 22.13 or newer, with its built-in SQLite module. There are no npm runtime dependencies.

```sh
npm test
npm run build
node scripts/local.mjs
```

The loopback server has no default credentials and fails closed until configured. Use a dedicated test environment for authentication and storage tests. The production entry point is `server/worker.mjs` with generated `dist/assets.mjs`; apply `server/schema.sql` to a dedicated D1 database bound as `FRIDAY_DB`. Use the build configuration template or equivalent Worker module multipart upload. Do not enable request-content analytics or traces that collect private data. Search terms go in same-origin POST bodies, not URLs. Consent includes a revision token so that changing a selected record in another window invalidates the consent.

Required server variables:

| Variable | Source |
|---|---|
| `FRIDAY_OWNER_TOKEN` | Random owner login phrase/token, minimum 32 printable ASCII characters. |
| `FRIDAY_SESSION_SECRET` | Independently generated session secret, minimum 32 printable ASCII characters. |
| `FRIDAY_DATA_KEY` | Exactly 32 random bytes encoded as unpadded base64url, 43 characters. Keep a protected backup; losing it makes stored titles and texts unreadable. |
| `ANTHROPIC_API_KEY` | API key from the [Claude Console](https://platform.claude.com/settings/keys); omit until authorizing inference. |
| `ANTHROPIC_MODEL` | Exact model ID enabled for that API workspace. Do not guess it from a chat subscription or UI label. |

For each of Friday's three independent secrets, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` separately. Save the owner token in a password manager; save the key separately. Never share either.

Official references: [ChatGPT export](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data), [Anthropic API](https://platform.claude.com/docs/en/api/overview), [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), [Anthropic API data retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

See [Capability register](CAPABILITIES.md). A proposed capability, offline acceptance, and a live deployment are three different states.
