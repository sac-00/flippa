import { W, H, COLORS, buildTable } from './table.js';
import { createBall, stepBall, updateFlipper, PHYS_DT } from './physics.js';
import { AudioEngine } from './audio.js';

if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rad = Math.min(typeof r === 'number' ? r : 0, w / 2, h / 2);
    this.moveTo(x + rad, y);
    this.arcTo(x + w, y, x + w, y + h, rad);
    this.arcTo(x + w, y + h, x, y + h, rad);
    this.arcTo(x, y + h, x, y, rad);
    this.arcTo(x, y, x + w, y, rad);
    this.closePath();
    return this;
  };
}

const RENDER_SCALE = 0.6;
const LIGHT_ANGLE = -2.3;

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
const audio = new AudioEngine();

const ui = {
  score: document.getElementById('hud-score'),
  high: document.getElementById('hud-high'),
  balls: document.getElementById('hud-balls'),
  level: document.getElementById('hud-level'),
  save: document.getElementById('hud-save'),
  bonusFill: document.getElementById('bonus-fill'),
  bonusLabel: document.getElementById('bonus-label'),
  title: document.getElementById('overlay-title'),
  titleHigh: document.getElementById('title-high'),
  gameover: document.getElementById('overlay-gameover'),
  finalScore: document.getElementById('final-score'),
  finalHigh: document.getElementById('final-high'),
  newHigh: document.getElementById('new-high'),
  pause: document.getElementById('overlay-pause'),
  btnLeft: document.getElementById('btn-left'),
  btnRight: document.getElementById('btn-right'),
  plunger: document.getElementById('plunger'),
  plungerFill: document.getElementById('plunger-fill'),
  mute: document.getElementById('btn-mute'),
  pauseBtn: document.getElementById('btn-pause'),
};

function loadHigh() {
  try {
    return parseInt(localStorage.getItem('flippa-high') || '0', 10) || 0;
  } catch (e) {
    return 0;
  }
}

function saveHigh(v) {
  try {
    localStorage.setItem('flippa-high', String(v));
  } catch (e) {}
}

const G = {
  state: 'title',
  paused: false,
  time: 0,
  score: 0,
  high: loadHigh(),
  balls: 5,
  level: 1,
  elapsed: 0,
  nextBonus: 20000,
  bonusCount: 0,
  ballSaveUntil: 0,
  plungerCharge: 0,
  shake: 0,
  flash: 0,
  stuckTime: 0,
  stuckCount: 0,
  particles: [],
  popups: [],
  banner: null,
  bankResets: [],
};

let table = buildTable();
let ball = null;
let plungerDragCharge = 0;
const input = { left: false, right: false, plunger: false };

const view = { px: 1, cw: 0, ch: 0, scale: 1, ox: 0, oy: 0 };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  view.px = dpr * RENDER_SCALE;
  canvas.width = Math.round(cw * view.px);
  canvas.height = Math.round(ch * view.px);
  view.cw = cw;
  view.ch = ch;
  const short = ch < 540;
  const vReserve = short ? 8 : 168;
  const topPad = short ? 4 : 48;
  view.scale = Math.min((cw - 64) / W, (ch - vReserve) / H);
  view.ox = (cw - 64 - W * view.scale) / 2;
  view.oy = topPad + (ch - vReserve - H * view.scale) / 2;
}
window.addEventListener('resize', resize);

function mulberry(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(rgb, f) {
  return (
    'rgb(' +
    Math.min(255, (rgb[0] * f) | 0) + ',' +
    Math.min(255, (rgb[1] * f) | 0) + ',' +
    Math.min(255, (rgb[2] * f) | 0) + ')'
  );
}

function makePlanet(seed, baseHex, n) {
  const rnd = mulberry(seed);
  const base = hexToRgb(baseHex);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = 0.9 + rnd() * 0.18;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const facets = [];
  for (let i = 0; i < n; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const mid = Math.atan2((p1[1] + p2[1]) / 2, (p1[0] + p2[0]) / 2);
    const light = Math.max(0, Math.cos(mid - LIGHT_ANGLE));
    facets.push({ p: [[0, 0], p1, p2], c: rgbStr(base, 0.22 + 0.78 * light) });
  }
  return facets;
}

const planetMain = makePlanet(11, '#3a6ea8', 15);
const planetMoon = makePlanet(23, '#6b7a8d', 11);

const stars = Array.from({ length: 90 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: Math.random() * 1.4 + 0.5,
  p: Math.random() * Math.PI * 2,
}));

const bigStars = Array.from({ length: 14 }, () => ({
  x: Math.random(),
  y: Math.random(),
  p: Math.random() * Math.PI * 2,
}));

const nebulas = [
  { p: [[-0.1, 0.05], [0.35, 0.02], [0.22, 0.42], [-0.05, 0.5]], c: '#12304a', a: 0.35 },
  { p: [[0.72, 0.55], [1.1, 0.48], [1.05, 0.95], [0.78, 0.92]], c: '#0e3a34', a: 0.3 },
  { p: [[0.38, 0.85], [0.7, 0.8], [0.62, 1.05], [0.34, 1.0]], c: '#1a2a4a', a: 0.3 },
];

const deckFacets = [];
{
  const rnd = mulberry(42);
  const shades = ['#0c1826', '#0a1420', '#0e1c2c', '#091220', '#0d1a29'];
  for (let gy = -64; gy < H + 64; gy += 64) {
    for (let gx = -64; gx < W + 64; gx += 64) {
      const j = () => (rnd() - 0.5) * 20;
      const p = [
        [gx + j(), gy + j()],
        [gx + 64 + j(), gy + j()],
        [gx + 64 + j(), gy + 64 + j()],
        [gx + j(), gy + 64 + j()],
      ];
      deckFacets.push({ p: [p[0], p[1], p[2]], c: shades[Math.floor(rnd() * shades.length)] });
      deckFacets.push({ p: [p[0], p[2], p[3]], c: shades[Math.floor(rnd() * shades.length)] });
    }
  }
}

