# Quotify — Agent guide

## Project overview

- Target: Obsidian Community Plugin (TypeScript → bundled CommonJS `main.js`).
- Plugin ID: `quotify` (`manifest.json`).
- Entry point: `src/main.ts` (thin lifecycle only).
- Required release artifacts: `main.js`, `manifest.json`, `styles.css`.
- Mobile compatibility: `isDesktopOnly: false` (no Node or Electron runtime APIs).

## Structure

```text
src/
  main.ts              # Thin lifecycle, debounced/serialized settings persistence
  types.ts             # Settings interface, defaults, editor types, command specs
  settings.ts          # Settings sanitization and QuotifySettingTab UI
  ui/ruleModal.ts      # Modal for adding/editing protection rules with validation
  ui/rulesTableData.ts # Pure search, filter, count, and sort helpers for rules table
  ui/rulesTableMenus.ts # Sort and search-scope context menus for rules table
  protection.ts        # Pure protection rule engine and validation (no obsidian imports)
  quoteTransforms.ts   # Pure line/selection transform helpers (no obsidian imports)
  editorActions.ts     # Thin Obsidian Editor bridge calling pure transforms
  commands/index.ts    # Command registration using editorCallback
tests/
  helpers.mjs          # In-memory TS loader, mock Editor, and main.js harness
  protection.test.mjs  # Unit tests for rule validation, frontmatter, and block/line rules
  quoteTransforms.test.mjs # Unit tests for ranges, anchor indent, blank lines, and transforms
  rulesTableData.test.mjs  # Unit tests for search, filters, counts, and natural sorting
  plugin.integration.test.mjs # End-to-end tests against compiled main.js and persistence
```

## Tooling & checks

- `npm install` — install devDependencies (ESLint 9 + `eslint-plugin-obsidianmd`).
- `npm run dev` — esbuild watch mode.
- `npm run build` — `tsc -noEmit -skipLibCheck` + minified production `main.js`.
- `npm run lint` — ESLint (`0 errors, 0 warnings` required).
- `npm test` — runs the zero-dependency `node:test` suite (`tests/*.test.mjs`, requires built `main.js` for integration tests).
- `npm run version` — runs `version-bump.mjs` to update `manifest.json` and `versions.json` (LF, tabs, trailing newline).

## Conventions

- Follow `.editorconfig`: UTF-8, LF, tabs (`tab_width = 4`), single quotes, trailing newline.
- Target `ES2021`: do not use `Object.hasOwn()` (use `Object.prototype.hasOwnProperty.call`).
- Keep `src/protection.ts` and `src/quoteTransforms.ts` free of `obsidian` imports so they remain directly testable in Node.
- Keep `minAppVersion` accurate (`0.16.2`) and never rename command IDs or plugin `id` after public release.
- Never commit `node_modules/`, `main.js`, `*.map`, or `data.json`.
- UI copy uses sentence case; brand names are configured explicitly in `eslint.config.mts`.
