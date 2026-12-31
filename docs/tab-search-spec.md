# Advanced Tab Search — Feature Spec
**Chromium Extension**

**Status:** Current spec (verified against the code 2026-12-30). The registry and parser are in `src/search/`; the in-app help is `src/components/SearchBar/SearchHelp.tsx`.

---

## Overview

A search system for browser tabs using **bangs** (filter operators) and **commands** (action operators). Search terms can be comma-separated (CSV). The search scope can be toggled between **current window** and **all windows**.

---

## Query Syntax

```
[term, term, ...] [!bang [value]] [-!bang] [-term] [/command] [sort:title|url|index]
```

- **Bangs** (`!`) filter results. All bangs on a query combine with AND logic.
- **Commands** (`/`) act on the result set.
- **Exclude modifier** (`-`) negates a bang (`-!frozen` = not frozen) or excludes text (`-term`, `-"phrase"`). It must be at the start of the query or after a space.
- **Quoted strings** (`"..."`) are literal text. No bang, command, or exclude parsing occurs inside them.
- **Sort terms** (`sort:title`, `sort:alpha`, `sort:url`, `sort:index`) set result order. The default is browser order (`index`).

---

## Parser Grammar

### Plain text terms — comma-separated

Multiple plain text terms must be separated by commas. Terms use **OR** logic: a tab matches if its title or URL contains any term. All bangs must also match.

```
youtube, music          → tabs matching "youtube" OR "music"
youtube music           → treated as ONE term: "youtube music"
```

Plain text matches against title and URL by default, unless scoped with `!t` or `!u`.
Excluded text (`-term` or `-"phrase"`) removes tabs whose title or URL contain that text.

### Text-scoping bangs (`!t`, `!u`)

These consume everything after them until a comma, another bang, or a command as their value.

```
!t youtube              → title contains "youtube"
!t hello world          → title contains "hello world"
!t hello world, !audio  → title contains "hello world" AND tab has audio
!t hello, !u google     → title contains "hello" AND url contains "google"
```

> **Known bug (2026-12-30):** the parser stores the value on the bang, but `searchInternal` in `src/search/engine.ts` does not apply it. So `!t youtube` alone matches all tabs because its title value is ignored, while other filters, such as `!audio`, still restrict results. Tracked in [testing-followups.md](./testing-followups.md).

### Boolean bangs

Standalone — consume no value.

```
!frozen !audio !pin     → frozen AND playing audio AND pinned
```

### Value bangs (`!gn`, `!gc`)

Consume the following token(s) as their value until a comma, another bang, or a command.

```
!gn work                → group name contains "work"
!gc blue                → group color is blue
```

### Sort terms

```
sort:title              → sort by title (same as sort:alpha)
sort:url                → sort by URL
sort:index              → browser order (default)
```

### Commands

Appear anywhere in the query and act on the full result set.

```
!audio /freeze          → freeze all tabs playing audio
!gn work /save          → save all tabs in group "work" to the vault
```

### Full example

```
youtube, !audio, !gn work /delete
```
→ Delete tabs that: contain "youtube" AND have audio AND are in group "work".

---

## Window Scope

| Option | Behavior |
|---|---|
| Current | Search only tabs in the active window |
| All | Search tabs across all open windows |

---

## Bang Reference (Filters)

### Text Field Filters

| Bang | Long form | Description |
|---|---|---|
| `!t` | `!title` | Match against tab title only (see known bug above) |
| `!u` | `!url` | Match against tab URL only (see known bug above) |

### Boolean / State Filters

