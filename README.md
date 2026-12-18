# Upload Monster

> Also in this repo: [`voicemail-assistant/`](voicemail-assistant/), an AI answering service for missed calls.

**Live app (free, GitHub Pages):** https://monirmyo31-cmyk.github.io/Upload-Monster/
On a phone, open it and choose "Add to Home Screen". Add your Claude API key once in Settings so it can read photos.

**How it works:** snap the car, type the mileage, hit Send. The AI fills in the year, make, model, trim, colors, features and a suggested price, and shows the ad. Then it researches the car online (exact specs for that trim, and similar cars for sale near the dealership) and bases the price on those listings, with links. It only asks if it isn't sure (for example the year). Tap "Edit anything" to fix any detail, or type straight into the ad text. Then post from the tabs: All, Facebook, Craigslist, Instagram, More.

A listing tool for a car dealership. Staff type a car the way they'd say it
("2023 Honda Accord EX-L hybrid, 32k miles, $27,500, white, black leather") or
scan/type the VIN, and the app fills in trim, engine, gas/hybrid/electric,
interior, drive, transmission and features. They add photos, then post to each
site with one-tap copy buttons, or export inventory feeds.

One codebase, two apps:

| App | How it runs |
| --- | --- |
| **Phone** (iPhone and Android) | Installable web app. Open it in Safari/Chrome, then "Add to Home Screen". Works offline, uses the camera for photos and VIN scanning (Android Chrome). |
| **Desktop** (Windows and Mac) | Same app in an Electron window (`desktop/`). Two-pane layout: inventory on the left, editor on the right. |

## Try it now

**Windows:** double-click `Start Upload Monster.bat`. **Mac:** double-click `start-mac.command`.
Both need Node.js (LTS, from nodejs.org). The first run installs what it needs, opens
`server/.env` so you can paste your Claude API key, and opens the app at http://localhost:8080.

Phones on the same Wi-Fi can open `http://<this-computer's-IP>:8080`. (Installing it on the
home screen, the camera and offline mode need HTTPS once it's hosted online.)

Without the server you can still double-click `index.html`: everything works except
reading cars from photos.

## Reading the car from its photos

When the app is started with the server, adding photos is step 1. As soon as photos are
added, the server sends them (up to 12, resized) to Claude, which reports what it can see:
make, model, the model years that body was sold, trim clues (badges, wheels, seats, sunroof),
exterior and interior color, leather or cloth, engine and drive badges, visible equipment,
the VIN if a photo shows it legibly (door-jamb sticker, windshield plate, window sticker),
the odometer reading, and condition notes. The app then runs its normal auto-fill on that,
including the VIN lookup, so the year, trim and specs come out exactly when the VIN is in a photo.

- If no VIN is visible, the year is left blank with a note, because photos alone only narrow it to a range.
- Anything typed in step 2 (price, trim) is used too and wins over the photos.
- The API key stays in `server/.env` on the dealership computer; phones never see it.
- Cost is per car (roughly 5 to 10 cents with the default model). Set `UM_MODEL=claude-haiku-5-5`
  in `server/.env` for about 1 cent per car, with less accurate trim and VIN reading.
- Anyone on the same Wi-Fi who opens the app can use photo reading. Don't expose the server to the internet without adding a login.

Desktop app:

```bash
cd desktop
npm install
npm start            # run it (photo reading is built in; it asks for the API key on first run)
npm run dist:win     # build a Windows installer
npm run dist:mac     # build a Mac .dmg (run on a Mac)
```

## How the auto-fill works

1. **Quick text parser** (`js/core.js` → `parseQuick`): pulls year, make, model, price,
   mileage, colours, leather/cloth, AWD/4x4 and trim/engine words out of one line.
2. **Built-in spec library** (`js/specs.js`): trims, engines, interior and standard
   features for 16 popular model generations (Accord, Civic, CR-V, Camry, RAV4,
   Corolla, Tacoma, F-150, Silverado, Equinox, Elantra, Altima, Wrangler, Model 3).
   It ranks every trim + engine pairing against what was typed and shows the
   options as tap-to-switch chips. If someone types an engine the car never had
   (a 2023 Accord "V6"), it says so and lists the real engines.
3. **VIN decode** with the free NHTSA vPIC API (covers every US vehicle from 1981 on).
   The VIN gives year, make, model, engine, fuel/hybrid, drive and transmission; the
   library then adds interior and features when the model is covered.

Every filled field is highlighted blue and stays editable.

## Posting to sites (what's actually possible)

| Site | Automatic posting? | What the app does |
| --- | --- | --- |
| Facebook Marketplace | No public API for single car listings. Dealers get automatic listings only through Facebook's automotive inventory (catalog) program, usually via an approved partner. | Field-by-field copy buttons matching FB's vehicle form, photo share/download, and a Facebook catalog CSV feed. |
| Craigslist | No open API. Bulk posting is only for approved paid accounts. | Copy buttons matching the Craigslist car form, photo download. |
| AutoTrader, Cars.com, CarGurus | Dealer inventory arrives through feeds (CSV/FTP) set up with the site or a feed provider. | Dealer feed CSV export. |
| OfferUp | No dealer API. | Copy buttons, photo share. |

Feeds need public photo links. Set "Photo web address" in Dealer settings once
photos are hosted (a later step: cloud sync).

## Files

```
index.html, styles.css   UI shell (phone + desktop layouts)
js/specs.js              vehicle spec library (add models here)
js/core.js               parser, VIN decoder, listing text, feeds (no UI; testable in Node)
js/store.js              on-device storage, photo resizing, ZIP of photos
js/app.js                screens and interactions
server/server.mjs        serves the app and reads photos with Claude (key in server/.env)
tests/                   demo scripts; photo-reader-mock.mjs runs the server with a fake AI
sw.js, manifest          offline + install on phone
desktop/                 Electron wrapper for Windows/Mac
```

## Next steps

- Cloud sync so phone and desktop share the same inventory, plus photo hosting for feeds.
- Bigger spec data source (paid API such as DataOne, Chrome Data/JD Power, or MarketCheck)
  so every make/model/trim is covered, not only the built-in 16.
- Native app-store builds (Capacitor) if you want it in the App Store / Play Store.
