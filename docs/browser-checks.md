# Browser Checks

**Status:** 2026-12-30. Manual-only checklist. Automated checks run in real Chromium from `e2e/` (158 tests in 12 spec files; list with `npx playwright test --list`). Last full run on Linux: 2026-12-30, 158 passed.

Run the automated suite first:

```bash
npm run build
xvfb-run -a npm run test:e2e
```

Automated coverage now includes shell (`shell.spec.ts`, `01`–`04`), live tabs (`live-tabs.spec.ts`, `05`–`16`), search (`search.spec.ts`, `17`–`25`), vault (`vault.spec.ts`, `26`–`35`), transfer (`transfer.spec.ts`, `36`–`44`), settings resilience (`settings-resilience.spec.ts`, `45`–`50`), hotkeys and manager page (`hotkeys.spec.ts`, `51`–`53`), settings/layout/accessibility (`settings-ui.spec.ts`, `54`–`58`), drag and drop (`drag-drop.spec.ts`, `59`–`120`, with gap, density, scale, and collapsed variants), vault sync/quota/frozen/transfer round trip (`vault-sync.spec.ts`, `70`–`80`), external refresh/window state (`live-refresh.spec.ts`, `81`–`82`), and undo/redo (`undo-redo.spec.ts`, `83`–`91`).

## Remaining manual checks

### Native browser UI

- [ ] Load `dist/` as an unpacked extension, pin it, and click the toolbar icon on a normal tab. The native side panel opens and closes. With the toolbar action set to open the manager page, it opens or focuses the manager page and respects existing-tab focus and auto-pin.
- [ ] Open the side panel, close it with Chrome's own UI, then click the toolbar icon again. It must reopen. **Gap:** the in-memory open-window set in `sidebarService` can become stale when the side panel is closed from browser UI.
- [ ] Right-click a link on a normal page and use the native Save link to Vault / Unsave link items. Each item appears only when its setting is on. **Gap:** Playwright cannot drive native link context menus.
- [ ] Reload the extension in `chrome://extensions`. No startup errors show in the service worker console, and the manager page still works.

### Platform and browser

- [ ] macOS (Cmd) and Windows (Ctrl): record and press both the sidebar hotkey and the manager page hotkey. Tests `51`–`53` ran on Linux and simulated the primary modifier.
- [ ] Firefox 139+: run `npm run build:firefox`, load that build, and check the sidebar action toggle/panel, hotkeys, and context menu. This was not run on this machine.
- [ ] Signed-in Chrome sync account: save settings and vault data in one signed-in profile/device, then check that a second one receives it and that quota messages match. E2E uses local `chrome.storage.sync` without an account. **Gap:** cross-device sync propagation is not verified.

### Visual and interaction review

- [ ] Drag a tab inside a group, between groups, and to the end of the live list in all four tab densities (`minified`, `compact`, `normal`, `spacious`). The drop indicator matches the dragged item height. Functional drops are automated; visual sizing is not.
- [ ] Collapse a group during a drag, or let another drag end late. The state stays consistent. **Gap:** deterministic drag/cancel paths are automated; this timing race is not.
- [ ] Use the manager page with only the keyboard. Every control is reachable and activatable, with visible focus rings and sensible order in settings, context menus, and dialogs. Accessible names and one dialog focus trap are automated; visual focus review is manual.
- [ ] At a real side panel width and at full page width, in all four densities, check that controls are not clipped and no horizontal scroll appears. Check dark, light, system, and color themes for readable contrast. Tests `58` check the `1280`/`420` viewport, horizontal overflow, and theme classes; they do not check real side panel width or visual polish.
- [ ] Screen reader spot check on header buttons, cards, the frozen indicator, and quota banners. Accessible names are checked in test `57`; announcements are not.
