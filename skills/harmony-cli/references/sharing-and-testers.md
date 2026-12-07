# Sharing, testers and test versions

Read this to change who may play a game, manage its share link and testers, give testers a
version other than the live one, let a build on the developer's machine sign in, or turn Early
Access on or off.

Every change here widens or narrows who can play. Dry run each and run it only with the
developer's yes to that exact command; widening access also needs the creator terms
([install-and-sign-in.md](install-and-sign-in.md)).

## Contents
- Who may play
- The share link
- Testers
- A test version
- Local test URLs and Early Access
- Check and report

## Who may play

| Command | Does |
| --- | --- |
| `hm sharing get --game <id>` | Who may play now, and the sharing modes Harmony offers. |
| `hm sharing set --game <id> --sharing testers --dry-run` | Sets who may play: `private`, `testers`, `link` or `public`, at once and without review. Widening it can submit the live version for review, or release a held one; the result says where versions stand. |

## The share link

| Command | Does |
| --- | --- |
| `hm sharing link get --game <id>` | Shows the share link's key. Anyone with it can play the game: don't paste it into logs, files or shared terminals. Never run it yourself, though it is risk `read`: give the developer the command. |
| `hm sharing link rotate --game <id> --dry-run` | Destructive: replaces the key, and the old link stops working at once. It prints the new key, so run only the dry run; the developer runs the real one. |

## Testers

| Command | Does |
| --- | --- |
| `hm testers list --game <id>` | The game's testers, with their account IDs. |
| `hm testers add --game <id> --handle 'Player#1234' --dry-run` | Adds a tester by their handle, name and tag, exactly as their profile shows it. Limited to the game's tester allowance. |
| `hm testers remove --game <id> --handle 'Player#1234' --dry-run` | Destructive: removes a tester, by `--handle` or `--account-id`. They may still play through the share link. |

The destructive commands are shown as dry runs. The real run replaces `--dry-run` with
`--yes-i-understand`, only after the developer says yes to that exact command; for
`hm sharing link rotate`, the developer runs it.

## A test version

Testers and share-link holders play the live version unless a test version is set.

| Command | Does |
| --- | --- |
| `hm test get --game <id>` | The test version, Early Access, sharing, play address and local test URLs, with the live and review state. |
| `hm test version set --game <id> --version <version id> --dry-run` | Gives testers and share-link holders this processed version instead of the live one. It widens who may play that version. |
| `hm test version clear --game <id> --dry-run` | Back to the live version; the former test version can then be deleted. |
| `hm test open --game <id>` | Opens the game's test page in the developer's browser, where they play it signed in (risk `browser`: ask first, or give them the command). |

## Local test URLs and Early Access

- `hm test urls set --game <id> --url http://localhost:8080 --dry-run` replaces the whole list of
  addresses a build served on the developer's machine may sign in to Harmony from; repeat `--url`
  for several, or `--clear` to remove them all. Only addresses the developer serves the game on.
- `hm test early-access --game <id> --enabled --dry-run` turns Early Access on, and
  `--enabled=false` off, at once and without review.

## Check and report

Read the state back with `hm sharing get --game <id>` and `hm test get --game <id>`, and report:

- each command you ran, whether it was a dry run, and who may play now;
- each command waiting for the developer's yes, written out, dry run first;
- never the share key itself; say that `hm sharing link get` shows it to the developer;
- anything `hm` reported as owed, such as creator terms, with the page it named.
