# Saves

One save for the device, or one per player with the Harmony SDK, kept in Harmony's cloud saves with
a copy in the browser. Read safely, versioned, and portable through Export and Import. The
examples are TypeScript; write them in the game's own language and style.

In a game without the Harmony SDK, every save belongs to the `"device"` owner and stays in the
browser, and the parts marked "with the SDK" don't apply. In a game with the SDK, the examples
call the Harmony handle `harmony`: the value `attach` resolves to, or `null` without
Harmony. Names such as `startGame`, `showToast` or `confirmDialog` stand for the game's own code.

## Contents
- What a save holds
- Whose save: owners and keys
- Loading when the game starts
- Following sign-in changes (with the SDK)
- Choosing a save, and adopting device progress once (with the SDK)
- Reading a save safely
- Versions and migrations
- Writing, and when storage fails
- Cloud saves (with the SDK)
- Export and Import

## What a save holds

One object per player with everything that is theirs: progression, unlocked and equipped
cosmetics, career stats, and per-player settings if the game has them. Device settings (volume,
graphics) can stay in a separate, device-wide key.

```ts
interface Save {
  stats: Record<string, number>;      // career stats: rounds, wins, best score...
  progress: Progress;                 // XP, level, currency, owned, equipped, upgrades (progression.md)
}
```

When stored, wrap it with the save version, so a later build knows how to read it:

```ts
interface SaveFile {
  game: string;      // your game's id, so Import can refuse another game's file
  version: number;   // SAVE_VERSION when it was written
  data: unknown;     // the Save, checked on every read
}
```

## Whose save: owners and keys

Without the SDK the owner is always `"device"`, and `ownerOf` isn't needed.

```ts
const SAVE_PREFIX = "star-hopper";   // your game's own name for its saves (not Harmony's Game ID)
const SAVE_VERSION = 1;

// With the SDK: "player:<accountId>" for a Harmony guest or account, "device" otherwise.
function ownerOf(session: PlayerSession | null): string {
  if (session && (session.kind === "account" || session.kind === "guest")) {
    return "player:" + session.accountId;
  }
  return "device";
}

function saveKey(owner: string): string {
  return SAVE_PREFIX + ".save." + owner;
}
```

- These keys are for the browser's copy. A cloud save needs no owner in its name: Harmony keeps
  each player's saves apart.
- With the SDK, key on `accountId`, never on `displayName`: names aren't unique and players can
  change them.
- A guest who creates an account keeps the same `accountId`, so the save carries over by itself.
- Treat any session kind other than `"account"` and `"guest"` as signed out.
- Prefix keys with the game's id. On Harmony the storage belongs to the game alone, but on a
  developer's own machine several games share `localhost`.

## Loading when the game starts

Without the SDK, load the device save before the game starts. Nothing waits on Harmony:

```ts
// owner, save, heldResults and useOwner are as in the next block; heldResults stays empty.
// No SDK: the device save, loaded at once.
useOwner("device");
startGame();
```

With the SDK, start the game without waiting for Harmony (sdk.md explains attaching), but don't
show a player's progress until you know whose it is and have read their cloud save. Until then
the menus show no rank, and any round that ends is held and paid out once the save is known.

```ts
// What reading the cloud gave: a save, null for none (or no cloud saves here), "newer" when a later
// build wrote it, or "failed" when there may be one but it couldn't be read.
type CloudRead = Save | null | "newer" | "failed";

let owner: string | null = null;     // null until Harmony answers or fails
let save: Save | null = null;
const heldResults: RoundResult[] = [];

function useOwner(next: string, cloud: CloudRead = null): void {
  if (next === owner) {
    return;
  }
  owner = next;
  save = loadFor(next, cloud);
  const changed = save !== cloud || heldResults.length > 0;
  for (const result of heldResults.splice(0)) {
    grantReward(save, result);       // progression.md
  }
  writeSave(next, save);
  if (changed && hasProgress(save)) {
    void saveToCloud();              // see Cloud saves; also moves a browser save to the cloud
  }
  showProgress(save);
}

let wanted: string | null = null;    // the owner of the latest session, while its cloud save loads

async function followSession(session: PlayerSession): Promise<void> {
  const next = ownerOf(session);
  wanted = next;
  const cloud = next === "device" || next === owner ? null : await readCloud();
  if (wanted === next) {
    useOwner(next, cloud);
  }
}

attach()
  .then(async (handle) => {
    harmony = handle;
    await followSession(await handle.auth.getSession());
    handle.auth.onSessionChanged((session) => void followSession(session));
  })
  .catch(() => useOwner("device"));

startGame();
```

