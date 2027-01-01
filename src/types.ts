export type ProtectionRuleKind = 'prefix' | 'exact' | 'regex' | 'block';

export const PROTECTION_RULE_KINDS: readonly ProtectionRuleKind[] = [
	'prefix',
	'exact',
	'regex',
	'block',
];

export const RULE_KIND_LABELS: Readonly<Record<ProtectionRuleKind, string>> = {
	prefix: 'Prefix',
	exact: 'Exact line',
	regex: 'Regular expression',
	block: 'Block (start and end)',
};

export interface ProtectionRule {
	id: string;
	name: string;
	enabled: boolean;
	kind: ProtectionRuleKind;
	pattern: string;
	endPattern?: string;
	exactEndLine?: boolean;
	caseSensitive: boolean;
}

export interface QuotifySettings {
	protectFrontmatter: boolean;
	protectOnUnintegrate: boolean;
	protectOnIndent: boolean;
	rules: ProtectionRule[];
}

export const DEFAULT_SETTINGS: Readonly<QuotifySettings> = {
	protectFrontmatter: false,
	protectOnUnintegrate: false,
	protectOnIndent: false,
	rules: [],
};

export interface EditorPos {
	line: number;
	ch: number;
}

export interface OrderedSelection {
	start: EditorPos;
	end: EditorPos;
	isReversed: boolean;
}

export type CommandId = 'integrate' | 'unintegrate' | 'indent-block' | 'unindent-block';

export interface CommandSpec {
	id: CommandId;
	name: string;
	icon: string;
}

export const COMMAND_SPECS: Readonly<Record<CommandId, CommandSpec>> = {
	integrate: {
		id: 'integrate',
		name: 'Add quote/callout layer (integrate)',
		icon: 'chevrons-right',
	},
	unintegrate: {
		id: 'unintegrate',
		name: 'Remove quote/callout layer (un-integrate)',
		icon: 'chevrons-left',
	},
	'indent-block': {
		id: 'indent-block',
		name: 'Indent block (absolute)',
		icon: 'indent-increase',
	},
	'unindent-block': {
		id: 'unindent-block',
		name: 'Unindent block (absolute)',
		icon: 'indent-decrease',
	},
};
