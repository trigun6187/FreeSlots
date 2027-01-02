import {
  COLS,
  ROWS,
  SYMBOLS,
  createGrid,
  evaluateSpin,
  findWinningLines,
  linePayMultiplier,
  mulberry32,
  randomSymbol,
} from './engine.js';

const BET_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20];
const PAY_SIZES = [3, 4, 5];
const STORAGE_KEY = 'emeraldWild.balance.v1';
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  balance: 1000,
  bet: 1,
  spinning: false,
  inFreeSpins: false,
  freeSpinsRemaining: 0,
  autoRemaining: 0,
  autoTimer: null,
  roundWin: 0,
  sound: true,
};

const seedParam = new URLSearchParams(window.location.search).get('seed');
const rng = mulberry32(seedParam !== null
  ? Number(seedParam) >>> 0
  : (((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0));

const el = {
  reels: document.getElementById('reels'),
  machine: document.querySelector('.machine'),
  balance: document.getElementById('balance'),
  betDisplay: document.getElementById('betDisplay'),
  betValue: document.getElementById('betValue'),
  winDisplay: document.getElementById('winDisplay'),
  winBanner: document.getElementById('winBanner'),
  flashBanner: document.getElementById('flashBanner'),
  statusText: document.getElementById('statusText'),
  spinButton: document.getElementById('spinButton'),
  spinLabel: document.querySelector('.spin-label'),
  betDown: document.getElementById('betDown'),
  betUp: document.getElementById('betUp'),
  autoButton: document.getElementById('autoButton'),
  autoCount: document.getElementById('autoCount'),
  topUpButton: document.getElementById('topUpButton'),
  freeSpinStrip: document.getElementById('freeSpinStrip'),
  freeSpinCount: document.getElementById('freeSpinCount'),
  paytableModal: document.getElementById('paytableModal'),
  payGrid: document.getElementById('payGrid'),
  closePaytable: document.getElementById('closePaytable'),
  paytableButton: document.getElementById('paytableButton'),
  paytableButtonMobile: document.getElementById('paytableButtonMobile'),
  soundButton: document.getElementById('soundButton'),
  flashModal: document.getElementById('flashModal'),
  flashKicker: document.getElementById('flashKicker'),
  flashTitle: document.getElementById('flashTitle'),
  flashSub: document.getElementById('flashSub'),
  flashAction: document.getElementById('flashAction'),
  spinSub: document.getElementById('spinSub'),
  ambientCanvas: document.getElementById('ambientCanvas'),
  particleCanvas: document.getElementById('particleCanvas'),
};

const reelEls = [];
let grid = [];
let reelGeom = { gap: 8, tile: 100, step: 108 };
let bannerTimer = null;
let flashTimer = null;
let layoutWidth = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatMoney(value) {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function loadBalance() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return;
    const saved = Number(raw);
    if (Number.isFinite(saved) && saved >= 0) state.balance = saved;
  } catch (error) { /* storage may be blocked */ }
}

function saveBalance() {
  try {
    localStorage.setItem(STORAGE_KEY, String(state.balance));
  } catch (error) { /* storage may be blocked */ }
}

function makeTile(symbol) {
  const tile = document.createElement('div');
  tile.className = 'tile';
  tile.dataset.symbol = symbol;
  const info = SYMBOLS[symbol] || SYMBOLS.leaf;
  tile.setAttribute('aria-label', info.name);
  const sym = document.createElement('span');
  sym.className = 'sym';
  sym.setAttribute('aria-hidden', 'true');
  sym.textContent = info.glyph;
  tile.appendChild(sym);
  return tile;
}

function buildReels() {
  for (let col = 0; col < COLS; col += 1) {
    const root = document.createElement('div');
    root.className = 'reel';
    root.dataset.col = String(col);
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', `Reel ${col + 1}`);
    const track = document.createElement('div');
    track.className = 'reel-track';
    root.appendChild(track);
    el.reels.appendChild(root);
    reelEls.push({ root, track });
  }
}

function measureReels() {
  const gap = parseFloat(getComputedStyle(el.reels).gap) || 8;
  const totalWidth = el.reels.clientWidth;
  const tile = (totalWidth - gap * (COLS - 1)) / COLS;
  const height = tile * ROWS + gap * (ROWS - 1);
  for (const reel of reelEls) {
    reel.root.style.height = `${height}px`;
    reel.track.style.gap = `${gap}px`;
  }
  reelGeom = { gap, tile, step: tile + gap };
  layoutWidth = totalWidth;
}

function renderReel(col, symbols) {
  const reel = reelEls[col];
  if (!reel) return;
  reel.track.style.transition = 'none';
  reel.track.style.transform = 'translateY(0)';
  const tiles = symbols.map((symbol, row) => {
    const tile = makeTile(symbol);
    tile.style.setProperty('--land-delay', `${row * 26}ms`);
    return tile;
  });
  reel.track.replaceChildren(...tiles);
}

function renderGrid(nextGrid) {
  grid = [...nextGrid];
  for (let col = 0; col < COLS; col += 1) {
    const symbols = [];
    for (let row = 0; row < ROWS; row += 1) symbols.push(grid[row * COLS + col]);
    renderReel(col, symbols);
  }
}

function tileAt(cell) {
  const col = cell % COLS;
  const row = Math.floor(cell / COLS);
  return reelEls[col]?.track.children[row] || null;
}

function updateMeters(options = {}) {
  el.balance.textContent = formatMoney(state.balance);
  el.betDisplay.textContent = formatMoney(state.bet);
  el.betValue.textContent = formatMoney(state.bet);
  el.winDisplay.textContent = formatMoney(state.roundWin);
  if (options.tick) {
    el.winDisplay.classList.remove('tick');
    void el.winDisplay.offsetWidth;
    el.winDisplay.classList.add('tick');
  }
}

function updateControls() {
  const canBet = !state.spinning && !state.inFreeSpins;
  const canSpin = !state.spinning && (state.inFreeSpins || state.balance >= state.bet);
  const betIndex = BET_STEPS.indexOf(state.bet);
  el.spinButton.disabled = !canSpin;
  el.betDown.disabled = !canBet || betIndex <= 0;
  el.betUp.disabled = !canBet || betIndex >= BET_STEPS.length - 1;
  el.autoButton.disabled = state.inFreeSpins;
  el.topUpButton.hidden = state.inFreeSpins || state.balance >= state.bet;
  el.autoButton.classList.toggle('active', state.autoRemaining > 0);
  el.autoCount.textContent = String(state.autoRemaining > 0 ? state.autoRemaining : 10);
  el.soundButton.classList.toggle('muted', !state.sound);
  el.soundButton.setAttribute('aria-label', state.sound ? 'Mute sound' : 'Enable sound');
  el.soundButton.title = state.sound ? 'Sound on' : 'Sound off';
  if (state.spinning) {
    el.spinLabel.textContent = state.inFreeSpins ? 'Free spin' : 'Rolling';
    el.spinSub.textContent = state.inFreeSpins ? `${state.freeSpinsRemaining} left` : 'Good luck';
  } else if (state.inFreeSpins) {
    el.spinLabel.textContent = 'Free Spin';
    el.spinSub.textContent = `${state.freeSpinsRemaining} left · click to play`;
  } else {
    el.spinLabel.textContent = 'Spin';
    el.spinSub.textContent = '3+ on a line pays';
  }
}

function updateFreeStrip() {
  const active = state.inFreeSpins || state.freeSpinsRemaining > 0;
  document.body.classList.toggle('free-spins', state.inFreeSpins);
  el.freeSpinStrip.hidden = !active;
  el.freeSpinStrip.classList.toggle('show', active);
  el.freeSpinCount.textContent = String(Math.max(0, state.freeSpinsRemaining));
}

function setStatus(text) {
  el.statusText.textContent = text;
}

function showBanner(text, duration = 1600) {
  clearTimeout(bannerTimer);
  el.winBanner.textContent = text;
  el.winBanner.classList.add('show');
  bannerTimer = setTimeout(() => el.winBanner.classList.remove('show'), duration);
}

function showFrameFlash(text, duration = 900) {
  clearTimeout(flashTimer);
  el.flashBanner.textContent = text;
  el.flashBanner.classList.remove('show');
  void el.flashBanner.offsetWidth;
  el.flashBanner.classList.add('show');
  flashTimer = setTimeout(() => el.flashBanner.classList.remove('show'), duration);
}

function pulseMachine() {
  if (!el.machine || REDUCED_MOTION) return;
  el.machine.classList.remove('impact');
  void el.machine.offsetWidth;
  el.machine.classList.add('impact');
  setTimeout(() => el.machine.classList.remove('impact'), 420);
}

function addWin(amount) {
  state.roundWin += amount;
  updateMeters({ tick: true });
}

function lineLabel(line) {
  const [kind, number] = line.id.split('-');
  const names = { row: 'Row', col: 'Column', diagonal: 'Diagonal' };
  return `${names[kind] || kind} ${number}`;
}

function clearHighlights() {
  el.reels.classList.remove('win-focus');
  for (const reel of reelEls) {
    for (const tile of reel.track.children) {
      tile.classList.remove('winning', 'scatter-hit');
    }
  }
}

function markCells(cells) {
  for (const cell of cells) {
    const tile = tileAt(cell);
    if (tile) tile.classList.add('winning');
  }
  if (cells.length) el.reels.classList.add('win-focus');
}

function markScatters(gridNow, count) {
  if (count < 3) return;
  for (let index = 0; index < gridNow.length; index += 1) {
    if (gridNow[index] === 'scatter') tileAt(index)?.classList.add('scatter-hit');
  }
  el.reels.classList.add('win-focus');
}

function burstFromTile(cell, palette) {
  const tile = tileAt(cell);
  if (!tile || REDUCED_MOTION) return;
  const rect = tile.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < 14; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 65 + Math.random() * 170;
    spawnParticle(
      cx,
      cy,
      palette[i % palette.length],
      Math.cos(angle) * speed,
      Math.sin(angle) * speed - 55,
      2 + Math.random() * 4,
      480 + Math.random() * 400,
      260,
    );
  }
}

