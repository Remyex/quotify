import { Editor, Notice } from 'obsidian';
import { computeProtectedMaskForRange, DocumentLineReader } from './protection';
import {
	orderSelection,
	shiftSelection,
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

		editor.setLine(pos.line, result.newLine);
		editor.setCursor({ line: pos.line, ch: result.newCursorCh });
		return;
	}

	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const lines = editor.getSelection().split('\n');
	const protectedMask = computeProtectedMaskForRange(reader, start.line, lines.length, settings);
	const result = transformIntegrateSelection(lines, start.ch, protectedMask);

	editor.replaceSelection(result.newLines.join('\n'));
	const shifted = shiftSelection(start, end, result.firstLineShift, result.lastLineShift);
	restoreSelection(editor, shifted.start, shifted.end, isReversed);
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

		editor.setLine(pos.line, result.newLine);
		editor.setCursor({ line: pos.line, ch: result.newCursorCh });
		return;
	}

	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const lines = editor.getSelection().split('\n');
	const protectedMask = settings.protectOnUnintegrate
		? computeProtectedMaskForRange(reader, start.line, lines.length, settings)
		: undefined;
	const result = transformUnintegrateSelection(lines, start.ch, protectedMask);

	editor.replaceSelection(result.newLines.join('\n'));
	const shifted = shiftSelection(start, end, result.firstLineShift, result.lastLineShift);
	restoreSelection(editor, shifted.start, shifted.end, isReversed);
}

export function absoluteIndentEditor(
	editor: Editor,
	indent: boolean,
	settings: QuotifySettings,
): void {
	const reader = createEditorReader(editor);
	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const startLine = start.line;
	const endLine = end.line > startLine && end.ch === 0 ? end.line - 1 : end.line;
	const count = endLine - startLine + 1;

	const protectedMask = settings.protectOnIndent
		? computeProtectedMaskForRange(reader, startLine, count, settings)
		: undefined;

	if (!editor.somethingSelected() && protectedMask?.[0]) {
		new Notice(
			indent
				? 'This line is protected and cannot be indented.'
				: 'This line is protected and cannot be unindented.',
		);
		return;
	}

	const lines: string[] = [];
	for (let i = startLine; i <= endLine; i++) {
		lines.push(reader.getLine(i));
	}

	const { newLines, shifts } = transformAbsoluteIndent(lines, indent, protectedMask);
	const startShift = shifts[0] ?? 0;
	const endLineIdx = end.line - startLine;
	const endShift = endLineIdx >= 0 && endLineIdx < shifts.length ? (shifts[endLineIdx] ?? 0) : 0;

	const lastLineLength = reader.getLine(endLine).length;
	editor.replaceRange(
		newLines.join('\n'),
		{ line: startLine, ch: 0 },
		{ line: endLine, ch: lastLineLength },
	);

	const newStart = { line: start.line, ch: Math.max(0, start.ch + startShift) };
	const newEnd = { line: end.line, ch: Math.max(0, end.ch + endShift) };
	restoreSelection(editor, newStart, newEnd, isReversed);
}
