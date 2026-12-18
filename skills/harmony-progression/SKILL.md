---
name: harmony-progression
description: Add saves and progression to a web game - versioned saves that survive junk and updates, kept in Harmony's cloud saves so they follow the player to any device (or in the browser without the Harmony SDK), and XP, levels, currency, cosmetics, small capped upgrades, round rewards and a locker screen. Use when a game needs saved progress, XP, levels, unlocks, cosmetics, a shop, currency or upgrades, or its saves get lost, mixed up or broken by an update.
license: MIT-0
compatibility: Web games in any engine. Cloud saves and the other Harmony parts need @playharmony/sdk; without it the game keeps one save per device.
---

# Saves and progression for web games

This skill is guidance: it has no code to copy. Write the code into the game, in the game's own
language, style and file layout, from the rules and examples here.

Two parts, built in this order:

1. **Saves** ([references/saves.md](references/saves.md)): one save per player in Harmony's cloud
   saves (or one for the device, without the Harmony SDK), checked on load, versioned, with Export and Import. Every game that keeps progress needs this part.
2. **Progression** ([references/progression.md](references/progression.md)): XP, levels,
   currency, cosmetics, upgrades and round rewards, stored in that save. Add it only when the
   game wants it.

Then the screens: the results payout and the locker ([references/screens.md](references/screens.md)).
Last, check and hand over (below).

## Harmony and saves

Harmony's cloud saves (`harmony.storage` in the Harmony SDK, `@playharmony/sdk`) keep each player's
save with their account, so progress follows them to any device. Recommend them for a game on
Harmony that keeps progress. A copy in the browser (`localStorage` or `IndexedDB`) covers the times
cloud saves aren't available.

Build the browser save first: one save for the device, under the `"device"` owner, that loads as the
game starts and waits on nothing. It is the whole save system for a game without the SDK. Such a
save stays in that browser on that device, and Harmony clears it when the player signs out or
switches account.

Then, with the SDK, each player gets their own save, in the cloud and in the browser, and the
device save is used while no one is signed in or when Harmony fails. Don't add the SDK without
asking the developer; see the `harmony-sdk` skill for how to add it. The SDK's docs for agents
are at https://playharmony.ai/developers/sdk.md. Read them before calling the SDK and use only the
calls they list; where they differ from this skill, follow them. With the SDK, this skill uses
`harmony.storage`, `harmony.auth.getSession`, `harmony.auth.onSessionChanged`,
`harmony.files.save` and `harmony.files.open`.

## Ask the developer first

First read the game's code and its design brief (`docs/design.md`) if it has one: they often
answer these already. Then ask in one round, only what's left, with a recommendation for each:

- **How much progression?** None (saves only), light (career stats and cosmetics unlocked by
  stat milestones), or full (light plus XP, levels, currency, purchases and capped upgrades).
  Recommended: light for short or arcade games, full for games players return to for weeks.
- **What do cosmetics change?** The slots (body, trail, hat, car paint...) and what the game
  draws for each. Recommended: two or three slots the game already draws, such as the player's
  body and a trail. Skip this question for no progression.
- **What earns rewards?** The events a round counts (orbs, kills, combos, laps) and whether a
  win pays extra. Recommended: the events the game already counts or scores, and a bonus for a
  win. Skip this question for no progression.
- **Cloud saves?** They need the Harmony SDK, and the developer turns on Player storage in My
  Creations. Recommended: yes for a game on Harmony, unless losing the save wouldn't matter, such
  as a single best score.
- **Export and Import?** Recommended without cloud saves, since a save doesn't leave the browser
  otherwise. With cloud saves it is an optional backup.
  With the SDK they use Harmony's Save and Open dialogs; without it, a download and a file
  picked with `<input type="file">`, which both work in a game hosted on Harmony.

If the developer says "you decide", take the recommendations and list them as assumptions when
you hand over.

## Rules