Without the SDK, leave out `cloud`, `followSession` and the `saveToCloud` call.

A game with no build step loads Harmony with a script tag, and `PlayHarmony.attach` there
returns a promise of the handle. Use `PlayHarmony.attach().then(...)` (sdk.md shows how), run the same steps on the resolved handle, and use `"device"` if it fails.

When the round ends and `save` is still `null`, push the result onto `heldResults` and show the
results screen without the totals. Without the SDK, `save` is set before the first round, so
nothing is ever held.

## Following sign-in changes (with the SDK)

On Harmony, the game restarts when the player signs in, signs out or switches account. When they
sign out or switch account, Harmony also clears the game's browser storage first, so the cloud
save is the only one that lasts.

Some changes come with no restart, so follow `onSessionChanged` too. A guest who creates an account
keeps the same owner and plays on. A returning player who has to accept updated terms starts as
`legalRequired`, with no cloud saves, and becomes their own account once they accept. On the game's
own site, nothing restarts. `followSession` handles every case: same owner (guest to account), nothing changes; new owner,
load the new save (the old one is already written after each change) and redraw everything that
shows progress (menu badge, locker, equipped cosmetics in the world).

Switch at a safe moment. If a round is running, note its owner when it starts
(`roundOwner = owner`), finish it, pay it into that owner's save, then switch. Only rounds that
end before any save is known go into `heldResults`.

## Choosing a save, and adopting device progress once (with the SDK)

Without the SDK there is only the device save, and `loadFor("device")` below just reads it.

With it, a player can have a cloud save and a copy in this browser. Play from whichever is further
along: the browser's copy is ahead when the last save couldn't reach the cloud.

Progress made signed out is saved under `"device"`. The first time a player signs in on that
device with no save of their own, in the cloud or the browser, their account takes the device
progress, and the device save starts fresh, so a second account on the same device can't take it
again.

```ts
let saveLocked = false;              // true while the stored save is newer than this build

// Pick a number that only goes up in your game.
function isFurther(a: Save, b: Save): boolean {
  return a.stats.rounds > b.stats.rounds;
}

function loadFor(next: string, cloud: CloudRead = null): Save {
  const own = readSave(next);
  if (own === "newer" || cloud === "newer") {
    saveLocked = true;
    showReloadNotice();              // see Versions and migrations
    return defaultSave();            // play on, but never write over the newer save
  }
  saveLocked = false;
  const theirs = cloud === "failed" ? null : cloud;
  if (own && theirs) {
    return isFurther(own, theirs) ? own : theirs;
  }
  if (own || theirs || next === "device") {
    return own ?? theirs ?? defaultSave();
  }
  if (cloud === "failed") {
    return defaultSave();            // they may have a cloud save: don't adopt over it
  }
  const device = readSave("device");
  if (device && device !== "newer" && hasProgress(device)) {
    if (writeSave(next, device)) {
      removeSave("device");          // only after the account's copy is written
    }
    return device;
  }
  return defaultSave();
}
```

- Never merge two saves: pick one whole save. An account that already has a save keeps it; the
  device save stays for signed-out play.
- If the player can reset their progress, count the resets in the save and compare that count
  first. Otherwise an old copy on another device looks further along and undoes the reset.
- `hasProgress` means anything worth keeping (a round played, a cosmetic owned), so an untouched
  default save isn't adopted.
