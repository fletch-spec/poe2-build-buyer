# Build Buyer

Compares a Path of Exile 2 build with a guide, opens matching trade searches, and picks the best purchases within a budget.

## Run

Needs Node.js 22 or newer. On Windows, double-click `start.bat`. Anywhere else:

    npm install
    npm start

The first run downloads Electron.

## Make the installer

    npm run dist

This writes `dist/Build-Buyer-Setup-<version>.exe`. Raise `version` in `package.json` first, so feedback notes say which release they came from. The installer is not signed, so Windows warns about an unknown publisher.

## Use

1. **Top bar**: click the build, guide or budget to change it. Click the divine balance to type a new one.
2. **Gear**: pick a slot, press **Search trade site**, then paste copied items under **Compare listings** with their prices.
3. **Buy list**: shows the best set of listings within the budget.

**Give feedback** in the title bar opens a note form. Hold Ctrl and right-click anything to attach it to the note. Notes collect in a list, and **Export** adds the new ones to `build-buyer-feedback.json` in Downloads, one file to pass on. Nothing is sent for you.

## Limits

- "Guide match" is the share of the guide's stat minimums an item meets. It is not a damage calculation.
- Resistance, attribute and life changes come from flat mods only.
- The app makes no requests to poe.ninja, Mobalytics or the trade API. Trade pages open in a pane inside the app, which it never reads. It only hides the parts around the results, and **Full page** brings them back.
- Item pictures load from the game's image server. Items missing from the Exiled Exchange 2 data show as text.
- Prices are typed in by hand. Rates can be typed in too, or filled by **Sync rates**, which asks [poe2scout.com](https://poe2scout.com) for the league's exalted and chaos rates only when pressed.

## Code

- `src/core.js`: decoding, scoring and planning, with no interface code
- `src/app.js`: the interface
- `src/guide.js`: the guide the app starts with
- `src/feedback.js`: what a feedback note and file contain
- `main.cjs`: the window and allowed links
- `trade.cjs`: the trade pane. The sign-in is kept between runs, encrypted for your Windows account
- `scripts/icons.mjs`: regenerates `src/icondata.js`, the list of picture addresses
- `ocr.cjs`: reads numbers from screenshots
- `npm test`: runs the core tests. `test/sample-build.js` holds a friend's build and never ships with the app. Remove it from the files and the git history before this repository goes public
