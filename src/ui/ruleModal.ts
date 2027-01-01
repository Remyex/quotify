import { App, ButtonComponent, Modal, Setting } from 'obsidian';
import { validateProtectionRule } from '../protection';
import {
	PROTECTION_RULE_KINDS,
	ProtectionRule,
	ProtectionRuleKind,
	RULE_KIND_LABELS,
} from '../types';

export function createRuleId(): string {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class ProtectionRuleModal extends Modal {
	private name: string;
	private kind: ProtectionRuleKind;
	private pattern: string;
	private endPattern: string;
	private exactEndLine: boolean;
	private caseSensitive: boolean;
	private readonly enabled: boolean;
	private readonly ruleId: string;
	private readonly isEdit: boolean;
	private readonly onSubmit: (rule: ProtectionRule) => void;

	private errorEl: HTMLElement | null = null;
	private saveButton: ButtonComponent | null = null;
	private patternSetting: Setting | null = null;
	private endPatternSetting: Setting | null = null;
	private exactEndLineSetting: Setting | null = null;

	constructor(
		app: App,
		existingRule: ProtectionRule | null,
		onSubmit: (rule: ProtectionRule) => void,
	) {
		super(app);
		this.isEdit = existingRule !== null;
		this.ruleId = existingRule?.id ?? createRuleId();
		this.enabled = existingRule?.enabled ?? true;
		this.name = existingRule?.name ?? '';
		this.kind = existingRule?.kind ?? 'prefix';
		this.pattern = existingRule?.pattern ?? '';
		this.endPattern = existingRule?.endPattern ?? '';
		this.exactEndLine = existingRule?.exactEndLine ?? false;
		this.caseSensitive = existingRule?.caseSensitive ?? false;
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();

		new Setting(contentEl)
			.setName(this.isEdit ? 'Edit protection rule' : 'Add protection rule')
			.setHeading();

		new Setting(contentEl)
			.setName('Name')
			.setDesc('Optional label shown in the rules list.')
			.addText((text) => {
				text
					.setPlaceholder('Optional label')
					.setValue(this.name)
					.onChange((value) => {
						this.name = value;
					});
			});

		new Setting(contentEl)
			.setName('Match type')
			.setDesc('Choose how Quotify matches protected lines.')
			.addDropdown((dropdown) => {
				for (const kind of PROTECTION_RULE_KINDS) {
					dropdown.addOption(kind, RULE_KIND_LABELS[kind]);
				}
				dropdown.setValue(this.kind).onChange((value) => {
					this.kind = value as ProtectionRuleKind;
					this.updateVisibility();
					this.updateValidation();
				});
			});

		this.patternSetting = new Setting(contentEl)
			.setName(this.kind === 'block' ? 'Start marker' : 'Pattern')
			.setDesc(this.getPatternDescription())
			.addText((text) => {
				text
					.setPlaceholder(this.getPatternPlaceholder())
					.setValue(this.pattern)
					.onChange((value) => {
						this.pattern = value;
						this.updateValidation();
					});
			});

		this.endPatternSetting = new Setting(contentEl)
			.setName('End marker')
			.setDesc('Must differ from the start marker. Symmetric block rules are not supported.')
			.addText((text) => {
				text
					.setPlaceholder('Closing marker')
					.setValue(this.endPattern)
					.onChange((value) => {
						this.endPattern = value;
						this.updateValidation();
					});
			});

		this.exactEndLineSetting = new Setting(contentEl)
			.setName('End marker on its own line')
			.setDesc('Only close the block when the trimmed line equals the end marker.')
			.addToggle((toggle) => {
				toggle.setValue(this.exactEndLine).onChange((value) => {
					this.exactEndLine = value;
				});
			});

		new Setting(contentEl)
			.setName('Case-sensitive')
			.setDesc('Distinguish uppercase and lowercase letters when matching.')
			.addToggle((toggle) => {
				toggle.setValue(this.caseSensitive).onChange((value) => {
					this.caseSensitive = value;
					this.updateValidation();
				});
			});

		this.errorEl = contentEl.createDiv({ cls: 'setting-item-description mod-warning' });
		this.errorEl.setAttr('role', 'alert');

		new Setting(contentEl)
			.addButton((button) => {
				button.setButtonText('Cancel').onClick(() => {
					this.close();
				});
			})
			.addButton((button) => {
				this.saveButton = button;
				button
					.setButtonText('Save')
					.setCta()
					.onClick(() => {
						this.handleSave();
					});
			});

		this.updateVisibility();
		this.updateValidation();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private getPatternDescription(): string {
		if (this.kind === 'block') {
			return 'Text at the beginning of a trimmed line that opens the protected block.';
		}
		if (this.kind === 'exact') {
			return 'Full trimmed line that must match exactly.';
		}
		if (this.kind === 'regex') {
			return 'JavaScript regular expression tested against each trimmed line.';
		}
		return 'Text at the beginning of a trimmed line.';
	}

	private getPatternPlaceholder(): string {
		if (this.kind === 'block') {
			return 'Opening marker';
		}
		if (this.kind === 'regex') {
			return 'Regular expression';
		}
		return 'Text to match';
	}

	private updateVisibility(): void {
		if (this.patternSetting) {
			this.patternSetting.setName(this.kind === 'block' ? 'Start marker' : 'Pattern');
			this.patternSetting.setDesc(this.getPatternDescription());
			const input = this.patternSetting.controlEl.querySelector('input');
			if (input) {
				input.setAttr('placeholder', this.getPatternPlaceholder());
			}
		}
		if (this.endPatternSetting) {
			this.endPatternSetting.settingEl.toggle(this.kind === 'block');
		}
		if (this.exactEndLineSetting) {
			this.exactEndLineSetting.settingEl.toggle(this.kind === 'block');
		}
	}

	private updateValidation(): boolean {
		const validation = validateProtectionRule({
			kind: this.kind,
			pattern: this.pattern,
			endPattern: this.kind === 'block' ? this.endPattern : undefined,
			caseSensitive: this.caseSensitive,
		});

		if (this.errorEl) {
			this.errorEl.setText(validation.valid ? '' : (validation.error ?? 'Invalid rule.'));
			this.errorEl.toggle(!validation.valid);
		}
		if (this.saveButton) {
			this.saveButton.buttonEl.disabled = !validation.valid;
		}
		return validation.valid;
	}

	private handleSave(): void {
		if (!this.updateValidation()) {
			return;
		}
		const trimmedPattern = this.pattern.trim();
		const rule: ProtectionRule = {
			id: this.ruleId,
			name: this.name.trim(),
			enabled: this.enabled,
			kind: this.kind,
			pattern: this.kind === 'regex' ? this.pattern : trimmedPattern,
			caseSensitive: this.caseSensitive,
		};
		if (this.kind === 'block') {
			rule.endPattern = this.endPattern.trim();
			rule.exactEndLine = this.exactEndLine;
		}
		this.onSubmit(rule);
		this.close();
	}
}
