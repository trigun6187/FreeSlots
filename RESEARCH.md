# Research notes

## What the Venetian game is

The Wizard of Oz slots are a Light & Wonder franchise with several different engines, not one game. Two relevant titles:

- **The Wizard of Oz** (2022, Light & Wonder): the modern cluster-pays title. Official product page lists mechanic "Tumbler", key features "Match Clusters", "Brick Road Awards", "Cash Prizes", bonus game and free games. Official RTP is 87%. It is a match-3 or match-4 style game.
- **The Wizard of Oz Munchkinland** (2025): a 5-reel, 50-payline game on the Gamefield 2.0 cabinet; not cluster pays.
- **The Wizard of Oz Emerald City**: the older 5-reel, 30-line game. Not the game being described.

## Core Wizard of Oz cluster mechanics

From the detailed listing and official product data:

- 5x4 cluster-pays grid with cascading wins
- Win when 3+ matching symbols form a connected cluster
- Clusters connect horizontally or vertically according to the standard rule; diagonals generally do not count unless a rule sheet explicitly says so
- Winning symbols disappear and new symbols fall in; a cascade can produce another win without another paid spin
- Ruby Slippers cluster of 3+ triggers free spins (listed as 5 free spins in one review)
- Yellow Brick Road bonus: collect five character symbols during base play, then spin a wheel for steps/multipliers up to the 5,000x cap
- Wild Poppies: 3 scatters anywhere start a pick bonus with cash prizes, multipliers, or a witch ender
- Max win 5,000x; one source gives official RTP 87%

## Speed of the mechanic

- A cluster is a connected group, not a count of matching symbols anywhere on screen. Two matching groups that touch only at a corner remain separate unless the game's rules allow diagonal adjacency.
- Most cluster slots use a minimum of 5 symbols; The Wizard of Oz uses a match-3 or match-4 trigger, which is more generous.
- Cascade slots evaluate the grid again after every refill. The same paid spin can contain several pays, and multipliers usually climb through the chain.

## Our design decision

- Current playable build (changed after user feedback): 5x3 grid with rolling reels
- Straight-line pays: 3+ matching symbols across, down or diagonal
- No cluster pays and no cascades; the reels roll vertically and stop like a classic slot
- Play-money RTP is tuned through a large Monte Carlo simulation; the exact figure varies with line outcomes, so the game does not advertise a fixed RTP.
- Free Spins on 3+ scatter symbols; line wins are doubled during free spins
- Original emerald-forest theme, original symbols, no Oz IP

## Sources opened

1. Light & Wonder product page for The Wizard of Oz (game 70669): https://igaming.lnw.com/games/the-wizard-of-oz/
2. SlotCatalog listing for The Wizard of Oz: 5x4 cluster pays, cascading wins, Ruby Slippers / Yellow Brick Road / Wild Poppies, 87% RTP, 5,000x max: https://slotcatalog.com/en/slots/The-Wizard-Of-Oz-Light-and-Wonder
3. SlotRanker Wizard of Oz series overview: cluster/cascade original, later versions switch to paylines and collection: https://slotranker.com/series/lw-wizard-of-oz
4. Slot.observer cluster-pays mechanic explainer: connected clusters, minimum size, tumble combination: https://slot.observer/mechanics/cluster-pays/
5. SlotVerity cluster-pays rules explainer: orthogonal adjacency, corner contact does not connect, separate groups: https://slotverity.com/slots-explained/cluster-pays-explained/
6. PlayWizardOfOzSlots how-to-play guide: family variants, 30-line Emerald City is a different game from the cluster title: https://playwizardofozslots.com/how-to-play/
7. 6-lab guide to Munchkinland: 5-reel, 50-line, Gamefield 2.0; explains why Munchkinland is not a cluster game: https://6-lab.com/guides/wizard-of-oz-munchkinland
8. SlotMap Venetian/Palazzo slot inventory: https://www.slotmap.net/casinos/venetian

## Source split / unresolved

- SlotCatalog says The Wizard of Oz is 5x4; SlotRanker describes it as 5x3. Light & Wonder's official page does not publish the grid dimensions in its page data. The core mechanic (clusters + tumbler) is consistent across sources; the exact grid size is not.
- Standard cluster rules normally exclude diagonals. The user remembers diagonal matches, so our own game will explicitly allow them.
- The Wizard of Oz's 87% RTP is the original game's published setting. We are not copying that math; our play-money build will target a more generous internal RTP and will not claim real-money parity.
