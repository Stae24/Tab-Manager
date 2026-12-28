# Agent Directives

## Tooling
- DO NOT RUN `npm run dev`
- Test: `npm run test`
- Output only failed tests: `npm run test:fail-only`
- Build: `npm run build`
- Benchmarks: `npm run bench`
- **ALWAYS MINIMIZE TOKEN NOISE**: if a tool output is large, ALWAYS use filtering or sampling (e.g., `grep`, `head`, `tail`) to extract only the relevant lines.

## Verification Loop

Before finishing any task, check for any failing tests:
```bash
npm run test:fail-only
```
It will output nothing if there are no failing tests.
Never run the full test command unless you have to.
If tests related to your changes fail, fix the code and re-run until passing.
Then run `npm run build` to ensure the code compiles.

## Git Commits

- When you finish a task, commit your changes automatically.
- Before committing, list the files you changed and stage only those paths; never use `git add -A`, `git add .`, or `git commit -a`.
- Never commit unrelated modified, untracked, generated, or temp files, including other agents' edits and build output.
- If other files are already modified in the working tree, explicitly leave them unstaged and commit only the paths that belong to your task.
- Verify staged paths with `git diff --cached --name-only` before committing.

## UI

- Use shadcn/ui components
- Use lucide-react icons
- Use tailwindcss for styling
- Use clsx for conditional classes
- Use cn for merging classes

## TypeScript

- No `as any`, no `@ts-ignore`, no `@ts-expect-error`
- Use `unknown` for catch blocks, then narrow

## ID Namespacing

- Live tabs: `live-tab-{numericId}`
- Live groups: `live-group-{numericId}`
- Vault items: `vault-{uuid}`
- Use `parseNumericId()` to strip prefix before Chrome API calls
- Compare IDs: `String(a) === String(b)`

## Chrome API

NEVER call `chrome.*` directly. Use services in `src/services/`:
- `tabService` for tabs/groups
- `vaultService` for vault persistence
- `settingsService` for preferences

## Logging

Use `logger` utility with bracketed context:
```typescript
logger.info('[ComponentName] Action succeeded');
logger.warn('[Service] Non-critical issue:', warning);
logger.error('[Service] Failed:', error);
```

## State Locking

Always lock during async Chrome operations:
```typescript
setIsUpdating(true);
try {
  await tabService.moveTab(...);
} finally {
  setIsUpdating(false);
}
```
