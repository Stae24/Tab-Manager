# Opera GX Island Manager - Product Roadmap

> **This is an idea list, not a plan.** Check the code before you start an item.
>
> **Status (2026-12-30):** Reviewed against the current code. Checked items are done in the code. Unchecked items are open.
>
> **Open work is tracked in dedicated plans:**
> - [`settings-backlog.md`](./settings-backlog.md) — open settings follow-ups
> - [`custom-bangs.md`](./custom-bangs.md) — custom bang aliases (not started)
> - [`testing-followups.md`](./testing-followups.md) — test coverage, test cleanup, and E2E gaps
> - [`browser-checks.md`](./browser-checks.md) — manual checks that need a real browser
>
> **Done plans are archived in [`docs/old/`](./old/).**

**Current baseline:** Chromium (Chrome and Opera GX, `npm run build` → `dist/`) and Firefox 139+ (`npm run build:firefox` → `dist-firefox/`), live tabs and groups, vault with sync, compression, and quota handling, search syntax and commands, transfer import/export, themes, virtualized panels, unit tests, and Playwright E2E in CI.

---

## Version 1.1 - Stability & Polish
**Theme**: Foundation Hardening

### Type System Consolidation
- [x] Consolidate all shared types in [`src/types/index.ts`](../src/types/index.ts)
- [x] Remove the old `src/types.ts`
- [x] Use strict TypeScript (`strict: true` in [`tsconfig.json`](../tsconfig.json))
- [ ] Add strict type exports to prevent future duplication

### Error Boundaries & Resilience
- [x] Add [`ErrorBoundary.tsx`](../src/components/ErrorBoundary.tsx) with recovery UI
- [ ] Add a storage error boundary for [`storageService.ts`](../src/services/storageService.ts) failures
- [ ] Add graceful degradation UI when a browser API is not available
- [x] Add a user-friendly error component with retry actions (`ErrorBoundary.tsx`)
- [ ] Add error tracking integration (optional)

### Memory Leak Fixes
- [x] Remove the old proximity gap hook and fixed thresholds (replaced by the drag-and-drop rework; see [`drag-drop-rework-plan.md`](./old/drag-drop-rework-plan.md))
- [ ] Audit all `setTimeout`/`setInterval` calls for cleanup
- [ ] Verify `useEffect` cleanup for all event listeners
- [ ] Use `WeakRef` for large tab data caches
- [ ] Profile memory with browser DevTools and record a baseline

### Background Script Cleanup
- [x] Remove the message listener in [`background.ts`](../src/background.ts) on `runtime.onSuspend`
- [ ] Remove tab and group listeners on suspend
- [ ] Add lifecycle management helpers for background work
- Note: the extension uses one-shot `runtime.sendMessage` only. It has no long-lived message ports.

### Debug Infrastructure
- [x] Add [`logger.ts`](../src/utils/logger.ts) with debug/info/warn/error levels and a debug toggle
- [x] Replace `console.log` with structured logger calls
- [x] Add a debug toggle in Advanced settings
- [ ] Gate info/debug logging to reduce production console noise
- [x] Document how to turn on debug mode in the docs (see `docs/SETTINGS.md`)

### Store Action Type Safety
- [x] Split the store into typed slices in [`src/store/slices/`](../src/store/slices) with a combined `StoreState` type
- [ ] Add typed action creator helpers
- [ ] Document action return type conventions

---

## Version 1.2 - Performance & UX
**Theme**: Speed & Delight

### Component Optimization
- [x] Wrap [`TabCard`](../src/components/TabCard.tsx) and [`Island`](../src/components/Island.tsx) in `React.memo`
- [x] Memoize the drag overlay preview in [`Dashboard.tsx`](../src/components/Dashboard.tsx)
- [x] Use `useMemo` and `useCallback` for list and filter work in the panels
- [ ] Add render-time performance benchmarks

### Virtual Scrolling
- [x] Use `@tanstack/react-virtual`
- [x] Virtualize the Live Workspace panel in [`LivePanel.tsx`](../src/components/LivePanel.tsx)
- [x] Virtualize the Vault panel in [`VaultPanel.tsx`](../src/components/VaultPanel.tsx)
- [x] Virtualize search results
- [x] Add overscan configuration
- [x] Keep drag-and-drop working inside virtual lists
- [ ] Run a manual performance check with 500+ tabs

### Drag Overlay Optimization
- [x] Use a lightweight drag preview component (drag positioning uses `@dnd-kit` transforms)
- [ ] Add `will-change` hints if profiling shows a need
- [ ] Cache the drag ghost image if a custom ghost is added

### Optimistic UI for Vault
- [ ] Add optimistic updates for vault saves
- [ ] **Important:** Add rollback for failed vault saves
- [ ] Add pending state indicators for vault items
- [ ] Add optimistic delete with undo
- [ ] Add toast notifications for vault operations

