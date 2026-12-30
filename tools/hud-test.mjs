import { readFileSync } from 'node:fs';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log('PASS ' + name);
  } else {
    failures++;
    console.log('FAIL ' + name + (detail ? ' :: ' + detail : ''));
  }
}

const src = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');

function extract(startAnchor, endAnchor) {
  const i = src.indexOf(startAnchor);
  const j = src.indexOf(endAnchor, i);
  if (i < 0 || j < 0) throw new Error('ancre introuvable: ' + startAnchor);
  return src.slice(i, j);
}

const setTextSrc = extract('function setText(el, v) {', '\n}\n') + '\n}\n';
const hudSrc = extract('let lastBonusPct = -1;', 'let last = performance.now();');

function makeEl() {
  const classes = new Set();
  const el = {
    textContent: '',
    style: {},
    offsetWidth: 0,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : force;
        if (on) classes.add(c);
        else classes.delete(c);
        return on;
      },
    },
    _classes: classes,
  };
  el.parentElement = makeEl.ok ? makeEl() : null;
  return el;
}
makeEl.ok = false;

function makeBlock() {
  const block = makeEl();
  const value = makeEl();
  value.parentElement = block;
  return { block, value };
}

const score = makeBlock();
const high = makeBlock();
const balls = makeBlock();
const level = makeBlock();
const jackpot = makeBlock();
const ui = {
  score: score.value,
  high: high.value,
  balls: balls.value,
  level: level.value,
  jackpot: jackpot.value,
  save: makeEl(),
  multi: makeEl(),
  bonusBar: makeEl(),
  bonusFill: makeEl(),
  bonusLabel: makeEl(),
  plungerFill: makeEl(),
};

const G = {
  state: 'play',
  score: 0,
  high: 0,
  balls: 5,
  level: 1,
  jackpot: 5000,
  nextBonus: 20000,
  time: 0,
  ballSaveUntil: 0,
  paused: false,
  plungerCharge: 0,
};
const ballsInPlay = [{}];

const factory = new Function(
  'ui', 'G', 'ballsInPlay', 'plungerDragCharge',
  setTextSrc + hudSrc + '\nreturn { updateHud, getState: () => ({ hudScoreShown, prevHudBalls, prevHudLevel, prevHudJackpot, prevHudHigh, lastBonusPct }) };'
);
const { updateHud, getState } = factory(ui, G, ballsInPlay, 0);

function frames(n, dt = 1 / 60) {
  for (let i = 0; i < n; i++) {
    G.time += dt;
    updateHud(dt);
  }
}

ui.score.textContent = '0';
frames(5);
check('hud: score initial affine', ui.score.textContent === '0', ui.score.textContent);

G.score = 1000;
updateHud(1 / 60);
const midRoll = Number(ui.score.textContent);
check('hud: score roule progressivement', midRoll > 0 && midRoll < 1000, 'mid=' + midRoll);
check('hud: bloc score lumine pendant le roll', score.block.classList.contains('hud-scoring'));
frames(120);
check('hud: score converge vers la cible', Number(ui.score.textContent) === 1000, ui.score.textContent);
check('hud: luminosite score retiree apres convergence', !score.block.classList.contains('hud-scoring'));

G.balls = 4;
updateHud(1 / 60);
check('hud: perte de bille -> animation hud-lose', balls.block.classList.contains('hud-lose'));
G.balls = 2;
updateHud(1 / 60);
check('hud: 2 billes ou moins -> alerte danger', balls.block.classList.contains('hud-danger'));
G.state = 'title';
updateHud(1 / 60);
check('hud: alerte danger desactivee hors jeu', !balls.block.classList.contains('hud-danger'));
G.state = 'play';

G.level = 2;
updateHud(1 / 60);
check('hud: montee de niveau -> animation hud-levelup', level.block.classList.contains('hud-levelup'));

G.jackpot = 9000;
updateHud(1 / 60);
check('hud: jackpot en hausse -> bump', jackpot.block.classList.contains('hud-bump'));
check('hud: jackpot eleve -> pulsation active', jackpot.value.classList.contains('hud-jp-pulse'));
check('hud: duree de pulsation definie', typeof jackpot.value.style.animationDuration === 'string' && jackpot.value.style.animationDuration.endsWith('s'), jackpot.value.style.animationDuration);
G.jackpot = 5000;
updateHud(1 / 60);
check('hud: jackpot collecte -> animation hud-jackpot-hit', jackpot.block.classList.contains('hud-jackpot-hit'));
check('hud: pulsation jackpot coupee sous le seuil', !jackpot.value.classList.contains('hud-jp-pulse'));

G.high = 500;
G.score = 600;
updateHud(1 / 60);
check('hud: nouveau record -> bump', high.block.classList.contains('hud-bump'));

G.score = 17000;
frames(3);
check('hud: barre bonus proche -> hud-close', ui.bonusBar.classList.contains('hud-close'), 'pct=' + getState().lastBonusPct);
G.nextBonus = 40000;
frames(3);
check('hud: multibill déclenchée -> flash barre bonus', ui.bonusBar.classList.contains('hud-bonus-flash'));
check('hud: hud-close retire après reset', !ui.bonusBar.classList.contains('hud-close'));

ballsInPlay.push({});
updateHud(1 / 60);
check('hud: multibill -> indicateur visible x2', !ui.multi.classList.contains('hidden') && ui.multi.textContent === 'EN JEU x2', ui.multi.textContent);
ballsInPlay.pop();
updateHud(1 / 60);
check('hud: retour bille simple -> indicateur cache', ui.multi.classList.contains('hidden'));

G.ballSaveUntil = G.time + 5;
updateHud(1 / 60);
check('hud: bille sauvegardee -> badge visible', !ui.save.classList.contains('hidden'));

if (failures > 0) {
  console.log('\n' + failures + ' echec(s)');
  process.exit(1);
} else {
  console.log('\nTous les tests HUD passent');
}
