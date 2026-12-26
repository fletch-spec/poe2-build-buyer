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

1. **Top bar**: click the build, guide or budget to change it. Click the divine balance to type a new one. Your build and the guide both load from a Path of Building code. Each gear set in a guide's code becomes a stage. Mobalytics codes hold only one stage. For the others, open a stage on the guide's page, copy the whole page and paste it. Each paste adds the stage that was open.
2. **Gear**: pick a slot, press **Search trade site**, then paste copied items under **Compare listings** with their prices.
3. **Buy list**: shows the best set of listings within the budget.

**Give feedback** in the title bar opens a note form. Hold Ctrl and right-click anything to attach it to the note. Notes collect in a list, and **Export** adds the new ones to `build-buyer-feedback.json` in Downloads, one file to pass on. Nothing is sent for you.

## Updates

The installed app checks this project's GitHub releases once each time it starts, and downloads a newer version in the background. **Restart to update** then shows in the title bar. Closing the app installs it too. Versions before 0.2.0 need one last update by hand.

## Limits

- "Guide match" is the share of the guide's stat minimums an item meets. It is not a damage calculation.
- Resistance, attribute and life changes come from flat mods only.
- The app makes no requests to poe.ninja, Mobalytics or the trade API. Trade pages open in a pane inside the app, which it never reads. It only hides the parts around the results, and **Full page** brings them back.
- Item pictures load from the game's image server. Items missing from the Exiled Exchange 2 data show as text.
- Prices are typed in by hand. Rates can be typed in too, or filled by **Sync rates**, which asks [poe2scout.com](https://poe2scout.com) for the league's exalted and chaos rates only when pressed.

## Code

- `src/core.js`: decoding, scoring and planning, with no interface code
- `src/app.js`: the interface
- `src/feedback.js`: what a feedback note and file contain
- `main.cjs`: the window and allowed links
- `trade.cjs`: the trade pane. The sign-in is kept between runs, encrypted for your Windows account
- `scripts/icons.mjs`: regenerates `src/icondata.js`, the list of picture addresses
- `updater.cjs`: finds and installs new releases
- `scripts/hands.mjs`: regenerates `src/handdata.js`, the trade category of each weapon and off-hand
- `ocr.cjs`: reads numbers from screenshots
- `npm test`: runs the core tests. `test/sample-build.js` and `test/sample-guide.js` hold a friend's build, shared with their permission, and a guide. Neither ships with the app
