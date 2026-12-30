import { createPhysics } from '../physics.js';
import { projects, skills, ROLES } from '../content.js';

const WHEELS = [[-.95, -1.25], [.95, -1.25], [-.95, 1.25], [.95, 1.25]]; // front pair first, forward is -z
const REST = .45, RADIUS = .48, HUB = -.1;

export async function create(stage) {
  const { T, scene, camera, keys } = stage;
  const phys = await createPhysics((strength, mass) => stage.sound.thud(strength, .8 + Math.cbrt(mass) * .3));
  const { RAPIER, world } = phys;
  const V = (x, y, z) => new T.Vector3(x, y, z);

  const sun = stage.daylight(34, [45, 130]);
  const floor = new T.Mesh(new T.PlaneGeometry(500, 500), stage.mat('ground'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const grid = new T.GridHelper(300, 60);
  grid.material.dispose();
  grid.geometry.deleteAttribute('color');
  grid.material = stage.flat('soft', { transparent: true, opacity: .16 }, T.LineBasicMaterial);
  grid.position.y = .02;
  scene.add(floor, grid);

  // Ground and boundary
  phys.wall(150, 1, 150, 0, -1, 0);
  const curb = (x, z, w, d) => {
    const m = stage.box(w, 1, d, 'c4');
    m.position.set(x, .5, z);
    scene.add(m);
    phys.wall(w / 2, 10, d / 2, x, 10, z);
  };
  curb(-50, -40, 1, 121); curb(50, -40, 1, 121); curb(0, 20, 101, 1); curb(0, -100, 101, 1);

  const fixed = (mesh, w, h, d) => {
    scene.add(mesh);
    phys.wall(w / 2, h / 2, d / 2, mesh.position.x, mesh.position.y, mesh.position.z, mesh.quaternion);
  };
  const crate = (text, size, x, y, z, role) => {
    const m = stage.textBox(text, size, size, size, role, true);
    m.position.set(x, y, z);
    scene.add(m);
    phys.add(m, RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2), { density: .12 });
  };

  // Signs with a pad in front; parking on the pad offers to open the details.
  const zones = [], pins = [];
  const ring = new T.TorusGeometry(2.6, .09, 6, 40);
  const sign = (id, label, x, z, turn, role, w = 8, h = 3.4) => {
    const m = stage.textBox(label.replace(' ', '\n'), w, h, .6, role);
    m.position.set(x, h / 2 + .6, z);
    m.rotation.y = turn;
    fixed(m, w, h + 1.2, .6);
    const pad = new T.Mesh(ring, stage.flat('accent'));
    pad.position.set(x + Math.sin(turn) * 5, .08, z + Math.cos(turn) * 5);
    pad.rotation.x = -Math.PI / 2;
    scene.add(pad);
    zones.push({ id, label, at: pad.position });
  };
  projects().forEach(({ id, name }, i) => {
    const side = i % 2 ? 1 : -1;
    sign(id, name, side * 13, -28 - Math.floor(i / 2) * 17, -side * .75, ROLES[i % 5]);
  });
  sign('kellton', 'Kellton', 34, -14, -.6, 'c1');
  sign('effcon', 'EFFCON', 42, -2, -1.2, 'c3');
  sign('contact', 'Say hello', 13, -79, -.75, 'accent');

  // Things to hit: the name, a crate tower of skills, bowling pins
  ['PRASHANT', 'MAHARANA'].forEach((word, row) => [...word].forEach((ch, i) =>
    crate(ch, 1.7, (i - 3.5) * 1.85, .86, -11 - row * 4, ROLES[(i + row) % 3])));
  const list = skills().map((s) => s.replace(' ', '\n'));
  for (let level = 0, n = 5, k = 0; n > 0; level++, n--)
    for (let i = 0; i < n; i++, k++) crate(list[k % list.length], 2, -32 + (i - (n - 1) / 2) * 2.1, 1.01 + level * 2.01, -12, ROLES[k % 5]);
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) {
    const pin = new T.Mesh(new T.CylinderGeometry(.32, .5, 2.6, 10), stage.mat('c5'));
    pin.castShadow = true;
    pin.position.set(-34 + (i - row / 2) * 1.8, 1.31, -62 - row * 1.6);
    scene.add(pin);
    pins.push(phys.add(pin, RAPIER.ColliderDesc.cylinder(1.3, .42), { density: .15 }));
  }
  const ball = stage.ball(1.5, 'c1');
  ball.position.set(-34, 1.5, -44);
  scene.add(ball);
  phys.add(ball, RAPIER.ColliderDesc.ball(1.5), { density: .25, bounce: .4 });

  const ramp = (x, z, turn) => {
    const m = stage.box(6, .5, 9, 'c2');
    m.position.set(x, 1, z);
    m.rotation.set(.27, turn, 0, 'YXZ');
    fixed(m, 6, .5, 9);
  };
  ramp(0, -44, 0); ramp(32, -48, 0); ramp(32, -66, Math.PI);

  // Race gates, in driving order. The first is both start and finish.
  const course = [[12, 3], [23, -30], [24, -72], [0, -91], [-24, -72], [-23, -30], [-12, 3]].map(([x, z]) => V(x, 0, z));
  const gates = course.map((at, i) => {
    const before = course.at(i - 1), after = course[(i + 1) % course.length], g = new T.Group();
    g.position.copy(at);
    g.rotation.y = Math.atan2(before.x - after.x, before.z - after.z);
    const bar = new T.Mesh(new T.BoxGeometry(8.4, .7, .4), stage.mat('c4'));
    bar.position.y = 4.6;
    g.add(bar);
    for (const s of [-4, 4]) {
      const post = new T.Mesh(new T.CylinderGeometry(.18, .18, 4.6, 10), stage.mat('c4'));
      post.position.set(s, 2.3, 0);
      post.castShadow = true;
      g.add(post);
      const p = V(s, 2.3, 0).applyEuler(g.rotation).add(at);
      phys.wall(.18, 2.3, .18, p.x, p.y, p.z);
    }
    scene.add(g);
    return { at, bar };
  });
  const nearCourse = (x, z) => course.some((a, i) => {
    const line = new T.Line3(a, course[(i + 1) % course.length]);
    return line.closestPointToPoint(V(x, 0, z), true, V(0, 0, 0)).distanceTo(V(x, 0, z)) < 5.5;
  });

  // Gems: hidden behind things, in corners, and above the ramps
  const gemShape = new T.OctahedronGeometry(.6);
  const gems = [[0, 5.2, -52], [32, 5.2, -57], [-45, 1.2, 15], [45, 1.2, 15], [-45, 1.2, -95], [45, 1.2, -95], [-32, 1.2, -17], [-34, 1.2, -72]].map(([x, y, z]) => {
    const m = new T.Mesh(gemShape, stage.flat('accent'));
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  });

  // Trees, kept off the roads
  const leaf = new T.ConeGeometry(1.5, 3.6, 7), trunk = new T.CylinderGeometry(.25, .3, 1.2, 6);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, x = Math.cos(a) * (20 + (i * 7) % 27), z = -40 + Math.sin(a) * (22 + (i * 11) % 34);
    const near = (p, r) => Math.hypot(p.x - x, p.z - z) < r;
    if (Math.abs(x) < 19 || nearCourse(x, z) || gems.some((q) => near(q.position, 4)) || zones.some((q) => near(q.at, 9)) || phys.items.some((q) => near(q.home.p, 6)) || (x > 24 && x < 40 && z < -36)) continue;
    const top = new T.Mesh(leaf, stage.mat('c2')), stem = new T.Mesh(trunk, stage.mat('c4'));
    top.position.set(x, 2.8, z); stem.position.set(x, .6, z);
    top.castShadow = true;
    scene.add(top, stem);
    phys.wall(.35, 2, .35, x, 2, z);
  }

  // Car: Rapier's ray-cast vehicle, with real suspension and tyre friction
  const car = new T.Group();
  const part = (mesh, x, y, z) => { mesh.position.set(x, y, z); car.add(mesh); return mesh };
  part(stage.slab([[-1.8, -.24], [1.8, -.24], [1.84, .3], [1.2, .36], [-.7, .32], [-1.7, .1]], 1.62, 'accent'), 0, 0, 0);
  part(stage.slab([[-.72, .26], [-.12, .82], [.78, .82], [1.35, .3]], 1.26, 'c4', .05), 0, 0, 0); // glass
  part(stage.slab([[-.14, .78], [-.08, .88], [.76, .88], [.84, .78]], 1.3, 'accent', .03), 0, 0, 0); // roof
  part(stage.box(1.74, .16, .2, 'c4'), 0, -.2, -1.84); // bumpers
  part(stage.box(1.74, .16, .2, 'c4'), 0, -.2, 1.84);
  part(stage.box(1.66, .06, .36, 'c4'), 0, .74, 1.7); // spoiler
  const headlight = new T.MeshBasicMaterial({ color: '#fff3d6' }), brakeLight = new T.MeshBasicMaterial();
  for (const s of [-1, 1]) {
    part(stage.box(.06, .42, .2, 'c4'), s * .6, .52, 1.7);
    part(new T.Mesh(new T.BoxGeometry(.36, .13, .06), headlight), s * .56, .02, -1.83);
    part(new T.Mesh(new T.BoxGeometry(.4, .11, .06), brakeLight), s * .56, .14, 1.89);
  }
  car.position.set(0, 1.2, 8);
  scene.add(car);
  const { body } = phys.add(car, RAPIER.ColliderDesc.cuboid(.85, .28, 1.75), { density: 0, friction: .3 });
  // Mass sits below the floor pan so the car resists rolling over.
  body.setAdditionalMassProperties(12, { x: 0, y: -.45, z: 0 }, { x: 14, y: 14, z: 6 }, { x: 0, y: 0, z: 0, w: 1 }, true);
  body.setAngularDamping(.8);
  const rig = world.createVehicleController(body);
  const tyre = new T.CylinderGeometry(RADIUS, RADIUS, .4, 18).rotateZ(Math.PI / 2);
  const hub = new T.BoxGeometry(.42, RADIUS * 1.3, .12);
  const wheels = WHEELS.map(([x, z], i) => {
    rig.addWheel({ x, y: HUB, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS);
    rig.setWheelSuspensionStiffness(i, 32);
    rig.setWheelSuspensionCompression(i, 3.2);
    rig.setWheelSuspensionRelaxation(i, 4.2);
    rig.setWheelMaxSuspensionTravel(i, .35);
    rig.setWheelFrictionSlip(i, i < 2 ? 2.4 : 2.1);
    const w = new T.Mesh(tyre, stage.mat('c4'));
    w.add(new T.Mesh(hub, stage.mat('c5')));
    w.castShadow = true;
    w.rotation.order = 'YXZ';
    car.add(w);
    return w;
  });

  const right = () => {
    const p = body.translation(), f = V(0, 0, -1).applyQuaternion(car.quaternion);
    const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-f.x, -f.z));
    body.setTranslation({ x: p.x, y: 1.4, z: p.z }, true);
    body.setRotation(q, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };

  // --- Challenges: best results are kept in this browser ---
  const best = { lap: null, pins: 0, gems: [] };
  try { Object.assign(best, JSON.parse(localStorage.drive ?? '{}')) } catch {}
  const save = () => { try { localStorage.drive = JSON.stringify(best) } catch {} };
  let nextGate = 0, lap = null, note = '', noteFor = 0;
  const say = (text) => { note = text; noteFor = 3 };
  const showGate = () => gates.forEach((g, i) => { g.bar.material = stage.mat(i === nextGate ? 'accent' : 'c4') });
  const showGems = () => gems.forEach((g, i) => { g.visible = !best.gems.includes(i) });
  showGate(); showGems();
  const up = new T.Vector3();
  function play(dt, c) {
    if (lap !== null) lap += dt;
    if (Math.hypot(c.x - gates[nextGate].at.x, c.z - gates[nextGate].at.z) < 4.4) {
      if (nextGate === 0) {
        if (lap !== null) {
          const record = best.lap === null || lap < best.lap;
          say(`Lap ${lap.toFixed(1)} s${record ? ', a new best!' : ''}`);
          if (record) { best.lap = lap; save() }
        } else say('Go!');
        lap = 0;
      }
      stage.sound.ping(nextGate * 2);
      nextGate = (nextGate + 1) % gates.length;
      showGate();
    }
    gems.forEach((g, i) => {
      g.rotation.y += dt * 2;
      if (!g.visible || g.position.distanceTo(c) > 2) return;
      best.gems.push(i);
      save(); showGems();
      stage.sound.ping(12);
      say(best.gems.length === gems.length ? 'You found every gem!' : 'Found a gem!');
    });
    const down = pins.filter(({ body, mesh }) => body.translation().y < 0 || up.set(0, 1, 0).applyQuaternion(mesh.quaternion).y < .7).length;
    if (down > best.pins) {
      best.pins = down;
      save();
      if (down === pins.length) say('Every pin down!');
    }
    noteFor -= dt;
    stage.ui.score([
      noteFor > 0 && note,
      lap === null ? 'Laps start at the lit gate, right of the start' : `Lap ${lap.toFixed(1)} s`,
      best.lap !== null && `Best ${best.lap.toFixed(1)} s`,
      `Pins ${down}/${pins.length}`,
      `Gems ${best.gems.length}/${gems.length}`,
    ].filter(Boolean).join('  ·  '));
  }

  let steer = 0, zone = null, heading = 0;
  const eye = V(0, 6, 20), look = V(0, 1, 0), tmp = V(0, 0, 0);
  const down = (...codes) => codes.some((c) => keys.has(c));

  return {
    usesKeys: true,
    help: stage.coarse ? 'Drive onto a ring to read about it.' : 'Arrow keys or WASD to drive, Space to brake, R to flip upright. Stop on a ring and press Enter to read.',
    actions: [['Flip upright', right], ['Reset', () => {
      phys.reset();
      steer = nextGate = 0; lap = null;
      if (best.gems.length === gems.length) { best.gems = []; save(); showGems() }
      showGate();
    }]],
    step(dt) {
      const speed = body.linvel(), fwd = tmp.set(0, 0, -1).applyQuaternion(car.quaternion);
      const v = speed.x * fwd.x + speed.y * fwd.y + speed.z * fwd.z; // signed forward speed, m/s
      const gas = (down('ArrowUp', 'KeyW') ? 1 : 0) - (down('ArrowDown', 'KeyS') ? 1 : 0);
      const turn = (down('ArrowLeft', 'KeyA') ? 1 : 0) - (down('ArrowRight', 'KeyD') ? 1 : 0);
      if (keys.delete('KeyR')) right();
      if (gas) body.wakeUp(); // engine force alone does not wake a sleeping body

      steer += (turn * .55 / (1 + Math.abs(v) * .055) - steer) * (1 - Math.exp(-9 * dt));
      const braking = down('Space') || (gas && gas * v < -1.5);
      const top = gas > 0 ? 24 : 9;
      const push = braking || Math.abs(v) > top ? 0 : gas * 46;
      for (let i = 0; i < 4; i++) {
        rig.setWheelSteering(i, i < 2 ? steer : 0);
        rig.setWheelEngineForce(i, -push);
        rig.setWheelBrake(i, braking ? .9 : gas ? 0 : .08);
      }
      rig.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (c) => c.parent()?.handle !== body.handle);
      phys.step(dt);

      wheels.forEach((w, i) => {
        w.position.set(WHEELS[i][0], HUB - (rig.wheelSuspensionLength(i) ?? REST), WHEELS[i][1]);
        w.rotation.set(-(rig.wheelRotation(i) ?? 0), i < 2 ? steer : 0, 0);
      });

      brakeLight.color.set(braking ? '#ff4040' : '#7a0c0c');
      stage.sound.engine(Math.abs(v), !!gas);
      play(dt, car.position);

      // Chase camera and a shadow frustum that travel with the car
      fwd.set(0, 0, -1).applyQuaternion(car.quaternion);
      const want = Math.atan2(-fwd.x, -fwd.z), ease = 1 - Math.exp(-3.5 * dt);
      heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * ease;
      const back = (stage.portrait ? 15 : 11) + Math.abs(v) * .12, c = car.position;
      eye.lerp(tmp.set(c.x + Math.sin(heading) * back, c.y + back * .45, c.z + Math.cos(heading) * back), 1 - Math.exp(-7 * dt));
      look.lerp(tmp.set(c.x - Math.sin(heading) * 3, c.y + 1.2, c.z - Math.cos(heading) * 3), 1 - Math.exp(-12 * dt));
      camera.position.copy(eye);
      camera.lookAt(look);
      sun.position.set(c.x + 14, 30, c.z + 14);
      sun.target.position.set(c.x, 0, c.z - 8);

      const here = zones.find((q) => Math.hypot(q.at.x - c.x, q.at.z - c.z) < 3.2) ?? null;
      if (here !== zone) {
        zone = here;
        stage.ui.prompt(zone && `Open ${zone.label}`, zone && (() => stage.ui.open(zone.id)));
      }
    },
    dispose() { stage.ui.prompt(); stage.ui.score(); rig.free(); phys.dispose() },
  };
}
