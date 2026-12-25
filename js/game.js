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
const PERSP = 0.35;
const YSCALE = 0.88;
const ZSCALE = 0.6;
const MAX_MULTIBALL = 6;
const WALL_H = 16;

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
const audio = new AudioEngine();

const ui = {
  score: document.getElementById('hud-score'),
  high: document.getElementById('hud-high'),
  balls: document.getElementById('hud-balls'),
  level: document.getElementById('hud-level'),
  save: document.getElementById('hud-save'),
  multi: document.getElementById('hud-multi'),
  bonusFill: document.getElementById('bonus-fill'),
  bonusLabel: document.getElementById('bonus-label'),
  title: document.getElementById('overlay-title'),
  titleHigh: document.getElementById('title-high'),
  gameover: document.getElementById('overlay-gameover'),
  finalScore: document.getElementById('final-score'),
  finalHigh: document.getElementById('final-high'),
  newHigh: document.getElementById('new-high'),
  titleSeed: document.getElementById('title-seed'),
  finalSeed: document.getElementById('final-seed'),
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

const urlParams = new URLSearchParams(window.location.search);
const forcedSeed = urlParams.get('seed') ? parseInt(urlParams.get('seed'), 10) >>> 0 : null;

const G = {
  state: 'title',
  paused: false,
  seed: forcedSeed !== null ? forcedSeed : 1,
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
  particles: [],
  popups: [],
  banner: null,
  bankResets: [],
};

let table = buildTable(G.seed);
let ballsInPlay = [];
let plungerDragCharge = 0;
const input = { left: false, right: false, plunger: false };

const view = { px: 1, cw: 0, ch: 0, scale: 1, ox: 0, oy: 0 };

function projS(y) {
  const t = Math.max(0, Math.min(1, y / H));
  return 1 / (1 + PERSP * (1 - t));
}

function proj(x, y, z = 0) {
  const s = projS(y);
  return [W / 2 + (x - W / 2) * s, y * YSCALE * s - z * ZSCALE * s];
}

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

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

const LKEY = norm3(-0.5, -0.6, 0.75);
const LFILL = norm3(0.65, -0.25, 0.45);
const VDIR = norm3(0, -0.45, 0.9);
const HKEY = norm3(LKEY[0] + VDIR[0], LKEY[1] + VDIR[1], LKEY[2] + VDIR[2]);

const MATS = {
  steel: { amb: 0.3, shin: 46, spec: 0.5, rim: 0.22, metal: 0.85 },
  plastic: { amb: 0.34, shin: 24, spec: 0.38, rim: 0.1, metal: 0.05 },
  chrome: { amb: 0.26, shin: 95, spec: 1.05, rim: 0.55, metal: 1.0 },
  rubber: { amb: 0.3, shin: 8, spec: 0.07, rim: 0.04, metal: 0.0 },
  deck: { amb: 0.32, shin: 6, spec: 0.04, rim: 0.0, metal: 0.1 },
};

function shade(albedo, N, mat) {
  const d = Math.max(0, dot3(N, LKEY));
  const d2 = Math.max(0, dot3(N, LFILL));
  const sp = Math.pow(Math.max(0, dot3(N, HKEY)), mat.shin) * mat.spec;
  const fr = Math.pow(1 - Math.max(0, dot3(N, VDIR)), 3) * mat.rim;
  const sr = 255 * (1 - mat.metal) + albedo[0] * mat.metal;
  const sg = 255 * (1 - mat.metal) + albedo[1] * mat.metal;
  const sb = 255 * (1 - mat.metal) + albedo[2] * mat.metal;
  const r = albedo[0] * (mat.amb + d * 0.8) + 90 * d2 * 0.35 + sr * sp + 110 * fr;
  const g = albedo[1] * (mat.amb + d * 0.8) + 120 * d2 * 0.35 + sg * sp + 160 * fr;
  const b = albedo[2] * (mat.amb + d * 0.8) + 200 * d2 * 0.35 + sb * sp + 220 * fr;
  return 'rgb(' + Math.min(255, r | 0) + ',' + Math.min(255, g | 0) + ',' + Math.min(255, b | 0) + ')';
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
      const facet = (pts) => {
        const hex = shades[Math.floor(rnd() * shades.length)];
        const N = norm3((rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 1);
        deckFacets.push({ p: pts, c: shade(hexToRgb(hex), N, MATS.deck) });
      };
      facet([p[0], p[1], p[2]]);
      facet([p[0], p[2], p[3]]);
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
      pz: 4 + Math.random() * 16,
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
        pz: 20 + Math.random() * 40,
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
  while (G.score >= G.nextBonus) awardMultiball();
  return pts;
}

function awardMultiball() {
  G.bonusCount += 1;
  G.nextBonus += 20000 + 10000 * G.bonusCount;
  if (G.state === 'play' && ballsInPlay.length > 0 && ballsInPlay.length < MAX_MULTIBALL) {
    const toAdd = Math.min(ballsInPlay.length, MAX_MULTIBALL - ballsInPlay.length);
    for (let i = 0; i < toAdd; i++) {
      const nb = createBall(224 + (Math.random() - 0.5) * 70, 150 + Math.random() * 50);
      nb.vx = (Math.random() - 0.5) * 260;
      nb.vy = 60 + Math.random() * 140;
      nb.stuckTime = 0;
      nb.stuckCount = 0;
      ballsInPlay.push(nb);
      spawnParticles(nb.x, nb.y, 16, COLORS.amber, 220);
    }
    banner('MULTIBILL x' + ballsInPlay.length + ' !', COLORS.amber, 'LES BILLES EN JEU DOUBLENT');
    audio.extraBall();
    G.flash = Math.max(G.flash, 0.7);
    G.shake = Math.max(G.shake, 0.5);
    fireworks();
    vibrate([40, 60, 40]);
  } else {
    const bonus = 5000 * G.level;
    G.score += bonus;
    popup('+' + bonus, W / 2, 300, COLORS.amber);
    banner('MULTIBILL MAX', COLORS.amber, 'BONUS ' + bonus + ' PTS');
    audio.extraBall();
  }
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

function removeBall(b) {
  const i = ballsInPlay.indexOf(b);
  if (i >= 0) ballsInPlay.splice(i, 1);
}

function respawnBall() {
  const b = createBall(table.spawn.x, table.spawn.y);
  b.stuckTime = 0;
  b.stuckCount = 0;
  ballsInPlay = [b];
  G.state = 'ready';
  G.plungerCharge = 0;
  plungerDragCharge = 0;
}

function drainBall(b) {
  audio.drain();
  spawnParticles(b.x, 862, 22, COLORS.red, 260);
  G.shake = Math.max(G.shake, 0.4);
  vibrate(60);
  removeBall(b);
  if (ballsInPlay.length > 0) {
    if (ballsInPlay.length === 1) banner('MULTIBILL TERMINÉ', COLORS.ice);
    return;
  }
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
  for (const b of [...ballsInPlay]) {
    if (b.y > table.drainY && b.x < 424) {
      drainBall(b);
    } else if (b.x < -30 || b.x > 530 || b.y < -150 || b.y > 1000) {
      removeBall(b);
      if (ballsInPlay.length === 0) respawnBall();
    }
  }
}

function recatch(b) {
  if (G.state !== 'play') return;
  if (b.x > 428 && b.y > 795 && Math.hypot(b.vx, b.vy) < 90) {
    if (ballsInPlay.length === 1) {
      b.x = table.spawn.x;
      b.y = table.spawn.y;
      b.vx = 0;
      b.vy = 0;
      b.trail.length = 0;
      G.state = 'ready';
      G.plungerCharge = 0;
      plungerDragCharge = 0;
    } else {
      b.vy = -(820 + 620 * 0.75);
      b.vx = (Math.random() - 0.5) * 24;
      spawnParticles(b.x, b.y + 12, 8, COLORS.ice, 140);
      audio.launch(0.75);
    }
  }
}

function antiStuck(b, dt) {
  if (G.state !== 'play') return;
  const sp = Math.hypot(b.vx, b.vy);
  const inLane = b.x > 424;
  if (!inLane && sp < 25) {
    b.stuckTime += dt;
    if (b.stuckTime > 5) {
      b.stuckTime = 0;
      b.stuckCount += 1;
      if (b.stuckCount >= 3) {
        banner('BILLE RELANCÉE', COLORS.ice);
        if (ballsInPlay.length > 1) {
          spawnParticles(b.x, b.y, 12, COLORS.ice, 180);
          removeBall(b);
        } else {
          respawnBall();
        }
      } else {
        b.vx += (Math.random() - 0.5) * 360;
        b.vy -= 260;
      }
    }
  } else {
    b.stuckTime = 0;
    if (sp > 60) b.stuckCount = 0;
  }
}

function doLaunch() {
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  G.plungerCharge = 0;
  plungerDragCharge = 0;
  const b = ballsInPlay[0];
  if (!b || G.state !== 'ready' || charge < 0.04) return;
  b.vy = -(820 + 620 * charge);
  b.vx = (Math.random() - 0.5) * 24;
  G.state = 'play';
  G.ballSaveUntil = G.time + 8;
  audio.launch(charge);
  G.shake = Math.max(G.shake, 0.2 + charge * 0.3);
  spawnParticles(b.x, b.y + 12, 10, COLORS.ice, 140);
}

function startGame() {
  G.seed = forcedSeed !== null ? forcedSeed : (Math.random() * 1e9) >>> 0;
  table = buildTable(G.seed);
  setText(ui.titleSeed, G.seed);
  setText(ui.finalSeed, G.seed);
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
  ballsInPlay = [];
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
  ballsInPlay = [];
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

  if (ballsInPlay.length > 0) {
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
    for (const b of ballsInPlay) {
      for (let i = 0; i < steps; i++) stepBall(b, h, world, events);
      b.rot += Math.hypot(b.vx, b.vy) * dt * 0.04;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 14) b.trail.shift();
    }
    handleEvents(events);
    for (const b of [...ballsInPlay]) {
      recatch(b);
      antiStuck(b, dt);
    }
    checkDrain();
  }
}

function projPath(pts, z, close) {
  g.beginPath();
  let first = true;
  for (let i = 0; i < pts.length - (close ? 0 : 1); i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(dist / 40));
    for (let k = 0; k <= n; k++) {
      if (i > 0 && k === 0) continue;
      if (!close && i === pts.length - 1) break;
      const t = k / n;
      const p = proj(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z);
      if (first) {
        g.moveTo(p[0], p[1]);
        first = false;
      } else {
        g.lineTo(p[0], p[1]);
      }
    }
  }
  if (close) g.closePath();
}

function projFill(pts, z, color) {
  projPath(pts, z, true);
  g.fillStyle = color;
  g.fill();
}

function projStroke(pts, z, color, width, dash) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (dash) {
    g.setLineDash(dash);
    g.lineDashOffset = -G.time * 24;
  }
  projPath(pts, z, false);
  g.stroke();
  g.restore();
}

