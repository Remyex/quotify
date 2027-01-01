import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLineReader, loadTsModule } from './helpers.mjs';

const {
	SYMMETRIC_BLOCK_ERROR,
	isRuleKind,
	isSymmetricBlockMarkers,
	compileRuleRegex,
	validateProtectionRule,
	findFrontmatterEndLine,
	computeProtectedMaskForRange,
} = loadTsModule('src/protection.ts');

function makeSettings(overrides = {}) {
	return {
		protectFrontmatter: false,
		protectOnUnintegrate: false,
		protectOnIndent: false,
		rules: [],
		...overrides,
	};
}

describe('protection: type guards and validation', () => {
	it('recognizes valid rule kinds and rejects invalid values', () => {
		for (const valid of ['prefix', 'exact', 'regex', 'block']) {
			assert.equal(isRuleKind(valid), true);
		}
		for (const invalid of ['', 'PREFIX', 'contains', 'suffix', null, undefined, 42, {}, []]) {
			assert.equal(isRuleKind(invalid), false);
		}
	});

	it('detects symmetric block markers respecting case sensitivity and trimming', () => {
		assert.equal(isSymmetricBlockMarkers('%%', '%%', true), true);
		assert.equal(isSymmetricBlockMarkers('  %%  ', '%%', false), true);
		assert.equal(isSymmetricBlockMarkers('END', 'end', false), true);
		assert.equal(isSymmetricBlockMarkers('END', 'end', true), false);
		assert.equal(isSymmetricBlockMarkers('<!--', '-->', false), false);
		assert.equal(isSymmetricBlockMarkers('', '', false), false);
		assert.equal(isSymmetricBlockMarkers('   ', '   ', true), false);
	});

	it('validates patterns, block end markers, symmetric blocks, and regular expressions', () => {
		for (const kind of ['prefix', 'exact', 'regex', 'block']) {
			const empty = validateProtectionRule({
				kind,
				pattern: '   ',
				endPattern: '-->',
				caseSensitive: false,
			});
			assert.equal(empty.valid, false);
			assert.match(empty.error, /cannot be empty/i);
		}

		const missingEnd = validateProtectionRule({
			kind: 'block',
			pattern: '<!--',
			endPattern: '   ',
			caseSensitive: true,
		});
		assert.equal(missingEnd.valid, false);
		assert.match(missingEnd.error, /end marker/i);

		const symExact = validateProtectionRule({
			kind: 'block',
			pattern: '```',
			endPattern: '```',
			caseSensitive: true,
		});
		assert.equal(symExact.valid, false);
		assert.equal(symExact.error, SYMMETRIC_BLOCK_ERROR);

		const symCaseInsensitive = validateProtectionRule({
			kind: 'block',
			pattern: 'START',
			endPattern: 'start',
			caseSensitive: false,
		});
		assert.equal(symCaseInsensitive.valid, false);
		assert.equal(symCaseInsensitive.error, SYMMETRIC_BLOCK_ERROR);

		const asymCaseSensitive = validateProtectionRule({
			kind: 'block',
			pattern: 'START',
			endPattern: 'start',
			caseSensitive: true,
		});
		assert.equal(asymCaseSensitive.valid, true);

		const badRegex = validateProtectionRule({
			kind: 'regex',
			pattern: '^([unclosed',
			caseSensitive: false,
		});
		assert.equal(badRegex.valid, false);
		assert.match(badRegex.error, /invalid regular expression/i);

		const goodRegex = validateProtectionRule({
			kind: 'regex',
			pattern: '^%%\\s*\\[.*?]\\(.*?\\)\\s*%%$',
			caseSensitive: false,
		});
		assert.equal(goodRegex.valid, true);
		assert.notEqual(compileRuleRegex(goodRegex.pattern ?? '^%%$', false), null);
		assert.equal(compileRuleRegex('[bad', false), null);
	});
});

