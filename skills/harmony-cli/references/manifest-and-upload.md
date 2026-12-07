# The project manifest (hm.json) and uploading

Read this to describe a game in `hm.json`, create a game on Harmony, upload its first or a later
version, or settle an upload that was interrupted. Check the build first
([checking-a-build.md](checking-a-build.md)).

## Contents
- What hm.json is
- Writing hm.json
- What it holds
- Uploading with hm.json
- Uploading without hm.json
- A game's first version
- Later versions
- Interrupted uploads
- Check and report

## What hm.json is

`hm.json` is the checked-in file that declares what each upload of a game saves: which game, the
build folder, the texts, tags, platforms, players, the feedback setting and the media. It lives at
the top of the project and goes in version control with the game. It holds no secrets and names
no environment, so the same file works on the developer's machine and in CI.

## Writing hm.json

Let `hm init` write it rather than writing it from memory: it fills in the game's current values
and the published schema's address.

- **A game already on Harmony:** `hm init --game <id>`. It creates nothing on Harmony; it reads
  the game and writes its title, texts, tags, features, platforms, players and feedback setting.
  `hm games list` shows the developer's games and their IDs.
- **A new game:** `hm init --title 'Star Hopper'` creates the game on Harmony (private, where
  Harmony offers that) and writes its ID into `hm.json`. Creating a game is a change: dry run it
  and get the developer's yes. `hm games create --title 'Star Hopper' --manifest-dir .` does the
  same. Or write `hm.json` without a game ID and let the first `hm upload . --create` create the
  game.
- `--path <folder>` writes it in another folder. `hm init` never replaces an existing `hm.json`.

Media are never written by `hm init`, since the manifest names files. Add them by hand, or leave
them out to have `hm` take them from a `media/` folder by their usual names ([media.md](media.md)).

## What it holds

Check field names and values against `hm help init` and `hm help versions upload` for the
installed `hm` rather than guessing;
`hm upload . --dry-run` validates the file without sending anything. Keep the `$schema` line
`hm init` writes. A small manifest:

```json
{
  "$schema": "https://contracts.playharmony.ai/hm/v1/manifest.schema.json",
  "schema_version": 1,
  "game_id": "<the game's ID>",
  "build": "./dist",
  "title": "Star Hopper",
  "description": "Hop between stars, collect orbs, dodge comets.",
  "platforms": { "pc": "supported", "mobile": "unspecified", "controller": "unspecified", "vr": "unspecified" },
  "feedback_enabled": true
}
```

- Paths are relative to `hm.json` and must stay inside its folder.
- Leave `release_notes` out. Every upload sends the file, and release notes are never carried
  over from the previous version, so a committed note ships with every version, CI's included,
  until someone edits it. Pass `--release-notes` with each upload instead.
- A field left out keeps the current version's value; `null` clears it.
- Platforms follow the same evidence rules as the upload form (`harmony-publish`'s listing):
  `supported` only where the game was played start to finish.
- The texts are what players see. Draft them from the project, as `harmony-publish`'s listing
  does, and go through them with the developer. Tags are IDs from `hm catalogs get`.

Commit `hm.json` after `hm init` or `--create` writes the game's ID into it, so CI uploads to the
same game.

## Uploading with hm.json

`hm upload` is short for `hm versions upload`. From the folder with `hm.json`:

```sh
hm upload . --make-live=false --dry-run
hm upload . --make-live=false
```

The dry run packages and fingerprints the build, prepares the media and lists the steps, with no
network request; show it to the developer, and run the second line once they say yes. The real
upload packages the build `hm.json` names (the same files always give the same zip), prepares
each medium it declares, and saves the build, texts and media in one request, sending only what
differs from the current version. A save that would change nothing is refused. Options on the
command line override `hm.json` for that upload. When `hm.json` names no game yet, `--create`
creates the game from it and writes its ID back into `hm.json`: a change that needs the
developer's yes.

## Uploading without hm.json

Name the game and the build, a folder, a `.zip` or one `.html` file:

```sh
hm upload --game <id> --path ./dist --release-notes 'Fixes the jump' --make-live=false --dry-run
```

- **Going live.** Without `--make-live=false`, the upload may publish the version when it is
  accepted. Pass `--make-live=false` unless the developer asked for this upload to go live; then
  make it live as [versions-and-going-live.md](versions-and-going-live.md) says.
- **Waiting.** By default the command waits for processing (`--wait-timeout-seconds`, five
  minutes by default); `--no-wait` returns once the version is accepted. Accepted, and even
  processed (`ready`), doesn't mean live.
- **A minor update** is marked at upload with `--minor-update`.

## A game's first version

It also needs `--thumbnail <picture>` and at least PC or Mobile marked supported, such as
`--platform pc=supported` (with `--mobile-orientation portrait`, `landscape` or `both` when
Mobile is supported). Mark a platform supported only where the game was played start to finish,
as `harmony-publish`'s listing rules say. `--title` names it when the game has no title yet. Its
tags must meet each tag class's minimum (`hm catalogs get`). Upload the first version by hand,
not from CI: the developer chooses its thumbnail and platforms.

From `hm.json`, the same holds: the thumbnail is the thumbnail medium the manifest declares, or
else `media/thumbnail.*` by its usual name ([media.md](media.md)); `platforms` must mark `pc` or
`mobile` supported (with `mobile_orientation` when Mobile is); and its tags must meet each tag
class's minimum. `hm` refuses a first version that lacks any of them before sending anything.

## Later versions

Later versions keep the current title, description, thumbnail and platforms unless given.
Release notes (`--release-notes`) are never carried over.

## Interrupted uploads

If the command is interrupted or its last response is lost (exit code 9 or 130), the result names
an operation. `hm operations inspect <operation id>` shows it; `hm operations resume <operation id> --path <same build>`
continues it, with the same build and the same options as the upload. Never upload again
instead: that can make a second version. Operations are kept on the machine for 24 hours.

## Check and report

Read back what happened: `hm versions list --game <id> --format json` after an upload, and the
exit code of each command you ran. Report to the developer:

- each command you ran, whether it was a dry run, and its result: the version ID and number, its
  state (`processing`, `ready` or `invalid`) and whether it is live;
- the upload waiting for their yes, written out, dry run first;
- `hm.json` if you wrote or changed it, and that it should be committed with the game's ID;
- anything `hm` reported as owed or blocking, such as creator terms, with the page it named.
