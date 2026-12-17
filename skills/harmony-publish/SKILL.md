---
name: harmony-publish
description: Get a web game ready to upload to Harmony - relative file addresses for every engine and bundler, no service workers or browser file pickers, a script that checks the build or zip by file and line, a .zip with index.html at the top or one .html file, and a listing file for the My Creations upload form. Hands the upload to the harmony-cli skill when the developer has or wants hm, Harmony's command line, and otherwise to the upload form; never uploads by itself. Use when someone wants to publish, upload, package or zip a game for Harmony, or a game works locally but breaks when hosted.
license: MIT-0
compatibility: Any web game build. scripts/check_build.mjs needs Node 18 or newer and no packages.
metadata:
  harmony-docs: "https://playharmony.ai/developers/sdk.md#preparing-your-game-for-upload"
---

# Publish a web game to Harmony

Harmony hosts web games. The developer uploads a game from My Creations on Harmony, as one
`.html` file or as a `.zip` with `index.html` at the top. This skill gets the build right,
checks it, packages it, and writes a listing file with every field of the upload form filled in,
so the developer only has to copy them across. It doesn't upload by itself. When the developer
has `hm`, Harmony's command line, or wants it, the `harmony-cli` skill does the upload: a dry run
first, then the real one only with the developer's yes. Otherwise hand the developer the files
and tell them to upload them from My Creations.

A game doesn't need the Harmony SDK or a Game ID to be uploaded. Harmony adds its overlay
(sign-in, friends, chat, the badge and Shift+Tab) to every game it hosts, with no code. A Game
ID is required only for a standalone real game that uses the SDK (see the `harmony-sdk` skill).

Harmony's own guide is the "Preparing your game for upload" section of
https://playharmony.ai/developers/sdk.md. Read it when you can reach it, and where the two
differ, follow it.

## What changes when Harmony hosts a game

- The game runs in a frame on an address of its own, and the build is served under a folder of
  its own. Files loaded by an address starting with `/` aren't found. Load every file by a
  relative address.
- Fullscreen works as usual when the game asks for it from a click or key handler. Harmony makes
  the whole page fullscreen with the overlay above.
- The Harmony overlay releases pointer lock when it opens. Lock it again on the player's next
  click, or from `harmony.on("close")` in a game that uses the Harmony SDK.
- Downloads, `<input type="file">`, writing to the clipboard and `navigator.share` work. Reading
  the clipboard doesn't.
- `showSaveFilePicker` and `showOpenFilePicker` work only where Harmony's compatibility support
  is installed, which a game can't check. Keep a download and `<input type="file">` path as the
  default, or use `harmony.files.save` and `harmony.files.open` in a game that uses the Harmony
  SDK. If the game also calls a native picker, catch its error and fall back to that path.
  `showDirectoryPicker` doesn't work. `check_build.mjs` warns on the first two and fails on the
  directory picker.
- Service workers can't be registered, so PWA features don't work: no offline cache, no install.
- Saves in `localStorage` and `IndexedDB` belong to the game alone and stay in that browser. Harmony
  clears them when the player signs out or switches account. A game that uses the Harmony SDK can
  keep cloud saves instead (`harmony.storage`): turn on Player storage under Features when
  uploading, or its calls fail.
- Upload limits (size, file count) are shown in My Creations when uploading. Never assume a
  number: check there.

Native Save can clear an existing file when the player picks it, before the game writes, and
an abort doesn't restore it. Don't use it to overwrite a file the player can't afford to lose.
Picker handles are temporary: don't store them in IndexedDB or send them to a worker. See the
published [SDK guidance](https://playharmony.ai/developers/sdk.md) for details.

## Steps

1. **Read the project, then ask.** Find the engine or bundler, the build command, where the
   build lands (`dist`, `build`, `export`) and the version yourself. Then ask in one round, with
   a recommendation for each:
   - **One `.html` file or a `.zip`?** Recommended: a `.zip`. One file suits only small games
     with no assets loaded at run time.
   - **Where have you played it start to finish?** PC, a phone (and in which orientations), a
     controller, VR. This sets Supported platforms in the listing. Recommended: Supported only
     where they played it; Unknown or Not supported for the rest, as listing.md describes.
   - **Who plays?** Single player, local multiplayer, online multiplayer, co-op: tick every one
     that applies, at least one. This sets Players in the listing. Recommended: what the game
     has, as listing.md describes.
   - **Chat on or off?** Recommended: on, the form's default.
   - **The version,** only when the project has none. Recommended: `1.0.0` for a first upload.
   - **Upload with `hm` or the website?** Run `hm --version` first to see whether `hm` is
     installed. Recommended: `hm` when it is installed; otherwise the upload form in My Creations,
     unless the developer wants to install `hm`.

   The title, description and tags come later, drafted from the project in step 9. If the
   developer says "you decide", use the recommendations, mark a platform Supported only if you
   played it yourself, and list the assumptions in the hand-over.
2. **Set the build to relative addresses** and turn off PWA output. Per engine:
   [references/build-settings.md](references/build-settings.md).
3. **Fix the code** the checker would flag: service worker registration, the browser's file
   pickers, clipboard reads, root-absolute `fetch("/...")` and asset paths, localhost
   addresses. Don't add the Harmony SDK to replace a file picker; a download and
   `<input type="file">` work without it. Then search the game's own source (not vendor or
   minified files) for `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`,
   `new Function` and `setTimeout` or `setInterval` with a string, and make sure none of them gets
   a player name, a peer message, a save or a loaded file: those are shown with `textContent` and
   never run as code. The checker doesn't look for these, since a built bundle is full of library
   code that uses them safely.