const conduits = [
  [[40, 240], [40, 300], [90, 300], [90, 380]],
  [[460, 260], [460, 320], [410, 320], [410, 400]],
  [[120, 600], [120, 560], [180, 560]],
  [[330, 600], [330, 560], [380, 560], [380, 620]],
];

const ditherPattern = (() => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const x = c.getContext('2d');
  const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      x.fillStyle = 'rgba(0,0,0,' + (bayer[j][i] / 16) * 0.16 + ')';
      x.fillRect(i, j, 1, 1);
    }
  }
  return g.createPattern(c, 'repeat');
})();

function vibrate(ms) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function setText(el, v) {
  const s = String(v);
  if (el._v !== s) {
    el._v = s;
    el.textContent = s;
  }
}

function banner(text, color, sub) {
  G.banner = { text, color, sub, start: G.time };
}

function spawnParticles(x, y, n, color, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    G.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 40,
      g: 500,
      life: 0.4 + Math.random() * 0.5,
      max: 0.9,
      size: 2 + Math.random() * 3,
      color,
    });
  }
  if (G.particles.length > 420) G.particles.splice(0, G.particles.length - 420);
}

function fireworks() {
  const palette = [COLORS.amber, COLORS.teal, COLORS.ice, COLORS.orange, COLORS.red, COLORS.green];
  for (let k = 0; k < 5; k++) {
    const x = 80 + Math.random() * 340;
    const y = 140 + Math.random() * 360;
    const color = palette[Math.floor(Math.random() * palette.length)];
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 120 + Math.random() * 260;
      G.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 320,
        life: 0.7 + Math.random() * 0.7,
        max: 1.4,
        size: 2 + Math.random() * 3,
        color,
      });
    }
  }
}

function popup(text, x, y, color) {
  G.popups.push({ text, x, y, life: 0.9, max: 0.9, color });
  if (G.popups.length > 30) G.popups.shift();
}

function addScore(base, x, y, color) {
  const pts = base * G.level;
  G.score += pts;
  if (x !== undefined) popup('+' + pts, x, y, color || COLORS.white);
  while (G.score >= G.nextBonus) awardMultiBall();
  return pts;
}

function awardMultiBall() {
  G.balls *= 2;
  G.bonusCount += 1;
  G.nextBonus += 20000 + 10000 * G.bonusCount;
  banner('BILLES x2 !', COLORS.amber, 'IL VOUS RESTE ' + G.balls + ' BILLES');
  audio.extraBall();
  G.flash = Math.max(G.flash, 0.8);
  G.shake = Math.max(G.shake, 0.6);
  fireworks();
  vibrate([40, 60, 40]);
}

function hitTarget(t, x, y) {
  const bank = table.targets[t.bank];
  if (!t.lit) {
    t.lit = true;
    addScore(500, x, y - 18, t.color);
    audio.target();
    spawnParticles(x, y, 18, t.color, 240);
    G.flash = Math.max(G.flash, 0.22);
    vibrate(20);
    if (bank.every((b) => b.lit)) {
      addScore(5000, W / 2, 300, COLORS.amber);
      banner(t.bank === 'orb' ? 'JACKPOT ORB' : 'JACKPOT TER', COLORS.amber, '+5000 x NIVEAU ' + G.level);
      audio.jackpot();
      fireworks();
      G.flash = Math.max(G.flash, 0.9);
      G.shake = Math.max(G.shake, 0.7);
      vibrate([60, 40, 60, 40, 80]);
      G.bankResets.push({ bank, at: G.time + 2.5 });
    }
  } else {
    addScore(50, x, y - 14, COLORS.white);
    audio.wall(200);
  }
}

function handleEvents(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'bumper':
        addScore(100, ev.x, ev.y - 16, ev.obj.color);
        audio.bumper();
        spawnParticles(ev.x, ev.y, 14, ev.obj.color, 230);
        G.shake = Math.max(G.shake, 0.18);
        vibrate(12);
        break;
      case 'sling':
        addScore(50, ev.x, ev.y - 12, COLORS.red);
        audio.sling();
        spawnParticles(ev.x, ev.y, 8, COLORS.red, 190);
        if (ev.obj.sling) ev.obj.sling.flash = 1;
        G.shake = Math.max(G.shake, 0.12);
        break;
      case 'target':
        hitTarget(ev.obj, ev.x, ev.y);
        break;
      case 'spinner':
        table.spinner.angle += 1.4;
        addScore(100, ev.x, ev.y - 14, COLORS.amber);
        audio.spinner();
        spawnParticles(ev.x, ev.y, 6, COLORS.amber, 150);
        break;
      case 'wall':
        if (ev.speed > 350) audio.wall(ev.speed);
        break;
      case 'flipper':
        spawnParticles(ev.x, ev.y, 5, COLORS.amber, 130);
        break;
    }
  }
}

function respawnBall() {
  ball = createBall(table.spawn.x, table.spawn.y);
  G.state = 'ready';
  G.plungerCharge = 0;
  plungerDragCharge = 0;
  G.stuckTime = 0;
  G.stuckCount = 0;
}

function drainBall() {
  audio.drain();
  spawnParticles(ball.x, 862, 26, COLORS.red, 270);
  G.shake = Math.max(G.shake, 0.5);
  vibrate(80);
  if (G.time < G.ballSaveUntil) {
    banner('BILLE SAUVÉE', COLORS.green);
    audio.save();
    respawnBall();
    return;
  }
  G.balls -= 1;
  if (G.balls <= 0) {
    gameOver();
  } else {
    banner('BILLE PERDUE', COLORS.red, G.balls + ' RESTANTE' + (G.balls > 1 ? 'S' : ''));
    respawnBall();
  }
}

