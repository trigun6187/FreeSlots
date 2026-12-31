export const COLS = 5;
export const ROWS = 4;
export const CELL_COUNT = COLS * ROWS;

export const SYMBOLS = {
  fox: { name: 'Fox', glyph: '🦊', tier: 'high', weight: 5, pays: [0.5, 1.2, 2.5, 5, 10, 20, 40] },
  owl: { name: 'Owl', glyph: '🦉', tier: 'high', weight: 6, pays: [0.4, 1.0, 2.0, 4, 8, 16, 30] },
  frog: { name: 'Frog', glyph: '🐸', tier: 'mid', weight: 8, pays: [0.3, 0.7, 1.4, 2.8, 5.5, 11, 22] },
  mushroom: { name: 'Glowcap', glyph: '🍄', tier: 'mid', weight: 12, pays: [0.2, 0.5, 1.0, 2, 4, 8, 16] },
  gem: { name: 'Gem', glyph: '💎', tier: 'low', weight: 16, pays: [0.15, 0.35, 0.7, 1.4, 2.8, 5.5, 11] },
  acorn: { name: 'Acorn', glyph: '🌰', tier: 'low', weight: 18, pays: [0.1, 0.3, 0.6, 1.2, 2.4, 5, 10] },
  leaf: { name: 'Leaf', glyph: '🌿', tier: 'low', weight: 20, pays: [0.1, 0.25, 0.5, 1.0, 2.0, 4, 8] },
  wild: { name: 'Wild', glyph: '✨', tier: 'special', weight: 4, pays: null },
  scatter: { name: 'Moon', glyph: '🌙', tier: 'scatter', weight: 3, pays: null },
};

const REGULAR_SYMBOLS = Object.keys(SYMBOLS).filter((key) => SYMBOLS[key].pays);
const ALL_SYMBOLS = Object.keys(SYMBOLS);
const TOTAL_WEIGHT = ALL_SYMBOLS.reduce((sum, key) => sum + SYMBOLS[key].weight, 0);
const PAY_BANDS = [3, 4, 5, 6, 7, 8];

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

export function clusterPayMultiplier(symbol, size, payScale = 0.2) {
  const table = SYMBOLS[symbol]?.pays;
  if (!table || size < 3) return 0;
  const band = Math.min(size, PAY_BANDS[PAY_BANDS.length - 1]);
  return table[band - 3] * payScale;
}

export function findClusters(grid, minCluster = 5, payScale = 0.2) {
  const clusters = [];
  const visited = new Uint8Array(CELL_COUNT);

  for (const target of REGULAR_SYMBOLS) {
    visited.fill(0);

    for (let start = 0; start < CELL_COUNT; start += 1) {
      if (visited[start]) continue;
      const first = grid[start];
      if (first !== target && first !== 'wild') continue;

      const stack = [start];
      const cells = [];
      let targetCount = 0;
      visited[start] = 1;

      while (stack.length) {
        const current = stack.pop();
        cells.push(current);
        if (grid[current] === target) targetCount += 1;

        const col = columnOf(current);
        const row = rowOf(current);
        for (let dc = -1; dc <= 1; dc += 1) {
          for (let dr = -1; dr <= 1; dr += 1) {
            if (dc === 0 && dr === 0) continue;
            const nc = col + dc;
            const nr = row + dr;
            if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
            const next = indexOf(nc, nr);
            if (visited[next]) continue;
            const value = grid[next];
            if (value !== target && value !== 'wild') continue;
            visited[next] = 1;
            stack.push(next);
          }
        }
      }

      if (targetCount > 0 && cells.length >= minCluster) {
        clusters.push({
          symbol: target,
          cells: cells.sort((a, b) => a - b),
          size: cells.length,
          multiplier: clusterPayMultiplier(target, cells.length, payScale),
        });
      }
    }
  }

  return clusters;
}

export function removeAndRefill(grid, clusters, rng) {
  const removed = new Set();
  for (const cluster of clusters) {
    for (const cell of cluster.cells) removed.add(cell);
  }

  const next = new Array(CELL_COUNT);
  const spawn = [];

  for (let col = 0; col < COLS; col += 1) {
    let writeRow = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      const index = indexOf(col, row);
      if (!removed.has(index)) {
        next[indexOf(col, writeRow)] = grid[index];
        writeRow -= 1;
      }
    }
    for (let row = writeRow; row >= 0; row -= 1) {
      const symbol = randomSymbol(rng);
      next[indexOf(col, row)] = symbol;
      spawn.push({ index: indexOf(col, row), symbol, row });
    }
  }

  return { grid: next, removed: [...removed], spawn };
}

export function evaluateSpin(grid, bet, options = {}) {
  const rng = options.rng;
  const startCascade = options.startCascade ?? 0;
  const startMultiplier = options.startMultiplier ?? 1;
  const maxCascades = options.maxCascades ?? 30;
  const minCluster = options.minCluster ?? 5;
  const payScale = options.payScale ?? 0.2;
  let current = [...grid];
  let currentMultiplier = startMultiplier;
  let cascadeIndex = startCascade;
  let totalPay = 0;
  const steps = [];
  const scatterCount = countScatters(grid);
  const scatter = scatterAward(scatterCount);

  while (cascadeIndex < maxCascades) {
    const clusters = findClusters(current, minCluster, payScale);
    if (!clusters.length) break;

    const stepMultiplier = currentMultiplier;
    let stepPay = 0;
    for (const cluster of clusters) {
      cluster.award = cluster.multiplier * bet * stepMultiplier;
      stepPay += cluster.award;
    }
    totalPay += stepPay;

    const refill = removeAndRefill(current, clusters, rng);
    steps.push({
      grid: current,
      clusters,
      multiplier: stepMultiplier,
      pay: stepPay,
      cascadeIndex,
      removed: refill.removed,
    });

    current = refill.grid;
    cascadeIndex += 1;
    currentMultiplier += 1;
  }

  const scatterPay = scatter.pay * bet;
  totalPay += scatterPay;

  return {
    steps,
    finalGrid: current,
    scatterCount,
    freeSpins: scatter.spins,
    scatterPay,
    totalPay,
    endCascade: cascadeIndex,
    endMultiplier: currentMultiplier,
  };
}

export function freeSpinMultiplier(cascadeIndex) {
  return 2 + cascadeIndex;
}

export function spinCost(bet) {
  return bet;
}
