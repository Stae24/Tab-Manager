# Remaining Work

This file lists work that is still open. Each item says why it was not done in the current pass.

## Large features

- **Custom bangs** (`docs/tab-search-spec.md`): The spec defines named bangs, for example `!work` or `!yt`. It needs parser aliases, a Settings GUI with add/edit/delete, local and synced storage, import/export, and tests. It is a full feature, not a fix. Plan it as its own task.
- **Search spec open questions**: The spec marks several edge cases as TBD: multiple bangs, the same bang twice, a bang and its exclude together, and a command with an empty result set. These need a product decision before code changes.

## Test coverage

- **Missing component tests**: These components have no direct test file: `AdvancedTab`, `AppearanceTab`, `BehaviorTab`, `LayoutTab`, `SearchResultList`, `TransferDialog`, `VaultConnectionIndicator`, `VaultSettings`, `VirtualizedLiveList`, and `QuotaWarningBanner`. `Dashboard` only has a drag-and-drop test.
- **`as any` in test files**: Many test files still use `as any` and `@ts-ignore`. The source files are clean. Removing them is a large mechanical sweep and can break test typings, so do it file by file.
- **No tests for some services**: `messageService` and `storageService` are thin wrappers and have no tests of their own. Existing tests cover them indirectly.

## Browser and UI checks

- **Manual extension checks**: Drag and drop, side panel open and close, the vault sync flow, and the hotkeys need a real browser with the built extension loaded. The project rules forbid `npm run dev`, and unit tests cannot show these behaviors.
- **Accessibility and layout review**: Keyboard focus, screen reader labels, and the four settings tabs need a visual check.

## Architecture

- **Entry-point `chrome.*` calls**: `background.ts` and `contentScript.ts` still call `chrome.*` directly. They are extension entry points and cannot use the normal store services. Moving them would add a thin wrapper with little gain.
- **`src/utils/browser.ts`**: `detectSidebarContext` calls `chrome.tabs.getCurrent()`. `tabService` depends on `browser.ts`, so moving this call into `tabService` would create an import cycle. A small API change is needed to fix it cleanly.
- **`src/utils/chromeApi.ts`**: This facade re-exports `tabService` functions. Some components and tests still import it. Move callers to `tabService` and delete the facade when it has no users.

## Build and performance

- **Chunk size**: Vite warned that the main chunk was 584 kB. `vite.config.ts` now splits React and dnd-kit into separate chunks. Check the new sizes after a build. More splitting of settings panels by route or lazy load is still possible.
- **Re-render checks**: `Dashboard`, `Sidebar`, and `VirtualizedLiveList` need profiling in the browser before any memoization changes.

## Docs and repo

- **`docs/audit-sprints.md`**: This plan file still describes sprints that are now partly done. Update or archive it.
- **`docs/ROADMAP.md`**: Only a few checkboxes were updated. Review the rest against the current code.
- **Root stray files**: `%TMP%/`, `coverage_report.txt`, `fix-vault-sync-quota.md`, and `implementation_plan.md` are in the repo root. Decide if they should be deleted or moved to `docs/`.
- **Package lock**: `package.json` dropped `@dnd-kit/modifiers` and `typescript-language-server`. Run `npm install` with network access to update `package-lock.json` if needed.