function checkDrain() {
  if (!ball) return;
  if (ball.y > table.drainY && ball.x < 424) {
    drainBall();
  } else if (ball.x < -30 || ball.x > 530 || ball.y < -150 || ball.y > 1000) {
    respawnBall();
  }
}

function recatch() {
  if (G.state !== 'play' || !ball) return;
  if (ball.x > 428 && ball.y > 795 && Math.hypot(ball.vx, ball.vy) < 90) {
    ball.x = table.spawn.x;
    ball.y = table.spawn.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.trail.length = 0;
    G.state = 'ready';
    G.plungerCharge = 0;
    plungerDragCharge = 0;
  }
}

function antiStuck(dt) {
  if (!ball || G.state !== 'play') return;
  const sp = Math.hypot(ball.vx, ball.vy);
  const inLane = ball.x > 424;
  if (!inLane && sp < 25) {
    G.stuckTime += dt;
    if (G.stuckTime > 5) {
      G.stuckTime = 0;
      G.stuckCount += 1;
      if (G.stuckCount >= 3) {
        banner('BILLE RELANCÉE', COLORS.ice);
        respawnBall();
      } else {
        ball.vx += (Math.random() - 0.5) * 360;
        ball.vy -= 260;
      }
    }
  } else {
    G.stuckTime = 0;
    if (sp > 60) G.stuckCount = 0;
  }
}

function doLaunch() {
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  G.plungerCharge = 0;
  plungerDragCharge = 0;
  if (!ball || G.state !== 'ready' || charge < 0.04) return;
  ball.vy = -(820 + 620 * charge);
  ball.vx = (Math.random() - 0.5) * 24;
  G.state = 'play';
  G.ballSaveUntil = G.time + 8;
  audio.launch(charge);
  G.shake = Math.max(G.shake, 0.2 + charge * 0.3);
  spawnParticles(ball.x, ball.y + 12, 10, COLORS.ice, 140);
}

function startGame() {
  table = buildTable();
  G.score = 0;
  G.balls = 5;
  G.level = 1;
  G.elapsed = 0;
  G.nextBonus = 20000;
  G.bonusCount = 0;
  G.particles = [];
  G.popups = [];
  G.banner = null;
  G.bankResets = [];
  G.shake = 0;
  G.flash = 0;
  G.paused = false;
  input.left = false;
  input.right = false;
  input.plunger = false;
  respawnBall();
  ui.title.classList.add('hidden');
  ui.gameover.classList.add('hidden');
  ui.pause.classList.add('hidden');
  audio.unlock();
  audio.start();
}

function gameOver() {
  G.state = 'gameover';
  ball = null;
  const isHigh = G.score > G.high;
  if (isHigh) {
    G.high = G.score;
    saveHigh(G.high);
  }
  setText(ui.finalScore, G.score);
  setText(ui.finalHigh, G.high);
  setText(ui.titleHigh, G.high);
  ui.newHigh.classList.toggle('hidden', !isHigh);
  ui.gameover.classList.remove('hidden');
  audio.gameover();
  vibrate([120, 60, 120]);
}

function togglePause() {
  if (G.state !== 'play' && G.state !== 'ready') return;
  G.paused = !G.paused;
  ui.pause.classList.toggle('hidden', !G.paused);
  if (G.paused) {
    input.left = false;
    input.right = false;
    input.plunger = false;
  }
}

function toggleMute() {
  audio.unlock();
  audio.setMuted(!audio.muted);
  ui.mute.classList.toggle('off', audio.muted);
  ui.mute.textContent = audio.muted ? '✕' : '♪';
}

function setLeft(v) {
  if (v && !input.left && (G.state === 'play' || G.state === 'ready') && !G.paused) audio.flip();
  input.left = v;
  ui.btnLeft.classList.toggle('active', v);
}

function setRight(v) {
  if (v && !input.right && (G.state === 'play' || G.state === 'ready') && !G.paused) audio.flip();
  input.right = v;
  ui.btnRight.classList.toggle('active', v);
}

function bindHold(el, onDown, onUp) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) {}
    onDown();
  });
  el.addEventListener('pointerup', (e) => {
    e.preventDefault();
    onUp();
  });
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

bindHold(ui.btnLeft, () => setLeft(true), () => setLeft(false));
bindHold(ui.btnRight, () => setRight(true), () => setRight(false));

let plungerPointer = null;
let plungerStartY = 0;
ui.plunger.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (G.state === 'title' || G.state === 'gameover') {
    startGame();
    return;
  }
  plungerPointer = e.pointerId;
  plungerStartY = e.clientY;
  try {
    ui.plunger.setPointerCapture(e.pointerId);
  } catch (err) {}
  input.plunger = true;
  plungerDragCharge = 0;
});
ui.plunger.addEventListener('pointermove', (e) => {
  if (e.pointerId !== plungerPointer) return;
  plungerDragCharge = Math.max(0, Math.min(1, (e.clientY - plungerStartY) / 140));
});
function releasePlunger(e) {
  if (e.pointerId !== plungerPointer) return;
  plungerPointer = null;
  input.plunger = false;
  if (G.state === 'ready' && !G.paused) doLaunch();
}
ui.plunger.addEventListener('pointerup', releasePlunger);
ui.plunger.addEventListener('pointercancel', releasePlunger);
ui.plunger.addEventListener('contextmenu', (e) => e.preventDefault());

ui.title.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  startGame();
});
ui.gameover.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  startGame();
});
ui.pause.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  togglePause();
});
ui.mute.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  toggleMute();
});
ui.pauseBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  togglePause();
});

