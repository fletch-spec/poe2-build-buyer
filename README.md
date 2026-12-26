# Build Buyer

Compares a Path of Exile 2 build with a guide, opens matching trade searches, and picks the best purchases within a budget.

## Run

Needs Node.js 22 or newer. On Windows, double-click `start.bat`. Anywhere else:

    npm install
    npm start

The first run downloads Electron.

## Make a release

1. Raise `version` in `package.json`. It needs three numbers, such as `0.2.1`.
2. Run `npm run dist`.
3. Make a GitHub release tagged `v` plus that version, and attach three files from `dist`: the `.exe`, its `.blockmap` and `latest.yml`. The app cannot find an update without `latest.yml`.

The installer is not signed, so Windows warns about an unknown publisher the first time.

## Use

1. **Characters**: click your character in the top bar to switch, rename or remove one, or load a Path of Building code. Each character keeps its own build, guide, budget and listings.
2. **Guides**: click the guide in the top bar. **Browse guides** opens Mobalytics in your browser. Download a guide's build file there, and the app adds every stage from it. You can also drop a build file on the app, or paste a Path of Building code, where each gear set becomes a stage. All your characters can use the same guides.
3. **Gear**: pick a slot, press **Search trade site**, then drag over a listing from its name down to its price, copy it, and paste it anywhere on the Gear tab. It is added with its price, in the slot it belongs to.
4. **Buy list**: shows the best set of listings within the budget.

Listings and **Keep what I have** ticks are remembered for each stage. Loading a newer code for a character clears its ticks, since the gear may have changed.

**Give feedback** in the title bar opens a note form. Hold Ctrl and right-click anything to attach it to the note. Notes collect in a list, and **Export** adds the new ones to `build-buyer-feedback.json` in Downloads, one file to pass on. Nothing is sent for you.

## Updates

The installed app checks this project's GitHub releases once each time it starts, and downloads a newer version in the background. **Restart to update** then shows in the title bar. Closing the app installs it too. Versions before 0.2.0 need one last update by hand.

## Limits

- "Guide match" is the share of the guide's stat minimums an item meets. It is not a damage calculation.
- "Real DPS and defences" is a switch on the listings and the Buy list. When on, Path of Building's own engine works out what each listing changes, on your PC, and the Buy list can choose by DPS or effective health. It uses the skill and settings saved in your build code. When off, or if the engine cannot start, the app uses guide match only.
- Every stat counts the same until you change its Importance (High counts double, Low counts half, Ignore leaves it out). Each character has its own settings, and they apply to that stat in every slot. A target that is a specific unique is not affected.
- Resistance, attribute and life changes come from flat mods only.
- The app makes no requests to poe.ninja, Mobalytics or the trade API. Guides open in your own browser, and the app reads only what you download or copy there. For 15 minutes after you open the Guides menu, it looks in Downloads for `.zip` and `.build` files no older than that. Trade pages open in a pane inside the app, which it never reads. It only notes whether the trade site accepted a search, and how close you are to its search limit, so it can hold the next search until the site is ready. It only hides the parts around the results, and **Full page** brings them back.
- Item pictures load from the game's image server. Items missing from the Exiled Exchange 2 data show as text.
- Prices are typed in by hand. Rates can be typed in too, or filled by **Sync rates**, which asks [poe2scout.com](https://poe2scout.com) for the league's exalted and chaos rates only when pressed.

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
