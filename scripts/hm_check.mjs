// hm_check.mjs: reads `hm` invocations out of skill files and checks each against an inventory of
// the commands and options the released `hm` reports (see hm_inventory.mjs).
//
// An invocation is `hm` (or `hm.exe`, `./hm`) followed by a space, inside a fenced code block or
// inline code in Markdown, or anywhere in a shell script or YAML file. Its operands are the words,
// placeholders (`<dir>`, `GAME_ID`), paths and quoted values before its first option; its options
// are every `--name` token up to a shell separator.

// `hm` as a command: not part of a longer name (`hm.json`, `HM_TOKEN`, `/hm/releases/`).
const HM = /(?<![\w.\-/\\@$])(?:\.{1,2}[\\/])?hm(?:\.exe)?(?=\s|$)/g;
// A quoted value, a placeholder that may hold spaces (`<operation id>`), or any other run.
const TOKEN = /"(?:\\.|[^"\\])*"|'[^']*'|<[^<>\s][^<>\n]*>|\S+/g;
const COMMAND_WORD = /^[a-z][a-z0-9-]*$/;
const OPTION = /^(--[a-z][a-z0-9-]*)(?:=.*)?$/;
const SEPARATOR = /^(?:\|\|?|&&?|;|\d?>>?|#|\))/;
// A line continued onto the next one, in sh (\), PowerShell (`) or cmd (^).
const CONTINUED = /\s[\\`^]$/;
// A fence line: its marker (three or more backticks or tildes) and what follows the marker.
const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
// A usage line's placeholder for options, such as `[options]`; not an operand.
const OPTIONS_PLACEHOLDER = /^\[[a-z ]+\]$/;
// Inline code that is an option on its own, such as `--make-live=false`.
const STANDALONE_OPTION = /^(--[a-z][a-z0-9-]*)(?:[=\s]|$)/;

// The code in a file, as [{ code, index, inline }], index being where the code starts in text.
// Markdown gives each fenced line (continuations joined within its block) and each inline code
// span; any other file is code throughout.
export function codeIn(text, markdown = true) {
	const lines = [];
	let offset = 0;
	for (const line of text.split("\n")) {
		lines.push({ line, index: offset });
		offset += line.length + 1;
	}
	if (!markdown) {
		return joinContinued(lines);
	}
	const fenced = [];
	let prose = "";
	let block = null;
	for (const { line, index } of lines) {
		const fence = line.match(FENCE);
		if (block && fence && closes(fence, block.marker)) {
			fenced.push(...joinContinued(block.lines));
			block = null;
		} else if (block) {
			block.lines.push({ line, index });
		} else if (fence) {
			block = { marker: fence[1], lines: [] };
		} else {
			prose += line + "\n";
			continue;
		}
		prose += " ".repeat(line.length) + "\n";
	}
	if (block) {
		fenced.push(...joinContinued(block.lines));
	}
	const inline = [...prose.matchAll(/`([^`\n]+)`/g)].map((m) => ({ code: m[1], index: m.index + 1, inline: true }));
	return [...fenced, ...inline].sort((a, b) => a.index - b.index);
}

// Whether a fence line closes the block its opening marker started: the same character, at least
// as many of it, and nothing after it.
function closes([, marker, rest], opening) {
	return marker[0] === opening[0] && marker.length >= opening.length && rest.trim() === "";
}

function joinContinued(lines) {
	const out = [];
	let pending = null;
	for (const { line, index } of lines) {
		const code = pending ? pending.code + " " + line.trim() : line;
		const start = pending ? pending.index : index;
		if (CONTINUED.test(code)) {
			pending = { code: code.replace(CONTINUED, ""), index: start };
		} else {
			out.push({ code, index: start });
			pending = null;
		}
	}
	if (pending) {
		out.push(pending);
	}
	return out;
}

// Every `hm` invocation in the file, as [{ index, operands, options }].
export function invocations(text, markdown = true) {
	const found = [];
	for (const { code, index } of codeIn(text, markdown)) {
		for (const m of code.matchAll(HM)) {
			const operands = [];
			const options = [];
			for (const token of code.slice(m.index + m[0].length).match(TOKEN) ?? []) {
				if (SEPARATOR.test(token)) {
					break;
				}
				const bare = token.replace(/[;)]+$/, "");
				const option = bare.match(OPTION);
				if (option) {
					options.push(option[1]);
				} else if (!options.length && !OPTIONS_PLACEHOLDER.test(bare)) {
					operands.push(bare);
				}
				if (bare !== token) {
					break;
				}
			}
			found.push({ index: index + m.index, operands, options });
		}
	}
	return found;
}

