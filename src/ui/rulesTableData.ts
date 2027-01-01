import { ProtectionRule, ProtectionRuleKind, RULE_KIND_LABELS } from '../types';

export type RuleFilterMode = 'all' | 'enabled' | 'disabled' | ProtectionRuleKind;
export type RuleSortField = 'order' | 'name' | 'kind' | 'pattern' | 'enabled';
export type RuleSortDirection = 'asc' | 'desc';
export type RuleSearchScope = 'all' | 'name' | 'pattern' | 'kind';

export interface RuleFilterCounts {
	all: number;
	enabled: number;
	disabled: number;
	prefix: number;
	exact: number;
	regex: number;
	block: number;
}

export interface RuleRowData {
	rule: ProtectionRule;
	originalIndex: number;
	displayName: string;
	patternText: string;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function compareRuleStrings(a: string, b: string): number {
	return collator.compare(a, b);
}

export function getRuleDisplayName(rule: ProtectionRule): string {
	return rule.name.trim() || rule.pattern.trim() || 'Untitled rule';
}

export function getRulePatternText(rule: ProtectionRule): string {
	if (rule.kind === 'block') {
		return `${rule.pattern} → ${rule.endPattern ?? ''}`;
	}
	return rule.pattern;
}

export function getRuleMetaLabel(rule: ProtectionRule): string {
	const parts: string[] = [RULE_KIND_LABELS[rule.kind]];
	if (rule.kind === 'block' && rule.exactEndLine) {
		parts.push('own line');
	}
	if (rule.caseSensitive) {
		parts.push('case-sensitive');
	}
	return parts.join(' · ');
}

export function getRuleFilterCounts(rules: readonly ProtectionRule[]): RuleFilterCounts {
	const counts: RuleFilterCounts = {
		all: rules.length,
		enabled: 0,
		disabled: 0,
		prefix: 0,
		exact: 0,
		regex: 0,
		block: 0,
	};
	for (const rule of rules) {
		if (rule.enabled) {
			counts.enabled++;
		} else {
			counts.disabled++;
		}
		counts[rule.kind]++;
	}
	return counts;
}

export function getSearchTerms(query: string): string[] {
	return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function matchesFilterMode(rule: ProtectionRule, mode: RuleFilterMode): boolean {
	if (mode === 'all') {
		return true;
	}
	if (mode === 'enabled') {
		return rule.enabled;
	}
	if (mode === 'disabled') {
		return !rule.enabled;
	}
	return rule.kind === mode;
}

function getSearchHaystack(row: RuleRowData, scope: RuleSearchScope): string {
	const kindText = `${row.rule.kind} ${RULE_KIND_LABELS[row.rule.kind]}`;
	switch (scope) {
		case 'name':
			return row.displayName.toLowerCase();
		case 'pattern':
			return row.patternText.toLowerCase();
		case 'kind':
			return kindText.toLowerCase();
		case 'all':
			return `${row.displayName}\n${row.patternText}\n${kindText}`.toLowerCase();
	}
}

export function getVisibleRules(
	rules: readonly ProtectionRule[],
	filterMode: RuleFilterMode,
	terms: readonly string[],
	scope: RuleSearchScope,
	sortField: RuleSortField,
	sortDirection: RuleSortDirection,
): RuleRowData[] {
	const rows: RuleRowData[] = [];
	for (let i = 0; i < rules.length; i++) {
		const rule = rules[i];
		if (!rule || !matchesFilterMode(rule, filterMode)) {
			continue;
		}
		const row: RuleRowData = {
			rule,
			originalIndex: i,
			displayName: getRuleDisplayName(rule),
			patternText: getRulePatternText(rule),
		};
		if (terms.length > 0) {
			const haystack = getSearchHaystack(row, scope);
			if (!terms.every((term) => haystack.includes(term))) {
				continue;
			}
		}
		rows.push(row);
	}

	const multiplier = sortDirection === 'asc' ? 1 : -1;
	rows.sort((a, b) => {
		let cmp = 0;
		switch (sortField) {
			case 'order':
				cmp = a.originalIndex - b.originalIndex;
				break;
			case 'name':
				cmp = compareRuleStrings(a.displayName, b.displayName);
				break;
			case 'pattern':
				cmp = compareRuleStrings(a.patternText, b.patternText);
				break;
			case 'kind':
				cmp = compareRuleStrings(RULE_KIND_LABELS[a.rule.kind], RULE_KIND_LABELS[b.rule.kind]);
				break;
			case 'enabled':
				cmp = Number(b.rule.enabled) - Number(a.rule.enabled);
				break;
		}
		if (cmp === 0) {
			cmp = a.originalIndex - b.originalIndex;
		}
		return cmp * multiplier;
	});

	return rows;
}

export function getSortButtonLabel(field: RuleSortField, direction: RuleSortDirection): string {
	const fieldLabel =
		field === 'order'
			? 'Order added'
			: field === 'name'
				? 'Name'
				: field === 'pattern'
					? 'Pattern'
					: field === 'kind'
						? 'Type'
						: 'Status';
	const dirLabel = direction === 'asc' ? 'ascending' : 'descending';
	return `Sort by ${fieldLabel} (${dirLabel})`;
}

export function getSearchPlaceholder(scope: RuleSearchScope): string {
	switch (scope) {
		case 'name':
			return 'Search by rule name...';
		case 'pattern':
			return 'Search by pattern...';
		case 'kind':
			return 'Search by match type...';
		case 'all':
			return 'Search rules by name, pattern, or type...';
	}
}

export function getSearchScopeLabel(scope: RuleSearchScope): string {
	switch (scope) {
		case 'name':
			return 'Search in: Name';
		case 'pattern':
			return 'Search in: Pattern';
		case 'kind':
			return 'Search in: Type';
		case 'all':
			return 'Search in: All fields';
	}
}
