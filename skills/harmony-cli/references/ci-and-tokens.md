# CI and creator tokens

Read this to upload from CI such as GitHub Actions, to make a creator token for a job, or when a
token is lost or leaked. Reading `hm`'s results in a script is in [scripting.md](scripting.md).

## Contents
- Creator tokens
- A GitHub Actions workflow
- Other CI systems
- Check and report

## Creator tokens

A CI job can't sign in through a browser, so it uses a creator token. A token acts as the
developer on every game they own, now and later, limited to the actions it was given. Its value
is shown once, when it is made, and never again.

The developer makes it, signed in on their own machine, so the value never passes through an
agent or a file:

```sh
hm tokens create --name 'release CI' --actions versions:upload --dry-run
hm tokens create --name 'release CI' --actions versions:upload
```

- **Fewest actions.** `versions:upload` uploads a version without making it live, including the
  texts, release notes and media saved with that build. `games:edit` is needed only for a save
  that sends no build and changes content or media, such as `hm games edit`. Add
  `feedback:write` when an upload changes the feedback setting, and `versions:publish` only if
  the job itself makes versions live. Every per-game action includes reading the game, which is
  all a dry run needs.
  `--expires-in-days` sets when it expires, up to Harmony's maximum.
- **An unchanged build fails, harmlessly.** When a tag's build is byte-identical to the newest
  ready version (a re-run, or a tag on a docs-only commit), `hm` sends no build, and a save with
  no build but changed content, such as new release notes, needs `games:edit`. Under a
  `versions:upload`-only token it fails with exit code 4 and changes nothing. That is expected:
  keep the token to `versions:upload` and tell the developer, so a re-run's refusal isn't read as
  a broken token.
- **Straight into the secret store.** The developer copies `token_value` from the output into
  the CI system's secrets, named `HM_TOKEN` (in GitHub, the repository's Settings, Secrets and
  variables, Actions), and nowhere else: not a file, a commit, a chat or an issue.
- **`hm` reads it** from the `HM_TOKEN` environment variable, or from `--token-file <file>`
  (`--token-file -` reads standard input). Either takes precedence over a stored sign-in.
- **Lost or leaked:** `hm tokens list` shows the developer's tokens without their values;
  `hm tokens revoke --token-id <token id> --dry-run` shows the token a revoke would end; with
  the developer's yes, the same command with `--yes-i-understand` instead of `--dry-run` revokes
  it at once. Then make a new one. Only a signed-in developer can make or revoke tokens; a token can't.

Never write a token value, a made-up placeholder that looks like one, or a token file into the
project. Never print `HM_TOKEN` in a CI step.

## A GitHub Actions workflow

Uploads each tagged build without making it live, with the tag's message as its release notes.
Adjust the build steps and folder to the project, and the trigger to what the developer asked
for.

```yaml
name: Upload to Harmony
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  upload:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run build
      - name: Install hm
        run: |
          # Replace the two lines below with the Linux "install an exact version" line from
          # https://playharmony.ai/developers/cli/install
          echo "Paste the exact-version Linux line from the install page into this step." >&2
          exit 1
      - name: Add ~/.local/bin to the PATH
        run: echo "$HOME/.local/bin" >> "$GITHUB_PATH"
      - name: Check the build
        run: hm check dist --fail-on high
      - name: Check the token
        run: hm capabilities --format json > /dev/null
        env:
          HM_TOKEN: ${{ secrets.HM_TOKEN }}
      - name: Read the release notes from the tag
        run: |
          git fetch --force origin "refs/tags/$GITHUB_REF_NAME:refs/tags/$GITHUB_REF_NAME"
          if [ "$(git cat-file -t "refs/tags/$GITHUB_REF_NAME")" != tag ]; then
            echo "$GITHUB_REF_NAME isn't an annotated tag; tag with git tag -a." >&2
            exit 1
          fi
          git tag --list --format='%(contents:subject)%0a%0a%(contents:body)' "$GITHUB_REF_NAME" > "$RUNNER_TEMP/release-notes.txt"
      - name: Upload
        run: hm upload . --make-live=false --release-notes "$(cat "$RUNNER_TEMP/release-notes.txt")" --format json
        env:
          HM_TOKEN: ${{ secrets.HM_TOKEN }}
```

- **Install step.** Replace the placeholder with the Linux line under "Install an exact version"
  in https://playharmony.ai/developers/cli/install.md, the Markdown version of the page the
  comment names, so every run gets the same `hm` and the line checks what it downloads; never
  write the line from memory. It installs `hm` for the user into `~/.local/bin`, which the next
  step puts on the job's PATH. If you can't read the page, keep the placeholder, which fails the
  job until it's replaced, and tell the developer to paste the line in.
- **Permissions.** `contents: read` is all the job needs from GitHub's own token.
- **Release notes** belong to one version: `hm.json` holds none, and the job passes each tag's
  message (`git tag -a v1.2.0 -m 'Fixes the jump on phones'`). The workflow expects annotated
  tags: a lightweight tag has no message of its own, so the job stops rather than send the
  commit's message. It reads the subject and body, which leave out a signed tag's signature, and
  `hm` caps release notes at 2,000 characters. The fetch keeps the tag's own message, which the
  checkout can drop. On another trigger, take the notes from wherever the
  developer writes them for each release, or leave `--release-notes` out.
- `hm upload .` reads `hm.json`, so commit it with the game's ID first (see
  [manifest-and-upload.md](manifest-and-upload.md)). Without it, use
  `hm upload --game <id> --path dist`, with the ID in a CI variable rather than a secret, since
  it isn't one.
- Upload the game's first version by hand: it needs a thumbnail and platforms the developer
  chooses.
- The token is passed only to the steps that need it, never to build or test steps.
- Before the developer turns it on, have them try the upload once from their machine with
  `--dry-run`, which shows the package, its size and fingerprint and the steps, and sends
  nothing.
- To make versions live from CI too, the developer must ask for that; add
  `hm versions live` as its own step after the upload, and give the token `versions:publish`.

## Other CI systems

They work the same way: install `hm` with the install page's exact-version line, put the token in
the system's secret store, and expose it as `HM_TOKEN` to the upload step only.

## Check and report

Report to the developer:

- the workflow file you wrote, what triggers it, and that it uploads without making versions live;
- the install step: the line you pasted from the install page, or that the placeholder fails the
  job until they paste it;
- the token command for them to run themselves (dry run first), its actions and why each is
  needed, and where to store the value: the CI's secret named `HM_TOKEN`, and nothing else;
- to try the upload once from their machine with `--dry-run` before relying on the workflow;
- that `hm.json`, with the game's ID, must be committed first, if the job uploads from it.
