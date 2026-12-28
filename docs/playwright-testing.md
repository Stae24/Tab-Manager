# Playwright E2E Testing Guide

This document explains how the Playwright E2E suite is structured, how to run it, and the pitfalls that cost time while building it. Future agents should read this before adding or debugging E2E tests.

## Quick start

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headed (requires a display)
xvfb-run -a npm run test:e2e      # headless Linux / CI
```

- `e2e/` — Playwright specs and fixtures
- `e2e/fixtures/extension.ts` — custom Playwright fixture loading `dist/`
- `e2e/helpers.ts` — seeding, card actions, import/download utilities
- `playwright.config.ts` — single worker, 60s timeout, failure traces/screenshots/videos
- `docs/e2e-plan.md` — the 50 planned E2E scenarios

`e2e/**` is excluded from Vitest (`vitest.config.ts`); otherwise Playwright specs get picked up by `npm test`.

## Architecture

- Tests launch a **real Chromium persistent context** with:
  - `--disable-extensions-except=<dist>`
  - `--load-extension=<dist>`
  - `channel: 'chromium'`
- The extension is loaded from `dist/`, so **run `npm run build` first**.
- Each test gets a fresh temp user-data dir, so storage/tabs/settings are isolated.
- The fixture exposes:
  - `context` — Playwright `BrowserContext` (real browser tabs/windows)
  - `serviceWorker` — extension MV3 service worker for real `chrome.*` calls and storage
  - `extensionId` — extension origin id
  - `dashboard` — extension page opened at `chrome-extension://<id>/index.html`
- For tests that need seeded data before the dashboard mounts, do **not** use the `dashboard` fixture. Use `context`/`serviceWorker`/`extensionId`, seed storage, then call `openDashboard(context, extensionId)`.

## Test data seeding

Helpers in `e2e/helpers.ts`:

| Helper | Purpose |
| --- | --- |
| `seedSettings(sw, patch)` | Merge settings into sync `appearanceSettings` |
| `seedLocalVault(sw, items, settings?)` | Set local vault and disable vault sync for deterministic local persistence |
| `makeVaultTab` / `makeVaultGroup` | Vault fixture builders |
| `createTabPage(context, title)` | Opens a real tab with a deterministic `<title>` |
| `waitForTab(sw, predicate)` | Polls `chrome.tabs.query` until a tab matches |
| `waitForTitle(dashboard, title)` | Polls the dashboard for visible text |
| `cardForTitle` / `hoverCardAction` | Target a `TabCard` action after hovering |
| `rightClickCardAction` | Open card context menu and click an action |
| `openTransferDialog` / `pasteImportAndPreview` | Transfer dialog happy paths |
| `getDownloadText` | Captures a Playwright download and reads its content |

### Storage keys used by the extension

- Sync: `appearanceSettings`
- Local: `vault_local`, `ui_settings_local`
- Sync vault internals: `vault_meta`, `vault_chunk_*`

## Selector rules that prevent flakes

1. **Never use ambiguous text or title locators without scoping.**
   - `getByTitle('Delete Duplicates')` matches both Live and Vault headers. Scope to `dashboard.locator('#vault-dropzone')` or the relevant panel.
   - `getByRole('button', { name: 'FREEZE' })` matches cards/buttons containing FREEZE unless you pass `exact: true`.
   - Radio destinations do not have reliable accessible button names; target them with
     `input[name="transfer-import-destination"][value="..."]`.
2. **Group/Island titles include the tab count in the same text node.**
   - Example: island title `E2E Island` renders as `E2E Island2`. Use substring/regex matching (`waitForTitle` is non-exact) rather than exact text.
3. **Settings controls are inside collapsed sections by default.**
   - Open the settings panel, select the tab, then click the section header (e.g. `Color Themes`) before interacting with its controls.
4. **Search is debounced (100ms).**
   - For `/delete`, `/freeze`, `/save`, wait until the Execute button title reports a non-zero count (`Execute on N tabs`) before clicking. Clicking immediately can execute on 0 tabs.
5. **Command `/freeze` skips active tabs.**
   - Create a second tab after the target so the target is not active, or explicitly wait for the target tab to be inactive in `chrome.tabs.query`.

## Extension-specific pitfalls

- **Data URLs are not valid import URLs.**
  - `parseTransferInput` drops unsafe schemes including `data:`. For transfer-import tests use `https://...` (the tab can still be created even if the network isn't available).
- **Export filenames depend on the selected source.**
  - With only live tabs, filenames start with `live-` (not `all-`). Vault-only starts with `vault-`.
  - Test regexes should accept `^(live|all)-` unless the test explicitly seeds both sources.
- **Downloads work via Playwright download events** inside the extension page; use `getDownloadText()` rather than reading from disk paths manually.
- **Window/active state matters** for Chrome APIs (`discard`, active-tab skipping, restore). Prefer inspecting real state through `chrome.tabs.query` in `serviceWorker.evaluate`.
- **Corrupt sync fallback** can be tested by seeding a local backup, then overwriting sync `vault_meta`/`vault_chunk_0` with bad data and a mismatched checksum.
- **Replace-vault flow** requires two confirmations: select the `replace-vault` radio, click `Replace vault...`, then confirm in the `alertdialog`.

## Debugging workflow

1. Run only the failing test with line reporter:
   ```bash
   rm -rf test-results
   xvfb-run -a npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
   ```
2. Read `test-results/<test>/error-context.md` (DOM snapshot + error).
3. Use `npx playwright show-trace test-results/<test>/trace.zip` if needed.
4. **Do not run multiple Playwright commands in parallel.** They share `test-results/.playwright-artifacts-*` and cause misleading `ENOENT`/context-closed errors. Run tests sequentially.
5. Prefer `expect.poll` around real `chrome.*` state instead of fixed sleeps.

## Adding new E2E tests

- Keep tests focused on one user-visible behavior.
- Seed data with helpers; avoid relying on test order.
- Follow existing test numbering/titles and update `docs/e2e-plan.md` when adding planned scenarios.
- Verify with both:
  ```bash
  npm run test:fail-only
  npm run build
  xvfb-run -a npm run test:e2e
  ```
- Keep the E2E suite small and high-value; exhaustive UI permutations belong in Vitest component tests.

## CI

`.github/workflows/ci.yml` runs:
1. unit tests (`npm run test:fail-only`)
2. build
3. production audit (`npm audit --omit=dev`)
4. Playwright Chromium install and `xvfb-run -a npm run test:e2e`
