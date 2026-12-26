# Third-party data and libraries

- `src/statdata.js`, `src/itemdata.js` and `src/handdata.js` are generated from Exiled Exchange 2 (MIT). See `LICENSE-exiled-exchange-2.txt`.
- Electron (MIT), electron-updater (MIT), tesseract.js (Apache-2.0) and @tesseract.js-data/eng are installed by npm.
- Item pictures belong to Grinding Gear Games. They load from the game's own image server and are not copied into this repository. `src/icondata.js` lists their addresses, from Exiled Exchange 2.
- Marcellus, Marcellus SC and Alegreya Sans (SIL Open Font License) are in `src/fonts`, with their licences.
- Exchange rates come from the public [poe2scout.com](https://poe2scout.com) API when the player presses Sync rates. It is not affiliated with this app.
- The app comes with no guides. The tests use item targets from [Ulfhednar's Mobalytics guide](https://mobalytics.gg/poe-2/builds/ulfhednar-duelist-league-starter), read 26 December 2026, in `test/sample-guide.js`.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