- Tell the player once: "Your progress on this device is now saved to your account." Say it only
  after the cloud save is written; until then it is in this browser only.

## Reading a save safely

Every read of the browser's copy goes through one function that never throws and never returns bad
data, and cloud saves and imported files share its `parseSaveFile`:

```ts
class NewerSaveError extends Error {}

// A save, null for none, or "newer" when a later build wrote it.
function readSave(forOwner: string): Save | null | "newer" {
  let text: string | null = null;
  try {
    text = localStorage.getItem(saveKey(forOwner));
  } catch {
    return null;                     // storage blocked
  }
  if (!text) {
    return null;
  }
  let parsed: Save | null = null;
  try {
    parsed = parseSaveFile(JSON.parse(text));
  } catch (error) {
    if (error instanceof NewerSaveError) {
      return "newer";
    }
  }
  if (!parsed) {
    keepBroken(forOwner, text);      // set it aside before a fresh save replaces it
  }
  return parsed;
}

function parseSaveFile(raw: unknown): Save | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const file = raw as Partial<SaveFile>;
  // A whole number from 0 up, so it can only pick a real step in MIGRATIONS.
  if (file.game !== SAVE_PREFIX || typeof file.version !== "number" || !Number.isInteger(file.version) || file.version < 0) {
    return null;
  }
  if (file.version > SAVE_VERSION) {
    throw new NewerSaveError();      // see Versions and migrations
  }
  return parseSave(migrate(file.version, file.data));
}
```

`parseSave` builds a default save and copies in each field only when it is valid:

- numbers: finite, clamped to the range the game allows, floored where they count things;
- ids (owned cosmetics, equipped items, upgrade tiers): kept only when the game knows them;
- strings: trimmed to a length cap, and shown only as text;
- keys: the game's own lists (stat names, slots, upgrade ids) decide which keys are read, never
  the keys in the file, and nothing from the file is merged in with `Object.assign`, spread or a
  deep merge, so a `__proto__` or `constructor` key does nothing;
- anything missing or wrong: the default.

```ts
const STAT_KEYS = ["rounds", "wins", "bestScore"];      // the game's own career stats

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : fallback;
}

function parseSave(raw: unknown): Save | null {
  if (!isRecord(raw)) {
    return null;
  }
  const save = defaultSave();                           // starters owned and equipped
  const stats: Record<string, unknown> = isRecord(raw.stats) ? raw.stats : {};
  for (const key of STAT_KEYS) {                        // the game's keys, never the file's
    save.stats[key] = count(stats[key], 1e9, 0);
  }
  const p: Record<string, unknown> = isRecord(raw.progress) ? raw.progress : {};
  const out = save.progress;
  out.level = Math.max(1, count(p.level, MAX_LEVEL, 1));
  out.xp = count(p.xp, xpForLevel(out.level), 0);
  out.currency = count(p.currency, 1e9, 0);
  const owned: unknown[] = Array.isArray(p.owned) ? p.owned.slice(0, 1000) : [];
  for (const id of owned) {
    if (typeof id === "string" && COSMETICS.some((item) => item.id === id) && !out.owned.includes(id)) {
      out.owned.push(id);
    }
  }
  const equipped: Record<string, unknown> = isRecord(p.equipped) ? p.equipped : {};
  for (const slot of SLOTS) {
    const id = equipped[slot];
    if (typeof id === "string" && out.owned.includes(id) && cosmetic(id, slot).id === id) {
      out.equipped[slot] = id;
    }
  }
  const tiers: Record<string, unknown> = isRecord(p.upgrades) ? p.upgrades : {};
  for (const upgrade of UPGRADES) {
    out.upgrades[upgrade.id] = count(tiers[upgrade.id], MAX_TIER, 0);
  }
  return save;
}
```

A broken field costs that field, never the whole save. A save that won't parse at all is copied
to a `.broken` key by `keepBroken` before anything writes over it, so a bug fix can still
recover it.

## Versions and migrations

