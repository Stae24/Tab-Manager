# Testing Follow-ups

**Status:** Current (verified 2026-12-30). Earlier baseline snapshot: commit `9b2e169` (2026-12-28).

## Current state

- Unit/component tests: 84 test files, 1780 tests pass (`npm run coverage`, 2026-12-30).
- `npm run test:fail-only`: prints no failures (2026-12-30).
- `npm run build`: passes (`tsc && vite build`, 2026-12-30).
- Coverage (2026-12-30): 79.86% statements, 72.22% branches, 79.42% functions, 81.62% lines.
- E2E: 158 tests in 12 spec files, all passed on Linux on 2026-12-30 (`npm run test:e2e`, 2.1m). Guide: [playwright-testing.md](./playwright-testing.md).
- Browser-only manual checks: [browser-checks.md](./browser-checks.md).
- CI workflow: `.github/workflows/ci.yml` runs unit tests, build, production dependency audit, and E2E (Playwright Chromium).
- `as any` cleanup: done; archived in [old/as-any-cleanup.md](./old/as-any-cleanup.md).

## Open items

- [ ] **Raise coverage in the lowest files** (statement coverage, 2026-12-30):
  - `src/store/commands/remap.ts` — 1.4%
  - `src/store/commands/liveActions.ts` — 26.0%
  - `src/components/LayoutTab.tsx` — 31.5% (99.6% branches)
  - `src/components/TabCard.tsx` — 44.8%
  - `src/store/commands/liveSnapshots.ts` — 46.7%
  - `src/store/commands/handlers.ts` — 64.6%
  - `src/components/Sidebar.tsx` — 65.6%
  - `src/components/Island.tsx` — 66.2%
  - `src/components/SearchBar/index.tsx` — 68.3%
  - `src/components/VaultSettings.tsx` — 69.1%
  - Files from the old list that improved: `TransferDialog.tsx` 84.4%, `AppearanceSettingsPanel.tsx` 79.8%, `background.ts` 91.9%, `sidebarService.ts` 87.1%.
- [ ] **Audit remaining fire-and-forget async calls** (verified 2026-12-30): `src/components/TabCard.tsx` uses `void unsaveVaultTabsByUrl?.(tab.url)`, `void toggleVaultTabHint(tab.id, ...)`, `void store.setTabProperty(...)`, and other `void store.*` calls. The store methods return promises that can reject (for example `unsaveVaultTabsByUrl` and `toggleVaultTabHint` have rejection tests in `src/store/slices/__tests__/useVaultSlice.test.ts`). Catch and log rejections, or await the calls and show errors.
- [ ] **Add E2E flow for the explicit `/ungroup` command**: `/ungroup` (`/ug`) exists in `src/search/commands/index.ts` and has unit tests in `src/search/__tests__/commandsGroupUngroup.test.ts`. No E2E test runs it through the search UI.
- [ ] **Replace the remaining `@ts-expect-error` comments**: eight remain in `src/store/__tests__/sync.test.ts` (2) and `src/store/__tests__/useStore.test.ts` (6). Use the `asMock` helper pattern from [old/as-any-cleanup.md](./old/as-any-cleanup.md) instead, per the repo rule against `@ts-expect-error`.

## Bugs found during docs verification (2026-12-30)

- **`!t` / `!u` values are parsed but not applied.** `searchInternal` in `src/search/engine.ts` removes title/url bangs from `otherBangs` and passes only `textTerms` to `applyTextSearch`, so `!t youtube` returns every tab. Verified with a temporary test. Add a fix and a regression test.
- **Search help says AND, engine uses OR.** `src/components/SearchBar/SearchHelp.tsx` says `youtube, music` is "Multiple terms (AND)", but `applyTextSearch` and its tests use OR (any term matches). Fix the help text or the behavior. [tab-search-spec.md](./tab-search-spec.md) documents the current OR behavior.

## E2E suite layout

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
- `e2e/undo-redo.spec.ts` — undo/redo flows
- `e2e/fixtures/extension.ts` — extension loader fixture returning `{ context, serviceWorker, extensionId, dashboard }`
- `e2e/helpers.ts` — shared seeding, tab, page-route, and download helpers
