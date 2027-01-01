import { Editor, Plugin } from 'obsidian';
import { absoluteIndentEditor, integrateEditor, unintegrateEditor } from '../editorActions';
import { COMMAND_SPECS, QuotifySettings } from '../types';

export interface QuotifyPluginContext {
	pluginSettings: QuotifySettings;
}

export function registerCommands(plugin: Plugin & QuotifyPluginContext): void {
	plugin.addCommand({
		...COMMAND_SPECS.integrate,
		editorCallback: (editor: Editor): void => {
			integrateEditor(editor, plugin.pluginSettings);
		},
	});

	plugin.addCommand({
		...COMMAND_SPECS.unintegrate,
		editorCallback: (editor: Editor): void => {
			unintegrateEditor(editor, plugin.pluginSettings);
		},
	});

	plugin.addCommand({
		...COMMAND_SPECS['indent-block'],
		editorCallback: (editor: Editor): void => {
			absoluteIndentEditor(editor, true, plugin.pluginSettings);
		},
	});

	plugin.addCommand({
		...COMMAND_SPECS['unindent-block'],
		editorCallback: (editor: Editor): void => {
			absoluteIndentEditor(editor, false, plugin.pluginSettings);
		},
	});
}
