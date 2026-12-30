import { projects, ROLES } from '../content.js';

const GM = 120, SUN_R = 2, TRAIL = 110, FAR = 75, MAX_COMETS = 40;

export async function create(stage) {
  const { T, scene, camera } = stage;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  const sun = stage.ball(SUN_R, 'accent');
  sun.castShadow = sun.receiveShadow = false;
  sun.material = stage.flat('accent');
  stage.onTheme((look) => { if (look.bloom) sun.material.color.multiplyScalar(2.2) }); // bright enough to bloom
  const light = new T.PointLight('#fff', 1, 0, 1);
  stage.onTheme((look) => { light.intensity = look.sun * 16 });
  scene.add(sun, light);

  const stars = new T.BufferGeometry();
  stars.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: 1500 }, () => V().randomDirection().multiplyScalar(120 + Math.random() * 120).toArray()).flat(), 3));
  scene.add(new T.Points(stars, stage.flat('soft', { size: 1.6, sizeAttenuation: false, transparent: true, opacity: .7 }, T.PointsMaterial)));

  // mu is G times mass. Planets are light enough for the orbits to stay stable.
  const bodies = [];
  function addBody(mesh, role, mu, r, p, v, extra) {
    const geo = new T.BufferGeometry(), pts = new Float32Array(TRAIL * 3), rgba = new Float32Array(TRAIL * 4);
    for (let i = 0; i < TRAIL; i++) { p.toArray(pts, i * 3); rgba.set([1, 1, 1, (1 - i / TRAIL) ** 2 * .8], i * 4) }
    geo.setAttribute('position', new T.BufferAttribute(pts, 3));
    geo.setAttribute('color', new T.BufferAttribute(rgba, 4));
    const trail = new T.Line(geo, stage.flat(role, { vertexColors: true, transparent: true, depthWrite: false }, T.LineBasicMaterial));
    trail.frustumCulled = false;
    scene.add(mesh, trail);
    const b = { mesh, trail, pts, mu, r, p, v, a: V(), ...extra };
    mesh.userData.body = b;
    bodies.push(b);
    return b;
  }
  const toOrbit = (b) => {
    b.p.set(Math.cos(b.phase) * b.orbit, 0, Math.sin(b.phase) * b.orbit);
    b.v.set(-Math.sin(b.phase), 0, Math.cos(b.phase)).multiplyScalar(Math.sqrt(GM / b.orbit));
    for (let i = 0; i < TRAIL; i++) b.p.toArray(b.pts, i * 3);
  };
  projects().forEach(({ id, name }, i) => {
    const r = [1.05, 1, .75, .7, .65, .55, .5][i] ?? .5, role = ROLES[i % 5];
    const mesh = stage.ball(r, role);
    if (i < 2) {
      const halo = new T.Mesh(new T.RingGeometry(r * 1.45, r * 2, 48), stage.flat(role, { side: T.DoubleSide, transparent: true, opacity: .55 }));
      halo.rotation.x = -1.2;
      mesh.add(halo);
    }
    const tag = new T.Sprite(stage.flat('ink', { map: stage.textTexture(name, 6, 1), transparent: true, depthTest: false }, T.SpriteMaterial));
    tag.scale.set(6, 1, 1);
    scene.add(tag);
    toOrbit(addBody(mesh, role, .03 + r * .04, r, V(), V(), { id, tag, orbit: 5 + i * 2.7, phase: i * 2.4 }));
  });

  const remove = (b) => {
    bodies.splice(bodies.indexOf(b), 1);
    for (const o of [b.mesh, b.trail]) {
      scene.remove(o);
      o.traverse((n) => { if (n.geometry) n.geometry.dispose() });
    }
    b.trail.material.dispose();
  };

  // Every body pulls on every other one; velocity Verlet keeps the energy steady.
  const d = V();
  function accelerate() {
    for (const b of bodies) b.a.copy(b.p).multiplyScalar(-GM / Math.max(b.p.length(), .5) ** 3);
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      const r = Math.max(d.subVectors(b.p, a.p).length(), .3) ** 3;
      a.a.addScaledVector(d, b.mu / r);
      b.a.addScaledVector(d, -a.mu / r);
    }
  }
  function integrate(dt) {
    for (const b of bodies) { b.v.addScaledVector(b.a, dt / 2); b.p.addScaledVector(b.v, dt) }
    accelerate();
    for (const b of bodies) b.v.addScaledVector(b.a, dt / 2);
  }
  let flare = 0;
  function collide() {
    for (const b of [...bodies]) {
      const dist = b.p.length();
      if (dist < SUN_R + b.r * .5 || dist > FAR) {
        if (dist < FAR) { flare = 1; stage.sound.thud(1, 2.5) }
        if (b.id) toOrbit(b); else remove(b);
      }
    }
    // Comets that hit something merge into it and pass on their momentum.
    for (const c of bodies.filter((b) => !b.id)) {
      const hit = bodies.find((b) => b !== c && b.p.distanceTo(c.p) < b.r + c.r);
      if (!hit) continue;
      hit.v.multiplyScalar(hit.mu).addScaledVector(c.v, c.mu).divideScalar(hit.mu + c.mu);
      if (!hit.id) hit.mu += c.mu;
      hit.pop = 1;
      stage.sound.ping(Math.round(12 - hit.r * 12));
      remove(c);
    }
  }
  accelerate();

  // Slingshot: pull back from a planet, or from empty space for a new comet
  const plane = new T.Plane(V(0, 1, 0), 0), cursor = V(), pull = V();
  const path = new T.Line(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(240 * 3), 3)),
    stage.flat('ink', { transparent: true, opacity: .8 }, T.LineBasicMaterial));
  path.frustumCulled = path.visible = false;
  scene.add(path);
  let aim = null, count = 0;
  const launchV = () => pull.subVectors(aim.body ? aim.body.p : aim.p, cursor).multiplyScalar(.9).clampLength(0, 16);

  function preview() {
    // shortcut: the preview only feels the sun, add planets if they get heavy enough to matter.
    const p = (aim.body ? aim.body.p : aim.p).clone(), v = launchV().clone(), a = V(), out = path.geometry.attributes.position;
    if (aim.body) v.add(aim.body.v);
    let n = 0;
    for (; n < 240 && p.length() > SUN_R; n++) {
      out.setXYZ(n, p.x, p.y, p.z);
      for (let k = 0; k < 2; k++) {
        v.addScaledVector(a.copy(p).multiplyScalar(-GM / p.length() ** 3), .015);
        p.addScaledVector(v, .015);
      }
    }
    out.needsUpdate = true;
    path.geometry.setDrawRange(0, n);
  }

  const throwComet = (p, v) => {
    const comets = bodies.filter((b) => !b.id);
    if (comets.length >= MAX_COMETS) remove(comets[0]);
    const role = ROLES[count++ % 5];
    addBody(stage.ball(.24, role), role, .004, .24, p.clone(), v.clone(), {});
    accelerate();
  };

  let zoom = 1; // narrow screens see the system from further away, so draw it larger
  return {
    help: 'Pull back anywhere and let go to launch a comet. Pull a planet to knock it off course, or tap it to read about it.',
    actions: [
      ['Comet shower', () => {
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * 6.28, r = 24 + Math.random() * 8, s = Math.sqrt(GM / r) * (.5 + Math.random() * .6);
          throwComet(V(Math.cos(a) * r, 0, Math.sin(a) * r), V(-Math.sin(a) * s, 0, Math.cos(a) * s));
        }
      }],
      ['Reset', () => { bodies.filter((b) => !b.id).forEach(remove); bodies.forEach(toOrbit); accelerate() }],
    ],
    resize() {
      const back = Math.max(55, 25 / Math.tan(camera.fov * Math.PI / 360) / camera.aspect);
      camera.position.set(0, back * .72, back * .72);
      camera.lookAt(0, 0, 1);
      zoom = Math.max(1, back / 75);
      for (const b of bodies) b.tag?.scale.set(6 * zoom, zoom, 1);
    },
    down(p) {
      if (!stage.aim(p).ray.intersectPlane(plane, cursor)) return;
      // Generous hit area, since the planets are small and moving.
      const near = bodies.filter((b) => b.id).sort((a, b) => a.p.distanceTo(cursor) - b.p.distanceTo(cursor))[0];
      aim = { p: cursor.clone(), body: near.p.distanceTo(cursor) < (near.r + 1) * zoom ? near : null };
    },
    move(p) {
      if (!aim) return;
      stage.aim(p).ray.intersectPlane(plane, cursor);
      aim.moved = true;
    },
    up(p, tap) {
      if (!aim) return;
      if (!tap) stage.sound.whoosh();
      const { body, moved } = aim, v = launchV().clone(), at = aim.p;
      aim = null;
      path.visible = false;
      if (tap) { if (body) stage.ui.open(body.id) }
      else if (moved && body) body.v.add(v);
      else if (moved) throwComet(at, v);
    },
    step(dt) {
      for (let i = 0; i < 4; i++) integrate(dt / 4);
      collide();
      path.visible = !!aim?.moved;
      if (path.visible) preview();
      for (const b of bodies) {
        b.pts.copyWithin(3, 0, TRAIL * 3 - 3);
        b.p.toArray(b.pts, 0);
        b.trail.geometry.attributes.position.needsUpdate = true;
        b.mesh.position.copy(b.p);
        b.mesh.rotation.y += dt * .6;
        b.pop = Math.max(0, (b.pop ?? 0) - dt * 3);
        b.mesh.scale.setScalar(zoom * (1 + b.pop * .5));
        b.tag?.position.set(b.p.x, 0, b.p.z - (b.r + 1) * zoom);
      }
      flare = Math.max(0, flare - dt * 2);
      sun.scale.setScalar(1 + flare * .25);
      sun.rotation.y += dt * .1;
    },
  };
}
