import { EditorPos, OrderedSelection } from './types';

export interface LineTransformResult {
	newLine: string;
	newCursorCh: number;
	blocked?: boolean;
}

export interface BlockTransformResult {
	newLines: string[];
	shifts: number[];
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

/**
 * Applies per-line character shifts back onto ordered selection endpoints,
 * leaving excluded boundary lines unchanged and clamping to column 0.
 */
export function applyLineShiftsToSelection(
	start: EditorPos,
	end: EditorPos,
	startLine: number,
	shifts: readonly number[],
): { start: EditorPos; end: EditorPos } {
	const startIdx = start.line - startLine;
	const endIdx = end.line - startLine;
	const startShift = startIdx >= 0 && startIdx < shifts.length ? (shifts[startIdx] ?? 0) : 0;
	const endShift = endIdx >= 0 && endIdx < shifts.length ? (shifts[endIdx] ?? 0) : 0;
	return {
		start: {
			line: start.line,
			ch: Math.max(0, start.ch + startShift),
		},
		end: {
			line: end.line,
			ch: Math.max(0, end.ch + endShift),
		},
	};
}

/**
 * Wraps a single line in one blockquote layer (`> `) unless it is protected.
 */
export function transformIntegrateLine(
	lineText: string,
	cursorCh: number,
	isProtected: boolean,
): LineTransformResult {
	if (isProtected) {
		return { newLine: lineText, newCursorCh: cursorCh, blocked: true };
	}

	const keepAtZero = cursorCh === 0 && lineText.startsWith('>');
	return {
		newLine: '> ' + lineText,
		newCursorCh: keepAtZero ? cursorCh : cursorCh + 2,
		blocked: false,
	};
}

/**
 * Wraps all non-protected full lines in `> `.
 * Blank lines strictly between two nearby non-protected content lines also receive `> `
 * so blockquotes and callouts do not split.
 */
export function transformIntegrateSelection(
	lines: readonly string[],
	protectedMask: readonly boolean[],
): BlockTransformResult {
	const newLines = lines.slice();
	const shifts: number[] = Array.from({ length: lines.length }, () => 0);

	let firstEligible = -1;
	let lastEligible = -1;
	for (let i = 0; i < lines.length; i++) {
		if (!protectedMask[i]) {
			if (firstEligible === -1) {
				firstEligible = i;
			}
			lastEligible = i;
		}
	}

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask[i]) {
			continue;
		}

		const line = lines[i] ?? '';
		const hasContent = line.trim() !== '';

		if (hasContent) {
			newLines[i] = '> ' + line;
			shifts[i] = 2;
		} else if (i > firstEligible && i < lastEligible) {
			let prev = i - 1;
			while (prev >= 0 && protectedMask[prev]) {
				prev--;
			}
			let next = i + 1;
			while (next < lines.length && protectedMask[next]) {
				next++;
			}

			if (prev >= 0 && next < lines.length) {
				const prevHasContent = (lines[prev] ?? '').trim() !== '';
				const nextHasContent = (lines[next] ?? '').trim() !== '';
				if (prevHasContent && nextHasContent) {
					newLines[i] = '> ' + line;
					shifts[i] = 2;
				}
			}
		}
	}

	return { newLines, shifts };
}

/**
 * Strips exactly one leading blockquote prefix (`> ` or `>`) from a line.
 */
export function stripOneQuoteLayer(line: string): { line: string; shift: number } {
	if (line.startsWith('> ')) {
		return { line: line.substring(2), shift: -2 };
	}
	if (line.startsWith('>')) {
		return { line: line.substring(1), shift: -1 };
	}
	return { line, shift: 0 };
}

/**
 * Removes one blockquote layer from a single line and updates the cursor position.
 */
export function transformUnintegrateLine(
	lineText: string,
	cursorCh: number,
	isProtected = false,
): LineTransformResult {
	if (isProtected) {
		return { newLine: lineText, newCursorCh: cursorCh, blocked: true };
	}
	const result = stripOneQuoteLayer(lineText);
	return {
		newLine: result.line,
		newCursorCh: Math.max(0, cursorCh + result.shift),
		blocked: false,
	};
}

/**
 * Removes one blockquote layer from each non-protected full line.
 */
export function transformUnintegrateSelection(
	lines: readonly string[],
	protectedMask?: readonly boolean[],
): BlockTransformResult {
	const newLines = lines.slice();
	const shifts: number[] = Array.from({ length: lines.length }, () => 0);

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask?.[i]) {
			continue;
		}
		const result = stripOneQuoteLayer(lines[i] ?? '');
		if (result.shift !== 0) {
			newLines[i] = result.line;
			shifts[i] = result.shift;
		}
	}

	return { newLines, shifts };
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
	const shifts: number[] = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? '';
		if (protectedMask?.[i]) {
			newLines.push(line);
			shifts.push(0);
			continue;
		}
		if (indent) {
			newLines.push('\t' + line);
			shifts.push(1);
			continue;
		}

		if (line.startsWith('\t')) {
			newLines.push(line.substring(1));
			shifts.push(-1);
			continue;
		}

		const spaceMatch = line.match(/^ {1,4}/);
		if (spaceMatch && spaceMatch[0]) {
			newLines.push(line.substring(spaceMatch[0].length));
			shifts.push(-spaceMatch[0].length);
		} else {
			newLines.push(line);
			shifts.push(0);
		}
	}

	return { newLines, shifts };
}
