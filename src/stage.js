import * as T from '../vendor/three.js';
import { LOOK } from './themes.js';
import { sound } from './sound.js';

/** One renderer shared by every world: scene, themed materials, input and the frame loop. */
export function createStage(canvas, ui) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = T.NeutralToneMapping;
  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new T.RoomEnvironment(), .04).texture;
  pmrem.dispose();

  const camera = new T.PerspectiveCamera(40, 1, .1, 400);
  const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 }));
  const renderPass = new T.RenderPass(new T.Scene(), camera);
  const bloom = new T.UnrealBloomPass(new T.Vector2(1, 1), 0, .5, .75);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(new T.OutputPass());

  const ray = new T.Raycaster();
  let world, visible = true, mountId = 0, themed = [], mats = {}, last = 0, slow = 0;
  let ratio = Math.min(devicePixelRatio, 2);

  const css = (name) => new T.Color(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
  const contrast = (c) => (.2126 * c.r + .7152 * c.g + .0722 * c.b > .3 ? new T.Color('#1a1014') : new T.Color('#fff6f4'));

  const stage = {
    T, ui, sound, camera, renderer, css, keys: new Set(), usesKeys: false,
    scene: null, width: 1, height: 1,
    coarse: matchMedia('(pointer: coarse)').matches,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    get look() { return LOOK[document.documentElement.dataset.theme] },
    get running() { return !!world && visible },
    get portrait() { return this.width < this.height },

    /** Runs now and again on every theme change. */
    onTheme(fn) { themed.push(fn); fn(stage.look) },
    applyTheme() { for (const fn of themed) fn(stage.look) },

    /** Shared material for a colour role: c1 to c5, ground, ink or accent. */
    mat(role) {
      if (mats[role]) return mats[role];
      const m = mats[role] = new T.MeshStandardMaterial();
      stage.onTheme((look) => {
        m.color.copy(css(role));
        if (look.edges && role !== 'ground') m.color.multiplyScalar(.14);
        m.roughness = role === 'ground' ? Math.max(look.roughness, .6) : look.roughness;
        m.metalness = look.metalness;
        m.flatShading = !!look.flat;
        m.needsUpdate = true;
      });
      return m;
    },
    /** Flat material for text, lines and points. "on:c1" means readable on c1. */
    flat(role, opts = {}, Kind = T.MeshBasicMaterial) {
      const m = new Kind(opts);
      const [on, base] = role.split(':');
      stage.onTheme((look) => m.color.copy(!base ? css(on) : look.edges ? css(base) : contrast(css(base))));
      return m;
    },

    box(w, h, d, role) {
      const m = new T.Mesh(undefined, stage.mat(role));
      const sharp = new T.BoxGeometry(w, h, d);
      const round = new T.RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * .09);
      m.add(new T.LineSegments(new T.EdgesGeometry(sharp), stage.flat(role, {}, T.LineBasicMaterial)));
      stage.onTheme((look) => { m.geometry = look.flat || look.edges ? sharp : round; m.children[0].visible = !!look.edges });
      m.castShadow = m.receiveShadow = true;
      return m;
    },
    /** Side profile of [z, y] points, extruded to a width along x. */
    slab(points, width, role, bevel = .06) {
      const outline = new T.Shape(points.map(([z, y]) => new T.Vector2(-z, y)));
      const geo = new T.ExtrudeGeometry(outline, { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 })
        .translate(0, 0, bevel - width / 2).rotateY(Math.PI / 2);
      const m = new T.Mesh(geo, stage.mat(role));
      m.add(new T.LineSegments(new T.EdgesGeometry(geo, 40), stage.flat(role, {}, T.LineBasicMaterial)));
      stage.onTheme((look) => { m.children[0].visible = !!look.edges });
      m.castShadow = m.receiveShadow = true;
      return m;
    },
    ball(r, role) {
      const m = new T.Mesh(undefined, stage.mat(role));
      const smooth = new T.SphereGeometry(r, 40, 24), chunky = new T.IcosahedronGeometry(r, 1);
      m.add(new T.LineSegments(new T.EdgesGeometry(chunky), stage.flat(role, {}, T.LineBasicMaterial)));
      stage.onTheme((look) => { m.geometry = look.flat || look.edges ? chunky : smooth; m.children[0].visible = !!look.edges });
      m.castShadow = m.receiveShadow = true;
      return m;
    },

    /** Canvas texture with text scaled to fit a w by h face. */
    textTexture(text, w, h) {
      const c = document.createElement('canvas');
      const k = 512 / Math.max(w, h);
      c.width = w * k; c.height = h * k;
      const g = c.getContext('2d'), lines = text.split('\n');
      g.font = '700 100px Unbounded';
      const widest = Math.max(...lines.map((l) => g.measureText(l).width));
      const size = Math.min(c.width * .84 / widest * 100, c.height * .8 / lines.length / 1.15, c.height * .62);
      g.font = `700 ${size}px Unbounded`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      lines.forEach((l, i) => g.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
      const t = new T.CanvasTexture(c);
      t.anisotropy = 8;
      return t;
    },
    /** Box with text on its front and back, or on all six sides for cubes. */
    textBox(text, w, h, d, role, allSides) {
      const m = stage.box(w, h, d, role);
      const ink = stage.flat(`on:${role}`, { map: stage.textTexture(text, w, h), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      if (allSides) m.add(new T.Mesh(new T.BoxGeometry(w + .006, h + .006, d + .006), ink));
      else for (const side of [0, Math.PI]) {
        const face = new T.Mesh(new T.PlaneGeometry(w, h), ink);
        face.rotation.y = side;
        face.position.z = (d / 2 + .004) * Math.cos(side);
        m.add(face);
      }
      return m;
    },

    /** Sky, fog and a shadow-casting key light. Returns the light. */
    daylight(size, fog) {
      const key = new T.DirectionalLight('#fff', 1);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.normalBias = .04;
      key.shadow.radius = 4;
      Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 90 });
      key.position.set(12, 26, 14);
      stage.scene.add(key, key.target);
      if (fog) stage.scene.fog = new T.Fog('#000', ...fog);
      stage.onTheme((look) => { key.intensity = look.sun; stage.scene.fog?.color.copy(css('bg')) });
      return key;
    },

    aim(p) { ray.setFromCamera(p.ndc, camera); return ray },
    pick(p, objects) { return stage.aim(p).intersectObjects(objects, true)[0] },

    async mount(create) {
      stage.unmount();
      const id = ++mountId, scene = stage.scene = renderPass.scene = new T.Scene();
      scene.environment = env;
      scene.background = new T.Color();
      camera.fov = 40;
      camera.up.set(0, 1, 0);
      stage.onTheme((look) => {
        scene.background.copy(css('bg'));
        scene.environmentIntensity = look.env;
        bloom.enabled = look.bloom > 0;
        bloom.strength = look.bloom;
      });
      resize();
      const made = await create(stage);
      if (id !== mountId) { made.dispose?.(); return }
      world = made;
      stage.usesKeys = !!made.usesKeys;
      world.resize?.();
      last = performance.now();
      renderer.setAnimationLoop(frame);
      return made;
    },
    unmount() {
      mountId++;
      renderer.setAnimationLoop(null);
      world?.dispose?.();
      world = null;
      sound.hush();
      stage.keys.clear();
      stage.scene?.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose() }
      });
      themed = []; mats = {};
    },
  };

  function frame(now) {
    const ms = now - last;
    last = now;
    if (!visible) return;
    world.step(Math.min(ms / 1000, 1 / 30));
    composer.render();
    // Drop resolution on machines that cannot keep up.
    slow = ms > 24 && ms < 200 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 60 && ratio > .75) { ratio = Math.max(.75, ratio - .25); slow = 0; resize() }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    stage.width = w; stage.height = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    world?.resize?.();
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) { stage.keys.clear(); sound.hush() } }).observe(canvas);

  // --- Pointer: one active pointer, with taps told apart from drags --------
  let active = null, from, at;
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    return { x, y, ndc: new T.Vector2(x * 2 - 1, 1 - y * 2) };
  };
  canvas.onpointerdown = (e) => {
    if (active !== null || e.button) return;
    active = e.pointerId; from = e; at = performance.now();
    canvas.setPointerCapture(active);
    world?.down?.(point(e));
  };
  canvas.onpointermove = (e) => { if (active === null || e.pointerId === active) world?.move?.(point(e), active !== null) };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (e.pointerId !== active) return;
    active = null;
    const tap = e.type === 'pointerup' && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 7 && performance.now() - at < 400;
    world?.up?.(point(e), tap);
  };
  return stage;
}
