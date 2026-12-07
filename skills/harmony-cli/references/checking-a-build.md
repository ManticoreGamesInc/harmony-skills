# Checking a build

Read this before an upload, to find hosting and browser-safety problems in a local build, and
after one, to read Harmony's advisory for the uploaded version.

## Contents
- hm check: offline, before upload
- hm diagnostics: running the build locally
- hm advisories get: after upload
- Check and report

## hm check: offline, before upload

`hm check <path>` takes a build folder, a `.zip` or one `.html` file. It needs no sign-in, sends
nothing, never runs the game's code and never changes its files (risk `read`). It reports three
things, each with its own coverage:

- **Package validity:** what hosted processing checks on an upload: the packaging, the entry
  page, paths, unsupported zip features, and the expanded size and file count against Harmony's
  default limits. A folder is packaged exactly as `hm upload` packages it.
- **Harmony compatibility:** what hosting adds to the build, such as the SDK snippet, and what
  breaks because of it.
- **Security advisories:** browser-safety findings in the build's pages and scripts, with
  evidence and remedies. Findings describe code, not proof that it's exploitable.

Options:

- `--fail-on medium` (or `low`, `high`, `none`) makes findings at that severity or above fail
  with exit code 10; by default findings are reported and don't fail.
- Coverage that isn't complete fails with exit code 11, unless `--fail-on-incomplete=false`.
  On macOS the checks can't run under their safety limits, so expect exit code 11 there.

Fix what it finds, or tell the developer why a finding is a false alarm. No findings is not proof
the game is safe or works on Harmony: play it there.

## hm diagnostics: running the build locally

`hm diagnostics --path <build> --browser chrome` (or `edge`, `chromium`) runs the build's own code
in a browser already on the machine, headless, with an empty temporary profile, and reports
errors, failed loads and refused requests. It's risk `execute_code`: ask the developer first, and
dry run it (`--dry-run` finds the browser and starts nothing).

- By default the page can reach only the build itself. `--allow-network` with
  `--allowed-origin https://cdn.example.com` (repeat for more) lets it reach named origins; add
  only origins the game really loads from, with the developer's yes.
- `--timeout-seconds` (up to 120) bounds the run. Exit code 11 means coverage was incomplete,
  such as no browser installed or a page that didn't finish loading.
- It's a local approximation, not Harmony's host page; the result lists what it didn't cover.

## hm advisories get: after upload

`hm advisories get --game <id> --version <version id>` reads Harmony's browser-safety advisory
for an uploaded version: the same kind of findings `hm check` reports, for the files Harmony
serves. `--findings-from previous` reads the previous useful result Harmony kept, such as while a new
one is pending; `--all --format json` reads every finding. Incomplete coverage fails with exit code 11
unless `--fail-on-incomplete=false`. Fix what's real, and tell the developer which findings you
judged false alarms and why.

## Check and report

Report to the developer:

- the command you ran, its exit code, and each category's coverage;
- each finding by severity, file and line, and what you fixed or why you left it;
- what wasn't covered, such as on macOS, and that no findings doesn't prove the game works on
  Harmony.
