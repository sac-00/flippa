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

const view = { dpr: 1, cw: 0, ch: 0, scale: 1, ox: 0, oy: 0 };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  view.dpr = dpr;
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

const stars = Array.from({ length: 90 }, () => ({
  x: Math.random(),
  y: Math.random() * 0.7,
  r: Math.random() * 1.4 + 0.4,
  p: Math.random() * Math.PI * 2,
}));

const buildings = [];
for (const side of [0, 1]) {
  let x = side === 0 ? -0.04 : 0.56;
  const end = side === 0 ? 0.44 : 1.04;
  while (x < end) {
    const w = 0.035 + Math.random() * 0.055;
    const h = 0.07 + Math.random() * 0.2;
    const wins = [];
    const cols = Math.max(2, Math.round(w * 90));
    const rows = Math.max(3, Math.round(h * 60));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (Math.random() < 0.32) {
          wins.push({
            x: (i + 0.25) / cols,
            y: (j + 0.3) / rows,
            w: 0.5 / cols,
            h: 0.4 / rows,
            c: Math.random() < 0.7 ? '#ffe66d' : '#00f0ff',
            p: Math.random() * 6.28,
          });
        }
      }
    }
    buildings.push({ x, w, h, wins });
    x += w + 0.004 + Math.random() * 0.018;
  }
}

const signs = [
  { t: 'ネオン', x: 0.055, y: 0.3, c: COLORS.magenta, s: 1 },
  { t: '東京', x: 0.945, y: 0.22, c: COLORS.cyan, s: 2 },
  { t: '電脳', x: 0.05, y: 0.6, c: COLORS.purple, s: 3 },
  { t: '酒場', x: 0.95, y: 0.52, c: COLORS.yellow, s: 4 },
];

const circuits = [
  [[40, 240], [40, 300], [90, 300], [90, 380]],
  [[460, 260], [460, 320], [410, 320], [410, 400]],
  [[120, 600], [120, 560], [180, 560]],
  [[330, 600], [330, 560], [380, 560], [380, 620]],
];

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
      add: true,
    });
  }
  if (G.particles.length > 420) G.particles.splice(0, G.particles.length - 420);
}

function fireworks() {
  const palette = [COLORS.cyan, COLORS.magenta, COLORS.yellow, COLORS.green, COLORS.orange, COLORS.purple];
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
        add: true,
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
  banner('BILLES x2 !', COLORS.yellow, 'IL VOUS RESTE ' + G.balls + ' BILLES');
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
      addScore(5000, W / 2, 300, COLORS.yellow);
      banner(t.bank === 'neo' ? 'JACKPOT NEO' : 'JACKPOT NÉON', COLORS.magenta, '+5000 x NIVEAU ' + G.level);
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
        addScore(100, ev.x, ev.y - 14, COLORS.orange);
        audio.spinner();
        spawnParticles(ev.x, ev.y, 6, COLORS.orange, 150);
        break;
      case 'wall':
        if (ev.speed > 350) audio.wall(ev.speed);
        break;
      case 'flipper':
        spawnParticles(ev.x, ev.y, 5, COLORS.yellow, 130);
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
        banner('BILLE RELANCÉE', COLORS.cyan);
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
  spawnParticles(ball.x, ball.y + 12, 10, COLORS.cyan, 140);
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
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
    checkDrain();
    if (ball) {
      recatch();
      antiStuck(dt);
    }
  }
}

function neonLine(x1, y1, x2, y2, color, width, alpha = 1, dash) {
  g.save();
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.shadowColor = color;
  g.shadowBlur = 14;
  if (dash) g.setLineDash(dash);
  g.globalAlpha = alpha * 0.35;
  g.lineWidth = width + 3;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.globalAlpha = alpha;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.restore();
}

