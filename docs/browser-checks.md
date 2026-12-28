# Browser Checks

These checks need a real browser with the built extension loaded. Unit tests cannot show these behaviors. The project rules forbid `npm run dev`, so run them manually after `npm run build`.

## Setup

1. Run `npm run build`.
2. Load `dist/` as an unpacked extension in a Chromium browser.
3. Pin the extension and open the manager page from the toolbar icon.

## Hotkeys

- [ ] Change the sidebar toggle hotkey in Settings. Press the new keys on a normal page. The hotkey works without a page reload.
- [ ] Press the hotkey on Linux and Windows (Ctrl) and on Mac (Cmd). Both work.
- [ ] Change the manager page hotkey. It opens the manager page.
- [ ] Press a hotkey while typing in a text field. It must not fire there.

## Side panel and tabs

- [ ] Open and close the side panel from the toolbar button on a normal tab.
- [ ] Open the manager page from the toolbar button. Check the existing-tab focus and auto-pin settings.
- [ ] Close a browser window. Its side panel state is cleared.
- [ ] Close tabs, groups, and windows from outside the extension. The manager page refreshes.

## Drag and drop

- [ ] Drag a tab inside one group, between groups, and to the end of the live list. The drop indicator matches the dragged item height in all four tab densities.
- [ ] Drag a group to a new position.
- [ ] Drag a tab to the vault and back. Restored tabs land after the last group.
- [ ] Drag a tab to the create-island dropzone. The new island appears and the page refreshes.
- [ ] Drag a tab while a group is collapsing or another drag ends late. The state stays consistent.
- [ ] Cancel a drag with Escape. All items return to their start positions.

## Vault and sync

- [ ] Save a small vault with sync on. Sync completes without a quota error.
- [ ] Fill the vault near the sync quota. The warning banner shows the correct percentage and level.
- [ ] Save a vault that fits with compression. It stays in sync and does not switch to local.
- [ ] Save a vault that is too large for sync. It falls back to local storage and shows the dialog.
- [ ] Toggle vault sync off and on in Settings. The change persists after a reload.
- [ ] Open Settings and use Import and Export for the transfer file.
- [ ] Turn on Keep Frozen State in Vault. Freeze a tab, save it to the vault, and restore it. The tab is frozen and keeps its URL, not `about:blank`.
- [ ] With Keep Frozen State in Vault and Show Frozen Status on, a frozen vault tab shows the snowflake. Turn either setting off and the vault snowflake disappears.
- [ ] Turn off Keep Frozen State in Vault while vault tabs have frozen state. The confirmation shows. Cancel keeps the setting. Confirm removes the frozen marks.
- [ ] With Keep Frozen State in Vault off, the vault context menu does not show FREEZE/UNFREEZE. A newly saved frozen tab has no vault snowflake.
- [ ] Export frozen tabs to a `.tabmanager.json` file and import them into a window. The frozen tabs keep their URLs.
- [ ] Trigger repeated sync failures. Retries happen once per delay and use the latest settings.

## Settings and UI

- [ ] Check the Appearance, Behavior, Layout, and Advanced settings tabs. Each control saves and applies right away.
- [ ] Resize the divider and reload. The divider position is kept.
- [ ] Change hotkeys, tab density, UI scale, and indicator style. The layout updates correctly.
- [ ] Reload the extension. No startup errors show in the service worker console.

## Accessibility and layout

- [ ] Move through the manager page with only the keyboard. Every control can be reached and activated.
- [ ] Check focus order and visible focus rings in dialogs and menus.
- [ ] Check screen reader labels on icon-only buttons and indicators.
- [ ] Check the layout at a narrow side panel width and at full page width.
- [ ] Check both dark and light themes.