const keyLeft = ['ArrowLeft', 'KeyA', 'KeyQ', 'KeyZ'];
const keyRight = ['ArrowRight', 'KeyL', 'KeyM'];
window.addEventListener('keydown', (e) => {
  if (keyLeft.includes(e.code) || keyRight.includes(e.code) || e.code === 'Space') e.preventDefault();
  audio.unlock();
  if (e.repeat) return;
  if (keyLeft.includes(e.code)) setLeft(true);
  else if (keyRight.includes(e.code)) setRight(true);
  else if (e.code === 'Space') {
    if (G.state === 'title' || G.state === 'gameover') startGame();
    else if (!G.paused) input.plunger = true;
  } else if (e.code === 'Enter') {
    if (G.state === 'title' || G.state === 'gameover') startGame();
    else togglePause();
  } else if (e.code === 'KeyP') {
    togglePause();
  } else if (e.code === 'KeyS') {
    toggleMute();
  }
});
window.addEventListener('keyup', (e) => {
  if (keyLeft.includes(e.code)) setLeft(false);
  else if (keyRight.includes(e.code)) setRight(false);
  else if (e.code === 'Space') {
    input.plunger = false;
    if (G.state === 'ready' && !G.paused) doLaunch();
  }
});
window.addEventListener('blur', () => {
  setLeft(false);
  setRight(false);
  input.plunger = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (G.state === 'play' || G.state === 'ready') && !G.paused) togglePause();
});
document.addEventListener('pointerdown', () => audio.unlock(), { once: true });

function update(dt) {
  G.time += dt;
  G.shake *= Math.exp(-dt * 4);
  G.flash *= Math.exp(-dt * 3.5);
  for (const s of table.segments) if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 4);
  for (const c of table.circles) if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 4);
  for (const s of table.slings) if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 4);
  table.spinner.angle *= Math.exp(-dt * 1.8);

  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) G.particles.splice(i, 1);
  }
  for (let i = G.popups.length - 1; i >= 0; i--) {
    const p = G.popups[i];
    p.y -= 34 * dt;
    p.life -= dt;
    if (p.life <= 0) G.popups.splice(i, 1);
  }
  for (let i = G.bankResets.length - 1; i >= 0; i--) {
    if (G.time >= G.bankResets[i].at) {
      for (const t of G.bankResets[i].bank) t.lit = false;
      G.bankResets.splice(i, 1);
    }
  }

  updateFlipper(table.flippers[0], dt, input.left && !G.paused);
  updateFlipper(table.flippers[1], dt, input.right && !G.paused);

  if (G.state !== 'play' && G.state !== 'ready') return;
  if (G.paused) return;

  G.elapsed += dt;
  const newLevel = Math.min(10, 1 + Math.floor(G.score / 15000) + Math.floor(G.elapsed / 45));
  if (newLevel > G.level) {
    G.level = newLevel;
    banner('NIVEAU ' + newLevel, COLORS.orange, 'ÇA ACCÉLÈRE !');
    audio.levelup();
  }

  if (G.state === 'ready' && input.plunger) {
    G.plungerCharge = Math.min(1, G.plungerCharge + dt * 0.85);
  }

  if (ball) {
    const world = {
      gravity: 900 * (1 + 0.05 * (G.level - 1)),
      speedCap: 1500 + 60 * (G.level - 1),
      kickScale: 1 + 0.06 * (G.level - 1),
      segments: table.segments,
      circles: table.circles,
      flippers: table.flippers,
      now: G.time,
    };
    const steps = Math.max(1, Math.ceil(dt / PHYS_DT));
    const h = dt / steps;
    const events = [];
    for (let i = 0; i < steps; i++) stepBall(ball, h, world, events);
    handleEvents(events);
    ball.rot += Math.hypot(ball.vx, ball.vy) * dt * 0.04;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
    checkDrain();
    if (ball) {
      recatch();
      antiStuck(dt);
    }
  }
}

function polyPath(pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}

function chamferPath(x, y, w, h, c) {
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w - c, y);
  g.lineTo(x + w, y + c);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x + c, y + h);
  g.lineTo(x, y + h - c);
  g.lineTo(x, y + c);
  g.closePath();
}

function beamLine(x1, y1, x2, y2, width, color, highlight) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = COLORS.ink;
  g.lineWidth = width + 4;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  if (highlight) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ox = (-dy / len) * width * 0.22;
    const oy = (dx / len) * width * 0.22;
    g.strokeStyle = highlight;
    g.lineWidth = Math.max(1, width * 0.26);
    g.beginPath();
    g.moveTo(x1 + ox, y1 + oy);
    g.lineTo(x2 + ox, y2 + oy);
    g.stroke();
  }
  g.restore();
}

