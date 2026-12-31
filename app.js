import {
  COLS,
  ROWS,
  SYMBOLS,
  createGrid,
  evaluateSpin,
  findClusters,
  clusterPayMultiplier,
  mulberry32,
  randomSymbol,
} from './engine.js';

const BET_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20];
const PAY_SIZES = [5, 6, 7, 8];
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
  multiplierMedallion: document.getElementById('multiplierMedallion'),
  multiplierValue: document.getElementById('multiplierValue'),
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
  ambientCanvas: document.getElementById('ambientCanvas'),
  particleCanvas: document.getElementById('particleCanvas'),
};

const reelEls = [];
const tileEls = [];
let grid = [];
let bannerTimer = null;
let flashTimer = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatMoney(value) {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatMultiplier(value) {
  const fixed = Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2).replace(/0$/, '');
  return `×${fixed}`;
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

function buildReels() {
  for (let col = 0; col < COLS; col += 1) {
    const reel = document.createElement('div');
    reel.className = 'reel';
    reel.dataset.col = String(col);
    for (let row = 0; row < ROWS; row += 1) {
      const index = row * COLS + col;
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.dataset.index = String(index);
      tile.innerHTML = '<span class="sym" aria-hidden="true"></span>';
      reel.appendChild(tile);
      tileEls[index] = tile;
    }
    reelEls.push(reel);
    el.reels.appendChild(reel);
  }
}

function setTile(index, symbol, options = {}) {
  const tile = tileEls[index];
  if (!tile) return;
  const sym = tile.querySelector('.sym');
  const info = SYMBOLS[symbol] || SYMBOLS.leaf;
  tile.dataset.symbol = symbol;
  tile.setAttribute('aria-label', info.name);
  sym.textContent = info.glyph;
  tile.classList.remove('winning', 'clearing', 'drop', 'scatter-hit');
  if (options.drop) {
    tile.style.setProperty('--delay', `${options.delay ?? 0}ms`);
    void tile.offsetWidth;
    tile.classList.add('drop');
  }
}

function renderGrid(nextGrid, options = {}) {
  for (let i = 0; i < nextGrid.length; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    setTile(i, nextGrid[i], {
      drop: options.drop,
      delay: col * 36 + row * 42,
    });
  }
  grid = [...nextGrid];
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
  const canBet = !state.spinning;
  const canSpin = !state.spinning && state.balance >= state.bet;
  const betIndex = BET_STEPS.indexOf(state.bet);
  el.spinButton.disabled = !canSpin;
  el.betDown.disabled = !canBet || betIndex <= 0;
  el.betUp.disabled = !canBet || betIndex >= BET_STEPS.length - 1;
  el.topUpButton.hidden = state.balance >= state.bet;
  el.autoButton.classList.toggle('active', state.autoRemaining > 0);
  el.autoCount.textContent = String(state.autoRemaining > 0 ? state.autoRemaining : 10);
  el.soundButton.classList.toggle('muted', !state.sound);
  el.soundButton.setAttribute('aria-label', state.sound ? 'Mute sound' : 'Enable sound');
  el.soundButton.title = state.sound ? 'Sound on' : 'Sound off';
  if (state.spinning) {
    el.spinLabel.textContent = state.inFreeSpins ? 'Free spin' : 'Spinning';
  } else {
    el.spinLabel.textContent = 'Spin';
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

function setMedallion(multiplier, visible) {
  el.multiplierValue.textContent = formatMultiplier(multiplier);
  el.multiplierMedallion.classList.toggle('show', visible);
}

function addWin(amount) {
  state.roundWin += amount;
  updateMeters({ tick: true });
}

function markClusters(clusters) {
  for (const tile of tileEls) tile.classList.remove('winning');
  const seen = new Set();
  for (const cluster of clusters) {
    for (const cell of cluster.cells) {
      if (seen.has(cell)) continue;
      seen.add(cell);
      tileEls[cell].classList.add('winning');
    }
  }
}

async function clearClusters(clusters) {
  const seen = new Set();
  for (const cluster of clusters) {
    for (const cell of cluster.cells) {
      if (seen.has(cell)) continue;
      seen.add(cell);
      const tile = tileEls[cell];
      tile.classList.add('clearing');
      burstFromTile(cell, SYMBOLS[cluster.symbol].tier === 'high'
        ? ['#ffe7a4', '#f0b74e', '#fff7df']
        : ['#7ff1c2', '#e9d28c', '#b79cff']);
    }
  }
  sfx('cascade');
  await sleep(REDUCED_MOTION ? 50 : 430);
}

async function animateSpin(targetGrid) {
  const intervals = [];
  const stops = [560, 690, 810, 940, 1070];

  reelEls.forEach((reel, col) => {
    reel.classList.add('spinning');
    void reel.offsetWidth;
    const interval = setInterval(() => {
      for (let row = 0; row < ROWS; row += 1) {
        const index = row * COLS + col;
        const tile = tileEls[index];
        const sym = tile.querySelector('.sym');
        const symbol = randomSymbol(rng);
        tile.dataset.symbol = symbol;
        sym.textContent = SYMBOLS[symbol].glyph;
      }
    }, 55 + col * 4);
    intervals[col] = interval;
  });

  sfx('spin');
  setStatus(state.inFreeSpins ? 'Free spin...' : 'The reels are running...');

  await Promise.all(reelEls.map(async (reel, col) => {
    await sleep(REDUCED_MOTION ? 80 : stops[col]);
    clearInterval(intervals[col]);
    reel.classList.remove('spinning');
    for (let row = 0; row < ROWS; row += 1) {
      setTile(row * COLS + col, targetGrid[row * COLS + col]);
    }
    reel.classList.add('landing');
    sfx('tick');
    setTimeout(() => reel.classList.remove('landing'), 380);
  }));

  await sleep(REDUCED_MOTION ? 30 : 150);
}

async function spinRound(options = {}) {
  const free = Boolean(options.free);
  if (!free) {
    state.balance -= state.bet;
    saveBalance();
  }
  state.roundWin = 0;
  updateMeters();
  el.winBanner.classList.remove('show');
  setMedallion(free ? 2 : 1, false);
  updateControls();

  const baseGrid = createGrid(rng);
  const result = evaluateSpin(baseGrid, state.bet, {
    rng,
    startMultiplier: free ? 2 : 1,
  });

  await animateSpin(baseGrid);
  renderGrid(baseGrid);

  let totalWin = 0;
  const scatterCells = [];
  baseGrid.forEach((symbol, index) => {
    if (symbol === 'scatter') scatterCells.push(index);
  });
  if (result.scatterCount >= 3) {
    for (const index of scatterCells) tileEls[index].classList.add('scatter-hit');
    showBanner(`${result.scatterCount} moons · MOON BONUS`, 1800);
    sfx('scatter');
    setStatus(`${result.scatterCount} moons! the moon bonus is stirring.`);
    await sleep(REDUCED_MOTION ? 100 : 700);
  }

  for (let stepIndex = 0; stepIndex < result.steps.length; stepIndex += 1) {
    const step = result.steps[stepIndex];
    if (stepIndex > 0) {
      renderGrid(step.grid, { drop: true });
      await sleep(REDUCED_MOTION ? 40 : 420);
    }
    markClusters(step.clusters);
    setMedallion(step.multiplier, true);
    showFrameFlash(step.multiplier > 1 ? `×${step.multiplier} TUMBLE` : 'CLUSTER!', 900);
    addWin(step.pay);
    totalWin += step.pay;

    const summary = step.clusters.length === 1
      ? `${SYMBOLS[step.clusters[0].symbol].name} ×${step.clusters[0].size}`
      : `${step.clusters.length} clusters`;
    showBanner(`${summary} · ${formatMoney(step.pay)}`, 1500);
    setStatus(`Cascade ${stepIndex + 1}: ${summary} pays ${formatMoney(step.pay)} at ×${step.multiplier}.`);
    sfx(step.clusters.some((cluster) => SYMBOLS[cluster.symbol].tier === 'high') ? 'winBig' : 'win');

    await sleep(REDUCED_MOTION ? 80 : 760);
    await clearClusters(step.clusters);
  }

  if (result.steps.length > 0) {
    renderGrid(result.finalGrid, { drop: true });
    await sleep(REDUCED_MOTION ? 40 : 420);
  } else {
    renderGrid(result.finalGrid);
  }

  if (result.scatterCount >= 3) {
    for (const index of scatterCells) {
      if (result.finalGrid[index] === 'scatter') tileEls[index].classList.add('scatter-hit');
    }
    if (result.scatterPay > 0) {
      addWin(result.scatterPay);
      totalWin += result.scatterPay;
      showBanner(`MOON BONUS · ${formatMoney(result.scatterPay)}`, 1800);
      setStatus(`Moon scatter pays ${formatMoney(result.scatterPay)}.`);
      await sleep(REDUCED_MOTION ? 100 : 650);
    }
  }

  state.balance += totalWin;
  saveBalance();
  updateMeters();
  setMedallion(1, false);

  if (totalWin > 0) {
    showBanner(`WIN ${formatMoney(totalWin)}`, 2200);
    if (totalWin >= state.bet * 12) {
      sfx('big');
      confetti();
      setStatus(`Big win! ${formatMoney(totalWin)} from the forest.`);
    } else {
      setStatus(`Win ${formatMoney(totalWin)}. The forest approves.`);
    }
  } else if (result.scatterCount < 3) {
    setStatus('No cluster this time. Give the forest another spin.');
  }

  updateControls();
  return { freeSpins: result.freeSpins, totalWin, scatterCount: result.scatterCount };
}

async function showFlash(kicker, title, sub, duration = 1500) {
  el.flashKicker.textContent = kicker;
  el.flashTitle.textContent = title;
  el.flashSub.textContent = sub;
  el.flashModal.hidden = false;
  await sleep(REDUCED_MOTION ? 250 : duration);
  el.flashModal.hidden = true;
}

async function runRound() {
  if (state.spinning) return;
  if (state.balance < state.bet) {
    el.topUpButton.hidden = false;
    setStatus('Balance is low. Top up to keep playing.');
    updateControls();
    return;
  }

  state.spinning = true;
  updateControls();
  let freeSpinsEarned = 0;

  try {
    const base = await spinRound({ free: false });
    freeSpinsEarned = base.freeSpins;

    if (freeSpinsEarned > 0) {
      state.inFreeSpins = true;
      state.freeSpinsRemaining = freeSpinsEarned;
      updateFreeStrip();
      updateControls();
      sfx('free');
      await showFlash('The moon is full', 'FREE SPINS', `${freeSpinsEarned} spins · wins start at ×2`, 1600);

      while (state.freeSpinsRemaining > 0) {
        state.freeSpinsRemaining -= 1;
        updateFreeStrip();
        updateControls();
        const result = await spinRound({ free: true });
        if (result.freeSpins > 0) {
          state.freeSpinsRemaining += result.freeSpins;
          updateFreeStrip();
          await showFlash('Moons again', `+${result.freeSpins} SPINS`, 'The moon bonus extends', 1300);
        }
        await sleep(REDUCED_MOTION ? 100 : 350);
      }

      state.inFreeSpins = false;
      updateFreeStrip();
      updateControls();
      await showFlash('Season of emeralds', 'BONUS COMPLETE', 'Back to the forest', 1200);
    }
  } catch (error) {
    console.error('Spin failed:', error);
    setStatus('Something interrupted that spin. Try again.');
  } finally {
    state.spinning = false;
    updateControls();
    scheduleAuto();
  }
}

function scheduleAuto() {
  if (state.autoRemaining <= 0 || state.spinning) return;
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
  }, 700);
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
  head.innerHTML = '<span></span><span>Cluster</span><span>5</span><span>6</span><span>7</span><span>8+</span>';
  el.payGrid.appendChild(head);

  for (const key of order) {
    const symbol = SYMBOLS[key];
    const row = document.createElement('div');
    row.className = 'pay-row';
    const cells = PAY_SIZES.map((size) => {
      const value = clusterPayMultiplier(key, size);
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

function confetti() {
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

function burstFromTile(index, palette) {
  const tile = tileEls[index];
  if (!tile) return;
  const rect = tile.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const count = REDUCED_MOTION ? 0 : 16;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 70 + Math.random() * 180;
    spawnParticle(
      cx,
      cy,
      palette[i % palette.length],
      Math.cos(angle) * speed,
      Math.sin(angle) * speed - 60,
      2 + Math.random() * 4,
      480 + Math.random() * 440,
      260,
    );
  }
}

let lastFrame = performance.now();
function drawParticles(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  ambientCtx.clearRect(0, 0, viewW, viewH);
  if (!REDUCED_MOTION) {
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
  } else if (name === 'cascade') {
    tone(320, 0.22, 'sine', 0.026, 820);
    tone(180, 0.2, 'triangle', 0.016, 520, 0.02);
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
grid = createGrid(rng);
while (findClusters(grid).length) grid = createGrid(rng);
renderGrid(grid);
updateMeters();
updateControls();
buildPaytable();
resizeCanvases();
window.addEventListener('resize', resizeCanvases);
requestAnimationFrame(drawParticles);

el.spinButton.addEventListener('click', () => {
  ensureAudio();
  runRound();
});

el.autoButton.addEventListener('click', () => {
  ensureAudio();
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
  updateControls();
  if (state.sound) sfx('click');
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closePaytable();
  if (event.key === ' ' && !event.target.closest('button') && !state.spinning) {
    event.preventDefault();
    runRound();
  }
});

window.addEventListener('pagehide', () => saveBalance());
