import { buildTable } from '../js/table.js';
import { createBall, stepBall, updateFlipper, PHYS_DT } from '../js/physics.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log('PASS ' + name);
  } else {
    failures++;
    console.log('FAIL ' + name + (detail ? ' :: ' + detail : ''));
  }
}

function makeWorld(table, now, level = 1) {
  return {
    gravity: 900 * (1 + 0.05 * (level - 1)),
    speedCap: 1500 + 60 * (level - 1),
    kickScale: 1 + 0.06 * (level - 1),
    segments: table.segments,
    circles: table.circles,
    flippers: table.flippers,
    now,
  };
}

function simulate(table, ball, seconds, opts = {}) {
  const dt = PHYS_DT;
  const steps = Math.round(seconds / dt);
  const events = [];
  let now = opts.now || 0;
  let stuckTime = 0;
  let seedRand = 987;
  const rnd = () => {
    seedRand = (seedRand * 16807) % 2147483647;
    return seedRand / 2147483647;
  };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let minVy = 0;
  let drained = false;
  let drainTime = -1;
  const counts = {};
  for (let i = 0; i < steps; i++) {
    now += dt;
    if (opts.onStep) opts.onStep(i * dt, now);
    const world = makeWorld(table, now, opts.level || 1);
    stepBall(ball, dt, world, events);
    for (const ev of events) counts[ev.type] = (counts[ev.type] || 0) + 1;
    events.length = 0;
    if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y) || !Number.isFinite(ball.vx) || !Number.isFinite(ball.vy)) {
      return { nan: true, counts };
    }
    minX = Math.min(minX, ball.x);
    maxX = Math.max(maxX, ball.x);
    minY = Math.min(minY, ball.y);
    maxY = Math.max(maxY, ball.y);
    minVy = Math.min(minVy, ball.vy);
    if (opts.antiStuck) {
      const sp = Math.hypot(ball.vx, ball.vy);
      if (ball.x < 424 && sp < 25) {
        stuckTime += dt;
        if (stuckTime > 3) {
          stuckTime = 0;
          ball.vx += (rnd() - 0.5) * 360;
          ball.vy -= 260;
        }
      } else {
        stuckTime = 0;
      }
    }
    if (!drained && ball.y > table.drainY && ball.x < 424) {
      drained = true;
      drainTime = i * dt;
      if (opts.stopOnDrain) break;
    }
  }
  return { nan: false, minX, maxX, minY, maxY, minVy, drained, drainTime, counts, ball };
}

{
  const table = buildTable();
  check('plateau: 3+ bumpers', table.bumpers.length >= 3, 'count=' + table.bumpers.length);
  const ball = createBall(224, 200);
  const r = simulate(table, ball, 90, { stopOnDrain: true, antiStuck: true });
  check('drop: pas de NaN', !r.nan);
  check('drop: reste dans les bornes', r.minX > -40 && r.maxX < 540 && r.minY > -160 && r.maxY < 1010,
    `x[${r.minX?.toFixed(1)},${r.maxX?.toFixed(1)}] y[${r.minY?.toFixed(1)},${r.maxY?.toFixed(1)}]`);
  check('drop: finit par drainer', r.drained, 'drainTime=' + r.drainTime);
  const totalHits = Object.values(r.counts).reduce((a, b) => a + b, 0);
  check('drop: rencontre des elements', totalHits > 3, JSON.stringify(r.counts));
  console.log('  drop drainTime=' + r.drainTime?.toFixed(2) + 's counts=' + JSON.stringify(r.counts));
}

for (const side of ['left', 'right']) {
  const table = buildTable();
  const f = table.flippers[side === 'left' ? 0 : 1];
  const ball = createBall(side === 'left' ? 185 : 263, 690);
  const r = simulate(table, ball, 4, {
    onStep: (t) => updateFlipper(f, PHYS_DT, t > 0.35 && t < 0.9),
  });
  check('flipper ' + side + ': pas de NaN', !r.nan);
  check('flipper ' + side + ': propulse la bille vers le haut', r.minVy < -450, 'minVy=' + r.minVy.toFixed(1));
  console.log('  flipper ' + side + ' minVy=' + r.minVy.toFixed(1));
}

