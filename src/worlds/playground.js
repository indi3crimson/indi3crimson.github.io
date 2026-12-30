import { createPhysics } from '../physics.js';
import { projects, skills, ROLES } from '../content.js';

export async function create(stage) {
  const { T, scene, camera } = stage;
  const phys = await createPhysics((strength, mass) => stage.sound.thud(strength, .7 + Math.cbrt(mass) * .3));
  const { RAPIER, world } = phys;
  const narrow = stage.portrait, W = narrow ? 4 : 9, D = 5, H = 16;

  stage.daylight(16);
  const floor = new T.Mesh(new T.PlaneGeometry(200, 200), stage.mat('ground'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  scene.fog = new T.Fog('#000', 30, 90);
  stage.onTheme(() => scene.fog.color.copy(stage.css('bg')));

  phys.wall(50, 1, 50, 0, -1, 0);
  phys.wall(W, 1, D, 0, H + 1, 0);
  for (const s of [-1, 1]) {
    phys.wall(1, H, D + 1, s * (W + 1), H, 0);
    phys.wall(W + 1, H, 1, 0, H, s * (D + 1));
  }

  // Projects start as a stacked wall, skills rain down in front of it.
  const cols = narrow ? 2 : 4;
  projects().forEach(({ id, name }, i, all) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, all.length - row * cols);
    const mesh = stage.textBox(name.replace(' ', '\n'), 3, 1.6, 1, ROLES[i % 5]);
    mesh.position.set((i % cols - (inRow - 1) / 2) * 3.15, .8 + row * 1.61, -2);
    scene.add(mesh);
    phys.add(mesh, RAPIER.ColliderDesc.cuboid(1.5, .8, .5), { data: id, density: .8 });
  });
  skills().forEach((name, i) => {
    const s = 1.35;
    const mesh = stage.textBox(name.replace(' ', '\n'), s, s, s, ROLES[(i * 2 + 1) % 5], true);
    mesh.position.set(((i * 5) % 11 / 10 - .5) * (W - 1) * 1.8, 6 + i * .45, 1 + (i % 3) * 1.3);
    mesh.rotation.set(i, i * 2, i * 3);
    scene.add(mesh);
    phys.add(mesh, RAPIER.ColliderDesc.cuboid(s / 2, s / 2, s / 2), { bounce: .35 });
  });
  const wrecker = stage.ball(1.1, 'accent');
  wrecker.position.set(narrow ? 0 : 6, 1.2, 3);
  scene.add(wrecker);
  phys.add(wrecker, RAPIER.ColliderDesc.ball(1.1), { density: 4, bounce: .45 });

  // Dragging pins the grabbed point to a kinematic anchor, so throws keep their momentum.
  const plane = new T.Plane(), target = new T.Vector3(), pos = new T.Vector3(), normal = new T.Vector3();
  const meshes = phys.items.map((i) => i.mesh);
  let held;
  const follow = (p) => {
    if (!stage.aim(p).ray.intersectPlane(plane, target)) return;
    target.set(T.MathUtils.clamp(target.x, -W, W), T.MathUtils.clamp(target.y, .4, H - 1), T.MathUtils.clamp(target.z, -D, D));
  };

  let floating = false, tilting = false;
  const pull = (x, y, z) => {
    world.gravity = { x, y, z };
    for (const { body } of phys.items) body.wakeUp();
  };
  // Gravity follows the phone: upright pulls down, flat pulls to the back wall.
  const tilt = (e) => {
    if (e.beta === null) return;
    const b = T.MathUtils.degToRad(e.beta), g = T.MathUtils.degToRad(e.gamma), turn = T.MathUtils.degToRad(screen.orientation?.angle ?? 0);
    const x = Math.sin(g) * Math.cos(b), y = -Math.sin(b);
    pull(20 * (x * Math.cos(turn) - y * Math.sin(turn)), 20 * (x * Math.sin(turn) + y * Math.cos(turn)), -20 * Math.cos(b) * Math.cos(g));
  };
  const setTilt = async (want) => {
    if (want && await globalThis.DeviceOrientationEvent.requestPermission?.() === 'denied') return;
    tilting = want;
    removeEventListener('deviceorientation', tilt);
    if (want) addEventListener('deviceorientation', tilt); else pull(0, -20, 0);
  };
  return {
    help: 'Drag anything to pick it up, then throw it. Tap a project to read about it.',
    actions: [
      ['Blast', () => {
        for (const { body } of phys.items) {
          const p = body.translation(), dir = new T.Vector3(p.x, p.y + 2, p.z);
          const force = 34 / (1 + dir.length() * .22) * body.mass();
          dir.normalize().multiplyScalar(force);
          body.applyImpulse(dir, true);
          body.applyTorqueImpulse({ x: dir.z * .15, y: 0, z: -dir.x * .15 }, true);
        }
      }],
      ...(stage.coarse && globalThis.DeviceOrientationEvent ? [['Tilt', () => setTilt(!tilting)]] : []),
      ['Gravity', () => {
        if (tilting) setTilt(false);
        floating = !floating;
        world.gravity = { x: 0, y: floating ? 0 : -20, z: 0 };
        for (const { body } of phys.items) {
          body.setLinearDamping(floating ? .25 : 0);
          const m = body.mass();
          body.wakeUp();
          if (floating) body.applyImpulse({ x: (Math.random() - .5) * 2 * m, y: (2 + Math.random() * 2) * m, z: 0 }, true);
        }
      }],
      ['Reset', () => phys.reset()],
    ],
    resize() {
      const back = Math.max(19, (W + 1.2) / Math.tan(camera.fov * Math.PI / 360) / camera.aspect + 4);
      camera.position.set(0, back * .3, back);
      camera.lookAt(0, back * .12, 0);
    },
    down(p) {
      const hit = stage.pick(p, meshes);
      if (!hit) return;
      let mesh = hit.object;
      while (!mesh.userData.item) mesh = mesh.parent;
      const { item } = mesh.userData;
      const local = mesh.worldToLocal(hit.point.clone());
      const anchor = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(hit.point.x, hit.point.y, hit.point.z));
      world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, local), anchor, item.body, true);
      item.body.setAngularDamping(5);
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(normal), hit.point);
      target.copy(hit.point);
      held = { item, anchor };
    },
    move(p) { if (held) follow(p) },
    up(p, tap) {
      if (!held) return;
      const { body } = held.item;
      body.setAngularDamping(0);
      body.setLinvel(pos.copy(body.linvel()).clampLength(0, 32), true);
      world.removeRigidBody(held.anchor);
      const { data } = held.item;
      held = null;
      if (tap && data) stage.ui.open(data);
    },
    step(dt) {
      if (held) {
        pos.copy(held.anchor.translation()).lerp(target, 1 - Math.exp(-20 * dt));
        held.anchor.setNextKinematicTranslation(pos);
        held.item.body.wakeUp();
      }
      phys.step(dt);
    },
    dispose() { removeEventListener('deviceorientation', tilt); phys.dispose() },
  };
}
