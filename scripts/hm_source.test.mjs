import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { constants, createHash, generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { RELEASES, compareVersions, downloadLatest, parseLatest, parseSums, releaseTarget, resolveHm, signedByRelease, sourceArgs } from "./hm_source.mjs";

test("reads the sdk.md source and --hm in either form", () => {
	assert.deepEqual(sourceArgs([]), { sdk: "", hm: "" });
	assert.deepEqual(sourceArgs(["sdk.md", "--hm", "out/hm/hm.exe"]), { sdk: "sdk.md", hm: "out/hm/hm.exe" });
	assert.deepEqual(sourceArgs(["--hm=./hm"]), { sdk: "", hm: "./hm" });
});

test("refuses --hm without a value, an unknown option and a second sdk.md", () => {
	assert.throws(() => sourceArgs(["--hm"]), /--hm needs the path of an hm binary/);
	assert.throws(() => sourceArgs(["--hm="]), /--hm needs/);
	assert.throws(() => sourceArgs(["--hm", "--sdk"]), /--hm needs/);
	assert.throws(() => sourceArgs(["--cli-md", "cli.md"]), /unknown option --cli-md/);
	assert.throws(() => sourceArgs(["a.md", "b.md"]), /more than one sdk\.md source/);
});

test("names the release file for each platform", () => {
	assert.deepEqual(releaseTarget("win32", "x64"), { folder: "windows-amd64", file: "hm.exe", archiveSuffix: ".zip" });
	assert.deepEqual(releaseTarget("darwin", "arm64"), { folder: "darwin-arm64", file: "hm", archiveSuffix: ".tar.gz" });
	assert.deepEqual(releaseTarget("linux", "x64"), { folder: "linux-amd64", file: "hm", archiveSuffix: ".tar.gz" });
	assert.throws(() => releaseTarget("aix", "ppc64"), /no release for aix-ppc64/);
});

test("reads the latest version and SHA256SUMS", () => {
	assert.equal(parseLatest("1.0.0\n"), "1.0.0");
	assert.equal(parseLatest("1.1.0-rc.3"), "1.1.0-rc.3");
	assert.throws(() => parseLatest("<html>"), /doesn't name a version/);
	const digest = "a".repeat(64);
	assert.throws(() => parseSums(digest + "  linux-amd64/hm\n" + "b".repeat(64) + "  linux-amd64/hm\n"), /lists linux-amd64\/hm twice/);
	assert.deepEqual([...parseSums(digest + "  windows-amd64/hm.exe\r\nnot a line\n")], [["windows-amd64/hm.exe", digest]]);
});

test("refuses a latest that isn't strict semver", () => {
	for (const bad of ["../1.0.0", "1.0.0/x", "1.0.0+a/b", "1.0.0-.", "1.0.0-a..b", "1.0"]) {
		assert.throws(() => parseLatest(bad), /doesn't name a version/, bad);
	}
	assert.equal(parseLatest("1.0.0-rc.1+build.5"), "1.0.0-rc.1+build.5");
});

test("orders versions by semver precedence", () => {
	const ascending = ["0.9.9", "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0", "1.0.1", "1.10.0", "2.0.0"];
	for (let i = 0; i < ascending.length; i++) {
		for (let j = 0; j < ascending.length; j++) {
			assert.equal(Math.sign(compareVersions(ascending[i], ascending[j])), Math.sign(i - j), ascending[i] + " vs " + ascending[j]);
		}
	}
	assert.equal(compareVersions("1.0.0+a", "1.0.0+b"), 0);
});

test("prefers --hm, then HARMONY_HM, without downloading", async () => {
	const refuse = async () => assert.fail("downloaded");
	assert.equal((await resolveHm({ named: "a/hm", env: { HARMONY_HM: "b/hm" }, fetchSource: refuse })).binary, resolve("a/hm"));
	assert.equal((await resolveHm({ named: "", env: { HARMONY_HM: "b/hm" }, fetchSource: refuse })).binary, resolve("b/hm"));
	assert.equal((await resolveHm({ named: "hm", env: {}, fetchSource: refuse })).binary, resolve("hm"));
	assert.equal((await resolveHm({ named: "", env: { HARMONY_HM: "hm" }, fetchSource: refuse })).binary, resolve("hm"));
});

const { privateKey: RELEASE_KEY, publicKey: PUBLIC_KEY } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const { privateKey: OTHER_KEY } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const RELEASE = RELEASES + "releases/9.9.9/";
const LINUX = { platform: "linux", arch: "x64" };
const sign = (sums, key = RELEASE_KEY) => cryptoSign("sha256", Buffer.from(sums), { key, padding: constants.RSA_PKCS1_PADDING });
const digestOf = (bytes) => createHash("sha256").update(bytes).digest("hex");

// A release server holding one binary, counting the requests it answers. extra maps more URLs to
// responses, such as redirects.
function releaseServer({ binary = "hm binary", listed = binary, signer = RELEASE_KEY, archive = "hm-9.9.9-linux-amd64.tar.gz", extra = {} } = {}) {
	const sums = digestOf(listed) + "  linux-amd64/hm\n" + digestOf("archive") + "  " + archive + "\n";
	const files = {
		[RELEASES + "latest"]: "9.9.9\n",
		[RELEASE + "SHA256SUMS"]: sums,
		[RELEASE + "SHA256SUMS.sig"]: sign(sums, signer),
		[RELEASE + "linux-amd64/hm"]: binary,
	};
	const server = async (url) => {
		server.requests.push(url);
		if (url in extra) {
			return extra[url]();
		}
		return url in files ? new Response(files[url]) : new Response("missing", { status: 404 });
	};
	server.requests = [];
	return server;
}

const redirect = (location) => () => new Response(null, { status: 302, headers: { location } });
const CACHE = fileURLToPath(new URL("../out/test/hm-cache", import.meta.url));
const freshCache = () => {
	rmSync(CACHE, { recursive: true, force: true });
	mkdirSync(CACHE, { recursive: true });
};
const download = (server) => downloadLatest({ cacheRoot: CACHE, fetchSource: server, publicKey: PUBLIC_KEY, ...LINUX });

const PUBLISHED_SUMS = [
	"dab3c937ce7020a59c353140e684102bca26408c3210b76344e6c3f1f26785fe  darwin-amd64/hm",
	"8a71eda7fe2b22a4329388e76cae5c3922b9834fce60745054a91a747eb65f0e  darwin-arm64/hm",
	"08ee6dfb1f7fc847c1bae1886dfb59b7ad1d722add479cd5f53f65b3d91f7da0  hm-1.0.0-darwin-amd64.tar.gz",
	"bfb3c580cb3817004857ca29cbadc13a98d84e0de0f7f6913d6ce423ddfcf5b1  hm-1.0.0-darwin-arm64.tar.gz",
	"a8b2e2134bea8611fe6f2833872c6a6016bee5fac11d40a76f8722532e1ee809  hm-1.0.0-linux-amd64.tar.gz",
	"2eb29349653015ea55fc47893bc56693ee06dfc6f6ad3ae2265c53a2b70a4bfa  hm-1.0.0-linux-arm64.tar.gz",
	"445f1fc1bc6fbe65d869589db8fd8d7f3bab071b11fba310838842b2fb96cf11  hm-1.0.0-windows-amd64.zip",
	"8ed30a28133882176a28b4c4c2b3f5b6f94530b5321ea9351fe7f31094820f8f  hm-1.0.0-windows-arm64.zip",
	"0fbd02afb7240aa5b4ba7c91046f2c053dfd801e238543418b79082194ce52e1  linux-amd64/hm",
	"e9b77e0432f49b794072f027b2680ac7d7ea0c66dd79374561ab680a40a7901d  linux-arm64/hm",
	"56a5988fd76cf2d7aa509d93807bc7c82c3591157944b65acbc4d708e9bfbb58  windows-amd64/hm.exe",
	"f2a064ad362ec48f37219f03a7c4b673e4a8e6841d0743633309c059efff09a0  windows-arm64/hm.exe",
].map((line) => line + "\n").join("");
const PUBLISHED_SIGNATURE = Buffer.from("NA8ImOB0/fqtujuvaIvODO5KVVT3HSeKIWa1IDfIvLY9Rz8qbFXe9dG+3oYJnVW5MbUx2E+yCVkUNm9sP+fc+gDu8SI3KQ5Hpy4BYcubnBhFSIc8JJP04UcIbYddDQYSa9ulqYL0G/00IJRBTajMdVdf+QNbbxTIe1cdUuzO5wK8EoIjHLITPOrnIUtu2u8ujZaAoZfZ9lO5pObqQZeGVb4smxvyphs3FohIeBijX5wLMvAuYlZEG1Mw1Lv3NTwqpy+NW4Ik8dSu6Mk/e2sXIYNqg228L8dDts2RgUDJ+KYBVgZBxRdCWVx5VJkdJrckYhKWDdpMCeAMUyWirZ059tB+GIab8+ORpNKOUIcen9c2YVYJ8cEPaN0m/tcKn2xAV4mto0bCqUNBUUZ/FRsahf8g3H/yo4YutUka2yW6AbX0KWVdVcZlvRNASw+Wkrf3B7MKBHo27Zy96LcQvKK3F3NQFgNGN8VIXW9MZ5MTrBDJqZEFyFAZ7V51YND9lrZg", "base64");

test("verifies the published 1.0.0 SHA256SUMS.sig with the pinned release key, and nothing else", () => {
	assert.equal(signedByRelease(Buffer.from(PUBLISHED_SUMS), PUBLISHED_SIGNATURE), true);
	assert.equal(signedByRelease(Buffer.from(PUBLISHED_SUMS + " "), PUBLISHED_SIGNATURE), false);
	assert.equal(signedByRelease(Buffer.from(PUBLISHED_SUMS), sign(PUBLISHED_SUMS)), false);
	assert.equal(signedByRelease(Buffer.from(PUBLISHED_SUMS), PUBLISHED_SIGNATURE, PUBLIC_KEY), false);
});

test("downloads, verifies and caches the newest release, then reuses it", async () => {
	freshCache();
	const server = releaseServer();
	const first = await download(server);
	assert.deepEqual(first, { binary: join(CACHE, "9.9.9", "hm"), version: "9.9.9" });
	assert.equal(readFileSync(first.binary, "utf8"), "hm binary");
	assert.equal(server.requests.length, 4);
	await download(server);
	assert.equal(server.requests.length, 5, "the second run reads only latest");
});

test("refuses SHA256SUMS signed by another key", async () => {
	freshCache();
	await assert.rejects(download(releaseServer({ signer: OTHER_KEY })), /doesn't carry a valid signature by the hm release key/);
});

test("refuses a signed SHA256SUMS of another release", async () => {
	freshCache();
	await assert.rejects(download(releaseServer({ archive: "hm-9.9.8-linux-amd64.tar.gz" })), /another release's: it doesn't list hm-9\.9\.9-linux-amd64\.tar\.gz/);
});

test("refuses a binary whose SHA-256 differs from the signed SHA256SUMS", async () => {
	freshCache();
	await assert.rejects(download(releaseServer({ binary: "tampered", listed: "hm binary" })), /has SHA-256 .*, but the signed SHA256SUMS says/);
});

test("refuses a release with no archive for this platform", async () => {
	freshCache();
	await assert.rejects(downloadLatest({ cacheRoot: CACHE, fetchSource: releaseServer(), publicKey: PUBLIC_KEY, platform: "win32", arch: "x64" }), /another release's: it doesn't list hm-9\.9\.9-windows-amd64\.zip/);
});

test("re-downloads a cached binary that no longer matches the signed SHA256SUMS", async () => {
	freshCache();
	const server = releaseServer();
	const { binary } = await download(server);
	writeFileSync(binary, "tampered");
	await download(server);
	assert.equal(readFileSync(binary, "utf8"), "hm binary");
	assert.equal(server.requests.length, 8, "the second run downloads again");
});

test("re-downloads when the cached SHA256SUMS was rewritten to match a tampered binary", async () => {
	freshCache();
	const server = releaseServer();
	const { binary } = await download(server);
	writeFileSync(binary, "tampered");
	writeFileSync(join(CACHE, "9.9.9", "SHA256SUMS"), digestOf("tampered") + "  linux-amd64/hm\n" + digestOf("archive") + "  hm-9.9.9-linux-amd64.tar.gz\n");
	await download(server);
	assert.equal(readFileSync(binary, "utf8"), "hm binary");
});

test("follows a redirect that stays on the CDN", async () => {
	freshCache();
	const moved = RELEASES + "moved/hm";
	const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: redirect(moved), [moved]: () => new Response("hm binary") } });
	assert.equal(readFileSync((await download(server)).binary, "utf8"), "hm binary");
});

test("refuses a redirect off the CDN", async () => {
	freshCache();
	const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: redirect("https://example.com/hm") } });
	await assert.rejects(download(server), /redirects to https:\/\/example\.com\/hm, off https:\/\/cdn\.playharmony\.ai\//);
	assert.equal(server.requests.includes("https://example.com/hm"), false);
});

