import * as THREE from './vendor/three.module.js';
import { W, H, COLORS, mulberry32 } from './table.js';

const wx = (x) => x - W / 2;
const wz = (y) => y - H / 2;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function deckTexture(table) {
  const c = makeCanvas(1000, 1800);
  const x = c.getContext('2d');
  x.scale(2, 2);
  x.fillStyle = '#0a1420';
  x.fillRect(0, 0, W, H);
  const rnd = mulberry32((table.seed * 7 + 13) >>> 0);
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
      x.fillStyle = shades[Math.floor(rnd() * shades.length)];
      x.beginPath();
      x.moveTo(p[0][0], p[0][1]);
      x.lineTo(p[1][0], p[1][1]);
      x.lineTo(p[2][0], p[2][1]);
      x.closePath();
      x.fill();
      x.beginPath();
      x.moveTo(p[0][0], p[0][1]);
      x.lineTo(p[2][0], p[2][1]);
      x.lineTo(p[3][0], p[3][1]);
      x.closePath();
      x.fill();
    }
  }
  x.strokeStyle = 'rgba(74,107,133,0.16)';
  x.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 128) {
    x.beginPath();
    x.moveTo(gx, 0);
    x.lineTo(gx, H);
    x.stroke();
  }
  for (let gy = 0; gy <= H; gy += 128) {
    x.beginPath();
    x.moveTo(0, gy);
    x.lineTo(W, gy);
    x.stroke();
  }
  x.fillStyle = 'rgba(127,168,201,0.3)';
  for (let gx = 0; gx <= W; gx += 128) {
    for (let gy = 0; gy <= H; gy += 128) x.fillRect(gx - 1.5, gy - 1.5, 3, 3);
  }
  const grad = x.createLinearGradient(0, 0, 0, 340);
  grad.addColorStop(0, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = grad;
  x.fillRect(0, 0, W, 340);
  x.save();
  x.globalAlpha = 0.07;
  x.strokeStyle = COLORS.ice;
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(W / 2, 350);
  x.lineTo(W / 2 + 62, 472);
  x.lineTo(W / 2 - 62, 472);
  x.closePath();
  x.stroke();
  x.strokeStyle = COLORS.amber;
  x.beginPath();
  x.moveTo(W / 2, 388);
  x.lineTo(W / 2 + 32, 450);
  x.lineTo(W / 2 - 32, 450);
  x.closePath();
  x.stroke();
  x.restore();
  const conduits = [
    [[40, 240], [40, 300], [90, 300], [90, 380]],
    [[460, 260], [460, 320], [410, 320], [410, 400]],
    [[120, 600], [120, 560], [180, 560]],
    [[330, 600], [330, 560], [380, 560], [380, 620]],
  ];
  x.strokeStyle = 'rgba(127,168,201,0.22)';
  x.lineWidth = 2;
  for (const t of conduits) {
    x.beginPath();
    x.moveTo(t[0][0], t[0][1]);
    for (let i = 1; i < t.length; i++) x.lineTo(t[i][0], t[i][1]);
    x.stroke();
    x.fillStyle = 'rgba(255,179,71,0.35)';
    for (const p of t) x.fillRect(p[0] - 2, p[1] - 2, 4, 4);
  }
  const dg = x.createLinearGradient(0, 780, 0, H);
  dg.addColorStop(0, 'rgba(255,59,59,0)');
  dg.addColorStop(1, 'rgba(255,59,59,0.16)');
  x.fillStyle = dg;
  x.fillRect(120, 780, 260, H - 780);
  x.fillStyle = 'rgba(74,107,133,0.08)';
  x.fillRect(424, 200, 52, 660);
  x.strokeStyle = 'rgba(127,168,201,0.5)';
  x.lineWidth = 2;
  x.strokeRect(8, 8, W - 16, H - 16);
  x.fillStyle = 'rgba(127,168,201,0.4)';
  x.font = '9px monospace';
  x.textAlign = 'right';
  x.fillText('SEED ' + table.seed, W - 20, H - 18);
  return canvasTexture(c);
}

function letterTexture(letter) {
  const c = makeCanvas(128, 128);
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  x.fillStyle = '#e8f4ff';
  x.font = 'bold 74px monospace';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(letter, 64, 68);
  return canvasTexture(c);
}