function rollReel(col, targetSymbols, duration) {
  return new Promise((resolve) => {
    const { root, track } = reelEls[col];
    if (REDUCED_MOTION) {
      renderReel(col, targetSymbols);
      resolve();
      return;
    }

    const cycle = [];
    for (let i = 0; i < 8; i += 1) cycle.push(randomSymbol(rng));
    const loop = [...cycle, ...cycle];
    const loopHeight = cycle.length * reelGeom.step;
    const offset = loopHeight * 5;

    track.style.transition = 'none';
    track.style.transform = 'translate3d(0, 0, 0)';
    track.replaceChildren(...loop.map(makeTile));
    void track.offsetHeight;

    root.classList.add('rolling');

    // Constant-speed middle with short spin-up and a longer ease-out stop.
    const accel = 0.14;
    const decel = 0.30;
    const cruise = 1 - accel - decel;
    const cruiseSpeed = offset / (0.5 * accel + cruise + 0.5 * decel);
    const start = performance.now();
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      root.classList.remove('rolling');
      root.classList.add('landing');
      sfx('tick');
      setTimeout(() => root.classList.remove('landing'), 380);
      renderReel(col, targetSymbols);
      resolve();
    };

    const frame = (now) => {
      if (finished) return;
      const t = Math.min(1, (now - start) / duration);
      let distance;
      if (t < accel) {
        distance = 0.5 * (cruiseSpeed / accel) * t * t;
      } else if (t < accel + cruise) {
        distance = 0.5 * cruiseSpeed * accel + cruiseSpeed * (t - accel);
      } else {
        const remaining = 1 - t;
        distance = offset - 0.5 * (cruiseSpeed / decel) * remaining * remaining;
      }
      const position = distance % loopHeight;
      track.style.transform = `translate3d(0, ${-position}px, 0)`;
      if (t >= 1) finish();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function animateReels(targetGrid) {
  sfx('spin');
  startReelTicker();
  setStatus(state.inFreeSpins ? 'Free spin...' : 'The reels are rolling...');
  const durations = [3600, 3900, 4200, 4500, 4800];
  try {
    await Promise.all(reelEls.map((_, col) => {
      const symbols = [];
      for (let row = 0; row < ROWS; row += 1) symbols.push(targetGrid[row * COLS + col]);
      return rollReel(col, symbols, durations[col] || 900);
    }));
  } finally {
    stopReelTicker();
  }
  await sleep(REDUCED_MOTION ? 30 : 220);
}

async function spinRound(options = {}) {
  const free = Boolean(options.free);
  if (!free) {
    state.balance -= state.bet;
    saveBalance();
  }
  state.roundWin = 0;
  clearHighlights();
  updateMeters();
  el.winBanner.classList.remove('show');
  updateControls();

  const baseGrid = createGrid(rng);
  const result = evaluateSpin(baseGrid, state.bet, {
    startMultiplier: free ? 2 : 1,
  });

  await animateReels(baseGrid);
  renderGrid(baseGrid);

  let totalWin = 0;

  if (result.scatterCount >= 3) {
    markScatters(baseGrid, result.scatterCount);
    showBanner(`${result.scatterCount} moons · MOON BONUS`, 1800);
    sfx('scatter');
    pulseMachine();
    setStatus(`${result.scatterCount} moons! the moon bonus is stirring.`);
    await sleep(REDUCED_MOTION ? 100 : 700);
  }

  const lines = [...result.lines].sort((a, b) => b.award - a.award);
  for (const line of lines) {
    const info = SYMBOLS[line.symbol];
    clearHighlights();
    if (result.scatterCount >= 3) markScatters(baseGrid, result.scatterCount);
    markCells(line.cells);
    showFrameFlash(`${lineLabel(line)} · ${info.name} ×${line.size}`, 1050);
    showBanner(`${info.name} ×${line.size} · ${formatMoney(line.award)}`, 1650);
    setStatus(`${info.name} ×${line.size} on ${lineLabel(line)} pays ${formatMoney(line.award)}.`);
    addWin(line.award);
    totalWin += line.award;
    sfx(info.tier === 'high' ? 'winBig' : 'win');
    const palette = info.tier === 'high'
      ? ['#ffe7a4', '#f0b74e', '#fff7df']
      : ['#7ff1c2', '#e9d28c', '#b79cff'];
    for (const cell of line.cells) burstFromTile(cell, palette);
    await sleep(REDUCED_MOTION ? 150 : 980);
  }

  if (lines.length) {
    clearHighlights();
    if (result.scatterCount >= 3) markScatters(baseGrid, result.scatterCount);
    for (const line of lines) markCells(line.cells);
    el.reels.classList.add('win-focus');
    await sleep(REDUCED_MOTION ? 50 : 420);
  }

  if (result.scatterCount >= 3) {
    if (result.scatterPay > 0) {
      addWin(result.scatterPay);
      totalWin += result.scatterPay;
      showBanner(`MOON BONUS · ${formatMoney(result.scatterPay)}`, 1800);
      setStatus(`Moon scatter pays ${formatMoney(result.scatterPay)}.`);
      await sleep(REDUCED_MOTION ? 100 : 650);
    }
    markScatters(baseGrid, result.scatterCount);
    if (lines.length) {
      for (const line of lines) markCells(line.cells);
    }
  }

  state.balance += totalWin;
  saveBalance();
  updateMeters();

  if (totalWin > 0) {
    showBanner(`WIN ${formatMoney(totalWin)}`, 2100);
    if (totalWin >= state.bet * 12) {
      sfx('big');
      confetti();
      pulseMachine();
      setStatus(`Big win! ${formatMoney(totalWin)} from the forest.`);
    } else {
      setStatus(`Win ${formatMoney(totalWin)}. The forest approves.`);
    }
  } else if (result.scatterCount < 3) {
    setStatus('No line this time. Give the reels another roll.');
  }

  updateControls();
  return { freeSpins: result.freeSpins, totalWin, scatterCount: result.scatterCount };
}

async function showFlash(kicker, title, sub, duration = 1500) {
  el.flashKicker.textContent = kicker;
  el.flashTitle.textContent = title;
  el.flashSub.textContent = sub;
  el.flashAction.hidden = true;
  el.flashModal.hidden = false;
  await sleep(REDUCED_MOTION ? 250 : duration);
  el.flashModal.hidden = true;
}

function showFreeSpinOffer(spins) {
  return new Promise((resolve) => {
    el.flashKicker.textContent = 'The moon is full';
    el.flashTitle.textContent = 'FREE SPINS';
    el.flashSub.textContent = `${spins} spins · line wins ×2`;
    el.flashAction.textContent = 'Start Free Spins';
    el.flashAction.hidden = false;
    el.flashModal.hidden = false;
    const start = () => {
      el.flashAction.removeEventListener('click', start);
      el.flashModal.hidden = true;
      el.flashAction.hidden = true;
      sfx('click');
      resolve();
    };
    el.flashAction.addEventListener('click', start);
  });
}

async function playFreeSpin() {
  state.freeSpinsRemaining -= 1;
  updateFreeStrip();
  updateControls();
  const result = await spinRound({ free: true });
  if (result.freeSpins > 0) {
    state.freeSpinsRemaining += result.freeSpins;
    updateFreeStrip();
    showBanner(`+${result.freeSpins} FREE SPINS`, 1600);
    sfx('free');
    pulseMachine();
  }
  if (state.freeSpinsRemaining <= 0) {
    state.inFreeSpins = false;
    updateFreeStrip();
    updateControls();
    await showFlash('Season of emeralds', 'BONUS COMPLETE', 'Back to the forest', 1200);
  } else {
    updateControls();
    setStatus(`${state.freeSpinsRemaining} free spins left. Click Free Spin.`);
  }
  return result;
}

async function runRound() {
  if (state.spinning) return;
  if (!state.inFreeSpins && state.balance < state.bet) {
    el.topUpButton.hidden = false;
    setStatus('Balance is low. Top up to keep playing.');
    updateControls();
    return;
  }

  state.spinning = true;
  updateControls();

  try {
    if (state.inFreeSpins) {
      await playFreeSpin();
      return;
    }

    const base = await spinRound({ free: false });

    if (base.freeSpins > 0) {
      state.inFreeSpins = true;
      state.freeSpinsRemaining = base.freeSpins;
      state.autoRemaining = 0;
      clearTimeout(state.autoTimer);
      updateFreeStrip();
      updateControls();
      sfx('free');
      await showFreeSpinOffer(base.freeSpins);
      await playFreeSpin();
    }
  } catch (error) {
    console.error('Spin failed:', error);
    setStatus('Something interrupted that spin. Try again.');
  } finally {
    state.spinning = false;
    updateControls();
    if (!state.inFreeSpins) scheduleAuto();
  }
}

function scheduleAuto() {
  if (state.autoRemaining <= 0 || state.spinning || state.inFreeSpins) return;
  if (state.balance < state.bet) {
    state.autoRemaining = 0;
    updateControls();
    return;
  }
  clearTimeout(state.autoTimer);
  state.autoTimer = setTimeout(() => {
    if (state.autoRemaining <= 0 || state.spinning) return;
    state.autoRemaining -= 1;
    updateControls();
    runRound();
  }, 900);
}

function toggleAuto() {
  if (state.autoRemaining > 0) {
    state.autoRemaining = 0;
    clearTimeout(state.autoTimer);
    updateControls();
    setStatus('Autoplay stopped.');
    return;
  }
  state.autoRemaining = 10;
  updateControls();
  setStatus('Autoplay: 10 spins.');
  if (!state.spinning) runRound();
}

function changeBet(direction) {
  if (state.spinning) return;
  const index = BET_STEPS.indexOf(state.bet);
  const next = Math.min(BET_STEPS.length - 1, Math.max(0, index + direction));
  state.bet = BET_STEPS[next];
  updateMeters();
  updateControls();
}

function topUp() {
  state.balance = 1000;
  saveBalance();
  updateMeters();
  updateControls();
  setStatus('Balance topped up to $1,000.');
}

function buildPaytable() {
  const order = ['fox', 'owl', 'frog', 'mushroom', 'gem', 'acorn', 'leaf'];
  const head = document.createElement('div');
  head.className = 'pay-row pay-head';
  head.innerHTML = '<span></span><span>Symbol</span><span>3</span><span>4</span><span>5</span>';
  el.payGrid.appendChild(head);

  for (const key of order) {
    const symbol = SYMBOLS[key];
    const row = document.createElement('div');
    row.className = 'pay-row';
    const cells = PAY_SIZES.map((size) => {
      const value = linePayMultiplier(key, size);
      return `<span class="pay-cell">${value.toFixed(2)}×</span>`;
    }).join('');
    row.innerHTML = `<span class="pay-glyph">${symbol.glyph}</span><span class="pay-name">${symbol.name}</span>${cells}`;
    el.payGrid.appendChild(row);
  }
}

function openPaytable() {
  el.paytableModal.hidden = false;
  el.closePaytable.focus();
}

function closePaytable() {
  el.paytableModal.hidden = true;
}

/* ---------- Ambient fireflies and particle bursts ---------- */

const ambientCtx = el.ambientCanvas.getContext('2d');
const particleCtx = el.particleCanvas.getContext('2d');
let viewW = window.innerWidth;
let viewH = window.innerHeight;
const dpr = Math.min(window.devicePixelRatio || 1, 2);
const fireflies = [];
const particles = [];

function resizeCanvases() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  for (const canvas of [el.ambientCanvas, el.particleCanvas]) {
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
  }
  ambientCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  particleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const targetCount = Math.max(14, Math.min(34, Math.round((viewW * viewH) / 38000)));
  while (fireflies.length < targetCount) {
    fireflies.push({
      x: Math.random() * viewW,
      y: Math.random() * viewH,
      r: 1.2 + Math.random() * 2.4,
      hue: Math.random() > 0.35 ? 150 : 42,
      phase: Math.random() * Math.PI * 2,
      speed: 0.2 + Math.random() * 0.5,
      dx: (Math.random() - 0.5) * 0.13,
      dy: -0.05 - Math.random() * 0.12,
    });
  }
  fireflies.length = Math.min(fireflies.length, targetCount);
}

function spawnParticle(x, y, color, vx, vy, radius, life, gravity = 0) {
  particles.push({
    x, y, color, vx, vy, radius, life, maxLife: life, gravity,
    spin: Math.random() * Math.PI,
  });
}

function confetti() {
  if (REDUCED_MOTION) return;
  const rect = el.reels.getBoundingClientRect();
  const palettes = ['#ffe9af', '#f0c15c', '#63ecb0', '#b79cff', '#fff6dc', '#ff9b8f'];
  for (let i = 0; i < 80; i += 1) {
    const color = palettes[i % palettes.length];
    spawnParticle(
      rect.left + Math.random() * rect.width,
      rect.top + Math.random() * rect.height * 0.4,
      color,
      150 + Math.random() * 230,
      80 + Math.random() * 220,
      1.2 + Math.random() * 2.2,
      1300 + Math.random() * 600,
      7 + Math.random() * 6,
    );
  }
}

let lastFrame = performance.now();
function drawParticles(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  ambientCtx.clearRect(0, 0, viewW, viewH);
  if (!REDUCED_MOTION && !state.spinning) {
    for (const fly of fireflies) {
      fly.phase += dt * fly.speed;
      fly.x += fly.dx * dt * 60 + Math.sin(fly.phase * 0.7) * 0.12;
      fly.y += fly.dy * dt * 60;
      if (fly.y < -12) { fly.y = viewH + 12; fly.x = Math.random() * viewW; }
      if (fly.x < -12) fly.x = viewW + 12;
      if (fly.x > viewW + 12) fly.x = -12;
      const alpha = 0.22 + 0.3 * (0.5 + 0.5 * Math.sin(fly.phase));
      ambientCtx.beginPath();
      ambientCtx.fillStyle = `hsla(${fly.hue}, 90%, 72%, ${alpha})`;
      ambientCtx.shadowColor = `hsla(${fly.hue}, 95%, 68%, 0.9)`;
      ambientCtx.shadowBlur = 12;
      ambientCtx.arc(fly.x, fly.y, fly.r, 0, Math.PI * 2);
      ambientCtx.fill();
    }
  }
  ambientCtx.shadowBlur = 0;

  particleCtx.clearRect(0, 0, viewW, viewH);
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt * 1000;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.992;
    p.spin += dt * 6;
    const alpha = Math.max(0, p.life / p.maxLife);
    particleCtx.save();
    particleCtx.globalAlpha = alpha;
    particleCtx.translate(p.x, p.y);
    particleCtx.rotate(p.spin);
    particleCtx.fillStyle = p.color;
    particleCtx.shadowColor = p.color;
    particleCtx.shadowBlur = 12;
    particleCtx.fillRect(-p.radius / 2, -p.radius / 2, p.radius, p.radius * 1.8);
    particleCtx.restore();
  }
  if (particles.length) particleCtx.shadowBlur = 0;

  requestAnimationFrame(drawParticles);
}

/* ---------- Audio ---------- */

let audioCtx = null;
let musicTimer = null;
let musicGain = null;
let musicStep = 0;
let reelTicker = null;

const MUSIC_NOTES = [
  293.66, 369.99, 440, 493.88, 440, 369.99, 329.63, 293.66,
  369.99, 440, 587.33, 493.88, 440, 369.99, 329.63, 293.66,
];

function musicTone(freq, duration, gainValue = 0.016, delay = 0) {
  if (!audioCtx || !musicGain || !state.sound) return;
  const time = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, time);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(gainValue, time + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(gain).connect(musicGain);
  osc.start(time);
  osc.stop(time + duration + 0.04);
}

function startMusic() {
  if (!state.sound || REDUCED_MOTION || musicTimer) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  if (!musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = 1;
    musicGain.connect(ctx.destination);
  }
  musicTimer = setInterval(() => {
    if (!state.sound || !audioCtx) return;
    const note = MUSIC_NOTES[musicStep % MUSIC_NOTES.length];
    musicTone(note, 0.5, 0.014);
    if (musicStep % 4 === 0) musicTone(note / 2, 0.9, 0.02);
    if (musicStep % 8 === 6) musicTone(587.33, 0.7, 0.012, 0.1);
    musicStep += 1;
  }, 360);
}

function stopMusic() {
  clearInterval(musicTimer);
  musicTimer = null;
}

function unlockAudio() {
  ensureAudio();
  startMusic();
}

function startReelTicker() {
  if (REDUCED_MOTION) return;
  clearInterval(reelTicker);
  reelTicker = setInterval(() => {
    if (!state.sound) return;
    tone(128, 0.035, 'square', 0.006, 96);
  }, 108);
}

function stopReelTicker() {
  clearInterval(reelTicker);
  reelTicker = null;
}

function ensureAudio() {
  if (!state.sound) return null;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch (error) {
    return null;
  }
}

function tone(freq, duration, type = 'sine', gainValue = 0.04, slideTo = null, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const time = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, time + duration);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(gainValue, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function sfx(name) {
  if (!state.sound) return;
  if (name === 'spin') {
    tone(130, 0.32, 'sawtooth', 0.018, 310);
    tone(196, 0.28, 'triangle', 0.014, 420, 0.05);
    tone(520, 0.08, 'square', 0.008, 420, 0.12);
  } else if (name === 'tick') {
    tone(760, 0.045, 'triangle', 0.026, 540);
  } else if (name === 'win') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => tone(freq, 0.18, 'triangle', 0.032, null, i * 0.065));
  } else if (name === 'winBig') {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => tone(freq, 0.23, 'triangle', 0.04, null, i * 0.055));
    tone(1046.5, 0.34, 'sine', 0.024, 1568, 0.36);
  } else if (name === 'scatter') {
    [659.25, 830.6, 987.8, 1318.5].forEach((freq, i) => tone(freq, 0.28, 'sine', 0.036, null, i * 0.1));
  } else if (name === 'free') {
    [261.63, 329.63, 392, 523.25, 659.25, 783.99].forEach((freq, i) => tone(freq, 0.5, 'triangle', 0.034, null, i * 0.06));
  } else if (name === 'big') {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((freq, i) => tone(freq, 0.4, 'sawtooth', 0.024, null, i * 0.07));
    [523.25, 783.99, 1046.5].forEach((freq, i) => tone(freq, 0.8, 'sine', 0.025, null, 0.1 + i * 0.08));
  } else if (name === 'click') {
    tone(620, 0.04, 'sine', 0.018, 480);
  }
}