const CHECK_DOCS = fileURLToPath(new URL("./check_docs.mjs", import.meta.url));
const checkDocs = (...args) => spawnSync(process.execPath, [CHECK_DOCS, ...args], { encoding: "utf8" });

test("check_docs exits 2 with its usage on --hm without a value or an unknown option", () => {
	for (const args of [["--hm"], ["sdk.md", "--hm"], ["--hm="], ["--cli-md", "cli.md"]]) {
		const run = checkDocs(...args);
		assert.equal(run.status, 2, args.join(" "));
		assert.match(run.stderr, /\r?\nUsage: node scripts\/check_docs\.mjs/, args.join(" "));
	}
});

const cachedDir = () => join(CACHE, "9.9.9");
const hmRoot = () => existsSync(cachedDir()) ? readdirSync(cachedDir()) : [];
const withLatest = (latest, extra = {}) => releaseServer({ extra: { [RELEASES + "latest"]: () => new Response(latest), ...extra } });

test("refuses a latest below the pinned minimum, a prerelease counting below its release", async () => {
	for (const latest of ["0.9.9", "1.0.0-rc.3"]) {
		freshCache();
		await assert.rejects(download(withLatest(latest)), /below the minimum 1\.0\.0: refusing a rollback/, latest);
	}
	freshCache();
	await assert.rejects(download(withLatest("1.0.0")), /answered 404/, "1.0.0 passes the floor and fails later, on the missing release");
});

