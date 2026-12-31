import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  SYMBOLS,
  createGrid,
  evaluateSpin,
  findClusters,
  clusterPayMultiplier,
  mulberry32,
  countScatters,
  scatterAward,
} from '../engine.js';

function gridFromRows(rows) {
  return rows.flatMap((row) => row.map((symbol) => (symbol === '.' ? 'leaf' : symbol)));
}

// 1. A five-symbol star cluster with diagonals counts.
const diagonal = gridFromRows([
  ['fox', 'owl', 'leaf', 'acorn', 'gem'],
  ['owl', 'fox', 'leaf', 'acorn', 'gem'],
  ['leaf', 'owl', 'fox', 'acorn', 'gem'],
  ['acorn', 'leaf', 'owl', 'fox', 'mushroom'],
]);
const diagonalClusters = findClusters(diagonal);
assert.ok(!diagonalClusters.some((cluster) => cluster.symbol === 'fox'), 'a four-cell diagonal is below the five-symbol minimum');
// Min cluster is 5; make the diagonal five cells.
const rows = [
  ['fox', 'fox', 'leaf', 'acorn', 'mushroom'],
  ['owl', 'fox', 'owl', 'acorn', 'mushroom'],
  ['leaf', 'owl', 'fox', 'acorn', 'gem'],
  ['acorn', 'leaf', 'owl', 'fox', 'gem'],
];
const diagonalFive = findClusters(gridFromRows(rows));
const foxCluster = diagonalFive.find((cluster) => cluster.symbol === 'fox');
assert.ok(foxCluster, 'five fox diagonal should form a cluster');
assert.equal(foxCluster.size, 5, 'diagonal fox chain has five connected fox cells');

// 2. Horizontal five pays and uses the table.
assert.equal(clusterPayMultiplier('fox', 5), 0.5);
assert.equal(clusterPayMultiplier('leaf', 8), 0.8);

// 3. Wild joins a matching cluster.
const wildGrid = gridFromRows([
  ['fox', 'wild', 'fox', 'fox', 'fox'],
  ['owl', 'owl', 'leaf', 'acorn', 'gem'],
  ['leaf', 'frog', 'leaf', 'acorn', 'gem'],
  ['acorn', 'leaf', 'owl', 'leaf', 'mushroom'],
]);
const wildClusters = findClusters(wildGrid);
const wildFox = wildClusters.find((cluster) => cluster.symbol === 'fox');
assert.ok(wildFox, 'wild should bridge a fox cluster');
assert.equal(wildFox.size, 5);
assert.ok(wildFox.cells.includes(1), 'wild cell should be included');

// 4. Scatters count anywhere, not as a cluster.
const scatterGrid = gridFromRows([
  ['scatter', 'owl', 'leaf', 'acorn', 'gem'],
  ['fox', 'scatter', 'leaf', 'acorn', 'gem'],
  ['leaf', 'frog', 'scatter', 'acorn', 'gem'],
  ['acorn', 'leaf', 'owl', 'leaf', 'mushroom'],
]);
assert.equal(countScatters(scatterGrid), 3);
assert.deepEqual(scatterAward(3), { spins: 8, pay: 1 });
assert.deepEqual(scatterAward(5), { spins: 12, pay: 8 });

// 5. Full spin evaluates and ends in a stable grid with no remaining clusters.
const rng = mulberry32(1234);
const result = evaluateSpin(createGrid(rng), 1, { rng });
assert.ok(Array.isArray(result.steps));
assert.ok(result.totalPay >= 0);
assert.equal(findClusters(result.finalGrid).length, 0);

// 6. Cascade multiplier climbs; base starts at 1, free spin mode starts at 2.
const forced = gridFromRows([
  ['fox', 'fox', 'fox', 'fox', 'fox'],
  ['owl', 'owl', 'leaf', 'acorn', 'gem'],
  ['leaf', 'frog', 'leaf', 'acorn', 'gem'],
  ['acorn', 'leaf', 'owl', 'leaf', 'mushroom'],
]);
const forcedResult = evaluateSpin(forced, 1, { rng: mulberry32(1), maxCascades: 1 });
assert.equal(forcedResult.steps[0].multiplier, 1);
const forcedFree = evaluateSpin(forced, 1, { rng: mulberry32(1), maxCascades: 1, startMultiplier: 2 });
assert.equal(forcedFree.steps[0].multiplier, 2);

console.log('engine tests passed');
