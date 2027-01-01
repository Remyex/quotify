import { EditorPos, OrderedSelection } from './types';

export interface LineTransformResult {
	newLine: string;
	newCursorCh: number;
	blocked?: boolean;
}

export interface SelectionTransformResult {
	newLines: string[];
	firstLineShift: number;
	lastLineShift: number;
}

export interface IndentTransformResult {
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
 * Applies character shifts to ordered selection endpoints while clamping to column 0.
 */
export function shiftSelection(
	start: EditorPos,
	end: EditorPos,
	firstLineShift: number,
	lastLineShift: number,
): { start: EditorPos; end: EditorPos } {
	const isSingleLine = start.line === end.line;
	return {
		start: {
			line: start.line,
			ch: Math.max(0, start.ch + firstLineShift),
		},
		end: {
			line: end.line,
			ch: Math.max(0, end.ch + (isSingleLine ? firstLineShift : lastLineShift)),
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
 * Wraps non-protected lines of a selection in `> `.
 * Blank lines strictly between two nearby non-protected content lines also receive `> `
 * so blockquotes and callouts do not split.
 */
export function transformIntegrateSelection(
	lines: readonly string[],
	selectionStartCh: number,
	protectedMask: readonly boolean[],
): SelectionTransformResult {
	const newLines = lines.slice();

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

	let firstLineShift = 0;
	let lastLineShift = 0;

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask[i]) {
			continue;
		}

		const line = lines[i] ?? '';
		const skipFirstLine = i === 0 && selectionStartCh > 0;
		const hasContent = line.trim() !== '';
		let addedShift = 0;

		if (hasContent) {
			if (!skipFirstLine) {
				newLines[i] = '> ' + line;
				addedShift = 2;
			}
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
					addedShift = 2;
				}
			}
		}

		if (addedShift !== 0) {
			if (i === 0) {
				firstLineShift = addedShift;
			}
			if (i === lines.length - 1) {
				lastLineShift = addedShift;
			}
		}
	}

	return { newLines, firstLineShift, lastLineShift };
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
 * Removes one blockquote layer from each non-protected line in a selection.
 */
export function transformUnintegrateSelection(
	lines: readonly string[],
	selectionStartCh: number,
	protectedMask?: readonly boolean[],
): SelectionTransformResult {
	const newLines = lines.slice();
	let firstLineShift = 0;
	let lastLineShift = 0;

	for (let i = 0; i < lines.length; i++) {
		if (protectedMask?.[i]) {
			continue;
		}
		if (i === 0 && selectionStartCh > 0) {
			continue;
		}
		const result = stripOneQuoteLayer(lines[i] ?? '');
		if (result.shift !== 0) {
			newLines[i] = result.line;
			if (i === 0) {
				firstLineShift = result.shift;
			}
			if (i === lines.length - 1) {
				lastLineShift = result.shift;
			}
		}
	}

	return { newLines, firstLineShift, lastLineShift };
}

/**
 * Indents or unindents lines at column 0, shifting any leading blockquote markers along with text.
 * Protected lines (when `protectedMask` is provided) are left unchanged with shift 0.
 */
export function transformAbsoluteIndent(
	lines: readonly string[],
	indent: boolean,
	protectedMask?: readonly boolean[],
): IndentTransformResult {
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
