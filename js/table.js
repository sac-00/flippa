export const W = 500;
export const H = 900;

export const COLORS = {
  ice: '#cfe8ff',
  amber: '#ffb347',
  orange: '#ff8c1a',
  red: '#ff3b3b',
  teal: '#35d0ba',
  green: '#7ddf64',
  steel: '#4a6b85',
  steelDark: '#1b2a3a',
  steelLight: '#7fa8c9',
  blue: '#5a8fd6',
  white: '#ffffff',
  ink: '#05080f',
  space: '#05080f',
  panel: '#0a1420',
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polyline(points, props) {
  const segs = [];
  for (let i = 0; i < points.length - 1; i++) {
    segs.push({
      ax: points[i][0],
      ay: points[i][1],
      bx: points[i + 1][0],
      by: points[i + 1][1],
      ...props,
    });
  }
  return segs;
}

function makeFlipper(side, px, py, rest, active) {
  return { side, px, py, len: 66, r: 9, rest, active, angle: rest, prevAngle: rest, omega: 0, pressed: false };
}

export function buildTable(seed = 1) {
  const rnd = mulberry32(seed);
  const segments = [];
  const circles = [];
  const add = (s) => {
    const seg = { e: 0.35, fric: 0.04, r: 0, flash: 0, ...s };
    segments.push(seg);
    return seg;
  };
  const addPoly = (pts, props) => polyline(pts, props).forEach(add);

  addPoly(
    [[24, 140], [30, 90], [55, 55], [95, 30], [150, 16], [250, 10], [350, 16], [405, 30], [445, 55], [470, 90], [476, 140]],
    { kind: 'arch', e: 0.42 }
  );
  add({ ax: 24, ay: 140, bx: 24, by: 760, kind: 'wall' });
  add({ ax: 24, ay: 760, bx: 110, by: 830, kind: 'wall' });
  add({ ax: 476, ay: 140, bx: 476, by: 860, kind: 'wall' });
  add({ ax: 476, ay: 860, bx: 424, by: 860, kind: 'wall' });
  add({ ax: 424, ay: 200, bx: 424, by: 860, kind: 'wall' });
  add({ ax: 424, ay: 760, bx: 340, by: 830, kind: 'wall' });
  add({
    ax: 424, ay: 200, bx: 476, by: 140, kind: 'gate', e: 0.3,
    when: (b) => b.vy > 0 && b.x < 445,
  });

  const slingL = { points: [[84, 572], [150, 636], [88, 652]], flash: 0 };
  const slingR = { points: [[364, 572], [298, 636], [360, 652]], flash: 0 };
  add({ ax: 84, ay: 572, bx: 150, by: 636, kind: 'sling', kick: 430, cooldown: 0.12, e: 0.4, sling: slingL });
  add({ ax: 150, ay: 636, bx: 88, by: 652, kind: 'slingedge' });
  add({ ax: 88, ay: 652, bx: 84, by: 572, kind: 'slingedge' });
  add({ ax: 364, ay: 572, bx: 298, by: 636, kind: 'sling', kick: 430, cooldown: 0.12, e: 0.4, sling: slingR });
  add({ ax: 298, ay: 636, bx: 360, by: 652, kind: 'slingedge' });
  add({ ax: 360, ay: 652, bx: 364, by: 572, kind: 'slingedge' });
  add({ ax: 150, ay: 636, bx: 162, by: 696, kind: 'guide', e: 0.3 });
  add({ ax: 298, ay: 636, bx: 286, by: 696, kind: 'guide', e: 0.3 });

  const spinnerCx = 170 + Math.floor(rnd() * 3) * 60;
  const spinner = add({
    ax: spinnerCx - 32, ay: 164, bx: spinnerCx + 32, by: 164, kind: 'spinner', r: 3, e: 0.3,
    cooldown: 0.25, angle: 0, flash: 0,
  });
  const spinner2 = add({
    ax: 397, ay: 470, bx: 421, by: 470, kind: 'spinner', r: 3, e: 0.3,
    cooldown: 0.25, angle: 0, flash: 0,
  });
  const spinners = [spinner, spinner2];

  const dropSide = rnd() < 0.5 ? 'left' : 'right';
  const dropX = dropSide === 'left' ? 62 : 386;
  const dropBank = [];
  const dropLetters = ['T', 'O', 'P'];
  for (let i = 0; i < 3; i++) {
    const seg = add({
      ax: dropX, ay: 200 + i * 46, bx: dropX, by: 200 + i * 46 + 36,
      kind: 'drop', r: 7, e: 0.4, cooldown: 0.3, up: true,
      letter: dropLetters[i], color: COLORS.orange, side: dropSide,
    });
    dropBank.push(seg);
  }

  const saucerX = [170, 224, 278][Math.floor(rnd() * 3)];
  const saucer = { x: saucerX, y: 525, r: 13, kind: 'saucer' };
  circles.push(saucer);

  const palette = [COLORS.amber, COLORS.teal, COLORS.orange, COLORS.ice, COLORS.red];
  const PATTERNS = [
    [[224, 250, 26], [166, 345, 25], [282, 345, 25]],
    [[224, 245, 25], [172, 330, 24], [276, 330, 24], [142, 425, 22], [306, 425, 22]],
    [[224, 240, 25], [160, 330, 24], [288, 330, 24], [224, 425, 24]],
    [[154, 260, 23], [224, 260, 23], [294, 260, 23], [180, 380, 23], [268, 380, 23]],
    [[176, 250, 22], [272, 250, 22], [224, 320, 23], [176, 395, 22], [272, 395, 22], [224, 450, 20]],
    [[224, 235, 24], [146, 300, 22], [302, 300, 22], [170, 410, 22], [278, 410, 22]],
  ];
  const pattern = PATTERNS[Math.floor(rnd() * PATTERNS.length)];
  const layoutOk = (list) => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a[0] - a[2] < 120 || a[0] + a[2] > 330 || a[1] - a[2] < 210 || a[1] + a[2] > 475) return false;
      if (Math.hypot(a[0] - spinnerCx, a[1] - 164) < a[2] + 42) return false;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < a[2] + b[2] + 20) return false;
      }
    }
    return true;
  };
  let chosen = null;
  for (const js of [1, 0.6, 0.3, 0]) {
    const cand = pattern.map(([x, y, r]) => [
      x + (rnd() - 0.5) * 10 * js,
      y + (rnd() - 0.5) * 10 * js,
      r + (rnd() - 0.5) * 4 * js,
    ]);
    if (layoutOk(cand)) {
      chosen = cand;
      break;
    }
  }
  if (!chosen) chosen = pattern.map(([x, y, r]) => [x, y, r]);
  const bumpers = [];
  for (const [x, y, r] of chosen) {
    const c = {
      x, y, r,
      color: palette[Math.floor(rnd() * palette.length)],
      kind: 'bumper', kick: 400, cooldown: 0.09, e: 0.5, flash: 0, phase: bumpers.length * 2.1,
    };
    bumpers.push(c);
    circles.push(c);
  }

  const posts = [];
  const wantPosts = 2 + Math.floor(rnd() * 2);
  let attempts = 0;
  while (posts.length < wantPosts && attempts < 200) {
    attempts++;
    const r = 6 + rnd() * 2;
    const x = 105 + rnd() * 240;
    const y = 260 + rnd() * 250;
    if (bumpers.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + r + 24)) continue;
    if (posts.some((p) => Math.hypot(p.x - x, p.y - y) < 44)) continue;
    if (Math.hypot(x - spinnerCx, y - 164) < r + 30) continue;
    if (Math.hypot(x - saucerX, y - 525) < r + 13 + 24) continue;
    const c = { x, y, r, kind: 'post', e: 0.5 };
    posts.push(c);
    circles.push(c);
  }

  const targetY = 400 + Math.floor(rnd() * 3) * 16;
  const targetDefs = [
    { bank: 'orb', letter: 'O', x: 62, y: targetY, color: COLORS.teal },
    { bank: 'orb', letter: 'R', x: 62, y: targetY + 46, color: COLORS.amber },
    { bank: 'orb', letter: 'B', x: 62, y: targetY + 92, color: COLORS.ice },
    { bank: 'ter', letter: 'T', x: 386, y: targetY, color: COLORS.orange },
    { bank: 'ter', letter: 'E', x: 386, y: targetY + 46, color: COLORS.teal },
    { bank: 'ter', letter: 'R', x: 386, y: targetY + 92, color: COLORS.amber },
  ];
  const targets = { orb: [], ter: [] };
  for (const t of targetDefs) {
    const seg = add({
      ax: t.x, ay: t.y, bx: t.x, by: t.y + 36, kind: 'target', r: 7, e: 0.4,
      cooldown: 0.25, bank: t.bank, letter: t.letter, color: t.color, lit: false,
    });
    targets[t.bank].push(seg);
  }

  const flippers = [
    makeFlipper('left', 140, 720, 0.42, -0.5),
    makeFlipper('right', 308, 720, Math.PI - 0.42, Math.PI + 0.5),
  ];

  return {
    seed,
    segments,
    circles,
    bumpers,
    posts,
    targets,
    spinners,
    dropBank,
    saucer,
    flippers,
    slings: [slingL, slingR],
    plunger: { x: 450, laneMinX: 424, laneMaxX: 476, floorY: 860, topY: 200 },
    spawn: { x: 450, y: 846 },
    drainY: 872,
  };
}
