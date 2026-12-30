# Documentation Index

This folder holds current plans, specs, and reference docs. Completed and replaced documents are in `docs/old/`.

## Current docs

| File | Purpose | Status |
|------|---------|--------|
| [ROADMAP.md](./ROADMAP.md) | Long-term product roadmap | Planning. Many early items are done. Check the code before you start an item. |
| [SETTINGS.md](./SETTINGS.md) | Settings overview and storage model | Current |
| [tab-search-spec.md](./tab-search-spec.md) | Search syntax, bangs, commands, and edge cases | Current spec |
| [custom-bangs.md](./custom-bangs.md) | Plan for user-defined bang aliases | Not started |
| [browser-checks.md](./browser-checks.md) | Manual-only checks that need a native browser UI, another platform, Firefox, or a signed-in sync account | Current (2026-12-28) |
| [playwright-testing.md](./playwright-testing.md) | Playwright E2E setup, test rules, and debugging | Current guide |
| [testing-followups.md](./testing-followups.md) | Test coverage and E2E follow-up items | Current |
| [as-any-cleanup.md](./as-any-cleanup.md) | Plan to remove `as any` casts from test files | Handed off |
| [settings-rework/README.md](./settings-rework/README.md) | Settings review decisions, agent work packages 01–05, and [hidden/legacy settings backlog](./settings-rework/BACKLOG.md) | Planned (2026-12-29) |

## Archive (`docs/old/`)

`docs/old/` holds finished plans, old reviews, and old task lists. Keep them for history. Do not treat them as current instructions. Each archived file has a status note at the top.

- `docs/old/reviews/` — older codebase reviews and audits.
- `docs/old/tasks/` — older task lists.
- `docs/old/test-plans/` — older test plans.
- `docs/old/audit-sprints.md` — audit sprint history.
- `docs/old/SETTINGS-legacy.md` — old settings list. Replaced by `docs/SETTINGS.md`.
- `docs/old/remaining-work.md` — archived open-work tracker; current open work lives in dedicated plans.

## How to keep docs clean

1. Put new plans in `docs/` with a clear name.
2. Add a status line at the top of a plan: status, date, and what is open.
3. When a plan is done or replaced, move it to `docs/old/` and add a status note.
4. Put open work in a dedicated plan under `docs/`.