function apronTexture(seed) {
  const c = makeCanvas(1024, 256);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#1b2a3a');
  g.addColorStop(1, '#0a1420');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#ffb347';
  x.fillRect(0, 0, 1024, 10);
  x.fillStyle = 'rgba(255,179,71,0.35)';
  x.fillRect(0, 150, 1024, 3);
  x.fillStyle = '#cfe8ff';
  x.font = 'bold 44px monospace';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('FLIPPA // DEEP SPACE', 512, 82);
  x.fillStyle = '#7fa8c9';
  x.font = '22px monospace';
  x.fillText('◀ ▶ PATINS   •   TIRE = TIRETTE', 512, 196);
  x.fillStyle = '#ffb347';
  x.textAlign = 'right';
  x.fillText('SEED ' + seed, 1000, 196);
  return canvasTexture(c);
}

function planetTexture(kind, seed) {
  const c = makeCanvas(1024, 512);
  const x = c.getContext('2d');
  const rnd = mulberry32(seed);
  if (kind === 'gas') {
    const bands = ['#c9a26b', '#8a6b4a', '#e8d5b0', '#5a4a3a', '#b98d5e', '#d9bc8f', '#6b5340'];
    let y = 0;
    while (y < 512) {
      const h = 14 + rnd() * 42;
      x.fillStyle = bands[Math.floor(rnd() * bands.length)];
      x.fillRect(0, y, 1024, h);
      y += h;
    }
    for (let i = 0; i < 900; i++) {
      x.fillStyle = 'rgba(255,255,255,' + rnd() * 0.05 + ')';
      x.fillRect(rnd() * 1024, rnd() * 512, 30 + rnd() * 90, 2 + rnd() * 4);
    }
    x.fillStyle = 'rgba(150,80,50,0.85)';
    x.beginPath();
    x.ellipse(700, 330, 90, 42, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = 'rgba(220,160,120,0.5)';
    x.beginPath();
    x.ellipse(700, 330, 60, 26, 0, 0, Math.PI * 2);
    x.fill();
  } else if (kind === 'ocean') {
    x.fillStyle = '#1f4d8a';
    x.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 260; i++) {
      x.fillStyle = 'rgba(94,160,120,' + (0.25 + rnd() * 0.45) + ')';
      x.beginPath();
      x.ellipse(rnd() * 1024, 60 + rnd() * 392, 20 + rnd() * 70, 10 + rnd() * 34, rnd() * 3, 0, Math.PI * 2);
      x.fill();
    }
    for (let i = 0; i < 420; i++) {
      x.fillStyle = 'rgba(255,255,255,' + (0.08 + rnd() * 0.22) + ')';
      x.beginPath();
      x.ellipse(rnd() * 1024, rnd() * 512, 16 + rnd() * 60, 4 + rnd() * 10, 0, 0, Math.PI * 2);
      x.fill();
    }
    x.fillStyle = 'rgba(240,248,255,0.9)';
    x.fillRect(0, 0, 1024, 26);
    x.fillRect(0, 486, 1024, 26);
  } else {
    x.fillStyle = '#8a8f98';
    x.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 420; i++) {
      const r = 2 + rnd() * 22;
      x.fillStyle = 'rgba(60,64,72,' + (0.2 + rnd() * 0.4) + ')';
      x.beginPath();
      x.arc(rnd() * 1024, rnd() * 512, r, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(200,205,214,' + (0.1 + rnd() * 0.25) + ')';
      x.beginPath();
      x.arc(rnd() * 1024, rnd() * 512, r * 0.6, 0, Math.PI * 2);
      x.fill();
    }
  }
  return canvasTexture(c);
}

function ringTexture() {
  const c = makeCanvas(512, 64);
  const x = c.getContext('2d');
  const rnd = mulberry32(99);
  for (let i = 0; i < 512; i++) {
    const a = 0.25 + rnd() * 0.5;
    x.fillStyle = 'rgba(214,188,150,' + a + ')';
    x.fillRect(i, 0, 1, 64);
  }
  x.clearRect(120, 0, 26, 64);
  x.clearRect(300, 0, 14, 64);
  return canvasTexture(c);
}

