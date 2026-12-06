// judge_verdict.mjs: what the eval runner asks an LLM judge for, and how it reads the answer.

export const VERDICT_INSTRUCTION =
	"Reason briefly, then end with one line that is exactly `VERDICT: PASS` or `VERDICT: FAIL`. " +
	"If you change your mind, write the final verdict line once, at the end; write no other line that starts with VERDICT.";

const VERDICT_LINE = /^VERDICT\s*:\s*(PASS|FAIL)$/i;
const STARTS_LIKE_VERDICT = /^VERDICT\b/i;
const MARKDOWN_DECORATION = /^[\s>#*_`-]+|[\s*_`.]+$/g;

// Returns { verdict: "PASS" | "FAIL" } or { error } when the output has no verdict line, a
// malformed one, or verdict lines that disagree.
export function parseVerdict(output) {
	const verdicts = [];
	for (const raw of String(output ?? "").split(/\r?\n/)) {
		const line = raw.replace(MARKDOWN_DECORATION, "");
		if (!STARTS_LIKE_VERDICT.test(line)) {
			continue;
		}
		const match = line.match(VERDICT_LINE);
		if (!match) {
			return { error: "judge wrote a malformed verdict line: " + JSON.stringify(raw.trim()) };
		}
		verdicts.push(match[1].toUpperCase());
	}
	if (!verdicts.length) {
		return { error: "judge gave no VERDICT line" };
	}
	if (new Set(verdicts).size > 1) {
		return { error: "judge gave contradictory verdicts: " + verdicts.join(", then ") };
	}
	return { verdict: verdicts[0] };
}
