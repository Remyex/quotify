# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added

- Editor commands to wrap (`quotify:integrate`) and unwrap (`quotify:unintegrate`) Markdown quote and callout layers (`> ` / `>`).
- Smart blank-line handling so multi-line selections stay inside a single contiguous quote or callout block.
- Absolute block indent (`quotify:indent-block`) and unindent (`quotify:unindent-block`) commands operating at column 0 across leading `>` markers.
- User-defined, empty-by-default protection system supporting optional toggles for YAML frontmatter, removing quote layers, and indent/unindent, plus custom **Prefix**, **Exact line**, **Regular expression**, and asymmetric **Block (start and end)** rules (with optional exact end-line matching).
- Rule creation and editing modal with stacked, vertically resizable monospace pattern fields, Enter-to-save, and live validation (rejecting empty patterns, invalid regular expressions, and symmetric block markers).
- Compact, responsive protection rules table in **Settings → Quotify** with search, search-scope menu, filter pills with live counts, and view-only sorting.
- Validated settings loading with debounced, serialized persistence to prevent write races in synced vaults.
- Cursor offset recalculation and forward/backward selection direction preservation across all editor commands.
- Mobile-compatible, zero-dependency, offline-first build with full ESLint (`eslint-plugin-obsidianmd`) and GitHub Actions CI/release workflows.
