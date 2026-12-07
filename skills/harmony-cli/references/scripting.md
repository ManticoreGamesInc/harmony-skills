# Scripting hm: risk, dry runs, JSON output and exit codes

Read this to call `hm` from a script, or to read its results yourself: which commands change
things, dry runs, JSON output, exit codes, pages of results, resuming an operation, and
preferences.

## Contents
- Discovering commands and their risk
- Dry runs
- JSON output
- Exit codes
- Pages of results
- Retrying and resuming
- Preferences, accounts and timeouts
- Check and report

## Discovering commands and their risk

`hm commands --format json` lists every command with its `risk` (`read`, `write`,
`destructive`, `local_write`, `browser`, `install` or `execute_code`), whether it needs
`--yes-i-understand` (`requires_acknowledgment`), whether it supports dry runs (`dry_run`), and
the token actions it needs (`authorization`). `hm help <command> --format json` gives one
command's usage, options, defaults, errors and permissions as data. Read these instead of
guessing an option; the skill's rules on `risk` apply to every command.

## Dry runs

Every command takes `--dry-run`. It validates the input and reports what the command would do,
and changes nothing. A dry run of an upload packages and fingerprints the build and lists the
steps without any network request. Destructive commands dry run without `--yes-i-understand`.
`--offline` makes no network request at all and reports remote checks as unverified.

## JSON output

`--format json` (or `--json`) writes one JSON object to standard output; progress goes to
standard error. Read these fields:

- `outcome`: `success`, `failed`, or `planned` for a dry run, whose plan is in
  `data.validated_facts` and `data.proposed_effects`.
- `data`: the command's result, such as the version's `version_id`, `version_number` and `state`
  after an upload.
- `error`: on failure, its `code`, `message`, whether it is `retryable`, and `remediation`, the
  commands that fix it.
- `warnings`, `pagination` (the token for the next page) and `operation` (an upload's operation,
  to inspect or resume).
- `schema_version`: the output format's version. Check it before relying on fields.

## Exit codes

| Code | Name | Meaning | What to do |
| --- | --- | --- | --- |
| 0 | | Success | |
| 1 | `INTERNAL` | Unexpected failure | Report it with `hm --version`. |
| 2 | `INVALID_INPUT` | A missing or invalid argument or option, including a missing `--yes-i-understand` | Fix the command. |
| 3 | `AUTH_REQUIRED` | No sign-in or token, or it expired | `hm login`, or set `HM_TOKEN`. |
| 4 | `FORBIDDEN` | The account or token may not do this | A token may lack an action; `hm capabilities` shows which it has. |
| 5 | `NOT_FOUND` | No such game or version for this account | Check the IDs. |
| 6 | `PRECONDITION` | Harmony refuses for a named reason, such as owed creator terms | Read `error`; terms are accepted on the website. |
| 7 | `TRANSPORT` | Harmony couldn't be reached; nothing was changed | Retry later. |
| 8 | `TIMEOUT` | Accepted, but still processing when the wait ended | `hm versions wait`. |
| 9 | `UNKNOWN_REMOTE_OUTCOME` | The change may or may not have happened | Inspect before retrying; for an upload, `hm operations resume`, never a new upload. |
| 10 | `FINDINGS` | `hm check` found problems at or above `--fail-on` | Fix them. |
| 11 | `INCOMPLETE` | A check couldn't cover everything | Read the gaps; `--fail-on-incomplete=false` reports without failing. |
| 130 | `CANCELED` | Interrupted | For an upload, resume its operation. |

`hm help <command>` lists the codes each command can return.

## Pages of results

List commands return one page (20 items unless `--page-size` says otherwise). When more follow,
`pagination` names the next page's token: pass it as `--page-token`, with the same filters.
`--all` reads every page, up to 5000 items.

## Retrying and resuming

- Exit code 7 changed nothing, and `error.retryable` says whether retrying can help.
- Exit code 9 may have changed something: inspect before retrying. For an upload,
  `hm operations inspect <operation id>`, then `hm operations resume <operation id> --path <same build>`
  with the same options; never upload again ([manifest-and-upload.md](manifest-and-upload.md)).
- `hm games create`, `hm init` and `hm games edit` take `--client-request-id <key>`: a retry
  with the same key is applied at most once.

## Preferences, accounts and timeouts

- `hm get` lists every preference with its effective value and where it came from; `hm get <key>`
  shows one. `hm set <key> <value>` stores one and `hm unset <key>` removes it; both change the
  developer's settings (risk `local_write`), so ask first. Options and environment variables
  still override stored values.
- `--account` and `--environment` pick the sign-in and Harmony environment for one command
  ([install-and-sign-in.md](install-and-sign-in.md)).
- `--request-timeout-seconds` bounds each request (30 by default) and `--wait-timeout-seconds`
  bounds waiting for processing (300 by default).
- `hm paths` shows where `hm` keeps its settings and operation records.

## Check and report

Report to the developer:

- each command the script runs, its risk, and which run only after their yes;
- how the script reads results (`--format json`, the fields it uses) and handles each exit code
  it can meet, especially 9;
- each command you ran yourself, whether it was a dry run, and its outcome.
