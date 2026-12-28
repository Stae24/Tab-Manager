# Remaining Work

This file lists open work. For the doc map, see `docs/README.md`. Separate plans exist for the two larger areas:

- Custom bangs: `docs/custom-bangs.md`
- Browser checks: `docs/browser-checks.md`

## Test cleanup

- **`as any` in test files**: About 300 casts remain across test files. Source files are clean. Removing them is a large sweep and needs per-file type fixes, so it should be done in small batches. Highest counts are in `src/services/__tests__/sidebarService.test.ts`, `src/__tests__/background.test.ts`, `src/services/__tests__/tabService.test.ts`, and `src/search/__tests__/engine.test.ts`.
- **TransferDialog deep flows**: The new test covers render, Escape, and backdrop close. Import preview, file reading, and import result flows still need tests.

## Repo and docs

- **Package lock**: `package.json` dropped two dependencies. Updating `package-lock.json` needs network access. Run `npm install` with network access and commit the lock file.
- **`%TMP%` folder**: An untracked temp folder is in the repo root. It holds old dnd-kit files. Check with the owner before deleting it.
- **Roadmap checkboxes**: `docs/ROADMAP.md` was only partly updated. Review the remaining items against the code.
- **Archived docs**: Finished plans, old reviews, and old task lists are now in `docs/old/`. Each file has a status note at the top. Check the current code before you reuse an archived plan.

## Code architecture notes

- **Entry-point `chrome.*` calls**: `background.ts` and `contentScript.ts` still call `chrome.*` directly. They are extension entry points and cannot use the store services directly.
- **Chrome facade**: `src/utils/chromeApi.ts` was removed. Components and tests now use `tabService` directly.
- **Context helper**: `detectSidebarContext` in `src/utils/browser.ts` now uses `contextService.getCurrentTab()`, so `utils/browser.ts` has no direct `chrome.*` call.
