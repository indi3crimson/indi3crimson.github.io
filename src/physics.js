import RAPIER from '../vendor/rapier.js';

let ready;

/** Rapier world whose bodies move the meshes they were created with. onHit(strength, mass) reports knocks. */
export async function createPhysics(onHit) {
  await (ready ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  const items = [], hits = new RAPIER.EventQueue(true);
  const spawn = ({ body, mesh, home }) => {
    body.setTranslation(home.p, true); body.setRotation(home.q, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };
  return {
    RAPIER, world, items,
    /** Position and rotate the mesh first; the body starts where the mesh is. */
    add(mesh, shape, { density = 1, friction = .7, bounce = .2, data } = {}) {
      const p = mesh.position, q = mesh.quaternion;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setCcdEnabled(true));
      const collider = world.createCollider(shape.setDensity(density).setFriction(friction).setRestitution(bounce)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS), body);
      // Well above what resting or stacked bodies feel, so only knocks count.
      collider.setContactForceEventThreshold(Math.max(body.mass(), .3) * 160);
      const item = { body, mesh, data, home: { p: p.clone(), q: q.clone() } };
      mesh.userData.item = item;
      items.push(item);
      return item;
    },
    /** Immovable box, at a mesh's transform or at x, y, z. */
    wall(hx, hy, hz, x, y, z, q = { x: 0, y: 0, z: 0, w: 1 }) {
      return world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setFriction(.8));
    },
    step(dt) {
      world.timestep = dt;
      world.step(hits);
      hits.drainContactForceEvents((e) => {
        const a = world.getCollider(e.collider1())?.parent()?.mass() || Infinity, b = world.getCollider(e.collider2())?.parent()?.mass() || Infinity;
        const mass = Math.min(a, b);
        if (mass < Infinity) onHit(e.maxForceMagnitude() / (mass * 2500), mass);
      });
      for (const item of items) {
        if (item.body.translation().y < -8) spawn(item);
        item.mesh.position.copy(item.body.translation());
        item.mesh.quaternion.copy(item.body.rotation());
      }
    },
    reset() { items.forEach(spawn) },
    dispose() { hits.free(); world.free() },
  };
}
