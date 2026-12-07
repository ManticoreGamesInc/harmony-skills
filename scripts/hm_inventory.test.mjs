import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildInventory, helpGlobalOptions, positionalLimit, query, readInventory } from "./hm_inventory.mjs";

// Cut down from hm 1.0.0's `hm help --format json` content.
const ROOT_HELP = [
	"# hm",
	"",
	"## Commands",
	"",
	"| `--not-global` | in another table |",
	"",
	"## Global options",
	"",
	"| Option | Value |",
	"| --- | --- |",
	"| `--version` | Show the version, like `hm version`. |",
	"| `--json` | Same as `--format json`. |",
	"| `--help` | Show help for the command. |",
	"",
	"Run `hm help <command>` for details.",
	"",
	"## Later",
	"",
	"| `--also-not-global` | |",
].join("\n");

test("counts the arguments a usage line takes", () => {
	assert.equal(positionalLimit("hm versions upload [<dir>] [options]"), 1);
	assert.equal(positionalLimit("hm check <path> [options]"), 1);
	assert.equal(positionalLimit("hm set [<key> <value>] [options]"), 2);
	assert.equal(positionalLimit("hm help [<command or group>...] [options]"), Infinity);
	assert.equal(positionalLimit("hm publish [options]"), 0);
});

test("reads the global options table of the root help only", () => {
	assert.deepEqual(helpGlobalOptions(ROOT_HELP), ["--version", "--json", "--help"]);
	assert.deepEqual(helpGlobalOptions("# hm\n"), []);
});

test("builds commands, aliases and global options from hm's own output", () => {
	const inventory = buildInventory({
		version: "1.0.0",
		discovery: {
			global_options: [{ name: "dry_run", flag: "--dry-run" }, { name: "format", flag: "--format" }],
			commands: [{ name: "versions upload", aliases: ["upload"] }, { name: "publish", aliases: [] }],
		},
		references: new Map([
			["versions upload", { usage: "hm versions upload [<dir>] [options]", options: [{ flag: "--game" }, { flag: "--no-wait" }] }],
			["publish", { usage: "hm publish [options]", options: [{ flag: "--game" }, { flag: "--version" }] }],
		]),
		rootHelp: ROOT_HELP,
	});
	assert.equal(inventory.version, "1.0.0");
	assert.deepEqual([...inventory.globals].sort(), ["--dry-run", "--format", "--help", "--json", "--version"]);
	assert.deepEqual([...inventory.commands.keys()], ["versions upload", "publish"]);
	assert.deepEqual([...inventory.commands.get("versions upload").options], ["--game", "--no-wait"]);
	assert.equal(inventory.commands.get("versions upload").positionals, 1);
	assert.equal(inventory.commands.get("publish").positionals, 0);
	assert.equal(inventory.aliases.get("upload"), "versions upload");
});

test("refuses a command without its help, and a listing with no commands", () => {
	const discovery = { global_options: [], commands: [{ name: "publish" }] };
	assert.throws(() => buildInventory({ version: "1", discovery, references: new Map(), rootHelp: "" }), /no help reference for `hm publish`/);
	assert.throws(() => buildInventory({ version: "1", discovery: { commands: [] }, references: new Map(), rootHelp: "" }), /listed no commands/);
});

const HOME = fileURLToPath(new URL("../out/test/hm-home", import.meta.url));
const ok = (data) => ({ stdout: JSON.stringify({ outcome: "success", cli_version: "9.9.9", data }) });

// A stand-in for execFile that answers like hm 1.0.0 and records every call.
function fakeHm() {
	const runner = async (binary, args, options) => {
		runner.calls.push({ binary, args, env: options.env });
		if (args[0] === "commands") {
			return ok({ global_options: [{ flag: "--dry-run" }], commands: [{ name: "versions upload" }, { name: "publish" }] });
		}
		const command = args.slice(1, args.indexOf("--format")).join(" ");
		return command ? ok({ reference: { usage: "hm " + command + " [options]", options: [{ flag: "--game" }] } }) : ok({ content: ROOT_HELP });
	};
	runner.calls = [];
	return runner;
}

test("runs only commands and help, offline, with no HM_ variable and its own configuration", async () => {
	const runner = fakeHm();
	const baseEnv = { PATH: "/bin", HM_TOKEN: "secret", hm_profile: "work", HM_CONFIG_DIR: "/home/dev/.config/hm" };
	const inventory = await readInventory("hm", HOME, { runner, baseEnv });
	assert.deepEqual([...inventory.commands.keys()], ["versions upload", "publish"]);
	assert.deepEqual(runner.calls.map((call) => call.args.join(" ")).sort(), [
		"commands --format json --offline",
		"help --format json --offline",
		"help publish --format json --offline",
		"help versions upload --format json --offline",
	]);
	for (const { env } of runner.calls) {
		assert.deepEqual(Object.keys(env).sort(), ["HM_CONFIG_DIR", "HM_STATE_DIR", "PATH"]);
		assert.equal(env.HM_CONFIG_DIR, join(HOME, "config"));
		assert.equal(env.HM_STATE_DIR, join(HOME, "state"));
	}
});

test("refuses to run any hm command but commands and help", async () => {
	const runner = fakeHm();
	for (const first of ["upload", "login", "tokens", "sharing"]) {
		await assert.rejects(query("hm", {}, [first, "--dry-run"], runner), new RegExp("refusing to run hm " + first));
	}
	assert.equal(runner.calls.length, 0);
});

test("fails when hm reports an outcome other than success", async () => {
	const runner = async () => ({ stdout: JSON.stringify({ outcome: "failed", error: { message: "boom" } }) });
	await assert.rejects(query("hm", {}, ["commands"], runner), /hm commands failed: boom/);
});
