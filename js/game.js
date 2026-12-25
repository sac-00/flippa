import { W, COLORS, buildTable } from './table.js';
import { createBall, stepBall, updateFlipper, launchVelocity, PHYS_DT } from './physics.js';
import { AudioEngine } from './audio.js';
import { createView3d } from './render3d.js';

const glCanvas = document.getElementById('glcanvas');
const fxCanvas = document.getElementById('fxcanvas');
const fx = fxCanvas.getContext('2d');
const audio = new AudioEngine();

const ui = {
  score: document.getElementById('hud-score'),
  high: document.getElementById('hud-high'),
  balls: document.getElementById('hud-balls'),
  level: document.getElementById('hud-level'),
  save: document.getElementById('hud-save'),
  multi: document.getElementById('hud-multi'),
  jackpot: document.getElementById('hud-jackpot'),
  bonusBar: document.getElementById('bonus-bar'),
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
  webglError: document.getElementById('webgl-error'),
};

let view3d = null;
try {
  view3d = createView3d(glCanvas);
} catch (e) {
  ui.webglError.classList.remove('hidden');
}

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
  jackpot: 5000,
  dropResetAt: 0,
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

if (view3d) view3d.rebuild(table);

let fxW = 1;
let fxH = 1;
let fxDpr = 1;
function resizeFx() {
  fxDpr = Math.min(window.devicePixelRatio || 1, 2);
  fxW = fxCanvas.clientWidth || 1;
  fxH = fxCanvas.clientHeight || 1;
  fxCanvas.width = Math.round(fxW * fxDpr);
  fxCanvas.height = Math.round(fxH * fxDpr);
}
window.addEventListener('resize', () => {
  if (view3d) view3d.resize();
  resizeFx();
});
resizeFx();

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

function addScoreRaw(pts, x, y, color) {
  G.score += pts;
  if (x !== undefined) popup('+' + pts, x, y, color || COLORS.white);
  while (G.score >= G.nextBonus) awardMultiball();
  return pts;
}

function addScore(base, x, y, color) {
  return addScoreRaw(base * G.level, x, y, color);
}

