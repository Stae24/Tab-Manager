# Playwright E2E Testing Guide

Tests load the built extension (`dist/`) in real Chromium. Read this before writing or changing E2E tests.

## Run

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headed
xvfb-run -a npm run test:e2e      # headless / CI
```

`e2e/**` is excluded from Vitest. Each test gets a fresh temp profile.

## Fixtures and seeding

Fixtures live in `e2e/fixtures/extension.ts`; helpers in `e2e/helpers.ts`.

- Seed state before the dashboard mounts by using `serviceWorker`/`context`/`extensionId`, then calling `openDashboard(...)`; don't use the `dashboard` fixture when seeding is needed.
- Prefer real Chrome state from `serviceWorker.evaluate(() => chrome.tabs.query({}))` with polling/`expect.poll` over sleeps.
- Storage keys: sync `appearanceSettings`; local `vault_local`; sync vault `vault_meta`, `vault_chunk_*`.

## Rules for stable tests

- Scope locators when text or button titles can appear in multiple panels; use `exact: true` for generic role names.
- Text can include adjacent counts or descriptions; use substring/regex matching where needed rather than exact text.
- Collapsed sections must be opened before interacting. Settings panels may only close via backdrop/close button.
- Search input is debounced: wait for a non-zero result/execute count before running commands.
- Commands may skip active tabs or depend on tab/window focus; assert real Chrome state, not just UI.
- Transfer imports accept only applicable URLs (not `data:`); skip-existing can leave the submit button disabled if nothing new remains.
- Use Playwright download events for exports; filenames vary by selected source.
- For persisted settings/preferences, assert stored state via the service worker instead of DOM classes.
- Never run Playwright commands concurrently — parallel runs share `test-results/` artifacts and produce false failures.

## Debugging

```bash
rm -rf test-results
xvfb-run -a npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
```

Inspect `test-results/<test>/error-context.md` and the trace when needed.

## Adding tests and CI

Seed via helpers, keep tests independent and focused on integration behavior (UI permutations belong in Vitest). Verify with `npm run test:fail-only`, `npm run build`, and `xvfb-run -a npm run test:e2e`.

CI (`.github/workflows/ci.yml`): unit tests → build → `npm audit --omit=dev` → Chromium install → E2E.