function projQuadSide(a, b, h, color) {
  const p1 = proj(a[0], a[1], 0);
  const p2 = proj(b[0], b[1], 0);
  const p3 = proj(b[0], b[1], h);
  const p4 = proj(a[0], a[1], h);
  g.beginPath();
  g.moveTo(p1[0], p1[1]);
  g.lineTo(p2[0], p2[1]);
  g.lineTo(p3[0], p3[1]);
  g.lineTo(p4[0], p4[1]);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function frontNormal(a, b) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const len = Math.hypot(ex, ey) || 1;
  const n1y = ex / len;
  const n2y = -ex / len;
  return Math.max(n1y, n2y);
}

function shadowOffset(h) {
  return [3 + h * 0.4, 4 + h * 0.55];
}

function softShadowPoly(pts, h, alpha = 0.3) {
  const [ox, oy] = shadowOffset(h);
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
  }
  cx /= pts.length;
  cy /= pts.length;
  const layers = [[1.3, alpha * 0.18], [1.15, alpha * 0.32], [1.0, alpha * 0.55]];
  for (const [sc, a] of layers) {
    const off = pts.map((p) => [cx + (p[0] - cx) * sc + ox * sc, cy + (p[1] - cy) * sc + oy * sc]);
    projFill(off, 0, 'rgba(0,0,0,' + a + ')');
  }
}

