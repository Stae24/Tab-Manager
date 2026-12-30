# Plan: Remove `as any` casts from test files

> **Status:** Archived (2026-12-30). Completed cleanup plan. Verified: no `as any` casts remain in `src/**/__tests__/**` (27 test files). Source files were already clean. Eight `@ts-expect-error` comments remain in `src/store/__tests__/sync.test.ts` and `src/store/__tests__/useStore.test.ts`; they are tracked in [testing-followups.md](../testing-followups.md).

**Goal:** Zero `as any` in `src/**/__tests__/**`. Keep `npm run test:fail-only` and `npm run build` green after each batch.

**Constraint:** No `as any`, `@ts-ignore`, or `@ts-expect-error`. `as unknown as SomeType` is acceptable when narrowing is not practical, but prefer real types or type guards.

## Starting counts (before cleanup, highest first)

| File | Casts |
| --- | ---: |
| `src/services/__tests__/sidebarService.test.ts` | 78 |
| `src/__tests__/background.test.ts` | 38 |
| `src/services/__tests__/tabService.test.ts` | 32 |
| `src/search/__tests__/engine.test.ts` | 29 |
| `src/components/__tests__/Dashboard.dnd.test.tsx` | 15 |
| `src/utils/__tests__/vaultStorage.test.ts` | 11 |
| `src/services/__tests__/vaultService.test.ts` | 11 |
| `src/hooks/__tests__/useProximityGap.test.ts` | 11 |
| `src/search/__tests__/filters.test.ts` | 10 |
| `src/search/__tests__/commands.test.ts` | 10 |
| remaining test files | ~55 |

Get the live list with:

```bash
grep -rn "as any" src --include='*.test.ts' --include='*.test.tsx' -c | sort -t: -k2 -nr
```

## Important pitfall

`@types/chrome` types callback-style Chrome APIs as returning `void`, so this does **not** typecheck:

```ts
vi.mocked(chrome.tabs.query).mockResolvedValue([]);
// TS2345: Argument of type 'never[]' is not assignable to parameter of type 'void'.
```

Use a small mock helper instead (`background.test.ts` already defines one):

```ts
type MockFn = ReturnType<typeof vi.fn>;
const asMock = <T>(fn: T): MockFn => fn as unknown as MockFn;

asMock(chrome.tabs.query).mockResolvedValue([]);
```

For tests that replace a Chrome method, reset the existing `vi.fn` rather than reassigning it:

```ts
asMock(chrome.tabs.create).mockReset().mockResolvedValue({ id: 1 } as unknown as chrome.tabs.Tab);
```

## Patterns and replacements

1. **Chrome mock access** — `(chrome.tabs.query as any).mockResolvedValue(...)`
   -> `asMock(chrome.tabs.query).mockResolvedValue(...)`.
2. **Chrome mock assignment** — `(chrome.storage.sync.get as any) = vi.fn()...`
   -> `asMock(chrome.storage.sync.get).mockReset().mockResolvedValue(...)`.
3. **Listener callback extraction** — `(chrome.runtime.onSuspend.addListener as any).mock.calls[0][0]`
   -> `asMock(chrome.runtime.onSuspend.addListener).mock.calls[0][0]` (or the existing `MockFn` pattern).
4. **Bare object arguments** — `{} as any` passed as a message sender
   -> `{} as unknown as chrome.runtime.MessageSender`, or a `makeSender()` helper.
   Tab-shaped arguments like `{ windowId: 10 } as any`
   -> `{ windowId: 10 } as unknown as chrome.tabs.Tab`, or a `makeTab(...)` helper.
5. **Global Chrome overrides** — `(global.chrome as any).x`
   -> use `asMock(global.chrome.x)`; type custom replacements as `Record<string, unknown>` and assign back once with `as unknown as typeof chrome`.
6. **Result union narrowing** — `(result[0] as any).tabs` / `.pinned` / `.url`
   -> use `'tabs' in item` / `'url' in item`, `toHaveProperty`, or `toMatchObject`.
7. **Enum-like string options** — `{ color: 'cyan' as any }`
   -> drop the cast when the option accepts `string`.
8. **Untyped mock return values** — `mockTabsCreate.mockResolvedValue({ id: 99 } as any)`
   -> drop the cast for plain `vi.fn()` mocks; if the mock is typed, cast via `as unknown as chrome.tabs.Tab`.

## Execution order

1. `sidebarService.test.ts` — mostly pattern 1/2/4, add `asMock` once.
2. `background.test.ts` — reuse existing `MockFn` helper; convert the 20+ `(chrome.x as any) = vi.fn()` blocks to `mockReset()` + `mockResolvedValue`.
3. `tabService.test.ts` — mostly redundant casts on untyped mocks plus result narrowing (pattern 6).
4. `engine.test.ts` — pattern 1 plus one `undefined as any`.
5. Remaining files, one per batch; prefer three to five files per commit once the high-count files are easy.

## Verification per batch

```bash
npx vitest run <changed test files>
npx tsc --noEmit 2>&1 | grep <changed files>
npm run test:fail-only
npm run build
```

Do not run a blind global find/replace on `as any`: each file has slightly different mock typing, and the Chrome `void` return pitfall above must be handled explicitly. Commit each batch separately so regressions are easy to bisect.
