# Quotify

A lightweight, mobile-friendly Obsidian plugin to wrap, unwrap, and absolutely indent Markdown quote and callout blocks (`> `) — with multi-cursor support and fully user-defined protection rules.

## Why use this?

Working with nested Markdown quotes and callouts in Obsidian gets tedious quickly:

- Pressing `Tab` inside a blockquote indents the text *after* `>`, instead of shifting the entire block (including its `>` markers) to align nested callouts inside lists or math sections.
- Wrapping multi-paragraph selections breaks a callout in half whenever blank lines sit between paragraphs, or accidentally wraps hidden comments, YAML frontmatter, or metadata lines from other plugins.
- Unwrapping or re-wrapping mixed-depth blocks easily strips `>` markers from nested callouts at the wrong indentation level.

**Quotify** solves this with four predictable editor commands and an optional, empty-by-default rule engine — all locally inside Obsidian, using only the public Obsidian API and zero runtime dependencies.

## Features

- **Depth-aware quote wrapping and unwrapping:** Adds (`> `) or removes (`> ` / `>`) exactly one blockquote layer at the leading indentation level of the first non-protected, non-blank line in each selection. Nested quotes at other depths are never stripped by accident.
- **Smart blank-line handling:** Consecutive blank lines strictly between unprotected content lines are wrapped along with the block so quotes and callouts stay contiguous, while leading/trailing blank lines and blank lines adjacent to protected lines remain untouched.
- **Absolute block indentation:** Shifts entire blocks — including leading `>` markers — right by a tab (`\t`) or left by a tab (or up to 4 spaces) at column 0. Completely empty lines stay clean instead of gaining trailing tabs.
- **Consistent full-line selection and symmetric boundaries:** All four commands operate on full lines regardless of whether you select a single word or multiple paragraphs, preserve forward/backward selection direction, keep cursor shifts consistent across repeated keypresses, and exclude boundary lines where zero characters are selected (selection starting at the end of a non-empty line or ending at column 0 of the next line).
- **Full multi-cursor support:** Works across multiple cursors and selections (`Option/Alt + click`), merges overlapping ranges so a line is never transformed twice, keeps adjacent lines at different indents independent, and preserves every cursor position.
- **Clean undo history:** No-op commands (such as unwrapping plain text or running on all-protected selections) skip editor writes completely so `Cmd/Ctrl + Z` is never polluted.
- **Empty-by-default protection system:** Ships with no hardcoded rules and no presets. Enable optional **YAML frontmatter** protection (`---` at line 0), optionally extend protection to **Remove quote/callout layer** and **Indent/Unindent**, and define your own **Prefix**, **Exact line**, **Regular expression**, or asymmetric **Block (start and end)** rules.
- **Compact settings table and rule modal:** Manage rules in a theme-aware, responsive table with live multi-word search, search-scope menu, filter pills with live counts, view-only natural sorting, and a clean modal with vertically resizable, ligature-free monospace pattern fields and live validation.
- **Safe persistence:** Validates `data.json` on load and debounces/serializes writes (flushed on closing settings and on unload) to prevent write races in cloud-synced vaults such as iCloud Drive.
- **Mobile compatible:** Zero runtime dependencies, 100% public Obsidian API, and responsive desktop/mobile settings layout.

## How to use

### 1. Wrap, unwrap, and indent in the editor

All commands work in Markdown notes and Canvas cards and are best bound to hotkeys in **Settings → Hotkeys**.

#### Nested callout inside a list (anchor indentation)

```markdown
- Item 1
	> [!note] Hint
	> Use the identity
```

- Select lines 2–3 and run **Add quote/callout layer** → inserts `> ` *after* the tab:
  ```markdown
  - Item 1
  	> > [!note] Hint
  	> > Use the identity
  ```
- Select all 3 lines and run **Add quote/callout layer** → anchors to line 1 (column 0) and wraps the whole block cleanly:
  ```markdown
  > - Item 1
  > 	> > [!note] Hint
  > 	> > Use the identity
  ```

#### Absolute block indentation vs native `Tab`

```markdown
> [!info] Nested block
> $$a^2 + b^2 = c^2$$
```

- Select both lines and run **Indent block (absolute)** → shifts the entire callout, including `>`:
  ```markdown
  	> [!info] Nested block
  	> $$a^2 + b^2 = c^2$$
  ```

### 2. Configure protection rules (optional)

1. Open **Settings → Quotify**.
2. Under **Protection**, optionally enable:
   - **Protect YAML frontmatter** — skips a closed YAML frontmatter block starting at line 0 (`---` … `---` or `...`).
   - **Apply protection when removing layers** — skips protected lines during **Remove quote/callout layer**.
   - **Apply protection to indent and unindent** — skips protected lines during **Indent/Unindent block (absolute)**.
3. Under **Protection rules**, select **Add rule** to create custom rules.
4. Use the search bar (with scope selector and `×` clear button), filter pills (**All**, **Enabled**, **Disabled**, **Prefix**, **Exact**, **Regex**, **Block**), and sort menu (**Order added**, **Name**, **Pattern**, **Type**, **Status**) to browse and manage rules.
5. Toggle any rule inline, select the edit (`pencil`) button to modify it, or select `trash` to delete it.

## Commands

