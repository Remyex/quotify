import { App, ButtonComponent, Modal, Setting, TextAreaComponent, TextComponent } from 'obsidian';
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

	private nameInput: TextComponent | null = null;
	private patternInput: TextAreaComponent | null = null;
	private patternSetting: Setting | null = null;
	private endPatternSetting: Setting | null = null;
	private exactEndLineSetting: Setting | null = null;
	private errorEl: HTMLElement | null = null;
	private saveButton: ButtonComponent | null = null;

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
		const { modalEl, titleEl, contentEl } = this;
		modalEl.addClass('quotify-rule-modal');
		titleEl.setText(this.isEdit ? 'Edit protection rule' : 'Add protection rule');
		contentEl.empty();

		const nameSetting = new Setting(contentEl)
			.setName('Name')
			.setDesc('Optional label shown in the rules list.')
			.addText((text) => {
				this.nameInput = text;
				text
					.setPlaceholder('Optional label')
					.setValue(this.name)
					.onChange((value) => {
						this.name = value;
					});
				this.bindEnterToSave(text.inputEl);
			});
		nameSetting.settingEl.addClass('quotify-field-stacked');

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
			.addTextArea((area) => {
				this.patternInput = area;
				area
					.setPlaceholder(this.getPatternPlaceholder())
					.setValue(this.pattern)
					.onChange((value) => {
						const cleaned = this.stripNewlines(value, area);
						this.pattern = cleaned;
						this.updateValidation();
					});
				area.inputEl.rows = 2;
				area.inputEl.addClass('quotify-input-mono');
				area.inputEl.setAttr('spellcheck', 'false');
				this.bindEnterToSave(area.inputEl);
			});
		this.patternSetting.settingEl.addClass('quotify-field-stacked');

		this.endPatternSetting = new Setting(contentEl)
			.setName('End marker')
			.setDesc('Must differ from the start marker. Symmetric block rules are not supported.')
			.addTextArea((area) => {
				area
					.setPlaceholder('Closing marker')
					.setValue(this.endPattern)
					.onChange((value) => {
						const cleaned = this.stripNewlines(value, area);
						this.endPattern = cleaned;
						this.updateValidation();
					});
				area.inputEl.rows = 2;
				area.inputEl.addClass('quotify-input-mono');
				area.inputEl.setAttr('spellcheck', 'false');
				this.bindEnterToSave(area.inputEl);
			});
		this.endPatternSetting.settingEl.addClass('quotify-field-stacked');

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

		this.errorEl = contentEl.createDiv({ cls: 'quotify-rule-error' });
		this.errorEl.setAttr('role', 'alert');

		const footerEl = contentEl.createDiv({ cls: 'quotify-rule-footer' });
		new ButtonComponent(footerEl).setButtonText('Cancel').onClick(() => {
			this.close();
		});
		this.saveButton = new ButtonComponent(footerEl)
			.setButtonText('Save')
			.setCta()
			.onClick(() => {
				this.handleSave();
			});

		this.updateVisibility();
		this.updateValidation();

		const focusTarget = this.isEdit ? this.patternInput?.inputEl : this.nameInput?.inputEl;
		focusTarget?.focus();
	}

	onClose(): void {
		this.modalEl.removeClass('quotify-rule-modal');
		this.contentEl.empty();
	}

	private stripNewlines(value: string, area: TextAreaComponent): string {
		if (!/[\r\n]/.test(value)) {
			return value;
		}
		const cleaned = value.replace(/[\r\n]+/g, '');
		area.setValue(cleaned);
		return cleaned;
	}

	private bindEnterToSave(el: HTMLElement): void {
		el.addEventListener('keydown', (event: KeyboardEvent) => {
			if (event.key === 'Enter' && !event.isComposing) {
				event.preventDefault();
				this.handleSave();
			}
		});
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
			if (this.patternInput) {
				this.patternInput.inputEl.setAttr('placeholder', this.getPatternPlaceholder());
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
