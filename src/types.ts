export interface QuotifySettings {
	ankiIdPrefix: string;
	ankiTagsPrefix: string;
	deleteMarker: string;
}

export const DEFAULT_SETTINGS: Readonly<QuotifySettings> = {
	ankiIdPrefix: '<!--ID:',
	ankiTagsPrefix: '<!--Tags:',
	deleteMarker: 'DELETE',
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