4. **Build**, with the project's own build command.
5. **Test under a folder**, the way Harmony serves it: serve the folder above the build and open
   the build's subfolder, such as `http://localhost:8080/dist/`. Every file must load, with
   nothing missing in the network tab and no console errors.
6. **Check** the build folder:
   `node <this skill>/scripts/check_build.mjs <build folder>`, where `<this skill>` is the folder
   this file is in. Fix every ERROR. Look at each
   WARN and fix it unless it is a false alarm (a string that only looks like a path).
7. **Package**: [references/packaging.md](references/packaging.md). Zip the files inside the
   build folder, not the folder itself.
8. **Check the package** too: `node <this skill>/scripts/check_build.mjs <game.zip>`. It catches
   a zip with `index.html` one folder down.
9. **Write the listing**: `release/<game>-<version>-listing.md`, with every field of the upload
   form in the form's order: title, description, tags, supported platforms, players, the game
   file, media, chat and release notes. Draft them from the project, then go through them with
   the developer. See
   [references/listing.md](references/listing.md).
10. **Hand over the upload.** Give the developer the paths of the package and the listing, the
   file count and size the checker printed, and each WARN you left and why. Then:
   - **With `hm`:** load the `harmony-cli` skill and follow it from its step 1, which installs
     `hm` if the developer chose to and it isn't there yet: the listing's
     values go into `hm.json`, the upload is dry run first, and it runs for real only after the
     developer says yes. The listing's release notes go on the upload's `--release-notes`, not
     into `hm.json`. A first version also needs a thumbnail, PC or Mobile supported and enough
     tags, as harmony-cli's manifest-and-upload.md says for `hm.json`. Report what that skill
     reports. Play the game on Harmony once before sharing it: after a first upload with
     `--make-live=false` there is nothing to play yet, so, each with the developer's yes, set the
     new version as the test version (`hm test version set`) and open it (`hm test open`), or
     make it live while the game is still private.
   - **Without `hm`:** these next steps: open My Creations on Harmony, fill in the form from the
     listing, upload the package, compare it with the limits shown there, then play it on
     Harmony once before sharing it.

## Rules

- Never upload or sign in to Harmony except through the `harmony-cli` skill's steps, with the
  developer's yes. Never say the game was uploaded unless an upload ran and succeeded.
- In the listing, claim only what the game has: a platform is Supported only when it passes the
  "Supported when" test in [references/listing.md](references/listing.md), and the description
  lists only real features.
- Never state or hard-code an upload limit (the game file's size and file count). Point at My
  Creations, which shows them.
- Name the package after the game and its version, such as `star-hopper-1.4.0.zip`, so the
  developer can tell builds apart.
- Rebuild before packaging. A stale build folder is the most common reason a fix "didn't work".
- Keep the build's own structure. Don't flatten folders or rename files to make the zip tidier;
  the game's paths depend on them.

## Files

| File | Use |
| --- | --- |
| [references/build-settings.md](references/build-settings.md) | Relative addresses and PWA settings for Vite, webpack, Parcel, esbuild, Phaser, three.js, PlayCanvas, Unity and Godot |
| [references/packaging.md](references/packaging.md) | Making the `.zip` or the single `.html` on Windows, macOS and Linux |
| [references/listing.md](references/listing.md) | The upload form field by field (limits, tags, supported platforms, players, media, chat, release notes, new versions) and the listing file to write |
| [scripts/check_build.mjs](scripts/check_build.mjs) | Checks a build folder, `.html` or `.zip`: `index.html` at the top, service workers, file pickers, dev cheats left in, clipboard reads, root-absolute addresses, manifests, localhost, zip paths that leave the top folder. Exit code 1 on errors. `--json` for machine-readable output. |