- **Never trust a save.** Players can edit their saves, in the browser and in the cloud, old
  versions leave old formats, and
  imported files can be anything. Parse every field: drop unknown ids, clamp numbers, fall back
  to defaults. A bad save never crashes the game or wipes good data.
- **Pick fields, never merge.** Build a fresh default save and copy in only the fields the game
  knows, one by one. Never `Object.assign`, spread or deep-merge a parsed save over the
  defaults or into game state, and never use its keys to index objects, so a `__proto__` or
  `constructor` key in a file can't reach anything.
- **Text from saves and players is text.** Player names, imported file names and any string
  from a save are shown with `textContent` or the engine's plain text object (rich text off),
  never HTML. Names are cleaned (bidi and zero-width characters and line breaks out) and capped.
- **One save for the device, without the SDK.** Load it at once; never wait on Harmony.
- **With the SDK, save to the browser, then the cloud.** The browser's copy is written first, so a
  failed cloud save loses nothing. When loading, play from whichever is further along.
- **Never write over a cloud save unread.** Pass the `etag` of the save you last read or wrote, or
  `mustNotExist: true` for the first one. On `etag_mismatch`, read it again and keep the save that
  is further along.
- **With the SDK, one save per player.** Key the browser's copy on `accountId` from the session,
  never on the display name. A guest who creates an account keeps the same `accountId`, so their
  save carries over.
- **With the SDK, load the save as the game starts, and again when the player changes.** Harmony
  restarts a hosted game when the player signs in, signs out or switches account, but not when a
  returning player accepts updated terms. Follow `harmony.auth.onSessionChanged`, and don't save
  for a player until their save has loaded.
- **With the SDK, device progress is adopted once.** Progress made signed out moves into the
  first player (guest or account) that signs in on that device with no save of its own, in the
  browser or the cloud, then the device save starts fresh. Never merge two saves.
- **Ids are forever.** Cosmetic, upgrade and stat ids are saved, and sent to other players
  online. Never rename or reuse one; retire it and add a new id.
- **Cosmetics change looks only.** Upgrades change play by a few percent at most (6% is a good
  cap), so a new player can still beat a maxed one.
- **Quitting pays a little.** A quit round pays a quarter of its reward, never zero, and never
  counts as a win or a loss.
- **Show why.** The results screen lists every reward line, so players see what earned what.
- **Saves aren't proof.** A save can say anything, so never use one for anything other players
  rely on (leaderboards, trading, rewards in someone else's game). Online, the host decides
  whether upgrades count in a match.
- **Write tests.** Unique ids, upgrade caps, tier order, parsing junk and old saves, reward
  math, milestone unlocks, purchase limits and the adopt-once rule are all cheap to unit test.
  [references/progression.md](references/progression.md) lists the checks.

## Check and hand over

- The unit tests pass.
- Play a round, reload the page: the progress is still there.
- With Export and Import: import a file that isn't a save, and a save with junk fields. The first
  is refused, the second loads with the junk dropped, and the game keeps running.
- The game starts without waiting for Harmony. With the SDK, a round that ends before the save
  is known is paid out once it is (`saves.md`).
- With cloud saves, in the fake: save, clear only the browser's copy (its `localStorage` key), and
  reload. The progress comes back from `harmony.storage`.
- Tell the developer the progression level built, whether saves are per device or per player,
  the save key prefix, the slots and reward events, and the assumptions taken. With the SDK, add
  what to test on Harmony with a guest and an account. With cloud saves, add that they must turn on
  Player storage under Features in My Creations, and should check that progress made in one browser
  shows up in another with the same account.

## Reference files

| File | Read when |
| --- | --- |
| [references/saves.md](references/saves.md) | Building the save store: keys, loading with or without the SDK, session changes, adopt once, versions and migrations, storage failures, cloud saves, Export and Import |
| [references/progression.md](references/progression.md) | Adding XP, levels, currency, cosmetics, upgrades and rewards, balancing them, and the tests |
| [references/screens.md](references/screens.md) | Building the results payout and the locker screen |