/* ---------- Wiring ---------- */

buildReels();
loadBalance();
measureReels();
grid = createGrid(rng);
while (findWinningLines(grid).length || grid.filter((symbol) => symbol === 'scatter').length >= 3) {
  grid = createGrid(rng);
}
renderGrid(grid);
updateMeters();
updateControls();
buildPaytable();
resizeCanvases();
window.addEventListener('resize', () => {
  resizeCanvases();
  if (el.reels.clientWidth !== layoutWidth && !state.spinning) {
    measureReels();
    renderGrid(grid);
  }
});
requestAnimationFrame(drawParticles);

el.spinButton.addEventListener('click', () => {
  unlockAudio();
  runRound();
});

el.autoButton.addEventListener('click', () => {
  unlockAudio();
  toggleAuto();
});

el.betDown.addEventListener('click', () => { sfx('click'); changeBet(-1); });
el.betUp.addEventListener('click', () => { sfx('click'); changeBet(1); });
el.topUpButton.addEventListener('click', () => { sfx('click'); topUp(); });

el.paytableButton.addEventListener('click', () => { sfx('click'); openPaytable(); });
el.paytableButtonMobile.addEventListener('click', () => { sfx('click'); openPaytable(); });
el.closePaytable.addEventListener('click', () => { sfx('click'); closePaytable(); });
el.paytableModal.addEventListener('click', (event) => {
  if (event.target === el.paytableModal) closePaytable();
});

el.soundButton.addEventListener('click', () => {
  state.sound = !state.sound;
  if (state.sound) {
    unlockAudio();
    sfx('click');
  } else {
    stopMusic();
  }
  updateControls();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closePaytable();
  if (event.key === ' ' && !event.target.closest('button') && !state.spinning) {
    event.preventDefault();
    unlockAudio();
    runRound();
  }
});

window.addEventListener('pagehide', () => saveBalance());
