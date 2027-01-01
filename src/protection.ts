import { ProtectionRule, ProtectionRuleKind, QuotifySettings } from './types';

export interface DocumentLineReader {
	lineCount: number;
	getLine(line: number): string;
}

export interface RuleValidationResult {
	valid: boolean;
	error?: string;
}

export const SYMMETRIC_BLOCK_ERROR =
	'Start and end markers must be different. Symmetric block rules are not supported.';

export function isRuleKind(value: unknown): value is ProtectionRuleKind {
	return value === 'prefix' || value === 'exact' || value === 'regex' || value === 'block';
}

function normalizeForCompare(value: string, caseSensitive: boolean): string {
	return caseSensitive ? value : value.toLowerCase();
}

function startsWithMarker(text: string, marker: string, caseSensitive: boolean): boolean {
	if (marker.length === 0) {
		return false;
	}
	return normalizeForCompare(text, caseSensitive).startsWith(
		normalizeForCompare(marker, caseSensitive),
	);
}

function includesMarker(text: string, marker: string, caseSensitive: boolean): boolean {
	if (marker.length === 0) {
		return false;
	}
	return normalizeForCompare(text, caseSensitive).includes(
		normalizeForCompare(marker, caseSensitive),
	);
}

export function isSymmetricBlockMarkers(
	startPattern: string,
	endPattern: string,
	caseSensitive: boolean,
): boolean {
	const trimmedStart = startPattern.trim();
	const trimmedEnd = endPattern.trim();
	if (trimmedStart.length === 0 || trimmedEnd.length === 0) {
		return false;
	}
	return (
		normalizeForCompare(trimmedStart, caseSensitive) ===
		normalizeForCompare(trimmedEnd, caseSensitive)
	);
}

export function compileRuleRegex(pattern: string, caseSensitive: boolean): RegExp | null {
	try {
		return new RegExp(pattern, caseSensitive ? '' : 'i');
	} catch {
		return null;
	}
}

/**
 * Validates a protection rule for both UI feedback and engine safety.
 */
export function validateProtectionRule(rule: Pick<ProtectionRule, 'kind' | 'pattern' | 'endPattern' | 'caseSensitive'>): RuleValidationResult {
	const trimmedPattern = rule.pattern.trim();
	if (trimmedPattern.length === 0) {
		return { valid: false, error: 'Pattern cannot be empty.' };
	}

	if (rule.kind === 'block') {
		const trimmedEnd = (rule.endPattern ?? '').trim();
		if (trimmedEnd.length === 0) {
			return { valid: false, error: 'End marker cannot be empty for block rules.' };
		}
		if (isSymmetricBlockMarkers(trimmedPattern, trimmedEnd, rule.caseSensitive)) {
			return { valid: false, error: SYMMETRIC_BLOCK_ERROR };
		}
		return { valid: true };
	}

	if (rule.kind === 'regex') {
		try {
			new RegExp(rule.pattern, rule.caseSensitive ? '' : 'i');
		} catch (err) {
			const detail = err instanceof Error ? err.message : 'Invalid regular expression.';
			return { valid: false, error: `Invalid regular expression: ${detail}` };
		}
	}

	return { valid: true };
}

/**
 * Finds the closing line index (inclusive) of a YAML frontmatter block starting at line 0.
 * Returns -1 when line 0 is not `---` or when the frontmatter block is not closed.
 */
export function findFrontmatterEndLine(reader: DocumentLineReader): number {
	if (reader.lineCount < 2) {
		return -1;
	}
	if ((reader.getLine(0) ?? '').trim() !== '---') {
		return -1;
	}
	for (let i = 1; i < reader.lineCount; i++) {
		const trimmed = (reader.getLine(i) ?? '').trim();
		if (trimmed === '---' || trimmed === '...') {
			return i;
		}
	}
	return -1;
}

function matchesBlockEnd(
	line: string,
	endMarker: string,
	caseSensitive: boolean,
	exactEndLine: boolean,
): boolean {
	if (exactEndLine) {
		return normalizeForCompare(line.trim(), caseSensitive) === normalizeForCompare(endMarker, caseSensitive);
	}
	return includesMarker(line, endMarker, caseSensitive);
}

function isInsideOpenAsymmetricBlock(
	reader: DocumentLineReader,
	startLine: number,
	startMarker: string,
	endMarker: string,
	caseSensitive: boolean,
	exactEndLine: boolean,
): boolean {
	for (let i = startLine - 1; i >= 0; i--) {
		const line = reader.getLine(i) ?? '';
		const trimmed = line.trim();
		if (startsWithMarker(trimmed, startMarker, caseSensitive)) {
			const checkFrom = exactEndLine ? i + 1 : i;
			for (let j = checkFrom; j < startLine; j++) {
				const haystack =
					!exactEndLine && j === i ? trimmed.slice(startMarker.length) : (reader.getLine(j) ?? '');
				if (matchesBlockEnd(haystack, endMarker, caseSensitive, exactEndLine)) {
					return false;
				}
			}
			return true;
		}
		if (matchesBlockEnd(line, endMarker, caseSensitive, exactEndLine)) {
			return false;
		}
	}
	return false;
}