function awardMultiball() {
  G.bonusCount += 1;
  G.nextBonus += 20000 + 10000 * G.bonusCount;
  if (G.state === 'play' && ballsInPlay.length > 0 && ballsInPlay.length < 6) {
    const toAdd = Math.min(ballsInPlay.length, 6 - ballsInPlay.length);
    for (let i = 0; i < toAdd; i++) {
      const nb = createBall(224 + (Math.random() - 0.5) * 70, 150 + Math.random() * 50);
      nb.vx = (Math.random() - 0.5) * 260;
      nb.vy = 60 + Math.random() * 140;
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
    G.jackpot = Math.min(99999, G.jackpot + 1000);
    addScore(500, x, y - 18, t.color);
    audio.target();
    spawnParticles(x, y, 18, t.color, 240);
    G.flash = Math.max(G.flash, 0.22);
    vibrate(20);
    if (bank.every((b) => b.lit)) {
      G.jackpot = Math.min(99999, G.jackpot + 2500);
      addScore(5000, W / 2, 300, COLORS.amber);
      banner(t.bank === 'orb' ? 'BANQUE ORB !' : 'BANQUE TER !', COLORS.amber, '+5000 x NIVEAU ' + G.level);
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

function hitDropTarget(t, x, y) {
  if (!t.up) return;
  t.up = false;
  G.jackpot = Math.min(99999, G.jackpot + 500);
  addScore(750, x, y - 18, t.color);
  audio.target();
  spawnParticles(x, y, 16, t.color, 220);
  G.flash = Math.max(G.flash, 0.2);
  vibrate(20);
  if (table.dropBank.every((b) => !b.up)) {
    G.jackpot = Math.min(99999, G.jackpot + 2500);
    addScore(3000, W / 2, 300, COLORS.amber);
    banner('BANQUE DROP !', COLORS.amber, '+3000 x NIVEAU ' + G.level);
    audio.jackpot();
    fireworks();
    G.dropResetAt = G.time + 3;
  }
}

function handleEvents(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'bumper':
        G.jackpot = Math.min(99999, G.jackpot + 250);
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
        ev.obj.angle += 1.4;
        addScore(100, ev.x, ev.y - 14, COLORS.amber);
        audio.spinner();
        spawnParticles(ev.x, ev.y, 6, COLORS.amber, 150);
        break;
      case 'drop':
        hitDropTarget(ev.obj, ev.x, ev.y);
        break;
      case 'saucer': {
        const b = ev.ball;
        if (!b || b.held) break;
        b.held = true;
        b.heldUntil = G.time + 1.4;
        b.vx = 0;
        b.vy = 0;
        b.x = ev.obj.x;
        b.y = ev.obj.y;
        ev.obj._coolUntil = G.time + 2.5;
        const award = G.jackpot;
        G.jackpot = 5000;
        addScoreRaw(award, ev.obj.x, ev.obj.y - 34, COLORS.amber);
        banner('JACKPOT !', COLORS.amber, '+' + award + ' PTS');
        audio.jackpot();
        fireworks();
        G.flash = Math.max(G.flash, 0.6);
        vibrate([60, 40, 80]);
        break;
      }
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
    if (b.held) continue;
    if (b.y > table.drainY && b.x < 424) {
      drainBall(b);
    } else if (b.x < -30 || b.x > 530 || b.y < -150 || b.y > 1000) {
      removeBall(b);
      if (ballsInPlay.length === 0) respawnBall();
    }
  }
}

function gravityScale() {
  return 1 + 0.05 * (G.level - 1);
}

function recatch(b) {
  if (G.state !== 'play') return;
  if (b.x < 424) {
    b.laneLaunches = 0;
    return;
  }
  if (b.x > 428 && b.y > 795 && Math.hypot(b.vx, b.vy) < 90) {
    if (ballsInPlay.length === 1) {
      b.x = table.spawn.x;
      b.y = table.spawn.y;
      b.vx = 0;
      b.vy = 0;
      b.trail.length = 0;
      b.laneLaunches = 0;
      G.state = 'ready';
      G.plungerCharge = 0;
      plungerDragCharge = 0;
    } else {
      b.laneLaunches = (b.laneLaunches || 0) + 1;
      if (b.laneLaunches >= 3) {
        b.laneLaunches = 0;
        b.x = 224;
        b.y = 180;
        b.vx = (Math.random() - 0.5) * 260;
        b.vy = 60 + Math.random() * 140;
        b.trail.length = 0;
        banner('BILLE RELANCÉE', COLORS.ice);
        spawnParticles(b.x, b.y, 12, COLORS.ice, 180);
        audio.launch(0.8);
      } else {
        b.vy = launchVelocity(1, 900 * gravityScale());
        b.vx = (Math.random() - 0.5) * 24;
        spawnParticles(b.x, b.y + 12, 8, COLORS.ice, 140);
        audio.launch(0.75);
      }
    }
  }
}

function antiStuck(b, dt) {
  if (G.state !== 'play') return;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp < 25) {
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
  b.vy = launchVelocity(charge, 900 * gravityScale());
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
  if (view3d) view3d.rebuild(table);
  setText(ui.titleSeed, G.seed);
  setText(ui.finalSeed, G.seed);
  G.score = 0;
  G.balls = 5;
  G.level = 1;
  G.elapsed = 0;
  G.nextBonus = 20000;
  G.bonusCount = 0;
  G.jackpot = 5000;
  G.dropResetAt = 0;
  hudScoreShown = 0;
  setText(ui.score, 0);
  prevHudBalls = -1;
  prevHudLevel = -1;
  prevHudJackpot = -1;
  prevHudHigh = -1;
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
  for (const sp of table.spinners) sp.angle *= Math.exp(-dt * 1.8);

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
  if (G.dropResetAt && G.time >= G.dropResetAt) {
    for (const t of table.dropBank) t.up = true;
    G.dropResetAt = 0;
  }

  const playing = G.state === 'play' || G.state === 'ready';
  if (!playing || G.paused) {
    updateFlipper(table.flippers[0], dt, input.left && !G.paused);
    updateFlipper(table.flippers[1], dt, input.right && !G.paused);
  }
  if (!playing || G.paused) return;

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
      gravity: 900 * gravityScale(),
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
    for (let i = 0; i < steps; i++) {
      updateFlipper(table.flippers[0], h, input.left);
      updateFlipper(table.flippers[1], h, input.right);
      for (const b of ballsInPlay) {
        if (b.held) continue;
        stepBall(b, h, world, events);
      }
    }
    for (const b of ballsInPlay) {
      if (b.held) {
        if (G.time >= b.heldUntil) {
          b.held = false;
          b.vy = -(650 + Math.random() * 150);
          b.vx = (Math.random() - 0.5) * 240;
          spawnParticles(b.x, b.y, 14, COLORS.amber, 200);
          audio.launch(0.6);
        }
        continue;
      }
      b.rot += Math.hypot(b.vx, b.vy) * dt * 0.04;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 14) b.trail.shift();
    }
    handleEvents(events);
    for (const b of [...ballsInPlay]) {
      if (b.held) continue;
      recatch(b);
      antiStuck(b, dt);
    }
    checkDrain();
  }
}

function chamferPts(x, y, w, h, c) {
  return [
    [x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c],
    [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c],
  ];
}

function tracePts(pts) {
  fx.beginPath();
  fx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) fx.lineTo(pts[i][0], pts[i][1]);
  fx.closePath();
}