function leadingWords(operands) {
	const end = operands.findIndex((operand) => !COMMAND_WORD.test(operand));
	return end < 0 ? operands : operands.slice(0, end);
}

function isGroup(path, inventory) {
	return [...inventory.commands.keys()].some((name) => name.startsWith(path + " "));
}

// What an invocation's operands name: { kind, path, command, positionals }, kind being "command"
// (an hm command or alias), "group" (the leading words of commands, such as `versions`), "none"
// (no command words, as in `hm --version` or `hm <command>`) or "unknown".
export function resolve(operands, inventory) {
	const words = leadingWords(operands);
	for (let n = words.length; n > 0; n--) {
		const path = words.slice(0, n).join(" ");
		const command = inventory.commands.get(inventory.aliases.get(path) ?? path);
		if (command) {
			return { kind: "command", path, command, positionals: operands.slice(n) };
		}
	}
	for (let n = words.length; n > 0; n--) {
		const path = words.slice(0, n).join(" ");
		if (isGroup(path, inventory)) {
			return { kind: "group", path, positionals: operands.slice(n) };
		}
	}
	return { kind: words.length ? "unknown" : "none", path: words.join(" "), positionals: operands.slice(words.length) };
}

function argumentsProblem(path, limit, positionals) {
	const given = positionals.map((p) => "`" + p + "`").join(" ");
	if (limit === 0) {
		return "`hm " + path + "` takes no arguments, but is given " + given;
	}
	return "`hm " + path + "` takes at most " + limit + (limit === 1 ? " argument" : " arguments") + ", but is given " + given;
}

function everyOption(inventory) {
	return new Set([...inventory.globals, ...[...inventory.commands.values()].flatMap((command) => [...command.options])]);
}

// Inline code in Markdown that is an option no hm command has, as [{ index, message }].
function standaloneOptionProblems(text, inventory) {
	const known = everyOption(inventory);
	const problems = [];
	for (const { code, index, inline } of codeIn(text)) {
		const option = inline && code.trimStart().match(STANDALONE_OPTION);
		if (option && !known.has(option[1])) {
			problems.push({ index, message: option[1] + " isn't an option of any hm command" });
		}
	}
	return problems;
}

// The problems in one file, as [{ index, message }]. A Markdown file that runs hm also has its
// standalone options checked against every hm option.
export function checkHm(text, inventory, markdown = true) {
	const problems = [];
	const found = invocations(text, markdown);
	if (markdown && found.length) {
		problems.push(...standaloneOptionProblems(text, inventory));
	}
	for (const { index, operands, options } of found) {
		const target = resolve(operands, inventory);
		const fail = (message) => problems.push({ index, message });
		if (target.kind === "unknown" || (target.kind === "group" && target.positionals.length)) {
			fail("`hm " + leadingWords(operands).join(" ") + "` isn't an hm command");
			continue;
		}
		if (target.kind === "command" && target.positionals.length > target.command.positionals) {
			fail(argumentsProblem(target.path, target.command.positionals, target.positionals));
		}
		for (const option of options) {
			const known = inventory.globals.has(option) || (target.kind === "command" && target.command.options.has(option));
			if (!known) {
				fail(target.kind === "command" ? "`hm " + target.path + "` has no option " + option : option + " isn't a global option of hm");
			}
		}
	}
	return problems.sort((a, b) => a.index - b.index);
}
