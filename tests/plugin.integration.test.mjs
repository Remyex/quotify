import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCompiledPluginHarness, createMockEditor } from './helpers.mjs';

describe('compiled main.js: lifecycle and settings sanitization', () => {
	it('registers all 4 commands and starts with completely empty default settings', async () => {
		const harness = await createCompiledPluginHarness({ initialData: null });
		assert.deepEqual(
			[...harness.commands.keys()].sort(),
			['indent-block', 'integrate', 'unindent-block', 'unintegrate'],
		);
		assert.equal(harness.settingTabs.length, 1);
		assert.deepEqual(harness.plugin.pluginSettings, {
			protectFrontmatter: false,
			protectOnUnintegrate: false,
			protectOnIndent: false,
			rules: [],
		});
		harness.plugin.onunload();
	});

	it('sanitizes malformed, legacy, and prototype-polluting persisted data safely', async () => {
		const hostilePayload = JSON.parse(
			'{"__proto__":{"polluted":true},"ankiIdPrefix":"<!--ID:","protectFrontmatter":"yes","protectOnIndent":true,"rules":[null,123,{"kind":"unknown","pattern":"x"},{"kind":"prefix","pattern":42},{"kind":"block","pattern":"<!--","endPattern":"-->","exactEndLine":true},{"kind":"prefix","pattern":"<!--ID:","id":"  "}]}',
		);

		const harness = await createCompiledPluginHarness({ initialData: hostilePayload });
		const s = harness.plugin.pluginSettings;

		assert.equal(({}).polluted, undefined);
		assert.equal(s.protectFrontmatter, false);
		assert.equal(s.protectOnUnintegrate, false);
		assert.equal(s.protectOnIndent, true);
		assert.equal(s.rules.length, 2);

		assert.equal(s.rules[0].kind, 'block');
		assert.equal(s.rules[0].endPattern, '-->');
		assert.equal(s.rules[0].exactEndLine, true);
		assert.equal(s.rules[0].enabled, true);
		assert.equal(s.rules[0].caseSensitive, false);
		assert.ok(s.rules[0].id.length > 0);

		assert.equal(s.rules[1].kind, 'prefix');
		assert.equal(s.rules[1].pattern, '<!--ID:');
		assert.ok(s.rules[1].id.trim().length > 0);

		// Mutating one plugin instance must not leak into a fresh default instance
		s.rules.push({
			id: 'extra',
			name: 'Extra',
			enabled: true,
			kind: 'exact',
			pattern: 'X',
			caseSensitive: false,
		});
		const fresh = await createCompiledPluginHarness({ initialData: [] });
		assert.equal(fresh.plugin.pluginSettings.rules.length, 0);

		harness.plugin.onunload();
		fresh.plugin.onunload();
	});

	it('coalesces debounced saves, serializes overlapping flushes, and flushes on onunload', async () => {
		let releaseFirstSave;
		let callCount = 0;
		const snapshots = [];

		const harness = await createCompiledPluginHarness({
			saveData: async (snapshot) => {
				callCount++;
				snapshots.push(snapshot);
				if (callCount === 1) {
					await new Promise((resolve) => {
						releaseFirstSave = resolve;
					});
				}
			},
		});

		// Rapid burst coalesces into a single save
		harness.plugin.pluginSettings.protectFrontmatter = true;
		harness.plugin.scheduleSaveSettings();
		harness.plugin.pluginSettings.protectOnIndent = true;
		harness.plugin.scheduleSaveSettings();

		const firstFlush = harness.plugin.flushSaveSettings();
		assert.equal(callCount, 1);

		// Mutation during an in-flight save queues exactly one follow-up write
		harness.plugin.pluginSettings.protectOnUnintegrate = true;
		harness.plugin.scheduleSaveSettings();
		const secondFlush = harness.plugin.flushSaveSettings();

		releaseFirstSave();
		await Promise.all([firstFlush, secondFlush]);

		assert.equal(callCount, 2);
		assert.equal(snapshots[0].protectFrontmatter, true);
		assert.equal(snapshots[0].protectOnUnintegrate, false);
		assert.equal(snapshots[1].protectOnUnintegrate, true);

		// Snapshot isolation: later mutations must not mutate earlier saved snapshots
		harness.plugin.pluginSettings.rules.push({
			id: 'iso',
			name: 'Iso',
			enabled: true,
			kind: 'prefix',
			pattern: 'A',
			caseSensitive: false,
		});
		assert.equal(snapshots[1].rules.length, 0);

		// onunload flushes a pending debounced save cleanly
		harness.plugin.scheduleSaveSettings();
		harness.plugin.onunload();
		await new Promise((resolve) => setTimeout(resolve, 15));
		assert.equal(callCount, 3);
		assert.equal(snapshots[2].rules.length, 1);
	});
});

