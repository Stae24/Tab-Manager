# Playwright E2E Testing Guide

Tests load the built extension (`dist/`) in real Chromium. Read this before writing or changing E2E tests.

## Run

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headless (default)
PW_HEADLESS=0 npm run test:e2e    # headed, for debugging only
```

**Always run E2E headless when possible.** Headless is the default and passes the full suite; it avoids flashing browser windows and works without a display (including CI). Only use `PW_HEADLESS=0` when you need to watch a failure live while debugging.

`e2e/**` is excluded from Vitest. Each test gets a fresh temp profile.

## Fixtures and seeding

Fixtures live in `e2e/fixtures/extension.ts`; helpers in `e2e/helpers.ts`.

- Seed state before the dashboard mounts by using `serviceWorker`/`context`/`extensionId`, then calling `openDashboard(...)`; don't use the `dashboard` fixture when seeding is needed.
- Prefer real Chrome state from `serviceWorker.evaluate(() => chrome.tabs.query({}))` with polling/`expect.poll` over sleeps.
- Storage keys: sync `appearanceSettings`; local `vault_local`; sync vault `vault_meta`, `vault_chunk_*`.

## Rules for stable tests

- Scope locators when the same title/text appears in both panels (e.g. duplicate/delete buttons); use `exact: true` for generic role names since cards can also match names like `FREEZE`.
- Group titles render next to the tab count (`Island2`), and labels often include descriptions; prefer substring/regex over exact text.
- Select transfer destination radios by `input[name="transfer-import-destination"][value="..."]`, not label text.
- Collapsed settings sections must be opened before interacting; open the panel via `button:has(svg.lucide-settings)` (no accessible name) and close via backdrop/close button (no Escape handler).
- Search is debounced: before `/delete`, `/freeze`, `/save`, wait for `Execute on N tabs` with `N > 0`; `/freeze` skips the active tab, so keep the target inactive.
- Use `createTabPage` or `routeHtmlPage` from `e2e/helpers.ts` for test pages. Routes are registered on the browser context, so duplicated and restored tabs load the same intercepted HTML. Avoid `data:` URLs for tabs that are saved, exported, or imported.
- Transfer imports reject unsafe schemes like `data:` — use `https://...`; filenames are `live-…`, `vault-…`, or `all-…` depending on source, and Playwright download events are required.
- Skip-existing import disables `Add to vault` if every imported tab is already in the vault; keep at least one new tab in that scenario.
- For persisted settings/preferences, assert synced storage via the service worker instead of DOM classes.
- The suite runs with one worker (`workers: 1`). Do not run multiple Playwright commands at the same time; they share `test-results/` artifacts and can produce false failures.

## Debugging

```bash
rm -rf test-results
npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
# Add PW_HEADLESS=0 to watch it run in a visible browser
```

Inspect `test-results/<test>/error-context.md` and the trace when needed.

## Adding tests and CI

Seed via helpers, keep tests independent and focused on integration behavior (UI permutations belong in Vitest). Verify with `npm run test`, `npm run build`, and `npm run test:e2e` (headless).

CI (`.github/workflows/ci.yml`): unit tests → build → `npm audit --omit=dev` → Chromium install → E2E.
