# Testing Follow-ups

Snapshot after the unit/component test hardening pass (baseline commit `9b2e169`).

## Current state

- `npm run test:fail-only`: passing
- `npm run build`: passing (`tsc && vite build`)
- E2E: 78 scenarios across 11 spec files, passing in Chromium on Linux (2026-12-28)
- Browser-only manual checks: `docs/browser-checks.md`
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
- [x] **Playwright E2E scaffold added** (`playwright.config.ts`, `e2e/`); 78 scenarios implemented across 11 spec files.
- [x] **Close remaining E2E gaps** (2026-12-28): hotkey recording/content-script flow (`51`–`53`), settings/layout/accessibility (`54`–`58`), drag/drop (`59`–`65`), vault sync/quota/frozen/transfer round trip (`70`–`80`), and external refresh/window state (`81`–`82`). The remaining manual-only checks are in `docs/browser-checks.md`.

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
  - `e2e/hotkeys.spec.ts` — hotkey recording and manager page hotkeys
  - `e2e/settings-ui.spec.ts` — settings tabs, layout, divider, accessibility, themes
  - `e2e/drag-drop.spec.ts` — live, group, vault, and new-island drag and drop
  - `e2e/vault-sync.spec.ts` — sync quota, local fallback, frozen vault state, transfer round trip
  - `e2e/live-refresh.spec.ts` — external group changes and window sticky state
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
  3. [x] Transfer export and import are covered, including a true frozen-vault file export-to-import round trip (`76`).
  4. [x] Search commands (delete, freeze, save, group) affect real tabs; an explicit ungroup flow is still open.
  5. [x] Sidebar/manager hotkey recording and content-script message path on a test page (`51`–`53`). The native side panel UI remains a manual check in `docs/browser-checks.md`.
- **Isolation:** use fresh temp user data dir per test; clean up any created tabs/windows; avoid depending on local Chrome profile.