function drawPlanet(facets, fx, fy, fr) {
  const cx = fx * view.cw;
  const cy = fy * view.ch;
  const R = Math.min(view.cw, view.ch) * fr;
  g.save();
  g.translate(cx, cy);
  g.scale(R, R);
  for (const f of facets) {
    g.fillStyle = f.c;
    polyPath(f.p);
    g.fill();
  }
  g.strokeStyle = 'rgba(5,8,15,0.85)';
  g.lineWidth = 0.035;
  g.beginPath();
  g.arc(0, 0, 1, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function drawRing(cx, cy, R) {
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.35);
  g.scale(1, 0.32);
  g.beginPath();
  g.arc(0, 0, R * 1.75, 0, Math.PI * 2);
  g.arc(0, 0, R * 1.38, 0, Math.PI * 2, true);
  g.fillStyle = 'rgba(255,179,71,0.32)';
  g.fill('evenodd');
  g.strokeStyle = 'rgba(255,140,26,0.5)';
  g.lineWidth = R * 0.02;
  g.beginPath();
  g.arc(0, 0, R * 1.75, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function drawStation() {
  const S = Math.min(view.cw, view.ch) * 0.15;
  const cx = view.cw * 0.13;
  const cy = view.ch * 0.32;
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.12 + Math.sin(G.time * 0.15) * 0.04);
  g.scale(S, S);
  g.lineWidth = 0.02;
  g.fillStyle = '#101d2c';
  g.strokeStyle = COLORS.steel;
  g.fillRect(-0.08, -0.55, 0.16, 1.1);
  g.strokeRect(-0.08, -0.55, 0.16, 1.1);
  g.fillStyle = '#0e2036';
  g.fillRect(-0.95, -0.22, 0.75, 0.44);
  g.strokeRect(-0.95, -0.22, 0.75, 0.44);
  g.fillRect(0.2, -0.22, 0.75, 0.44);
  g.strokeRect(0.2, -0.22, 0.75, 0.44);
  g.strokeStyle = 'rgba(74,107,133,0.5)';
  g.lineWidth = 0.008;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(-0.95 + i * 0.1875, -0.22);
    g.lineTo(-0.95 + i * 0.1875, 0.22);
    g.stroke();
    g.beginPath();
    g.moveTo(0.2 + i * 0.1875, -0.22);
    g.lineTo(0.2 + i * 0.1875, 0.22);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(-0.95, 0);
  g.lineTo(-0.2, 0);
  g.stroke();
  g.beginPath();
  g.moveTo(0.2, 0);
  g.lineTo(0.95, 0);
  g.stroke();
  g.fillStyle = '#1b2a3a';
  g.strokeStyle = COLORS.steelLight;
  g.lineWidth = 0.02;
  g.beginPath();
  g.moveTo(-0.14, 0.55);
  g.lineTo(0.14, 0.55);
  g.lineTo(0.08, 0.75);
  g.lineTo(-0.08, 0.75);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,59,59,' + (0.35 + 0.65 * Math.abs(Math.sin(G.time * 3))) + ')';
  g.fillRect(-0.03, -0.64, 0.06, 0.06);
  g.fillStyle = 'rgba(255,179,71,' + (0.35 + 0.65 * Math.abs(Math.sin(G.time * 3 + 2))) + ')';
  g.fillRect(-0.03, 0.8, 0.06, 0.06);
  g.restore();
}

function drawBackground() {
  const { cw, ch } = view;
  g.fillStyle = COLORS.space;
  g.fillRect(0, 0, cw, ch);

  for (const n of nebulas) {
    g.save();
    g.globalAlpha = n.a;
    g.fillStyle = n.c;
    polyPath(n.p.map((p) => [p[0] * cw, p[1] * ch]));
    g.fill();
    g.restore();
  }

  for (const s of stars) {
    g.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(G.time * 1.4 + s.p));
    g.fillStyle = '#cfe8ff';
    g.fillRect(s.x * cw, s.y * ch, s.r, s.r);
  }
  for (const s of bigStars) {
    const a = 0.3 + 0.6 * Math.abs(Math.sin(G.time * 1.1 + s.p));
    g.globalAlpha = a;
    g.fillStyle = '#ffffff';
    const x = s.x * cw;
    const y = s.y * ch;
    g.fillRect(x - 2, y, 5, 1);
    g.fillRect(x, y - 2, 1, 5);
  }
  g.globalAlpha = 1;

  drawPlanet(planetMoon, 0.12, 0.78, 0.12);

  const px = 0.82 * cw;
  const py = 0.24 * ch;
  const pr = Math.min(cw, ch) * 0.3;
  drawRing(px, py, pr);
  drawPlanet(planetMain, 0.82, 0.24, 0.3);
  g.save();
  g.beginPath();
  g.rect(px - pr * 2, py, pr * 4, pr * 2);
  g.clip();
  drawRing(px, py, pr);
  g.restore();

  drawStation();
}