{
  const table = buildTable();
  const ball = createBall(table.spawn.x, table.spawn.y);
  ball.vy = -(820 + 620 * 1.0);
  const r = simulate(table, ball, 5);
  check('plunge fort: pas de NaN', !r.nan);
  check('plunge fort: atteint le haut', r.minY < 200, 'minY=' + r.minY.toFixed(1));
  check('plunge fort: entre dans le plateau', r.minX < 424, 'minX=' + r.minX.toFixed(1));
  console.log('  plunge fort minY=' + r.minY.toFixed(1) + ' minX=' + r.minX.toFixed(1));
}

{
  const table = buildTable();
  const ball = createBall(table.spawn.x, table.spawn.y);
  ball.vy = -(820 + 620 * 0.2);
  const r = simulate(table, ball, 6);
  check('plunge faible: pas de NaN', !r.nan);
  check('plunge faible: retombe dans la lane', r.ball.x > 424 && r.ball.y > 780,
    `x=${r.ball.x.toFixed(1)} y=${r.ball.y.toFixed(1)}`);
  check('plunge faible: bille quasi arretee', Math.hypot(r.ball.vx, r.ball.vy) < 90,
    'v=' + Math.hypot(r.ball.vx, r.ball.vy).toFixed(1));
  console.log('  plunge faible final x=' + r.ball.x.toFixed(1) + ' y=' + r.ball.y.toFixed(1));
}

{
  const table = buildTable();
  const ball = createBall(390, 170);
  ball.vx = 260;
  ball.vy = 120;
  let enteredLane = false;
  const r = simulate(table, ball, 3, {
    onStep: () => {
      if (ball.x > 440 && ball.y > 300) enteredLane = true;
    },
  });
  check('gate: pas de NaN', !r.nan);
  check('gate: empeche l entree dans la lane', !enteredLane);
}

{
  const table = buildTable();
  const ball = createBall(table.spawn.x, table.spawn.y);
  const r = simulate(table, ball, 5);
  const speed = Math.hypot(r.ball.vx, r.ball.vy);
  check('repos: stable sur la tirette', speed < 60 && r.ball.y > 820 && r.ball.y < 862,
    `y=${r.ball.y.toFixed(1)} v=${speed.toFixed(1)}`);
}

