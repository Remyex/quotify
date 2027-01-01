import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const moduleCache = new Map();

/**
 * Compiles a pure TypeScript module in-memory with esbuild (no disk artifacts)
 * and evaluates it as CommonJS so pure logic can be tested directly in Node.
 */
export function loadTsModule(relativeEntryPoint) {
	const resolved = path.resolve(process.cwd(), relativeEntryPoint);
	if (moduleCache.has(resolved)) {
		return moduleCache.get(resolved);
	}

	const bundle = esbuild.buildSync({
		entryPoints: [resolved],
		bundle: true,
		format: 'cjs',
		write: false,
		target: 'es2021',
	});

	const mod = { exports: {} };
	new Function('module', 'exports', bundle.outputFiles[0].text)(mod, mod.exports);
	moduleCache.set(resolved, mod.exports);
	return mod.exports;
}

/**
 * Creates a DocumentLineReader backed by a plain string.
 */
export function createLineReader(text) {
	const lines = text.split('\n');
	return {
		lineCount: lines.length,
		getLine: (index) => lines[index] ?? '',
	};
}

/**
 * Creates a faithful mock Obsidian Editor supporting multi-cursor selections,
 * range bounds validation, and write counting (to assert no-op Undo safety).
 */
export function createMockEditor(text, selections) {
	let doc = text.split('\n');
	let sels = selections.map((sel) => ({
		anchor: { ...sel.anchor },
		head: { ...(sel.head ?? sel.anchor) },
	}));
	let writes = 0;
	const writeLog = [];

	const posToIdx = (pos) => {
		assert.ok(
			pos.line >= 0 && pos.line < doc.length,
			`Position line ${pos.line} out of bounds (0..${doc.length - 1})`,
		);
		const lineLen = doc[pos.line].length;
		assert.ok(
			pos.ch >= 0 && pos.ch <= lineLen,
			`Position ch ${pos.ch} out of bounds on line ${pos.line} (0..${lineLen})`,
		);
		let offset = 0;
		for (let i = 0; i < pos.line; i++) {
			offset += doc[i].length + 1;
		}
		return offset + pos.ch;
	};

	return {
		getText: () => doc.join('\n'),
		getLines: () => doc.slice(),
		getSelections: () =>
			sels.map((sel) => ({ anchor: { ...sel.anchor }, head: { ...sel.head } })),
		getWrites: () => writes,
		getWriteLog: () => writeLog.slice(),
		lineCount: () => doc.length,
		listSelections: () =>
			sels.map((sel) => ({ anchor: { ...sel.anchor }, head: { ...sel.head } })),
		setSelections: (next) => {
			assert.ok(Array.isArray(next) && next.length > 0, 'setSelections requires a non-empty array');
			sels = next.map((sel) => ({
				anchor: { ...sel.anchor },
				head: { ...(sel.head ?? sel.anchor) },
			}));
		},
		getLine: (n) => doc[n],
		replaceRange: (replacement, from, to) => {
			const startIdx = posToIdx(from);
			const endIdx = posToIdx(to);
			assert.ok(startIdx <= endIdx, 'replaceRange from must not be after to');
			writes++;
			writeLog.push({ replacement, from: { ...from }, to: { ...to } });
			const full = doc.join('\n');
			doc = (full.slice(0, startIdx) + replacement + full.slice(endIdx)).split('\n');
		},
	};
}

/**
 * Loads the production CJS bundle `./main.js` inside a stubbed Obsidian environment
 * so integration tests exercise the exact artifact shipped to users.
 */
export async function createCompiledPluginHarness(options = {}) {
	const bundlePath = path.resolve(process.cwd(), 'main.js');
	assert.ok(
		fs.existsSync(bundlePath),
		'main.js does not exist; run `npm run build` before running tests.',
	);

	if (typeof globalThis.window === 'undefined') {
		globalThis.window = {
			setTimeout: (...args) => setTimeout(...args),
			clearTimeout: (id) => clearTimeout(id),
		};
	}

	const code = fs.readFileSync(bundlePath, 'utf8');
	const commands = new Map();
	const settingTabs = [];
	const notices = [];
	const savedSnapshots = [];
	const loadDataImpl =
		typeof options.loadData === 'function'
			? options.loadData
			: async () => options.initialData ?? null;
	const saveDataImpl =
		typeof options.saveData === 'function'
			? options.saveData
			: async (data) => {
					savedSnapshots.push(data);
				};

	class StubPlugin {
		constructor(app, manifest) {
			this.app = app;
			this.manifest = manifest;
		}
		addCommand(cmd) {
			commands.set(cmd.id, cmd);
			return cmd;
		}
		addSettingTab(tab) {
			settingTabs.push(tab);
		}
		loadData() {
			return loadDataImpl();
		}
		saveData(data) {
			return saveDataImpl(data);
		}
	}

	class StubPluginSettingTab {
		constructor(app, plugin) {
			this.app = app;
			this.plugin = plugin;
			this.containerEl = { empty() {} };
		}
	}

	class StubModal {
		constructor(app) {
			this.app = app;
			this.modalEl = { addClass() {}, removeClass() {} };
			this.titleEl = { setText() {} };
			this.contentEl = { empty() {} };
		}
		open() {}
		close() {}
	}

	class StubNotice {
		constructor(message) {
			notices.push(message);
		}
	}

	class StubSetting {
		setName() {
			return this;
		}
		setHeading() {
			return this;
		}
		setDesc() {
			return this;
		}
		addText() {
			return this;
		}
		addTextArea() {
			return this;
		}
		addToggle() {
			return this;
		}
		addButton() {
			return this;
		}
		addDropdown() {
			return this;
		}
	}

	class StubMenu {
		addItem() {
			return this;
		}
		addSeparator() {
			return this;
		}
		showAtMouseEvent() {}
	}

	const mod = { exports: {} };
	const stubRequire = (id) => {
		if (id === 'obsidian') {
			return {
				Plugin: StubPlugin,
				PluginSettingTab: StubPluginSettingTab,
				Modal: StubModal,
				Notice: StubNotice,
				Setting: StubSetting,
				Menu: StubMenu,
				ButtonComponent: class {},
				setIcon: () => {},
			};
		}
		throw new Error(`Unexpected runtime require from main.js: ${id}`);
	};

	new Function('require', 'module', 'exports', code)(stubRequire, mod, mod.exports);

	const PluginClass = mod.exports.default;
	assert.equal(typeof PluginClass, 'function', 'main.js must default-export the plugin class');

	const plugin = new PluginClass({}, { id: 'quotify', name: 'Quotify', version: '1.0.0' });
	await plugin.onload();

	return {
		plugin,
		commands,
		settingTabs,
		notices,
		savedSnapshots,
		runCommand(id, editor) {
			const cmd = commands.get(id);
			assert.ok(cmd, `Command '${id}' not registered`);
			cmd.editorCallback(editor, {});
		},
	};
}
