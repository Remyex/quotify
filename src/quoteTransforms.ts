import { EditorPos, OrderedSelection } from './types';

export interface LineEdit {
	shift: number;
	at: number;
}

export interface LineTransformResult {
	newLine: string;
	newCursorCh: number;
	blocked?: boolean;
}

export interface BlockTransformResult {
	newLines: string[];
	edits: LineEdit[];
}

const LEADING_INDENT_RE = /^[ \t]*/;
const NO_EDIT: LineEdit = { shift: 0, at: 0 };

/**
 * Extracts leading spaces and tabs from a line.
 */
export function getLeadingIndent(line: string): string {
	return line.match(LEADING_INDENT_RE)?.[0] ?? '';
}

/**
 * Returns the leading indent of the first non-protected, non-blank line in `lines`.
 */
export function resolveAnchorIndent(
	lines: readonly string[],
	protectedMask?: readonly boolean[],
): string {
	for (let i = 0; i < lines.length; i++) {
		if (protectedMask?.[i]) {
			continue;
		}
		const line = lines[i] ?? '';
		if (line.trim() !== '') {
			return getLeadingIndent(line);
		}
	}
	return '';
}

/**
 * Orders two cursor positions so `start <= end`, recording whether the selection
 * was dragged backward (`head` before `anchor`).
 */
export function orderSelection(anchor: EditorPos, head: EditorPos): OrderedSelection {
	if (head.line < anchor.line || (head.line === anchor.line && head.ch < anchor.ch)) {
		return { start: head, end: anchor, isReversed: true };
	}
	return { start: anchor, end: head, isReversed: false };
}

/**
 * Resolves the inclusive full-line range covered by an ordered selection.
 * Excludes the last line when selection ends at column 0 and the first line
 * when selection starts after the last character of a non-empty line.
 */
export function resolveTargetLineRange(
	start: EditorPos,
	end: EditorPos,
	getLineLength: (line: number) => number,
): { startLine: number; endLine: number } {
	let startLine = start.line;
	let endLine = end.line;

	if (endLine > startLine && end.ch === 0) {
		endLine--;
	}
	if (endLine > startLine) {
		const startLineLength = getLineLength(startLine);
		if (startLineLength > 0 && start.ch === startLineLength) {
			startLine++;
		}
	}

	return { startLine, endLine };
}

function applyEditToColumn(ch: number, edit: LineEdit): number {
	if (edit.shift === 0) {
		return ch;
	}
	if (edit.shift > 0) {
		return ch >= edit.at ? ch + edit.shift : ch;
	}
	// Removal starting at edit.at: clamp cursors inside removed prefix to edit.at
	if (ch <= edit.at) {
		return ch;
	}
	return Math.max(edit.at, ch + edit.shift);
}

/**
 * Applies per-line character edits back onto ordered selection endpoints,
 * leaving excluded boundary lines unchanged and clamping to column 0.
 */
export function applyLineEditsToSelection(
	start: EditorPos,
	end: EditorPos,
	startLine: number,
	edits: readonly LineEdit[],
): { start: EditorPos; end: EditorPos } {
	const startIdx = start.line - startLine;
	const endIdx = end.line - startLine;
	const startEdit = startIdx >= 0 && startIdx < edits.length ? (edits[startIdx] ?? NO_EDIT) : NO_EDIT;
	const endEdit = endIdx >= 0 && endIdx < edits.length ? (edits[endIdx] ?? NO_EDIT) : NO_EDIT;
	return {
		start: {
			line: start.line,
			ch: Math.max(0, applyEditToColumn(start.ch, startEdit)),
		},
		end: {
			line: end.line,
			ch: Math.max(0, applyEditToColumn(end.ch, endEdit)),
		},
	};
}

/**
 * Wraps a single line in one blockquote layer (`> `) right after its leading indent.
 */
export function transformIntegrateLine(
	lineText: string,
	cursorCh: number,
	isProtected: boolean,
): LineTransformResult {
	if (isProtected) {
		return { newLine: lineText, newCursorCh: cursorCh, blocked: true };
	}

	const indent = getLeadingIndent(lineText);
	const rest = lineText.slice(indent.length);
	const newLine = indent + '> ' + rest;
	const keepAtIndent = cursorCh === indent.length && rest.startsWith('>');
	const newCursorCh = keepAtIndent
		? cursorCh
		: applyEditToColumn(cursorCh, { shift: 2, at: indent.length });

	return {
		newLine,
		newCursorCh,
		blocked: false,
	};
}

function hasAdjacentUnprotectedContent(
	lines: readonly string[],
	protectedMask: readonly boolean[],
	index: number,
	step: -1 | 1,
): boolean {
	for (let i = index + step; i >= 0 && i < lines.length; i += step) {
		if (protectedMask[i]) {
			return false;
		}
		if ((lines[i] ?? '').trim() !== '') {
			return true;
		}
	}
	return false;
}