All 4 commands are available from the Command Palette (and in **Settings → Hotkeys**):

| Command | Command ID | Action | Uses protection? |
| --- | --- | --- | --- |
| **Add quote/callout layer** | `quotify:integrate` | Adds one `> ` layer at the anchor indentation level | Always |
| **Remove quote/callout layer** | `quotify:unintegrate` | Strips one `> ` or `>` layer at the anchor indentation level | Optional (off by default) |
| **Indent block (absolute)** | `quotify:indent-block` | Inserts `\t` at column 0 on non-empty lines | Optional (off by default) |
| **Unindent block (absolute)** | `quotify:unindent-block` | Removes one `\t` or up to 4 spaces from column 0 | Optional (off by default) |

## Protection rules

All protection toggles and rules start **empty/off by default** — Quotify never skips lines unless you configure it to.

| Match type | How it matches | Notes |
| --- | --- | --- |
| **Prefix** | Trimmed line starts with the pattern | Optional case sensitivity |
| **Exact line** | Full trimmed line equals the pattern | Prevents false positives on normal sentences |
| **Regular expression** | JavaScript `RegExp` tested against each trimmed line | Validated live in the modal; invalid patterns are ignored safely |
| **Block (start and end)** | Opens on a trimmed line starting with the start marker; closes on the end marker | Must be asymmetric (`start !== end`); scans upward to line 0 for mid-block selections; optional **End marker on its own line** toggle |

> **Why are symmetric block markers (such as `%%` … `%%`) disallowed?**
> With identical start and end markers, a single unclosed marker earlier in a long note flips the open/closed state of the rest of the file. Blocking symmetric rules keeps protection predictable; single-line comments such as `%% ... %%` can still be matched cleanly with a **Regular expression** rule.

## Limitations

1. **Quote layers only:** Quotify manages `> ` blockquote prefixes and absolute indentation. It does not insert callout headers (such as `> [!note]`) or fold/unfold callouts.
2. **Asymmetric block rules only:** Block rules require distinct start and end markers; symmetric delimiters are blocked during validation and ignored by the engine.
3. **Tab character for indent:** **Indent block (absolute)** always inserts `\t` (and **Unindent block** removes `\t` or 1–4 spaces) rather than reading Obsidian's private editor tab/space configuration, keeping Quotify 100% on the public Obsidian API.
4. **No built-in presets:** Protection rules start empty so you stay in full control of which lines are skipped.

## Compatibility

- **Obsidian:** `v0.16.2+` (desktop and mobile, iOS and Android).
- **Public API only:** Uses only documented Obsidian APIs (`Plugin`, `Editor`, `Notice`, `Modal`, `Menu`, `PluginSettingTab`) with no monkey-patching or undocumented internals.

## Installation

### Option A — BRAT (recommended)

1. Install and enable **[BRAT](https://github.com/TfTHacker/obsidian42-brat)** from **Settings → Community plugins**.
2. Open **Settings → BRAT → Add Beta plugin**.
3. Enter `https://github.com/Remyex/quotify` and select **Add Plugin**.
4. Enable **Quotify** in **Settings → Community plugins**.

### Option B — Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/Remyex/quotify/releases) (or build locally with `npm run build`).
2. Copy all three files into `<vault>/.obsidian/plugins/quotify/`.
3. Reload Obsidian and enable **Quotify** in **Settings → Community plugins**.

## Privacy & Network

- Operates **100% offline** with zero telemetry, analytics, network requests, or remote code execution.
- Reads and writes only the active editor buffer inside your vault and its own settings file (`data.json`).

## Development

```bash
npm install
npm run dev    # watch mode with inline sourcemaps
npm run build  # type-check + production bundle (main.js)
npm run lint   # run ESLint (eslint-plugin-obsidianmd)
npm test       # run zero-dependency node:test unit & compiled main.js suite
```

### Source structure

```text
src/
├── main.ts               # Plugin lifecycle and debounced/serialized settings persistence
├── types.ts              # Settings interfaces, defaults, editor types, command specs
├── settings.ts           # Settings sanitization and searchable/filterable rules table UI
├── protection.ts         # Pure protection rule engine and validation (no obsidian imports)
├── quoteTransforms.ts    # Pure range, anchor-indent, blank-line, and transform helpers
├── editorActions.ts      # Multi-cursor Obsidian Editor bridge with no-op Undo guard
├── commands/
│   └── index.ts          # Command registration using editorCallback
└── ui/
    ├── ruleModal.ts      # Modal for adding/editing rules with resizable monospace fields
    ├── rulesTableData.ts # Pure search, filter, count, and natural sort helpers
    └── rulesTableMenus.ts # Native Obsidian menus for sorting and search scope

tests/
├── helpers.mjs           # In-memory TS loader, mock Editor, and compiled main.js harness
├── protection.test.mjs   # Rule validation, frontmatter, and line/block engine tests
├── quoteTransforms.test.mjs # Range boundaries, anchor indent, blank lines, transform tests
├── rulesTableData.test.mjs  # Search, filter, count, and natural sorting tests
└── plugin.integration.test.mjs # End-to-end tests against main.js (multi-cursor, persistence)
```

## License

[MIT](LICENSE) — Copyright (C) 2026 Remyex.
