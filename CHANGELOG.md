# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added

- Four editor commands (`quotify:integrate`, `quotify:unintegrate`, `quotify:indent-block`, `quotify:unindent-block`) to add/remove Markdown quote and callout layers (`> ` / `>`) and absolutely indent/unindent blocks at column 0.
- Anchor-indentation depth matching so adding or removing quote layers follows the indentation of the first eligible line without disturbing nested quotes at other depths.
- Smart blank-line handling wrapping consecutive blank lines between unprotected content while stopping at protected lines and selection boundaries.
- Unified full-line range resolution across all commands with symmetric start/end boundary exclusion, consistent cursor shifting, reversed selection preservation, and skipping empty lines during absolute indent.
- Full multi-cursor support with overlapping-range merging, independent handling of adjacent indent depths, and no-op edit guards to keep Undo history clean.
- Empty-by-default, user-defined protection system with optional toggles for YAML frontmatter, removing quote layers, and indent/unindent, plus custom **Prefix**, **Exact line**, **Regular expression**, and asymmetric **Block (start and end)** rules (with optional exact end-line matching) and singular/plural protection notices.
- Compact, responsive protection rules table in **Settings → Quotify** with multi-word search, search-scope menu, filter pills with live counts, natural view-only sorting, and a rule modal with vertically resizable, ligature-free monospace fields and live validation.
- Validated settings loading with debounced, serialized persistence (flushed on closing settings and on unload) to prevent write races in synced vaults.
- Mobile-compatible, zero-dependency, offline-first build using only the public Obsidian API, with ESLint (`eslint-plugin-obsidianmd`), zero-dependency `node:test` unit/integration suite, and GitHub Actions CI/release workflows.
