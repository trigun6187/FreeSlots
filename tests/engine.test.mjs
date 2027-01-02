import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  CELL_COUNT,
  createGrid,
  evaluateSpin,
  findWinningLines,
  linePayMultiplier,
  lineSpecs,
  mulberry32,
  countScatters,
  scatterAward,
} from '../engine.js';

function blank() {
  return new Array(CELL_COUNT).fill('scatter');
}

// 0. The board is 5x5 and exposes 20 straight paylines.
assert.equal(ROWS, 5);
assert.equal(COLS, 5);
assert.equal(CELL_COUNT, 25);
assert.equal(lineSpecs().length, 20);

// 1. Horizontal three, four and five of a kind.
let grid = blank();
grid[0] = 'fox'; grid[1] = 'fox'; grid[2] = 'fox';
let lines = findWinningLines(grid);
let fox = lines.find((line) => line.symbol === 'fox' && line.id === 'row-1');
assert.ok(fox, 'three fox across the top row should pay');
assert.equal(fox.size, 3);
assert.equal(fox.kind, 'row');

grid = blank();
for (let col = 0; col < 5; col += 1) grid[col] = 'owl';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'owl' && line.size === 5), 'five owl across should pay as 5');

// 2. Vertical column pays.
grid = blank();
grid[0] = 'frog'; grid[5] = 'frog'; grid[10] = 'frog';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'frog' && line.id === 'col-1' && line.size === 3), 'three frog down column one should pay');

// 3. Diagonal pays.
grid = blank();
grid[0] = 'gem'; grid[6] = 'gem'; grid[12] = 'gem';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'gem' && line.id === 'diag-1' && line.size === 3), 'three gem diagonally should pay');

// 3b. Full five-cell diagonal and column pay as five.
grid = blank();
for (let i = 0; i < 5; i += 1) grid[i * 6] = 'gem';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'gem' && line.id === 'diag-1' && line.size === 5), 'five gem diagonally should pay');
grid = blank();
for (let row = 0; row < 5; row += 1) grid[row * COLS] = 'frog';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'frog' && line.id === 'col-1' && line.size === 5), 'five frog down column one should pay');

// 4. Wild substitutes.
grid = blank();
grid[0] = 'acorn'; grid[1] = 'wild'; grid[2] = 'acorn';
lines = findWinningLines(grid);
assert.ok(lines.some((line) => line.symbol === 'acorn' && line.size === 3), 'wild should complete a three acorn line');

// 5. Scatters count anywhere.
const scatterGrid = new Array(CELL_COUNT).fill('leaf');
scatterGrid[0] = 'scatter'; scatterGrid[6] = 'scatter'; scatterGrid[12] = 'scatter';
assert.equal(countScatters(scatterGrid), 3);
assert.deepEqual(scatterAward(3), { spins: 8, pay: 1 });
assert.deepEqual(scatterAward(5), { spins: 12, pay: 8 });

// 6. Paytable values are positive and scale with line length.
assert.ok(linePayMultiplier('fox', 3) > 0);
assert.ok(linePayMultiplier('fox', 5) > linePayMultiplier('fox', 3));

// 7. Full spin, free-spin multiplier and board size.
const rng = mulberry32(1234);
const result = evaluateSpin(createGrid(rng), 1, { rng });
assert.ok(Array.isArray(result.lines));
assert.equal(result.totalPay, result.linePay + result.scatterPay);
assert.equal(result.finalGrid.length, COLS * ROWS);

const forced = blank();
forced[0] = 'fox'; forced[1] = 'fox'; forced[2] = 'fox';
const normal = evaluateSpin(forced, 1, { startMultiplier: 1 });
const free = evaluateSpin(forced, 1, { startMultiplier: 2 });
assert.ok(normal.linePay > 0);
assert.ok(Math.abs(free.linePay - normal.linePay * 2) < 1e-9);

console.log('engine tests passed');
