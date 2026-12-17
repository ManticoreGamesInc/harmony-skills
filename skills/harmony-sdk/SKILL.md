---
name: harmony-sdk
description: Add the Harmony SDK (@playharmony/sdk) to a web game that needs Harmony features in the game itself - cloud saves that follow the player to any device, the player's name, friends and presence, opening the overlay or pausing while it is open, and Save and Open file dialogs - showing Harmony text safely. Many games don't need it, since Harmony adds its overlay at upload. Use when a game should save progress to the cloud, show the player's Harmony name or friends, control the overlay, or save files through Harmony.
license: MIT-0
metadata:
  sdk-package: "@playharmony/sdk"
  sdk-status: preview
---

# Harmony SDK

Harmony hosts web games. Players play them in the browser, as a guest or with a Harmony account. The Harmony SDK (`@playharmony/sdk`) lets a game keep cloud saves, read who is playing and their friends, control the Harmony overlay, show file dialogs, and create website invitations carrying a lobby code.

Many games don't need the SDK. A game with no SDK and no Game ID uploads and plays on Harmony as it is, and its players still get the overlay, sign-in, friends and chat. Add the SDK only when the game itself uses one of the features below.

The SDK is in preview. Harmony adds calls and options often during the preview, and keeps each update compatible with existing games where it can, but an update may still change or remove a call the game uses. Install the latest version and keep it up to date, and use only the calls sdk.md documents. Check each call against [references/api.md](references/api.md) before you use it.

Harmony publishes the SDK docs for agents as plain Markdown at https://playharmony.ai/developers/sdk.md. Read it when you can reach it, and where the two differ, follow it. Don't fetch https://playharmony.ai/developers/sdk for this, since that page is drawn by JavaScript and a plain fetch returns an empty shell.

## Decide whether the game needs the SDK

Harmony adds its overlay to every game it hosts, with no code. Players already get:

- sign-in with a Harmony account, or play as a guest
- their friends, who is online and what they are playing
- chat with friends while they play
- the overlay, which opens over the game with Shift+Tab

Add the SDK only when the game itself needs one of these:

- cloud saves (`harmony.storage`), so progress follows the player to any device and browser
- the player's name, tag or id (`harmony.auth`)
- the player's friends and their presence (`harmony.friends`, for players signed in with an account)
- to open or close the overlay from the game, or pause while it is open (`harmony.open`, `harmony.on`)
- to move the overlay's badge to another corner, or change the overlay's hotkey (the `badgeCorner` and `hotkey` options)
- Save, Save As or Open dialogs through Harmony (`harmony.files`), which work in every hosted game
- a website invitation carrying the game's lobby code (`harmony.getJoinUrl`); the game still owns its multiplayer service and lobby validation

If the game needs none of these, don't add the SDK, and don't ask for a Game ID. Without the SDK:

- The game keeps one save for the device, since it doesn't know who is playing. It stays in that browser, and Harmony clears it when the player signs out or switches account.
- The overlay's badge sits in the top-right corner on a phone and the bottom-right corner elsewhere, and Shift+Tab opens the overlay. The game can't move the badge or change the key, so it keeps those corners clear and doesn't use Shift+Tab.
- The game isn't told when the overlay opens. Opening it moves keyboard focus out of the game, so the window gets a `blur` event: pause on `blur` (which also covers switching tabs or apps), and let the player resume rather than resuming on `focus`. The game's own pause key or button stays as well.
- Downloads and `<input type="file">` still work in a hosted game, so a save can be exported as a download and imported from a file. Keep that as the default. `showSaveFilePicker` and `showOpenFilePicker` work only where Harmony's compatibility support is installed, which the game can't check: if it calls them, it catches the error and falls back to the download and file input. They are separate from `harmony.files`: don't mix their handles with its file IDs.