function applyAsymmetricBlockRule(
	reader: DocumentLineReader,
	startLine: number,
	lineCount: number,
	rule: ProtectionRule,
	mask: boolean[],
): void {
	const startMarker = rule.pattern.trim();
	const endMarker = (rule.endPattern ?? '').trim();
	const exactEndLine = rule.exactEndLine === true;
	if (
		startMarker.length === 0 ||
		endMarker.length === 0 ||
		isSymmetricBlockMarkers(startMarker, endMarker, rule.caseSensitive)
	) {
		return;
	}

	let inBlock = isInsideOpenAsymmetricBlock(
		reader,
		startLine,
		startMarker,
		endMarker,
		rule.caseSensitive,
		exactEndLine,
	);

	for (let offset = 0; offset < lineCount; offset++) {
		const line = reader.getLine(startLine + offset) ?? '';
		const trimmed = line.trim();

		if (!inBlock) {
			if (startsWithMarker(trimmed, startMarker, rule.caseSensitive)) {
				mask[offset] = true;
				if (exactEndLine) {
					inBlock = true;
				} else {
					const afterStart = trimmed.slice(startMarker.length);
					inBlock = !includesMarker(afterStart, endMarker, rule.caseSensitive);
				}
			}
			continue;
		}

		mask[offset] = true;
		if (matchesBlockEnd(line, endMarker, rule.caseSensitive, exactEndLine)) {
			inBlock = false;
		}
	}
}

function applySingleLineRule(
	reader: DocumentLineReader,
	startLine: number,
	lineCount: number,
	rule: ProtectionRule,
	mask: boolean[],
): void {
	const trimmedPattern = rule.pattern.trim();
	if (trimmedPattern.length === 0) {
		return;
	}

	if (rule.kind === 'prefix') {
		for (let offset = 0; offset < lineCount; offset++) {
			if (mask[offset]) {
				continue;
			}
			const trimmed = (reader.getLine(startLine + offset) ?? '').trim();
			if (startsWithMarker(trimmed, trimmedPattern, rule.caseSensitive)) {
				mask[offset] = true;
			}
		}
		return;
	}

	if (rule.kind === 'exact') {
		const expected = normalizeForCompare(trimmedPattern, rule.caseSensitive);
		for (let offset = 0; offset < lineCount; offset++) {
			if (mask[offset]) {
				continue;
			}
			const trimmed = (reader.getLine(startLine + offset) ?? '').trim();
			if (normalizeForCompare(trimmed, rule.caseSensitive) === expected) {
				mask[offset] = true;
			}
		}
		return;
	}

	if (rule.kind === 'regex') {
		const regex = compileRuleRegex(rule.pattern, rule.caseSensitive);
		if (!regex) {
			return;
		}
		for (let offset = 0; offset < lineCount; offset++) {
			if (mask[offset]) {
				continue;
			}
			const trimmed = (reader.getLine(startLine + offset) ?? '').trim();
			if (regex.test(trimmed)) {
				mask[offset] = true;
			}
		}
	}
}

/**
 * Computes a per-line protection mask for lines `[startLine, startLine + count - 1]`
 * against the configured `protectFrontmatter` flag and enabled protection rules.
 */
export function computeProtectedMaskForRange(
	reader: DocumentLineReader,
	startLine: number,
	count: number,
	settings: QuotifySettings,
): boolean[] {
	const mask: boolean[] = Array.from({ length: count }, () => false);
	if (count <= 0) {
		return mask;
	}

	if (settings.protectFrontmatter) {
		const frontmatterEnd = findFrontmatterEndLine(reader);
		if (frontmatterEnd >= startLine) {
			const limit = Math.min(count - 1, frontmatterEnd - startLine);
			for (let offset = 0; offset <= limit; offset++) {
				mask[offset] = true;
			}
		}
	}

	for (const rule of settings.rules) {
		if (!rule.enabled) {
			continue;
		}
		if (rule.kind === 'block') {
			applyAsymmetricBlockRule(reader, startLine, count, rule, mask);
		} else {
			applySingleLineRule(reader, startLine, count, rule, mask);
		}
	}

	return mask;
}

export interface RuleTestResult {
	matched: boolean;
	label: string;
}

/**
 * Tests a single sample line against a protection rule for live UI preview.
 * Reuses the exact same matching helpers as the protection engine.
 */
export function testLineAgainstRule(
	rule: Pick<ProtectionRule, 'kind' | 'pattern' | 'endPattern' | 'exactEndLine' | 'caseSensitive'>,
	sampleLine: string,
): RuleTestResult {
	const validation = validateProtectionRule(rule);
	if (!validation.valid) {
		return { matched: false, label: 'Rule is invalid' };
	}

	const trimmed = sampleLine.trim();
	const trimmedPattern = rule.pattern.trim();

	if (rule.kind === 'prefix') {
		const matched = startsWithMarker(trimmed, trimmedPattern, rule.caseSensitive);
		return { matched, label: matched ? 'Matches prefix' : 'No match' };
	}

	if (rule.kind === 'exact') {
		const matched =
			normalizeForCompare(trimmed, rule.caseSensitive) ===
			normalizeForCompare(trimmedPattern, rule.caseSensitive);
		return { matched, label: matched ? 'Matches exact line' : 'No match' };
	}

	if (rule.kind === 'regex') {
		const regex = compileRuleRegex(rule.pattern, rule.caseSensitive);
		const matched = regex ? regex.test(trimmed) : false;
		return { matched, label: matched ? 'Matches regular expression' : 'No match' };
	}

	const endMarker = (rule.endPattern ?? '').trim();
	const exactEndLine = rule.exactEndLine === true;
	const opens = startsWithMarker(trimmed, trimmedPattern, rule.caseSensitive);
	if (opens) {
		const closesSameLine =
			!exactEndLine && includesMarker(trimmed.slice(trimmedPattern.length), endMarker, rule.caseSensitive);
		return {
			matched: true,
			label: closesSameLine ? 'Opens and closes block' : 'Opens block',
		};
	}

	const closes = matchesBlockEnd(sampleLine, endMarker, rule.caseSensitive, exactEndLine);
	if (closes) {
		return { matched: true, label: 'Closes block' };
	}

	return { matched: false, label: 'No match' };
}