Bump `SAVE_VERSION` whenever the shape changes, and add one migration per step:

```ts
// MIGRATIONS[n] turns version n data into version n + 1.
const MIGRATIONS: Array<(data: any) => any> = [
  (data) => data,                                            // 0 -> 1: placeholder
  // 1 -> 2, renaming coins to currency: name each field, never spread the old object.
  // (data) => {
  //   const p = data?.progress;
  //   return { stats: data?.stats, progress: { xp: p?.xp, level: p?.level, currency: p?.coins,
  //     owned: p?.owned, equipped: p?.equipped, upgrades: p?.upgrades } };
  // },
];

function migrate(from: number, data: unknown): unknown {
  let out = data;
  for (let v = from; v < SAVE_VERSION; v++) {
    out = MIGRATIONS[v](out);
  }
  return out;
}
```

- Migrations only reshape; `parseSave` still checks the result.
- The steps live in an array indexed by the version number, which `parseSaveFile` has checked is
  a whole number from 0 up to `SAVE_VERSION`. Never pick a step, a reviver or a handler by a
  string from the file on a plain object (`handlers[file.type]`), where `__proto__` or
  `constructor` would select something; use a `Map` or a fixed list.
- **A newer save than the build:** a player with an old tab open, after an update in another
  tab, would write an old-format save over the new one. When `version > SAVE_VERSION`,
  `loadFor` sets `saveLocked`, `writeSave` refuses to write, and `showReloadNotice` says "This
  game was updated. Reload the page to keep your progress."

## Writing, and when storage fails

```ts
function writeSave(forOwner: string, data: Save): boolean {
  if (saveLocked) {
    return false;
  }
  const file: SaveFile = { game: SAVE_PREFIX, version: SAVE_VERSION, data };
  try {
    localStorage.setItem(saveKey(forOwner), JSON.stringify(file));
    return true;
  } catch {
    return false;                    // blocked or full: keep playing, warn once
  }
}
```

- Save after each round, purchase, equip and unlock, not every frame. With the SDK, call
  `writeSave` first and then `saveToCloud` (below), so a failed call loses nothing.
- Storage can be blocked or full. The game keeps running on the save in memory and says once,
  without blocking play: "Progress can't be saved in this browser right now." With the SDK, say it
  only when the cloud save fails too.
- `localStorage` is fine up to a few hundred kilobytes. For bigger saves (levels players build,
  replays), use `IndexedDB` with the same keys, versions and checks.
- Two tabs of the same game share storage. Listen for the `storage` event on the save's key and
  reload the save when another tab writes it, or the last tab to save wins.

## Cloud saves (with the SDK)

`harmony.storage` keeps the save with the player's account, so it follows them to any device. The
developer turns on Player storage under Features when they upload or edit the game in My
Creations; without it, calls fail with `permission_denied`. It works only in games hosted on
Harmony that attach to the SDK themselves, and in the fake.

The cloud copy wraps the same save file with a checksum, which finds a damaged save. It doesn't stop
cheating: `parseSaveFile` still checks every field.

