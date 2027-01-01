import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadTsModule } from './helpers.mjs';

const {
	getLeadingIndent,
	resolveAnchorIndent,
	orderSelection,
	resolveTargetLineRange,
	applyLineEditsToSelection,
	transformIntegrateLine,
	transformIntegrateSelection,
	stripOneQuoteLayerAt,
	transformUnintegrateLine,
	transformUnintegrateSelection,
	transformAbsoluteIndent,
} = loadTsModule('src/quoteTransforms.ts');

describe('quoteTransforms: indent and selection boundary helpers', () => {
	it('extracts leading spaces and tabs accurately', () => {
		assert.equal(getLeadingIndent('plain'), '');
		assert.equal(getLeadingIndent('\t> text'), '\t');
		assert.equal(getLeadingIndent('  \t text'), '  \t ');
		assert.equal(getLeadingIndent(''), '');
	});

	it('resolves anchor indent from the first non-protected non-blank line', () => {
		assert.equal(resolveAnchorIndent(['', '   ', '\t> body', 'plain']), '\t');
		assert.equal(
			resolveAnchorIndent(['<!--ID:1-->', '', '\t\t> body'], [true, false, false]),
			'\t\t',
		);
		assert.equal(resolveAnchorIndent(['', '<!--ID:1-->'], [false, true]), '');
	});

	it('orders forward, backward, and collapsed selections', () => {
		assert.deepEqual(orderSelection({ line: 0, ch: 2 }, { line: 2, ch: 5 }), {
			start: { line: 0, ch: 2 },
			end: { line: 2, ch: 5 },
			isReversed: false,
		});
		assert.deepEqual(orderSelection({ line: 2, ch: 5 }, { line: 0, ch: 2 }), {
			start: { line: 0, ch: 2 },
			end: { line: 2, ch: 5 },
			isReversed: true,
		});
		assert.deepEqual(orderSelection({ line: 1, ch: 8 }, { line: 1, ch: 3 }), {
			start: { line: 1, ch: 3 },
			end: { line: 1, ch: 8 },
			isReversed: true,
		});
		assert.deepEqual(orderSelection({ line: 1, ch: 3 }, { line: 1, ch: 3 }), {
			start: { line: 1, ch: 3 },
			end: { line: 1, ch: 3 },
			isReversed: false,
		});
	});

	it('resolves full-line ranges symmetrically on start and end boundaries', () => {
		const lengths = [5, 0, 6, 4]; // line 0 len 5, line 1 blank, line 2 len 6, line 3 len 4
		const getLen = (n) => lengths[n] ?? 0;

		// Single-line partial selection
		assert.deepEqual(resolveTargetLineRange({ line: 0, ch: 1 }, { line: 0, ch: 4 }, getLen), {
			startLine: 0,
			endLine: 0,
		});
		// Shift+Down ending at col 0 excludes last line
		assert.deepEqual(resolveTargetLineRange({ line: 0, ch: 0 }, { line: 3, ch: 0 }, getLen), {
			startLine: 0,
			endLine: 2,
		});
		// Starting at end of non-empty line excludes first line
		assert.deepEqual(resolveTargetLineRange({ line: 0, ch: 5 }, { line: 2, ch: 3 }, getLen), {
			startLine: 1,
			endLine: 2,
		});
		// Starting at col 0 of a BLANK line does NOT exclude it
		assert.deepEqual(resolveTargetLineRange({ line: 1, ch: 0 }, { line: 2, ch: 6 }, getLen), {
			startLine: 1,
			endLine: 2,
		});
		// Both boundaries excluded on 3+ line selection
		assert.deepEqual(resolveTargetLineRange({ line: 0, ch: 5 }, { line: 2, ch: 0 }, getLen), {
			startLine: 1,
			endLine: 1,
		});
		// Selecting only the newline between line 0 and line 1 never returns inverted range
		assert.deepEqual(resolveTargetLineRange({ line: 0, ch: 5 }, { line: 1, ch: 0 }, getLen), {
			startLine: 0,
			endLine: 0,
		});
	});

	it('applies per-line edits accurately to selection endpoints', () => {
		// Insertion at col 1 (\t): cursor at col 0 stays 0, cursor at col 3 shifts +2
		assert.deepEqual(
			applyLineEditsToSelection(
				{ line: 1, ch: 0 },
				{ line: 2, ch: 3 },
				1,
				[
					{ shift: 2, at: 1 },
					{ shift: 2, at: 1 },
				],
			),
			{
				start: { line: 1, ch: 0 },
				end: { line: 2, ch: 5 },
			},
		);

		// Removal at col 1 of 2 chars: cursor inside removed span clamps to 1, not 0
		assert.deepEqual(
			applyLineEditsToSelection(
				{ line: 0, ch: 2 },
				{ line: 0, ch: 5 },
				0,
				[{ shift: -2, at: 1 }],
			),
			{
				start: { line: 0, ch: 1 },
				end: { line: 0, ch: 3 },
			},
		);

		// Excluded boundary lines (outside startLine..endLine) keep original columns
		assert.deepEqual(
			applyLineEditsToSelection(
				{ line: 0, ch: 5 },
				{ line: 2, ch: 0 },
				1,
				[{ shift: 2, at: 0 }],
			),
			{
				start: { line: 0, ch: 5 },
				end: { line: 2, ch: 0 },
			},
		);
	});
});

