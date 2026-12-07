import assert from "node:assert/strict";
import { test } from "node:test";
import { checkHm, invocations, resolve } from "./hm_check.mjs";

// An inventory shaped like the one hm_inventory.mjs builds from hm 1.0.0, cut down.
const command = (options, positionals = 0) => ({ options: new Set(options), positionals });
const inventory = {
	version: "1.0.0",
	globals: new Set(["--dry-run", "--format", "--json", "--yes-i-understand", "--help", "--version"]),
	commands: new Map([
		["help", command([], Infinity)],
		["whoami", command([])],
		["check", command(["--fail-on", "--fail-on-incomplete"], 1)],
		["publish", command(["--game", "--version"])],
		["set", command([], 2)],
		["versions list", command(["--game"])],
		["versions live", command(["--game", "--version"])],
		["versions upload", command(["--game", "--path", "--make-live", "--no-wait", "--release-notes"], 1)],
		["operations resume", command(["--path"], 1)],
		["tokens create", command(["--name", "--actions"])],
		["sharing link rotate", command(["--game"])],
	]),
	aliases: new Map([["upload", "versions upload"]]),
};
const problems = (text, markdown) => checkHm(text, inventory, markdown).map((p) => p.message);

test("reads operands up to the first option, and options up to a separator", () => {
	const [found] = invocations("`hm versions list --game G --format json | jq .data > out.json --bogus`");
	assert.deepEqual(found.operands, ["versions", "list"]);
	assert.deepEqual(found.options, ["--game", "--format"]);
});

test("reads a placeholder with spaces, a path and a quoted value as one operand each", () => {
	const [found] = invocations("```\nhm operations resume <operation id> --path ./dist\nhm check 'my game' ./x\n```");
	assert.deepEqual(found.operands, ["operations", "resume", "<operation id>"]);
	assert.deepEqual(invocations("`hm check 'my game' ./x`")[0].operands, ["check", "'my game'", "./x"]);
});

test("reads options given with a value after =", () => {
	const [found] = invocations("`hm upload . --make-live=false`");
	assert.deepEqual(found.options, ["--make-live"]);
});

test("resolves the longest command path, an alias, a group and nothing", () => {
	assert.equal(resolve(["versions", "upload", "."], inventory).path, "versions upload");
	assert.deepEqual(resolve(["upload", "."], inventory).positionals, ["."]);
	assert.equal(resolve(["versions"], inventory).kind, "group");
	assert.equal(resolve(["sharing", "link"], inventory).kind, "group");
	assert.equal(resolve(["<command>"], inventory).kind, "none");
	assert.equal(resolve(["deploy", "./dist"], inventory).kind, "unknown");
});

test("passes commands, aliases, their options and global options", () => {
	assert.deepEqual(problems([
		"Run `hm upload . --dry-run --format json`, then `hm versions live --game G --version V`.",
		"```powershell",
		"hm versions upload --game $env:GAME_ID --path ./dist --make-live=false --no-wait",
		"hm check dist --fail-on high",
		"hm help versions upload",
		"hm --version",
		"```",
	].join("\n")), []);
});

test("fails a command hm doesn't have", () => {
	assert.deepEqual(problems("Then run `hm versions promote --game G`."), ["`hm versions promote` isn't an hm command"]);
	assert.deepEqual(problems("```\nhm deploy ./dist\n```"), ["`hm deploy` isn't an hm command"]);
	assert.deepEqual(problems("The `hm games` commands."), ["`hm games` isn't an hm command"]);
});

test("passes a group hm has commands in", () => {
	assert.deepEqual(problems("The `hm versions` and `hm sharing link` commands."), []);
});

test("fails an option hm doesn't have", () => {
	assert.deepEqual(problems("`hm upload . --force`"), ["`hm upload` has no option --force"]);
	assert.deepEqual(problems("`hm --verbose`"), ["--verbose isn't a global option of hm"]);
});

