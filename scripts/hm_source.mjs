// hm_source.mjs: where check_docs.mjs gets the `hm` it checks skills against: --hm <path>, else
// HARMONY_HM, else the newest PROD release, downloaded, checked against its signed SHA256SUMS and cached.

import { constants, createHash, randomUUID, verify } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const CDN = "https://cdn.playharmony.ai/";
export const RELEASES = CDN + "hm/";
export const USAGE = "node scripts/check_docs.mjs [sdk.md path or URL] [--hm <hm binary>]";
const HM_FLAG = "--hm";
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const NUMERIC = /^\d+$/;
export const MIN_VERSION = "1.0.0";
const SECOND_MS = 1000;
const DEFAULT_TIMEOUT_MS = 30 * SECOND_MS;
const BINARY_TIMEOUT_MS = 120 * SECOND_MS;
const KIB = 1024;
const MAX_LATEST_BYTES = 64;
const MAX_SUMS_BYTES = 64 * KIB;
const MAX_SIGNATURE_BYTES = KIB;
const MAX_BINARY_BYTES = 200 * KIB * KIB;
const SUM_LINE = /^([0-9a-f]{64})\s+\*?(\S+)$/;
const OPERATING_SYSTEMS = { win32: "windows", darwin: "darwin", linux: "linux" };
const ARCHITECTURES = { x64: "amd64", arm64: "arm64" };
const EXECUTABLE_MODE = 0o755;
const MAX_REDIRECTS = 5;
const SUMS = "SHA256SUMS";
const SIGNATURE = "SHA256SUMS.sig";