function softShadowEllipse(x, y, rx, ry, h, alpha = 0.32) {
  const [ox, oy] = shadowOffset(h);
  const c = proj(x + ox, y + oy, 0);
  const s = projS(y + oy);
  const layers = [[1.4, alpha * 0.16], [1.2, alpha * 0.28], [1.0, alpha * 0.5]];
  for (const [sc, a] of layers) {
    g.fillStyle = 'rgba(0,0,0,' + a + ')';
    g.beginPath();
    g.ellipse(c[0], c[1], rx * s * sc, ry * s * sc, 0, 0, Math.PI * 2);
    g.fill();
  }
}

const WALL_STYLES = {
  arch: { h: 18, side: '#4a2f10', top: '#8a5a1e', hi: COLORS.amber, w: 6 },
  wall: { h: WALL_H, side: '#0c1622', top: COLORS.steelDark, hi: COLORS.steel, w: 5 },
  guide: { h: 12, side: '#10302b', top: '#1f6f66', hi: COLORS.teal, w: 4 },
};

function drawWall(seg) {
  const st = WALL_STYLES[seg.kind] || WALL_STYLES.wall;
  const len = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
  const n = Math.max(1, Math.ceil(len / 40));
  const base = [];
  const top = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const x = seg.ax + (seg.bx - seg.ax) * t;
    const y = seg.ay + (seg.by - seg.ay) * t;
    base.push(proj(x, y, 0));
    top.push(proj(x, y, st.h));
  }
  const mx = (seg.ax + seg.bx) / 2;
  const my = (seg.ay + seg.by) / 2;
  let nx = -(seg.by - seg.ay);
  let ny = seg.bx - seg.ax;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  if ((250 - mx) * nx + (450 - my) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  projFill(
    [[seg.ax, seg.ay], [seg.bx, seg.by], [seg.bx + nx * 26, seg.by + ny * 26], [seg.ax + nx * 26, seg.ay + ny * 26]],
    0, 'rgba(0,0,0,0.10)'
  );
  projFill(
    [[seg.ax, seg.ay], [seg.bx, seg.by], [seg.bx + nx * 12, seg.by + ny * 12], [seg.ax + nx * 12, seg.ay + ny * 12]],
    0, 'rgba(0,0,0,0.14)'
  );
  g.beginPath();
  g.moveTo(base[0][0], base[0][1]);
  for (const p of base) g.lineTo(p[0], p[1]);
  for (let i = top.length - 1; i >= 0; i--) g.lineTo(top[i][0], top[i][1]);
  g.closePath();
  g.fillStyle = shade(hexToRgb(st.side), norm3(nx, ny, 0.35), MATS.steel);
  g.fill();
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = shade(hexToRgb(st.top), [0, 0, 1], MATS.steel);
  g.lineWidth = st.w;
  g.beginPath();
  g.moveTo(top[0][0], top[0][1]);
  for (const p of top) g.lineTo(p[0], p[1]);
  g.stroke();
  g.strokeStyle = st.hi;
  g.lineWidth = Math.max(1, st.w * 0.32);
  g.beginPath();
  g.moveTo(top[0][0], top[0][1]);
  for (const p of top) g.lineTo(p[0], p[1]);
  g.stroke();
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
    g.beginPath();
    g.moveTo(f.p[0][0], f.p[0][1]);
    g.lineTo(f.p[1][0], f.p[1][1]);
    g.lineTo(f.p[2][0], f.p[2][1]);
    g.closePath();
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
    g.beginPath();
    g.moveTo(n.p[0][0] * cw, n.p[0][1] * ch);
    for (let i = 1; i < n.p.length; i++) g.lineTo(n.p[i][0] * cw, n.p[i][1] * ch);
    g.closePath();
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

function chamferPts(x, y, w, h, c) {
  return [
    [x + c, y],
    [x + w - c, y],
    [x + w, y + c],
    [x + w, y + h - c],
    [x + w - c, y + h],
    [x + c, y + h],
    [x, y + h - c],
    [x, y + c],
  ];
}

function drawDeck() {
  const deck = chamferPts(6, 6, W - 12, H - 12, 26);
  projFill(deck, 0, 'rgba(10,20,32,0.88)');
  g.save();
  projPath(deck, 0, true);
  g.clip();
  g.globalAlpha = 0.75;
  for (const f of deckFacets) projFill(f.p, 0, f.c);
  g.globalAlpha = 1;
  const aoGrad = g.createLinearGradient(0, 0, 0, 340);
  aoGrad.addColorStop(0, 'rgba(0,0,0,0.28)');
  aoGrad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = aoGrad;
  projPath([[0, 0], [W, 0], [W, 340], [0, 340]], 0, true);
  g.fill();
  g.strokeStyle = 'rgba(74,107,133,0.14)';
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 128) projStroke([[x, 0], [x, H]], 0, 'rgba(74,107,133,0.14)', 1);
  for (let y = 0; y <= H; y += 128) projStroke([[0, y], [W, y]], 0, 'rgba(74,107,133,0.14)', 1);
  g.fillStyle = 'rgba(127,168,201,0.3)';
  for (let x = 0; x <= W; x += 128) {
    for (let y = 0; y <= H; y += 128) {
      const p = proj(x, y, 0);
      g.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
    }
  }
  g.restore();

  projStroke(deck.concat([deck[0]]), 0, COLORS.steelLight, 3);
  projStroke(chamferPts(16, 16, W - 32, H - 32, 20).concat([[16 + 20, 16]]), 0, 'rgba(255,179,71,0.5)', 1.5);

  for (let i = 0; i < deck.length; i++) {
    const v = deck[i];
    const prev = deck[(i + deck.length - 1) % deck.length];
    const next = deck[(i + 1) % deck.length];
    const d1 = Math.hypot(prev[0] - v[0], prev[1] - v[1]) || 1;
    const d2 = Math.hypot(next[0] - v[0], next[1] - v[1]) || 1;
    const a = [v[0] + ((prev[0] - v[0]) / d1) * 42, v[1] + ((prev[1] - v[1]) / d1) * 42];
    const b = [v[0] + ((next[0] - v[0]) / d2) * 42, v[1] + ((next[1] - v[1]) / d2) * 42];
    projStroke([a, v, b], 0, COLORS.amber, 5);
  }

  g.save();
  g.globalAlpha = 0.05;
  projStroke([[W / 2, 350], [W / 2 + 62, 472], [W / 2 - 62, 472], [W / 2, 350]], 0, COLORS.ice, 3);
  projStroke([[W / 2, 388], [W / 2 + 32, 450], [W / 2 - 32, 450], [W / 2, 388]], 0, COLORS.amber, 2);
  g.restore();

  for (const trace of conduits) {
    projStroke(trace, 0, 'rgba(127,168,201,0.2)', 2);
    g.fillStyle = 'rgba(255,179,71,0.3)';
    for (const p of trace) {
      const q = proj(p[0], p[1], 0);
      g.fillRect(q[0] - 2, q[1] - 2, 4, 4);
    }
  }

  projFill([[120, 780], [380, 780], [380, 894], [120, 894]], 0, 'rgba(255,59,59,0.06)');
  projFill([[120, 868], [380, 868], [380, 894], [120, 894]], 0, 'rgba(255,59,59,0.12)');
  g.save();
  g.globalAlpha = 0.4 + 0.3 * Math.abs(Math.sin(G.time * 5));
  for (let i = 0; i < 3; i++) {
    const y = 806 + i * 18;
    projFill([[W / 2 - 9, y], [W / 2 + 9, y], [W / 2, y + 10]], 2, COLORS.red);
  }
  g.restore();
}

