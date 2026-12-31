import { DEFAULT_SETTINGS, QuotifySettings } from './types';

export const MD5_START_PREFIX = '<!--START Md5:';
export const MD5_END_PREFIX = '<!--END Md5:';
export const MD5_BLOCK_CLOSE = '-->';
export const MAX_MD5_LOOKBACK = 150;

const SOURCE_LINK_COMMENT_RE = /^%%\s*\[.*?]\(.*?\)\s*%%$/i;

function normalizeMarker(value: string, fallback: string): string {
	const trimmed = value.trim();
	return (trimmed.length > 0 ? trimmed : fallback).toLowerCase();
}

export interface NormalizedMarkers {
	ankiIdPrefix: string;
	ankiTagsPrefix: string;
	deleteMarker: string;
}

export function normalizeMarkers(settings: QuotifySettings): NormalizedMarkers {
	return {
		ankiIdPrefix: normalizeMarker(settings.ankiIdPrefix, DEFAULT_SETTINGS.ankiIdPrefix),
		ankiTagsPrefix: normalizeMarker(settings.ankiTagsPrefix, DEFAULT_SETTINGS.ankiTagsPrefix),
		deleteMarker: normalizeMarker(settings.deleteMarker, DEFAULT_SETTINGS.deleteMarker),
	};
}

/**
 * Checks whether the line immediately following `linesBefore` sits inside
 * an unclosed `<!--START Md5:` block opened earlier in the document.
 * Expects `linesBefore` ordered top-to-bottom up to the line before target.
 */
export function isInsideOpenMd5Block(linesBefore: readonly string[]): boolean {
	for (let i = linesBefore.length - 1; i >= 0; i--) {
		const trimmed = (linesBefore[i] ?? '').trim();
		if (trimmed.startsWith(MD5_START_PREFIX)) {
			for (let j = i; j < linesBefore.length; j++) {
				if ((linesBefore[j] ?? '').includes(MD5_BLOCK_CLOSE)) {
					return false;
				}
			}
			return true;
		}
		if (trimmed.startsWith(MD5_END_PREFIX)) {
			return false;
		}
	}
	return false;
}

/**
 * Returns true if a single standalone line (outside of multi-line MD5 block state)
 * matches a protected metadata pattern.
 */
export function isStandaloneProtectedLine(line: string, markers: NormalizedMarkers): boolean {
	const trimmed = line.trim();

	if (trimmed.startsWith(MD5_START_PREFIX) || trimmed.startsWith(MD5_END_PREFIX)) {
		return true;
	}
	if (trimmed === MD5_BLOCK_CLOSE) {
		return true;
	}
	if (SOURCE_LINK_COMMENT_RE.test(trimmed)) {
		return true;
	}

	const lowerTrimmed = trimmed.toLowerCase();
	return (
		lowerTrimmed.startsWith(markers.ankiTagsPrefix) ||
		lowerTrimmed.startsWith(markers.ankiIdPrefix) ||
		lowerTrimmed.startsWith(markers.deleteMarker)
	);
}

/**
 * Computes a per-line protection mask for a contiguous slice of lines,
 * tracking multi-line `<!--START Md5:` ... `-->` blocks as well as standalone markers.
 */
export function computeProtectedMask(
	lines: readonly string[],
	settings: QuotifySettings,
	startedInMd5Block = false,
): boolean[] {
	const markers = normalizeMarkers(settings);
	const mask: boolean[] = Array.from({ length: lines.length }, () => false);
	let inMetaBlock = startedInMd5Block;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? '';
		const trimmed = line.trim();

		if (trimmed.startsWith(MD5_START_PREFIX)) {
			inMetaBlock = !trimmed.includes(MD5_BLOCK_CLOSE);
			mask[i] = true;
			continue;
		}

		if (inMetaBlock) {
			mask[i] = true;
			if (trimmed.includes(MD5_BLOCK_CLOSE)) {
				inMetaBlock = false;
			}
			continue;
		}

		if (isStandaloneProtectedLine(line, markers)) {
			mask[i] = true;
		}
	}

	return mask;
}
