import { Editor, EditorSelectionOrCaret, Notice } from 'obsidian';
import { computeProtectedMaskForRange, DocumentLineReader } from './protection';
import {
	applyLineEditsToSelection,
	BlockTransformResult,
	getLeadingIndent,
	LineEdit,
	orderSelection,
	resolveTargetLineRange,
	transformAbsoluteIndent,
	transformIntegrateLine,
	transformIntegrateSelection,
	transformUnintegrateSelection,
} from './quoteTransforms';
import { OrderedSelection, QuotifySettings } from './types';

interface IndexedSelection {
	index: number;
	ordered: OrderedSelection;
	startLine: number;
	endLine: number;
}

interface SelectionGroup {
	startLine: number;
	endLine: number;
	items: IndexedSelection[];
}

interface ProtectionMessages {
	single: string;
	multi: string;
}

function createEditorReader(editor: Editor): DocumentLineReader {
	return {
		lineCount: editor.lineCount(),
		getLine: (line: number): string => editor.getLine(line) ?? '',
	};
}

function readRangeLines(reader: DocumentLineReader, startLine: number, endLine: number): string[] {
	const lines: string[] = [];
	for (let i = startLine; i <= endLine; i++) {
		lines.push(reader.getLine(i));
	}
	return lines;
}

function isAllProtected(mask: readonly boolean[] | undefined): boolean {
	return Boolean(mask && mask.length > 0 && mask.every(Boolean));
}

function isCollapsedSelection(ordered: OrderedSelection): boolean {
	return ordered.start.line === ordered.end.line && ordered.start.ch === ordered.end.ch;
}

function buildSelectionGroups(
	reader: DocumentLineReader,
	selections: readonly EditorSelectionOrCaret[],
): { indexed: IndexedSelection[]; groups: SelectionGroup[] } {
	const getLineLength = (line: number): number => reader.getLine(line).length;
	const indexed: IndexedSelection[] = selections.map((sel, index) => {
		const anchor = sel.anchor;
		const head = sel.head ?? sel.anchor;
		const ordered = orderSelection(anchor, head);
		const range = isCollapsedSelection(ordered)
			? { startLine: ordered.start.line, endLine: ordered.start.line }
			: resolveTargetLineRange(ordered.start, ordered.end, getLineLength);
		return {
			index,
			ordered,
			startLine: range.startLine,
			endLine: range.endLine,
		};
	});

	const sorted = indexed.slice().sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
	const groups: SelectionGroup[] = [];
	for (const item of sorted) {
		const last = groups[groups.length - 1];
		if (last && item.startLine <= last.endLine) {
			last.endLine = Math.max(last.endLine, item.endLine);
			last.items.push(item);
		} else {
			groups.push({
				startLine: item.startLine,
				endLine: item.endLine,
				items: [item],
			});
		}
	}

	return { indexed, groups };
}

function runMultiCursorTransform(
	editor: Editor,
	settings: QuotifySettings,
	useProtection: boolean,
	messages: ProtectionMessages,
	transformGroup: (
		lines: readonly string[],
		protectedMask: readonly boolean[] | undefined,
	) => BlockTransformResult,
): void {
	const rawSelections = editor.listSelections();
	if (rawSelections.length === 0) {
		return;
	}

	const reader = createEditorReader(editor);
	const { indexed, groups } = buildSelectionGroups(reader, rawSelections);

	interface PlannedGroup {
		group: SelectionGroup;
		originalLines: string[];
		result: BlockTransformResult;
		hasChanges: boolean;
	}

	const planned: PlannedGroup[] = [];
	let blockedGroupCount = 0;

	for (const group of groups) {
		const originalLines = readRangeLines(reader, group.startLine, group.endLine);
		const protectedMask = useProtection
			? computeProtectedMaskForRange(reader, group.startLine, originalLines.length, settings)
			: undefined;

		if (isAllProtected(protectedMask)) {
			blockedGroupCount++;
			continue;
		}

		const result = transformGroup(originalLines, protectedMask);
		const hasChanges = result.newLines.some((line, idx) => line !== originalLines[idx]);
		planned.push({ group, originalLines, result, hasChanges });
	}

	if (blockedGroupCount === groups.length) {
		const first = indexed[0];
		const isSingleCursor = indexed.length === 1 && first !== undefined && isCollapsedSelection(first.ordered);
		new Notice(isSingleCursor ? messages.single : messages.multi);
		return;
	}

	const anyChanges = planned.some((item) => item.hasChanges);
	if (!anyChanges) {
		return;
	}

	const updatedSelections: EditorSelectionOrCaret[] = new Array<EditorSelectionOrCaret>(indexed.length);
	for (const item of indexed) {
		updatedSelections[item.index] = item.ordered.isReversed
			? { anchor: item.ordered.end, head: item.ordered.start }
			: { anchor: item.ordered.start, head: item.ordered.end };
	}

	// Apply replacements bottom-to-top to keep earlier line indices valid.
	for (let i = planned.length - 1; i >= 0; i--) {
		const entry = planned[i];
		if (!entry) {
			continue;
		}
		if (entry.hasChanges) {
			const lastLineLength = reader.getLine(entry.group.endLine).length;
			editor.replaceRange(
				entry.result.newLines.join('\n'),
				{ line: entry.group.startLine, ch: 0 },
				{ line: entry.group.endLine, ch: lastLineLength },
			);
		}
		for (const item of entry.group.items) {
			const shifted = applyLineEditsToSelection(
				item.ordered.start,
				item.ordered.end,
				entry.group.startLine,
				entry.result.edits,
			);
			updatedSelections[item.index] = item.ordered.isReversed
				? { anchor: shifted.end, head: shifted.start }
				: { anchor: shifted.start, head: shifted.end };
		}
	}

	editor.setSelections(updatedSelections);
}

export function integrateEditor(editor: Editor, settings: QuotifySettings): void {
	runMultiCursorTransform(
		editor,
		settings,
		true,
		{
			single: 'This line is protected and cannot be wrapped.',
			multi: 'All selected lines are protected and cannot be wrapped.',
		},
		(lines, protectedMask) => {
			if (lines.length === 1) {
				const line = lines[0] ?? '';
				const isProtected = protectedMask?.[0] ?? false;
				const indent = getLeadingIndent(line);
				const single = transformIntegrateLine(line, indent.length, isProtected);
				const edit: LineEdit = single.blocked ? { shift: 0, at: 0 } : { shift: 2, at: indent.length };
				return { newLines: [single.newLine], edits: [edit] };
			}
			return transformIntegrateSelection(lines, protectedMask ?? []);
		},
	);
}

export function unintegrateEditor(editor: Editor, settings: QuotifySettings): void {
	runMultiCursorTransform(
		editor,
		settings,
		settings.protectOnUnintegrate,
		{
			single: 'This line is protected and cannot be unwrapped.',
			multi: 'All selected lines are protected and cannot be unwrapped.',
		},
		(lines, protectedMask) => transformUnintegrateSelection(lines, protectedMask),
	);
}

export function absoluteIndentEditor(
	editor: Editor,
	indent: boolean,
	settings: QuotifySettings,
): void {
	runMultiCursorTransform(
		editor,
		settings,
		settings.protectOnIndent,
		{
			single: indent
				? 'This line is protected and cannot be indented.'
				: 'This line is protected and cannot be unindented.',
			multi: indent
				? 'All selected lines are protected and cannot be indented.'
				: 'All selected lines are protected and cannot be unindented.',
		},
		(lines, protectedMask) => transformAbsoluteIndent(lines, indent, protectedMask),
	);
}
