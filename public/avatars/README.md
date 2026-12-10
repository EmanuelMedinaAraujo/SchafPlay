# Profilbilder / Profile pictures — artwork brief

These are the five preset profile pictures players can pick in **Settings →
Profilbild**, plus the neutral fallback. The app reads this folder directly:
**dropping a file in here under the right name is the whole handover — no code
change is needed.**

## What to deliver

| File | Character | Status |
| --- | --- | --- |
| `resi.jpg` | Resi — young woman, blonde plaits, dirndl. Used by the AI seat **"Resi (KI)"** | ✅ existing artwork |
| `sepp.jpg` | Sepp — older man, grey moustache, Trachtenhut. Used by the AI seat **"Sepp (KI)"** | ✅ existing artwork |
| `zenzi.jpg` | Zenzi — woman, dark hair. Used by the AI seat **"Zenzi (KI)"** (solo mode) | ✅ existing artwork |
| `wastl.jpg` | Wastl — suggestion: younger man / Bursch in Tracht | ⏳ **placeholder — please replace** |
| `liesl.jpg` | Liesl — suggestion: older woman / Wirtin in dirndl | ⏳ **placeholder — please replace** |
| `default.jpg` | Neutral silhouette shown when a player has picked nothing yet; also the first tile ("Standardbild") in the settings picker | ⏳ optional — replace if you want something nicer |

The three ✅ files are the artwork already in the game. Replace them too if you
want the set to feel like one family — just keep the file names.

## Specification

- **Format:** JPEG (`.jpg`). Keep the exact file names above, all lowercase.
- **Size:** square, **384 × 384 px** (the biggest on-screen use is ~140 px,
  so 384 covers 2× screens). Larger sources only cost download and decode
  memory, so please downscale before committing.
- **File size:** aim for **≤ 30 kB each** (JPEG quality ~80, progressive,
  metadata stripped). The whole app is precached for offline play, so every
  kilobyte here is downloaded by every player. For example:
  `magick in.jpg -resize 384x384 -strip -quality 80 -interlace JPEG out.jpg`
- **Background:** solid/subtle dark navy, matching the current artwork
  (`#0F2340`, roughly). No transparency — JPEG has none.
- **Composition:** head-and-shoulders bust, centred, subject filling roughly
  70–80 % of the frame with a little headroom.
- **⚠️ Circular crop:** the app always displays these **inside a circle**, so
  the corners are cut off. Keep everything important inside the circle that
  fits in the square. Nothing meaningful in the corners.
- **Style:** flat, friendly, illustrative Bavarian characters in Tracht — the
  look of the existing `resi.jpg` / `sepp.jpg`.

## How it looks in the app

- **Settings:** one row of round 48 px tiles (default portrait, the presets,
  your uploaded picture if any) with the selected one ringed and checked,
  followed by a dashed upload tile.
- **In game:** round seat portraits (~140 px) for the other players, and a
  smaller round picture above your own name plate.

Players can also upload their own photo; that is cropped to a centred square
and downscaled to 256 px automatically, so it does not affect this folder.