test("passes a global option on any command", () => {
	assert.deepEqual(problems("`hm whoami --json` and `hm tokens create --name ci --actions versions:upload --dry-run`"), []);
});

test("fails an option of another command", () => {
	assert.deepEqual(problems("`hm publish --game G --version V --path ./dist`"), ["`hm publish` has no option --path"]);
	assert.deepEqual(problems("`hm check dist --game G`"), ["`hm check` has no option --game"]);
});

test("allows arguments only as many as the command's usage takes", () => {
	assert.deepEqual(problems("`hm check dist`, `hm help tokens create`, `hm set output.format json`"), []);
	assert.deepEqual(problems("`hm publish now --game G`"), ["`hm publish` takes no arguments, but is given `now`"]);
	assert.deepEqual(problems("`hm versions live now`"), ["`hm versions live` takes no arguments, but is given `now`"]);
	assert.deepEqual(problems("`hm tokens create <name>`"), ["`hm tokens create` takes no arguments, but is given `<name>`"]);
	assert.deepEqual(problems("`hm check dist game.zip`"), ["`hm check` takes at most 1 argument, but is given `dist` `game.zip`"]);
});

test("ignores hm in prose and in other names", () => {
	assert.deepEqual(invocations([
		"hm upload in prose isn't code.",
		"Write `hm.json` next to the build; the token goes in `HM_TOKEN`.",
		"Downloads come from `https://cdn.playharmony.ai/hm/releases/1.0.0/`.",
		"```yaml",
		"env:",
		"  HM_TOKEN: ${{ secrets.HM_TOKEN }}",
		"```",
	].join("\n")), []);
});

test("reads a whole non-Markdown file as code, joining continued lines", () => {
	const script = "set -e\nhm whoami --format json\nhm deploy\nhm versions upload . \\\n  --bogus\n";
	assert.deepEqual(problems(script, false), ["`hm deploy` isn't an hm command", "`hm versions upload` has no option --bogus"]);
});

test("reports where each problem is", () => {
	const text = "line one\n`hm deploy`\n";
	const [problem] = checkHm(text, inventory);
	assert.equal(text.slice(problem.index, problem.index + 9), "hm deploy");
});

test("closes a fence only on its own marker", () => {
	const text = ["~~~md", "```", "hm deploy", "```", "~~~", "`hm upload .`"].join("\n");
	assert.deepEqual(invocations(text).map((f) => f.operands.join(" ")), ["deploy", "upload ."]);
	assert.deepEqual(problems(text), ["`hm deploy` isn't an hm command"]);
	assert.deepEqual(invocations("````\n```\nhm deploy\n````\n").map((f) => f.operands.join(" ")), ["deploy"]);
});

test("joins continued lines only within one fenced block", () => {
	const text = ["```sh", "echo start \\", "```", "", "```sh", "hm deploy", "```"].join("\n");
	assert.deepEqual(problems(text), ["`hm deploy` isn't an hm command"]);
});

test("checks an unclosed fence to the end of the file", () => {
	assert.deepEqual(problems("```sh\nhm deploy\n"), ["`hm deploy` isn't an hm command"]);
});

test("checks a standalone option against every hm option in a Markdown file that runs hm", () => {
	const text = "Run `hm upload .`. Pass `--make-live=false`, `--fail-on-incomplete`, `--json` or `--bogus`; `git tag --sort` isn't checked.\n";
	assert.deepEqual(problems(text), ["--bogus isn't an option of any hm command"]);
});

test("leaves standalone options alone in a file that doesn't run hm, and in fenced code", () => {
	assert.deepEqual(problems("Pass `--dist-dir` to parcel.\n"), []);
	assert.deepEqual(problems("`hm whoami`\n\n```sh\n--bogus\n```\n"), []);
	assert.deepEqual(problems("hm whoami\n--bogus\n", false), []);
});
