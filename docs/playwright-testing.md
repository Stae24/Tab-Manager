# Playwright E2E Testing Guide

Tests load the built extension (`dist/`) in real Chromium. Read this before writing or changing E2E tests.

## Run

```bash
npm run build
npx playwright install chromium   # one-time
npm run test:e2e                  # headless (default)
PW_HEADLESS=0 npm run test:e2e    # headed, for debugging only
```

**Always run E2E headless when possible.** Headless is the default and passes the full suite; it avoids flashing browser windows and works without a display (including CI). Only use `PW_HEADLESS=0` when you need to watch a failure live while debugging.

`e2e/**` is excluded from Vitest. Each test gets a fresh temp profile.

## Fixtures and seeding

Fixtures live in `e2e/fixtures/extension.ts`; helpers in `e2e/helpers.ts`.

- Seed state before the dashboard mounts by using `serviceWorker`/`context`/`extensionId`, then calling `openDashboard(...)`; don't use the `dashboard` fixture when seeding is needed.
- Prefer real Chrome state from `serviceWorker.evaluate(() => chrome.tabs.query({}))` with polling/`expect.poll` over sleeps.
- Storage keys: sync `appearanceSettings`; local `vault_local`; sync vault `vault_meta`, `vault_chunk_*`.

## Rules for stable tests

- Scope locators when the same title/text appears in both panels (e.g. duplicate/delete buttons); use `exact: true` for generic role names since cards can also match names like `FREEZE`.
- Group titles render next to the tab count (`Island2`), and labels often include descriptions; prefer substring/regex over exact text.
- Select transfer destination radios by `input[name="transfer-import-destination"][value="..."]`, not label text.
- Collapsed settings sections must be opened before interacting; open the panel via `button:has(svg.lucide-settings)` (no accessible name) and close via backdrop/close button (no Escape handler).
- Search is debounced: before `/delete`, `/freeze`, `/save`, wait for `Execute on N tabs` with `N > 0`; `/freeze` skips the active tab, so keep the target inactive.
- Use `createTabPage` or `routeHtmlPage` from `e2e/helpers.ts` for test pages. Routes are registered on the browser context, so duplicated and restored tabs load the same intercepted HTML. Avoid `data:` URLs for tabs that are saved, exported, or imported.
- Transfer imports reject unsafe schemes like `data:` — use `https://...`; filenames are `live-…`, `vault-…`, or `all-…` depending on source, and Playwright download events are required.
- Skip-existing import disables `Add to vault` if every imported tab is already in the vault; keep at least one new tab in that scenario.
- For persisted settings/preferences, assert synced storage via the service worker instead of DOM classes.
- The suite runs fully parallel (`fullyParallel: true`, `workers: 6` locally, `4` in CI). Do not run multiple Playwright commands at the same time; they share `test-results/` artifacts and can produce false failures.
- Tests must stay parallel-safe: each test gets its own browser profile and extension instance, so use unique titles/URLs per test and never rely on another test's storage. Use `expect.poll` / `waitForPreviewCleared` instead of fixed sleeps after drops.
- `waitForPreviewCleared` also waits for the dnd-kit drag overlay to leave the page body after the drop animation. The overlay wrapper has the `dnd-drag-overlay` class set on `DragOverlay` in `Dashboard.tsx`; a drag started while it is still animating is ignored. Keep that class if you change the overlay.

## Performance

Measured on a 12-vCPU / 31 GB Linux machine with `e2e/drag-drop.spec.ts`:

| Mode | Result |
| --- | --- |
| Serial (`workers: 1`, previous config) | 2m4s for 64 tests |
| `--fully-parallel --workers=4` | 46.9s for 64 tests; one timing failure in test 63 |
| `--fully-parallel --workers=6` | 47.6s for 64 tests, all passed |
| `--fully-parallel --workers=8` | 1m19s and slower per test; 3 timing failures |

Takeaways:

- Parallelism is the main win: six workers cut `drag-drop.spec.ts` from ~2 minutes to ~48s for 64 tests (~70s for the 78 tests after adding the zero-gap/minified/compact, extreme-layout, collapsed, single-tab undo, and keyboard cross-panel cases).
- Full Playwright suite (`npm run test:e2e`, all specs): 158 tests passed in 1m45s with the default 6 workers. Repeating `drag-drop.spec.ts` twice (`--repeat-each=2`) passed all 156 runs in 2.2m, which is the stability check to run after changing drag logic.
- More workers is not always faster: eight workers caused memory/CPU contention (about 18 GB RAM in use) and made the run slower and flakier. Six is the best setting on this machine; override with `--workers=N` when needed.
- `fullyParallel` is required for one spec file to use multiple workers. With `fullyParallel: false`, Playwright runs one file in one worker even when `--workers=4` is passed.
- Keep tests deterministic under load: after cross-panel drops (vault -> live), poll persisted vault storage instead of reading it immediately; after undo/redo of closed tabs, match restored tabs by URL rather than waiting for page titles to load (extension-created tabs do not get routed test page titles); wait for drag previews to clear before measuring geometry for the next drag.
- Fixed `waitForTimeout` calls that remain are intentional: most sample pointer jitter or oscillation over several animation frames (tests 67, 68, 78-82, 93) or wait out the drop animation. Only 450 ms waits after drops were replaced with `waitForPreviewCleared`.

## Debugging

```bash
rm -rf test-results
npx playwright test e2e/<file>.spec.ts -g "<title>" --reporter=line
# Add PW_HEADLESS=0 to watch it run in a visible browser
```

Inspect `test-results/<test>/error-context.md` and the trace when needed.

## Adding tests and CI

Seed via helpers, keep tests independent and focused on integration behavior (UI permutations belong in Vitest). Verify with `npm run test`, `npm run build`, and `npm run test:e2e` (headless).

CI (`.github/workflows/ci.yml`): unit tests → build → `npm audit --omit=dev` → Chromium install → E2E.
