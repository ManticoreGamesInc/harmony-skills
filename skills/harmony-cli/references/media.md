# Media: thumbnails, screenshots, banners and more

Read this to prepare a game's pictures and movie to Harmony's sizes, or to add, replace, remove
or reorder them on a game already on Harmony. Making the media themselves (capturing
screenshots, drawing a logo) is the `harmony-store-media` skill's work.

## Contents
- Kinds of media
- Preparing files
- Media in hm.json
- Changing media on Harmony
- Check and report

## Kinds of media

`--kind` takes one of: `thumbnail`, `screenshot`, `preview_movie`, `banner_art`,
`banner_portrait`, `card_art`, `title_logo`. Every game has a thumbnail; screenshots are a list
in display order, each with an ID; the rest are optional, one each. `hm help media prepare` gives
the sizes and byte limits of each kind for the installed `hm`.

## Preparing files

`hm media prepare --kind thumbnail --path cover.png --output media/thumbnail` converts one
picture or movie into the files Harmony stores for that kind, as the website's upload form does,
and writes them to the output folder. It needs no sign-in and uploads nothing; it's risk
`local_write` because it writes files, so tell the developer which folder it writes, and
`--dry-run` converts without writing.

- Pictures may be PNG, JPEG, WebP, GIF, AVIF or BMP; each kind except the title logo becomes a
  large and a small WebP, at the highest quality that fits the kind's byte limit. A title logo
  becomes one 1024x1024 WebP.
- `--crop x,y,width,height` picks the part to use (by default the largest centered part of the
  right shape); `--fit contain` pads instead of trimming. `--width` and `--height` choose a tall
  screenshot (720x1280) or card art's size.
- A title logo must be a PNG or WebP with a transparent background.
- A preview movie (MP4, WebM or animated WebP, 16:9, at most 1 MiB) is checked and copied
  unchanged.

Look at the prepared files with the developer before they go up.

## Media in hm.json

An upload from `hm.json` prepares each medium the manifest declares, and takes media it leaves
out from a `media/` folder by their usual names. Check the field names in
`hm help versions upload`. A medium whose files match what Harmony already has isn't
uploaded again. See [manifest-and-upload.md](manifest-and-upload.md).

## Changing media on Harmony

Without a new build, these change one item at a time. Each saves a new version built on the
current one (the version in review, else the one going live, else the live one) that differs only
in that item, and Harmony asks to make it live, so it may go live or go to review. Dry run each
and run it only with the developer's yes. `--path` takes a picture or movie, converted as
`hm media prepare` converts it, or a folder `hm media prepare` wrote.

| Command | Does |
| --- | --- |
| `hm media add --game <id> --kind screenshot --path shot.png --dry-run` | Adds a screenshot (last, unless `--order` places it with `new`), or fills an empty slot such as a banner. |
| `hm media replace --game <id> --kind thumbnail --path cover.png --dry-run` | Replaces the thumbnail, an optional medium, or the screenshot `--media-id` names. |
| `hm media order --game <id> --kind screenshot --order <id>,<id> --dry-run` | Shows the screenshots in a new order; `--order` names every one exactly once. |
| `hm media remove --game <id> --kind banner_art --dry-run` | Destructive: drops an optional medium, or the screenshot `--media-id` names. A version always keeps its thumbnail. The real run replaces `--dry-run` with `--yes-i-understand`, only after the developer says yes. |

`hm versions get --game <id> --version <version id>` shows the media and screenshot IDs a version
has. `hm games edit --screenshots` and `--remove-media` change several at once
([versions-and-going-live.md](versions-and-going-live.md)).

## Check and report

Report to the developer:

- the files `hm media prepare` wrote, by kind, size and folder;
- each media command you ran, whether it was a dry run, and the new version's ID and `state`;
- each command waiting for their yes, written out, dry run first, and that it saves a new version
  that may go live.
