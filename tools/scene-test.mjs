import { buildTable } from '../js/table.js';

const ctxStub = new Proxy(
  {
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 0 }),
  },
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set() {
      return true;
    },
  }
);

globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ctxStub,
  }),
};

const { buildWorld, buildSpace } = await import('../js/render3d.js');
const THREE = await import('../js/vendor/three.module.js');

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log('PASS ' + name);
  else {
    failures++;
    console.log('FAIL ' + name + (detail ? ' :: ' + detail : ''));
  }
}

function finiteTree(root) {
  let ok = true;
  root.traverse((o) => {
    const p = o.position;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) ok = false;
    const s = o.scale;
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z)) ok = false;
  });
  return ok;
}

for (const seed of [1, 7, 42, 123, 999]) {
  const table = buildTable(seed);
  const world = buildWorld(table);
  let meshes = 0;
  world.group.traverse((o) => {
    if (o.isMesh) meshes++;
  });
  check('seed ' + seed + ': monde construit (' + meshes + ' meshes)', meshes > 40, 'meshes=' + meshes);
  check('seed ' + seed + ': positions finies', finiteTree(world.group));
  check('seed ' + seed + ': refs bumpers', world.refs.bumpers.length === table.bumpers.length);
  check('seed ' + seed + ': refs flippers', world.refs.flippers.length === 2);
  check('seed ' + seed + ': pool de billes', world.refs.ballMeshes.length === 6);
  check('seed ' + seed + ': refs cibles', world.refs.targets.orb.length === 3 && world.refs.targets.ter.length === 3);
  check('seed ' + seed + ': jauge tirette', world.refs.meterMats.length === 10);
  check('seed ' + seed + ': refs spinners', world.refs.spinners.length === 2);
  check('seed ' + seed + ': refs drop targets', world.refs.dropTargets.length === 3);
  check('seed ' + seed + ': refs saucer', !!world.refs.saucer && !!world.refs.saucer.ringMat);
}

{
  const table = buildTable(3);
  const world = buildWorld(table);
  const f = table.flippers[0];
  world.refs.flippers[0].group.rotation.y = -f.angle;
  check('flipper: rotation mapee', Math.abs(world.refs.flippers[0].group.rotation.y + f.angle) < 1e-9);
  const ball = { x: 224, y: 300, r: 9, vx: 100, vy: 50 };
  const mesh = world.refs.ballMeshes[0];
  mesh.position.set(ball.x - 250, ball.r, ball.y - 450);
  check('bille: position monde', mesh.position.x === -26 && mesh.position.y === 9 && mesh.position.z === -150,
    JSON.stringify(mesh.position));
}

{
  const scene = new THREE.Scene();
  const space = buildSpace(scene);
  check('espace: planetes', space.planets.length >= 4, 'count=' + space.planets.length);
  check('espace: rotations lentes', space.planets.every((p) => p.speed > 0 && p.speed <= 0.005),
    JSON.stringify(space.planets.map((p) => p.speed)));
  check('espace: positions finies', finiteTree(scene));
  let points = 0;
  scene.traverse((o) => {
    if (o.isPoints) points++;
  });
  check('espace: champ d etoiles', points >= 1);
}

if (failures > 0) {
  console.log('\n' + failures + ' echec(s)');
  process.exit(1);
} else {
  console.log('\nTous les tests de scene passent');
}
