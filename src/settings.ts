import { App, Plugin, PluginSettingTab, setIcon, Setting } from 'obsidian';
import { isRuleKind, validateProtectionRule } from './protection';
import { ProtectionRule, QuotifySettings } from './types';
import { createRuleId, ProtectionRuleModal } from './ui/ruleModal';
import {
	getRuleFilterCounts,
	getRuleMetaLabel,
	getSearchPlaceholder,
	getSearchScopeLabel,
	getSearchTerms,
	getSortButtonLabel,
	getVisibleRules,
	RuleFilterMode,
	RuleSearchScope,
	RuleSortDirection,
	RuleSortField,
} from './ui/rulesTableData';
import { openRuleSearchScopeMenu, openRuleSortMenu } from './ui/rulesTableMenus';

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

const FILTER_DEFS: ReadonlyArray<{ mode: RuleFilterMode; label: string }> = [
	{ mode: 'all', label: 'All' },
	{ mode: 'enabled', label: 'Enabled' },
	{ mode: 'disabled', label: 'Disabled' },
	{ mode: 'prefix', label: 'Prefix' },
	{ mode: 'exact', label: 'Exact' },
	{ mode: 'regex', label: 'Regex' },
	{ mode: 'block', label: 'Block' },
];

export interface QuotifySettingsHost {
	pluginSettings: QuotifySettings;
	scheduleSaveSettings(): void;
	flushSaveSettings(): Promise<void>;
}

export class QuotifySettingTab extends PluginSettingTab {
	private readonly host: QuotifySettingsHost;

	private filterMode: RuleFilterMode = 'all';
	private searchQuery = '';
	private searchScope: RuleSearchScope = 'all';
	private sortField: RuleSortField = 'order';
	private sortDirection: RuleSortDirection = 'asc';

	private searchInputEl: HTMLInputElement | null = null;
	private clearBtnEl: HTMLButtonElement | null = null;
	private scopeBtnEl: HTMLButtonElement | null = null;
	private sortBtnEl: HTMLButtonElement | null = null;
	private filtersEl: HTMLElement | null = null;
	private tableWrapEl: HTMLElement | null = null;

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

		const rulesHeader = containerEl.createDiv({ cls: 'quotify-section-header' });
		const rulesHeaderText = rulesHeader.createDiv({ cls: 'quotify-section-header-text' });
		new Setting(rulesHeaderText).setName('Protection rules').setHeading();
		rulesHeaderText.createDiv({
			cls: 'quotify-section-intro',
			text: 'Define custom lines or asymmetric blocks to skip when protection is applied.',
		});

		const addRuleBtn = rulesHeader.createEl('button', {
			type: 'button',
			cls: 'mod-cta quotify-add-rule-btn',
			text: 'Add rule',
		});
		addRuleBtn.addEventListener('click', () => {
			new ProtectionRuleModal(this.app, null, (newRule) => {
				this.host.pluginSettings.rules.push(newRule);
				this.host.scheduleSaveSettings();
				this.refreshTableSection();
			}).open();
		});