describe('quoteTransforms: integrate (wrap)', () => {
	it('wraps single lines consistently including col 0 on existing > lines', () => {
		assert.deepEqual(transformIntegrateLine('hello', 0, false), {
			newLine: '> hello',
			newCursorCh: 2,
			blocked: false,
		});
		// Consistent shift on existing "> " line (legacy keepAtIndent exception removed)
		assert.deepEqual(transformIntegrateLine('> hello', 0, false), {
			newLine: '> > hello',
			newCursorCh: 2,
			blocked: false,
		});
		// Indented line: cursor inside indent stays put; cursor after indent shifts +2
		assert.deepEqual(transformIntegrateLine('\t> hello', 0, false), {
			newLine: '\t> > hello',
			newCursorCh: 0,
			blocked: false,
		});
		assert.deepEqual(transformIntegrateLine('\t> hello', 1, false), {
			newLine: '\t> > hello',
			newCursorCh: 3,
			blocked: false,
		});
		// Empty line wraps to "> "
		assert.deepEqual(transformIntegrateLine('', 0, false), {
			newLine: '> ',
			newCursorCh: 2,
			blocked: false,
		});
		// Protected line is blocked
		assert.deepEqual(transformIntegrateLine('secret', 3, true), {
			newLine: 'secret',
			newCursorCh: 3,
			blocked: true,
		});
	});

	it('wraps multiple consecutive blank lines between content and stops at protected lines', () => {
		assert.deepEqual(
			transformIntegrateSelection(['A', '', '', '', 'B'], [false, false, false, false, false]).newLines,
			['> A', '> ', '> ', '> ', '> B'],
		);
		assert.deepEqual(
			transformIntegrateSelection(['', 'A', '', 'B', ''], [false, false, false, false, false]).newLines,
			['', '> A', '> ', '> B', ''],
		);
		assert.deepEqual(
			transformIntegrateSelection(['A', '<!--ID:1-->', '', 'B'], [false, true, false, false]).newLines,
			['> A', '<!--ID:1-->', '', '> B'],
		);
		assert.deepEqual(
			transformIntegrateSelection(['A', '', '<!--ID:1-->', '', 'B'], [false, false, true, false, false])
				.newLines,
			['> A', '', '<!--ID:1-->', '', '> B'],
		);
	});

	it('anchors quote depth to the first unprotected content line indent', () => {
		// Indented callout block with internal blank line
		const indented = transformIntegrateSelection(
			['\t> [!note]', '\t> line 1', '', '\t> line 2'],
			[false, false, false, false],
		);
		assert.deepEqual(indented.newLines, ['\t> > [!note]', '\t> > line 1', '\t> ', '\t> > line 2']);
		assert.deepEqual(indented.edits, [
			{ shift: 2, at: 1 },
			{ shift: 2, at: 1 },
			{ shift: 3, at: 0 },
			{ shift: 2, at: 1 },
		]);

		// Outer list item at col 0 keeps nested indented callout under col 0 quote
		const outer = transformIntegrateSelection(
			['- Item 1', '\t> [!note]', '\t> body'],
			[false, false, false],
		);
		assert.deepEqual(outer.newLines, ['> - Item 1', '> \t> [!note]', '> \t> body']);

		// Less-indented line below an indented anchor falls back safely to col 0
		const mixed = transformIntegrateSelection(['\tA', 'B'], [false, false]);
		assert.deepEqual(mixed.newLines, ['\t> A', '> B']);
		assert.deepEqual(mixed.edits, [
			{ shift: 2, at: 1 },
			{ shift: 2, at: 0 },
		]);
	});
});

