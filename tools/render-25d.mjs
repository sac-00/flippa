import { buildTable, W, H, COLORS } from '../js/table.js';
import { createRaster } from './png.mjs';

const S = 1.4;
const R = createRaster(Math.round(W * S), Math.round(H * S));
const PERSP = 0.35;
const YSCALE = 0.88;
const ZSCALE = 0.6;

function projS(y) {
  const t = Math.max(0, Math.min(1, y / H));
  return 1 / (1 + PERSP * (1 - t));
}

function proj(x, y, z = 0) {
  const s = projS(y);
  return [(W / 2 + (x - W / 2) * s) * S, (y * YSCALE * s - z * ZSCALE * s) * S];
}

function projPoly(pts, z) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(dist / 40));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(proj(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z));
    }
  }
  return out;
}

function chamferPts(x, y, w, h, c) {
  return [
    [x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c],
    [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c],
  ];
}

const SEED = parseInt(process.argv[2] || '1', 10);
const table = buildTable(SEED);

R.rect(0, 0, R.w, R.h, '#05080f');

const deck = chamferPts(6, 6, W - 12, H - 12, 26);
R.fillPoly(projPoly(deck, 0), '#0a1420');
R.fillPoly(projPoly([[120, 780], [380, 780], [380, 894], [120, 894]], 0), '#ff3b3b', 0.1);

const p1 = proj(6, 894, 0);
const p2 = proj(494, 894, 0);
R.fillPoly([p1, p2, [p2[0] + 22, p2[1] + 104], [p1[0] - 22, p1[1] + 104]], '#0d1826');
R.polyline([p1, p2], '#ffb347', 4);

const WALL_STYLES = {
  arch: { h: 18, side: '#4a2f10', top: '#8a5a1e', hi: '#ffb347', w: 6 },
  wall: { h: 16, side: '#0c1622', top: '#1b2a3a', hi: '#4a6b85', w: 5 },
  guide: { h: 12, side: '#10302b', top: '#1f6f66', hi: '#35d0ba', w: 4 },
};

const walls = table.segments
  .filter((s) => s.kind === 'arch' || s.kind === 'wall' || s.kind === 'guide')
  .sort((a, b) => (a.ay + a.by) / 2 - (b.ay + b.by) / 2);

for (const seg of walls) {
  const st = WALL_STYLES[seg.kind];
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
  R.fillPoly(base.concat([...top].reverse()), st.side);
  R.polyline(top, st.top, st.w * S);
  R.polyline(top, st.hi, Math.max(1, st.w * 0.32) * S);
}

for (const seg of table.segments) {
  if (seg.kind === 'gate') {
    R.polyline([proj(seg.ax, seg.ay, 14), proj(seg.bx, seg.by, 14)], '#ffb347', 3);
  }
}

function octa(cx, cy, r, rot) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = rot + (i / 8) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

const items = [];
for (const b of table.bumpers) items.push({ y: b.y, f: () => drawBumper(b) });
for (const p of table.posts) items.push({ y: p.y, f: () => drawPost(p) });
for (const bank of ['orb', 'ter']) {
  for (const t of table.targets[bank]) items.push({ y: t.ay + 18, f: () => drawTarget(t) });
}
for (const s of table.slings) items.push({ y: 612, f: () => drawSling(s) });
for (const f of table.flippers) items.push({ y: 734, f: () => drawFlipper(f) });
items.push({ y: 164, f: drawSpinner });
items.push({ y: 830, f: drawPlunger });
items.sort((a, b) => a.y - b.y);
for (const it of items) it.f();

function drawBumper(b) {
  const r = b.r;
  const h = 24;
  const c0 = proj(b.x + 5, b.y + 7, 0);
  R.ellipse(c0[0], c0[1], r * projS(b.y) * S, r * 0.42 * projS(b.y) * S, '#000000', 0.35);
  const pts = octa(b.x, b.y, r, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = pts[i];
    const bb = pts[(i + 1) % 8];
    const mid = Math.atan2((a[1] + bb[1]) / 2 - b.y, (a[0] + bb[0]) / 2 - b.x);
    if (Math.sin(mid) <= 0.05) continue;
    R.fillPoly([proj(a[0], a[1], 0), proj(bb[0], bb[1], 0), proj(bb[0], bb[1], h), proj(a[0], a[1], h)], b.color, 0.45);
  }
  R.fillPoly(projPoly(pts, h), b.color, 0.95);
  R.polyline(projPoly(pts, h).concat([proj(pts[0][0], pts[0][1], h)]), '#05080f', 2);
}

function drawPost(p) {
  const pts = octa(p.x, p.y, p.r, Math.PI / 8);
  R.fillPoly(projPoly(pts, 10), '#7fa8c9');
}