{
  const table = buildTable();
  const ball = createBall(table.spawn.x, table.spawn.y);
  let drained = 0;
  let bumpers = 0;
  let slings = 0;
  let targets = 0;
  let now = 0;
  let pressLeft = false;
  let pressRight = false;
  let nextSwitch = 0;
  let launchAt = 0;
  let stuckTime = 0;
  let seedRand = 123;
  const rnd = () => {
    seedRand = (seedRand * 16807) % 2147483647;
    return seedRand / 2147483647;
  };
  const dt = PHYS_DT;
  const steps = Math.round(180 / dt);
  let outOfBounds = null;
  ball.vy = -1440;
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    now += dt;
    if (t >= nextSwitch) {
      pressLeft = rnd() < 0.4;
      pressRight = rnd() < 0.4;
      nextSwitch = t + 0.4 + rnd() * 1.2;
    }
    updateFlipper(table.flippers[0], dt, pressLeft);
    updateFlipper(table.flippers[1], dt, pressRight);
    const world = makeWorld(table, now, 1 + Math.floor(t / 60));
    const events = [];
    stepBall(ball, dt, world, events);
    for (const ev of events) {
      if (ev.type === 'bumper') bumpers++;
      if (ev.type === 'sling') slings++;
      if (ev.type === 'target') targets++;
    }
    if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y)) {
      outOfBounds = 'NaN at t=' + t.toFixed(2);
      break;
    }
    if (ball.x < -40 || ball.x > 540 || ball.y < -160 || ball.y > 1010) {
      outOfBounds = `t=${t.toFixed(2)} x=${ball.x.toFixed(1)} y=${ball.y.toFixed(1)}`;
      break;
    }
    if (ball.y > table.drainY && ball.x < 424) {
      drained++;
      ball.x = table.spawn.x;
      ball.y = table.spawn.y;
      ball.vx = 0;
      ball.vy = 0;
      launchAt = t + 0.5;
      stuckTime = 0;
    }
    if (!launchAt && ball.x > 428 && ball.y > 795 && Math.hypot(ball.vx, ball.vy) < 90) {
      launchAt = t + 0.4;
    }
    if (launchAt && t >= launchAt && ball.x > 424 && Math.hypot(ball.vx, ball.vy) < 60) {
      ball.vy = -(820 + 620 * (0.5 + rnd() * 0.5));
      launchAt = 0;
    }
    const sp = Math.hypot(ball.vx, ball.vy);
    if (ball.x < 424 && sp < 25 && !launchAt) {
      stuckTime += dt;
      if (stuckTime > 3) {
        stuckTime = 0;
        ball.vx += (rnd() - 0.5) * 360;
        ball.vy -= 260;
      }
    } else {
      stuckTime = 0;
    }
  }
  check('soak 180s: pas de sortie de bornes', !outOfBounds, outOfBounds || '');
  check('soak 180s: drains observes', drained > 0, 'drains=' + drained);
  check('soak 180s: bumpers touches', bumpers > 0, 'bumpers=' + bumpers);
  console.log(`  soak: drains=${drained} bumpers=${bumpers} slings=${slings} targets=${targets}`);
}

{
  const counts = new Set();
  for (let seed = 1; seed <= 40; seed++) counts.add(buildTable(seed).bumpers.length);
  check('seed: variete de patterns (3+ tailles différentes)', counts.size >= 3, 'tailles=' + [...counts].join(','));
}

{
  const a = buildTable(1);
  const b = buildTable(2);
  const a2 = buildTable(1);
  const sig = (t) => JSON.stringify(t.bumpers.map((x) => [Math.round(x.x), Math.round(x.y), x.r]));
  check('seed: layouts differents', sig(a) !== sig(b));
  check('seed: reproductible', sig(a) === sig(a2));
}

{
  let ok = true;
  let detail = '';
  for (let seed = 1; seed <= 40 && ok; seed++) {
    const t = buildTable(seed);
    if (t.bumpers.length < 3) {
      ok = false;
      detail = 'seed ' + seed + ' bumpers=' + t.bumpers.length;
      break;
    }
    for (let i = 0; i < t.bumpers.length && ok; i++) {
      const A = t.bumpers[i];
      if (A.x - A.r < 120 || A.x + A.r > 330 || A.y - A.r < 210 || A.y + A.r > 475) {
        ok = false;
        detail = 'seed ' + seed + ' bounds bumper ' + i;
        break;
      }
      if (Math.hypot(A.x - t.spinner.ax - 32, A.y - 164) < A.r + 30) {
        ok = false;
        detail = 'seed ' + seed + ' spinner clearance';
        break;
      }
      for (let j = i + 1; j < t.bumpers.length; j++) {
        const B = t.bumpers[j];
        if (Math.hypot(A.x - B.x, A.y - B.y) < A.r + B.r + 20) {
          ok = false;
          detail = 'seed ' + seed + ' gap ' + i + '-' + j;
          break;
        }
      }
    }
    if (!ok) break;
    for (const p of t.posts) {
      for (const b of t.bumpers) {
        if (Math.hypot(p.x - b.x, p.y - b.y) < p.r + b.r + 18) {
          ok = false;
          detail = 'seed ' + seed + ' post overlap';
          break;
        }
      }
    }
    if (!ok) break;
    const ball = createBall(224, 200);
    const r = simulate(t, ball, 20, { stopOnDrain: true });
    if (r.nan || r.minX < -40 || r.maxX > 540 || r.minY < -160 || r.maxY > 1010) {
      ok = false;
      detail = 'seed ' + seed + ' sim instable';
    }
  }
  check('seed: 40 layouts valides + sims stables', ok, detail);
}

