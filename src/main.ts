import { Plugin } from 'obsidian';
import { registerCommands } from './commands';
import { QuotifySettingsHost, QuotifySettingTab, sanitizeSettings } from './settings';
import { QuotifySettings } from './types';

const SAVE_DEBOUNCE_MS = 250;

export default class QuotifyPlugin extends Plugin implements QuotifySettingsHost {
	pluginSettings: QuotifySettings = sanitizeSettings(null);

	private saveTimer: number | null = null;
	private savePromise: Promise<void> | null = null;
	private hasPendingSave = false;

	async onload(): Promise<void> {
		this.pluginSettings = sanitizeSettings(await this.loadData());
		this.addSettingTab(new QuotifySettingTab(this.app, this));
		registerCommands(this);
	}

	onunload(): void {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
			this.hasPendingSave = true;
		}
		if (this.hasPendingSave) {
			void this.startPersistLoop();
		}
	}

	scheduleSaveSettings(): void {
		this.hasPendingSave = true;
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
		}
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.startPersistLoop();
		}, SAVE_DEBOUNCE_MS);
	}

	async flushSaveSettings(): Promise<void> {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
			this.hasPendingSave = true;
		}
		if (!this.hasPendingSave && !this.savePromise) {
			return;
		}
		await this.startPersistLoop();
	}

	private startPersistLoop(): Promise<void> {
		if (this.savePromise) {
			return this.savePromise;
		}
		const run = (async () => {
			try {
				while (this.hasPendingSave) {
					this.hasPendingSave = false;
					const snapshot: QuotifySettings = {
						protectFrontmatter: this.pluginSettings.protectFrontmatter,
						protectOnUnintegrate: this.pluginSettings.protectOnUnintegrate,
						protectOnIndent: this.pluginSettings.protectOnIndent,
						rules: this.pluginSettings.rules.map((rule) => ({ ...rule })),
					};
					await this.saveData(snapshot);
				}
			} catch (error) {
				console.error('Quotify: failed to save settings.', error);
			} finally {
				this.savePromise = null;
			}
		})();
		this.savePromise = run;
		return run;
	}
}
