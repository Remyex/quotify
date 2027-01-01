import { Editor, Notice } from 'obsidian';
import { computeProtectedMaskForRange, DocumentLineReader } from './protection';
import {
	applyLineShiftsToSelection,
	BlockTransformResult,
	orderSelection,
	resolveTargetLineRange,
	transformAbsoluteIndent,
	transformIntegrateLine,
	transformIntegrateSelection,
	transformUnintegrateLine,
	transformUnintegrateSelection,
} from './quoteTransforms';
import { EditorPos, QuotifySettings } from './types';

function restoreSelection(
	editor: Editor,
	start: EditorPos,
	end: EditorPos,
	isReversed: boolean,
): void {
	if (isReversed) {
		editor.setSelection(end, start);
	} else {
		editor.setSelection(start, end);
	}
}

function createEditorReader(editor: Editor): DocumentLineReader {
	return {
		lineCount: editor.lineCount(),
		getLine: (line: number): string => editor.getLine(line) ?? '',
	};
}

function getOrderedEditorSelection(editor: Editor) {
	return orderSelection(editor.getCursor('anchor'), editor.getCursor('head'));
}

function readRangeLines(reader: DocumentLineReader, startLine: number, endLine: number): string[] {
	const lines: string[] = [];
	for (let i = startLine; i <= endLine; i++) {
		lines.push(reader.getLine(i));
	}
	return lines;
}

function applyBlockTransform(
	editor: Editor,
	reader: DocumentLineReader,
	start: EditorPos,
	end: EditorPos,
	isReversed: boolean,
	startLine: number,
	endLine: number,
	originalLines: readonly string[],
	result: BlockTransformResult,
): void {
	const hasChanges = result.newLines.some((line, idx) => line !== originalLines[idx]);
	if (!hasChanges) {
		return;
	}

	const lastLineLength = reader.getLine(endLine).length;
	editor.replaceRange(
		result.newLines.join('\n'),
		{ line: startLine, ch: 0 },
		{ line: endLine, ch: lastLineLength },
	);

	const shifted = applyLineShiftsToSelection(start, end, startLine, result.shifts);
	restoreSelection(editor, shifted.start, shifted.end, isReversed);
}

export function integrateEditor(editor: Editor, settings: QuotifySettings): void {
	const reader = createEditorReader(editor);

	if (!editor.somethingSelected()) {
		const pos = editor.getCursor();
		const lineText = reader.getLine(pos.line);
		const isProtected = computeProtectedMaskForRange(reader, pos.line, 1, settings)[0] ?? false;

		const result = transformIntegrateLine(lineText, pos.ch, isProtected);
		if (result.blocked) {
			new Notice('This line is protected and cannot be wrapped.');
			return;
		}
		if (result.newLine === lineText) {
			return;
		}

		editor.setLine(pos.line, result.newLine);
		editor.setCursor({ line: pos.line, ch: result.newCursorCh });
		return;
	}

	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const { startLine, endLine } = resolveTargetLineRange(
		start,
		end,
		(line) => reader.getLine(line).length,
	);
	const lines = readRangeLines(reader, startLine, endLine);
	const protectedMask = computeProtectedMaskForRange(reader, startLine, lines.length, settings);
	const result = transformIntegrateSelection(lines, protectedMask);

	applyBlockTransform(editor, reader, start, end, isReversed, startLine, endLine, lines, result);
}

export function unintegrateEditor(editor: Editor, settings: QuotifySettings): void {
	const reader = createEditorReader(editor);

	if (!editor.somethingSelected()) {
		const pos = editor.getCursor();
		const lineText = reader.getLine(pos.line);
		const isProtected = settings.protectOnUnintegrate
			? (computeProtectedMaskForRange(reader, pos.line, 1, settings)[0] ?? false)
			: false;
		const result = transformUnintegrateLine(lineText, pos.ch, isProtected);
		if (result.blocked) {
			new Notice('This line is protected and cannot be unwrapped.');
			return;
		}
		if (result.newLine === lineText) {
			return;
		}

		editor.setLine(pos.line, result.newLine);
		editor.setCursor({ line: pos.line, ch: result.newCursorCh });
		return;
	}

	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const { startLine, endLine } = resolveTargetLineRange(
		start,
		end,
		(line) => reader.getLine(line).length,
	);
	const lines = readRangeLines(reader, startLine, endLine);
	const protectedMask = settings.protectOnUnintegrate
		? computeProtectedMaskForRange(reader, startLine, lines.length, settings)
		: undefined;
	const result = transformUnintegrateSelection(lines, protectedMask);

	applyBlockTransform(editor, reader, start, end, isReversed, startLine, endLine, lines, result);
}

export function absoluteIndentEditor(
	editor: Editor,
	indent: boolean,
	settings: QuotifySettings,
): void {
	const reader = createEditorReader(editor);
	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const { startLine, endLine } = resolveTargetLineRange(
		start,
		end,
		(line) => reader.getLine(line).length,
	);
	const lines = readRangeLines(reader, startLine, endLine);
	const protectedMask = settings.protectOnIndent
		? computeProtectedMaskForRange(reader, startLine, lines.length, settings)
		: undefined;

	if (!editor.somethingSelected() && protectedMask?.[0]) {
		new Notice(
			indent
				? 'This line is protected and cannot be indented.'
				: 'This line is protected and cannot be unindented.',
		);
		return;
	}

	const result = transformAbsoluteIndent(lines, indent, protectedMask);
	applyBlockTransform(editor, reader, start, end, isReversed, startLine, endLine, lines, result);
}