/**
 * Wraps all non-protected full lines in `> ` at the indentation level of the
 * first non-protected content line. Blank lines between two unprotected content
 * lines (without crossing a protected line) also receive `> ` at that indent.
 */
export function transformIntegrateSelection(
	lines: readonly string[],
	protectedMask: readonly boolean[],
): BlockTransformResult {
	const newLines = lines.slice();
	const edits: LineEdit[] = Array.from({ length: lines.length }, () => NO_EDIT);
	const baseIndent = resolveAnchorIndent(lines, protectedMask);

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask[i]) {
			continue;
		}

		const line = lines[i] ?? '';
		const hasContent = line.trim() !== '';

		if (hasContent) {
			if (line.startsWith(baseIndent)) {
				newLines[i] = baseIndent + '> ' + line.slice(baseIndent.length);
				edits[i] = { shift: 2, at: baseIndent.length };
			} else {
				newLines[i] = '> ' + line;
				edits[i] = { shift: 2, at: 0 };
			}
		} else if (
			hasAdjacentUnprotectedContent(lines, protectedMask, i, -1) &&
			hasAdjacentUnprotectedContent(lines, protectedMask, i, 1)
		) {
			if (line.startsWith(baseIndent)) {
				newLines[i] = baseIndent + '> ' + line.slice(baseIndent.length);
				edits[i] = { shift: 2, at: baseIndent.length };
			} else {
				const inserted = baseIndent + '> ';
				newLines[i] = inserted + line;
				edits[i] = { shift: inserted.length, at: 0 };
			}
		}
	}

	return { newLines, edits };
}

/**
 * Strips exactly one leading blockquote prefix (`> ` or `>`) from `line`
 * starting at `indent` (default column 0). Leaves lines that do not start
 * with `indent` untouched so nested quotes at other depths are never stripped.
 */
export function stripOneQuoteLayerAt(
	line: string,
	indent = '',
): { line: string; edit: LineEdit } {
	if (!line.startsWith(indent)) {
		return { line, edit: NO_EDIT };
	}
	const rest = line.slice(indent.length);
	if (rest.startsWith('> ')) {
		return { line: indent + rest.substring(2), edit: { shift: -2, at: indent.length } };
	}
	if (rest.startsWith('>')) {
		return { line: indent + rest.substring(1), edit: { shift: -1, at: indent.length } };
	}
	return { line, edit: NO_EDIT };
}

/**
 * Removes one blockquote layer from a single line after its leading indent.
 */
export function transformUnintegrateLine(
	lineText: string,
	cursorCh: number,
	isProtected = false,
): LineTransformResult {
	if (isProtected) {
		return { newLine: lineText, newCursorCh: cursorCh, blocked: true };
	}
	const indent = getLeadingIndent(lineText);
	const result = stripOneQuoteLayerAt(lineText, indent);
	return {
		newLine: result.line,
		newCursorCh: Math.max(0, applyEditToColumn(cursorCh, result.edit)),
		blocked: false,
	};
}

/**
 * Removes one blockquote layer from each non-protected full line at the
 * indentation level of the first non-protected content line.
 */
export function transformUnintegrateSelection(
	lines: readonly string[],
	protectedMask?: readonly boolean[],
): BlockTransformResult {
	const newLines = lines.slice();
	const edits: LineEdit[] = Array.from({ length: lines.length }, () => NO_EDIT);
	const baseIndent = resolveAnchorIndent(lines, protectedMask);

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask?.[i]) {
			continue;
		}
		const result = stripOneQuoteLayerAt(lines[i] ?? '', baseIndent);
		if (result.edit.shift !== 0) {
			newLines[i] = result.line;
			edits[i] = result.edit;
		}
	}

	return { newLines, edits };
}

/**
 * Indents or unindents lines at column 0, shifting any leading blockquote markers along with text.
 * Protected lines (when `protectedMask` is provided) are left unchanged with shift 0.
 */
export function transformAbsoluteIndent(
	lines: readonly string[],
	indent: boolean,
	protectedMask?: readonly boolean[],
): BlockTransformResult {
	const newLines: string[] = [];
	const edits: LineEdit[] = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? '';
		if (protectedMask?.[i]) {
			newLines.push(line);
			edits.push(NO_EDIT);
			continue;
		}
		if (indent) {
			if (line.length === 0) {
				newLines.push(line);
				edits.push(NO_EDIT);
			} else {
				newLines.push('\t' + line);
				edits.push({ shift: 1, at: 0 });
			}
			continue;
		}

		if (line.startsWith('\t')) {
			newLines.push(line.substring(1));
			edits.push({ shift: -1, at: 0 });
			continue;
		}

		const spaceMatch = line.match(/^ {1,4}/);
		if (spaceMatch && spaceMatch[0]) {
			newLines.push(line.substring(spaceMatch[0].length));
			edits.push({ shift: -spaceMatch[0].length, at: 0 });
		} else {
			newLines.push(line);
			edits.push(NO_EDIT);
		}
	}

	return { newLines, edits };
}
