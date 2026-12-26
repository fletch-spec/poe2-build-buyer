# Developer notes

How to run, build and change Build Buyer. To just use the app, see the [README](../README.md).

## Run

Needs Node.js 22 or newer. On Windows, double-click `start.bat`. Anywhere else:

    npm install
    npm start

The first run downloads Electron. For real DPS and defences, also run `npm run engine` once. It needs git.

## Make a release

1. Raise `version` in `package.json`. It needs three numbers, such as `0.2.1`.
2. Run `npm run engine` once, then `npm run dist`.
3. Make a GitHub release tagged `v` plus that version, and attach three files from `dist`: the `.exe`, its `.blockmap` and `latest.yml`. The app cannot find an update without `latest.yml`.

The installer is not signed, so Windows warns about an unknown publisher the first time.

## How it works, and its limits

- "Guide match" is the share of the guide's stat minimums an item meets. It is not a damage calculation.
- "Real DPS and defences" is a switch on the listings and the Buy list. When on, Path of Building's own engine works out what each listing changes, on your PC, and the Buy list can choose by DPS or effective health. It uses the skill and settings saved in your build code. When off, or if the engine cannot start, the app uses guide match only.
- Every stat counts the same until you change its Importance (High counts double, Low counts half, Ignore leaves it out). Each character has its own settings, and they apply to that stat in every slot. A target that is a specific unique is not affected.
- Resistance, attribute and life changes come from flat mods only.
- The app makes no requests to poe.ninja, Mobalytics or the trade API. Guides open in your own browser, and the app reads only what you download or copy there. For 15 minutes after you open the Guides menu, it looks in Downloads for `.zip` and `.build` files no older than that. Trade pages open in a pane inside the app, which it never reads. It only notes whether the trade site accepted a search, and how close you are to its search limit, so it can hold the next search until the site is ready. It only hides the parts around the results, and **Full page** brings them back.
- Item pictures load from the game's image server. Items missing from the Exiled Exchange 2 data show as text.
- Prices come with a pasted listing, or are typed in when the text has none. Rates can be typed in too, or filled by **Sync rates**, which asks [poe2scout.com](https://poe2scout.com) for the league's exalted and chaos rates only when pressed.

## Code

- `src/core.js`: decoding, scoring and planning, with no interface code
- `src/app.js`: the interface
- `src/store.js`: what is saved between runs: characters, guides and listings
- `src/feedback.js`: what a feedback note and file contain
- `main.cjs`: the window and allowed links
- `trade.cjs`: the trade pane. The sign-in is kept between runs, encrypted for your Windows account
- `limits.cjs`: works out the wait from the trade site's own limit headers
- `engine.cjs`, `engine-host.cjs`, `engine-lua.cjs` and `engine-bridge.lua`: run Path of Building's engine in its own process. It starts when there is a listing to work out, and closes after five idle minutes or when switched off
- `scripts/engine.mjs`: fetches that engine into `engine/`, which `npm run dist` needs. `npm run engine` gets the version in `engine.json`, and `npm run engine -- latest` moves to the newest one if its tests pass
- `scripts/data.mjs`: regenerates `src/statdata.js` and `src/itemdata.js`. After a game patch, `npm run data` runs all three generators and lists what changed
- `scripts/icons.mjs`: regenerates `src/icondata.js`, the list of picture addresses
- `copied.cjs`: reads a copied guide page from the clipboard, only when asked
- `downloads.cjs`: picks up a guide's build file from Downloads, only after you open the Guides menu
- `src/zip.js`: reads the files in a zip
- `updater.cjs`: finds and installs new releases
- `scripts/hands.mjs`: regenerates `src/handdata.js`, the trade category of each weapon and off-hand
- `ocr.cjs`: reads numbers from screenshots
- `npm test`: runs the tests. `test/sample-build.js` and `test/sample-guide.js` hold a friend's build, shared with their permission, and a guide. Neither ships with the app
