# Harmony lobbies and the PeerJS shim

On Harmony, a game that uses the Harmony SDK gets everything a P2P room needs besides the game
itself: lobbies with codes, share links, invites, host approval and kicks, WebRTC signaling
between lobby members, and TURN credentials from a key the creator stores. The PeerJS shim
(`@playharmony/webrtc/peerjs`) carries PeerJS code over all of it. This file is that path. The
netcode in `protocol.md`, `sync.md`, `turn_based.md` and `shared_objects.md`, and the input
validation in `security.md`, apply unchanged.

The SDK docs for agents are at https://playharmony.ai/developers/sdk.md. Their Multiplayer
section has every call, error and limit; read it before writing lobby code, and where it and
this file differ, follow the docs.

## Contents
- What Harmony takes over, and what stays the game's
- Setup
- The calls every lobby game must make
- Hosting and joining
- Channels over the shim
- Approval, kicks and codes
- Invites and joins from outside the game
- When the host leaves, reloads or the lobby is lost
- TURN
- Godot web exports
- Testing

## What Harmony takes over, and what stays the game's

| Concern | With Harmony lobbies | Without (`p2p_room.js`) |
| --- | --- | --- |
| Room code | The lobby's 5-character code, `lobby.code` | `newCode()`, 12 characters |
| Signaling server | Harmony | PeerJS public server or your own |
| Peer ids | The player's account id, always | Namespace plus code |
| Host approval | `admission: 'approve'`, `onAdmissionRequest`, `approve`/`deny` | `request` event |
| Kick, new code | `kick(id, { rotate: true })`, `ban` for good | `kick()` and `rekey` |
| Version check | Harmony lets only players on the same uploaded files meet | Version handshake and `fingerprint()` |
| Who's in the room | `lobby.members`, with `connected` and `disconnected` | The game's own list |
| Ready-up | Member data (`setMemberData({ ready: 'yes' })`) or the game's own messages | The game's own messages |
| Inviting | Harmony's picker (`openInviteDialog()`), share links, friends' Join | Copy the code |
| TURN | A key the creator stores; credentials refreshed by the shim | Your own TURN and `loadIce()` |
| IP notice | Harmony shows a "Peer-to-peer" tag on the game page | The game's consent notice |
| Validating peer messages, heartbeat, channels, sync | **Still the game's** | The game's |

Peers still see each other's public IP addresses. With the PeerJS shim, use a star (guests
connect only to the host), so only the host learns everyone's. The Godot addon's mesh is a full
mesh, where every member sees every other's, which is fine for small lobbies. Harmony shows no consent prompt; a game may keep a
short line on its lobby screen ("Players in your lobby can see your IP address"), but needs no
blocking popup.

## Setup

1. Turn on **Lobbies** and **Signaling** for the version where it's uploaded (Lobbies needs the
   Online multiplayer mode), and set **max players per lobby**. Turn on **Invites** too, for
   Harmony's picker and friends' Join.
2. Attach the SDK (`attach`, as the harmony-sdk skill shows) and install
   `@playharmony/webrtc`.
3. Replace `import { Peer } from 'peerjs'` with `import { Peer } from '@playharmony/webrtc/peerjs'`
   and create the peer with the handle: `new Peer({ harmony })`. A script-tag build defines
   `Peer` and `peerjs` on the page as PeerJS's does.
4. Show multiplayer buttons only while `harmony.lobbies.available` and
   `harmony.lobbies.signal.available` are true, and listen with `onAvailabilityChanged`. Solo
   play must work while they're false.

The shim ignores an id passed to `new Peer(id)` and PeerJS's own server options (`host`,
`port`, `key`), with a console warning. It carries data connections only; media calls fail.

## The calls every lobby game must make

Harmony shows Join buttons and invites for the game, so it checks that joins work:

- **`markConnected()` within 60 seconds** of `create`, `join` or `joinOrCreate`. The host
  calls it as soon as its peer is listening; a guest calls it when its connection to the host
  opens. A member who doesn't is removed (`not_connected`), and a host who doesn't ends the
  lobby. Call it again whenever the lobby goes back to `initializing` (a host reload or a new
  host). It's safe to repeat.
- **`leave()`** whenever the player leaves the session with the tab still open: back to the
  menu, rematch declined. After a connection that never opened,
  `leave({ reason: 'connection_failed' })`, so network failures don't count against the game.
- **Joins from outside**: read `pendingJoin()` after `lobbies.ready`, and handle
  `onJoinRequested` (below).

The SDK logs a console error for every removal the game didn't ask for. `not_connected` in the
console means a code path forgot `markConnected()`.

## Hosting and joining