```ts
const CLOUD_NAME = "save";
let cloudEtag: string | null = null;   // the cloud save last read or written, null while there is none

async function checksumOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function encodeCloud(data: Save): Promise<string> {
  const file: SaveFile = { game: SAVE_PREFIX, version: SAVE_VERSION, data };
  const payload = JSON.stringify(file);
  return JSON.stringify({ checksum: await checksumOf(payload), payload });
}

// Never throws.
async function readCloud(): Promise<CloudRead> {
  try {
    if (!harmony || !(await harmony.storage.isAvailable())) {
      return null;
    }
    const { blobs } = await harmony.storage.get({ scope: "game", names: [CLOUD_NAME] });
    const blob = blobs[0];
    if (!blob) {
      cloudEtag = null;
      return null;
    }
    const text = new TextDecoder().decode(blob.data);
    let parsed: Save | null = null;
    try {
      const { checksum, payload } = JSON.parse(text);
      if (checksum === (await checksumOf(payload))) {
        parsed = parseSaveFile(JSON.parse(payload));
      }
    } catch (error) {
      if (error instanceof NewerSaveError) {
        return "newer";
      }
    }
    if (!parsed) {
      keepBroken("cloud", text);       // set it aside: the next save replaces it
    }
    cloudEtag = blob.entry.etag;
    return parsed;
  } catch (error) {
    console.warn("Couldn't read the cloud save", error);
    return "failed";
  }
}

let cloudBusy = false;
let cloudAgain = false;

// Call after writeSave. One write at a time: a call during a write saves once more after it.
async function saveToCloud(): Promise<void> {
  cloudAgain = true;
  if (cloudBusy) {
    return;
  }
  cloudBusy = true;
  try {
    while (cloudAgain) {
      cloudAgain = false;
      await putCloud();
    }
  } catch (error) {
    // The browser's copy has this save. The next save tries the cloud again.
    console.warn("Couldn't save to the cloud", error);
  } finally {
    cloudBusy = false;
  }
}

// Storage writes to whoever is signed in now, so a write waits while a new player's save loads.
function switching(): boolean {
  return wanted !== owner;
}

async function putCloud(): Promise<void> {
  if (!harmony || !owner || !save || owner === "device" || saveLocked || switching() || !(await harmony.storage.isAvailable())) {
    return;
  }
  const data = new Blob([await encodeCloud(save)]);
  if (switching()) {
    return;                            // useOwner writes the new player's save once it has loaded
  }
  const expected = cloudEtag === null ? { mustNotExist: true as const } : { etag: cloudEtag };
  try {
    const { entry } = await harmony.storage.put({ scope: "game", name: CLOUD_NAME, data, ...expected });
    cloudEtag = entry.etag;
    return;
  } catch (error) {
    if ((error as { code?: string }).code !== "etag_mismatch") {
      throw error;
    }
  }
  // Another tab or device saved first. Keep whichever is further along.
  const theirs = await readCloud();
  if (theirs === "failed" || switching()) {
    return;
  }
  if (theirs === "newer") {
    saveLocked = true;
    showReloadNotice();
    return;
  }
  if (theirs && isFurther(theirs, save)) {
    save = theirs;
    writeSave(owner, save);
    showProgress(save);
    return;
  }
  cloudAgain = true;                   // ours is further along: write it over theirs
}
```

- `etag` and `mustNotExist` are what stop one tab or device from silently replacing another's
  progress. Never read the etag only to write over a save you didn't compare.
- Saves are rate limited for each player. Save after a round or a purchase, not during play.
- On `limit_reached`, the save is too big or the player's space is full. Keep the browser's copy,
  and make the save smaller. Read the limits with `harmony.storage.usage()`, never from a number
  in the code.
- Swapping in `theirs` changes the player's progress, so do it between rounds, as for a sign-in
  change.
- For save slots, use one name per slot (`slot/1`), each with its own etag, and
  `harmony.storage.list` to show them.
- A guest can save, but their saves don't follow them to another device, and a guest who doesn't
  visit for 24 hours is deleted with their saves. Suggest creating an account once they have progress to lose.
- Never trust a cloud save for purchases, ranks or leaderboards: players can change their own.

## Export and Import

Without cloud saves, a save stays in one browser on one device. Export and Import let players back
up their progress or move it; with cloud saves they are an optional backup. Call both from a click
or key handler. In a game with cloud saves, call `saveToCloud` after an import too.

### Without the SDK

Export as a download, and import from a file the player picks with `<input type="file">`. Both
work in a game hosted on Harmony, so this is the default. If the game also calls
`showSaveFilePicker` or `showOpenFilePicker`, catch the error and fall back to that path: they
work in a hosted game only where Harmony's compatibility support is installed (see the
`harmony-publish` skill). Don't use native Save to write over a file the player can't afford to
lose: picking the file can clear it before the game writes, and an abort doesn't restore it.
Picker handles are temporary, so don't store them in IndexedDB or send them to a worker. A game
can also leave Export and Import out, and say on its settings or stats screen that saves stay in
this browser on this device.