function drawBannerFx() {
  if (!G.banner || !view3d) return;
  const age = G.time - G.banner.start;
  if (age > 2) return;
  const pop = 1 + 0.35 * Math.exp(-age * 9);
  const alpha = age > 1.5 ? Math.max(0, 1 - (age - 1.5) / 0.5) : 1;
  const jitter = age < 0.25 ? (Math.random() - 0.5) * 6 : 0;
  const topEdge = view3d.project(W / 2, 0, 30);
  const barRect = ui.bonusFill.parentElement.getBoundingClientRect();
  let hudBottom = barRect.bottom + 18;
  if (!ui.multi.classList.contains('hidden')) {
    hudBottom = Math.max(hudBottom, ui.multi.getBoundingClientRect().bottom + 8);
  }
  const baseH = G.banner.sub ? 88 : 60;
  let scale = Math.min(1.2, Math.max(0.62, fxW / 620));
  const gap = topEdge.y - hudBottom;
  if (gap < baseH * scale + 20) {
    scale = Math.min(scale, Math.max(0.45, (gap - 12) / baseH));
  }
  const bw = Math.max(260, G.banner.text.length * 24 + 48) * scale;
  const bh = baseH * scale;
  const anchorY = gap >= bh + 20 ? hudBottom + gap / 2 : Math.max(bh / 2 + 6, topEdge.y - bh / 2 - 10);
  fx.save();
  fx.translate(fxW / 2 + jitter, anchorY);
  fx.scale(pop, pop);
  fx.globalAlpha = alpha;
  tracePts(chamferPts(-bw / 2, -bh / 2, bw, bh, 12 * scale));
  fx.fillStyle = 'rgba(5,8,15,0.85)';
  fx.fill();
  fx.strokeStyle = G.banner.color;
  fx.lineWidth = 2.5;
  fx.stroke();
  fx.strokeStyle = '#4a6b85';
  fx.lineWidth = 1;
  tracePts(chamferPts(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10, 8 * scale));
  fx.stroke();
  fx.textAlign = 'center';
  fx.textBaseline = 'middle';
  fx.font = Math.round(24 * scale) + 'px "Press Start 2P", monospace';
  fx.lineWidth = 5;
  fx.strokeStyle = '#05080f';
  fx.strokeText(G.banner.text, 0, G.banner.sub ? -12 * scale : 0);
  fx.fillStyle = G.banner.color;
  fx.fillText(G.banner.text, 0, G.banner.sub ? -12 * scale : 0);
  if (G.banner.sub) {
    fx.font = Math.round(10 * scale) + 'px "Press Start 2P", monospace';
    fx.lineWidth = 4;
    fx.strokeStyle = '#05080f';
    fx.strokeText(G.banner.sub, 0, 24 * scale);
    fx.fillStyle = '#cfe8ff';
    fx.fillText(G.banner.sub, 0, 24 * scale);
  }
  fx.restore();
}

function drawFx() {
  if (!view3d) return;
  fx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
  fx.clearRect(0, 0, fxW, fxH);
  for (const p of G.particles) {
    const q = view3d.project(p.x, p.y, p.pz);
    if (!q.visible) continue;
    fx.globalAlpha = Math.max(0, p.life / p.max);
    fx.fillStyle = p.color;
    fx.fillRect(q.x - p.size / 2, q.y - p.size / 2, p.size, p.size);
  }
  fx.globalAlpha = 1;
  fx.textAlign = 'center';
  fx.textBaseline = 'middle';
  fx.font = '12px "Press Start 2P", monospace';
  for (const p of G.popups) {
    const q = view3d.project(p.x, p.y, 34);
    if (!q.visible) continue;
    fx.globalAlpha = Math.max(0, p.life / p.max);
    fx.lineWidth = 3;
    fx.strokeStyle = '#05080f';
    fx.strokeText(p.text, q.x, q.y);
    fx.fillStyle = p.color;
    fx.fillText(p.text, q.x, q.y);
  }
  fx.globalAlpha = 1;
  drawBannerFx();
  if (G.flash > 0.01) {
    fx.globalAlpha = Math.min(0.18, G.flash * 0.18);
    fx.fillStyle = '#ffffff';
    fx.fillRect(0, 0, fxW, fxH);
    fx.globalAlpha = 1;
  }
}

