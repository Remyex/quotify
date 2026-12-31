# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added

- Editor commands to wrap (`quotify:integrate`) and unwrap (`quotify:unintegrate`) Markdown quote and callout layers (`> ` / `>`).
- Smart blank-line handling so multi-line selections stay inside a single contiguous quote or callout block.
- Absolute block indent (`quotify:indent-block`) and unindent (`quotify:unindent-block`) commands operating at column 0 across leading `>` markers.
- Metadata protection for `<!--START Md5:` ... `-->` blocks (including mid-block selections), `<!--END Md5:` markers, standalone `-->` lines, and `%% [Label](URI) %%` source link comments.
- Configurable, case-insensitive Anki marker protection (`<!--ID:`, `<!--Tags:`, and `DELETE` defaults) in **Settings → Quotify**.
- Validated settings loading with debounced, serialized persistence to prevent write races in synced vaults.
- Cursor offset recalculation and forward/backward selection direction preservation across all editor commands.
- Mobile-compatible, zero-dependency, offline-first build with full ESLint (`eslint-plugin-obsidianmd`) and GitHub Actions CI/release workflows.
