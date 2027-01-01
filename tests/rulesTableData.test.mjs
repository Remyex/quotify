import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadTsModule } from './helpers.mjs';

const {
	getRuleDisplayName,
	getRulePatternText,
	getRuleMetaLabel,
	getRuleFilterCounts,
	getSearchTerms,
	getVisibleRules,
	getSortButtonLabel,
	getSearchPlaceholder,
	getSearchScopeLabel,
} = loadTsModule('src/ui/rulesTableData.ts');

const sampleRules = [
	{
		id: 'r1',
		name: 'Md5 block',
		enabled: true,
		kind: 'block',
		pattern: '<!--START Md5:',
		endPattern: '-->',
		exactEndLine: true,
		caseSensitive: true,
	},
	{
		id: 'r2',
		name: '   ',
		enabled: false,
		kind: 'prefix',
		pattern: '<!--Tags:',
		caseSensitive: false,
	},
	{
		id: 'r3',
		name: 'Anki delete',
		enabled: true,
		kind: 'exact',
		pattern: 'DELETE',
		caseSensitive: false,
	},
	{
		id: 'r4',
		name: 'Source link',
		enabled: true,
		kind: 'regex',
		pattern: '^%%\\s*\\[.*?]\\(.*?\\)\\s*%%$',
		caseSensitive: false,
	},
	{
		id: 'r5',
		name: 'Rule 10',
		enabled: true,
		kind: 'prefix',
		pattern: 'X10:',
		caseSensitive: false,
	},
	{
		id: 'r6',
		name: 'Rule 2',
		enabled: false,
		kind: 'prefix',
		pattern: 'X2:',
		caseSensitive: true,
	},
];

describe('rulesTableData: formatting and counts', () => {
	it('computes display names with clean fallbacks', () => {
		assert.equal(getRuleDisplayName(sampleRules[0]), 'Md5 block');
		assert.equal(getRuleDisplayName(sampleRules[1]), '<!--Tags:');
		assert.equal(
			getRuleDisplayName({
				id: 'empty',
				name: '  ',
				enabled: true,
				kind: 'prefix',
				pattern: '  ',
				caseSensitive: false,
			}),
			'Untitled rule',
		);
	});

	it('formats pattern text and metadata labels accurately', () => {
		assert.equal(getRulePatternText(sampleRules[0]), '<!--START Md5: → -->');
		assert.equal(getRulePatternText(sampleRules[2]), 'DELETE');

		assert.equal(
			getRuleMetaLabel(sampleRules[0]),
			'Block (start and end) · own line · case-sensitive',
		);
		assert.equal(
			getRuleMetaLabel({ ...sampleRules[0], exactEndLine: false, caseSensitive: false }),
			'Block (start and end)',
		);
		assert.equal(getRuleMetaLabel(sampleRules[2]), 'Exact line');
		assert.equal(getRuleMetaLabel(sampleRules[5]), 'Prefix · case-sensitive');
	});

	it('counts all filter buckets accurately for empty and populated lists', () => {
		assert.deepEqual(getRuleFilterCounts([]), {
			all: 0,
			enabled: 0,
			disabled: 0,
			prefix: 0,
			exact: 0,
			regex: 0,
			block: 0,
		});
		assert.deepEqual(getRuleFilterCounts(sampleRules), {
			all: 6,
			enabled: 4,
			disabled: 2,
			prefix: 3,
			exact: 1,
			regex: 1,
			block: 1,
		});
	});

	it('tokenizes multi-word search queries cleanly', () => {
		assert.deepEqual(getSearchTerms(''), []);
		assert.deepEqual(getSearchTerms('   \t  '), []);
		assert.deepEqual(getSearchTerms('  Md5   START  '), ['md5', 'start']);
	});
});

