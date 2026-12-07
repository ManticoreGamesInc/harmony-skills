// hm_inventory.mjs: asks an `hm` binary for its commands, their options and how many arguments each
// takes, by running only `hm commands` and `hm help`, with a configuration of its own so it never
// reads or changes the developer's sign-in.

import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const runFile = promisify(execFile);
const QUERIES = new Set(["commands", "help"]);
const QUERY_TIMEOUT_MS = 30_000;
const PARALLEL_QUERIES = 8;
const GLOBAL_OPTIONS_HEADING = /^## Global options\s*$/m;
const OPTION_IN_CODE = /`(--[a-z][a-z0-9-]*)`/g;
const PLACEHOLDER = /<[^<>]+>/g;
const VARIADIC = /\.\.\.\]?(?:\s|$)/;

// How many arguments a usage line such as `hm set [<key> <value>] [options]` allows: one per
// placeholder, unlimited after `...`.
export function positionalLimit(usage) {
	return VARIADIC.test(usage) ? Infinity : (usage.match(PLACEHOLDER) ?? []).length;
}

// The global options the root help's "Global options" table names, such as --json and --help,
// which the discovery output's global_options leaves out.
export function helpGlobalOptions(markdown) {
	const heading = markdown.search(GLOBAL_OPTIONS_HEADING);
	if (heading < 0) {
		return [];
	}
	const rest = markdown.slice(heading).replace(GLOBAL_OPTIONS_HEADING, "");
	const next = rest.search(/^## /m);
	const section = next < 0 ? rest : rest.slice(0, next);
	return [...section.matchAll(OPTION_IN_CODE)].map((m) => m[1]);
}

// The inventory hm_check.mjs checks against, from `hm commands --format json`'s data, each
// command's `hm help <command> --format json` reference (a Map by command name) and the root
// `hm help` Markdown.
export function buildInventory({ version, discovery, references, rootHelp }) {
	const globals = new Set([...(discovery.global_options ?? []).map((option) => option.flag), ...helpGlobalOptions(rootHelp)]);
	const commands = new Map();
	const aliases = new Map();
	for (const { name, aliases: names = [] } of discovery.commands ?? []) {
		const reference = references.get(name);
		if (!reference) {
			throw new Error("no help reference for `hm " + name + "`");
		}
		commands.set(name, {
			options: new Set((reference.options ?? []).map((option) => option.flag)),
			positionals: positionalLimit(reference.usage ?? ""),
		});
		for (const alias of [...names, ...(reference.aliases ?? [])]) {
			aliases.set(alias, name);
		}
	}
	if (!commands.size) {
		throw new Error("hm listed no commands");
	}
	return { version, globals: new Set([...globals].filter(Boolean)), commands, aliases };
}

// base with every HM_ variable removed and hm's configuration and state under home.
export function isolatedEnv(home, base = process.env) {
	const env = Object.fromEntries(Object.entries(base).filter(([key]) => !/^HM_/i.test(key)));
	env.HM_CONFIG_DIR = join(home, "config");
	env.HM_STATE_DIR = join(home, "state");
	mkdirSync(env.HM_CONFIG_DIR, { recursive: true });
	mkdirSync(env.HM_STATE_DIR, { recursive: true });
	return env;
}

// The JSON result of `hm <args>`, run offline through runner (execFile's promise form). Refuses
// anything but `commands` and `help`.
export async function query(binary, env, args, runner = runFile) {
	if (!QUERIES.has(args[0])) {
		throw new Error("refusing to run hm " + args[0]);
	}
	const { stdout } = await runner(binary, [...args, "--format", "json", "--offline"], { env, timeout: QUERY_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
	const result = JSON.parse(stdout);
	if (result.outcome !== "success") {
		throw new Error("hm " + args.join(" ") + " failed: " + (result.error?.message ?? result.outcome));
	}
	return result;
}

async function inBatches(items, size, work) {
	const results = [];
	for (let i = 0; i < items.length; i += size) {
		results.push(...await Promise.all(items.slice(i, i + size).map(work)));
	}
	return results;
}

// Runs the binary's `commands` and `help` and builds the inventory; home holds hm's throwaway
// configuration, and baseEnv is the environment before isolation.
export async function readInventory(binary, home, { runner = runFile, baseEnv = process.env } = {}) {
	const env = isolatedEnv(home, baseEnv);
	const ask = (args) => query(binary, env, args, runner);
	const listed = await ask(["commands"]);
	const root = await ask(["help"]);
	const names = (listed.data.commands ?? []).map((command) => command.name);
	const references = new Map(await inBatches(names, PARALLEL_QUERIES, async (name) => {
		const help = await ask(["help", ...name.split(" ")]);
		return [name, help.data.reference];
	}));
	return buildInventory({ version: listed.cli_version, discovery: listed.data, references, rootHelp: root.data.content ?? "" });
}