		this.renderToolbar(containerEl);
		this.tableWrapEl = containerEl.createDiv({ cls: 'quotify-table-wrap' });
		this.refreshTableSection();
	}

	private renderToolbar(parentEl: HTMLElement): void {
		const toolbar = parentEl.createDiv({ cls: 'quotify-toolbar' });

		const searchRow = toolbar.createDiv({ cls: 'quotify-search-row' });
		const searchWrap = searchRow.createDiv({ cls: 'quotify-search-wrap' });

		this.searchInputEl = searchWrap.createEl('input', {
			type: 'text',
			cls: 'quotify-search',
			attr: {
				placeholder: getSearchPlaceholder(this.searchScope),
				'aria-label': 'Search protection rules',
			},
		});
		this.searchInputEl.value = this.searchQuery;
		this.searchInputEl.addEventListener('input', () => {
			this.searchQuery = this.searchInputEl?.value ?? '';
			this.updateClearButton();
			this.renderTable();
		});

		this.clearBtnEl = searchWrap.createEl('button', {
			type: 'button',
			cls: 'clickable-icon quotify-search-clear',
			attr: {
				'aria-label': 'Clear search',
				title: 'Clear search',
			},
		});
		setIcon(this.clearBtnEl, 'x');
		this.clearBtnEl.addEventListener('click', () => {
			this.searchQuery = '';
			if (this.searchInputEl) {
				this.searchInputEl.value = '';
				this.searchInputEl.focus();
			}
			this.updateClearButton();
			this.renderTable();
		});
		this.updateClearButton();

		this.scopeBtnEl = searchRow.createEl('button', {
			type: 'button',
			cls: 'clickable-icon quotify-scope-btn',
			attr: {
				'aria-label': getSearchScopeLabel(this.searchScope),
				title: getSearchScopeLabel(this.searchScope),
			},
		});
		setIcon(this.scopeBtnEl, 'sliders-horizontal');
		this.scopeBtnEl.addEventListener('click', (event) => {
			openRuleSearchScopeMenu(event, this.searchScope, (scope) => {
				this.searchScope = scope;
				this.updateSearchScopeUi();
				this.renderTable();
			});
		});

		const filterBar = toolbar.createDiv({ cls: 'quotify-filter-bar' });
		this.filtersEl = filterBar.createDiv({ cls: 'quotify-filters' });

		const filterActions = filterBar.createDiv({ cls: 'quotify-filter-actions' });
		this.sortBtnEl = filterActions.createEl('button', {
			type: 'button',
			cls: 'clickable-icon quotify-sort-btn',
		});
		setIcon(this.sortBtnEl, 'arrow-up-down');
		this.updateSortButtonUi();
		this.sortBtnEl.addEventListener('click', (event) => {
			openRuleSortMenu(
				event,
				this.sortField,
				this.sortDirection,
				(field) => {
					this.sortField = field;
					this.updateSortButtonUi();
					this.renderTable();
				},
				(direction) => {
					this.sortDirection = direction;
					this.updateSortButtonUi();
					this.renderTable();
				},
			);
		});
	}

	private updateClearButton(): void {
		this.clearBtnEl?.toggleClass('is-visible', this.searchQuery.length > 0);
	}

	private updateSearchScopeUi(): void {
		const label = getSearchScopeLabel(this.searchScope);
		this.scopeBtnEl?.setAttr('aria-label', label);
		this.scopeBtnEl?.setAttr('title', label);
		this.searchInputEl?.setAttr('placeholder', getSearchPlaceholder(this.searchScope));
	}

	private updateSortButtonUi(): void {
		const label = getSortButtonLabel(this.sortField, this.sortDirection);
		this.sortBtnEl?.setAttr('aria-label', label);
		this.sortBtnEl?.setAttr('title', label);
	}

	private refreshTableSection(): void {
		this.renderFilterButtons();
		this.renderTable();
	}

	private renderFilterButtons(): void {
		if (!this.filtersEl) {
			return;
		}
		this.filtersEl.empty();

		const counts = getRuleFilterCounts(this.host.pluginSettings.rules);
		for (const def of FILTER_DEFS) {
			const count = counts[def.mode];
			const btn = this.filtersEl.createEl('button', {
				type: 'button',
				cls: 'quotify-filter-btn',
				text: `${def.label} (${count})`,
			});
			btn.toggleClass('is-active', this.filterMode === def.mode);
			btn.addEventListener('click', () => {
				this.filterMode = def.mode;
				this.refreshTableSection();
			});
		}
	}

	private renderTable(): void {
		if (!this.tableWrapEl) {
			return;
		}
		this.tableWrapEl.empty();

		const allRules = this.host.pluginSettings.rules;
		if (allRules.length === 0) {
			this.tableWrapEl.createDiv({
				cls: 'quotify-empty',
				text: 'No protection rules configured. Select Add rule to create one.',
			});
			return;
		}

		const terms = getSearchTerms(this.searchQuery);
		const rows = getVisibleRules(
			allRules,
			this.filterMode,
			terms,
			this.searchScope,
			this.sortField,
			this.sortDirection,
		);

		if (rows.length === 0) {
			this.tableWrapEl.createDiv({
				cls: 'quotify-empty',
				text: 'No matching rules found.',
			});
			return;
		}

		const table = this.tableWrapEl.createEl('table', { cls: 'quotify-table' });
		const thead = table.createEl('thead');
		const headerRow = thead.createEl('tr');
		headerRow.createEl('th', { cls: 'quotify-col-rule', text: 'Rule' });
		headerRow.createEl('th', { cls: 'quotify-col-pattern', text: 'Pattern' });
		headerRow.createEl('th', { cls: 'quotify-col-actions', text: 'Actions' });

		const tbody = table.createEl('tbody');
		for (const rowData of rows) {
			const { rule, originalIndex, displayName, patternText } = rowData;
			const tr = tbody.createEl('tr');
			tr.toggleClass('is-disabled', !rule.enabled);

			const ruleCell = tr.createEl('td', { cls: 'quotify-cell-rule' });
			ruleCell.createDiv({ cls: 'quotify-rule-name', text: displayName });

			const validation = validateProtectionRule(rule);
			const metaEl = ruleCell.createDiv({
				cls: 'quotify-rule-meta',
				text: getRuleMetaLabel(rule),
			});
			if (!validation.valid) {
				metaEl.addClass('is-invalid');
				ruleCell.createDiv({
					cls: 'quotify-rule-invalid',
					text: `Invalid: ${validation.error ?? ''}`,
				});
			}

			const patternCell = tr.createEl('td', { cls: 'quotify-cell-pattern' });
			patternCell.createDiv({ cls: 'quotify-pattern-text', text: patternText });

			const actionsCell = tr.createEl('td', { cls: 'quotify-cell-actions' });
			const actions = actionsCell.createDiv({ cls: 'quotify-actions' });

			const toggleEl = actions.createDiv({
				cls: 'checkbox-container quotify-rule-toggle',
				attr: {
					role: 'switch',
					tabindex: '0',
					'aria-checked': String(rule.enabled),
					'aria-label': rule.enabled ? `Disable ${displayName}` : `Enable ${displayName}`,
					title: rule.enabled ? 'Disable rule' : 'Enable rule',
				},
			});
			toggleEl.toggleClass('is-enabled', rule.enabled);
			const flipRule = (): void => {
				rule.enabled = !rule.enabled;
				this.host.scheduleSaveSettings();
				this.refreshTableSection();
			};
			toggleEl.addEventListener('click', flipRule);
			toggleEl.addEventListener('keydown', (event: KeyboardEvent) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					flipRule();
				}
			});

			const editBtn = actions.createEl('button', {
				type: 'button',
				cls: 'clickable-icon quotify-action-btn',
				attr: {
					'aria-label': 'Edit rule',
					title: 'Edit rule',
				},
			});
			setIcon(editBtn, 'pencil');
			editBtn.addEventListener('click', () => {
				new ProtectionRuleModal(this.app, rule, (updated) => {
					this.host.pluginSettings.rules[originalIndex] = updated;
					this.host.scheduleSaveSettings();
					this.refreshTableSection();
				}).open();
			});

			const deleteBtn = actions.createEl('button', {
				type: 'button',
				cls: 'clickable-icon quotify-action-btn quotify-delete-btn',
				attr: {
					'aria-label': 'Delete rule',
					title: 'Delete rule',
				},
			});
			setIcon(deleteBtn, 'trash');
			deleteBtn.addEventListener('click', () => {
				this.host.pluginSettings.rules.splice(originalIndex, 1);
				this.host.scheduleSaveSettings();
				this.refreshTableSection();
			});
		}
	}
}