function drawApron() {
  const p1 = proj(6, 894, 0);
  const p2 = proj(494, 894, 0);
  const drop = 74;
  const expand = 16;
  const b1 = [p1[0] - expand, p1[1] + drop];
  const b2 = [p2[0] + expand, p2[1] + drop];
  g.beginPath();
  g.moveTo(p1[0], p1[1]);
  g.lineTo(p2[0], p2[1]);
  g.lineTo(b2[0], b2[1]);
  g.lineTo(b1[0], b1[1]);
  g.closePath();
  g.fillStyle = '#0d1826';
  g.fill();
  g.strokeStyle = COLORS.steel;
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(p1[0], p1[1]);
  g.lineTo(p2[0], p2[1]);
  g.stroke();
  const t = 0.55;
  g.strokeStyle = 'rgba(255,179,71,0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(p1[0] + (b1[0] - p1[0]) * t, p1[1] + (b1[1] - p1[1]) * t);
  g.lineTo(p2[0] + (b2[0] - p2[0]) * t, p2[1] + (b2[1] - p2[1]) * t);
  g.stroke();
  const cx = (p1[0] + p2[0]) / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = COLORS.steelLight;
  g.font = '13px "Press Start 2P", monospace';
  g.fillText('FLIPPA // DEEP SPACE', cx, p1[1] + drop * 0.38);
  g.fillStyle = COLORS.steel;
  g.font = '7px "Press Start 2P", monospace';
  g.fillText('◀ ▶ PATINS  •  TIRE = TIRETTE', cx, p1[1] + drop * 0.68);
  g.textAlign = 'right';
  g.fillStyle = COLORS.amber;
  g.fillText('SEED ' + G.seed, p2[0] - 10, p1[1] + drop * 0.68);
  g.textAlign = 'center';
}

