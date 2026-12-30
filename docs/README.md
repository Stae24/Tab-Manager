# Documentation Index

This folder holds current plans, specs, and reference docs. Completed and replaced documents are in `docs/old/`.

## Current docs

| File | Purpose | Status |
|------|---------|--------|
| [ROADMAP.md](./ROADMAP.md) | Long-term product roadmap | Planning. Many early items are done. Check the code before you start an item. |
| [SETTINGS.md](./SETTINGS.md) | Settings overview and storage model | Current |
| [tab-search-spec.md](./tab-search-spec.md) | Search syntax, bangs, commands, and edge cases | Current spec (verified 2026-12-30) |
| [custom-bangs.md](./custom-bangs.md) | Plan for user-defined bang aliases | Not started (verified 2026-12-30) |
| [browser-checks.md](./browser-checks.md) | Manual-only checks that need a native browser UI, another platform, Firefox, or a signed-in sync account | Current (2026-12-30) |
| [playwright-testing.md](./playwright-testing.md) | Playwright E2E setup, test rules, and debugging | Current guide |
| [testing-followups.md](./testing-followups.md) | Open test coverage, test cleanup, and E2E follow-up items | Current (2026-12-30) |
| [settings-backlog.md](./settings-backlog.md) | Open settings follow-ups: hidden controls, legacy fields, and setting fixes | Active backlog (verified 2026-12-30) |

## Archive (`docs/old/`)

`docs/old/` holds finished plans, old reviews, and old task lists. Keep them for history. Do not treat them as current instructions. Each archived file has a status note at the top.

- `docs/old/reviews/` — older codebase reviews and audits.
- `docs/old/tasks/` — older task lists.
- `docs/old/test-plans/` — older test plans.
- `docs/old/settings-rework/` — finished settings rework plan and work packages 01–05 (done 2026-12-30). Open follow-ups are in [settings-backlog.md](./settings-backlog.md).
- `docs/old/drag-drop-rework-plan.md` — finished drag-and-drop live preview rework.
- `docs/old/as-any-cleanup.md` — finished `as any` test cleanup plan.
- `docs/old/audit-sprints.md` — audit sprint history.
- `docs/old/SETTINGS-legacy.md` — old settings list. Replaced by `docs/SETTINGS.md`.
- `docs/old/remaining-work.md` — archived open-work tracker; current open work lives in dedicated plans.

## How to keep docs clean

1. Put new plans in `docs/` with a clear name.
2. Add a status line at the top of a plan: status, date, and what is open.
3. When a plan is done or replaced, move it to `docs/old/` and add a status note.
4. Put open work in a dedicated plan under `docs/`.