describe('protection: YAML frontmatter detection', () => {
	it('finds frontmatter closed with --- or ... starting strictly at line 0', () => {
		assert.equal(findFrontmatterEndLine(createLineReader('---\ntags: [a]\n---\nbody')), 2);
		assert.equal(findFrontmatterEndLine(createLineReader('  ---  \ntitle: test\n  ...  \nbody')), 2);
		assert.equal(findFrontmatterEndLine(createLineReader('---\n---')), 1);
	});

	it('returns -1 when frontmatter is absent, unclosed, single-line, or not at line 0', () => {
		assert.equal(findFrontmatterEndLine(createLineReader('---')), -1);
		assert.equal(findFrontmatterEndLine(createLineReader('---\ntags: [a]\nstill open')), -1);
		assert.equal(findFrontmatterEndLine(createLineReader('\n---\ntags: [a]\n---')), -1);
		assert.equal(findFrontmatterEndLine(createLineReader('heading\n---\nbody\n---')), -1);
	});

	it('protects only frontmatter lines and ignores horizontal rules mid-document', () => {
		const doc = createLineReader('---\ntags: math\n---\nparagraph\n---\nhorizontal rule\n---');
		const settings = makeSettings({ protectFrontmatter: true });

		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 7, settings),
			[true, true, true, false, false, false, false],
		);
		// Selection starting inside frontmatter and continuing into body
		assert.deepEqual(computeProtectedMaskForRange(doc, 1, 4, settings), [true, true, false, false]);
		// Selection starting after frontmatter
		assert.deepEqual(computeProtectedMaskForRange(doc, 3, 4, settings), [false, false, false, false]);
	});

	it('does not protect frontmatter when protectFrontmatter is false', () => {
		const doc = createLineReader('---\ntags: math\n---\nbody');
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 4, makeSettings({ protectFrontmatter: false })),
			[false, false, false, false],
		);
	});
});

describe('protection: single-line rules (prefix, exact, regex)', () => {
	it('handles prefix matching with leading whitespace and case sensitivity', () => {
		const doc = createLineReader('<!--ID:1-->\n  \t<!--id:2-->\nnot <!--ID:3-->\n<!--ID:4-->');
		const ciRule = {
			id: 'p1',
			name: 'ID',
			enabled: true,
			kind: 'prefix',
			pattern: '<!--ID:',
			caseSensitive: false,
		};
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 4, makeSettings({ rules: [ciRule] })),
			[true, true, false, true],
		);

		const csRule = { ...ciRule, caseSensitive: true };
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 4, makeSettings({ rules: [csRule] })),
			[true, false, false, true],
		);
	});

	it('handles exact line matching without false-positives on sentences', () => {
		const doc = createLineReader('DELETE\n  delete  \nDelete old files\nDELETE 123\nDELETE');
		const exactRule = {
			id: 'e1',
			name: 'Delete marker',
			enabled: true,
			kind: 'exact',
			pattern: 'DELETE',
			caseSensitive: false,
		};
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 5, makeSettings({ rules: [exactRule] })),
			[true, true, false, false, true],
		);

		const csExact = { ...exactRule, caseSensitive: true };
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 5, makeSettings({ rules: [csExact] })),
			[true, false, false, false, true],
		);
	});

	it('handles regex rules and safely ignores invalid or disabled rules', () => {
		const doc = createLineReader(
			'%% [Link](marginnote4app://note/123) %%\n  %% [A](https://example.com) %%  \nplain text',
		);
		const rules = [
			{
				id: 'r1',
				name: 'Source link',
				enabled: true,
				kind: 'regex',
				pattern: '^%%\\s*\\[.*?]\\(.*?\\)\\s*%%$',
				caseSensitive: false,
			},
			{
				id: 'r-disabled',
				name: 'Disabled catch-all',
				enabled: false,
				kind: 'regex',
				pattern: '.*',
				caseSensitive: false,
			},
			{
				id: 'r-bad',
				name: 'Broken regex',
				enabled: true,
				kind: 'regex',
				pattern: '[unclosed',
				caseSensitive: false,
			},
			{
				id: 'p-empty',
				name: 'Empty prefix',
				enabled: true,
				kind: 'prefix',
				pattern: '   ',
				caseSensitive: false,
			},
		];
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 3, makeSettings({ rules })),
			[true, true, false],
		);
	});
});

