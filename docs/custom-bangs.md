# Custom Bangs Plan

Custom bangs let users define their own shorthand search combos. The spec is in `docs/tab-search-spec.md`. This is a full feature and is not started yet.

## Goal

A user defines a named alias that combines bangs and optional search terms. Example: define `!yt` as `!u youtube.com, !audio`. Typing `!yt` in search expands to those filters.

## Scope

- **Alias storage**:
  - Save custom bangs to local storage and sync storage. Sync keeps them across devices.
  - Keep a schema version and merge rules for conflicts.
  - Add a storage size guard so the aliases do not break the settings sync quota.
- **Parser**:
  - Expand a custom alias before the normal bang and text parsing.
  - Keep exclude support, so `-!yt` negates the alias.
  - Guard against self-reference and cycles, for example `!a` uses `!b` and `!b` uses `!a`.
  - Do not expand aliases inside quoted strings.
- **Settings GUI**:
  - Add a section in Settings. It lists all custom bangs.
  - Add, edit, and delete controls.
  - Validate the name (starts with `!`, letters and numbers), the value, and duplicates.
  - Show a preview of what the alias expands to.
- **Import and export**:
  - Export aliases as a JSON file.
  - Import a JSON file with validation, a preview, and a merge or replace choice.
- **Search results**:
  - Show a hint when a custom bang is used, for example the expanded filters.
  - Handle unknown `!name` bangs as literal text or as an error, and document the choice.

## Open decisions

The spec lists these as TBD. Decide them before coding:

- Two bangs on one query: assume AND logic.
- The same bang used twice, for example `!gn work !gn personal`: the last bang wins when repeated bangs resolve to the same type. Search already behaves this way.
- A bang and its exclude together, for example `!frozen -!frozen`: no match or ignore the exclude?
- A command with an empty result set, for example `/delete` on no matches: no-op or warning?
- Unknown custom bang name: ignore, error, or plain text?

## Suggested file touch points

- `src/search/parser.ts`: alias expansion and cycle checks.
- `src/search/engine.ts` and `src/search/filters.ts`: use the expanded query.
- `src/types/index.ts`: `CustomBang` type.
- `src/services/settingsService.ts`: load and store custom bangs. Add a dedicated service if the logic grows.
- `src/components/AppearanceSettingsPanel.tsx` or a new settings tab and `VaultSettings.tsx` area: GUI.
- `src/components/TransferDialog.tsx` or a new dialog: import and export.
- New tests: parser expansion, cycle guard, storage merge, GUI add/edit/delete, import validation.

## Verification

- [ ] Unit tests for parser expansion, excludes, quotes, cycles, and unknown names.
- [ ] Unit tests for storage load, save, sync, and import validation.
- [ ] Component tests for the settings list and import dialog.
- [ ] `npm run test:fail-only` prints no failures.
- [ ] `npm run build` passes.
- [ ] Add browser checks to `docs/browser-checks.md` after the feature lands.
