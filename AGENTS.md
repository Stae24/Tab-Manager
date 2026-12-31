# Agent Directives

## Tooling
- DO NOT RUN `npm run dev`
- Lint: `npm run lint`
- All checks: `npm run check` (lint, build, failed tests)
- Test: `npm run test`
- Output only failed tests: `npm run test:fail-only`
- Build: `npm run build`
- Benchmarks: `npm run bench`
- E2E (Playwright): `npm run test:e2e`
- Before writing or editing E2E tests: read `docs/playwright-testing.md`
- **ALWAYS MINIMIZE TOKEN NOISE**: if a tool output is large, ALWAYS use filtering or sampling (e.g., `grep`, `head`, `tail`) to extract only the relevant lines.

## Verification Loop

Before finishing a task with a code change, run:
```bash
npm run check
```
It runs lint, build, and tests. The test step prints only failures.

During work, run only the tests for the files you changed:
```bash
npm run test:fail-only -- src/path/to/file.test.ts
```

For docs-only tasks, review the diff instead.
Run any relevant e2e tests.
Avoid running `npm run test` unless you need the full test output.
If tests related to your changes fail, fix the code and re-run until passing.
If you can view images, check the task visually with Playwright when it is applicable and worth doing.
Do not commit screenshot files.
Report what you viewed and what you did not view.

## Git Commits

- When you finish a task, commit your changes automatically.
- Commit only the files you changed. Leave unrelated working-tree changes from other agents alone.
- Stage explicit paths instead of using `git add -A` or `git commit -a`.

## UI

- Use existing components in `src/components/ui/` when possible
- Use lucide-react icons
- Use tailwindcss for styling
- Use `cn()` from `src/utils/cn.ts` for conditional and merged classes (`cn` wraps `clsx` and `tailwind-merge`)

## TypeScript

- No `as any`, no `@ts-ignore`
- No `any` in app code. Test files keep legacy `any` for now.
- Do not drop promises in app code. Await them, handle errors, or use `void` for deliberate fire-and-forget calls. Do not pass an async function where a callback must return `void` (React event props are exempt).
- Use `@ts-expect-error` only with a reason on the same line: `// @ts-expect-error -- <reason>`. Fix the type first.
- For Chrome API mocks in tests, use `asMock()` from `src/test-utils/asMock.ts`. Do not define a local `asMock` or `MockFn` in test files. Do not use `vi.mocked(chrome...)` or cast Chrome APIs (`chrome.x as ReturnType<typeof vi.fn>`, `chrome.x as unknown as MockFn`).
- For mocks of our own services and functions, use `vi.mocked()` when it compiles without casts.
- Use `unknown` for catch blocks, then narrow
- These rules are enforced by `npm run lint` (`eslint.config.mjs`), except the `unknown` catch rule.

## ID Namespacing

- Live tabs: `live-tab-{numericId}`
- Live groups: `live-group-{numericId}`
- Vault items: `vault-{uuid}`
- Use `parseNumericId()` to strip prefix before Chrome API calls
- Compare IDs: `String(a) === String(b)`

## Chrome API

NEVER call `chrome.*` directly from app code. Use services in `src/services/**`, which are the only app code allowed to call `chrome.*`:
- `tabService` for tabs/groups
- `vaultService` for vault persistence
- `settingsService` for preferences
- `runtimeService` for runtime id and manifest info

Outside services, direct Chrome calls are allowed only in:
- `src/background.ts` (service worker entry)
- `src/contentScript.ts` (content script entry, bundled alone)
- `src/utils/browser.ts` (browser capability detection)

Tests and `src/test-utils/**` may reference `chrome.*` for mocks (use `asMock()`).

This is enforced by `npm run lint` (`eslint.config.mjs`).

## Logging

Use `logger` utility with a plain context name as the first argument. The logger adds `[context]` itself (raw `console.*` is blocked by lint outside `src/utils/logger.ts`):
```typescript
logger.info('ComponentName', 'Action succeeded');
logger.warn('ServiceName', 'Non-critical issue:', warning);
logger.error('ServiceName', 'Failed:', error);
```

## State Locking

Lock store state (`isUpdating`) while UI actions await Chrome operations, so incoming Chrome events do not race with local updates:
```typescript
setIsUpdating(true);
try {
  await tabService.moveTab(...);
} finally {
  setIsUpdating(false);
}
```

Services and background code do not use this flag.