```js
import { Peer } from "@playharmony/webrtc/peerjs";

const peer = new Peer({ harmony });          // opens with the player's account id
await harmony.lobbies.ready;

// Host: create, listen, confirm.
async function host() {
	const lobby = await harmony.lobbies.create({ visibility: "friends", maxPlayers: 2 });
	peer.on("connection", acceptGuest);      // your handshake, as in protocol.md
	await harmony.lobbies.markConnected();
	showCode(lobby.code);                    // render as text
}

// Guest: join by code, connect to the host, confirm once open.
async function joinByCode(typed) {
	const result = await harmony.lobbies.join({ code: typed.trim() });
	if ("pending" in result) {
		return showWaiting();                // approval lobby: wait for onChanged
	}
	connectToHost(result.hostAccountId);
}

function connectToHost(hostId) {
	const conn = peer.connect(hostId, { reliable: true });
	conn.on("open", () => harmony.lobbies.markConnected());
	conn.on("error", () => harmony.lobbies.leave({ reason: "connection_failed" }));
	startSession(conn);
}
```

- **Only `kicked` and `banned` end the player's session.** Every other `onChanged` reason
  ends the lobby membership, not the match. Handle `onChanged(lobby, reason)` in one place:
  on `kicked` or `banned`, close the connection and go to the menu; on `left` (which includes
  Leave in the overlay's Lobby tab), leave the session as the game's own Leave would.
- **The game's connection and the lobby can disagree.** When the host's connection to a guest
  dies (heartbeat timeout, `protocol.md`) but the lobby still lists them, the host removes them
  with `kick(id, { quiet: true })`, which lets them rejoin.
- **Quick match:** `joinOrCreate({ maxPlayers, data: { mode } })` joins a public lobby whose max
  players and `data` match exactly, or creates one. A player who created it is the host
  (`isHost()`). A guest that lands in a lobby still `initializing` waits for `onChanged` to
  report `ready`, then connects; if that lobby ends first, quick-match again.
- **Lobby data** (`data`, 8 keys and 1,024 bytes) is read by anyone listing lobbies: game mode,
  map, never secrets. **Member data** (4 keys, 256 bytes) is members-only coordination, such as
  ready and team. Neither is trusted game state.

## Channels over the shim

The shim keeps PeerJS's channel options and exposes `connection.peerConnection`, so
`transport.md`'s channel rules hold:

- `reliable: true` for control and events. As with PeerJS, `reliable` chooses an ordered
  channel.
- Add the lossy snapshot channel as a pre-negotiated data channel on `conn.peerConnection`
  (`negotiated: true` with a fixed `id`, `ordered: false, maxRetransmits: 0`), exactly as
  `transport.md` shows. It needs no extra signaling.
- `metadata` isn't sent (it's free-form); the shim drops it with a warning. Send what it held in
  the first reliable message, or in member data.
- Lost offers and answers are sent again by the shim; a connection that still can't form fails
  with `negotiation-failed`. Connecting to someone outside the lobby fails with
  `peer-unavailable`.

Everything from a peer is still untrusted: size caps, strict parsing, range checks, allow-lists
and plain-text rendering, as `security.md` says. Harmony identifies who sent signaling, so a
connection's `peer` is a real lobby member's account id, but what they send can still be
anything. `p2p_room.js`'s validation helpers (`cleanName`, `cleanId`, `clampNumber` and the
rest) work on any message; import them without using its room.

Heartbeats stay the game's (`protocol.md`): Harmony knows whether a player's tab reaches
Harmony, not whether your connection to them is alive.

## Approval, kicks and codes

- `admission: 'approve'` makes joins by code, link or browse wait for the host. The host gets
  `onAdmissionRequest({ requestId, displayName, profilePictureUrl, isFriend })` and calls
  `approve` or `deny`; show it with the game's join-request screen (`ui.md`), names as text.
  The joiner's `join()` answers `{ pending: true }`; show "Waiting for the host…" with Cancel
  (`leave()`), and handle `approved`, `denied` and `expired` from `onChanged`. Requests expire
  after about 60 seconds.
- The host's own invites and its friends' Join skip approval.
- `kick(id, { rotate: true })` removes a player and changes the code, so they can't type the old
  one again; `ban: true` keeps them out for the lobby's life.
- `codes: false` gives a lobby no code or share link, for invite-only play.
- A code lets anyone in (subject to approval). Show it, hidden until revealed if the game
  streams well, and let the host rotate it (`update({ rotate: true })`).

## Invites and joins from outside the game

- **Invite friends**: `harmony.lobbies.openInviteDialog()` from the player's click opens
  Harmony's picker. The game isn't told who was invited.
- **Share link**: `await harmony.lobbies.getShareUrl({ params })` answers a link into the lobby,
  or `null` while codes are off. Copy it from a click, with selectable text as a fallback.
- **Arriving from an invite, link or Join**: after `lobbies.ready`, `pendingJoin()` answers the
  target. Join it with `harmony.lobbies.join(target)` (then as `joinByCode`), or
  `declineJoin()`.
- **While the game runs**, the overlay's Join and Accept call `onJoinRequested(target)`. Ask
  the player if they're mid-match, then leave the current session and join, or call
  `declineJoin()`. A join that succeeds or goes pending finishes the request at once; a join
  into the lobby the player is already in answers it unchanged with no `onChanged`. Without a
  listener the overlay offers to reload the game to join.