function drawBackground() {
  const { cw, ch } = view;
  const grad = g.createLinearGradient(0, 0, 0, ch);
  grad.addColorStop(0, '#070214');
  grad.addColorStop(0.55, '#150a2e');
  grad.addColorStop(1, '#2a0a3a');
  g.fillStyle = grad;
  g.fillRect(0, 0, cw, ch);

  for (const s of stars) {
    g.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(G.time * 1.4 + s.p));
    g.fillStyle = '#cfefff';
    g.fillRect(s.x * cw, s.y * ch, s.r, s.r);
  }
  g.globalAlpha = 1;

  const sunX = cw / 2;
  const sunY = ch * 0.3;
  const sunR = Math.min(cw, ch) * 0.24;
  g.save();
  g.beginPath();
  g.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  g.clip();
  const sunGrad = g.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
  sunGrad.addColorStop(0, '#ffe66d');
  sunGrad.addColorStop(0.55, '#ff9f1c');
  sunGrad.addColorStop(1, '#ff2bd6');
  g.fillStyle = sunGrad;
  g.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);
  g.fillStyle = 'rgba(10,4,24,0.85)';
  const stripH = sunR * 0.09;
  const gap = sunR * 0.2;
  const off = (G.time * 14) % gap;
  for (let y = sunY - sunR * 0.1 + off; y < sunY + sunR; y += gap) {
    g.fillRect(sunX - sunR, y, sunR * 2, stripH);
  }
  g.restore();
  g.save();
  g.globalAlpha = 0.25;
  g.shadowColor = COLORS.magenta;
  g.shadowBlur = 40;
  g.strokeStyle = COLORS.magenta;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(sunX, sunY, sunR + 3, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  const horizon = ch * 0.62;
  g.save();
  g.strokeStyle = COLORS.magenta;
  g.globalAlpha = 0.13;
  g.lineWidth = 1;
  for (let i = -12; i <= 12; i++) {
    g.beginPath();
    g.moveTo(cw / 2 + i * cw * 0.012, horizon);
    g.lineTo(cw / 2 + i * cw * 0.11, ch);
    g.stroke();
  }
  const phase = (G.time * 0.25) % 1;
  for (let j = 1; j <= 8; j++) {
    const f = (j + phase) / 8;
    const y = horizon + f * f * (ch - horizon);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(cw, y);
    g.stroke();
  }
  g.restore();

  for (const b of buildings) {
    const bx = b.x * cw;
    const bw = b.w * cw;
    const bh = b.h * ch;
    const by = ch - bh;
    g.fillStyle = '#0d0221';
    g.fillRect(bx, by, bw, bh);
    g.strokeStyle = 'rgba(157,78,221,0.35)';
    g.lineWidth = 1;
    g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    for (const w of b.wins) {
      g.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(G.time * 1.8 + w.p));
      g.fillStyle = w.c;
      g.fillRect(bx + w.x * bw, by + w.y * bh, Math.max(1.5, w.w * bw), Math.max(1.5, w.h * bh));
    }
  }
  g.globalAlpha = 1;

  const fontSize = Math.max(18, Math.min(42, Math.min(cw, ch) * 0.055));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const s of signs) {
    let alpha = 0.55 + 0.3 * Math.abs(Math.sin(G.time * 2.2 + s.s));
    if (s.s === 3 && Math.sin(G.time * 17 + s.s) > 0.96) alpha *= 0.15;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = s.c;
    g.shadowColor = s.c;
    g.shadowBlur = 18;
    g.font = fontSize + 'px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    const chars = [...s.t];
    for (let i = 0; i < chars.length; i++) {
      g.fillText(chars[i], s.x * cw, s.y * ch + i * fontSize * 1.2);
    }
    g.restore();
  }

  const beat = 1 - ((G.time * 92) / 60) % 1;
  g.globalAlpha = 0.05 * beat * beat;
  g.fillStyle = COLORS.magenta;
  g.fillRect(0, 0, cw, ch);
  g.globalAlpha = 1;
}