function drawBumper(b) {
  const pulse = 1 + 0.03 * Math.sin(G.time * 4 + b.phase) + b.flash * 0.1;
  const r = b.r * pulse;
  const h = 24;
  const sides = 8;
  const rot = Math.PI / 8;
  const base = hexToRgb(b.color);
  softShadowEllipse(b.x, b.y, r * 1.05, r * 0.42, h, 0.34);
  for (let i = 0; i < sides; i++) {
    const a1 = rot + (i / sides) * Math.PI * 2;
    const a2 = rot + ((i + 1) / sides) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    if (Math.sin(mid) <= 0.05) continue;
    const v1 = [b.x + Math.cos(a1) * r, b.y + Math.sin(a1) * r];
    const v2 = [b.x + Math.cos(a2) * r, b.y + Math.sin(a2) * r];
    projQuadSide(v1, v2, h, shade(base, norm3(Math.cos(mid), Math.sin(mid), 0.25), MATS.plastic));
  }
  const c = proj(b.x, b.y, h);
  for (let i = 0; i < sides; i++) {
    const a1 = rot + (i / sides) * Math.PI * 2;
    const a2 = rot + ((i + 1) / sides) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    const p1 = proj(b.x + Math.cos(a1) * r, b.y + Math.sin(a1) * r, h);
    const p2 = proj(b.x + Math.cos(a2) * r, b.y + Math.sin(a2) * r, h);
    g.fillStyle = shade(base, norm3(Math.cos(mid) * 0.45, Math.sin(mid) * 0.45, 1), MATS.plastic);
    g.beginPath();
    g.moveTo(c[0], c[1]);
    g.lineTo(p1[0], p1[1]);
    g.lineTo(p2[0], p2[1]);
    g.closePath();
    g.fill();
  }
  const outline = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    outline.push([b.x + Math.cos(a) * r, b.y + Math.sin(a) * r]);
  }
  projStroke(outline.concat([outline[0]]), h, COLORS.ink, 2);
  const s = projS(b.y);
  g.save();
  g.translate(c[0], c[1]);
  g.rotate(Math.PI / 4);
  g.fillStyle = 'rgba(5,8,15,0.75)';
  g.fillRect(-r * 0.3 * s, -r * 0.3 * s, r * 0.6 * s, r * 0.6 * s);
  g.fillStyle = COLORS.ice;
  g.fillRect(-r * 0.1 * s, -r * 0.1 * s, r * 0.2 * s, r * 0.2 * s);
  g.restore();
  if (b.flash > 0) {
    g.save();
    g.globalAlpha = b.flash * 0.55;
    projFill(outline, h, '#ffffff');
    g.globalAlpha = b.flash * 0.7;
    const rr = r + (1 - b.flash) * 26;
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      ring.push([b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr]);
    }
    projStroke(ring.concat([ring[0]]), h, COLORS.ice, 2.5);
    g.restore();
  }
}

function drawPost(p) {
  const h = 10;
  softShadowEllipse(p.x, p.y, p.r, p.r * 0.45, h, 0.3);
  const sides = 8;
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = Math.PI / 8 + (i / sides) * Math.PI * 2;
    pts.push([p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r]);
  }
  for (let i = 0; i < sides; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % sides];
    if (frontNormal(a, b) <= 0.05) continue;
    const mx = (a[0] + b[0]) / 2 - p.x;
    const my = (a[1] + b[1]) / 2 - p.y;
    projQuadSide(a, b, h, shade(hexToRgb(COLORS.steelDark), norm3(mx, my, 0.4), MATS.steel));
  }
  projFill(pts, h, shade(hexToRgb(COLORS.steelLight), [0, 0, 1], MATS.steel));
  projStroke(pts.concat([pts[0]]), h, COLORS.ink, 1.5);
  const c = proj(p.x - p.r * 0.3, p.y - p.r * 0.3, h);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(c[0] - 1.5, c[1] - 1.5, 3, 3);
}