describe('quoteTransforms: unintegrate (unwrap)', () => {
	it('strips exactly one quote layer at the specified indent', () => {
		assert.deepEqual(stripOneQuoteLayerAt('> hello', ''), {
			line: 'hello',
			edit: { shift: -2, at: 0 },
		});
		assert.deepEqual(stripOneQuoteLayerAt('>hello', ''), {
			line: 'hello',
			edit: { shift: -1, at: 0 },
		});
		assert.deepEqual(stripOneQuoteLayerAt('> > nested', ''), {
			line: '> nested',
			edit: { shift: -2, at: 0 },
		});
		assert.deepEqual(stripOneQuoteLayerAt('\t> indented', '\t'), {
			line: '\tindented',
			edit: { shift: -2, at: 1 },
		});
		// Never strips a quote at a different indent depth
		assert.deepEqual(stripOneQuoteLayerAt('\t> nested', ''), {
			line: '\t> nested',
			edit: { shift: 0, at: 0 },
		});
		assert.deepEqual(stripOneQuoteLayerAt('> outer', '\t'), {
			line: '> outer',
			edit: { shift: 0, at: 0 },
		});
	});

	it('handles single-line unintegrate with protection and cursor clamping', () => {
		assert.deepEqual(transformUnintegrateLine('> hello', 5, false), {
			newLine: 'hello',
			newCursorCh: 3,
			blocked: false,
		});
		assert.deepEqual(transformUnintegrateLine('> hello', 1, false), {
			newLine: 'hello',
			newCursorCh: 0,
			blocked: false,
		});
		assert.deepEqual(transformUnintegrateLine('\t> hello', 0, false), {
			newLine: '\thello',
			newCursorCh: 0,
			blocked: false,
		});
		assert.deepEqual(transformUnintegrateLine('> secret', 2, true), {
			newLine: '> secret',
			newCursorCh: 2,
			blocked: true,
		});
	});

	it('unwraps selections at anchor indent without touching other nesting levels or protected lines', () => {
		assert.deepEqual(
			transformUnintegrateSelection(['> - Item', '> \t> [!note]', '\t> untouched']).newLines,
			['- Item', '\t> [!note]', '\t> untouched'],
		);
		assert.deepEqual(
			transformUnintegrateSelection(['\t> a', '\t> b', '> outer']).newLines,
			['\ta', '\tb', '> outer'],
		);
		assert.deepEqual(
			transformUnintegrateSelection(['> protected', '> normal'], [true, false]).newLines,
			['> protected', 'normal'],
		);
	});
});

describe('quoteTransforms: absolute indent and unindent', () => {
	it('indents non-empty lines (including quote-only lines) and skips completely empty lines', () => {
		const res = transformAbsoluteIndent(['> a', '', '> ', 'b'], true);
		assert.deepEqual(res.newLines, ['\t> a', '', '\t> ', '\tb']);
		assert.deepEqual(res.edits, [
			{ shift: 1, at: 0 },
			{ shift: 0, at: 0 },
			{ shift: 1, at: 0 },
			{ shift: 1, at: 0 },
		]);
	});

	it('unindents one tab or up to 4 leading spaces', () => {
		const res = transformAbsoluteIndent(
			['\t> a', '    > b', '     > c', '  > d', '> e', '\t'],
			false,
		);
		assert.deepEqual(res.newLines, ['> a', '> b', ' > c', '> d', '> e', '']);
		assert.deepEqual(res.edits, [
			{ shift: -1, at: 0 },
			{ shift: -4, at: 0 },
			{ shift: -4, at: 0 },
			{ shift: -2, at: 0 },
			{ shift: 0, at: 0 },
			{ shift: -1, at: 0 },
		]);
	});

	it('respects protectedMask during both indent and unindent', () => {
		assert.deepEqual(
			transformAbsoluteIndent(['<!--ID:1-->', '> a'], true, [true, false]).newLines,
			['<!--ID:1-->', '\t> a'],
		);
		assert.deepEqual(
			transformAbsoluteIndent(['\t<!--ID:1-->', '\t> a'], false, [true, false]).newLines,
			['\t<!--ID:1-->', '> a'],
		);
	});
});
