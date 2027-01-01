import { App, Plugin, PluginSettingTab, setIcon, Setting } from 'obsidian';
import { isRuleKind, validateProtectionRule } from './protection';
import { ProtectionRule, QuotifySettings, RULE_KIND_LABELS } from './types';
import { createRuleId, ProtectionRuleModal } from './ui/ruleModal';

function hasOwn(obj: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(obj, key);
}

function sanitizeRule(raw: unknown): ProtectionRule | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return null;
	}
	const record = raw as Record<string, unknown>;
	if (!hasOwn(record, 'kind') || !isRuleKind(record.kind)) {
		return null;
	}
	if (!hasOwn(record, 'pattern') || typeof record.pattern !== 'string') {
		return null;
	}

	const rule: ProtectionRule = {
		id:
			hasOwn(record, 'id') && typeof record.id === 'string' && record.id.trim().length > 0
				? record.id
				: createRuleId(),
		name: hasOwn(record, 'name') && typeof record.name === 'string' ? record.name : '',
		enabled: hasOwn(record, 'enabled') && typeof record.enabled === 'boolean' ? record.enabled : true,
		kind: record.kind,
		pattern: record.pattern,
		caseSensitive:
			hasOwn(record, 'caseSensitive') && typeof record.caseSensitive === 'boolean'
				? record.caseSensitive
				: false,
	};

	if (rule.kind === 'block') {
		rule.endPattern =
			hasOwn(record, 'endPattern') && typeof record.endPattern === 'string'
				? record.endPattern
				: '';
		rule.exactEndLine =
			hasOwn(record, 'exactEndLine') && typeof record.exactEndLine === 'boolean'
				? record.exactEndLine
				: false;
	}

	return rule;
}

/**
 * Safely clones and validates persisted settings without mutating `DEFAULT_SETTINGS`.
 */
export function sanitizeSettings(raw: unknown): QuotifySettings {
	const result: QuotifySettings = {
		protectFrontmatter: false,
		protectOnUnintegrate: false,
		protectOnIndent: false,
		rules: [],
	};

	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return result;
	}

	const record = raw as Record<string, unknown>;
	if (hasOwn(record, 'protectFrontmatter') && typeof record.protectFrontmatter === 'boolean') {
		result.protectFrontmatter = record.protectFrontmatter;
	}
	if (hasOwn(record, 'protectOnUnintegrate') && typeof record.protectOnUnintegrate === 'boolean') {
		result.protectOnUnintegrate = record.protectOnUnintegrate;
	}
	if (hasOwn(record, 'protectOnIndent') && typeof record.protectOnIndent === 'boolean') {
		result.protectOnIndent = record.protectOnIndent;
	}

	if (hasOwn(record, 'rules') && Array.isArray(record.rules)) {
		for (const item of record.rules) {
			const rule = sanitizeRule(item);
			if (rule) {
				result.rules.push(rule);
			}
		}
	}

	return result;
}

function formatRuleSummary(rule: ProtectionRule): string {
	const kindLabel = RULE_KIND_LABELS[rule.kind];
	const caseSuffix = rule.caseSensitive ? ' · case-sensitive' : '';
	const endLineSuffix = rule.kind === 'block' && rule.exactEndLine ? ' · end on own line' : '';
	const body =
		rule.kind === 'block'
			? `${rule.pattern} → ${rule.endPattern ?? ''}`
			: rule.pattern;
	const validation = validateProtectionRule(rule);
	const warning = validation.valid ? '' : ` · invalid: ${validation.error ?? ''}`;
	return `${kindLabel} · ${body}${endLineSuffix}${caseSuffix}${warning}`;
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

		new Setting(containerEl).setName('Protection').setHeading();

		new Setting(containerEl)
			.setName('Protect YAML frontmatter')
			.setDesc('Skip YAML frontmatter starting at line 0 when protection is applied.')
			.addToggle((toggle) => {
				toggle.setValue(this.host.pluginSettings.protectFrontmatter).onChange((value) => {
					this.host.pluginSettings.protectFrontmatter = value;
					this.host.scheduleSaveSettings();
				});
			});

		new Setting(containerEl)
			.setName('Apply protection to un-integrate')
			.setDesc('Skip protected lines when removing quote or callout layers.')
			.addToggle((toggle) => {
				toggle.setValue(this.host.pluginSettings.protectOnUnintegrate).onChange((value) => {
					this.host.pluginSettings.protectOnUnintegrate = value;
					this.host.scheduleSaveSettings();
				});
			});

		new Setting(containerEl)
			.setName('Apply protection to indent and unindent')
			.setDesc('Skip protected lines when absolutely indenting or unindenting blocks.')
			.addToggle((toggle) => {
				toggle.setValue(this.host.pluginSettings.protectOnIndent).onChange((value) => {
					this.host.pluginSettings.protectOnIndent = value;
					this.host.scheduleSaveSettings();
				});
			});

		new Setting(containerEl).setName('Protection rules').setHeading();

		new Setting(containerEl)
			.setName('Custom rules')
			.setDesc('Define custom lines or asymmetric blocks to skip when wrapping in quotes.')
			.addButton((button) => {
				button
					.setButtonText('Add rule')
					.setCta()
					.onClick(() => {
						new ProtectionRuleModal(this.app, null, (newRule) => {
							this.host.pluginSettings.rules.push(newRule);
							this.host.scheduleSaveSettings();
							this.render();
						}).open();
					});
			});

		const { rules } = this.host.pluginSettings;
		if (rules.length === 0) {
			containerEl.createDiv({
				cls: 'setting-item-description',
				text: 'No protection rules configured. Select Add rule to create one.',
			});
			return;
		}

		for (let i = 0; i < rules.length; i++) {
			const rule = rules[i];
			if (!rule) {
				continue;
			}
			const displayName = rule.name.trim() || rule.pattern.trim() || 'Untitled rule';
			new Setting(containerEl)
				.setName(displayName)
				.setDesc(formatRuleSummary(rule))
				.addToggle((toggle) => {
					toggle.setValue(rule.enabled).onChange((value) => {
						rule.enabled = value;
						this.host.scheduleSaveSettings();
					});
				})
				.addButton((button) => {
					setIcon(button.buttonEl, 'pencil');
					button.onClick(() => {
						new ProtectionRuleModal(this.app, rule, (updated) => {
							this.host.pluginSettings.rules[i] = updated;
							this.host.scheduleSaveSettings();
							this.render();
						}).open();
					});
					button.buttonEl.setAttr('aria-label', 'Edit rule');
					button.buttonEl.setAttr('title', 'Edit rule');
				})
				.addButton((button) => {
					setIcon(button.buttonEl, 'trash');
					button.onClick(() => {
						this.host.pluginSettings.rules.splice(i, 1);
						this.host.scheduleSaveSettings();
						this.render();
					});
					button.buttonEl.addClass('mod-warning');
					button.buttonEl.setAttr('aria-label', 'Delete rule');
					button.buttonEl.setAttr('title', 'Delete rule');
				});
		}
	}
}
