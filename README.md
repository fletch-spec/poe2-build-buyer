# Build Buyer

Compares a Path of Exile 2 build with a guide, opens matching trade searches, and picks the best purchases within a budget.

## Run

Needs Node.js 22 or newer. On Windows, double-click `start.bat`. Anywhere else:

    npm install
    npm start

The first run downloads Electron.

## Use

1. **Setup**: paste a Path of Building code, pick the guide stage and set your currency.
2. **Gear**: pick a slot, press **Search trade site**, then paste listings back with their prices.
3. **Buy list**: shows the best set of listings within the budget.

## Limits

- "Guide match" is the share of the guide's stat minimums an item meets. It is not a damage calculation.
- Resistance, attribute and life changes come from flat mods only.
- The app makes no requests to poe.ninja, Mobalytics or the trade API. Trade pages open in a pane inside the app, which it never reads. It only hides the parts around the results, and **Full page** brings them back.
- Item pictures load from the game's image server. Items missing from the Exiled Exchange 2 data show as text.
- Prices and currency rates are typed in by hand.

## Code

- `src/core.js`: decoding, scoring and planning, with no interface code
- `src/app.js`: the interface
- `main.cjs`: the window and allowed links
- `trade.cjs`: the trade pane. The sign-in is kept between runs, encrypted for your Windows account
- `scripts/icons.mjs`: regenerates `src/icondata.js`, the list of picture addresses
- `ocr.cjs`: reads numbers from screenshots
- `npm test`: runs the core tests