let lastBonusPct = -1;
let lastPlungerPct = -1;
let hudScoreShown = 0;
let prevHudBalls = -1;
let prevHudLevel = -1;
let prevHudJackpot = -1;
let prevHudHigh = -1;

function restartAnim(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function updateHud(dt) {
  const playing = G.state === 'play' || G.state === 'ready';
  const k = 1 - Math.exp(-(dt || 0.016) * 14);
  if (hudScoreShown !== G.score) {
    hudScoreShown += (G.score - hudScoreShown) * k;
    if (Math.abs(G.score - hudScoreShown) < 1) hudScoreShown = G.score;
    setText(ui.score, Math.round(hudScoreShown));
  }
  ui.score.parentElement.classList.toggle('hud-scoring', hudScoreShown !== G.score);
  const high = Math.max(G.high, G.score);
  if (high !== prevHudHigh) {
    if (prevHudHigh >= 0 && high > prevHudHigh) restartAnim(ui.high.parentElement, 'hud-bump');
    prevHudHigh = high;
  }
  setText(ui.high, high);
  if (G.balls !== prevHudBalls) {
    if (prevHudBalls >= 0 && G.balls < prevHudBalls) restartAnim(ui.balls.parentElement, 'hud-lose');
    prevHudBalls = G.balls;
  }
  setText(ui.balls, G.balls);
  ui.balls.parentElement.classList.toggle('hud-danger', playing && !G.paused && G.balls <= 2);
  if (G.level !== prevHudLevel) {
    if (prevHudLevel >= 0 && G.level > prevHudLevel) restartAnim(ui.level.parentElement, 'hud-levelup');
    prevHudLevel = G.level;
  }
  setText(ui.level, G.level);
  if (G.jackpot !== prevHudJackpot) {
    if (prevHudJackpot >= 0) {
      if (G.jackpot < prevHudJackpot) restartAnim(ui.jackpot.parentElement, 'hud-jackpot-hit');
      else restartAnim(ui.jackpot.parentElement, 'hud-bump');
    }
    prevHudJackpot = G.jackpot;
  }
  setText(ui.jackpot, G.jackpot);
  ui.jackpot.classList.toggle('hud-jp-pulse', playing && !G.paused && G.jackpot > 8000);
  const jpDur = (1.6 - Math.min(1, G.jackpot / 60000) * 1.1).toFixed(2) + 's';
  if (ui.jackpot._dur !== jpDur) {
    ui.jackpot._dur = jpDur;
    ui.jackpot.style.animationDuration = jpDur;
  }
  const saveOn = playing && G.time < G.ballSaveUntil && !G.paused;
  ui.save.classList.toggle('hidden', !saveOn);
  const multi = ballsInPlay.length;
  const multiOn = multi > 1 && playing && !G.paused;
  ui.multi.classList.toggle('hidden', !multiOn);
  if (multiOn) setText(ui.multi, 'EN JEU x' + multi);
  const pct = Math.min(100, (G.score / G.nextBonus) * 100);
  if (Math.abs(pct - lastBonusPct) > 0.5) {
    if (lastBonusPct > 30 && pct < lastBonusPct - 20) restartAnim(ui.bonusBar, 'hud-bonus-flash');
    lastBonusPct = pct;
    ui.bonusFill.style.width = pct + '%';
    setText(ui.bonusLabel, 'PROCHAIN : MULTIBILL x2');
  }
  ui.bonusBar.classList.toggle('hud-close', playing && !G.paused && pct >= 80);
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
  if (view3d) {
    const charge = Math.max(G.plungerCharge, plungerDragCharge);
    view3d.sync(table, { time: G.time, charge, gameState: G.state, balls: ballsInPlay, jackpot: G.jackpot }, G.paused ? 0 : dt);
    view3d.render(dt, G.paused ? 0 : G.shake);
    drawFx();
  }
  updateHud(dt);
}

setText(ui.high, G.high);
setText(ui.titleHigh, G.high);
setText(ui.titleSeed, G.seed);
setText(ui.finalSeed, G.seed);
ui.mute.classList.toggle('off', audio.muted);
ui.mute.textContent = audio.muted ? '✕' : '♪';
requestAnimationFrame(frame);
