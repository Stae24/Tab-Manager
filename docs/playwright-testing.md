# Playwright E2E Testing Guide

Loads the built extension (`dist/`) in real Chromium. Read this before changing or debugging E2E tests. Current suite: 50 Playwright tests across 6 spec files.

## Quick start

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headed (needs a display)
xvfb-run -a npm run test:e2e      # headless Linux / CI
```

## Layout

- `e2e/` — specs and fixtures
- `e2e/fixtures/extension.ts` — loads `dist/` and exposes `context`, `serviceWorker`, `extensionId`, `dashboard`
- `e2e/helpers.ts` — seeding, cards, import/download helpers
- `playwright.config.ts` — single worker, 60s timeout, failure traces/screenshots/videos
- `e2e/**` is excluded from Vitest in `vitest.config.ts`

## Architecture

- Launches a persistent Chromium context with `channel: 'chromium'`, `--disable-extensions-except=<dist>`, and `--load-extension=<dist>`.
- Every test gets a fresh temp profile, so storage/tabs/settings are isolated.
- `dashboard` opens `chrome-extension://<id>/index.html`.
- To seed state **before** the dashboard mounts, skip the `dashboard` fixture: use `serviceWorker`/`context`/`extensionId`, seed storage, then call `openDashboard(context, extensionId)`.

## Seeding helpers (`e2e/helpers.ts`)

| Helper | Purpose |
| --- | --- |
| `seedSettings(sw, patch)` | Merge into sync `appearanceSettings` |
| `seedLocalVault(sw, items, settings?)` | Set local vault and disable vault sync |
| `makeVaultTab` / `makeVaultGroup` | Vault fixture builders |
| `createTabPage(context, title)` | Open a real tab with deterministic `<title>` |
| `waitForTab(sw, predicate)` | Poll `chrome.tabs.query` for real tab state |
| `waitForTitle(dashboard, title)` | Poll dashboard for visible text |
| `cardForTitle` / `hoverCardAction` | Target a `TabCard` action after hover |
| `rightClickCardAction` | Open card context menu and click an action |
| `openTransferDialog` / `pasteImportAndPreview` | Transfer dialog flows |
| `getDownloadText` | Capture a download and read contents |

Storage keys: sync `appearanceSettings`; local `vault_local`, `ui_settings_local`; sync vault internals `vault_meta`, `vault_chunk_*`.

## Flake-prevention rules

- **Scope ambiguous locators.**
  - `getByTitle('Delete Duplicates')` matches Live + Vault headers; scope with `dashboard.locator('#vault-dropzone')`.
  - `getByRole('button', { name: 'FREEZE' })` matches card buttons too unless `exact: true`.
  - Transfer destination radios: use `input[name="transfer-import-destination"][value="..."]`.
- **Group/Island titles include tab counts in the text node** (`E2E Island` → `E2E Island2`). Match with substring/regex, not exact text.
- **Settings controls start collapsed.** Open panel → tab → section header (e.g. `Color Themes`) before interacting.
- **Search debounces at 100ms.** Before clicking Execute for `/delete`, `/freeze`, `/save`, wait for `Execute on N tabs` with `N > 0`.
- **`/freeze` skips the active tab.** Create another tab after the target, or poll until the target is inactive.

## Extension-specific pitfalls

- **`data:` URLs are invalid transfer imports.** Use `https://...` in import tests; the tab still opens even if network is unavailable.
- **Export filenames follow the source:** live-only = `live-…`, vault-only = `vault-…`, both = `all-…`. Accept `^(live|all)-` unless both are seeded.
- **Use download events** (`getDownloadText`), not manual filesystem reads.
- **Chrome API results are the source of truth** for discard/pin/mute/restore/active state; inspect via `serviceWorker.evaluate` + `chrome.tabs.query`.
- **Corrupt sync fallback:** seed a local backup, then overwrite sync `vault_meta`/`vault_chunk_0` with bad data and mismatched checksum.
- **Replace vault needs two confirmations:** select `replace-vault` radio → click `Replace vault...` → confirm in `alertdialog`.

## Debugging

```bash
rm -rf test-results
xvfb-run -a npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
```

1. Read `test-results/<test>/error-context.md` (error + DOM snapshot).
2. Trace: `npx playwright show-trace test-results/<test>/trace.zip`.
3. **Never run Playwright commands in parallel** — shared `test-results/.playwright-artifacts-*` causes false `ENOENT`/context-closed failures.
4. Prefer `expect.poll` over fixed sleeps.

## Adding tests

- One user-visible behavior per test; seed via helpers; don’t depend on order.
- Keep test titles clear and consistent with existing files.
- Verify:
  ```bash
  npm run test:fail-only
  npm run build
  xvfb-run -a npm run test:e2e
  ```
- Keep E2E focused on integration risk; exhaustive UI permutations belong in Vitest.

## CI

`.github/workflows/ci.yml`: unit tests (`test:fail-only`) → build → `npm audit --omit=dev` → Chromium install → `xvfb-run -a npm run test:e2e`.
