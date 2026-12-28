# E2E Test Plan — 50 Most Important Tests

> **Status:** Archived plan. All 50 scenarios are implemented. See [`../playwright-testing.md`](../playwright-testing.md) for the current guide.

These 50 Playwright scenarios load the real built extension (`dist/`) in Chromium with a persistent profile and exercise real tabs, tab groups, vault storage, transfer dialog, settings, and background wiring. Run with `npm run build && npm run test:e2e`. On Linux CI use `xvfb-run -a npm run test:e2e` (headed Chromium on a virtual display). Use `PW_HEADLESS=1 npm run test:e2e` for headless Chromium when supported.

## Dashboard shell (`e2e/shell.spec.ts`)

- [x] **01.** loads the dashboard in a real extension context
- [x] **02.** Vault toggle hides and restores the Vault panel
- [x] **03.** Theme toggle switches dashboard dark/light state
- [x] **04.** Transfer dialog opens and closes on Escape

## Live tabs (`e2e/live-tabs.spec.ts`)

- [x] **05.** syncs a newly opened tab into the Live panel
- [x] **06.** updates a card title after the tab navigates
- [x] **07.** removes a card when the tab closes
- [x] **08.** shows a real Chrome tab group as an island
- [x] **09.** Collapse All hides tabs inside groups
- [x] **10.** Expand All shows tabs inside collapsed groups
- [x] **11.** context menu FREEZE discards the real tab
- [x] **12.** context menu PIN pins the real tab
- [x] **13.** context menu MUTE mutes the real tab
- [x] **14.** context menu DUPLICATE duplicates the real tab
- [x] **15.** close tab button closes the real Chrome tab
- [x] **16.** Group ungrouped groups loose real tabs

## Search and commands (`e2e/search.spec.ts`)

- [x] **17.** searches by title and enters Search Mode
- [x] **18.** Escape clears search and exits Search Mode
- [x] **19.** searches by URL fragment
- [x] **20.** no-results query shows the empty state
- [x] **21.** !pinned filter finds a pinned tab
- [x] **22.** /delete command deletes a real tab
- [x] **23.** /freeze command freezes a real tab
- [x] **24.** /save command saves a real tab to the vault
- [x] **25.** Group search results groups matching real tabs

## Vault (`e2e/vault.spec.ts`)

- [x] **26.** save live tab to vault persists across reload
- [x] **27.** seeded vault item appears in Vault panel on startup
- [x] **28.** restore vault item opens a real tab
- [x] **29.** Delete from Vault removes item and persists reload
- [x] **30.** Add Group creates a vault group
- [x] **31.** Delete Empty Groups removes a seeded empty group
- [x] **32.** Delete Duplicates removes duplicate saved entries
- [x] **33.** Sort Groups to Top orders groups before loose tabs
- [x] **34.** Unsave from Vault removes matching saved entry
- [x] **35.** restoring vault tab preserves pinned hint

## Transfer export/import (`e2e/transfer.spec.ts`)

- [x] **36.** export JSON downloads a parseable Tab Manager document
- [x] **37.** export CSV downloads a list containing the tab URL
- [x] **38.** export Markdown downloads a list containing the tab title
- [x] **39.** vault export omits Live section and uses vault filename
- [x] **40.** importing pasted JSON adds item to the vault
- [x] **41.** invalid pasted JSON shows a validation error
- [x] **42.** skip-existing import skips duplicate vault tab
- [x] **43.** import to current window opens a real tab
- [x] **44.** replace vault requires confirmation and replaces existing vault

## Settings and resilience (`e2e/settings-resilience.spec.ts`)

- [x] **45.** settings panel opens from the header
- [x] **46.** Ocean theme selection persists to sync storage
- [x] **47.** settings search finds Show Panel Name
- [x] **48.** settings panel closes with backdrop click
- [x] **49.** corrupt sync vault falls back to local backup
- [x] **50.** seeded Show Panel Name off hides panel heading

Total: 50 E2E tests.