// The PROD release key that signs every release's SHA256SUMS, as published in
// https://cdn.playharmony.ai/hm/install/2/install.sh.
export const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAqROQD7gN57nW77LNwj5d
VAuayu/q9SbW5Uff2dVhBlq8NWjiDnLIjIsWd7OU/iWZOhr3Tj0878RbSBsTkC8S
L33z2+CxUYgJ+y3BgFAuWpQPUE9d1x9YZXaLdwA6D2OgjGX9ilAi+764Wf3NzuQn
8htwLpLIxl8/ouWgoObf/hY0KoWlTGq910Br9EN4uyXgS2pWaT9CkCHVEEu1CUwb
GOwLv2QZdxYvJ+66pdMtbsSvmUPkTJ2RcZZGkjxJna7MfNSqY/xY2sHLLyin+akY
4tCyjwmaXjv8KhQ0+Zg8pQr/ueKey/oMrp8CpAIw/ovmNGK8r+mQX1UBrNaOMtwN
fxbU6gY6h0r1V3eJoVCUomU/luSO38NhbWrry9pBRv6qv0jKoZ/lGCuDihSuRqeV
KYMGB6CufbDb15G7afMyzVnqZol00Bf3pIgDmsqGmcV1ai1A1kSIBNjGFUgbuTmu
IYPSezM2X648B5hA9onuZBEXjxDS0cbcjEWw4kM/VTrZAgMBAAE=
-----END PUBLIC KEY-----
`;

// The sdk.md source and hm binary named on the command line, "" for one not named. Throws on an
// option other than --hm, --hm without a value, or a second sdk.md source.
export function sourceArgs(args) {
	let sdk = "";
	let hm = "";
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === HM_FLAG || arg.startsWith(HM_FLAG + "=")) {
			const value = arg === HM_FLAG ? args[++i] : arg.slice(HM_FLAG.length + 1);
			if (!value || value.startsWith("--")) {
				throw new Error(HM_FLAG + " needs the path of an hm binary");
			}
			hm = value;
		} else if (arg.startsWith("-")) {
			throw new Error("unknown option " + arg);
		} else if (sdk) {
			throw new Error("more than one sdk.md source: " + sdk + " and " + arg);
		} else {
			sdk = arg;
		}
	}
	return { sdk, hm };
}

// The release folder and file name of hm for a Node platform and architecture.
export function releaseTarget(platform, arch) {
	const os = OPERATING_SYSTEMS[platform];
	const cpu = ARCHITECTURES[arch];
	if (!os || !cpu) {
		throw new Error("hm has no release for " + platform + "-" + arch);
	}
	const windows = os === "windows";
	return { folder: os + "-" + cpu, file: windows ? "hm.exe" : "hm", archiveSuffix: windows ? ".zip" : ".tar.gz" };
}

// The version the `latest` file names.
export function parseLatest(text) {
	const version = text.trim();
	if (!VERSION.test(version)) {
		throw new Error("hm/latest doesn't name a version: " + JSON.stringify(text.slice(0, 40)));
	}
	return version;
}

// The sign of a's semver precedence against b's: negative below, 0 equal, positive above.
// A prerelease sorts below its release; build metadata is ignored.
export function compareVersions(a, b) {
	const split = (v) => {
		const [core, pre] = v.split("+")[0].split(/-(.*)/s);
		return { core: core.split(".").map(BigInt), pre: pre === undefined ? null : pre.split(".") };
	};
	const x = split(a);
	const y = split(b);
	for (let i = 0; i < x.core.length; i++) {
		if (x.core[i] !== y.core[i]) {
			return x.core[i] < y.core[i] ? -1 : 1;
		}
	}
	if (!x.pre || !y.pre) {
		return (x.pre ? 0 : 1) - (y.pre ? 0 : 1);
	}
	for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
		const p = x.pre[i];
		const q = y.pre[i];
		if (p === q) {
			continue;
		}
		if (NUMERIC.test(p) && NUMERIC.test(q)) {
			return BigInt(p) < BigInt(q) ? -1 : 1;
		}
		if (NUMERIC.test(p) !== NUMERIC.test(q)) {
			return NUMERIC.test(p) ? -1 : 1;
		}
		return p < q ? -1 : 1;
	}
	return x.pre.length - y.pre.length;
}

// SHA256SUMS as a Map from path to lowercase hex digest. Throws when a path is listed twice.
export function parseSums(text) {
	const sums = new Map();
	for (const line of text.split(/\r?\n/)) {
		const m = line.trim().match(SUM_LINE);
		if (m) {
			if (sums.has(m[2])) {
				throw new Error(SUMS + " lists " + m[2] + " twice");
			}
			sums.set(m[2], m[1]);
		}
	}
	return sums;
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Whether signature is the release key's RSASSA-PKCS1-v1_5 SHA-256 signature over sums.
export function signedByRelease(sums, signature, publicKey = RELEASE_PUBLIC_KEY) {
	return verify("sha256", sums, { key: publicKey, padding: constants.RSA_PKCS1_PADDING }, signature);
}

// The SHA-256 SHA256SUMS lists for the target's executable, once its signature verifies and it
// lists this version's archive. Throws otherwise, naming where sums came from.
export function signedDigest({ sums, signature, publicKey, version, target, from }) {
	if (!signedByRelease(sums, signature, publicKey)) {
		throw new Error(from + SUMS + " doesn't carry a valid signature by the hm release key");
	}
	const listed = parseSums(sums.toString("utf8"));
	const archive = "hm-" + version + "-" + target.folder + target.archiveSuffix;
	if (!listed.has(archive)) {
		throw new Error(from + SUMS + " is signed but is another release's: it doesn't list " + archive);
	}
	const digest = listed.get(target.folder + "/" + target.file);
	if (!digest) {
		throw new Error(from + SUMS + " lists no " + target.folder + "/" + target.file);
	}
	return digest;
}

const HTTPS = "https:";
const CDN_HOST = new URL(CDN).hostname;

// Whether url is https on the CDN's host and default port, with no credentials.
function onCdn(url) {
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	return parsed.protocol === HTTPS && parsed.hostname === CDN_HOST && parsed.port === "" && !parsed.username && !parsed.password;
}

// A fetch of url that follows redirects only while they stay on the CDN.
async function fetchOk(fetchSource, url, timeoutMs) {
	const signal = AbortSignal.timeout(timeoutMs);
	let current = url;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const response = await fetchSource(current, { redirect: "manual", signal });
		const location = response.headers.get("location");
		if (response.status >= 300 && response.status < 400 && location) {
			const next = new URL(location, current).href;
			if (!onCdn(next)) {
				throw new Error(current + " redirects to " + next + ", off " + CDN);
			}
			current = next;
			continue;
		}
		if (response.url && !onCdn(response.url)) {
			throw new Error(url + " was answered from " + response.url + ", off " + CDN);
		}
		if (!response.ok) {
			throw new Error(current + " answered " + response.status);
		}
		return response;
	}
	throw new Error(url + " redirects more than " + MAX_REDIRECTS + " times");
}

// The body of the response to url, refusing one longer than maxBytes by its content-length or by
// the bytes actually read.
async function readCapped(response, url, maxBytes) {
	const declared = response.headers.get("content-length");
	if (declared !== null && Number(declared) > maxBytes) {
		throw new Error(url + " declares " + declared + " bytes, over the " + maxBytes + " byte limit");
	}
	const chunks = [];
	let total = 0;
	if (response.body) {
		for await (const chunk of response.body) {
			total += chunk.length;
			if (total > maxBytes) {
				throw new Error(url + " is over the " + maxBytes + " byte limit");
			}
			chunks.push(chunk);
		}
	}
	return Buffer.concat(chunks);
}

const fetchBytes = async (fetchSource, url, maxBytes, timeoutMs = DEFAULT_TIMEOUT_MS) => readCapped(await fetchOk(fetchSource, url, timeoutMs), url, maxBytes);

String.raw// Whether the cached binary matches this version's cached, validly signed SHA256SUMS.
function cacheIsVerified({ dir, binary, publicKey, version, target }) {
	const sumsFile = join(dir, SUMS);
	const signatureFile = join(dir, SIGNATURE);
	if (![binary, sumsFile, signatureFile].every((file) => existsSync(file))) {
		return false;
	}
	try {
		const digest = signedDigest({ sums: readFileSync(sumsFile), signature: readFileSync(signatureFile), publicKey, version, target, from: "the cached " });
		return digest === sha256(readFileSync(binary));
	} catch {
		return false;
	}
}

// The newest PROD hm for this machine, from cacheRoot/<version>/ when a copy there still matches
// its validly signed SHA256SUMS, else downloaded and verified first. Returns { binary, version }.
export async function downloadLatest({ cacheRoot, fetchSource = fetch, publicKey = RELEASE_PUBLIC_KEY, platform = process.platform, arch = process.arch, log = () => {} }) {
	const version = parseLatest((await fetchBytes(fetchSource, RELEASES + "latest", MAX_LATEST_BYTES)).toString("utf8"));
	if (compareVersions(version, MIN_VERSION) < 0) {
		throw new Error(RELEASES + "latest names " + version + ", below the minimum " + MIN_VERSION + ": refusing a rollback");
	}
	const target = releaseTarget(platform, arch);
	const key = target.folder + "/" + target.file;
	const dir = join(cacheRoot, version);
	const binary = join(dir, target.file);
	if (cacheIsVerified({ dir, binary, publicKey, version, target })) {
		return { binary, version };
	}
	const release = RELEASES + "releases/" + version + "/";
	const sums = await fetchBytes(fetchSource, release + SUMS, MAX_SUMS_BYTES);
	const signature = await fetchBytes(fetchSource, release + SIGNATURE, MAX_SIGNATURE_BYTES);
	const expected = signedDigest({ sums, signature, publicKey, version, target, from: release });
	log("Downloading hm " + version + " from " + release + key);
	const bytes = await fetchBytes(fetchSource, release + key, MAX_BINARY_BYTES, BINARY_TIMEOUT_MS);
	const actual = sha256(bytes);
	if (actual !== expected) {
		throw new Error(release + key + " has SHA-256 " + actual + ", but the signed SHA256SUMS says " + expected);
	}
	mkdirSync(dir, { recursive: true });
	const partial = binary + ".part-" + process.pid + "-" + randomUUID();
	try {
		writeFileSync(partial, bytes, { flag: "wx", mode: EXECUTABLE_MODE });
		renameSync(partial, binary);
	} catch (error) {
		rmSync(partial, { force: true });
		throw error;
	}
	if (platform !== "win32") {
		chmodSync(binary, EXECUTABLE_MODE);
	}
	writeFileSync(join(dir, SUMS), sums);
	writeFileSync(join(dir, SIGNATURE), signature);
	return { binary, version };
}

// The hm binary to check against, as { binary, source }.
export async function resolveHm({ named, env = process.env, cacheRoot, fetchSource, log }) {
	if (named) {
		return { binary: resolve(named), source: "--hm " + named };
	}
	if (env.HARMONY_HM) {
		return { binary: resolve(env.HARMONY_HM), source: "HARMONY_HM" };
	}
	const { binary, version } = await downloadLatest({ cacheRoot, fetchSource, log });
	return { binary, source: "release " + version + " from " + RELEASES + ", cached at " + binary };
}