function drawTarget(t) {
  const h = 12;
  const cx = t.ax;
  const cy = t.ay + 18;
  const scale = 1 + t.flash * 0.15;
  const rect = [[-11, -24], [11, -24], [11, 24], [-11, 24]].map((p) => [
    cx + p[0] * scale,
    cy + p[1] * scale,
  ]);
  softShadowPoly(rect, h, 0.32);
  for (let i = 0; i < 4; i++) {
    const a = rect[i];
    const b = rect[(i + 1) % 4];
    if (frontNormal(a, b) <= 0.05) continue;
    const mx = (a[0] + b[0]) / 2 - cx;
    const my = (a[1] + b[1]) / 2 - cy;
    projQuadSide(a, b, h, shade(hexToRgb(t.lit ? t.color : '#0e1c2c'), norm3(mx, my, 0.3), MATS.plastic));
  }
  projFill(rect, h, shade(hexToRgb(t.lit ? t.color : '#16283c'), [0, 0, 1], t.lit ? MATS.plastic : MATS.steel));
  projStroke(rect.concat([rect[0]]), h, t.lit ? COLORS.ink : COLORS.steel, 2);
  const c = proj(cx, cy, h);
  const s = projS(cy);
  g.save();
  g.font = Math.round(17 * s) + 'px "Press Start 2P", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = t.lit ? COLORS.ink : COLORS.steelLight;
  g.fillText(t.letter, c[0], c[1] + 1);
  if (t.flash > 0) {
    g.globalAlpha = t.flash * 0.5;
    projFill(rect, h, '#ffffff');
  }
  g.restore();
}

function drawBankLabel(bankName) {
  const x = bankName === 'orb' ? 62 : 386;
  const c = proj(x, 582, 4);
  g.save();
  g.globalAlpha = 0.8;
  g.fillStyle = bankName === 'orb' ? COLORS.teal : COLORS.amber;
  g.font = '9px "Press Start 2P", monospace';
  g.textAlign = 'center';
  g.fillText(bankName === 'orb' ? 'O-R-B' : 'T-E-R', c[0], c[1]);
  g.restore();
}

function drawSling(s) {
  const h = 14;
  const [a, b, c] = s.points;
  const pts = [a, b, c];
  softShadowPoly(pts, h, 0.32);
  const gcx = (a[0] + b[0] + c[0]) / 3;
  const gcy = (a[1] + b[1] + c[1]) / 3;
  for (let i = 0; i < 3; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % 3];
    if (frontNormal(p1, p2) <= 0.05) continue;
    const mx = (p1[0] + p2[0]) / 2 - gcx;
    const my = (p1[1] + p2[1]) / 2 - gcy;
    projQuadSide(p1, p2, h, shade(hexToRgb(i === 0 ? '#5a1a26' : '#1c0d12'), norm3(mx, my, 0.3), MATS.rubber));
  }
  projFill(pts, h, shade(hexToRgb('#3a121c'), norm3(0.15, 0.25, 1), MATS.rubber));
  if (s.flash > 0) {
    g.save();
    g.globalAlpha = s.flash * 0.5;
    projFill(pts, h, COLORS.red);
    g.restore();
  }
  projStroke([a, b], h, COLORS.ink, 8);
  projStroke([a, b], h, '#7a1f2b', 5);
  projStroke([a, b], h, COLORS.red, 2);
  projStroke([b, c], h, COLORS.steelDark, 3);
  projStroke([c, a], h, COLORS.steelDark, 3);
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
  const h = 10;
  const poly = flipperPoly(f, f.angle);
  softShadowPoly(poly, h, 0.32);
  if (Math.abs(f.omega) > 8) {
    const pa = f.angle - f.omega * 0.03;
    g.save();
    g.globalAlpha = 0.22;
    projFill(flipperPoly(f, pa), h, COLORS.amber);
    g.restore();
  }
  let gcx = 0;
  let gcy = 0;
  for (const p of poly) {
    gcx += p[0];
    gcy += p[1];
  }
  gcx /= 4;
  gcy /= 4;
  for (let i = 0; i < 4; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % 4];
    if (frontNormal(a, b) <= 0.05) continue;
    const mx = (a[0] + b[0]) / 2 - gcx;
    const my = (a[1] + b[1]) / 2 - gcy;
    projQuadSide(a, b, h, shade(hexToRgb('#22384c'), norm3(mx, my, 0.3), MATS.steel));
  }
  projFill([poly[0], poly[1], poly[2]], h, shade(hexToRgb(COLORS.steelLight), norm3(-0.12, -0.18, 1), MATS.steel));
  projFill([poly[0], poly[2], poly[3]], h, shade(hexToRgb(COLORS.steel), norm3(0.12, 0.08, 1), MATS.steel));
  projStroke(poly.concat([poly[0]]), h, COLORS.ink, 2);
  const edgeA = [poly[0], poly[1]];
  const edgeB = [poly[3], poly[2]];
  const edge = edgeA[0][1] + edgeA[1][1] < edgeB[0][1] + edgeB[1][1] ? edgeA : edgeB;
  projStroke(edge, h, COLORS.amber, 2.5);
  const pc = proj(f.px, f.py, h);
  const s = projS(f.py);
  g.save();
  g.translate(pc[0], pc[1]);
  g.fillStyle = COLORS.steelDark;
  g.strokeStyle = COLORS.amber;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 6 * s;
    const y = Math.sin(a) * 6 * s;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawSpinner() {
  const sp = table.spinner;
  const cx = (sp.ax + sp.bx) / 2;
  const cy = sp.ay;
  const a = sp.angle;
  const farY = cy + 24 * Math.sin(a);
  const farZ = Math.max(3, 18 - 22 * Math.cos(a));
  for (const px of [sp.ax, sp.bx]) {
    const base = proj(px, cy, 0);
    const top = proj(px, cy, 20);
    g.strokeStyle = COLORS.ink;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(base[0], base[1]);
    g.lineTo(top[0], top[1]);
    g.stroke();
    g.strokeStyle = COLORS.steelLight;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(base[0], base[1]);
    g.lineTo(top[0], top[1]);
    g.stroke();
  }
  const quad = [
    [cx - 32, cy],
    [cx + 32, cy],
    [cx + 32, farY],
    [cx - 32, farY],
  ];
  const zs = [18, 18, farZ, farZ];
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const p = proj(quad[i][0], quad[i][1], zs[i]);
    if (i === 0) g.moveTo(p[0], p[1]);
    else g.lineTo(p[0], p[1]);
  }
  g.closePath();
  g.fillStyle = shade(hexToRgb(COLORS.amber), norm3(0, Math.sin(a), 0.35 + Math.cos(a) * 0.5), MATS.steel);
  g.fill();
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  const m1 = proj(cx - 32, cy, 18);
  const m2 = proj(cx + 32, cy, 18);
  g.moveTo(m1[0], m1[1]);
  g.lineTo(m2[0], m2[1]);
  g.strokeStyle = COLORS.orange;
  g.lineWidth = 4;
  g.stroke();
  if (sp.flash > 0) {
    g.save();
    g.globalAlpha = sp.flash * 0.5;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const p = proj(quad[i][0], quad[i][1], zs[i]);
      if (i === 0) g.moveTo(p[0], p[1]);
      else g.lineTo(p[0], p[1]);
    }
    g.closePath();
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
  }
}

