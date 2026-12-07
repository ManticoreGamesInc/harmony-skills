# Install, sign in, accounts and creator terms

Read this when `hm` isn't installed or needs updating, when the developer needs to sign in or
out, when `hm` acts as the wrong account or environment, or when it says creator terms are owed.

## Contents
- Installing hm
- Updating and removing hm
- Signing in
- Accounts and environments
- Creator terms
- Check and report

## Installing hm

1. Run `hm --version`. A version (1.0 or newer) means it's installed; skip to signing in.
2. If it isn't, ask the developer whether they want `hm`. If not, the work goes through My
   Creations on the Harmony website instead; stop here.
3. With their yes, read the install lines from https://playharmony.ai/developers/cli/install.md,
   the Markdown version of the install page: under "Install the newest release", one line per
   shell (Command Prompt, Windows PowerShell, PowerShell 7, Linux, macOS), each checking what it
   downloads; under "Install an exact version", the same for a fixed version, for CI. Run the
   line for the developer's shell. Never write an install line from memory or from another page.
4. If you can't read it, give the developer https://playharmony.ai/developers/cli/install and ask
   them to run the line for their shell themselves.
5. Run `hm --version` again. A new shell may be needed before `hm` is on the PATH.

A developer who downloaded the bare `hm` executable runs it from the folder it's in, since it
isn't on the PATH yet: `./hm install --scope user --dry-run`, or on Windows
`.\hm.exe install --scope user --dry-run`. Then the same without `--dry-run` once they say yes: it
copies `hm` into their own programs folder (`~/.local/bin` outside Windows) and needs no
administrator rights. `--scope system` needs them; never raise privileges for it. Outside
Windows, `hm` prints the line to add to the shell profile; `--update-shell-profile` adds it
itself, which changes the developer's shell files, so ask first.

## Updating and removing hm

- `hm update --dry-run` shows the newest release; `hm update` installs it, checking its
  signature and SHA-256 first (risk `install`: ask first). `--version <version>` installs an
  exact release. An `hm` installed by Homebrew, WinGet or a distribution package is updated by
  that package manager; the result names its command.
- `hm uninstall --scope user --dry-run` shows what would be removed. Preferences, sign-ins and
  operation records stay; run `hm logout` first to remove a sign-in.

## Signing in

- `hm whoami` shows the account and environment `hm` would use, and where the credential comes
  from (`--token-file`, `HM_TOKEN` or the stored sign-in, in that order). Without one it fails
  with exit code 3 and never opens a browser.
- `hm login` opens Harmony's sign-in page in the developer's browser and stores the sign-in in
  the operating system's credential store. It's risk `browser`: ask first, or give the developer
  the command. It prints the sign-in address too, for when no browser opens. Never pass
  credentials as arguments.
- `hm capabilities` shows what the sign-in or token may do on the account and each game, and
  anything blocking it now, such as owed terms or a suspension.
- `hm logout` signs out and removes the stored sign-in (risk `write`: ask first).

In CI there is no browser: a creator token in `HM_TOKEN` signs in. See
[ci-and-tokens.md](ci-and-tokens.md).

## Accounts and environments

`hm` acts on Harmony's production environment by default, as the stored sign-in named `default`.
`--account <name>` keeps several sign-ins apart (each needs its own `hm login --account <name>`).
`--environment` selects another Harmony environment; developers outside Harmony never need it.
`hm get` lists every preference with its effective value and where it came from, and
`hm paths` shows where `hm` keeps its settings and records. Changing preferences: see
[scripting.md](scripting.md).

## Creator terms

When a command fails with exit code 6 and the reason `creator_terms_required`, the developer owes
creator terms. `hm terms list` shows each document owed, with its link; an empty list means
nothing is owed. `hm terms accept` prints the page where the developer accepts them on the
Harmony website (`--open` opens it in their browser) and waits until they have. Give the
developer the page; never accept terms for them.

## Check and report

Run `hm --version` and `hm whoami` and report:

- the installed version, and the install or update line you ran, or the one waiting for the
  developer;
- the account and environment `hm whoami` shows, or that no sign-in is stored and the command
  for the developer to sign in;
- any creator terms owed, with the page `hm` named.
