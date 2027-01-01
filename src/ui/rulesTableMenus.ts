import { Menu } from 'obsidian';
import type { RuleSearchScope, RuleSortDirection, RuleSortField } from './rulesTableData';

export function openRuleSortMenu(
	event: MouseEvent,
	currentField: RuleSortField,
	currentDirection: RuleSortDirection,
	onSelectField: (field: RuleSortField) => void,
	onSelectDirection: (direction: RuleSortDirection) => void,
): void {
	const menu = new Menu();

	const addFieldItem = (field: RuleSortField, title: string): void => {
		menu.addItem((item) => {
			item.setTitle(title)
				.setChecked(currentField === field)
				.onClick(() => onSelectField(field));
		});
	};

	addFieldItem('order', 'Order added');
	addFieldItem('name', 'Name');
	addFieldItem('pattern', 'Pattern');
	addFieldItem('kind', 'Type');
	addFieldItem('enabled', 'Status');

	menu.addSeparator();

	menu.addItem((item) => {
		item.setTitle('Ascending')
			.setChecked(currentDirection === 'asc')
			.onClick(() => onSelectDirection('asc'));
	});

	menu.addItem((item) => {
		item.setTitle('Descending')
			.setChecked(currentDirection === 'desc')
			.onClick(() => onSelectDirection('desc'));
	});

	menu.showAtMouseEvent(event);
}

export function openRuleSearchScopeMenu(
	event: MouseEvent,
	currentScope: RuleSearchScope,
	onSelectScope: (scope: RuleSearchScope) => void,
): void {
	const menu = new Menu();

	const addScopeItem = (scope: RuleSearchScope, title: string): void => {
		menu.addItem((item) => {
			item.setTitle(title)
				.setChecked(currentScope === scope)
				.onClick(() => onSelectScope(scope));
		});
	};

	addScopeItem('all', 'All fields');
	addScopeItem('name', 'Name');
	addScopeItem('pattern', 'Pattern');
	addScopeItem('kind', 'Type');

	menu.showAtMouseEvent(event);
}
