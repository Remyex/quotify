# Quotify

A lightweight, mobile-friendly Obsidian plugin to wrap, unwrap, and absolutely indent Markdown quote and callout blocks (`> `) — with multi-cursor support and custom protection rules.

## Why use this?

Working with nested Markdown quotes and callouts in Obsidian gets tedious quickly:

- Pressing `Tab` inside a quote indents only the text *after* `>`, instead of shifting the whole block (including its `>` markers) to align nested callouts inside lists or math blocks.
- Wrapping multi-paragraph selections breaks a callout in half whenever blank lines sit between paragraphs, or accidentally wraps YAML frontmatter, comments, or metadata lines from other plugins.
- Adding or removing layers across mixed-depth blocks can easily disturb nested callouts at another indentation level.

**Quotify** solves this with four predictable editor commands and opt-in protection rules — all locally inside Obsidian.

## Features

- **Depth-aware quote wrapping and unwrapping:** Adds (`> `) or removes (`> ` / `>`) one blockquote layer at the indentation level of the first line in each selection, leaving nested quotes at other depths untouched.
- **Smart blank-line handling:** Keeps consecutive blank lines between paragraphs inside the same quote or callout block while leaving leading, trailing, and protected-adjacent blank lines untouched.
- **Absolute block indentation:** Shifts entire blocks — including leading `>` markers — right by a tab (`\t`) or left by a tab (or up to 4 spaces) at column 0, without adding tabs to empty lines.
- **Full-line selection and cursor preservation:** Works on full lines even from a partial selection, keeps forward/backward selection direction and cursor positions across repeated keypresses, and ignores boundary lines where zero characters are selected.
- **Multi-cursor support:** Works across multiple cursors and selections (`Option/Alt + click`), merging overlapping ranges automatically.
- **Custom protection rules:** Optionally protect YAML frontmatter (`---` at line 0) and define your own **Prefix**, **Exact line**, **Regular expression**, or **Block (start and end)** rules to skip lines during wrapping — and optionally during unwrapping and indenting too.
- **Mobile compatible:** Works on desktop and mobile (iOS and Android).

## How to use

### 1. Wrap, unwrap, and indent in the editor

All commands work in Markdown notes and Canvas cards and are best bound to hotkeys in **Settings → Hotkeys**.

#### Nested callout inside a list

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
- Select all 3 lines and run **Add quote/callout layer** → wraps the whole block at column 0:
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
2. Under **Protection**, optionally enable **Protect YAML frontmatter**, **Apply protection when removing layers**, or **Apply protection to indent and unindent**.
3. Under **Protection rules**, select **Add rule** to create rules, and toggle, edit, filter, or delete them anytime from the rules list.

## Commands

All 4 commands are available from the Command Palette (and in **Settings → Hotkeys**):

| Command | Command ID | Action | Uses protection? |
| --- | --- | --- | --- |
| **Add quote/callout layer** | `quotify:integrate` | Adds one `> ` layer at the selection's anchor indent | Always |
| **Remove quote/callout layer** | `quotify:unintegrate` | Strips one `> ` or `>` layer at the selection's anchor indent | Optional (off by default) |
| **Indent block (absolute)** | `quotify:indent-block` | Inserts `\t` at column 0 on non-empty lines | Optional (off by default) |
| **Unindent block (absolute)** | `quotify:unindent-block` | Removes one `\t` or up to 4 spaces from column 0 | Optional (off by default) |

## Protection rule types

| Match type | How it matches |
| --- | --- |
| **Prefix** | Trimmed line starts with the pattern |
| **Exact line** | Full trimmed line equals the pattern |
| **Regular expression** | JavaScript `RegExp` tested against each trimmed line |
| **Block (start and end)** | Opens on a trimmed line starting with the start marker and closes on the end marker (with optional **End marker on its own line** toggle) |

## Limitations

1. **Quote layers only:** Quotify manages `> ` blockquote prefixes and absolute indentation. It does not insert callout headers (such as `> [!note]`) or fold/unfold callouts.
2. **Asymmetric block rules only:** Block rules require distinct start and end markers (for example `<!--` and `-->`). Single-line symmetric comments (such as `%% ... %%`) can be matched with a **Regular expression** rule instead.
3. **Tab character for indent:** **Indent block (absolute)** inserts `\t`, and **Unindent block (absolute)** removes `\t` or up to 4 leading spaces.

## Compatibility

- **Obsidian:** `v1.0.0+` (desktop and mobile, iOS and Android).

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
- Uses only the public Obsidian API and reads/writes only the active editor buffer and its own settings file (`data.json`).

## Development

```bash
npm install
npm run dev    # watch mode with inline sourcemaps
npm run build  # type-check + production bundle (main.js)
npm run lint   # run ESLint (eslint-plugin-obsidianmd)
npm test       # run zero-dependency node:test suite
```

### Source structure

```text
src/
├── main.ts               # Plugin lifecycle and settings persistence
├── types.ts              # Settings interfaces, defaults, and command specs
├── settings.ts           # Settings validation and QuotifySettingTab UI
├── protection.ts         # Protection rule engine and validation
├── quoteTransforms.ts    # Pure line, range, indent, and quote transforms
├── editorActions.ts      # Multi-cursor Obsidian Editor bridge
├── commands/
│   └── index.ts          # Command registration
└── ui/
    ├── ruleModal.ts      # Add/edit protection rule modal
    ├── rulesTableData.ts # Search, filter, count, and sort helpers
    └── rulesTableMenus.ts # Sort and search-scope menus

tests/
├── helpers.mjs           # In-memory TS loader, mock Editor, and main.js harness
├── protection.test.mjs   # Protection rule engine tests
├── quoteTransforms.test.mjs # Range, indent, blank-line, and transform tests
├── rulesTableData.test.mjs  # Table search, filter, and sort tests
└── plugin.integration.test.mjs # End-to-end tests against compiled main.js
```

## License

[MIT](LICENSE) — Copyright (C) 2026 Remyex.