function glowTexture() {
  const c = makeCanvas(256, 256);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  return canvasTexture(c);
}

function envTexture() {
  const c = makeCanvas(1024, 512);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#01030a');
  g.addColorStop(0.55, '#0a1424');
  g.addColorStop(1, '#1c2c44');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 512);
  let rg = x.createRadialGradient(256, 150, 0, 256, 150, 150);
  rg.addColorStop(0, 'rgba(255,240,214,1)');
  rg.addColorStop(1, 'rgba(255,240,214,0)');
  x.fillStyle = rg;
  x.fillRect(0, 0, 1024, 512);
  rg = x.createRadialGradient(780, 190, 0, 780, 190, 190);
  rg.addColorStop(0, 'rgba(127,184,255,0.8)');
  rg.addColorStop(1, 'rgba(127,184,255,0)');
  x.fillStyle = rg;
  x.fillRect(0, 0, 1024, 512);
  const t = canvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

function steelMat(color, metalness = 0.85, roughness = 0.32) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

export function buildWorld(table) {
  const group = new THREE.Group();
  const refs = { bumpers: [], targets: { orb: [], ter: [] }, flippers: [], slingMats: [], meterMats: [], chevrons: [], ballMeshes: [], spinners: [], dropTargets: [], saucer: null };

  const bodyMat = steelMat('#141f2e', 0.7, 0.5);
  const body = new THREE.Mesh(new THREE.BoxGeometry(W + 36, 22, H + 36), bodyMat);
  body.position.y = -11;
  body.receiveShadow = true;
  group.add(body);
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTexture(table),
    metalness: 0.25,
    roughness: 0.82,
  });
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(W + 36, H + 36), deckMat);
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = 0.2;
  deck.receiveShadow = true;
  group.add(deck);

  const wallStyles = {
    arch: { color: '#7a5220', h: 18, m: 0.75, r: 0.35 },
    wall: { color: '#33465c', h: 16, m: 0.85, r: 0.3 },
    guide: { color: '#1f6f66', h: 12, m: 0.6, r: 0.4 },
  };
  for (const seg of table.segments) {
    if (seg.kind === 'sling' || seg.kind === 'slingedge' || seg.kind === 'target' || seg.kind === 'spinner') continue;
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const len = Math.hypot(dx, dy);
    if (seg.kind === 'gate') {
      const mat = new THREE.MeshStandardMaterial({
        color: COLORS.amber, transparent: true, opacity: 0.26,
        emissive: COLORS.amber, emissiveIntensity: 0.45, metalness: 0.4, roughness: 0.4, depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, 14, 3), mat);
      mesh.position.set(wx((seg.ax + seg.bx) / 2), 7, wz((seg.ay + seg.by) / 2));
      mesh.rotation.y = -Math.atan2(dy, dx);
      group.add(mesh);
      continue;
    }
    const st = wallStyles[seg.kind] || wallStyles.wall;
    const mat = steelMat(st.color, st.m, st.r);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + 7, st.h, 7), mat);
    mesh.position.set(wx((seg.ax + seg.bx) / 2), st.h / 2, wz((seg.ay + seg.by) / 2));
    mesh.rotation.y = -Math.atan2(dy, dx);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  for (const b of table.bumpers) {
    const g2 = new THREE.Group();
    g2.position.set(wx(b.x), 0, wz(b.y));
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(b.r + 4, b.r + 7, 6, 24), steelMat('#1b2a3a', 0.8, 0.4));
    baseMesh.position.y = 3;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    g2.add(baseMesh);
    const bodyMatB = new THREE.MeshStandardMaterial({
      color: b.color, metalness: 0.35, roughness: 0.28,
      emissive: b.color, emissiveIntensity: 0,
    });
    const bodyB = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r, 18, 24), bodyMatB);
    bodyB.position.y = 15;
    bodyB.castShadow = true;
    bodyB.receiveShadow = true;
    g2.add(bodyB);
    const domeMat = new THREE.MeshStandardMaterial({
      color: b.color, metalness: 0.3, roughness: 0.22,
      emissive: b.color, emissiveIntensity: 0,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(b.r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.y = 24;
    dome.castShadow = true;
    g2.add(dome);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#20303f', metalness: 0.9, roughness: 0.25,
      emissive: b.color, emissiveIntensity: 0.25,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r + 2, 1.6, 8, 32), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 24;
    g2.add(ring);
    const icon = new THREE.Mesh(new THREE.OctahedronGeometry(b.r * 0.28), steelMat('#0a1420', 0.6, 0.35));
    icon.position.y = 24 + b.r * 0.32;
    icon.castShadow = true;
    g2.add(icon);
    group.add(g2);
    refs.bumpers.push({ group: g2, bodyMat: bodyMatB, domeMat, ringMat });
  }

  for (const p of table.posts) {
    const mat = steelMat(COLORS.steelLight, 0.9, 0.25);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r + 1, 10, 12), mat);
    post.position.set(wx(p.x), 5, wz(p.y));
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(p.r, 12, 8), mat);
    cap.position.set(wx(p.x), 10, wz(p.y));
    cap.castShadow = true;
    group.add(cap);
  }

  for (const bankName of ['orb', 'ter']) {
    for (const t of table.targets[bankName]) {
      const g2 = new THREE.Group();
      g2.position.set(wx(t.ax), 0, wz(t.ay + 18));
      const dark = new THREE.Color('#16283c');
      const col = new THREE.Color(t.color);
      const faceMats = [];
      const side = () => {
        const m = new THREE.MeshStandardMaterial({ color: dark.clone(), metalness: 0.5, roughness: 0.4, emissive: '#000000', emissiveIntensity: 0 });
        faceMats.push(m);
        return m;
      };
      const letterMat = new THREE.MeshStandardMaterial({
        map: letterTexture(t.letter), transparent: true,
        metalness: 0.2, roughness: 0.5,
        emissive: '#ffffff', emissiveIntensity: 0.12,
      });
      const mats = [side(), side(), side(), side(), side(), side()];
      if (bankName === 'orb') mats[0] = letterMat;
      else mats[1] = letterMat;
      const box = new THREE.Mesh(new THREE.BoxGeometry(12, 30, 46), mats);
      box.position.y = 15;
      box.castShadow = true;
      box.receiveShadow = true;
      g2.add(box);
      group.add(g2);
      refs.targets[bankName].push({ group: g2, faceMats, color: col, dark });
    }
  }

  for (const s of table.slings) {
    const shape = new THREE.Shape();
    const pts = s.points;
    shape.moveTo(wx(pts[0][0]), -wz(pts[0][1]));
    shape.lineTo(wx(pts[1][0]), -wz(pts[1][1]));
    shape.lineTo(wx(pts[2][0]), -wz(pts[2][1]));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 13, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1.5, bevelSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#3a121c', metalness: 0.15, roughness: 0.65 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const a = pts[0];
    const b = pts[1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const kickMat = new THREE.MeshStandardMaterial({
      color: '#7a1f2b', metalness: 0.4, roughness: 0.45,
      emissive: COLORS.red, emissiveIntensity: 0,
    });
    const kick = new THREE.Mesh(new THREE.BoxGeometry(len, 6, 5), kickMat);
    kick.position.set(wx((a[0] + b[0]) / 2), 15, wz((a[1] + b[1]) / 2));
    kick.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    kick.castShadow = true;
    group.add(kick);
    refs.slingMats.push(kickMat);
  }

  for (const f of table.flippers) {
    const g2 = new THREE.Group();
    g2.position.set(wx(f.px), 0, wz(f.py));
    const mat = new THREE.MeshStandardMaterial({ color: '#c98a3d', metalness: 0.85, roughness: 0.28 });
    const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(f.r - 1, f.len - 2 * f.r, 6, 14), mat);
    capsule.rotation.z = Math.PI / 2;
    capsule.position.set(f.len / 2, 10, 0);
    capsule.castShadow = true;
    capsule.receiveShadow = true;
    g2.add(capsule);
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 16, 12), steelMat('#1b2a3a', 0.8, 0.35));
    pivot.position.y = 8;
    pivot.castShadow = true;
    g2.add(pivot);
    group.add(g2);
    refs.flippers.push({ group: g2 });
  }

  for (const sp of table.spinners) {
    const spCx = (sp.ax + sp.bx) / 2;
    const span = Math.abs(sp.bx - sp.ax);
    const spinnerGroup = new THREE.Group();
    spinnerGroup.position.set(wx(spCx), 26, wz((sp.ay + sp.by) / 2));
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, span + 10, 8), steelMat('#7fa8c9', 0.9, 0.25));
    axle.rotation.z = Math.PI / 2;
    spinnerGroup.add(axle);
    const spinnerPivot = new THREE.Group();
    const spinnerMat = new THREE.MeshStandardMaterial({
      color: COLORS.amber, metalness: 0.7, roughness: 0.3,
      emissive: COLORS.amber, emissiveIntensity: 0,
    });
    const flap = new THREE.Mesh(new THREE.BoxGeometry(Math.max(20, span - 6), 20, 3), spinnerMat);
    flap.position.y = -10;
    flap.castShadow = true;
    spinnerPivot.add(flap);
    spinnerGroup.add(spinnerPivot);
    for (const px of [sp.ax, sp.bx]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(7, 22, 7), steelMat('#4a6b85', 0.8, 0.35));
      br.position.set(wx(px) - wx(spCx), -8, 0);
      br.castShadow = true;
      spinnerGroup.add(br);
    }
    group.add(spinnerGroup);
    refs.spinners.push({ pivot: spinnerPivot, mat: spinnerMat, seg: sp });
  }

  for (const t of table.dropBank) {
    const g2 = new THREE.Group();
    g2.position.set(wx(t.ax), 0, wz(t.ay + 18));
    const dark = new THREE.Color('#16283c');
    const col = new THREE.Color(t.color);
    const faceMats = [];
    const sideMat = () => {
      const m = new THREE.MeshStandardMaterial({ color: dark.clone(), metalness: 0.5, roughness: 0.4, emissive: '#000000', emissiveIntensity: 0 });
      faceMats.push(m);
      return m;
    };
    const letterMat = new THREE.MeshStandardMaterial({
      map: letterTexture(t.letter), transparent: true,
      metalness: 0.2, roughness: 0.5,
      emissive: '#ffffff', emissiveIntensity: 0.12,
    });
    const mats = [sideMat(), sideMat(), sideMat(), sideMat(), sideMat(), sideMat()];
    if (t.side === 'left') mats[0] = letterMat;
    else mats[1] = letterMat;
    const box = new THREE.Mesh(new THREE.BoxGeometry(12, 30, 36), mats);
    box.position.y = 15;
    box.castShadow = true;
    box.receiveShadow = true;
    g2.add(box);
    group.add(g2);
    refs.dropTargets.push({ group: g2, faceMats, color: col, dark, seg: t });
  }

  const sc = table.saucer;
  const saucerGroup = new THREE.Group();
  saucerGroup.position.set(wx(sc.x), 0, wz(sc.y));
  const saucerHole = new THREE.Mesh(
    new THREE.CircleGeometry(sc.r, 24),
    new THREE.MeshBasicMaterial({ color: '#02040a' })
  );
  saucerHole.rotation.x = -Math.PI / 2;
  saucerHole.position.y = 0.6;
  saucerGroup.add(saucerHole);
  const saucerRingMat = new THREE.MeshStandardMaterial({
    color: COLORS.amber, metalness: 0.6, roughness: 0.3,
    emissive: COLORS.amber, emissiveIntensity: 0.6,
  });
  const saucerRing = new THREE.Mesh(new THREE.TorusGeometry(sc.r + 3, 2.5, 10, 28), saucerRingMat);
  saucerRing.rotation.x = Math.PI / 2;
  saucerRing.position.y = 2;
  saucerRing.castShadow = true;
  saucerGroup.add(saucerRing);
  group.add(saucerGroup);
  refs.saucer = { group: saucerGroup, ringMat: saucerRingMat };

  const p = table.plunger;
  const rodMat = steelMat('#9fb4c8', 0.95, 0.18);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 46, 12), rodMat);
  rod.position.set(wx(p.x), 10, wz(870));
  rod.castShadow = true;
  group.add(rod);
  refs.rod = rod;
  refs.rodZ = wz(870);
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(34, 8, 14), steelMat('#1b2a3a', 0.8, 0.35));
  basePlate.position.set(wx(p.x), 4, wz(888));
  basePlate.castShadow = true;
  group.add(basePlate);
  for (let i = 0; i < 10; i++) {
    const litColor = new THREE.Color(i < 5 ? COLORS.amber : i < 8 ? COLORS.orange : COLORS.red);
    const m = new THREE.MeshStandardMaterial({
      color: '#1b2a3a', metalness: 0.5, roughness: 0.4,
      emissive: litColor.clone(), emissiveIntensity: 0,
    });
    m.userData.litColor = litColor;
    m.userData.darkColor = new THREE.Color('#1b2a3a');
    const block = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 13), m);
    block.position.set(wx(466), 7, wz(838 - i * 16));
    group.add(block);
    refs.meterMats.push(m);
  }
  const chevMat = new THREE.MeshStandardMaterial({
    color: COLORS.amber, emissive: COLORS.amber, emissiveIntensity: 0.8,
    metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(-8, -8);
    shape.lineTo(8, -8);
    shape.lineTo(0, 0);
    shape.closePath();
    const ch = new THREE.Mesh(new THREE.ShapeGeometry(shape), chevMat);
    ch.rotation.x = -Math.PI / 2;
    ch.position.set(wx(p.x), 1.5, wz(780 - i * 26));
    ch.visible = false;
    group.add(ch);
    refs.chevrons.push(ch);
  }

  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40),
    new THREE.MeshStandardMaterial({ color: '#000000', roughness: 1, metalness: 0 })
  );
  hole.scale.set(95, 55, 1);
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(wx(224), 0.4, wz(872));
  group.add(hole);
  const drainMat = new THREE.MeshStandardMaterial({
    color: COLORS.red, emissive: COLORS.red, emissiveIntensity: 0.5,
    metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(-9, 0);
    shape.lineTo(9, 0);
    shape.lineTo(0, -10);
    shape.closePath();
    const ch = new THREE.Mesh(new THREE.ShapeGeometry(shape), drainMat);
    ch.rotation.x = -Math.PI / 2;
    ch.position.set(wx(224), 0.6, wz(806 + i * 18));
    group.add(ch);
  }
  refs.drainMat = drainMat;

  const apronMats = [];
  const apronDark = steelMat('#0d1826', 0.7, 0.45);
  for (let i = 0; i < 6; i++) apronMats.push(apronDark);
  apronMats[4] = new THREE.MeshStandardMaterial({ map: apronTexture(table.seed), metalness: 0.4, roughness: 0.5 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(W + 70, 100, 26), apronMats);
  apron.position.set(0, -28, H / 2 + 42);
  apron.rotation.x = -0.45;
  apron.castShadow = true;
  apron.receiveShadow = true;
  group.add(apron);

  const ballGeo = new THREE.SphereGeometry(9, 28, 20);
  const ballMat = new THREE.MeshStandardMaterial({
    color: '#e8eef5', metalness: 1.0, roughness: 0.16, envMapIntensity: 1.35,
  });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(ballGeo, ballMat);
    m.castShadow = true;
    m.visible = false;
    group.add(m);
    refs.ballMeshes.push(m);
  }

  return { group, refs };
}

