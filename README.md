# Build Buyer

**Find out which Path of Exile 2 upgrades to buy next.**

Give it your character, the guide you're following and your budget. It shows which gear falls short, opens the right trade searches, and tells you which items are worth buying.

### [Download for Windows](https://github.com/fletch-spec/poe2-build-buyer/releases/latest)

<img src="docs/gear.png" width="560" alt="The Gear tab: your items laid out like the game's inventory, each with how closely it matches the guide">

## Install

1. Open the [download page](https://github.com/fletch-spec/poe2-build-buyer/releases/latest).
2. Under **Assets**, click the file that starts with **Build-Buyer-Setup** and ends in **.exe**.
3. Open the file. The app installs and starts on its own.

**Windows will probably show a warning.** That's because I haven't paid to have the app signed. If you see "Windows protected your PC", click **More info**, then **Run anyway**. If your browser blocks the download, choose **Keep**.

You only do this once. New versions download on their own, and a **Restart to update** button appears when one is ready.

## Get started

### 1. Add your character

You need a Path of Building code, which is a long block of text that describes your character. Get one from either:

- **poe.ninja:** find your character and copy its Path of Building export.
- **Path of Building:** open **Import/Export Build**, press **Generate**, then **Copy**.

In Build Buyer, click **Load** next to **Your build**, paste the code and press **Load build**.

### 2. Add a guide

Click **Load** next to **A guide**, then press **Browse guides**. Pick a build on Mobalytics and download its build file. The app finds the file in your Downloads folder and adds every stage of the guide.

If your guide gives you a Path of Building code instead, paste that in the same menu.

### 3. Set your budget

Type how many divines you have in the top right. Click **to spend** beside it to add exalted and chaos orbs, or press **Sync rates** for current prices.

### 4. Search for an upgrade

On the **Gear** tab, red slots are the ones to upgrade. Click one, then press **Search trade site**. Results open on the right side of the app. The trade site may ask you to sign in the first time.

### 5. Add the items you like

1. On the trade results, drag your mouse over an item, from its name down to its price.
2. Press **Ctrl+C**.
3. Click the left side of the app and press **Ctrl+V**.

The item is added with its price. Add a few for each slot you want to upgrade.

### 6. Open the Buy list

It shows the best set of items you can afford, and why the others were left out. You can choose by **Guide match**, **DPS** or **Effective health** (how much damage you can take).

<img src="docs/buy-list.png" width="560" alt="The Buy list: what to buy, what it costs, and how it changes damage and effective health">

## What it can do

- **Real damage and defence numbers**, worked out on your PC by Path of Building's own calculations
- **Guide comparison** for every item you wear
- **Ready-made trade searches** for each slot, with stats you can change
- **Budget planning** that watches your resistances and attributes
- **Stat importance**, so the stats you care about count more
- **Several characters and guides**, all saved between sessions

## Common questions

**My search found nothing.**
Lower **Minimums at**, or choose a smaller number under **Match**. Check that **Limit price** is off too.

**The DPS is for the wrong skill.**
The app uses the main skill saved in your code. Change the main skill in Path of Building, then copy the code and paste it again.

**It says to wait before searching.**
The trade site limits how often anyone can search. The app counts down, then you can carry on.

**I got new gear.**
Click your character's name, paste a new code and press **Update this character**.

**Is it safe to use with the game?**
It's a separate window. It doesn't read the game's files, press keys for you or change anything in the game.

**What does it send?**
Your characters, guides and notes stay on your PC. It goes online for trade searches, item pictures, exchange rates and updates.

**How do I remove it?**
Open Windows **Settings**, then **Apps**, find Build Buyer and choose **Uninstall**.

## Send feedback

Press **Give feedback** at the top of the app, or hold **Ctrl** and right-click the part you mean. Write a note, press **Add note**, then **Export**. Send me the `build-buyer-feedback.json` file from your Downloads folder.

---

Build Buyer is a free fan project. It isn't affiliated with or endorsed by Grinding Gear Games, Path of Building Community or Mobalytics.

[Developer notes](docs/DEVELOPMENT.md) · [Credits and licences](THIRD_PARTY.md)
