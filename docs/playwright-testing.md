# Playwright E2E Testing Guide

Loads the built extension (`dist/`) in real Chromium. Current suite: 50 tests across 6 spec files.

## Run

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headed
xvfb-run -a npm run test:e2e      # headless / CI
```

`e2e/**` is excluded from Vitest. Each test gets a fresh temp profile.

## Fixtures and seeding

Fixtures: `context`, `serviceWorker`, `extensionId`, `dashboard`; helpers in `e2e/helpers.ts`.

- To seed state before the dashboard mounts, don't use `dashboard`: seed through `serviceWorker`, then call `openDashboard(context, extensionId)`.
- Storage keys: sync `appearanceSettings`; local `vault_local`; sync vault `vault_meta`, `vault_chunk_*`.
- Prefer real Chrome state via `serviceWorker.evaluate(() => chrome.tabs.query({}))` / `expect.poll` over sleeps.

## Flake-prevention rules

- **Scope locators.** `Delete Duplicates` exists in both panels — scope to `#vault-dropzone`. Use `exact: true` for generic button names like `FREEZE`.
- **Group titles include the tab count** (`E2E Island2`). Match by substring/regex, not exact.
- **Settings sections start collapsed**; click the tab then section header before interacting. Open the panel via `button:has(svg.lucide-settings)` (it has no accessible name). The panel has no Escape handler — close via backdrop or close button.
- **Search debounces (100ms).** Before executing `/delete`, `/freeze`, `/save`, wait for `Execute on N tabs` with `N > 0`.
- **`/freeze` skips the active tab**; create another tab after the target or wait until it is inactive.
- **Transfer destination radios** are selected via `input[name="transfer-import-destination"][value="..."]`.

## Extension pitfalls

- `data:` URLs are rejected as transfer imports — use `https://...` URLs in import tests.
- Export filenames follow the source: `live-…`, `vault-…`, or `all-…`. Use Playwright download events (`getDownloadText`).
- Replace-vault requires selecting the radio, clicking `Replace vault...`, then confirming in the `alertdialog`.
- Skip-existing import disables **Add to vault** if every imported tab is a duplicate; include at least one new tab to submit.
- For theme-persistence assertions, read the synced `appearanceSettings.theme` via the service worker instead of relying on the DOM dark class.

## Debugging

```bash
rm -rf test-results
xvfb-run -a npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
```

- Inspect `test-results/<test>/error-context.md` and `trace.zip`.
- **Never run Playwright commands in parallel** — shared `test-results` artifacts cause false `ENOENT` / context-closed failures.

## Adding tests and CI

Seed via helpers, avoid order dependence, and focus on integration behavior (UI permutations belong in Vitest). Verify with `npm run test:fail-only`, `npm run build`, and `xvfb-run -a npm run test:e2e`.

CI (`.github/workflows/ci.yml`): unit tests → build → `npm audit --omit=dev` → Chromium install → E2E.