| Bang | Description |
|---|---|
| `!frozen` / `!f` | Tab is frozen/suspended |
| `!audio` / `!a` | Tab is playing audio |
| `!pin` / `!p` | Tab is pinned |
| `!vault` / `!v` | Tab is in vault |
| `!grouped` / `!g` | Tab belongs to a group |
| `!solo` / `!s` | Tab is not in any group |
| `!duplicate` / `!d` | Tab is a duplicate (a matching URL key exists in another tab, using the same key as duplicate cleanup and vault matching) |
| `!local` / `!l` | Tab URL is a local resource (file://, localhost, etc.) |
| `!ip` / `!i` | Tab URL is an IP address (not a domain name) |
| `!browser` / `!b` | Tab is a browser internal page (chrome://, about:, etc.) |

### Value Filters

| Bang | Syntax | Description |
|---|---|---|
| `!groupname` / `!gn` | `!gn {name}` | Group name contains the text (case-insensitive) |
| `!groupcolor` / `!gc` | `!gc {color}` | Group color is the given color (grey, blue, red, yellow, green, pink, purple, cyan, orange) |

---

## Command Reference (Actions)

Commands operate on the current filtered result set.

| Command | Description |
|---|---|
| `/delete` `/d` | Close/delete all tabs in the result set |
| `/save` `/s` | Save all tabs in the result set to the vault |
| `/freeze` `/f` | Freeze/suspend all tabs in the result set |
| `/group` `/g` | Group all tabs in the result set. Needs at least 2 tabs. The group color is random. |
| `/ungroup` `/ug` | Remove all tabs in the result set from their groups |

---

## Custom Bangs

Custom bangs let users define their own shorthand search combos, combining bangs and search terms for easy reuse. **Not implemented yet.** The plan is in [custom-bangs.md](./custom-bangs.md).

**Features:**
- Combine one or more bangs with optional search terms into a named alias
- Allow full custom alias names (e.g. `!work`, `!yt`, `!heavy`)
- Configured via the extension's **Settings GUI**
- Saved to both **local and synced storage** so they persist and sync across devices
- Support **Import and Export** of custom bang definitions

**Settings GUI:**
- Accessible from the extension settings page
- Visual list of all custom bangs with add/edit/delete controls

---

## Exclude Modifier Rules

The `-` character before a bang negates it. Before a text term it excludes that text:

```
-!frozen        → tabs that are NOT frozen
-!audio         → tabs with NO audio
-!grouped       → tabs NOT in a group
-github         → tabs whose title and URL do not contain "github"
-"spotify music"→ tabs whose title and URL do not contain "spotify music"
```

**Parser rules for `-`:**
- Must be preceded by nothing (start of query) or a space.
- `-!bang` negates the bang.
- `-term` and `-"phrase"` exclude text terms.
- Inside quoted strings (`"..."`) it is literal text.

---

## Example Queries

```
youtube, !audio                          → tabs matching "youtube" AND playing audio
!audio /freeze                           → freeze all tabs playing audio
!grouped, !gn work, sort:title           → grouped tabs named "work", sorted by title
-!frozen, !pin                           → pinned tabs that are NOT frozen
!local, !u localhost                     → local tabs with "localhost" in the URL
!frozen -!audio /delete                  → delete frozen tabs that have no audio
!gn work /save                           → save tabs in group "work" to the vault
!audio, sort:title                       → audio tabs sorted by title
```

---

## Edge Cases (Decided)

- **Multiple bangs on one query** — AND logic. Every bang must match.
- **Same bang used twice** — last wins. For example, `!gn work !gn personal` keeps only `personal`. This also applies to a bang and its exclude, so `!frozen -!frozen` means "not frozen".
- **Bang + exclude combined on same filter** — last wins, as above.
- **Command with empty result set** — A command-only query, for example `/delete`, acts on all tabs. A query with filters that match no tabs does nothing. It must not act on unrelated tabs.
- **Unknown bang name** — Treated as a plain text search term (the `!` is removed). For example, `!xyz` searches for "xyz".
- **Plain text terms** — OR logic across comma-separated terms (see above).
- **Duplicate URL key** — `!duplicate` and the delete-duplicates action use the same URL key. The key ignores `www.`, fragments, tracking parameters, path case, and a trailing slash. Other query parameters stay in order, so `?id=1` and `?id=2` are different URLs.

---

## Design Items Not Implemented

These items come from earlier design notes and are not in the code (verified 2026-12-30):

- `!ram` / `!r` memory filter.
- `new {age}` and `old {age}` age filters.
- Custom bangs (planned in [custom-bangs.md](./custom-bangs.md)).

---

*Derived from handwritten design notes. Last updated: 2026-12-30.*
