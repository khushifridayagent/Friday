# Friday release verification

The shipped workspace passed these distinct, reproducible groups. Checks within a group cover success, rejection, bounds, repeat behavior, or interactions; tests were not counted again simply for running a second interpreter.

| Test surface | Checks |
|---|---:|
| Owner sessions and privacy gates | 14 |
| Encrypted project import and deletion | 14 |
| Private library search, preview and export | 15 |
| Claude Chat request and privacy contract | 14 |
| Claude Suggestions and separation | 12 |
| Provider transport, errors and budget | 15 |
| Local export parser | 19 |
| HTTP public surface | 12 |
| Actual Chromium: Chat / Suggestions / exact context-consent | 12 / 10 / 11 |
| Actual Chromium: private shelf / access / routing and responsive UI | 13 / 10 / 11 |
| Offline prior-design lab: outcome/restart, policy and release rolls | 48 |

Node unit and API integration: **115**; optional Chromium suite **67**. The Chromium test drives the real page with isolated controlled endpoints. Core request tests exercise real SQLite and Web Crypto with a test double at the Anthropic transport boundary. The lab also ran on CPython 3.12.16 and 3.13.5; both passed 48. Its end-to-end scenario exits and reopens durable state, verifies a real fixture file and observes a deliberately failing staged upgrade roll back.

Run `sh scripts/verify-local.sh`; this additionally checks the built app over real loopback HTTP and stores/reopens an encrypted SQLite file across server restarts. Optional browser tests: install Playwright in an isolated development directory and set its module directory as `NODE_PATH`, then run `node --test test/ui-browser.cjs`. Set `FRIDAY_CHROMIUM` to a compatible Chromium executable if needed. The release browser was Chrome for Testing 151.0.7922.34, and the suite used 320- and 390-CSS-pixel phone layouts in addition to desktop. This was not a physical-phone run.

Use `node scripts/verify-host.mjs https://your-friday-host.example/` to compare served assets byte-for-byte and check the uncredentialed workspace. A correctly sealed host refuses private reads; this is not an authenticated session. No test double is a paid production Claude response. Valid credentials, a workspace-authorized model ID and a deliberately approved first request are needed for acceptance against Anthropic itself. Nothing here asserts full 25-item live capability parity, unattended browser or repo operation, provider uptime, or perfect security.
