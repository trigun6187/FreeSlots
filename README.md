# Emerald Wild

Working title for the second FreeBetting game: a mobile-first, play-money video slot built around connected symbol clusters and cascading tumbles.

## What we are building

- 5 columns x 4 rows, portrait-first
- Cluster pays: 5 or more matching symbols connected across, down, or diagonally (8-way adjacency)
- Cascade / tumble: winning clusters disappear, symbols drop, and new symbols refill the grid
- Cascades build a multiplier within the same spin; free spins start at ×2
- 3+ moon scatter symbols trigger Free Spins
- Wild symbols substitute for all regular paying symbols
- Play-money balance, bet stepper, autoplay, paytable, sound toggle
- Original emerald forest theme and characters; no Wizard of Oz names, art, or film likenesses

## Why cluster pays

Research notes are in `RESEARCH.md`. In short: the Venetian's modern Wizard of Oz slot is the 2022 Light & Wonder cluster-pays title, not the older 30-line Emerald City game. Official rules describe a tumbler mechanic with match clusters, a Ruby Slippers free-spins trigger, a Yellow Brick Road bonus and Wild Poppies. Standard cluster-pays games usually connect symbols horizontally or vertically; we are deliberately allowing diagonals too so the rule matches the way the game was described.

## Build order

1. Pure game engine: grid, seeded RNG, cluster finder, cascade loop, paytable, free-spins state, balance.
2. Unit tests for cluster shapes, diagonal joins, cascade refill, multiplier, and bet arithmetic.
3. Mobile-first UI: reel grid, spin button, balance and bet controls, win popups, paytable sheet.
4. Visual polish: emerald forest palette, gem and forest symbols, glassy reel tiles, win animations.
5. Desktop QA and 390px mobile QA with Playwright.
6. Link from the FreeBetting home page once live.

## Play-money note

No real wagering, payments, accounts, cash-out, or licensed IP.
