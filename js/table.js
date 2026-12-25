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
  return { side, px, py, len: 66, r: 9, rest, active, angle: rest, omega: 0 };
}

export function buildTable() {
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
  add({ ax: 150, ay: 636, bx: 168, by: 706, kind: 'guide', e: 0.3 });
  add({ ax: 298, ay: 636, bx: 280, by: 706, kind: 'guide', e: 0.3 });

  const bumperDefs = [
    { x: 224, y: 262, r: 25, color: COLORS.amber },
    { x: 158, y: 344, r: 25, color: COLORS.teal },
    { x: 290, y: 344, r: 25, color: COLORS.orange },
    { x: 112, y: 236, r: 21, color: COLORS.ice },
    { x: 336, y: 236, r: 21, color: COLORS.red },
    { x: 224, y: 446, r: 23, color: COLORS.teal },
  ];
  const bumpers = bumperDefs.map((b, i) => {
    const c = { ...b, kind: 'bumper', kick: 400, cooldown: 0.09, e: 0.5, flash: 0, phase: i * 2.1 };
    circles.push(c);
    return c;
  });

  const postDefs = [
    { x: 104, y: 332, r: 7 },
    { x: 344, y: 332, r: 7 },
  ];
  const posts = postDefs.map((p) => {
    const c = { ...p, kind: 'post', e: 0.5 };
    circles.push(c);
    return c;
  });

  const targetDefs = [
    { bank: 'orb', letter: 'O', x: 62, y: 416, color: COLORS.teal },
    { bank: 'orb', letter: 'R', x: 62, y: 462, color: COLORS.amber },
    { bank: 'orb', letter: 'B', x: 62, y: 508, color: COLORS.ice },
    { bank: 'ter', letter: 'T', x: 386, y: 416, color: COLORS.orange },
    { bank: 'ter', letter: 'E', x: 386, y: 462, color: COLORS.teal },
    { bank: 'ter', letter: 'R', x: 386, y: 508, color: COLORS.amber },
  ];
  const targets = { orb: [], ter: [] };
  for (const t of targetDefs) {
    const seg = add({
      ax: t.x, ay: t.y, bx: t.x, by: t.y + 36, kind: 'target', r: 7, e: 0.4,
      cooldown: 0.25, bank: t.bank, letter: t.letter, color: t.color, lit: false,
    });
    targets[t.bank].push(seg);
  }

  const spinner = add({
    ax: 150, ay: 164, bx: 214, by: 164, kind: 'spinner', r: 3, e: 0.3,
    cooldown: 0.25, angle: 0, flash: 0,
  });

  const flippers = [
    makeFlipper('left', 148, 720, 0.42, -0.5),
    makeFlipper('right', 300, 720, Math.PI - 0.42, Math.PI + 0.5),
  ];

  return {
    segments,
    circles,
    bumpers,
    posts,
    targets,
    spinner,
    flippers,
    slings: [slingL, slingR],
    plunger: { x: 450, laneMinX: 424, laneMaxX: 476, floorY: 860, topY: 200 },
    spawn: { x: 450, y: 846 },
    drainY: 872,
  };
}
