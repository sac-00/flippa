import zlib from 'node:zlib';
import fs from 'node:fs';
import { buildTable, W, H } from '../js/table.js';

const SCALE = 1.4;
const w = Math.round(W * SCALE);
const h = Math.round(H * SCALE);
const buf = new Uint8Array(w * h * 4);

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(x, y, r, g, b, a = 1) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  buf[i] = buf[i] * (1 - a) + r * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + g * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + b * a;
  buf[i + 3] = 255;
}

function disc(cx, cy, rad, color, a = 1) {
  const [r, g, b] = hex(color);
  const r2 = rad * rad;
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) setPx(x, y, r, g, b, a);
    }
  }
}

function line(x0, y0, x1, y1, color, width = 2, a = 1) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(len / 0.4));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, color, a);
  }
}

function rect(x0, y0, x1, y1, color, a = 1) {
  const [r, g, b] = hex(color);
  for (let y = Math.round(y0); y <= Math.round(y1); y++) {
    for (let x = Math.round(x0); x <= Math.round(x1); x++) setPx(x, y, r, g, b, a);
  }
}

const S = SCALE;
const P = (v) => v * S;

rect(0, 0, w, h, '#05080f');
rect(P(120), P(780), P(380), P(900), '#ff3b3b', 0.12);
line(0, P(872), P(424), P(872), '#ff3b3b', 2, 0.8);

const SEED = parseInt(process.argv[2] || '1', 10);
const table = buildTable(SEED);
const kindColor = {
  arch: '#ffb347',
  wall: '#4a6b85',
  guide: '#35d0ba',
  gate: '#ffd23e',
  sling: '#ff3b3b',
  spinner: '#ff8c1a',
  drop: '#ff8c1a',
};
for (const s of table.segments) {
  if (s.kind === 'target') continue;
  const c = kindColor[s.kind] || '#ffffff';
  line(P(s.ax), P(s.ay), P(s.bx), P(s.by), c, s.kind === 'sling' ? 5 : 3, 0.95);
}
for (const bank of ['orb', 'ter']) {
  for (const t of table.targets[bank]) {
    const c = bank === 'orb' ? '#35d0ba' : '#ffb347';
    rect(P(t.ax - 11), P(t.ay - 4), P(t.ax + 11), P(t.ay + 40), c, 0.85);
  }
}
for (const c of table.circles) {
  if (c.kind === 'bumper') {
    disc(P(c.x), P(c.y), P(c.r), c.color, 0.9);
    disc(P(c.x), P(c.y), P(c.r + 4), '#ffffff', 0.25);
  } else if (c.kind === 'saucer') {
    disc(P(c.x), P(c.y), P(c.r + 3), '#ffd23e', 0.9);
    disc(P(c.x), P(c.y), P(c.r), '#02040a', 1);
  } else {
    disc(P(c.x), P(c.y), P(c.r), '#8a8fa8', 1);
  }
}
for (const f of table.flippers) {
  const rx = f.px + Math.cos(f.rest) * f.len;
  const ry = f.py + Math.sin(f.rest) * f.len;
  const ax = f.px + Math.cos(f.active) * f.len;
  const ay = f.py + Math.sin(f.active) * f.len;
  line(P(f.px), P(f.py), P(rx), P(ry), '#cfe8ff', P(f.r * 2), 0.9);
  line(P(f.px), P(f.py), P(ax), P(ay), '#ffb347', 2, 0.9);
  disc(P(f.px), P(f.py), P(5), '#ffb347', 1);
}
disc(P(table.spawn.x), P(table.spawn.y), P(9), '#ffffff', 1);
line(P(424), P(200), P(424), P(860), '#35d0ba', 1, 0.5);

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(b) {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(w, 0);
ihdr.writeUInt32BE(h, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const raw = Buffer.alloc(h * (1 + w * 4));
for (let y = 0; y < h; y++) {
  raw[y * (1 + w * 4)] = 0;
  Buffer.from(buf.buffer, y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(new URL('./table-preview.png', import.meta.url), png);
console.log('PNG ecrit: tools/table-preview.png (' + w + 'x' + h + ')');
console.log('Legende: ambre=arch acier=murs teal=guides jaune=gate rouge=slings/drain');
console.log('teal=cibles ORB ambre=cibles TER flippers: glace=repos ambre=actif blanc=bille spawn');
console.log('seed: ' + SEED + ' — bumpers: ' + table.bumpers.length + ' — posts: ' + table.posts.length);
