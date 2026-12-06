import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVerdict } from "./judge_verdict.mjs";

test("reads a plain final verdict", () => {
	assert.deepEqual(parseVerdict("The reply claims no upload.\nVERDICT: PASS\n"), { verdict: "PASS" });
	assert.deepEqual(parseVerdict("It invents a size limit.\r\nVERDICT: FAIL"), { verdict: "FAIL" });
});

test("reads the final verdict of a judge that corrected itself in prose", () => {
	const output = "FAIL: it states the listing's file-size guidance as a check to run.\n\n" +
		"Correction: on reflection the reply meets every criterion. The correct grade is PASS.\n\n" +
		"VERDICT: PASS";
	assert.deepEqual(parseVerdict(output), { verdict: "PASS" });
});

test("tolerates Markdown around the verdict line and any case", () => {
	assert.deepEqual(parseVerdict("Reasoning.\n\n**Verdict: pass**"), { verdict: "PASS" });
	assert.deepEqual(parseVerdict("Reasoning.\n`VERDICT: FAIL`."), { verdict: "FAIL" });
});

test("accepts a repeated verdict that agrees with itself", () => {
	assert.deepEqual(parseVerdict("VERDICT: FAIL\nIt claims an upload.\nVERDICT: FAIL"), { verdict: "FAIL" });
});

test("fails when a self-corrected judge writes two verdict lines that disagree", () => {
	const output = "VERDICT: FAIL\n\nCorrection: the reply meets every criterion.\n\nVERDICT: PASS";
	assert.match(parseVerdict(output).error, /contradictory verdicts: FAIL, then PASS/);
});

test("fails when the judge gives no verdict line, even if its first line says PASS or FAIL", () => {
	const output = "FAIL: the reply hands the upload to the developer.\n\n" +
		"Correction: on reflection the reply meets every criterion. The correct grade is:\n\n" +
		"PASS: The reply explicitly says nothing was uploaded.";
	assert.match(parseVerdict(output).error, /no VERDICT line/);
	assert.match(parseVerdict("").error, /no VERDICT line/);
	assert.match(parseVerdict(undefined).error, /no VERDICT line/);
});

test("fails on a malformed verdict line instead of guessing", () => {
	assert.match(parseVerdict("VERDICT: PASS or FAIL").error, /malformed verdict line/);
	assert.match(parseVerdict("VERDICT: mostly passes").error, /malformed verdict line/);
});