describe('rulesTableData: filtering, searching, and sorting', () => {
	it('filters by status and kind without mutating the source array', () => {
		const snapshot = sampleRules.map((r) => r.id);

		assert.deepEqual(
			getVisibleRules(sampleRules, 'all', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r1', 'r2', 'r3', 'r4', 'r5', 'r6'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'enabled', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r1', 'r3', 'r4', 'r5'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'disabled', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r2', 'r6'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'prefix', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r2', 'r5', 'r6'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'exact', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r3'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'regex', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r4'],
		);
		assert.deepEqual(
			getVisibleRules(sampleRules, 'block', [], 'all', 'order', 'asc').map((r) => r.rule.id),
			['r1'],
		);

		assert.deepEqual(
			sampleRules.map((r) => r.id),
			snapshot,
		);
	});

	it('respects all search scopes and requires all search terms to match', () => {
		// Multi-term match spanning name + pattern in 'all' scope
		assert.deepEqual(
			getVisibleRules(sampleRules, 'all', getSearchTerms('md5 start'), 'all', 'order', 'asc').map(
				(r) => r.rule.id,
			),
			['r1'],
		);
		// Strictly 'name' scope excludes pattern-only matches
		assert.equal(
			getVisibleRules(sampleRules, 'all', getSearchTerms('start'), 'name', 'order', 'asc').length,
			0,
		);
		// Strictly 'pattern' scope matches pattern but ignores display name
		assert.deepEqual(
			getVisibleRules(sampleRules, 'all', getSearchTerms('tags'), 'pattern', 'order', 'asc').map(
				(r) => r.rule.id,
			),
			['r2'],
		);
		assert.equal(
			getVisibleRules(sampleRules, 'all', getSearchTerms('source'), 'pattern', 'order', 'asc').length,
			0,
		);
		// Strictly 'kind' scope matches both raw kind and human label
		assert.deepEqual(
			getVisibleRules(sampleRules, 'all', getSearchTerms('regular'), 'kind', 'order', 'asc').map(
				(r) => r.rule.id,
			),
			['r4'],
		);
	});

	it('sorts naturally (numeric collation), supports all fields/directions, and preserves originalIndex', () => {
		// Natural numeric order: Rule 2 (r6) before Rule 10 (r5)
		const prefixByName = getVisibleRules(sampleRules, 'prefix', [], 'all', 'name', 'asc');
		assert.deepEqual(
			prefixByName.map((r) => r.rule.id),
			['r2', 'r6', 'r5'],
		);
		assert.deepEqual(
			prefixByName.map((r) => r.originalIndex),
			[1, 5, 4],
		);

		// Descending order reverses cleanly and keeps exact originalIndex
		const disabledDesc = getVisibleRules(sampleRules, 'disabled', [], 'all', 'order', 'desc');
		assert.deepEqual(
			disabledDesc.map((r) => ({ id: r.rule.id, idx: r.originalIndex })),
			[
				{ id: 'r6', idx: 5 },
				{ id: 'r2', idx: 1 },
			],
		);

		// Status sort: enabled first (asc), disabled first (desc)
		const statusAsc = getVisibleRules(sampleRules, 'all', [], 'all', 'enabled', 'asc');
		assert.deepEqual(
			statusAsc.map((r) => r.rule.enabled),
			[true, true, true, true, false, false],
		);
		const statusDesc = getVisibleRules(sampleRules, 'all', [], 'all', 'enabled', 'desc');
		assert.deepEqual(
			statusDesc.map((r) => r.rule.enabled),
			[false, false, true, true, true, true],
		);

		// Type and pattern sorts run deterministically
		const byKind = getVisibleRules(sampleRules, 'all', [], 'all', 'kind', 'asc');
		assert.equal(byKind[0].rule.kind, 'block');
		const byPattern = getVisibleRules(sampleRules, 'prefix', [], 'all', 'pattern', 'asc');
		assert.deepEqual(
			byPattern.map((r) => r.rule.id),
			['r2', 'r6', 'r5'],
		);
	});

	it('produces non-empty human-readable labels for sort and search controls', () => {
		for (const field of ['order', 'name', 'pattern', 'kind', 'enabled']) {
			for (const dir of ['asc', 'desc']) {
				assert.match(getSortButtonLabel(field, dir), /^Sort by /);
			}
		}
		for (const scope of ['all', 'name', 'pattern', 'kind']) {
			assert.match(getSearchPlaceholder(scope), /^Search /);
			assert.match(getSearchScopeLabel(scope), /^Search in: /);
		}
	});
});