export function buildSpace(scene) {
  const planets = [];
  const starGeo = new THREE.BufferGeometry();
  const n = 2400;
  const pos = new Float32Array(n * 3);
  const rnd = mulberry32(7);
  for (let i = 0; i < n; i++) {
    const r = 2600 + rnd() * 3400;
    const theta = rnd() * Math.PI * 2;
    const phi = Math.acos(2 * rnd() - 1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: '#cfe8ff', size: 2.4, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false,
  }));
  scene.add(stars);

  const glow = glowTexture();
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: '#fff0d0', transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  sun.position.set(-1800, 1300, -4600);
  sun.scale.set(1500, 1500, 1);
  scene.add(sun);

  const nebulaColors = ['#1a3a5a', '#0e3a34', '#2a1a4a'];
  const nebulaPos = [[-2200, 600, -4200], [2400, -300, -4500], [600, 1400, -5000]];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: nebulaColors[i], transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(...nebulaPos[i]);
    const s = 2600 + i * 700;
    sp.scale.set(s, s, 1);
    scene.add(sp);
  }

  const gas = new THREE.Mesh(
    new THREE.SphereGeometry(430, 48, 32),
    new THREE.MeshStandardMaterial({ map: planetTexture('gas', 11), roughness: 0.95, metalness: 0 })
  );
  gas.position.set(-1050, 430, -2700);
  scene.add(gas);
  planets.push({ mesh: gas, speed: 0.004 });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(590, 920, 96),
    new THREE.MeshStandardMaterial({
      map: ringTexture(), transparent: true, side: THREE.DoubleSide,
      roughness: 0.9, metalness: 0.1, depthWrite: false,
    })
  );
  ring.position.copy(gas.position);
  ring.rotation.x = -Math.PI / 2 + 0.38;
  ring.rotation.z = 0.18;
  scene.add(ring);
  planets.push({ mesh: ring, speed: 0.001, isRing: true });

  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(280, 40, 28),
    new THREE.MeshStandardMaterial({ map: planetTexture('ocean', 23), roughness: 0.85, metalness: 0.05 })
  );
  ocean.position.set(1250, 280, -3100);
  scene.add(ocean);
  planets.push({ mesh: ocean, speed: 0.0028 });

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(100, 24, 18),
    new THREE.MeshStandardMaterial({ map: planetTexture('moon', 37), roughness: 1, metalness: 0 })
  );
  moon.position.set(780, 650, -2100);
  scene.add(moon);
  planets.push({ mesh: moon, speed: 0.002 });

  return { planets, stars };
}

