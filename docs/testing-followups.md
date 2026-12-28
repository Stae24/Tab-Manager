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
- [x] **Playwright E2E scaffold added** (`playwright.config.ts`, `e2e/`); first 3 smoke scenarios run green.
- [ ] **Expand E2E scenarios** (transfer round-trip, search commands, sidebar/hotkey flow) — see below.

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
  - `e2e/extension.spec.ts` — main flows
  - `e2e/fixtures/extension.ts` — extension loader helper returning `{ context, extensionId, dashboard }`
  - `playwright.config.ts` — single-worker, traces on failure
- **Scripts:** `"test:e2e": "playwright test"` (run `npm run build` first; in headless CI use `xvfb-run -a npm run test:e2e`).
- **Loading the extension:**
  - `chromium.launchPersistentContext(os.tmpdir(), { channel: 'chromium', args: ['--disable-extensions-except=dist', '--load-extension=dist'] })`
  - Get the extension id from `context.serviceWorkers()` / `context.waitForEvent('serviceworker')`.
  - Navigate to `chrome-extension://<id>/index.html`.
  - In CI use `xvfb-run` or headless Chromium with extension support; extension loading may require headed/xvfb depending on Playwright/Chromium version.
- **Suggested first scenarios:**
  1. Extension loads and dashboard renders with seeded tabs.
  2. Opening/saving to vault persists after reload; restore creates tabs.
  3. Transfer export/import round-trip (JSON export → import into vault).
  4. Search commands (group/ungroup/delete) affect real tabs.
  5. Sidebar toggle hotkey/message path (content script on a test page).
- **Isolation:** use fresh temp user data dir per test; clean up any created tabs/windows; avoid depending on local Chrome profile.
