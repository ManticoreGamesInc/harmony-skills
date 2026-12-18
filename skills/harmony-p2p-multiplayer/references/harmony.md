# Multiplayer in a game hosted on Harmony

Harmony hosts web games and adds its overlay (sign-in, friends, chat) to each one. It runs no
game servers and relays no game traffic. With the Harmony SDK (`@playharmony/sdk`), a game gets
lobbies, invites, WebRTC signaling and TURN credentials, and Harmony lobbies are the
recommended way to gather players on Harmony (`lobbies.md`). A game that doesn't use the SDK
can still run the P2P rooms in this skill, with typed names and a copied code. This file covers
what is different on Harmony on either path.

The SDK's docs for agents are at https://playharmony.ai/developers/sdk.md; read them before
calling the SDK, and use only the calls they list. Where this file and those docs differ,
follow the docs.

## Contents
- What Harmony does and doesn't do for multiplayer
- Player names
- Inviting friends
- The overlay and pausing
- The game's frame
- Before release

## What Harmony does and doesn't do for multiplayer

- **Lobbies, invites, signaling and TURN, with the SDK.** Each is a feature turned on for the
  version where it's uploaded; `lobbies.md` covers them. Every multiplayer service has an
  `available` flag: show multiplayer buttons only while it's true, and keep solo play working
  while it isn't.
- **No game servers, relays or skill matchmaking.** The match, its state and its networking
  are the game's. Quick match joins lobbies with exactly the same `data`, nothing smarter.
- **Friends, with the SDK.** `harmony.friends.list()` gives the player's friends with `online`
  and `playingSameGame`, for a hint on the room panel. With lobbies,
  `harmony.lobbies.list({ scope: 'friends' })` lists this game's lobbies the player can join that
  hold a friend.
- **Without the SDK,** nothing above is available: the signaling and TURN are yours, as in
  `self_hosting.md`.

## Player names

Players type their name in a field on the room panel, saved with the game's settings. It
starts as a random handle (`RustySprocket42`), so a player who never touches it still has a
name. That is all a game without the SDK needs.

In a game that already uses the SDK, start the field with the player's Harmony name instead.
The player can still change it:

```js
// harmony is the handle from attach in a game that uses the SDK; null otherwise.
async function startingName() {
	// What the player typed last time, if anything. Stored settings can be edited, so clean it.
	const saved = cleanName(loadSettings().roomName, 20, "");
	if (saved) {
		return { name: saved, tag: "" };
	}
	if (harmony) {
		const session = await harmony.auth.getSession();
		if (session.kind === "account" || session.kind === "guest") {
			return { name: cleanName(session.displayName, 20), tag: cleanId(session.discriminator, 4) };
		}
	}
	return { name: randomHandle(), tag: "" };   // randomHandle is your own, as in RustySprocket42
}
```

- **Send only the name and the tag.** Never put `accountId` or tokens in the look or any
  other message. Every peer, and anyone who tries the code, sees what you send.
- **A name from a peer proves nothing.** Over P2P, any client can claim any name, including a
  Harmony player's. Clean it with `cleanName(name, 20)` (Harmony names are up to 20
  characters) and the tag with `cleanId(tag, 4)`, like any other peer input, and never show it as a verified Harmony identity.
- **Show the tag.** Two players can share a name. Show the 4-character Harmony tag beside it
  when there is one, or a short tag of your own otherwise (see "Validating peer input" in
  `security.md`), wherever players pick someone (join request, kick, partner row).
- **Follow sign-in changes (SDK only).** Listen with `harmony.auth.onSessionChanged` and send
  an updated look while in a room, so a guest who creates an account mid-session shows the new
  name. Leave a name the player typed alone.

## Inviting friends

**With Harmony lobbies,** invite through Harmony (`lobbies.md`, "Invites and joins from outside
the game"): an Invite button calls `harmony.lobbies.openInviteDialog()` from the player's click,
Copy link copies `getShareUrl()`, and the code itself stays visible for reading out. Friends also
see Join on the player's row in the overlay. Keep a Copy button for the code as well.

**With your own rooms,** inviting is sharing the code, and Copy does that in every game:

- **Copy** puts the code on the clipboard. Say what to do next: "Code copied. Send it to a
  friend." If the copy fails, select the code on screen so the player can copy it themselves.
  Players paste it into Harmony's chat, or anywhere else they talk.
- **Invite friends (SDK only).** This button copies the code and opens the overlay with
  `harmony.open()`, where the player can paste it to a friend in chat. Say what to do next:
  "Code copied. Paste it to a friend in chat." Without the SDK, leave the button out; Copy does
  the job.
- Keep the bare code available: it reads cleanly when typed, and chat may not make links clickable.
- **Copy Invite URL (SDK only).** A game can prepare `harmony.getJoinUrl({ params: { join: roomCode } })` when the room is ready, then copy that prepared URL directly from a click, with a selectable-text fallback. Read `join` from the recipient game's query before a router changes it and pass it through the game's existing room validation and consent flow. The fake returns `null`; invalid arguments reject with `invalid_params`. The URL grants no game or room access and includes no sharing key. See the [complete invitation example](../../harmony-sdk/references/api.md#harmonygetjoinurl) for lifecycle, bounds and reserved names. Do not substitute a constructed hosting URL when the helper is unavailable.

## The overlay and pausing

The overlay sits over every game on Harmony, with or without the SDK. A game without the SDK
isn't told when it opens (the window only gets a `blur` event), which is fine in a room: the
world keeps running anyway, and the overlay takes the player's input while it is open.

A game that uses the SDK hears it open and close (`harmony.on("open")` and
`harmony.on("close")`) and normally pauses. In a room, don't: a pause on one machine desyncs
the others.

- **Solo, with the SDK:** pause on open, resume on close, as usual.
- **In a room:** keep the shared world running and keep sending heartbeats and state. Stop the
  local player's input (the overlay takes input anyway). With the SDK, also show the partner a
  short notice ("<name> is in the Harmony menu"). The guest's own avatar stands still; it
  doesn't vanish.
- **Host in the overlay:** the host's simulation keeps ticking. The overlay sits over the game
  in the same tab, so the tab isn't hidden and the render loop keeps running.

## The game's frame

A Harmony game runs in a frame on its own address, inside Harmony's page.

- **Pasting a code.** Reading the clipboard doesn't work in a hosted game, so there is no Paste
  button: players paste into the code field with Ctrl+V, Cmd+V or a long press. Writing to the
  clipboard (a Copy button) works. Clean pasted text as usual.
- **Where settings live.** Keep the "consent shown" flag and the typed name in `localStorage`
  or `IndexedDB` with the game's other settings. In a game that uses the SDK, key them on the
  player's `accountId` when there is one, so players sharing a device each see the consent
  notice.
- **Bundle PeerJS**, or Harmony's shim, with the game's build rather than loading it from a CDN.

## Before release

- Test with two players on the uploaded build on Harmony, not only on your own server: host
  in one browser, join from another on a different network. Harmony's docs don't say whether
  the frame limits WebSocket or WebRTC connections, so confirm signaling, the direct
  connection and TURN all work there.
- If the game uses the SDK, also play a session without it (on a local server, where it
  isn't attached), to check the typed name and Copy still work.
- Own rooms: bump the room version with every build you upload. A player with an old tab open
  then gets the "different versions" deny instead of a broken session; make that message say to
  reload the page. Harmony lobbies need no version: players on different uploaded files never
  meet, and Harmony tells a player when a reload would let them join.