function drawTable() {
  g.save();
  g.beginPath();
  g.roundRect(6, 6, W - 12, H - 12, 20);
  g.fillStyle = 'rgba(7,3,20,0.86)';
  g.fill();
  g.shadowColor = COLORS.cyan;
  g.shadowBlur = 22;
  g.strokeStyle = 'rgba(0,240,255,0.55)';
  g.lineWidth = 2.5;
  g.stroke();
  g.restore();

  g.save();
  g.beginPath();
  g.roundRect(14, 14, W - 28, H - 28, 14);
  g.strokeStyle = 'rgba(255,43,214,0.22)';
  g.lineWidth = 1;
  g.stroke();
  g.globalAlpha = 0.05;
  g.strokeStyle = COLORS.cyan;
  for (let x = 50; x < W; x += 50) {
    g.beginPath();
    g.moveTo(x, 20);
    g.lineTo(x, H - 20);
    g.stroke();
  }
  for (let y = 50; y < H; y += 50) {
    g.beginPath();
    g.moveTo(20, y);
    g.lineTo(W - 20, y);
    g.stroke();
  }
  g.restore();

  g.save();
  g.globalAlpha = 0.05;
  g.fillStyle = COLORS.magenta;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '130px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  g.fillText('電脳', W / 2, 430);
  g.font = '34px "Press Start 2P", monospace';
  g.fillStyle = COLORS.cyan;
  g.fillText('FLIPPA', W / 2, 620);
  g.restore();

  g.save();
  g.globalAlpha = 0.12;
  g.strokeStyle = COLORS.cyan;
  g.lineWidth = 1.5;
  for (const trace of circuits) {
    g.beginPath();
    g.moveTo(trace[0][0], trace[0][1]);
    for (let i = 1; i < trace.length; i++) g.lineTo(trace[i][0], trace[i][1]);
    g.stroke();
    for (const p of trace) {
      g.beginPath();
      g.arc(p[0], p[1], 2.5, 0, Math.PI * 2);
      g.fillStyle = COLORS.cyan;
      g.fill();
    }
  }
  g.restore();

  const drainPulse = 0.05 + 0.05 * Math.abs(Math.sin(G.time * 3));
  const dg = g.createLinearGradient(0, 780, 0, H);
  dg.addColorStop(0, 'rgba(255,56,96,0)');
  dg.addColorStop(1, 'rgba(255,56,96,' + (drainPulse + 0.08) + ')');
  g.fillStyle = dg;
  g.fillRect(120, 780, 260, H - 780);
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
        neonLine(seg.ax, seg.ay, seg.bx, seg.by, COLORS.magenta, 5, 0.95);
        break;
      case 'wall':
        neonLine(seg.ax, seg.ay, seg.bx, seg.by, COLORS.cyan, 4, 0.9);
        break;
      case 'guide':
        neonLine(seg.ax, seg.ay, seg.bx, seg.by, COLORS.purple, 4, 0.9);
        break;
      case 'gate':
        neonLine(seg.ax, seg.ay, seg.bx, seg.by, COLORS.yellow, 3, 0.8, [7, 7]);
        break;
    }
  }

  for (const s of table.slings) {
    const [a, b, c] = s.points;
    g.save();
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineTo(c[0], c[1]);
    g.closePath();
    g.fillStyle = 'rgba(255,56,96,' + (0.1 + s.flash * 0.45) + ')';
    g.fill();
    g.restore();
    neonLine(a[0], a[1], b[0], b[1], COLORS.red, 5, 0.85 + s.flash * 0.15);
    neonLine(b[0], b[1], c[0], c[1], COLORS.red, 3, 0.55);
    neonLine(c[0], c[1], a[0], a[1], COLORS.red, 3, 0.55);
  }

  for (const bankName of ['neo', 'neon']) {
    for (const t of table.targets[bankName]) {
      const cx = t.ax;
      const cy = t.ay + 18;
      const scale = 1 + t.flash * 0.18;
      g.save();
      g.translate(cx, cy);
      g.scale(scale, scale);
      g.beginPath();
      g.roundRect(-11, -24, 22, 48, 5);
      if (t.lit) {
        g.fillStyle = t.color;
        g.shadowColor = t.color;
        g.shadowBlur = 20;
        g.fill();
        g.fillStyle = COLORS.ink;
      } else {
        g.fillStyle = 'rgba(20,10,40,0.92)';
        g.fill();
        g.strokeStyle = t.color;
        g.globalAlpha = 0.75;
        g.lineWidth = 2;
        g.stroke();
        g.globalAlpha = 1;
        g.fillStyle = t.color;
      }
      g.font = '19px "Press Start 2P", "Hiragino Kaku Gothic ProN", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t.letter, 0, 1);
      g.restore();
    }
    g.save();
    g.globalAlpha = 0.55;
    g.fillStyle = bankName === 'neo' ? COLORS.cyan : COLORS.magenta;
    g.font = '9px "Press Start 2P", monospace';
    g.textAlign = 'center';
    g.fillText(bankName === 'neo' ? 'N-E-O' : 'ネ-オ-ン', bankName === 'neo' ? 62 : 386, 582);
    g.restore();
  }

  const sp = table.spinner;
  const spCx = (sp.ax + sp.bx) / 2;
  const spCy = (sp.ay + sp.by) / 2;
  g.save();
  g.fillStyle = '#8a8fa8';
  for (const px of [sp.ax, sp.bx]) {
    g.beginPath();
    g.arc(px, sp.ay, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.translate(spCx, spCy);
  g.rotate(sp.angle);
  g.shadowColor = COLORS.orange;
  g.shadowBlur = 12 + sp.flash * 16;
  const sg = g.createLinearGradient(-30, 0, 30, 0);
  sg.addColorStop(0, COLORS.orange);
  sg.addColorStop(0.5, COLORS.yellow);
  sg.addColorStop(1, COLORS.orange);
  g.fillStyle = sg;
  g.fillRect(-30, -3.5, 60, 7);
  g.restore();

  for (const b of table.bumpers) {
    const pulse = 1 + 0.03 * Math.sin(G.time * 4 + b.phase) + b.flash * 0.12;
    const r = b.r * pulse;
    g.save();
    g.globalAlpha = 0.14 + b.flash * 0.3;
    g.fillStyle = b.color;
    g.beginPath();
    g.arc(b.x, b.y, r + 9, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.save();
    const bg = g.createRadialGradient(b.x - r * 0.3, b.y - r * 0.3, r * 0.15, b.x, b.y, r);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(0.35, b.color);
    bg.addColorStop(1, 'rgba(10,4,24,0.9)');
    g.fillStyle = bg;
    g.shadowColor = b.color;
    g.shadowBlur = 16 + b.flash * 22;
    g.beginPath();
    g.arc(b.x, b.y, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = b.color;
    g.lineWidth = 2.5;
    g.stroke();
    if (b.flash > 0) {
      g.globalAlpha = b.flash * 0.8;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(b.x, b.y, r + (1 - b.flash) * 24, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 0.9;
    g.fillStyle = COLORS.ink;
    g.font = '19px "Press Start 2P", "Hiragino Kaku Gothic ProN", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(b.symbol, b.x, b.y + 1);
    g.restore();
  }

  for (const p of table.posts) {
    g.save();
    const pg = g.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, p.r);
    pg.addColorStop(0, '#ffffff');
    pg.addColorStop(0.4, '#9adfff');
    pg.addColorStop(1, '#2a4a6a');
    g.fillStyle = pg;
    g.shadowColor = COLORS.cyan;
    g.shadowBlur = 8;
    g.beginPath();
    g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  for (const f of table.flippers) {
    const tx = f.px + Math.cos(f.angle) * f.len;
    const ty = f.py + Math.sin(f.angle) * f.len;
    if (Math.abs(f.omega) > 8) {
      const pa = f.angle - f.omega * 0.03;
      neonLine(f.px, f.py, f.px + Math.cos(pa) * f.len, f.py + Math.sin(pa) * f.len, COLORS.magenta, f.r * 1.5, 0.22);
    }
    g.save();
    g.lineCap = 'round';
    g.shadowColor = COLORS.orange;
    g.shadowBlur = 16;
    const fg = g.createLinearGradient(f.px, f.py, tx, ty);
    fg.addColorStop(0, '#ff9f1c');
    fg.addColorStop(1, '#ffe66d');
    g.strokeStyle = fg;
    g.lineWidth = f.r * 2;
    g.beginPath();
    g.moveTo(f.px, f.py);
    g.lineTo(tx, ty);
    g.stroke();
    g.restore();
    g.save();
    g.fillStyle = '#1a1030';
    g.strokeStyle = COLORS.orange;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(f.px, f.py, 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }

  const p = table.plunger;
  const charge = Math.max(G.plungerCharge, plungerDragCharge);
  g.save();
  g.fillStyle = 'rgba(0,240,255,0.045)';
  g.fillRect(p.laneMinX, p.topY, p.laneMaxX - p.laneMinX, p.floorY - p.topY);
  if (G.state === 'ready') {
    g.globalAlpha = 0.35 + 0.3 * Math.abs(Math.sin(G.time * 5));
    g.fillStyle = COLORS.cyan;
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
  const rodGrad = g.createLinearGradient(0, rodTop, 0, 892);
  rodGrad.addColorStop(0, '#e8ecff');
  rodGrad.addColorStop(1, '#5a5f7a');
  g.fillStyle = rodGrad;
  g.fillRect(p.x - 7, rodTop, 14, 892 - rodTop);
  g.fillStyle = '#1a1030';
  g.strokeStyle = COLORS.yellow;
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(p.x - 16, 884, 32, 9, 3);
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.fillRect(462, 690, 9, 160);
  g.strokeStyle = 'rgba(255,230,109,0.5)';
  g.lineWidth = 1;
  g.strokeRect(462, 690, 9, 160);
  if (charge > 0.01) {
    const cg = g.createLinearGradient(0, 850, 0, 690);
    cg.addColorStop(0, COLORS.green);
    cg.addColorStop(0.6, COLORS.yellow);
    cg.addColorStop(1, COLORS.red);
    g.fillStyle = cg;
    g.fillRect(462, 850 - 160 * charge, 9, 160 * charge);
  }
  g.restore();
}

function drawBall() {
  if (!ball) return;
  const n = ball.trail.length;
  for (let i = 0; i < n; i++) {
    const t = ball.trail[i];
    g.globalAlpha = (i / n) * 0.22;
    g.fillStyle = COLORS.cyan;
    g.beginPath();
    g.arc(t.x, t.y, ball.r * (0.25 + (0.75 * i) / n), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.save();
  g.shadowColor = COLORS.cyan;
  g.shadowBlur = 18;
  const bg = g.createRadialGradient(ball.x - 3, ball.y - 3, 1.5, ball.x, ball.y, ball.r);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.45, '#9adfff');
  bg.addColorStop(1, '#2a6f9e');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.globalAlpha = 0.85;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(ball.x - 3, ball.y - 3, 2.2, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
}

function drawParticles() {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const p of G.particles) {
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.fillStyle = p.color;
    g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  g.restore();
}

function drawPopups() {
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '12px "Press Start 2P", monospace';
  for (const p of G.popups) {
    g.globalAlpha = Math.max(0, p.life / p.max);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(5,1,15,0.9)';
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
  const pop = 1 + 0.45 * Math.exp(-age * 9);
  const alpha = age > 1.5 ? Math.max(0, 1 - (age - 1.5) / 0.5) : 1;
  const jitter = age < 0.25 ? (Math.random() - 0.5) * 7 : 0;
  g.save();
  g.translate(W / 2, 320);
  g.scale(pop, pop);
  g.globalAlpha = alpha;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '27px "Press Start 2P", "Hiragino Kaku Gothic ProN", monospace';
  g.fillStyle = COLORS.magenta;
  g.fillText(G.banner.text, -3 + jitter, 0);
  g.fillStyle = COLORS.cyan;
  g.fillText(G.banner.text, 3 - jitter, 0);
  g.shadowColor = G.banner.color;
  g.shadowBlur = 22;
  g.fillStyle = '#ffffff';
  g.fillText(G.banner.text, 0, 0);
  if (G.banner.sub) {
    g.shadowBlur = 10;
    g.font = '11px "Press Start 2P", monospace';
    g.fillStyle = G.banner.color;
    g.fillText(G.banner.sub, 0, 34);
  }
  g.restore();
}

function drawFX() {
  if (G.flash > 0.01) {
    g.globalAlpha = Math.min(0.35, G.flash * 0.3);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  }
  g.save();
  g.globalAlpha = 0.05;
  g.fillStyle = '#000000';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  g.restore();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function render() {
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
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