Native Save can clear an existing file when the player picks it, before the game writes, and an abort doesn't restore it. Picker handles are temporary: don't store them in IndexedDB or send them to a worker. See the published [SDK guidance](https://playharmony.ai/developers/sdk.md) for details.

The SDK can be added later, when the game's design calls for one of its features.

Once a game attaches to Harmony itself, Harmony sees this on upload and doesn't add a second overlay.

## Ask the developer first

Ask in one round, and only what the game's code and design brief (`docs/design.md`, if there is one) don't already answer:

- **Which features the game uses:** cloud saves, the player's name, friends and presence, a button that opens the overlay, pausing while the overlay is open, file dialogs, lobby invitation URLs. Recommended: cloud saves if the game keeps progress, and otherwise only the features the game's design uses. With none, don't add the SDK, and stop here.
- **The Game ID,** only for a standalone real game. Hosted games and the fake can call `attach()` without options. It is on the game's page in My Creations on Harmony. There is no default; never invent one. If they don't have it yet, put the placeholder `YOUR_GAME_ID` in one constant and list it as open when you finish.

Don't ask whether the game uses Shift+Tab: search its input code. If the developer says "you decide", use the recommendation and say which features you picked.

## Install and attach

The SDK comes two ways, with the same options and the same handle:

- **The package,** `attach` from `@playharmony/sdk`, for a game built with a bundler such as Vite or webpack. Use it when the game has a `package.json` and a build step.
- **A script tag,** `PlayHarmony.attach` from Harmony's loader, for a game with no build step, such as plain HTML and JavaScript files. Use it when the game has no bundler, rather than adding one.

Either way, attach once, as the page loads. Hosted games and the fake need no options. A standalone real game requires its Game ID and a connected container. It connects the game to Harmony, adds the overlay over the game's container, and gives back the handle used for every other call. Start the game without waiting for it, and catch failures so the game plays on without Harmony's features: every feature that uses the handle has to cope with it being `null`.

### With the package

```
npm install @playharmony/sdk
```

This installs the latest version. Update it when a new one comes out: `npm install @playharmony/sdk@latest`.

`attach` returns a promise of the handle. Don't `await` it before the game starts, or at the top level of a module: in the window a player signs in through, it never settles, and when Harmony can't load it can take a while to reject. It rejects with a `code`: `"sdk_unavailable"` when the SDK couldn't load, or `"invalid_params"` when an option is missing or wrong.

```ts
import { attach, type GameServicesHandle } from "@playharmony/sdk";

// Hosted games and the fake need no options.
// Set once Harmony is ready. Stays null if it can't start.
let harmony: GameServicesHandle | null = null;

attach()
  .then((handle) => {
    harmony = handle;
    // onHarmonyReady is your own: read the session, listen to the overlay.
    onHarmonyReady(handle);
  })
  .catch((error) => {
    // The game plays on without Harmony's features.
    console.warn("Harmony is not available", error);
  });

// startGame is your own. It runs now, without waiting for Harmony.
startGame();
```

### With a script tag

Load Harmony's loader first in `<head>`, then attach through the `PlayHarmony` global. `PlayHarmony.attach` is available immediately after the loader. It returns a promise of the handle. Use `.then()` and `.catch()` while the game starts without waiting. A sign-in window returns to the game's page to finish sign-in, with `window.__MANTICORE_AUTH_RETURN__` set: don't start the game in that window. The attach code can go in an inline script at the end of `<body>` or in the game's own script file.

```html
<!-- First in <head>: -->
<script src="https://cdn.playharmony.ai/v1/loader.js"></script>

<!-- At the end of <body>, after the game's element exists. startGame is your own. -->
<script>
  // A sign-in window returning to this page finishes sign-in; it doesn't start the game.
  if (!window.__MANTICORE_AUTH_RETURN__) {
    startGame();
    if (window.PlayHarmony) {
      PlayHarmony.attach().then((harmony) => {
        // Read the session and subscribe to the overlay here.
      }).catch((error) => {
        console.warn("Harmony is not available", error);
      });
    }
  }
</script>
```

While developing, the page loads the fake loader in place of this one: see [Test with the fake](#test-with-the-fake).

### For both

- `gameId` is required only for standalone real games. Ask for their Game ID from My Creations; never invent one. Hosted games use host metadata and the fake supplies a development ID.
- `container` defaults to the document in hosted games and the fake. Standalone real games require a connected wrapper or canvas, never `document.body` or `<html>`.
- Attach as the page loads, not after a title screen or menu, since a sign-in returns to the game's page to finish. If the canvas comes later, attach to a wrapper element that is in the page from the start, and put the title screen and canvas inside it.
- Import the SDK before any code that changes the page's address, such as a client-side router: sign-in returns to the address the game started at.
- Keep the handle as it is. The handle and its services, such as `auth` and `storage`, are frozen: don't add fields to it, and keep it out of stores that wrap objects in deep proxies, such as Solid's `createStore` or MobX's `observable`.
- Call `harmony.detach()` when the game shuts down. After detach, `getJoinUrl` still validates its arguments and resolves to `null` for valid calls.

## Show text from Harmony as text, never as HTML

Treat any text the SDK gives your game as written by a player or a creator. Harmony passes it on exactly as written: plain text, never HTML. That covers display names, tags and file names.

- Put text on the page with `textContent`, or draw it with the canvas's or engine's text call, such as `fillText`.
- Never pass it to `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write`, and never build HTML from it with strings. Text such as `<img src=x onerror="…">` runs as code there, inside the game.
- React and Vue show text safely, except through `dangerouslySetInnerHTML` and `v-html`.
- Set attributes through the element, as in `element.setAttribute("title", name)`, never by writing them into HTML.
- In an engine, use its plain text object, not one that reads markup (PixiJS `HTMLText`, a Phaser BBCode plugin).
- For one-line labels and toasts, drop control and invisible characters (newlines, right-to-left overrides, zero-width) and cap the length, so a long or odd game title can't break the layout or flip the label.
- Never put it in a URL, `href`, `src`, CSS or file path, and never run it as code (`eval`, `new Function`, a string passed to `setTimeout`).

See [references/showing-text.md](references/showing-text.md) for examples in plain DOM, canvas, React and Vue, and the patterns to look for when reviewing a game.

## Rules that are easy to get wrong

- **Use only the documented calls.** Anything in the package that [references/api.md](references/api.md) doesn't list is internal and can change in any release. Friend requests, chat and account changes happen in the overlay. Don't build screens for them: open the overlay with `harmony.open()`, which takes no argument.
- **Sign in from a player action.** To offer sign-in from the game's own button, call `harmony.auth.signIn()` from the player's click or key press, since it may open a window. It resolves with the session sign-in ends in, so check its `kind`.
- **Guests have no friends list.** Check that `session.kind` is `"account"` before calling `friends.list` or showing friends; otherwise it rejects with `"guest_not_allowed"` (a guest) or `"not_signed_in"`. For a guest, show the game without friends, and offer a sign-in button that calls `harmony.auth.signIn()`.
- **Names are not unique.** Two players can share a display name. Key everything on `accountId`, and show the 4-character `discriminator` tag beside the name where players need telling apart. The tag is never part of `displayName`.
- **Check the session kind.** `auth.getSession()` returns a session whose `kind` is `"account"`, `"guest"`, `"signedOut"`, or `"legalRequired"` while the player accepts updated terms in the overlay. Treat any kind but `"account"` and `"guest"` as not signed in. Only account and guest sessions have `accountId`, `displayName` and the other fields.
- **Every call can fail.** Besides the codes its own section in [references/api.md](references/api.md) names, any call can reject with the `code` `"invalid_params"`, `"not_connected"`, `"unknown_method"` or `"internal"`. Wrap calls so the game keeps playing without Harmony's features, and branch on `error.code`, never on the message.
- **A guest keeps their id.** A guest who creates an account keeps the same `accountId`, so their saves carry over and the game plays on without a restart.
- **Load saves as the game starts, and again when the player changes.** Harmony restarts a hosted game when the player signs in, signs out or switches account, and clears the game's browser storage when they sign out or switch account. It doesn't restart when a returning player accepts updated terms, so load again in `auth.onSessionChanged` when the `accountId` changes. Don't save until that player's save has loaded, or one player's progress can end up in another's save.
- **Authenticate server saves.** For the game's own backend, use `auth.getBackendToken()` and verify its signature, issuer, game audience, type and expiry on the server before using its `sub` as the owner. A browser-supplied `accountId` is not proof of identity. See [references/api.md](references/api.md#harmonyauthgetbackendtoken) for the contract and fake-token restrictions.
- **Keep progress in `harmony.storage`.** It is Harmony's cloud saves: each player's saves stay with their account and follow them to any device. Keep a second copy in `localStorage` or `IndexedDB`, keyed on `accountId`, for when `harmony.storage.isAvailable()` is false or a call fails. See [Cloud saves](#cloud-saves).
- **Pause while the overlay is open.** Use `harmony.on("open", …)` and `harmony.on("close", …)`. They fire however the overlay opened, including the player's Shift+Tab. The overlay releases pointer lock when it opens, so a game that locks the pointer locks it again from `harmony.on("close", …)` or on the player's next click.
- **The game gets no input while the overlay is open.** The SDK stops keyboard and pointer input before the game's listeners see it, and a click on the game closes the overlay. A key the player was holding still gets its `keyup`. The one exception is a capture listener on `window` that the game added before attaching: it should return early while `harmony?.isOpen()` is true, and not cancel keys, or typing in the overlay loses characters.
- **Don't fight the overlay's hotkey.** Shift+Tab opens the overlay by default. If the game uses Shift+Tab, pass a different `hotkey` to `attach`, or `null` to turn it off and open the overlay from the game's own button.
- **File dialogs need a player action.** Call `files.save` and `files.open` from a click or key handler. Called at any other time, a first save downloads the file instead, and an open fails. Firefox and Safari have no save dialog, so there a save always downloads. Handle the `"cancelled"` and `"downloaded"` outcomes, and catch rejections: each has a `code` (`"no_user_activation"`, `"busy"`, `"file_not_found"`, `"file_too_large"` and others) listed in [references/api.md](references/api.md).
- **Check files the player opens.** The player can pick any file. Validate `data` before using it: copy each known field, checked, into a new object, and never merge the parsed data over the game's state or defaults with `Object.assign`, spread or a deep merge. Show its `name` as text. Saves from `harmony.storage` and `localStorage` get the same checks.
- **Use `playingSameGame` to find friends visibly playing this game.** Titles and other activity remain inside the overlay.
- **Every listener returns a stop function.** Call it when the screen or component that listens goes away.
- **Invitation URLs grant no access.** Use `harmony.getJoinUrl({ params: { join: roomCode } })` for the attached game; don't construct hosting URLs or copy sharing keys. Prepare the URL before the Copy Invite click, handle `null` and `invalid_params`, and write to the clipboard directly from that click with a manual-copy fallback. The fake returns `null`. See [the invitation contract and example](references/api.md#harmonygetjoinurl).
- **No call reports the SDK's version.** It is in the browser console on every attach, and in the overlay's About dialog, opened from the Harmony mark in its header.

## Cloud saves

When the game keeps progress, save it with `harmony.storage`. The storage section of [references/api.md](references/api.md#storage) has every call and a complete example: the save format, loading, saving, and the copy in the browser.

- **The developer turns it on.** Tell them to turn on Player storage under Features when they upload or edit the game in My Creations. Without it, calls fail with `"permission_denied"`. It works only in games hosted on Harmony that attach to the SDK themselves. In the fake it works without turning anything on, and saves stay in the browser.
- **Pick the space.** Use `scope: "game"` for this game's saves, and `"creator"` only for data all of the developer's games share.
- **Check before each save.** `isAvailable()` is false while no one is signed in or storage is off. Save to the browser's copy first, then to the cloud, so a failed call loses nothing.
- **Never write over a save unread.** Create a save with `mustNotExist: true`, and replace one with the `etag` you last read or wrote. On `"etag_mismatch"`, another tab or device saved first: read the save again and decide which to keep.
- **Give every save a format version and a checksum,** and check both when you load it. Never replace a save from a newer build of the game.
- **Players can change their own saves.** Check every field, and never trust a save for purchases, ranks or leaderboards.
- **Save at checkpoints** and the ends of levels, not every frame: saves are rate limited for each player.
- **Move old saves over.** A game that already keeps a browser save loads both, plays from whichever is further along, and writes that one to the cloud at the next save. Keep reading the old key and format, so players don't lose progress.
- **Read the limits** with `harmony.storage.usage()`. Never write a number into the game, since Harmony can change them. On `"limit_reached"`, save less, or let the player choose a save to delete.
- **Suggest an account to guests with progress.** A guest can save, but plays in only one browser, and a guest who doesn't visit for 24 hours is deleted, with their saves. Creating an account keeps them.

For progression, versions and migrations, and Export and Import, see the harmony-progression skill.

## Test with the fake

While the developer works on the game, it attaches to the fake: the real SDK with a simulated backend of bot friends and chat, and no sign-in. It downloads like the real SDK, so it needs a network connection. The overlay shows `fake` at the bottom of its panel. The release build attaches to the real Harmony. Develop and test against the fake; don't write a mock of the SDK.

- **With the package,** the bundler's development build picks the fake on its own: Vite's dev server, webpack's `--mode development`, esbuild with `--conditions=development`. Parcel needs package exports turned on, and Rollup the `development` export condition. `vite build` is a release build.
- **With a script tag,** load `https://cdn.playharmony.ai/v1/fake-loader.js` in place of `https://cdn.playharmony.ai/v1/loader.js` while developing, and swap the real loader back before the game ships.
- **Automated tests** in a DOM emulation such as jsdom use `loadFakeGameServices` from `@playharmony/sdk/testing`, which downloads the fake and returns its `attach`. Import it only from test files, and raise the hook's timeout, since the download can take up to 30 seconds. See "Testing with the fake" in [references/api.md](references/api.md); the harmony-testing skill covers the rest of a game's tests.

## Theme the overlay

The overlay uses Harmony's light theme by default. To match it to the game's palette, set the `--mtc-*` CSS custom properties on an ancestor of the container: see "Theming the overlay" in [references/api.md](references/api.md).

## Check your work

- Run the dev server, or the page with the fake loader. The game starts at once, the overlay shows `fake`, and each feature works with the fake: the name, the bot friends, pausing when the overlay opens, any file dialogs. With cloud saves, progress is still there after a reload.
- Run the release build locally (with Vite, `vite build` then `vite preview`), with the real loader for a script tag. Harmony isn't there, so the game must start and play on without it, and every Harmony feature copes with `harmony` being `null`: hidden, or replaced by a fallback.
- Search the code for the patterns in "Reviewing a game" in [references/showing-text.md](references/showing-text.md).
- Check every SDK call against [references/api.md](references/api.md), and, with the package, that the game has the latest SDK version (`npm outdated @playharmony/sdk` lists nothing).
- With a script tag, check the page loads `loader.js`, not `fake-loader.js`, before the game is uploaded.
- The fake has no sign-in, so sign-in is tested on Harmony. After upload, test as a guest and with an account: the name, friends, pausing on Shift+Tab, and any file dialogs. With cloud saves, turn on Player storage first, save in one browser, then sign in to the same account in another and check the progress is there.

When you finish, tell the developer which features you added (or that the game doesn't need the SDK), the SDK version installed (with a script tag, the console shows it on attach), that they should update it when a new one comes out, whether a standalone real game still needs its Game ID, with cloud saves that they must turn on Player storage in My Creations, and what to test on Harmony.

## Upload to Harmony

Upload the game from My Creations on Harmony, as one `.html` file or as a `.zip` of a web build with its `index.html` at the root of the zip. Any engine that exports to the web works. The game runs in a frame on an address of its own, with the overlay in the page around it. A game without the SDK uploads the same way; a Game ID is required only for standalone real games.

## API reference

[references/api.md](references/api.md) lists every public call, its options and the fields of what it returns, with an example of each. Read it before writing code that calls the SDK, and use only the calls it lists.