function drawPlunger() {
  const p = table.plunger;
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  projFill([[p.laneMinX, p.topY], [p.laneMaxX, p.topY], [p.laneMaxX, p.floorY], [p.laneMinX, p.floorY]], 0, 'rgba(74,107,133,0.07)');
  if (G.state === 'ready') {
    g.save();
    g.globalAlpha = 0.4 + 0.3 * Math.abs(Math.sin(G.time * 5));
    for (let i = 0; i < 3; i++) {
      const y = 780 - i * 26 - ((G.time * 40) % 26);
      projFill([[p.x - 8, y + 8], [p.x + 8, y + 8], [p.x, y]], 3, COLORS.amber);
    }
    g.restore();
  }
  const rodTop = 852 + charge * 34;
  projStroke([[p.x, rodTop], [p.x, 892]], 9, COLORS.ink, 17);
  projStroke([[p.x, rodTop], [p.x, 892]], 9, shade(hexToRgb('#8fa8bd'), norm3(0, 1, 0.4), MATS.steel), 12);
  for (let y = rodTop + 6; y < 892; y += 8) {
    projStroke([[p.x - 6, y], [p.x + 6, y]], 9, 'rgba(5,8,15,0.3)', 1);
  }
  const plate = chamferPts(p.x - 16, 884, 32, 9, 3);
  projQuadSide(plate[3], plate[2], 6, COLORS.ink);
  projFill(plate, 6, COLORS.steelDark);
  projStroke(plate.concat([plate[0]]), 6, COLORS.amber, 1.5);
  const frame = [[459, 688], [474, 688], [474, 854], [459, 854]];
  projStroke(frame.concat([frame[0]]), 6, COLORS.steel, 1.5);
  for (let i = 0; i < 10; i++) {
    const y = 838 - i * 16;
    const lit = charge >= (i + 1) / 10 - 0.001;
    const col = lit ? (i < 5 ? COLORS.amber : i < 8 ? COLORS.orange : COLORS.red) : 'rgba(74,107,133,0.15)';
    projFill([[462, y], [471, y], [471, y + 12], [462, y + 12]], 6, col);
  }
  if (G.state === 'ready' && charge < 0.05) {
    const c = proj(p.x, 672, 24);
    g.save();
    g.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(G.time * 4));
    g.fillStyle = COLORS.amber;
    g.font = '8px "Press Start 2P", monospace';
    g.textAlign = 'center';
    g.fillText('TIRE', c[0], c[1]);
    g.restore();
  }
}

function drawBall(b) {
  const s = projS(b.y);
  softShadowEllipse(b.x, b.y, b.r * 1.1, b.r * 0.45, b.r, 0.35);
  const n = b.trail.length;
  for (let i = 0; i < n; i++) {
    const t = b.trail[i];
    const p = proj(t.x, t.y, b.r);
    g.globalAlpha = (i / n) * 0.2;
    g.fillStyle = COLORS.ice;
    const sz = Math.max(1, b.r * (0.2 + (0.8 * i) / n) * s);
    g.fillRect(p[0] - sz / 2, p[1] - sz / 2, sz, sz);
  }
  g.globalAlpha = 1;
  const sides = 8;
  const r = b.r;
  const base = hexToRgb(COLORS.ice);
  const c = proj(b.x, b.y, r);
  for (let i = 0; i < sides; i++) {
    const a1 = (i / sides) * Math.PI * 2 + b.rot;
    const a2 = ((i + 1) / sides) * Math.PI * 2 + b.rot;
    const mid = (a1 + a2) / 2;
    const p1 = proj(b.x + Math.cos(a1) * r, b.y + Math.sin(a1) * r, r);
    const p2 = proj(b.x + Math.cos(a2) * r, b.y + Math.sin(a2) * r, r);
    g.fillStyle = shade(base, norm3(Math.cos(mid) * 0.85, Math.sin(mid) * 0.85, 0.55), MATS.chrome);
    g.beginPath();
    g.moveTo(c[0], c[1]);
    g.lineTo(p1[0], p1[1]);
    g.lineTo(p2[0], p2[1]);
    g.closePath();
    g.fill();
  }
  const outline = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + b.rot;
    outline.push([b.x + Math.cos(a) * r, b.y + Math.sin(a) * r]);
  }
  projStroke(outline.concat([outline[0]]), r, COLORS.ink, 1.5);
}

