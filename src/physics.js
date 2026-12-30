import RAPIER from '../vendor/rapier.js';

let ready;

/** Rapier world whose bodies move the meshes they were created with. */
export async function createPhysics() {
  await (ready ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  const items = [];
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
      world.createCollider(shape.setDensity(density).setFriction(friction).setRestitution(bounce), body);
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
      world.step();
      for (const item of items) {
        if (item.body.translation().y < -8) spawn(item);
        item.mesh.position.copy(item.body.translation());
        item.mesh.quaternion.copy(item.body.rotation());
      }
    },
    reset() { items.forEach(spawn) },
    dispose() { world.free() },
  };
}