function drawTarget(t) {
  const cx = t.ax;
  const cy = t.ay + 18;
  const rect = [[cx - 11, cy - 24], [cx + 11, cy - 24], [cx + 11, cy + 24], [cx - 11, cy + 24]];
  R.fillPoly(projPoly(rect.map((p) => [p[0] + 5, p[1] + 7]), 0), '#000000', 0.3);
  R.fillPoly([proj(rect[3][0], rect[3][1], 0), proj(rect[2][0], rect[2][1], 0), proj(rect[2][0], rect[2][1], 12), proj(rect[3][0], rect[3][1], 12)], '#081120');
  R.fillPoly(projPoly(rect, 12), t.lit ? t.color : '#0e1c2c');
  R.polyline(projPoly(rect, 12).concat([proj(rect[0][0], rect[0][1], 12)]), '#4a6b85', 2);
}

function drawSling(s) {
  const h = 14;
  const pts = s.points;
  R.fillPoly(projPoly(pts.map((p) => [p[0] + 5, p[1] + 7]), 0), '#000000', 0.3);
  R.fillPoly([proj(pts[0][0], pts[0][1], 0), proj(pts[1][0], pts[1][1], 0), proj(pts[1][0], pts[1][1], h), proj(pts[0][0], pts[0][1], h)], '#4a1620');
  R.fillPoly(projPoly(pts, h), '#3a121c');
  R.polyline([proj(pts[0][0], pts[0][1], h), proj(pts[1][0], pts[1][1], h)], '#ff3b3b', 5);
}

function flipperPoly(f, angle) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy;
  const ny = dx;
  const tx = f.px + dx * f.len;
  const ty = f.py + dy * f.len;
  return [
    [f.px + nx * f.r, f.py + ny * f.r],
    [tx + nx * f.r * 0.6, ty + ny * f.r * 0.6],
    [tx - nx * f.r * 0.6, ty - ny * f.r * 0.6],
    [f.px - nx * f.r, f.py - ny * f.r],
  ];
}

function drawFlipper(f) {
  const h = 10;
  const poly = flipperPoly(f, f.angle);
  R.fillPoly(projPoly(poly.map((p) => [p[0] + 5, p[1] + 7]), 0), '#000000', 0.3);
  R.fillPoly(projPoly(poly, h), '#4a6b85');
  R.polyline(projPoly(poly, h).concat([proj(poly[0][0], poly[0][1], h)]), '#05080f', 2);
  const edge = poly[0][1] + poly[1][1] < poly[3][1] + poly[2][1] ? [poly[0], poly[1]] : [poly[3], poly[2]];
  R.polyline([proj(edge[0][0], edge[0][1], h), proj(edge[1][0], edge[1][1], h)], '#ffb347', 3);
}

function drawSpinner() {
  for (const sp of table.spinners) {
    const cx = (sp.ax + sp.bx) / 2;
    const half = Math.abs(sp.bx - sp.ax) / 2;
    R.polyline([proj(cx - half, sp.ay, 18), proj(cx + half, sp.ay, 18)], '#ffb347', 6);
  }
  for (const t of table.dropBank) {
    if (!t.up) continue;
    R.fillPoly(projPoly([[t.ax - 6, t.ay], [t.ax + 6, t.ay], [t.ax + 6, t.by], [t.ax - 6, t.by]], 14), '#ff8c1a');
  }
  const sc2 = table.saucer;
  R.ellipse(...proj(sc2.x, sc2.y, 1), 13 * S, 6 * S, '#ffd23e', 0.9);
}

function drawPlunger() {
  const p = table.plunger;
  R.polyline([proj(p.x, 852, 9), proj(p.x, 892, 9)], '#8fa8bd', 12);
  for (let i = 0; i < 10; i++) {
    const y = 838 - i * 16;
    R.fillPoly(projPoly([[462, y], [471, y], [471, y + 12], [462, y + 12]], 6), i < 3 ? '#ffb347' : '#4a6b85', i < 3 ? 1 : 0.3);
  }
}

const spawn = table.spawn;
const sc = proj(spawn.x + 5, spawn.y + 7, 0);
R.ellipse(sc[0], sc[1], 10 * S, 4 * S, '#000000', 0.35);
const ballPts = octa(spawn.x, spawn.y, 9, 0);
R.fillPoly(projPoly(ballPts, 9), '#cfe8ff');
R.polyline(projPoly(ballPts, 9).concat([proj(ballPts[0][0], ballPts[0][1], 9)]), '#05080f', 2);

R.savePng(new URL('./table-25d-preview.png', import.meta.url).pathname);
console.log('PNG 2.5D ecrit: tools/table-25d-preview.png (seed ' + SEED + ', ' + table.bumpers.length + ' bumpers)');
console.log('Projection: PERSP=' + PERSP + ' YSCALE=' + YSCALE + ' ZSCALE=' + ZSCALE);
console.log('Haut plateau (y=0): largeur ' + (W * projS(0)).toFixed(0) + ' / Bas (y=H): largeur ' + W);
console.log('Coin haut gauche projete: ' + proj(24, 140, 0).map((v) => v.toFixed(0)).join(','));
console.log('Coin bas gauche projete: ' + proj(24, 760, 0).map((v) => v.toFixed(0)).join(','));
console.log('Spawn bille projete: ' + proj(spawn.x, spawn.y, 9).map((v) => v.toFixed(0)).join(','));