### Memory Management
- [x] Freeze tabs (discarded tabs) and show the frozen state in the UI
- [ ] Add automatic tab suspension for inactive vault items
- [ ] Add memory pressure monitoring
- [ ] Add aggressive cleanup for background tabs
- [ ] Add a memory management preference in Settings

### Keyboard Shortcuts
- [x] Add hotkey helpers with validation and duplicate checks in [`hotkeys.ts`](../src/utils/hotkeys.ts)
- [x] Add customizable sidebar-toggle and manager-page hotkeys in Settings (synced to [`contentScript.ts`](../src/contentScript.ts))
- [x] Add the `Ctrl/Cmd+Shift+M` browser command to open the manager page
- [x] Arrow keys select search suggestions, `Enter` runs a command, `Escape` closes overlays
- [ ] Add `Ctrl/Cmd+Shift+S` to save the active tab to the vault
- [ ] Add `Ctrl/Cmd+Shift+O` to open the vault
- [ ] Add arrow-key navigation and `Enter`/`Delete` actions in the tab lists
- [ ] Add a keyboard shortcut help modal (the search help dialog covers search syntax only)

---

## Version 1.3 - Architecture Improvements
**Theme**: Code Quality & Maintainability

### Store Refactoring
- [x] Create domain slices: tab, vault, UI, appearance, and command
- [x] Compose slices in [`useStore.ts`](../src/store/useStore.ts)
- [x] Update components to use the store slices
- [ ] Split oversized slices as they grow

### Service Layer
- [x] Create [`src/services/`](../src/services) with `tabService`, `vaultService`, `settingsService`, `storageService`, `quotaService`, `sidebarService`, `transferService`, `contextService`, and `messageService`
- [x] Add retry helpers in `tabService` and `vaultService`
- [x] Move component and store browser calls to services
- Note: entry points [`background.ts`](../src/background.ts) and [`contentScript.ts`](../src/contentScript.ts) call browser APIs directly by design.
- [ ] Add service interfaces for test mocking (optional; current tests stub browser APIs)

### Error Handling Standardization
- [ ] Define an error code taxonomy (quota, network, storage, and so on)
- [ ] Add custom error classes in `src/errors/`
- [ ] Add error serialization and recovery strategies
- [ ] Add user-facing error message mapping
- [ ] Add error analytics tracking (optional)

### Documentation
- [ ] Add JSDoc to exported functions
- [ ] Document component props with `@param` tags
- [ ] Add architecture decision records (ADRs)
- [ ] Document store state shape and update patterns
- [ ] Add inline comments for complex DnD logic
- [ ] Expand contributor documentation in [`README.md`](../README.md)

---

## Version 2.0 - Feature Expansion
**Theme**: Power User Features

### Sync Improvements (Current: browser storage sync)
- [x] Store vault data in chunked sync storage with compression
- [x] Add sync quota tracking, warning banner, and local fallback
- [x] Keep sync settings across reloads
- [ ] Add end-to-end encryption with a user key
- [ ] **Important:** Add a conflict resolution UI (currently last-timestamp wins)
- [ ] Add sync history and restore points
- [ ] Add a device management UI
- [ ] Add sync scheduling options

### Session Restore
- [ ] Detect a browser crash on startup
- [ ] Back up the session before a crash
- [ ] Add a session restore UI with a preview
- [ ] Add selective restore (choose tabs and groups)
- [ ] Add an automatic crash recovery option
- [ ] Add a session timeline view

### Tab Session History
- [ ] Add versioning for saved sessions
- [ ] Add a timeline view of session changes
- [ ] Add a diff view between versions
- [ ] Add point-in-time restore
- [ ] Add automatic snapshots (hourly/daily)
- [ ] Add a pruning strategy for old versions

### Import/Export Enhancements
- [x] Export JSON with full metadata (`.tabmanager.json`)
- [x] Export a CSV list
- [x] Add import preview, destination choice, and skip-existing (duplicate) handling in [`TransferDialog.tsx`](../src/components/TransferDialog.tsx)
- [ ] Add HTML bookmark import
- [ ] Add OneTab format support
- [ ] Add export templates (daily, weekly, full)

### Theme System
- [x] Detect the system dark/light preference (`theme: 'system'`)
- [x] Add multiple themes and custom theme elements/accent in [`themeDefs.ts`](../src/utils/themeDefs.ts)
- [x] Use CSS custom properties for theming (see [`index.css`](../src/index.css))
- [ ] Add smooth theme transitions
- [ ] Add high contrast mode
- [ ] Add theme scheduling (time-based switching)

### Custom CSS Injection
- [ ] Add a power user settings section
- [ ] Add a CSS editor with syntax highlighting
- [ ] Add a live preview
- [ ] Add CSS sandboxing and reset protection
- [ ] Add community theme sharing (optional)

