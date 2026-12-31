export const COLS = 5;
export const ROWS = 3;
export const CELL_COUNT = COLS * ROWS;

export const SYMBOLS = {
  fox: { name: 'Fox', glyph: '🦊', tier: 'high', weight: 5, pays: [0.5, 1.2, 2.5] },
  owl: { name: 'Owl', glyph: '🦉', tier: 'high', weight: 6, pays: [0.4, 1.0, 2.0] },
  frog: { name: 'Frog', glyph: '🐸', tier: 'mid', weight: 8, pays: [0.3, 0.7, 1.4] },
  mushroom: { name: 'Glowcap', glyph: '🍄', tier: 'mid', weight: 12, pays: [0.2, 0.5, 1.0] },
  gem: { name: 'Gem', glyph: '💎', tier: 'low', weight: 16, pays: [0.15, 0.35, 0.7] },
  acorn: { name: 'Acorn', glyph: '🌰', tier: 'low', weight: 18, pays: [0.1, 0.3, 0.6] },
  leaf: { name: 'Leaf', glyph: '🌿', tier: 'low', weight: 20, pays: [0.1, 0.25, 0.5] },
  wild: { name: 'Wild', glyph: '✨', tier: 'special', weight: 4, pays: null },
  scatter: { name: 'Moon', glyph: '🌙', tier: 'scatter', weight: 3, pays: null },
};

const REGULAR_SYMBOLS = Object.keys(SYMBOLS).filter((key) => SYMBOLS[key].pays);
const ALL_SYMBOLS = Object.keys(SYMBOLS);
const TOTAL_WEIGHT = ALL_SYMBOLS.reduce((sum, key) => sum + SYMBOLS[key].weight, 0);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSymbol(rng) {
  let roll = rng() * TOTAL_WEIGHT;
  for (const key of ALL_SYMBOLS) {
    roll -= SYMBOLS[key].weight;
    if (roll < 0) return key;
  }
  return ALL_SYMBOLS[ALL_SYMBOLS.length - 1];
}

export function createGrid(rng) {
  return Array.from({ length: CELL_COUNT }, () => randomSymbol(rng));
}

export function indexOf(col, row) {
  return row * COLS + col;
}

export function columnOf(index) {
  return index % COLS;
}

export function rowOf(index) {
  return Math.floor(index / COLS);
}

export function countScatters(grid) {
  return grid.reduce((count, symbol) => count + (symbol === 'scatter' ? 1 : 0), 0);
}

export function scatterAward(count) {
  if (count < 3) return { spins: 0, pay: 0 };
  if (count === 3) return { spins: 8, pay: 1 };
  if (count === 4) return { spins: 10, pay: 3 };
  return { spins: 12, pay: 8 };
}

export function linePayMultiplier(symbol, length, payScale = 5.2) {
  const table = SYMBOLS[symbol]?.pays;
  if (!table || length < 3 || length > 5) return 0;
  return table[length - 3] * payScale;
}

// Fixed straight lines on the 5x3 board:
// 3 rows, 5 columns and 6 length-3 diagonals.
export function lineSpecs() {
  const specs = [];
  for (let row = 0; row < ROWS; row += 1) {
    specs.push({
      id: `row-${row + 1}`,
      kind: 'row',
      cells: Array.from({ length: COLS }, (_, col) => indexOf(col, row)),
    });
  }
  for (let col = 0; col < COLS; col += 1) {
    specs.push({
      id: `col-${col + 1}`,
      kind: 'column',
      cells: Array.from({ length: ROWS }, (_, row) => indexOf(col, row)),
    });
  }
  const diagonals = [
    [indexOf(0, 0), indexOf(1, 1), indexOf(2, 2)],
    [indexOf(1, 0), indexOf(2, 1), indexOf(3, 2)],
    [indexOf(2, 0), indexOf(3, 1), indexOf(4, 2)],
    [indexOf(2, 0), indexOf(1, 1), indexOf(0, 2)],
    [indexOf(3, 0), indexOf(2, 1), indexOf(1, 2)],
    [indexOf(4, 0), indexOf(3, 1), indexOf(2, 2)],
  ];
  diagonals.forEach((cells, i) => specs.push({ id: `diag-${i + 1}`, kind: 'diagonal', cells }));
  return specs;
}

const LINE_SPECS = lineSpecs();

export function findWinningLines(grid, payScale = 5.2) {
  const wins = [];

  for (const spec of LINE_SPECS) {
    for (const target of REGULAR_SYMBOLS) {
      const values = spec.cells.map((index) => grid[index]);
      // For a row, any run of 3+ consecutive symbols counts. Vertical and
      // diagonal lines are exactly 3 cells, so the whole line must match.
      let start = 0;
      while (start < values.length) {
        const allowed = (value) => value === target || value === 'wild';
        if (!allowed(values[start])) { start += 1; continue; }
        let end = start;
        let targetCount = 0;
        while (end < values.length && allowed(values[end])) {
          if (values[end] === target) targetCount += 1;
          end += 1;
        }
        const length = end - start;
        if (length >= 3 && targetCount > 0) {
          const cells = spec.cells.slice(start, end);
          wins.push({
            id: spec.id,
            kind: spec.kind,
            symbol: target,
            cells,
            size: length,
            multiplier: linePayMultiplier(target, length, payScale),
          });
        }
        start = end;
      }
    }
  }

  // A cell can be touched by more than one evaluation; keep one win per
  // exact cell set and symbol (wild substitutions do not double-pay a line).
  const seen = new Set();
  return wins.filter((win) => {
    const key = `${win.symbol}:${win.cells.join(',')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function evaluateSpin(grid, bet, options = {}) {
  const startMultiplier = options.startMultiplier ?? 1;
  const payScale = options.payScale ?? 5.2;
  const lines = findWinningLines(grid, payScale).map((line) => ({
    ...line,
    award: line.multiplier * bet * startMultiplier,
  }));
  const linePay = lines.reduce((sum, line) => sum + line.award, 0);
  const scatterCount = countScatters(grid);
  const scatter = scatterAward(scatterCount);
  const scatterPay = scatter.pay * bet;
  const totalPay = linePay + scatterPay;

  return {
    grid: [...grid],
    finalGrid: [...grid],
    lines,
    linePay,
    scatterCount,
    freeSpins: scatter.spins,
    scatterPay,
    totalPay,
    multiplier: startMultiplier,
  };
}

export function spinCost(bet) {
  return bet;
}