const ball0r = 9;

function runGameFrame(table, balls, frameDt, pressed, now) {
  const steps = Math.max(1, Math.ceil(frameDt / PHYS_DT));
  const h = frameDt / steps;
  const world = makeWorld(table, now);
  const events = [];
  for (let i = 0; i < steps; i++) {
    updateFlipper(table.flippers[0], h, pressed.left);
    updateFlipper(table.flippers[1], h, pressed.right);
    for (const b of balls) stepBall(b, h, world, events);
  }
  return events;
}

{
  let ok = true;
  let detail = '';
  const frameRates = [1 / 60, 1 / 30, 0.05];
  const positions = [0.2, 0.35, 0.5, 0.65, 0.8, 0.92];
  const cases = [];
  for (const side of ['left', 'right']) {
    for (const t of positions) {
      for (const frameDt of frameRates) cases.push({ side, t, frameDt, settle: 0.12 });
    }
  }
  for (const c of cases) {
    const table = buildTable(1);
    const f = table.flippers[c.side === 'left' ? 0 : 1];
    const dx = Math.cos(f.rest);
    const dy = Math.sin(f.rest);
    let nx = -dy;
    let ny = dx;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const cx = f.px + dx * f.len * c.t;
    const cy = f.py + dy * f.len * c.t;
    const ball = createBall(cx + nx * (ball0r + f.r), cy + ny * (ball0r + f.r));
    const balls = [ball];
    let now = 0;
    const press = { left: c.side === 'left', right: c.side === 'right' };
    const none = { left: false, right: false };
    for (let s = 0; s < Math.round(c.settle / c.frameDt); s++) {
      now += c.frameDt;
      runGameFrame(table, balls, c.frameDt, none, now);
    }
    const restY = ball.y;
    let minVy = 0;
    let minY = ball.y;
    const total = 0.8;
    const pressTime = 0.35;
    for (let s = 0; s < Math.round(total / c.frameDt); s++) {
      now += c.frameDt;
      const pressed = s * c.frameDt < pressTime ? press : none;
      runGameFrame(table, balls, c.frameDt, pressed, now);
      minVy = Math.min(minVy, ball.vy);
      minY = Math.min(minY, ball.y);
    }
    const label = c.side + ' t=' + c.t + ' dt=' + c.frameDt.toFixed(3) + ' settle=' + c.settle;
    if (minVy > -250 || minY > restY - 25) {
      ok = false;
      detail = label + ' minVy=' + minVy.toFixed(0) + ' restY=' + restY.toFixed(0) + ' minY=' + minY.toFixed(0);
      console.log('  echec: ' + detail);
    }
  }
  check('flipper: projection vers le haut (36 cas points/frame rates)', ok, detail);
}

{
  let ok = true;
  let detail = '';
  for (const startY of [700, 738]) {
    for (const frameDt of [1 / 60, 0.05]) {
      const table = buildTable(1);
      const ball = createBall(224, startY);
      const balls = [ball];
      let now = 0;
      let drained = false;
      const none = { left: false, right: false };
      for (let s = 0; s < Math.round(4 / frameDt); s++) {
        now += frameDt;
        runGameFrame(table, balls, frameDt, none, now);
        if (ball.y > table.drainY && ball.x < 424) {
          drained = true;
          break;
        }
      }
      if (!drained) {
        ok = false;
        detail = 'startY=' + startY + ' dt=' + frameDt + ' finalY=' + ball.y.toFixed(0);
      }
    }
  }
  check('drain central: la bille tombe entre les patins au repos (plus de coin)', ok, detail);
}

if (failures > 0) {
  console.log('\n' + failures + ' echec(s)');
  process.exit(1);
} else {
  console.log('\nTous les tests passent');
}