export function createView3d(glCanvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#02040a');
  const camera = new THREE.PerspectiveCamera(42, 1, 10, 14000);
  const lookTarget = new THREE.Vector3(0, 0, 40);
  const basePos = new THREE.Vector3();

  const hemi = new THREE.HemisphereLight('#9db8e8', '#141a26', 0.5);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff1dd', 2.4);
  key.position.set(-500, 950, 350);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -750;
  key.shadow.camera.right = 750;
  key.shadow.camera.top = 750;
  key.shadow.camera.bottom = -750;
  key.shadow.camera.near = 200;
  key.shadow.camera.far = 3200;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  scene.add(key.target);
  const fill = new THREE.DirectionalLight('#8fc0ff', 0.7);
  fill.position.set(600, 500, -500);
  scene.add(fill);
  const rim = new THREE.DirectionalLight('#ffd9a0', 0.5);
  rim.position.set(0, 300, -800);
  scene.add(rim);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = envTexture();
  scene.environment = pmrem.fromEquirectangular(envTex).texture;
  envTex.dispose();
  pmrem.dispose();

  const space = buildSpace(scene);

  let world = null;
  let cssW = 1;
  let cssH = 1;
  const projV = new THREE.Vector3();
  const dq = new THREE.Quaternion();
  const axis = new THREE.Vector3();

  function fitCamera() {
    const aspect = cssW / cssH;
    camera.aspect = aspect;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitFov = Math.min(vFov, hFov);
    const dist = 500 / Math.tan(fitFov / 2);
    const dir = new THREE.Vector3(0, 0.62, 0.78).normalize();
    basePos.copy(lookTarget).addScaledVector(dir, dist);
    camera.position.copy(basePos);
    camera.lookAt(lookTarget);
    camera.updateProjectionMatrix();
  }

  function resize() {
    cssW = glCanvas.clientWidth || 1;
    cssH = glCanvas.clientHeight || 1;
    renderer.setSize(cssW, cssH, false);
    fitCamera();
  }

  function disposeWorld() {
    if (!world) return;
    scene.remove(world.group);
    world.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    });
    world = null;
  }

  function rebuild(table) {
    disposeWorld();
    world = buildWorld(table);
    scene.add(world.group);
  }

  function sync(table, state, dt) {
    if (!world) return;
    const r = world.refs;
    const time = state.time;
    for (let i = 0; i < r.flippers.length; i++) {
      r.flippers[i].group.rotation.y = -table.flippers[i].angle;
    }
    for (let i = 0; i < table.bumpers.length; i++) {
      const b = table.bumpers[i];
      const rb = r.bumpers[i];
      const pulse = 1 + 0.02 * Math.sin(time * 4 + b.phase) + b.flash * 0.07;
      rb.group.scale.setScalar(pulse);
      rb.bodyMat.emissiveIntensity = b.flash * 1.3;
      rb.domeMat.emissiveIntensity = b.flash * 1.3;
      rb.ringMat.emissiveIntensity = 0.25 + b.flash * 1.5;
    }
    for (const bankName of ['orb', 'ter']) {
      const arr = table.targets[bankName];
      for (let i = 0; i < arr.length; i++) {
        const t = arr[i];
        const rt = r.targets[bankName][i];
        const lit = t.lit;
        for (const m of rt.faceMats) {
          m.color.copy(lit ? rt.color : rt.dark);
          m.emissive.copy(lit ? rt.color : rt.dark);
          m.emissiveIntensity = lit ? 0.4 + t.flash * 0.8 : t.flash * 0.9;
        }
        rt.group.scale.setScalar(1 + t.flash * 0.12);
      }
    }
    for (let i = 0; i < table.slings.length; i++) {
      r.slingMats[i].emissiveIntensity = table.slings[i].flash * 1.4;
    }
    for (let i = 0; i < table.spinners.length; i++) {
      const sp = table.spinners[i];
      r.spinners[i].pivot.rotation.x = sp.angle;
      r.spinners[i].mat.emissiveIntensity = sp.flash * 1.2;
    }
    for (const dref of r.dropTargets) {
      const seg = dref.seg;
      const targetY = seg.up ? 0 : -34;
      dref.group.position.y += (targetY - dref.group.position.y) * Math.min(1, dt * 14);
      for (const m of dref.faceMats) {
        m.emissive.copy(seg.up ? dref.color : dref.dark);
        m.emissiveIntensity = seg.up ? 0.35 + seg.flash * 0.9 : 0;
      }
      dref.group.scale.setScalar(1 + seg.flash * 0.1);
    }
    if (r.saucer) {
      const jp = state.jackpot || 0;
      r.saucer.ringMat.emissiveIntensity = 0.5 + Math.min(1.8, jp / 30000) + Math.sin(state.time * 4) * 0.2;
    }
    const charge = state.charge;
    r.rod.position.z = r.rodZ + charge * 30;
    for (let i = 0; i < r.meterMats.length; i++) {
      const m = r.meterMats[i];
      const lit = charge >= (i + 1) / 10 - 0.001;
      m.emissiveIntensity = lit ? 1.1 : 0;
      m.color.copy(lit ? m.userData.litColor : m.userData.darkColor);
    }
    for (let i = 0; i < r.chevrons.length; i++) {
      const c = r.chevrons[i];
      c.visible = state.gameState === 'ready';
      c.position.z = wz(780 - i * 26 - ((time * 40) % 26));
    }
    r.drainMat.emissiveIntensity = 0.45 + 0.35 * Math.abs(Math.sin(time * 5));
    for (let i = 0; i < r.ballMeshes.length; i++) {
      const m = r.ballMeshes[i];
      const b = state.balls[i];
      m.visible = !!b && !b.held;
      if (!b || b.held) continue;
      m.position.set(wx(b.x), b.r, wz(b.y));
      if (!b._q) b._q = new THREE.Quaternion();
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1 && dt > 0) {
        axis.set(b.vy, 0, -b.vx).normalize();
        dq.setFromAxisAngle(axis, (sp * dt) / b.r);
        b._q.premultiply(dq);
        m.quaternion.copy(b._q);
      }
    }
  }

  function render(dt, shake) {
    for (const p of space.planets) {
      if (p.isRing) p.mesh.rotation.z += dt * p.speed;
      else p.mesh.rotation.y += dt * p.speed;
    }
    if (shake > 0.001) {
      camera.position.set(
        basePos.x + (Math.random() - 0.5) * shake * 42,
        basePos.y + (Math.random() - 0.5) * shake * 32,
        basePos.z + (Math.random() - 0.5) * shake * 42
      );
    } else {
      camera.position.copy(basePos);
    }
    camera.lookAt(lookTarget);
    renderer.render(scene, camera);
  }

  function project(x, y, z) {
    projV.set(wx(x), z, wz(y)).project(camera);
    return {
      x: (projV.x * 0.5 + 0.5) * cssW,
      y: (-projV.y * 0.5 + 0.5) * cssH,
      visible: projV.z < 1,
    };
  }

  resize();

  return { rebuild, sync, render, resize, project, renderer, scene, camera };
}
