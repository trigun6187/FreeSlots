# Emerald Wild

Working title for the second FreeBetting game: a mobile-first, play-money classic slot with rolling reels and straight-line pays.

## What we are building

- 5 columns x 5 rows, portrait-first
- Straight-line pays: 3 or more matching symbols across, down, or diagonally on 20 lines
- Reels roll vertically and stop left to right on every spin
- 3+ moon scatter symbols trigger Free Spins; free-spin line wins are doubled
- The player taps Start Free Spins, then taps Free Spin for each spin instead of the game auto-playing them
- Wild symbols substitute for all regular paying symbols
- Play-money balance, bet stepper, autoplay, paytable, sound toggle, background music and reel audio
- Winning cells stay highlighted and the rest of the board dims while the win is on screen
- Original emerald forest theme and characters; no Wizard of Oz names, art, or film likenesses

## Why line pays

Research notes are in `RESEARCH.md`. The first build copied the Wizard of Oz cluster-pays idea, but the live play felt like random clusters. The current build uses classic rolling reels and straight-line pays: a win needs 3+ matching symbols in a straight line across, down, or diagonal.

## Build order

1. Pure game engine: grid, seeded RNG, line finder, paytable, free-spins state, balance.
2. Unit tests for row, column, diagonal and wild lines, scatter awards, multiplier, and bet arithmetic.
3. Mobile-first UI: reel grid, spin button, balance and bet controls, win popups, paytable sheet.
4. Visual polish: emerald forest palette, gem and forest symbols, glassy reel tiles, win animations.
5. Desktop QA and 390px mobile QA with Playwright.
6. Link from the FreeBetting home page once live.

## Play-money note

No real wagering, payments, accounts, cash-out, or licensed IP.