describe('protection: asymmetric block rules', () => {
	const htmlBlock = {
		id: 'b1',
		name: 'Md5 block',
		enabled: true,
		kind: 'block',
		pattern: '<!--START Md5:',
		endPattern: '-->',
		exactEndLine: false,
		caseSensitive: true,
	};

	it('closes single-line blocks immediately without bleeding into next line', () => {
		const doc = createLineReader('<!--START Md5: abc -->\nnext line\n-->');
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 3, makeSettings({ rules: [htmlBlock] })),
			[true, false, false],
		);
	});

	it('scans upward past 200 lines (no legacy 150-line lookback limit)', () => {
		const inner = Array.from({ length: 220 }, (_, i) => `meta ${i}`);
		const doc = createLineReader(['<!--START Md5: long', ...inner, '-->', 'outside'].join('\n'));

		// Range near the bottom of the 220-line block
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 218, 5, makeSettings({ rules: [htmlBlock] })),
			[true, true, true, true, false],
		);
		// Single cursor on the closing --> line itself
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 221, 1, makeSettings({ rules: [htmlBlock] })),
			[true],
		);
		// Single cursor right after the closing --> line
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 222, 1, makeSettings({ rules: [htmlBlock] })),
			[false],
		);
	});

	it('handles multiple consecutive blocks separated by normal text', () => {
		const doc = createLineReader([
			'<!--START Md5: 1',
			'a',
			'-->',
			'normal 1',
			'<!--START Md5: 2',
			'b',
			'-->',
			'normal 2',
		].join('\n'));

		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 8, makeSettings({ rules: [htmlBlock] })),
			[true, true, true, false, true, true, true, false],
		);
		// Cursor on "normal 1" must see block 1 closed
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 3, 1, makeSettings({ rules: [htmlBlock] })),
			[false],
		);
		// Cursor on "b" inside block 2 must see block 2 open
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 5, 1, makeSettings({ rules: [htmlBlock] })),
			[true],
		);
	});

	it('does not self-close when endPattern is a substring of startPattern', () => {
		const doc = createLineReader('[[ open\ninside\n[\noutside');
		const rule = {
			id: 'b2',
			name: 'Bracket',
			enabled: true,
			kind: 'block',
			pattern: '[[',
			endPattern: '[',
			exactEndLine: false,
			caseSensitive: true,
		};
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 4, makeSettings({ rules: [rule] })),
			[true, true, true, false],
		);
	});

	it('enforces exactEndLine both during forward scan and upward lookback', () => {
		const doc = createLineReader([
			'<!--START Md5: 24h234jh2',
			'DocTitle: Lineare Algebra --> Teil 2',
			'Page: page=17,17',
			'Md5: f65c72d0',
			'  -->  ',
			'outside',
		].join('\n'));

		const inlineClose = { ...htmlBlock, exactEndLine: false };
		const ownLineClose = { ...htmlBlock, exactEndLine: true };

		// With exactEndLine: false, inline arrow closes early on DocTitle
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 6, makeSettings({ rules: [inlineClose] })),
			[true, true, false, false, false, false],
		);
		// With exactEndLine: true, inline arrow is ignored until standalone -->
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 6, makeSettings({ rules: [ownLineClose] })),
			[true, true, true, true, true, false],
		);
		// Upward scan starting on Page: (past DocTitle arrow) stays protected
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 2, 4, makeSettings({ rules: [ownLineClose] })),
			[true, true, true, false],
		);
		// Upward scan starting on outside (past standalone -->) is NOT protected
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 5, 1, makeSettings({ rules: [ownLineClose] })),
			[false],
		);
		// Opening line with inline --> does NOT close when exactEndLine: true
		const inlineOpen = createLineReader('<!--START Md5: x -->\nstill in\n-->\nout');
		assert.deepEqual(
			computeProtectedMaskForRange(inlineOpen, 0, 4, makeSettings({ rules: [ownLineClose] })),
			[true, true, true, false],
		);
	});

	it('silently ignores symmetric block rules even if injected directly into settings', () => {
		const doc = createLineReader('%%\nsecret\n%%');
		const symRule = {
			id: 'sym',
			name: 'Injected symmetric',
			enabled: true,
			kind: 'block',
			pattern: '%%',
			endPattern: '%%',
			caseSensitive: false,
		};
		assert.deepEqual(
			computeProtectedMaskForRange(doc, 0, 3, makeSettings({ rules: [symRule] })),
			[false, false, false],
		);
	});

	it('returns empty mask for count <= 0 and unions multiple rules cleanly', () => {
		const doc = createLineReader('---\na: 1\n---\n<!--ID:1-->\nDELETE\nnormal');
		assert.deepEqual(computeProtectedMaskForRange(doc, 0, 0, makeSettings()), []);
		assert.deepEqual(
			computeProtectedMaskForRange(
				doc,
				0,
				6,
				makeSettings({
					protectFrontmatter: true,
					rules: [
						{ id: '1', name: 'ID', enabled: true, kind: 'prefix', pattern: '<!--ID:', caseSensitive: false },
						{ id: '2', name: 'DEL', enabled: true, kind: 'exact', pattern: 'DELETE', caseSensitive: true },
					],
				}),
			),
			[true, true, true, true, true, false],
		);
	});
});
