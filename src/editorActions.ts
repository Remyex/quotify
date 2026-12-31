import { Editor, Notice } from 'obsidian';
import {
	computeProtectedMask,
	isInsideOpenMd5Block,
	MAX_MD5_LOOKBACK,
} from './protection';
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

function getLinesBefore(editor: Editor, lineNo: number): string[] {
	const fromLine = Math.max(0, lineNo - MAX_MD5_LOOKBACK);
	const linesBefore: string[] = [];
	for (let i = fromLine; i < lineNo; i++) {
		linesBefore.push(editor.getLine(i) ?? '');
	}
	return linesBefore;
}

function getOrderedEditorSelection(editor: Editor) {
	return orderSelection(editor.getCursor('anchor'), editor.getCursor('head'));
}

export function integrateEditor(editor: Editor, settings: QuotifySettings): void {
	if (!editor.somethingSelected()) {
		const pos = editor.getCursor();
		const lineText = editor.getLine(pos.line) ?? '';
		const startedInMd5Block = isInsideOpenMd5Block(getLinesBefore(editor, pos.line));
		const isProtected = computeProtectedMask([lineText], settings, startedInMd5Block)[0] ?? false;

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
	const startedInMd5Block = isInsideOpenMd5Block(getLinesBefore(editor, start.line));
	const protectedMask = computeProtectedMask(lines, settings, startedInMd5Block);
	const result = transformIntegrateSelection(lines, start.ch, protectedMask);

	editor.replaceSelection(result.newLines.join('\n'));
	const shifted = shiftSelection(start, end, result.firstLineShift, result.lastLineShift);
	restoreSelection(editor, shifted.start, shifted.end, isReversed);
}

export function unintegrateEditor(editor: Editor): void {
	if (!editor.somethingSelected()) {
		const pos = editor.getCursor();
		const lineText = editor.getLine(pos.line) ?? '';
		const result = transformUnintegrateLine(lineText, pos.ch);

		editor.setLine(pos.line, result.newLine);
		editor.setCursor({ line: pos.line, ch: result.newCursorCh });
		return;
	}

	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const lines = editor.getSelection().split('\n');
	const result = transformUnintegrateSelection(lines, start.ch);

	editor.replaceSelection(result.newLines.join('\n'));
	const shifted = shiftSelection(start, end, result.firstLineShift, result.lastLineShift);
	restoreSelection(editor, shifted.start, shifted.end, isReversed);
}

export function absoluteIndentEditor(editor: Editor, indent: boolean): void {
	const { start, end, isReversed } = getOrderedEditorSelection(editor);
	const startLine = start.line;
	const endLine = end.line > startLine && end.ch === 0 ? end.line - 1 : end.line;

	const lines: string[] = [];
	for (let i = startLine; i <= endLine; i++) {
		lines.push(editor.getLine(i) ?? '');
	}

	const { newLines, shifts } = transformAbsoluteIndent(lines, indent);
	const startShift = shifts[0] ?? 0;
	const endLineIdx = end.line - startLine;
	const endShift = endLineIdx >= 0 && endLineIdx < shifts.length ? (shifts[endLineIdx] ?? 0) : 0;

	const lastLineLength = (editor.getLine(endLine) ?? '').length;
	editor.replaceRange(
		newLines.join('\n'),
		{ line: startLine, ch: 0 },
		{ line: endLine, ch: lastLineLength },
	);

	const newStart = { line: start.line, ch: Math.max(0, start.ch + startShift) };
	const newEnd = { line: end.line, ch: Math.max(0, end.ch + endShift) };
	restoreSelection(editor, newStart, newEnd, isReversed);
}
