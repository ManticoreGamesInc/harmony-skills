# Versions, going live and editing a game

Read this to see a game's versions, make one live or submit it for review, change a game's texts,
tags, platforms or players without uploading a new build, delete a version, or retire or restore
a game.

## Contents
- Finding games and versions
- Making a version live
- Review
- Editing a game without a new build
- Deleting, retiring and restoring
- Check and report

## Finding games and versions

| Command | Does |
| --- | --- |
| `hm games list` | The developer's games, most recently updated first, with their IDs. |
| `hm games get --game <id>` | One game. |
| `hm versions list --game <id>` | The game's versions, newest first, with their processing and review state and which is live. |
| `hm versions get --game <id> --version <version id>` | One version. |
| `hm versions wait --game <id> --version <version id>` | Waits for a version still processing; exit code 8 when it's still processing at the end. |

## Making a version live

`hm versions live --game <id> --version <version id>` makes a processed version the one players
get: at once, or once review approves it in a game that's reviewed, while the current live
version stays. It's a change players see: dry run it, and run it only when the developer asks.
The result's `state` says what happened: `live`, `publishing`, `awaiting_review` or `held`.
Naming the version that's already live cancels a switch in progress. `--minor-update` requires
the version to go live as a minor update: it must have been uploaded with `--minor-update`, and
the game's allowance must be available.

## Review

`hm publish --game <id> --version <version id>` submits a version for review without making it
live; `hm versions live` makes it live once approved. A version already in review or approved
succeeds unchanged. It's a change: dry run it and get the developer's yes.

## Editing a game without a new build

`hm games edit --game <id>` saves a new version with the same build and changes only what its
options name: `--title`, `--description`, `--known-issues`, `--release-notes`, `--tags`,
`--platform`, `--mobile-orientation`, `--multiplayer-modes`, `--chat`, `--screenshots` (keep and
reorder) and `--remove-media`. Every part left out keeps its value. Lists replace the whole set,
and an empty value such as `--tags=` clears it. Tags are IDs from `hm catalogs get`, which also
gives each tag class's minimum and maximum.

The new version may go live when accepted, so pass `--make-live=false` unless the developer asked
for the edit to go live:

```sh
hm games edit --game <id> --description 'Hop between stars.' --make-live=false --dry-run
```

The same evidence rules hold as on the upload form: a platform is `supported` only where the game
was played start to finish. With `hm.json`, change the file and upload instead, so the file and
the game stay the same ([manifest-and-upload.md](manifest-and-upload.md)). Media are changed with
the `hm media` commands ([media.md](media.md)).

## Deleting, retiring and restoring

These are destructive and need `--yes-i-understand`. Show them as dry runs; the real run replaces
`--dry-run` with `--yes-i-understand`, only after the developer says yes to that exact command.

| Command | Does |
| --- | --- |
| `hm versions delete --game <id> --version <version id> --dry-run` | Deletes a version at once; its address stops working. Harmony refuses the live version, one going live, the test version and one still processing. |
| `hm games retire --game <id> --dry-run` | Takes the game down at once: no longer playable or listed, and versions processing or waiting to go live are abandoned. |

`hm games restore --game <id>` brings a retired game back and republishes its live version (a
change: dry run it and get the developer's yes).

## Check and report

Read the result back with `hm versions list --game <id> --format json` or `hm games get --game <id>`,
and report to the developer:

- each command you ran, whether it was a dry run, and its result: the version's ID and number and
  its `state` (`live`, `publishing`, `awaiting_review` or `held`);
- each command waiting for their yes, written out, dry run first;
- anything `hm` reported as owed or blocking, such as creator terms or a hold, with the page it
  named.