test("refuses a redirect to http, a lookalike host, userinfo, a non-default port or a backslash host", async () => {
	const locations = [
		"http://cdn.playharmony.ai/hm/x",
		"https://cdn.playharmony.ai.evil.com/hm/x",
		"https://cdn.playharmony.ai@evil.com/hm/x",
		"https://user:pw@cdn.playharmony.ai/hm/x",
		"https://cdn.playharmony.ai:8443/hm/x",
		"\\\\evil.com\\hm",
	];
	for (const location of locations) {
		freshCache();
		const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: redirect(location) } });
		await assert.rejects(download(server), /redirects to .*, off https:\/\/cdn\.playharmony\.ai\//, location);
		assert.deepEqual(server.requests.filter((url) => !url.startsWith(RELEASES)), [], location);
	}
});

test("follows a relative redirect", async () => {
	freshCache();
	const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: redirect("../../moved/hm"), [RELEASES + "releases/moved/hm"]: () => new Response("hm binary") } });
	assert.equal(readFileSync((await download(server)).binary, "utf8"), "hm binary");
});

test("stops following redirects after the hop limit", async () => {
	freshCache();
	const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: redirect(RELEASE + "linux-amd64/hm") } });
	await assert.rejects(download(server), /redirects more than 5 times/);
});

