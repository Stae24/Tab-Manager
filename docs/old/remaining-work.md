# Remaining Work

> **Status:** Archived. Moved to `docs/old/` for history. Current open work is tracked in dedicated plans such as `docs/as-any-cleanup.md`.

This file lists open work. For the doc map, see `docs/README.md`. Separate plans exist for the two larger areas:

- Custom bangs: `docs/custom-bangs.md`
- Browser checks: `docs/browser-checks.md`

## Test cleanup

- **`as any` in test files**: About 300 casts remain across test files. Source files are clean. The cleanup plan, patterns, and highest-count files are in [`docs/as-any-cleanup.md`](../as-any-cleanup.md). Handed off to another agent.
- **TransferDialog deep flows**: Covered now: file reading (choose, drop, loading, oversized, read errors), import preview (truncation, groups, issue notes, skip-existing), window import results, retries, and result actions.

## Repo and docs

- **`%TMP%` folder**: Deleted after owner confirmation.
- **Roadmap checkboxes**: `docs/ROADMAP.md` was reviewed against the code again. Checked items match the code; remaining unchecked items were confirmed open.
- **Archived docs**: Finished plans, old reviews, and old task lists are in `docs/old/`. Each file now has a status note at the top. Check the current code before you reuse an archived plan.

## Code architecture notes

- **Entry-point `chrome.*` calls**: `background.ts` and `contentScript.ts` still call `chrome.*` directly. They are extension entry points and cannot use the store services directly.
- **Chrome facade**: `src/utils/chromeApi.ts` was removed. Components and tests now use `tabService` directly.
- **Context helper**: `detectSidebarContext` in `src/utils/browser.ts` now uses `contextService.getCurrentTab()`, so `utils/browser.ts` has no direct `chrome.*` call.
