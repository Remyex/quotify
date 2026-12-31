import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_SETTINGS, QuotifySettings } from './types';

function hasOwn(obj: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Safely clones and validates persisted settings without mutating `DEFAULT_SETTINGS`.
 */
export function sanitizeSettings(raw: unknown): QuotifySettings {
	const result: QuotifySettings = {
		ankiIdPrefix: DEFAULT_SETTINGS.ankiIdPrefix,
		ankiTagsPrefix: DEFAULT_SETTINGS.ankiTagsPrefix,
		deleteMarker: DEFAULT_SETTINGS.deleteMarker,
	};

	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return result;
	}

	const record = raw as Record<string, unknown>;
	if (hasOwn(record, 'ankiIdPrefix') && typeof record.ankiIdPrefix === 'string') {
		result.ankiIdPrefix = record.ankiIdPrefix;
	}
	if (hasOwn(record, 'ankiTagsPrefix') && typeof record.ankiTagsPrefix === 'string') {
		result.ankiTagsPrefix = record.ankiTagsPrefix;
	}
	if (hasOwn(record, 'deleteMarker') && typeof record.deleteMarker === 'string') {
		result.deleteMarker = record.deleteMarker;
	}

	return result;
}

export interface QuotifySettingsHost {
	pluginSettings: QuotifySettings;
	scheduleSaveSettings(): void;
	flushSaveSettings(): Promise<void>;
}

export class QuotifySettingTab extends PluginSettingTab {
	private readonly host: QuotifySettingsHost;

	constructor(app: App, plugin: Plugin & QuotifySettingsHost) {
		super(app, plugin);
		this.host = plugin;
	}

	display(): void {
		this.render();
	}

	hide(): void {
		void this.host.flushSaveSettings();
	}

	private render(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('Anki integration').setHeading();

		new Setting(containerEl)
			.setName('Anki ID prefix')
			.setDesc('Prefix used to identify Anki IDs. These lines are protected from quote wrapping.')
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.ankiIdPrefix)
					.setValue(this.host.pluginSettings.ankiIdPrefix || DEFAULT_SETTINGS.ankiIdPrefix)
					.onChange((value) => {
						this.host.pluginSettings.ankiIdPrefix = value;
						this.host.scheduleSaveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Anki tags prefix')
			.setDesc('Prefix used to identify Anki tags. These lines are protected from quote wrapping.')
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.ankiTagsPrefix)
					.setValue(this.host.pluginSettings.ankiTagsPrefix || DEFAULT_SETTINGS.ankiTagsPrefix)
					.onChange((value) => {
						this.host.pluginSettings.ankiTagsPrefix = value;
						this.host.scheduleSaveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Anki delete marker')
			.setDesc('Text used to identify Anki deletion lines. These lines are protected from quote wrapping.')
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.deleteMarker)
					.setValue(this.host.pluginSettings.deleteMarker || DEFAULT_SETTINGS.deleteMarker)
					.onChange((value) => {
						this.host.pluginSettings.deleteMarker = value;
						this.host.scheduleSaveSettings();
					});
			});
	}
}