test("refuses a redirect status with no Location", async () => {
	freshCache();
	const server = releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: () => new Response(null, { status: 302 }) } });
	await assert.rejects(download(server), /answered 302/);
});

test("refuses a response whose url is off the CDN", async () => {
	freshCache();
	const offCdn = () => Object.defineProperty(new Response("hm binary"), "url", { value: "https://example.com/hm" });
	await assert.rejects(download(releaseServer({ extra: { [RELEASE + "linux-amd64/hm"]: offCdn } })), /was answered from https:\/\/example\.com\/hm, off/);
});

test("refuses a signed SHA256SUMS that lists the archive but not the executable", async () => {
	freshCache();
	const sums = digestOf("archive") + "  hm-9.9.9-linux-amd64.tar.gz\n";
	const server = releaseServer({ extra: { [RELEASE + "SHA256SUMS"]: () => new Response(sums), [RELEASE + "SHA256SUMS.sig"]: () => new Response(sign(sums)) } });
	await assert.rejects(download(server), /lists no linux-amd64\/hm/);
	assert.equal(server.requests.includes(RELEASE + "linux-amd64/hm"), false);
});

test("refuses a SHA256SUMS that lists a path twice", async () => {
	freshCache();
	const sums = digestOf("a") + "  linux-amd64/hm\n" + digestOf("b") + "  linux-amd64/hm\n";
	const server = releaseServer({ extra: { [RELEASE + "SHA256SUMS"]: () => new Response(sums), [RELEASE + "SHA256SUMS.sig"]: () => new Response(sign(sums)) } });
	await assert.rejects(download(server), /lists linux-amd64\/hm twice/);
});