function drawTable() {
  g.save();
  chamferPath(6, 6, W - 12, H - 12, 26);
  g.fillStyle = 'rgba(10,20,32,0.88)';
  g.fill();
  g.save();
  g.clip();
  g.globalAlpha = 0.75;
  for (const f of deckFacets) {
    g.fillStyle = f.c;
    polyPath(f.p);
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(74,107,133,0.14)';
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 128) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  for (let y = 0; y <= H; y += 128) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.fillStyle = 'rgba(127,168,201,0.3)';
  for (let x = 0; x <= W; x += 128) {
    for (let y = 0; y <= H; y += 128) {
      g.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
  g.restore();
  g.strokeStyle = COLORS.steelLight;
  g.lineWidth = 3;
  chamferPath(6, 6, W - 12, H - 12, 26);
  g.stroke();
  g.strokeStyle = 'rgba(255,179,71,0.5)';
  g.lineWidth = 1.5;
  chamferPath(16, 16, W - 32, H - 32, 20);
  g.stroke();
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 5;
  const corners = [
    [6, 6, 1, 1],
    [W - 6, 6, -1, 1],
    [6, H - 6, 1, -1],
    [W - 6, H - 6, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    g.beginPath();
    g.moveTo(cx + sx * 40, cy + sy * 6);
    g.lineTo(cx + sx * 6, cy + sy * 6);
    g.lineTo(cx + sx * 6, cy + sy * 40);
    g.stroke();
  }
  g.restore();

  g.save();
  g.globalAlpha = 0.05;
  g.strokeStyle = COLORS.ice;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(W / 2, 350);
  g.lineTo(W / 2 + 62, 472);
  g.lineTo(W / 2 - 62, 472);
  g.closePath();
  g.stroke();
  g.strokeStyle = COLORS.amber;
  g.beginPath();
  g.moveTo(W / 2, 388);
  g.lineTo(W / 2 + 32, 450);
  g.lineTo(W / 2 - 32, 450);
  g.closePath();
  g.stroke();
  g.restore();

  g.save();
  g.globalAlpha = 0.2;
  g.strokeStyle = COLORS.steelLight;
  g.lineWidth = 2;
  for (const trace of conduits) {
    g.beginPath();
    g.moveTo(trace[0][0], trace[0][1]);
    for (let i = 1; i < trace.length; i++) g.lineTo(trace[i][0], trace[i][1]);
    g.stroke();
    g.fillStyle = COLORS.amber;
    g.globalAlpha = 0.3;
    for (const p of trace) g.fillRect(p[0] - 2, p[1] - 2, 4, 4);
    g.globalAlpha = 0.2;
  }
  g.restore();

  g.fillStyle = 'rgba(255,59,59,0.06)';
  g.fillRect(120, 780, 260, H - 780);
  g.fillStyle = 'rgba(255,59,59,0.12)';
  g.fillRect(120, H - 26, 260, 20);
  g.save();
  g.fillStyle = COLORS.red;
  g.globalAlpha = 0.4 + 0.3 * Math.abs(Math.sin(G.time * 5));
  for (let i = 0; i < 3; i++) {
    const y = 806 + i * 18;
    g.beginPath();
    g.moveTo(W / 2 - 9, y);
    g.lineTo(W / 2 + 9, y);
    g.lineTo(W / 2, y + 10);
    g.closePath();
    g.fill();
  }
  g.restore();

  for (const seg of table.segments) {
    switch (seg.kind) {
      case 'arch':
        beamLine(seg.ax, seg.ay, seg.bx, seg.by, 6, '#8a5a1e', COLORS.amber);
        break;
      case 'wall':
        beamLine(seg.ax, seg.ay, seg.bx, seg.by, 5, COLORS.steelDark, COLORS.steel);
        break;
      case 'guide':
        beamLine(seg.ax, seg.ay, seg.bx, seg.by, 4, '#1f6f66', COLORS.teal);
        break;
      case 'gate':
        g.save();
        g.strokeStyle = COLORS.amber;
        g.lineWidth = 3;
        g.setLineDash([8, 6]);
        g.lineDashOffset = -G.time * 24;
        g.globalAlpha = 0.9;
        g.beginPath();
        g.moveTo(seg.ax, seg.ay);
        g.lineTo(seg.bx, seg.by);
        g.stroke();
        g.restore();
        break;
    }
  }

  for (const s of table.slings) {
    const [a, b, c] = s.points;
    g.save();
    polyPath([a, b, c]);
    g.fillStyle = '#3a121c';
    g.fill();
    if (s.flash > 0) {
      g.fillStyle = 'rgba(255,59,59,' + s.flash * 0.5 + ')';
      g.fill();
    }
    g.restore();
    beamLine(a[0], a[1], b[0], b[1], 5, '#7a1f2b', COLORS.red);
    beamLine(b[0], b[1], c[0], c[1], 3, COLORS.steelDark, COLORS.steel);
    beamLine(c[0], c[1], a[0], a[1], 3, COLORS.steelDark, COLORS.steel);
  }

  for (const bankName of ['orb', 'ter']) {
    for (const t of table.targets[bankName]) {
      const cx = t.ax;
      const cy = t.ay + 18;
      const scale = 1 + t.flash * 0.15;
      g.save();
      g.translate(cx, cy);
      g.scale(scale, scale);
      chamferPath(-11, -24, 22, 48, 5);
      if (t.lit) {
        g.fillStyle = t.color;
        g.fill();
        g.fillStyle = COLORS.ink;
      } else {
        g.fillStyle = '#0e1c2c';
        g.fill();
        g.strokeStyle = COLORS.steel;
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = COLORS.steelLight;
      }
      g.font = '18px "Press Start 2P", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t.letter, 0, 1);
      if (t.flash > 0) {
        g.fillStyle = 'rgba(255,255,255,' + t.flash * 0.5 + ')';
        chamferPath(-11, -24, 22, 48, 5);
        g.fill();
      }
      g.restore();
    }
    g.save();
    g.globalAlpha = 0.8;
    g.fillStyle = bankName === 'orb' ? COLORS.teal : COLORS.amber;
    g.font = '9px "Press Start 2P", monospace';
    g.textAlign = 'center';
    g.fillText(bankName === 'orb' ? 'O-R-B' : 'T-E-R', bankName === 'orb' ? 62 : 386, 582);
    g.restore();
  }

  const sp = table.spinner;
  const spCx = (sp.ax + sp.bx) / 2;
  const spCy = (sp.ay + sp.by) / 2;
  g.save();
  g.fillStyle = COLORS.steelLight;
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 1.5;
  for (const px of [sp.ax, sp.bx]) {
    g.fillRect(px - 4, sp.ay - 4, 8, 8);
    g.strokeRect(px - 4, sp.ay - 4, 8, 8);
  }
  g.translate(spCx, spCy);
  g.rotate(sp.angle);
  g.fillStyle = COLORS.amber;
  g.fillRect(-30, -4, 60, 8);
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 1.5;
  g.strokeRect(-30, -4, 60, 8);
  g.fillStyle = COLORS.orange;
  g.fillRect(-30, -4, 6, 8);
  g.fillRect(24, -4, 6, 8);
  if (sp.flash > 0) {
    g.fillStyle = 'rgba(255,255,255,' + sp.flash * 0.5 + ')';
    g.fillRect(-30, -4, 60, 8);
  }
  g.restore();

  for (const b of table.bumpers) {
    drawBumper(b);
  }

  for (const p of table.posts) {
    g.save();
    g.translate(p.x, p.y);
    g.fillStyle = COLORS.ink;
    g.beginPath();
    g.arc(0, 0, p.r + 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = COLORS.steelLight;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * p.r;
      const y = Math.sin(a) * p.r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-p.r * 0.7, -p.r * 0.7);
    g.lineTo(p.r * 0.2, -p.r * 0.9);
    g.closePath();
    g.fill();
    g.restore();
  }

  for (const f of table.flippers) {
    drawFlipper(f);
  }

  drawPlunger();
}

function drawBumper(b) {
  const sides = 8;
  const pulse = 1 + 0.03 * Math.sin(G.time * 4 + b.phase) + b.flash * 0.1;
  const r = b.r * pulse;
  const rot = Math.PI / 8;
  const base = hexToRgb(b.color);
  g.save();
  g.translate(b.x, b.y);
  g.fillStyle = COLORS.ink;
  g.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * (r + 5);
    const y = Math.sin(a) * (r + 5);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  for (let i = 0; i < sides; i++) {
    const a1 = rot + (i / sides) * Math.PI * 2;
    const a2 = rot + ((i + 1) / sides) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    const light = Math.max(0, Math.cos(mid - LIGHT_ANGLE));
    g.fillStyle = rgbStr(base, 0.3 + 0.7 * light);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    g.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();
  g.rotate(Math.PI / 4);
  g.fillStyle = 'rgba(5,8,15,0.75)';
  g.fillRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6);
  g.fillStyle = COLORS.ice;
  g.fillRect(-r * 0.1, -r * 0.1, r * 0.2, r * 0.2);
  g.rotate(-Math.PI / 4);
  if (b.flash > 0) {
    g.fillStyle = 'rgba(255,255,255,' + b.flash * 0.55 + ')';
    g.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    g.globalAlpha = b.flash * 0.7;
    g.strokeStyle = COLORS.ice;
    g.lineWidth = 2.5;
    const rr = r + (1 - b.flash) * 26;
    g.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.stroke();
  }
  g.restore();
}

function flipperPoly(f, angle) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy;
  const ny = dx;
  const tx = f.px + dx * f.len;
  const ty = f.py + dy * f.len;
  const r0 = f.r;
  const r1 = f.r * 0.6;
  return [
    [f.px + nx * r0, f.py + ny * r0],
    [tx + nx * r1, ty + ny * r1],
    [tx - nx * r1, ty - ny * r1],
    [f.px - nx * r0, f.py - ny * r0],
  ];
}

function drawFlipper(f) {
  if (Math.abs(f.omega) > 8) {
    const pa = f.angle - f.omega * 0.03;
    g.save();
    g.globalAlpha = 0.25;
    g.fillStyle = COLORS.amber;
    polyPath(flipperPoly(f, pa));
    g.fill();
    g.restore();
  }
  const poly = flipperPoly(f, f.angle);
  g.save();
  g.fillStyle = COLORS.steelLight;
  polyPath([poly[0], poly[1], poly[2]]);
  g.fill();
  g.fillStyle = COLORS.steel;
  polyPath([poly[0], poly[2], poly[3]]);
  g.fill();
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 2;
  polyPath(poly);
  g.stroke();
  const edgeA = [poly[0], poly[1]];
  const edgeB = [poly[3], poly[2]];
  const edge = edgeA[0][1] + edgeA[1][1] < edgeB[0][1] + edgeB[1][1] ? edgeA : edgeB;
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(edge[0][0], edge[0][1]);
  g.lineTo(edge[1][0], edge[1][1]);
  g.stroke();
  g.translate(f.px, f.py);
  g.fillStyle = COLORS.steelDark;
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 6;
    const y = Math.sin(a) * 6;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawPlunger() {
  const p = table.plunger;
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  g.save();
  g.fillStyle = 'rgba(74,107,133,0.07)';
  g.fillRect(p.laneMinX, p.topY, p.laneMaxX - p.laneMinX, p.floorY - p.topY);
  if (G.state === 'ready') {
    g.globalAlpha = 0.4 + 0.3 * Math.abs(Math.sin(G.time * 5));
    g.fillStyle = COLORS.amber;
    for (let i = 0; i < 3; i++) {
      const y = 780 - i * 26 - ((G.time * 40) % 26);
      g.beginPath();
      g.moveTo(p.x - 8, y + 8);
      g.lineTo(p.x + 8, y + 8);
      g.lineTo(p.x, y);
      g.closePath();
      g.fill();
    }
  }
  g.globalAlpha = 1;
  const rodTop = 852 + charge * 34;
  g.fillStyle = '#8fa8bd';
  g.fillRect(p.x - 7, rodTop, 14, 892 - rodTop);
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 1.5;
  g.strokeRect(p.x - 7, rodTop, 14, 892 - rodTop);
  g.strokeStyle = 'rgba(5,8,15,0.3)';
  g.lineWidth = 1;
  for (let y = rodTop + 6; y < 892; y += 8) {
    g.beginPath();
    g.moveTo(p.x - 7, y);
    g.lineTo(p.x + 7, y);
    g.stroke();
  }
  g.fillStyle = COLORS.steelDark;
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 1.5;
  chamferPath(p.x - 16, 884, 32, 9, 3);
  g.fill();
  g.stroke();
  g.strokeStyle = COLORS.steel;
  g.lineWidth = 1.5;
  g.strokeRect(459, 688, 15, 166);
  for (let i = 0; i < 10; i++) {
    const y = 838 - i * 16;
    const lit = charge >= (i + 1) / 10 - 0.001;
    if (lit) {
      g.fillStyle = i < 5 ? COLORS.amber : i < 8 ? COLORS.orange : COLORS.red;
    } else {
      g.fillStyle = 'rgba(74,107,133,0.15)';
    }
    g.fillRect(462, y, 9, 12);
  }
  if (G.state === 'ready' && charge < 0.05) {
    g.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(G.time * 4));
    g.fillStyle = COLORS.amber;
    g.font = '8px "Press Start 2P", monospace';
    g.textAlign = 'center';
    g.fillText('TIRE', p.x, 672);
  }
  g.restore();
}

function drawBall() {
  if (!ball) return;
  const n = ball.trail.length;
  for (let i = 0; i < n; i++) {
    const t = ball.trail[i];
    g.globalAlpha = (i / n) * 0.2;
    g.fillStyle = COLORS.ice;
    const s = Math.max(1, ball.r * (0.2 + (0.8 * i) / n));
    g.fillRect(t.x - s / 2, t.y - s / 2, s, s);
  }
  g.globalAlpha = 1;
  const sides = 8;
  const r = ball.r;
  const base = hexToRgb(COLORS.ice);
  g.save();
  g.translate(ball.x, ball.y);
  g.rotate(ball.rot || 0);
  for (let i = 0; i < sides; i++) {
    const a1 = (i / sides) * Math.PI * 2;
    const a2 = ((i + 1) / sides) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    const light = Math.max(0, Math.cos(mid - LIGHT_ANGLE));
    g.fillStyle = rgbStr(base, 0.3 + 0.7 * light);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    g.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();
  g.restore();
}

function drawParticles() {
  for (const p of G.particles) {
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.fillStyle = p.color;
    g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  g.globalAlpha = 1;
}

function drawPopups() {
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '12px "Press Start 2P", monospace';
  for (const p of G.popups) {
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.lineWidth = 3;
    g.strokeStyle = COLORS.ink;
    g.strokeText(p.text, p.x, p.y);
    g.fillStyle = p.color;
    g.fillText(p.text, p.x, p.y);
  }
  g.restore();
}

function drawBanner() {
  if (!G.banner) return;
  const age = G.time - G.banner.start;
  if (age > 2) return;
  const pop = 1 + 0.35 * Math.exp(-age * 9);
  const alpha = age > 1.5 ? Math.max(0, 1 - (age - 1.5) / 0.5) : 1;
  const jitter = age < 0.25 ? (Math.random() - 0.5) * 6 : 0;
  const bw = Math.max(260, G.banner.text.length * 24 + 48);
  const bh = G.banner.sub ? 88 : 60;
  g.save();
  g.translate(W / 2 + jitter, 320);
  g.scale(pop, pop);
  g.globalAlpha = alpha;
  chamferPath(-bw / 2, -bh / 2, bw, bh, 12);
  g.fillStyle = 'rgba(5,8,15,0.85)';
  g.fill();
  g.strokeStyle = G.banner.color;
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = COLORS.steel;
  g.lineWidth = 1;
  chamferPath(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10, 8);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '24px "Press Start 2P", monospace';
  g.lineWidth = 5;
  g.strokeStyle = COLORS.ink;
  g.strokeText(G.banner.text, 0, G.banner.sub ? -12 : 0);
  g.fillStyle = G.banner.color;
  g.fillText(G.banner.text, 0, G.banner.sub ? -12 : 0);
  if (G.banner.sub) {
    g.font = '10px "Press Start 2P", monospace';
    g.lineWidth = 4;
    g.strokeStyle = COLORS.ink;
    g.strokeText(G.banner.sub, 0, 24);
    g.fillStyle = COLORS.ice;
    g.fillText(G.banner.sub, 0, 24);
  }
  g.restore();
}

function drawFX() {
  if (G.flash > 0.01) {
    g.globalAlpha = Math.min(0.3, G.flash * 0.28);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  }
  g.save();
  g.globalAlpha = 0.06;
  g.fillStyle = '#000000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.restore();
  g.save();
  g.fillStyle = ditherPattern;
  g.fillRect(0, 0, W, H);
  g.restore();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function render() {
  g.setTransform(view.px, 0, 0, view.px, 0, 0);
  g.clearRect(0, 0, view.cw, view.ch);
  drawBackground();
  g.save();
  const sh = G.shake;
  const shx = (Math.random() - 0.5) * sh * 26;
  const shy = (Math.random() - 0.5) * sh * 26;
  g.translate(view.ox + shx, view.oy + shy);
  g.scale(view.scale, view.scale);
  drawTable();
  drawBall();
  drawParticles();
  drawPopups();
  drawBanner();
  drawFX();
  g.restore();
}

let lastBonusPct = -1;
let lastPlungerPct = -1;
function updateHud() {
  setText(ui.score, G.score);
  setText(ui.high, Math.max(G.high, G.score));
  setText(ui.balls, G.balls);
  setText(ui.level, G.level);
  const saveOn = (G.state === 'play' || G.state === 'ready') && G.time < G.ballSaveUntil && !G.paused;
  ui.save.classList.toggle('hidden', !saveOn);
  const pct = Math.min(100, (G.score / G.nextBonus) * 100);
  if (Math.abs(pct - lastBonusPct) > 0.5) {
    lastBonusPct = pct;
    ui.bonusFill.style.width = pct + '%';
    setText(ui.bonusLabel, 'PROCHAIN x2 : ' + G.nextBonus);
  }
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  const ppct = Math.round(charge * 100);
  if (ppct !== lastPlungerPct) {
    lastPlungerPct = ppct;
    ui.plungerFill.style.height = ppct + '%';
  }
}

let last = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min((t - last) / 1000, 0.05);
  last = t;
  if (!G.paused) update(dt);
  render();
  updateHud();
}

resize();
setText(ui.high, G.high);
setText(ui.titleHigh, G.high);
ui.mute.classList.toggle('off', audio.muted);
ui.mute.textContent = audio.muted ? '✕' : '♪';
requestAnimationFrame(frame);