function drawTable() {
  drawDeck();
  drawApron();

  const walls = table.segments
    .filter((s) => s.kind === 'arch' || s.kind === 'wall' || s.kind === 'guide')
    .sort((a, b) => (a.ay + a.by) / 2 - (b.ay + b.by) / 2);
  for (const w of walls) drawWall(w);

  for (const seg of table.segments) {
    if (seg.kind === 'gate') {
      projStroke([[seg.ax, seg.ay], [seg.bx, seg.by]], 14, COLORS.amber, 3, [8, 6]);
    }
  }

  const items = [];
  items.push({ y: 164, f: drawSpinner });
  for (const b of table.bumpers) items.push({ y: b.y, f: () => drawBumper(b) });
  for (const p of table.posts) items.push({ y: p.y, f: () => drawPost(p) });
  for (const bankName of ['orb', 'ter']) {
    for (const t of table.targets[bankName]) items.push({ y: t.ay + 18, f: () => drawTarget(t) });
    items.push({ y: 582, f: () => drawBankLabel(bankName) });
  }
  for (const s of table.slings) items.push({ y: 612, f: () => drawSling(s) });
  for (const f of table.flippers) items.push({ y: 734, f: () => drawFlipper(f) });
  items.push({ y: 830, f: drawPlunger });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.f();

  const sorted = [...ballsInPlay].sort((a, b) => a.y - b.y);
  for (const b of sorted) drawBall(b);
}

function drawParticles() {
  for (const p of G.particles) {
    const q = proj(p.x, p.y, p.pz);
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.fillStyle = p.color;
    g.fillRect(q[0] - p.size / 2, q[1] - p.size / 2, p.size, p.size);
  }
  g.globalAlpha = 1;
}

function drawPopups() {
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const p of G.popups) {
    const q = proj(p.x, p.y, 34);
    const s = projS(p.y);
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.font = Math.round(12 * s) + 'px "Press Start 2P", monospace';
    g.lineWidth = 3;
    g.strokeStyle = COLORS.ink;
    g.strokeText(p.text, q[0], q[1]);
    g.fillStyle = p.color;
    g.fillText(p.text, q[0], q[1]);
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
  const anchor = proj(W / 2, 320, 40);
  const bw = Math.max(260, G.banner.text.length * 24 + 48);
  const bh = G.banner.sub ? 88 : 60;
  g.save();
  g.translate(anchor[0] + jitter, anchor[1]);
  g.scale(pop, pop);
  g.globalAlpha = alpha;
  const pts = chamferPts(-bw / 2, -bh / 2, bw, bh, 12);
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  g.fillStyle = 'rgba(5,8,15,0.85)';
  g.fill();
  g.strokeStyle = G.banner.color;
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = COLORS.steel;
  g.lineWidth = 1;
  const pts2 = chamferPts(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10, 8);
  g.beginPath();
  g.moveTo(pts2[0][0], pts2[0][1]);
  for (let i = 1; i < pts2.length; i++) g.lineTo(pts2[i][0], pts2[i][1]);
  g.closePath();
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
    g.globalAlpha = Math.min(0.18, G.flash * 0.18);
    g.fillStyle = '#ffffff';
    g.fillRect(-20, -20, W + 40, H + 40);
    g.globalAlpha = 1;
  }
  g.save();
  g.globalAlpha = 0.06;
  g.fillStyle = '#000000';
  for (let y = -20; y < H + 20; y += 3) g.fillRect(-20, y, W + 40, 1);
  g.restore();
  g.save();
  g.fillStyle = ditherPattern;
  g.fillRect(-20, -20, W + 40, H + 40);
  g.restore();
  const vg = g.createRadialGradient(W / 2, 420, H * 0.25, W / 2, 420, H * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vg;
  g.fillRect(-20, -20, W + 40, H + 40);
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
  const multi = ballsInPlay.length;
  const multiOn = multi > 1 && (G.state === 'play' || G.state === 'ready') && !G.paused;
  ui.multi.classList.toggle('hidden', !multiOn);
  if (multiOn) setText(ui.multi, 'EN JEU x' + multi);
  const pct = Math.min(100, (G.score / G.nextBonus) * 100);
  if (Math.abs(pct - lastBonusPct) > 0.5) {
    lastBonusPct = pct;
    ui.bonusFill.style.width = pct + '%';
    setText(ui.bonusLabel, 'PROCHAIN : MULTIBILL x2');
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
setText(ui.titleSeed, G.seed);
setText(ui.finalSeed, G.seed);
ui.mute.classList.toggle('off', audio.muted);
ui.mute.textContent = audio.muted ? '✕' : '♪';
requestAnimationFrame(frame);