test("re-downloads when the cached SHA256SUMS.sig is tampered or missing", async () => {
	for (const damage of [(file) => writeFileSync(file, "tampered"), (file) => rmSync(file)]) {
		freshCache();
		const server = releaseServer();
		await download(server);
		damage(join(cachedDir(), "SHA256SUMS.sig"));
		const before = server.requests.length;
		await download(server);
		assert.equal(server.requests.length - before, 4, "latest, SHA256SUMS, its signature and the binary are fetched again");
		assert.equal(readFileSync(join(cachedDir(), "SHA256SUMS.sig")).equals(sign(readFileSync(join(cachedDir(), "SHA256SUMS")))), true);
	}
});

test("leaves nothing in the cache after a hash mismatch or a bad signature", async () => {
	freshCache();
	await assert.rejects(download(releaseServer({ binary: "tampered", listed: "hm binary" })), /has SHA-256/);
	assert.deepEqual(hmRoot(), []);
	await assert.rejects(download(releaseServer({ signer: OTHER_KEY })), /valid signature/);
	assert.deepEqual(hmRoot(), []);
});

test("leaves no temporary file after a successful download", async () => {
	freshCache();
	await download(releaseServer());
	assert.deepEqual(hmRoot().sort(), ["SHA256SUMS", "SHA256SUMS.sig", "hm"]);
});

test("cleans up its temporary file when the rename fails", async () => {
	freshCache();
	mkdirSync(join(cachedDir(), "hm"), { recursive: true });
	await assert.rejects(download(releaseServer()));
	assert.deepEqual(hmRoot(), ["hm"]);
});

test("caps each download by content-length and by the bytes actually read", async () => {
	const caps = [
		[RELEASES + "latest", 64, /latest/],
		[RELEASE + "SHA256SUMS", 64 * 1024, /SHA256SUMS/],
		[RELEASE + "SHA256SUMS.sig", 1024, /SHA256SUMS\.sig/],
		[RELEASE + "linux-amd64/hm", 200 * 1024 * 1024, /linux-amd64\/hm/],
	];
	for (const [url, cap, name] of caps) {
		freshCache();
		const declared = withLatest("9.9.9\n", { [url]: () => new Response("x", { headers: { "content-length": String(cap + 1) } }) });
		await assert.rejects(download(declared), name, "declared " + url);
		await assert.rejects(download(declared), /declares \d+ bytes, over the \d+ byte limit/, "declared " + url);
		if (cap <= 64 * 1024) {
			freshCache();
			const streamed = releaseServer({ extra: { [url]: () => new Response("9".repeat(cap + 1)) } });
			await assert.rejects(download(streamed), /is over the \d+ byte limit/, "streamed " + url);
		}
	}
});

test("passes an abort signal to every fetch", async () => {
	freshCache();
	const signals = [];
	const server = releaseServer();
	await download(async (url, init) => {
		signals.push(init.signal);
		return server(url);
	});
	assert.equal(signals.length, 4);
	assert.equal(signals.every((signal) => signal instanceof AbortSignal), true);
});
