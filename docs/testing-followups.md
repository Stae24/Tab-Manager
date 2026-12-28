# Testing Follow-ups

Snapshot after the unit/component test hardening pass (baseline commit `9b2e169`).

## Current state

- `npm run test:fail-only`: passing
- `npm run build`: passing (`tsc && vite build`)
- `npm audit` / `npm audit --omit=dev`: 0 vulnerabilities
- Coverage: ~84% lines / ~76% branches / ~81% functions
- No assertion-free tests flagged by the static test scan

## Open items

- [x] Replace-vault / backup flow landed in `64affcb`.
- [ ] **Lowest remaining coverage files** (mostly deep/repetitive UI branches):
  - `src/components/LayoutTab.tsx` (~40% lines, ~97% branches — many near-identical sliders)
  - `src/components/TabCard.tsx` (~50% lines — context-menu / bulk-action branches)
  - `src/components/TransferDialog.tsx`, `AppearanceSettingsPanel.tsx`, `SearchBar` (~65–70%)
  - `src/background.ts` (~74%), `src/services/sidebarService.ts` (~72%)
- [x] **CI workflow added** (`.github/workflows/ci.yml`): unit tests, build, production audit, and E2E with Playwright Chromium.
- [ ] **Audit remaining fire-and-forget async calls** (e.g. `TabCard` unsave / hint actions) so rejected promises are always logged/caught.
- [x] **Playwright E2E scaffold added** (`playwright.config.ts`, `e2e/`); 50 scenarios implemented across 6 spec files.
- [ ] **Close remaining E2E gaps** (true export-to-import round trip, sidebar/hotkey content-script flow, vault backup flow) — see below.

## Why E2E is worth adding

Unit tests mock `chrome.*`, so they cannot catch:

- manifest / service worker registration problems
- `chrome.tabs`, `tabGroups`, `storage`, `sidePanel` permission/wiring issues
- real tab sync, vault persistence across reload, and restore flows
- content-script hotkey/message wiring
- extension loading/build packaging regressions

## Recommended E2E setup

- **Tool:** `@playwright/test` with Chromium persistent context (supports MV3 extension loading).
- **Folder layout (implemented):**
  - `e2e/shell.spec.ts` — shell and transfer dialog smoke tests
  - `e2e/live-tabs.spec.ts` — live tab sync and context actions
  - `e2e/search.spec.ts` — search, filters, and tab commands
  - `e2e/vault.spec.ts` — vault persistence and actions
  - `e2e/transfer.spec.ts` — export and import flows
  - `e2e/settings-resilience.spec.ts` — settings and corrupt-vault fallback
  - `e2e/fixtures/extension.ts` — extension loader fixture returning `{ context, serviceWorker, extensionId, dashboard }`
  - `e2e/helpers.ts` — shared seeding, tab, page-route, and download helpers
  - `playwright.config.ts` — single-worker, traces/screenshots/video on failure
- **Scripts:** `"test:e2e": "playwright test"` (run `npm run build` first; on Linux CI use `xvfb-run -a npm run test:e2e`, or `PW_HEADLESS=1 npm run test:e2e` for headless Chromium when supported).
- **Loading the extension:**
  - Create an isolated profile per launch and remove it after closing the context:
    ```ts
    const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tab-manager-e2e-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      args: ['--disable-extensions-except=dist', '--load-extension=dist'],
    });
    // ...run tests...
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
    ```
  - Get the extension id from `context.serviceWorkers()` / `context.waitForEvent('serviceworker')`.
  - Navigate to `chrome-extension://<id>/index.html`.
  - In CI use `xvfb-run -a npm run test:e2e` (headed Chromium on a virtual display); `PW_HEADLESS=1` selects headless Chromium when supported.
- **Scenario coverage:**
  1. [x] Extension loads and dashboard renders with seeded tabs.
  2. [x] Saving to vault persists after reload; restore creates tabs.
  3. [~] Transfer export and import are covered separately; a true export-to-import round trip is still open.
  4. [x] Search commands (delete, freeze, save, group) affect real tabs; an explicit ungroup flow is still open.
  5. [ ] Sidebar toggle hotkey/message path (content script on a test page) is still open.
- **Isolation:** use fresh temp user data dir per test; clean up any created tabs/windows; avoid depending on local Chrome profile.
