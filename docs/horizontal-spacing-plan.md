# Implementation Plan: Horizontal Spacing Settings for Grouped Tabs & Panel List

## Goal

Add two user-configurable horizontal spacing settings in **Layout Settings**:

1. **Group Tab Horizontal Padding (`groupTabPaddingX`)** — controls the left and right space (symmetrically, one slider) between a group's border and the tabs inside it (`Island`).
2. **List Horizontal Padding (`panelListPaddingX`)** — controls the left and right space (symmetrically, one slider) on the outer panel scroll container (`LivePanel` and `VaultPanel`), affecting ungrouped tabs, groups, search results, and bottom dropzones/creation box consistently.

Both sliders use range **0–32 px**, step **1 px**, and default **8 px**.

---

## Design Decisions

- **Unify unexposed `sidebarPanelPadding` and `managerPanelPadding` into `panelListPaddingX`:**
  - Currently, `LivePanel.tsx` and `VaultPanel.tsx` apply `sidebarPanelPadding` (default `4px`) or `managerPanelPadding` (default `8px`) as `paddingLeft`/`paddingRight` on the scroll container, but neither setting is exposed in the UI.
  - Adding a separate stacking margin/padding would create confusing double-padding.
  - Instead, introduce a single `panelListPaddingX` setting used by both `LivePanel` and `VaultPanel` in both sidebar and manager contexts.
  - Keep `sidebarPanelPadding` and `managerPanelPadding` on `AppearanceSettings` marked `@deprecated` (matching the existing deprecation pattern used for `panelHeaderPaddingX` and `panelHeaderPaddingY` in [src/types/index.ts](file:///home/stae/Projects/Tab%20Manager/src/types/index.ts)) so existing stored settings remain valid and won't break `isAppearanceSettings()`.
  - Note: Defaulting `panelListPaddingX` to `8px` matches the current manager page (`MANAGER_PANEL_PADDING_DEFAULT = 8`). On the sidebar it changes the default from `4px` to `8px`; users can adjust it down to `4px` (or `0px`) with the new slider.
- **Only horizontal padding changes for grouped tabs:**
  - `Island.tsx` currently uses `p-2` (`8px` on all 4 sides) on the tabs container (both normal expanded view and drag overlay).
  - Replace `p-2` with `py-2` and apply `paddingLeft` and `paddingRight` via inline `style` so top and bottom remain `8px`.
- **UI placement:**
  - Place both sliders together in `LayoutTab.tsx` under **Panel Spacing → List Spacing** (right next to `List Gap`, `List Padding Top`, and `List Padding Bottom`).
  - Include rich search keywords on both `SETTING_SECTIONS` control entries so users can find them by searching `group`, `island`, `tab`, `list`, `panel`, `padding`, `horizontal`, `left`, or `right`.

---

## Files to Modify

### 1. [src/constants.ts](file:///home/stae/Projects/Tab%20Manager/src/constants.ts)

Under the `// Panel List Spacing` section, add:

```ts
export const PANEL_LIST_PADDING_X_MIN = 0;
export const PANEL_LIST_PADDING_X_MAX = 32;
export const PANEL_LIST_PADDING_X_DEFAULT = 8;
export const PANEL_LIST_PADDING_X_STEP = 1;

export const GROUP_TAB_PADDING_X_MIN = 0;
export const GROUP_TAB_PADDING_X_MAX = 32;
export const GROUP_TAB_PADDING_X_DEFAULT = 8;
export const GROUP_TAB_PADDING_X_STEP = 1;
```

### 2. [src/types/index.ts](file:///home/stae/Projects/Tab%20Manager/src/types/index.ts)

- Mark `sidebarPanelPadding` and `managerPanelPadding` with `@deprecated` JSDoc comments pointing to `panelListPaddingX` (following the style of `panelHeaderPaddingX` / `panelHeaderPaddingY` in the same file).
- Under `// Panel List Spacing`, add:

```ts
  panelListPaddingX?: number;
  groupTabPaddingX?: number;
```

### 3. [src/store/utils.ts](file:///home/stae/Projects/Tab%20Manager/src/store/utils.ts)

- Import `PANEL_LIST_PADDING_X_DEFAULT` and `GROUP_TAB_PADDING_X_DEFAULT` from `../constants`.
- In `isAppearanceSettings()`, leave the existing checks for `sidebarPanelPadding` and `managerPanelPadding` intact, and add optional-number guards:

```ts
    (typeof s.panelListPaddingX === 'number' || s.panelListPaddingX === undefined) &&
    (typeof s.groupTabPaddingX === 'number' || s.groupTabPaddingX === undefined) &&
```

- In `defaultAppearanceSettings`, under `// Panel List Spacing`, add:

```ts
  panelListPaddingX: PANEL_LIST_PADDING_X_DEFAULT,
  groupTabPaddingX: GROUP_TAB_PADDING_X_DEFAULT,
```

### 4. [src/components/Island.tsx](file:///home/stae/Projects/Tab%20Manager/src/components/Island.tsx)

- Import `GROUP_TAB_PADDING_X_DEFAULT` from `../constants`.
- Derive:

```ts
const groupTabPaddingX = appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT;
```

- Update **both** expanded-tabs containers:
  1. Normal expanded container (around line 393): change `p-2` to `py-2` and add `paddingLeft: groupTabPaddingX, paddingRight: groupTabPaddingX` to its `style` prop (keeping `borderColor` and `borderBottomColor`).
  2. Drag overlay container (around line 419): change `p-2` to `py-2` and add `paddingLeft: groupTabPaddingX, paddingRight: groupTabPaddingX` to its `style` prop (keeping `borderColor`).

### 5. [src/components/LivePanel.tsx](file:///home/stae/Projects/Tab%20Manager/src/components/LivePanel.tsx)

- Import `PANEL_LIST_PADDING_X_DEFAULT` from `../constants`.
- Select from store:

```ts
const panelListPaddingX = useStore((s) => s.appearanceSettings.panelListPaddingX);
```

- Replace `horizontalPadding` usage in the scroll container's `style` prop with:

```ts
paddingLeft: panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT,
paddingRight: panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT,
```

- Remove the `sidebarPanelPadding` / `managerPanelPadding` selectors and `horizontalPadding` variable.
- Check if `isSidebar` / `detectSidebarContext` is used anywhere else in `LivePanel.tsx`; if not, remove that unused state, `useEffect`, and import, plus any now-unused `SIDEBAR_PANEL_PADDING_DEFAULT` / `MANAGER_PANEL_PADDING_DEFAULT` imports.

### 6. [src/components/VaultPanel.tsx](file:///home/stae/Projects/Tab%20Manager/src/components/VaultPanel.tsx)

- Apply the exact same change as `LivePanel.tsx`:
  - Import `PANEL_LIST_PADDING_X_DEFAULT` from `../constants`.
  - Select `panelListPaddingX` from store.
  - Set `paddingLeft` and `paddingRight` on the scroll container using `panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT`.
  - Remove `sidebarPanelPadding` / `managerPanelPadding` selectors, `horizontalPadding`, and any now-unused `isSidebar` / `detectSidebarContext` / default-constant imports.

### 7. [src/components/LayoutTab.tsx](file:///home/stae/Projects/Tab%20Manager/src/components/LayoutTab.tsx)

- Import all 8 new constants (`PANEL_LIST_PADDING_X_*`, `GROUP_TAB_PADDING_X_*`) from `../constants`.
- In `SETTING_SECTIONS`, under the `panel-spacing` section's `controls` array (right after `panel-list-padding-bottom`), add:

```ts
{
    id: 'panel-list-padding-x',
    label: 'List Padding Left/Right',
    keywords: ['panel', 'list', 'padding', 'left', 'right', 'horizontal', 'tab', 'group', 'spacing'],
},
{
    id: 'group-tab-padding-x',
    label: 'Group Tab Padding Left/Right',
    keywords: ['group', 'island', 'tab', 'padding', 'left', 'right', 'horizontal', 'spacing'],
},
```

- In the `LayoutTab` JSX, under the `List Spacing` subsection of the `panel-spacing` `CollapsibleSection` (right after the `List Padding Bottom` `Slider`), add:

```tsx
<Slider
    value={appearanceSettings.panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT}
    onChange={(value) => setAppearanceSettings({ panelListPaddingX: value })}
    min={PANEL_LIST_PADDING_X_MIN}
    max={PANEL_LIST_PADDING_X_MAX}
    step={PANEL_LIST_PADDING_X_STEP}
    label="List Padding Left/Right"
    displayValue={`${appearanceSettings.panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT}px`}
/>
<Slider
    value={appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT}
    onChange={(value) => setAppearanceSettings({ groupTabPaddingX: value })}
    min={GROUP_TAB_PADDING_X_MIN}
    max={GROUP_TAB_PADDING_X_MAX}
    step={GROUP_TAB_PADDING_X_STEP}
    label="Group Tab Padding Left/Right"
    displayValue={`${appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT}px`}
/>
```

---

## Tests to Update / Add

Check and update or add focused unit tests covering:

1. **`src/components/__tests__/Island.test.tsx`**
   - Renders expanded group tabs container with default `8px` `paddingLeft` and `paddingRight` and `py-2` (not `p-2`).
   - Respects a custom `groupTabPaddingX` value (e.g., `16`) on both normal expanded and overlay views.
2. **`src/components/__tests__/LivePanel.test.tsx`**
   - Scroll container uses `panelListPaddingX` (default `8px` and custom value, e.g., `20px`) for both `paddingLeft` and `paddingRight`.
3. **`src/components/__tests__/VaultPanel.test.tsx`**
   - Scroll container uses `panelListPaddingX` (default `8px` and custom value, e.g., `12px`) for both `paddingLeft` and `paddingRight`.
4. **`src/components/__tests__/AppearanceSettingsPanel.test.tsx`** (or a dedicated test if more appropriate)
   - Both `List Padding Left/Right` and `Group Tab Padding Left/Right` sliders appear under `Panel Spacing`, update `appearanceSettings.panelListPaddingX` and `appearanceSettings.groupTabPaddingX`, and are discoverable via search.
5. **`src/store/__tests__/utils.test.ts`**
   - `defaultAppearanceSettings` includes `panelListPaddingX: 8` and `groupTabPaddingX: 8`.
   - `isAppearanceSettings` accepts valid numeric values and `undefined`, and rejects non-numeric values if tested.

---

## Verification

Following [AGENTS.md](file:///home/stae/Projects/Tab%20Manager/AGENTS.md):

1. Run `npm run test:fail-only` — fix any failing tests until there is no output.
2. Run `npm run build` — verify TypeScript and Vite production build succeed with zero errors.
3. Confirm no `as any`, `@ts-ignore`, `@ts-expect-error`, or direct `chrome.*` calls were introduced.
