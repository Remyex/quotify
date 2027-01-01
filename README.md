# Quotify

**Quotify** is a lightweight Obsidian plugin for wrapping, unwrapping, and absolutely indenting Markdown quote and callout blocks (`> `) with fully user-defined line and block protection rules.

## Features

- **Smart quote wrapping:** Adds one blockquote layer (`> `) to the current line or multi-line selection. Blank lines strictly between non-protected content lines are also wrapped so quotes and callouts do not split apart.
- **Layer-by-layer unwrapping:** Strips exactly one leading `> ` or `>` layer from the current line or selection.
- **Absolute block indentation:** Shifts entire blocks—including leading `>` markers—right by a tab or left by a tab (or up to 4 spaces) at column 0. This keeps nested callouts and block math aligned properly instead of indenting only the text after `>`.
- **Configurable protection rules (none enabled by default):**
  - Optional toggle to protect **YAML frontmatter** (`---` at line 0 through its closing `---` or `...`).
  - Custom rule list supporting **Prefix**, **Exact line**, **Regular expression**, and asymmetric **Block (start and end)** rules, each with optional case sensitivity and enable/disable toggle.
  - Symmetric block rules (where start and end markers match) are blocked during validation to avoid ambiguous parity bugs.
- **Cursor and selection preservation:** Keeps selection direction (forward or backward) and recalculates cursor offsets after each edit.

> Note: Quotify manages `> ` blockquote layers and indentation. It does not insert callout headers such as `> [!note]` or fold/unfold callouts.

## Commands

All commands work inside Markdown editors (including Canvas note cards) and are best bound to hotkeys in **Settings → Hotkeys**:

- **Add quote/callout layer** (`quotify:integrate`) — Wraps the current line or selection in one `> ` layer while respecting enabled protection rules.
- **Remove quote/callout layer** (`quotify:unintegrate`) — Removes one leading `> ` or `>` layer from the current line or selection.
- **Indent block (absolute)** (`quotify:indent-block`) — Prepends a tab at column 0 for every line in the selection.
- **Unindent block (absolute)** (`quotify:unindent-block`) — Removes one leading tab or up to 4 leading spaces from column 0 for every line in the selection.

## Settings

Go to **Settings → Quotify** to configure protection:

- **Protect YAML frontmatter:** Off by default. When enabled, skips a closed YAML frontmatter block starting at line 0 when protection is applied.
- **Apply protection when removing layers:** Off by default. When enabled, skips protected lines when removing quote or callout layers.
- **Apply protection to indent and unindent:** Off by default. When enabled, skips protected lines when absolutely indenting or unindenting blocks.
- **Protection rules:** Empty by default. Select **Add rule** to create custom rules:
  - **Prefix** — matches trimmed lines starting with the pattern.
  - **Exact line** — matches trimmed lines equal to the pattern.
  - **Regular expression** — tests each trimmed line against a JavaScript regular expression.
  - **Block (start and end)** — protects from a line starting with the start marker through the line containing the end marker (markers must be different; optional **End marker on its own line** toggle ignores inline occurrences of the end marker).

## Installation

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release.
2. Copy them to `<Vault>/.obsidian/plugins/quotify/`.
3. Reload Obsidian and enable **Quotify** in **Settings → Community plugins**.

## Privacy & safeguards

- **Offline-first:** Zero network requests, zero telemetry, and no external dependencies.
- **Public Obsidian API only:** Uses standard `Plugin`, `Editor`, `Notice`, `Modal`, and `PluginSettingTab` APIs with no monkey-patching or undocumented internals.
- **Mobile compatible:** `isDesktopOnly: false`.
- **Safe settings persistence:** Validates persisted `data.json`, never mutates defaults, and serializes debounced writes to avoid race conditions with cloud-synced vaults (such as iCloud Drive).

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # type-check + production bundle
npm run lint    # ESLint (obsidianmd rules)
npm test        # zero-dependency node:test suite (unit + compiled main.js)
```

## License

[MIT](LICENSE) © 2026 Remyex