```ts
exportButton.addEventListener("click", () => {
  exportAsDownload();
});

function exportAsDownload(): void {
  if (!owner || !save) {
    return;
  }
  const file: SaveFile = { game: SAVE_PREFIX, version: SAVE_VERSION, data: save };
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = SAVE_PREFIX + "-save.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Your save is in your downloads.");
}

const importInput = document.createElement("input");
importInput.type = "file";
importInput.accept = ".json,application/json";
importInput.addEventListener("change", async () => {
  const picked = importInput.files?.[0];
  importInput.value = "";            // so picking the same file again still fires "change"
  if (!picked || !owner) {
    return;
  }
  if (picked.size > 512 * 1024) {
    showToast("That file is too big to be a save.");
    return;
  }
  let text = "";
  try {
    text = await picked.text();
  } catch {
    showToast("The file couldn't be opened.");
    return;
  }
  await importSaveText(text);
});

importButton.addEventListener("click", () => {
  importInput.click();
});

// Shared by both ways of importing.
async function importSaveText(text: string): Promise<void> {
  if (!owner) {
    return;
  }
  let imported: Save | null = null;
  try {
    imported = parseSaveFile(JSON.parse(text));
  } catch (error) {
    if (error instanceof NewerSaveError) {
      showToast("This save is from a newer version of the game. Reload the page first.");
      return;
    }
  }
  if (!imported) {
    showToast("That file isn't a save for this game.");
    return;
  }
  if (await confirmDialog("Replace your progress with this save?")) {
    save = imported;
    writeSave(owner, save);
    showProgress(save);
  }
}
```

### With the SDK

A game that already has the SDK can use `harmony.files.save` and `harmony.files.open`, which
show real Save and Open dialogs for the game. When `harmony` is `null` (local development, the
game on its own site, or Harmony failing to start), fall back to the download and the file
input above. These handlers replace the two button handlers above; keep `exportAsDownload`,
`importInput` and `importSaveText`.

```ts
exportButton.addEventListener("click", async () => {
  if (!harmony) {
    exportAsDownload();
    return;
  }
  if (!owner || !save) {
    return;
  }
  const file: SaveFile = { game: SAVE_PREFIX, version: SAVE_VERSION, data: save };
  try {
    const result = await harmony.files.save({
      data: new Blob([JSON.stringify(file)], { type: "application/json" }),
      suggestedName: SAVE_PREFIX + "-save.json",
      types: [{ description: "Save", accept: { "application/json": [".json"] } }],
    });
    if (result.outcome === "downloaded") {
      showToast("Your save is in your downloads.");
    }
  } catch (error) {
    // A rejection carries a code (sdk.md lists them); the game keeps running either way.
    showToast((error as { code?: string }).code === "no_user_activation" ? "Click Export again." : "The save couldn't be exported.");
  }
});

importButton.addEventListener("click", async () => {
  if (!harmony) {
    importInput.click();
    return;
  }
  if (!owner) {
    return;
  }
  let result;
  try {
    result = await harmony.files.open({
      types: [{ description: "Save", accept: { "application/json": [".json"] } }],
    });
  } catch (error) {
    showToast((error as { code?: string }).code === "file_too_large" ? "That file is too big to be a save." : "The file couldn't be opened.");
    return;
  }
  if (result.outcome !== "opened") {
    return;
  }
  if (result.data.byteLength > 512 * 1024) {
    showToast("That file is too big to be a save.");
    return;
  }
  await importSaveText(new TextDecoder().decode(result.data));
});
```

- An imported file is as untrusted as any save: size cap, then the same `parseSaveFile`.
- Always confirm before replacing progress, and show the file's name as text if you show it
  (`textContent`, control characters stripped, length capped).
- With the SDK, handle `"cancelled"` by doing nothing, and `"downloaded"` (Firefox and Safari
  have no save dialog) with a short note.