describe('compiled main.js: end-to-end editor commands and regressions', () => {
	it('passes the full 6-step nested callout + Md5 + source-link workflow', async () => {
		const harness = await createCompiledPluginHarness({
			initialData: {
				protectFrontmatter: false,
				protectOnUnintegrate: false,
				protectOnIndent: false,
				rules: [
					{
						id: 'md5',
						name: 'Md5 block',
						enabled: true,
						kind: 'block',
						pattern: '<!--START Md5:',
						endPattern: '-->',
						exactEndLine: true,
						caseSensitive: true,
					},
					{
						id: 'link',
						name: 'Source link',
						enabled: true,
						kind: 'regex',
						pattern: '^%%\\s*\\[.*?]\\(.*?\\)\\s*%%$',
						caseSensitive: false,
					},
				],
			},
		});

		const initial = [
			'<!--START Md5: 24h234jh2',
			'DocTitle: Lineare Algebra --> Teil 2',
			'-->',
			'%% [Link](marginnote4app://note/ABC) %%',
			'> [!theorem|I.1]+ Hauptsatz',
			'> - Punkt 1',
			'> \t> [!proof] Dowód',
			'> \t> Krok 1',
			'> \t> ',
			'> \t> Krok 2',
			'> - Punkt 2',
		].join('\n');

		const ed = createMockEditor(initial, [{ anchor: { line: 4, ch: 0 }, head: { line: 10, ch: 11 } }]);

		// 1. Remove outer layer from lines 4..10
		harness.runCommand('unintegrate', ed);
		assert.equal(ed.getLine(4), '[!theorem|I.1]+ Hauptsatz');
		assert.equal(ed.getLine(6), '\t> [!proof] Dowód');

		// 2. Add quote layer on indented proof lines 6..9 (anchor indent = \t)
		ed.setSelections([{ anchor: { line: 6, ch: 0 }, head: { line: 9, ch: ed.getLine(9).length } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getLine(6), '\t> > [!proof] Dowód');
		assert.equal(ed.getLine(9), '\t> > Krok 2');

		// 3. Double-tap Add on preserved selection (regression #1)
		harness.runCommand('integrate', ed);
		assert.equal(ed.getLine(6), '\t> > > [!proof] Dowód');
		assert.equal(ed.getLine(9), '\t> > > Krok 2');

		// 4. Remove starting from unquoted "- Punkt 1" (col 0) is a no-op (regression #6 & #7)
		const writesBefore = ed.getWrites();
		ed.setSelections([{ anchor: { line: 5, ch: 0 }, head: { line: 10, ch: ed.getLine(10).length } }]);
		harness.runCommand('unintegrate', ed);
		assert.equal(ed.getWrites(), writesBefore);
		assert.equal(ed.getLine(6), '\t> > > [!proof] Dowód');

		// 5. Indent block (absolute) on lines 6..9
		ed.setSelections([{ anchor: { line: 6, ch: 0 }, head: { line: 9, ch: ed.getLine(9).length } }]);
		harness.runCommand('indent-block', ed);
		assert.equal(ed.getLine(6), '\t\t> > > [!proof] Dowód');

		// 6. Add on ENTIRE document (0..10): Md5 (with inline arrow!) + Link stay untouched
		ed.setSelections([{ anchor: { line: 0, ch: 0 }, head: { line: 10, ch: ed.getLine(10).length } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getLine(0), '<!--START Md5: 24h234jh2');
		assert.equal(ed.getLine(1), 'DocTitle: Lineare Algebra --> Teil 2');
		assert.equal(ed.getLine(2), '-->');
		assert.equal(ed.getLine(3), '%% [Link](marginnote4app://note/ABC) %%');
		assert.equal(ed.getLine(4), '> [!theorem|I.1]+ Hauptsatz');
		assert.equal(ed.getLine(6), '> \t\t> > > [!proof] Dowód');

		harness.plugin.onunload();
	});

	it('handles partial selections, symmetric boundaries, reversed direction, and no-op Undo guard', async () => {
		const harness = await createCompiledPluginHarness();

		// Mid-line single word wraps whole line and shifts selection
		let ed = createMockEditor('Ala ma kota i psa', [{ anchor: { line: 0, ch: 7 }, head: { line: 0, ch: 11 } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> Ala ma kota i psa');
		assert.deepEqual(ed.getSelections(), [{ anchor: { line: 0, ch: 9 }, head: { line: 0, ch: 13 } }]);

		// Reversed (bottom-to-top) selection direction is preserved across wrap & unwrap
		ed = createMockEditor('One\nTwo', [{ anchor: { line: 1, ch: 3 }, head: { line: 0, ch: 0 } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> One\n> Two');
		assert.deepEqual(ed.getSelections(), [{ anchor: { line: 1, ch: 5 }, head: { line: 0, ch: 2 } }]);
		harness.runCommand('unintegrate', ed);
		assert.equal(ed.getText(), 'One\nTwo');
		assert.deepEqual(ed.getSelections(), [{ anchor: { line: 1, ch: 3 }, head: { line: 0, ch: 0 } }]);

		// Both symmetric boundaries excluded (start at end of line 0, end at col 0 of line 2)
		ed = createMockEditor('First\nMiddle\nLast', [{ anchor: { line: 0, ch: 5 }, head: { line: 2, ch: 0 } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), 'First\n> Middle\nLast');
		assert.deepEqual(ed.getSelections(), [{ anchor: { line: 0, ch: 5 }, head: { line: 2, ch: 0 } }]);

		// No-op commands perform zero writes
		ed = createMockEditor('plain\ntext', [{ anchor: { line: 0, ch: 0 }, head: { line: 1, ch: 4 } }]);
		harness.runCommand('unintegrate', ed);
		harness.runCommand('unindent-block', ed);
		assert.equal(ed.getWrites(), 0);

		harness.plugin.onunload();
	});

	it('handles multi-cursor editing, range merging, and protection notices accurately', async () => {
		const harness = await createCompiledPluginHarness({
			initialData: {
				protectFrontmatter: true,
				protectOnUnintegrate: true,
				protectOnIndent: true,
				rules: [
					{
						id: 'skip',
						name: 'Skip',
						enabled: true,
						kind: 'prefix',
						pattern: 'SKIP',
						caseSensitive: true,
					},
				],
			},
		});

		// 3 independent cursors on lines 0, 2, 4
		let ed = createMockEditor('a\nkeep\nb\nkeep\nc', [
			{ anchor: { line: 0, ch: 0 } },
			{ anchor: { line: 2, ch: 1 } },
			{ anchor: { line: 4, ch: 1 } },
		]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> a\nkeep\n> b\nkeep\n> c');
		assert.deepEqual(ed.getSelections(), [
			{ anchor: { line: 0, ch: 2 }, head: { line: 0, ch: 2 } },
			{ anchor: { line: 2, ch: 3 }, head: { line: 2, ch: 3 } },
			{ anchor: { line: 4, ch: 3 }, head: { line: 4, ch: 3 } },
		]);

		// 2 cursors on the SAME line wrap ONCE and shift both cursors
		ed = createMockEditor('hello world', [
			{ anchor: { line: 0, ch: 1 } },
			{ anchor: { line: 0, ch: 7 } },
		]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> hello world');
		assert.equal(ed.getWrites(), 1);
		assert.deepEqual(ed.getSelections(), [
			{ anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } },
			{ anchor: { line: 0, ch: 9 }, head: { line: 0, ch: 9 } },
		]);

		// Overlapping multi-line selections merge cleanly into a single write
		ed = createMockEditor('l0\nl1\nl2\nl3', [
			{ anchor: { line: 0, ch: 0 }, head: { line: 2, ch: 2 } },
			{ anchor: { line: 2, ch: 0 }, head: { line: 3, ch: 2 } },
		]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> l0\n> l1\n> l2\n> l3');
		assert.equal(ed.getWrites(), 1);

		// Adjacent cursors at different indent depths remain independent
		ed = createMockEditor('\t> nested\n> root', [
			{ anchor: { line: 0, ch: 5 } },
			{ anchor: { line: 1, ch: 4 } },
		]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '\t> > nested\n> > root');

		// Single blank line cursor wraps to "> "
		ed = createMockEditor('', [{ anchor: { line: 0, ch: 0 } }]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '> ');
		assert.deepEqual(ed.getSelections(), [{ anchor: { line: 0, ch: 2 }, head: { line: 0, ch: 2 } }]);

		// Mixed protected + unprotected cursors: silently skips protected, wraps unprotected
		harness.notices.length = 0;
		ed = createMockEditor('---\ntags: x\n---\nSKIP me\nwrap me', [
			{ anchor: { line: 1, ch: 0 } },
			{ anchor: { line: 3, ch: 2 } },
			{ anchor: { line: 4, ch: 2 } },
		]);
		harness.runCommand('integrate', ed);
		assert.equal(ed.getText(), '---\ntags: x\n---\nSKIP me\n> wrap me');
		assert.equal(harness.notices.length, 0);

		// Singular vs plural notices across all 4 commands when everything is protected
		harness.notices.length = 0;
		const singleProt = createMockEditor('SKIP 1', [{ anchor: { line: 0, ch: 0 } }]);
		harness.runCommand('integrate', singleProt);
		harness.runCommand('unintegrate', singleProt);
		harness.runCommand('indent-block', singleProt);
		harness.runCommand('unindent-block', singleProt);
		assert.equal(singleProt.getWrites(), 0);
		assert.deepEqual(harness.notices, [
			'This line is protected and cannot be wrapped.',
			'This line is protected and cannot be unwrapped.',
			'This line is protected and cannot be indented.',
			'This line is protected and cannot be unindented.',
		]);

		harness.notices.length = 0;
		const multiProt = createMockEditor('SKIP 1\nSKIP 2', [
			{ anchor: { line: 0, ch: 0 } },
			{ anchor: { line: 1, ch: 0 } },
		]);
		harness.runCommand('integrate', multiProt);
		harness.runCommand('unintegrate', multiProt);
		harness.runCommand('indent-block', multiProt);
		harness.runCommand('unindent-block', multiProt);
		assert.equal(multiProt.getWrites(), 0);
		assert.deepEqual(harness.notices, [
			'All selected lines are protected and cannot be wrapped.',
			'All selected lines are protected and cannot be unwrapped.',
			'All selected lines are protected and cannot be indented.',
			'All selected lines are protected and cannot be unindented.',
		]);

		harness.plugin.onunload();
	});
});