- Invites end once their recipient joins the lobby, and Harmony sends none to a member.
- Names starting `mg:`, and `k`, `friend`, `t`, `code`, `state`, `error`,
  `error_description`, `error_uri`, `iss`, are Harmony's: never use them as the game's own
  parameters.

## When the host leaves, reloads or the lobby is lost

- **Host leaves**: by default the lobby ends (`host_left`), which suits host-authoritative
  games. `hostLeaves: 'migrate'` moves the lobby to the longest-present member, but never the
  match: opt in only if the game can rebuild its session on a new host. Then every member gets
  `onHostChanged`, connects to the new host, and calls `markConnected()` again.
- **A player reloads or drops**: their seat is kept for about 2 minutes. After `lobbies.ready`,
  `current()` holds the lobby again and `onChanged` reports `reclaimed`; reconnect to the host
  and call `markConnected()`.
- **The host reloads**: the lobby goes back to `initializing`. The host listens and confirms;
  every guest reconnects and confirms again. The match itself lived in the host's tab, so it's
  gone unless the game saved its state (for rejoining, see `protocol.md`).
- **New files uploaded**: a reload loads them and leaves the old lobby (`left`); players on the
  old and new files never meet.
- **`lost`**: Harmony lost its lobby state. Connections keep working; the host creates a new
  lobby and sends its code to the others over the open connection, and they join it.

## TURN

Without a relay, about 10–20% of player pairs can't connect. On Harmony the creator stores a
Cloudflare Realtime TURN key (key id and API token) in the game's settings; the shim then adds
TURN credentials to every connection and refreshes them before they expire. WebRTC tries
direct paths first, so the key never slows a pair that can connect directly. Tell the developer
to set billing alerts on their Cloudflare account: relayed traffic is billed there. Pass
`config: { iceTransportPolicy: 'relay' }` only for a "hide my IP" option, which relays every
byte; the shim keeps the game's own `config` and adds Harmony's servers after the game's.

## Godot web exports

A Godot game uses the `harmony_lobbies` addon from `@playharmony/webrtc` instead of the PeerJS
shim. The page loads `godot.global.js` and hands it the handle:
`HarmonyGodot.use(PlayHarmony.attach())`. In GDScript:

- `HarmonyLobbies`: wait for `bridge_ready`, then `call_lobbies("create", [options])`,
  `call_lobbies("join", [target])`, `call_lobbies("markConnected")` and the rest, and follow
  `lobby_changed(lobby, reason)`. Each call answers `{ "error", "result" }`. The required calls
  above apply unchanged.
- **Joins from outside**: `await pending_join()` answers the launch's lobby target (an empty
  Dictionary for none); join it or `decline_join()`. It waits until Harmony says whether the
  player is in a lobby, which never happens if Harmony can't connect, so don't hold the game's
  start on it. For Join and Accept while the game runs,
  connect `join_requested(target)`, then call `listen_for_join_requests()`; a game that never
  calls it gets the overlay's reload offer, and the reloaded game reads `pending_join()`.
- **Invites and links**: `await open_invite_dialog(friend_account_id)` (`""` for none) from a
  Button's `pressed` handler; it answers `no_user_activation` without the player's input.
  `await get_share_url(params)` answers `{ "error", "url" }`.
- `HarmonyWebRTCMesh`: after `await start()`, assign its `peer` to
  `multiplayer.multiplayer_peer` and use Godot's high-level multiplayer. The lobby's host is
  id 1 (`multiplayer.is_server()`), and every member derives the same ids for the others. On
  `peer_replaced` (a new host after a migration), assign the new `peer` again; `peer_failed`
  reports a connection that never opens (then `call_lobbies("leave", [{ "reason":
  "connection_failed" }])` if it was the host). The mesh recovers lost signaling and refreshes
  TURN credentials itself, and it is a full mesh: every member connects to every other.
- **The mesh never calls `markConnected` for you.** The host calls
  `call_lobbies("markConnected")` right after `await start()`; every other member calls it once
  connected to every other member (a `multiplayer.peer_connected` for each, so
  `multiplayer.get_peers().size()` equals the other members' count), and again after
  `peer_replaced` or a host reload. A member who doesn't is removed as `not_connected` after
  60 seconds.
- Peer messages still reach GDScript as untrusted data: validate every field, and show text with
  BBCode off.

## Testing

- Test the real path on Harmony: upload a test version, then play it in two browsers signed in
  as different players (a guest in a private window works), one on another network.
- Check the console for removal errors (`not_connected` means a missing `markConnected()`).
- Test: host and join by code; a full lobby (`lobby_full`); a kick with rotate, then the old
  code (`lobby_not_found`); approval (approve, deny, let it expire, cancel); a guest reload
  mid-match; a host reload; Leave from the overlay's Lobby tab; an invite accepted while the
  game runs.
- The two-window tests in `testing.md` and the fake-peer harness still cover the netcode
  itself.
