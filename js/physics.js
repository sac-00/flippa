export const PHYS_DT = 1 / 240;

export function launchVelocity(charge, gravity) {
  return -(820 + 620 * charge) * Math.sqrt(gravity / 900);
}

export function createBall(x, y) {
  return { x, y, vx: 0, vy: 0, r: 9, rot: 0, stuckTime: 0, stuckCount: 0, held: false, heldUntil: 0, trail: [] };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function collideSegment(ball, seg) {
  const abx = seg.bx - seg.ax;
  const aby = seg.by - seg.ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? clamp(((ball.x - seg.ax) * abx + (ball.y - seg.ay) * aby) / len2, 0, 1) : 0;
  const px = seg.ax + abx * t;
  const py = seg.ay + aby * t;
  let dx = ball.x - px;
  let dy = ball.y - py;
  let dist = Math.hypot(dx, dy);
  const minDist = ball.r + (seg.r || 0);
  if (dist >= minDist) return null;
  if (dist < 1e-6) {
    dx = 0;
    dy = -1;
    dist = 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const e = seg.e ?? 0.35;
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    const tx = -ny;
    const ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;
    const fr = seg.fric ?? 0.04;
    ball.vx -= vt * fr * tx;
    ball.vy -= vt * fr * ty;
    return { nx, ny, speed: -vn };
  }
  return { nx, ny, speed: 0 };
}

function collideCircle(ball, c) {
  let dx = ball.x - c.x;
  let dy = ball.y - c.y;
  let dist = Math.hypot(dx, dy);
  const minDist = ball.r + c.r;
  if (dist >= minDist) return null;
  if (dist < 1e-6) {
    dx = 0;
    dy = -1;
    dist = 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const e = c.e ?? 0.5;
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    return { nx, ny, speed: -vn };
  }
  return { nx, ny, speed: 0 };
}

function collideFlipper(ball, f) {
  const tx = f.px + Math.cos(f.angle) * f.len;
  const ty = f.py + Math.sin(f.angle) * f.len;
  const abx = tx - f.px;
  const aby = ty - f.py;
  const t = clamp(((ball.x - f.px) * abx + (ball.y - f.py) * aby) / (abx * abx + aby * aby), 0, 1);
  const px = f.px + abx * t;
  const py = f.py + aby * t;
  let dx = ball.x - px;
  let dy = ball.y - py;
  let dist = Math.hypot(dx, dy);
  const minDist = ball.r + f.r;
  if (dist >= minDist) return null;
  if (dist < 1e-6) {
    dx = 0;
    dy = -1;
    dist = 1;
  }
  let nx = dx / dist;
  let ny = dy / dist;
  const rx = px - f.px;
  const ry = py - f.py;
  const vsx = -f.omega * ry;
  const vsy = f.omega * rx;
  let swept = false;
  if (f.pressed && Math.abs(f.omega) > 8) {
    const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const ba = Math.atan2(ball.y - f.py, ball.x - f.px);
    const rel = norm(ba - f.angle);
    const delta = norm((f.prevAngle ?? f.angle) - f.angle);
    const lo = Math.min(0, delta) - 0.06;
    const hi = Math.max(0, delta) + 0.06;
    const rad = Math.hypot(ball.x - f.px, ball.y - f.py);
    const vsLen = Math.hypot(vsx, vsy);
    if (rad < f.len + minDist && rel >= lo && rel <= hi && vsLen > 1 && nx * vsx + ny * vsy < 0) {
      nx = vsx / vsLen;
      ny = vsy / vsLen;
      ball.x = px + nx * minDist;
      ball.y = py + ny * minDist;
      swept = true;
    }
  }
  if (!swept) {
    ball.x += nx * (minDist - dist);
    ball.y += ny * (minDist - dist);
  }
  const relx = ball.vx - vsx;
  const rely = ball.vy - vsy;
  const vn = relx * nx + rely * ny;
  if (vn < 0) {
    const e = 0.45;
    ball.vx = vsx + relx - (1 + e) * vn * nx;
    ball.vy = vsy + rely - (1 + e) * vn * ny;
    if (Math.abs(f.omega) > 8) {
      const boost = Math.min(Math.abs(f.omega), 34) * 6;
      ball.vx += nx * boost;
      ball.vy += ny * boost;
    }
    return { nx, ny, speed: -vn };
  }
  return { nx, ny, speed: 0 };
}

export function updateFlipper(f, dt, pressed) {
  f.pressed = pressed;
  f.prevAngle = f.angle;
  const target = pressed ? f.active : f.rest;
  const speed = pressed ? 34 : 15;
  const diff = target - f.angle;
  const maxStep = speed * dt;
  const newAngle = Math.abs(diff) <= maxStep ? target : f.angle + Math.sign(diff) * maxStep;
  f.omega = dt > 0 ? (newAngle - f.angle) / dt : 0;
  f.angle = newAngle;
}

function handleHit(ball, obj, hit, world, events) {
  const interactive =
    obj.kind === 'bumper' || obj.kind === 'sling' || obj.kind === 'target' ||
    obj.kind === 'spinner' || obj.kind === 'drop';
  const cooled = world.now >= (obj._coolUntil || 0);
  if (obj.kick && hit.speed > 25 && cooled) {
    const k = obj.kick * (world.kickScale || 1);
    ball.vx += hit.nx * k;
    ball.vy += hit.ny * k;
    obj._coolUntil = world.now + (obj.cooldown || 0.1);
    obj.flash = 1;
    events.push({ type: obj.kind, obj, x: ball.x, y: ball.y, nx: hit.nx, ny: hit.ny, speed: hit.speed });
  } else if (interactive && hit.speed > 25 && cooled) {
    obj._coolUntil = world.now + (obj.cooldown || 0.2);
    obj.flash = 1;
    events.push({ type: obj.kind, obj, x: ball.x, y: ball.y, nx: hit.nx, ny: hit.ny, speed: hit.speed });
  } else if (hit.speed > 260 && cooled) {
    obj._coolUntil = world.now + 0.06;
    events.push({ type: 'wall', obj, x: ball.x, y: ball.y, speed: hit.speed });
  }
}

function segmentDistSq(ball, seg) {
  const abx = seg.bx - seg.ax;
  const aby = seg.by - seg.ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? clamp(((ball.x - seg.ax) * abx + (ball.y - seg.ay) * aby) / len2, 0, 1) : 0;
  const dx = ball.x - (seg.ax + abx * t);
  const dy = ball.y - (seg.ay + aby * t);
  return dx * dx + dy * dy;
}

export function stepBall(ball, dt, world, events) {
  ball.vy += world.gravity * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  for (const seg of world.segments) {
    if (seg.kind === 'drop' && !seg.up) continue;
    if (seg.kind === 'spinner') {
      const reach = ball.r + (seg.r || 0) + 2;
      if (world.now >= (seg._coolUntil || 0) && segmentDistSq(ball, seg) < reach * reach) {
        seg._coolUntil = world.now + (seg.cooldown || 0.25);
        seg.flash = 1;
        ball.vx *= 0.94;
        ball.vy *= 0.94;
        events.push({ type: 'spinner', obj: seg, x: ball.x, y: ball.y });
      }
      continue;
    }
    if (seg.when && !seg.when(ball)) continue;
    const hit = collideSegment(ball, seg);
    if (hit) handleHit(ball, seg, hit, world, events);
  }
  for (const c of world.circles) {
    if (c.kind === 'saucer') {
      if (world.now >= (c._coolUntil || 0) && Math.hypot(ball.x - c.x, ball.y - c.y) < c.r) {
        c._coolUntil = world.now + 0.5;
        events.push({ type: 'saucer', obj: c, ball, x: ball.x, y: ball.y });
      }
      continue;
    }
    const hit = collideCircle(ball, c);
    if (hit) handleHit(ball, c, hit, world, events);
  }
  for (const f of world.flippers) {
    const hit = collideFlipper(ball, f);
    if (hit && hit.speed > 200) {
      events.push({ type: 'flipper', side: f.side, x: ball.x, y: ball.y, speed: hit.speed });
    }
  }
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > world.speedCap) {
    ball.vx *= world.speedCap / sp;
    ball.vy *= world.speedCap / sp;
  }
}