---

## Version 2.1 - Advanced Features
**Theme**: Professional Workflows

### Multi-Window Support
- Note: `tabService` accepts `windowId`, and search can target the current window or all windows.
- [ ] Build a full multi-window UI
- [ ] Add window-specific workspaces
- [ ] Add window grouping in the UI
- [ ] Add cross-window drag and drop
- [ ] Add window session management
- [ ] Add window layout templates

### Workspace Templates
- [ ] Add predefined workspace layouts
- [ ] Add custom template creation
- [ ] Add template sharing via export
- [ ] Add template activation shortcuts
- [ ] Add template-based session restore
- [ ] Add a template marketplace (optional)

### Automated Organization
- [ ] Add a rule engine for tab organization
- [ ] Add domain-based auto-grouping
- [ ] Add time-based organization
- [ ] Add ML-based grouping suggestions
- [ ] Add auto-cleanup rules (close after X days)
- [ ] Add a rule test and simulation mode

### Analytics Dashboard
- [ ] Add privacy-respecting tab usage tracking
- [ ] Add visualizations for tab patterns
- [ ] Add productivity metrics
- [ ] Add usage reports (daily/weekly/monthly)
- [ ] Add tab lifecycle analytics
- [ ] Add exportable reports

### Vim-Style Navigation
- [ ] Add a modal navigation system
- [ ] Add `hjkl` navigation keys
- [ ] Add a command palette (`:` commands)
- [ ] Add quick jump to a tab by number
- [ ] Add visual mode for multi-select
- [ ] Add Vim configuration options

---

## Technical Debt Backlog

### High Priority
- [x] Enable TypeScript strict mode
- [x] Remove the ~300 `as any` casts in test files (source files are clean; done, see [`as-any-cleanup.md`](./old/as-any-cleanup.md))
- [ ] Consolidate duplicate DnD logic between panels
- [ ] Add an ESLint setup, fix warnings, and add pre-commit hooks
- [ ] Raise branch coverage to 80%+ (current on 2026-12-30: 81.62% lines, 72.22% branches; gaps in [`testing-followups.md`](./testing-followups.md))
- [ ] Catch and log rejected promises from fire-and-forget async calls (see [`testing-followups.md`](./testing-followups.md))

### Medium Priority
- [ ] Refactor large components (>300 lines) into smaller units
- [ ] Create a shared animation configuration
- [ ] Add loading states for all async operations
- [ ] Add request/response interceptors for browser API calls
- [ ] Add an automated dependency update workflow
- [ ] Finish Firefox packaging: replace the placeholder Gecko ID and add an AMO zip step (see [`build-firefox.mjs`](../scripts/build-firefox.mjs))

### Low Priority
- [x] Move to React 19 (now on React 19.2)
- [x] Split large vendor code into separate chunks (React and `@dnd-kit` via `manualChunks` in [`vite.config.ts`](../vite.config.ts))
- [ ] Add module federation
- [ ] Add visual regression testing
- [ ] Add performance benchmarks to CI (search benchmarks exist via `npm run bench`)
- [ ] Document remaining magic numbers and constants

---

## Long-Term Vision

### Mission Statement
> Opera GX Island Manager aims to be the definitive tab management solution that transforms browser chaos into organized, actionable workspaces. We empower users to take control of their digital environment with speed, intelligence, and delight.

### Core Principles
1. **Speed First**: Every interaction should feel instant. No waiting, no loading spinners.
2. **User Sovereignty**: Your data belongs to you. Privacy and local-first architecture are non-negotiable.
3. **Powerful Simplicity**: Advanced features don't require advanced knowledge. Progressive disclosure of complexity.
4. **Context Preservation**: Your browsing context matters. Never lose your place or your thought process.
5. **Cross-Platform Unity**: Consistent experience across all Chromium browsers and other browsers.

### 3-Year Vision
- **Year 1**: Solidify as the premier tab manager for Opera GX and Chrome power users; add Firefox support (build exists; store packaging open)
- **Year 2**: Expand to Safari and mobile platforms with synchronized workspaces
- **Year 3**: Introduce AI-powered organization and predictive workspace suggestions

### Success Metrics
- < 50ms UI response time for all operations
- 99.9% data integrity across all storage operations
- Zero data loss incidents
- 4.8+ star rating in extension stores
- Active user retention > 60% after 30 days

---

## Changelog Convention

This roadmap follows [Semantic Versioning](https://semver.org/). Each version includes:
- **Added** for new features
- **Changed** for changes in existing functionality
- **Deprecated** for soon-to-be removed features
- **Removed** for now removed features
- **Fixed** for any bug fixes
- **Security** for security improvements

---

*Last Updated: 2026-12-30*  
*Maintained by: Opera GX Island Manager Team*
