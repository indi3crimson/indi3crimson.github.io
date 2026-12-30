/** Stable-fluids solver on the GPU, carrying particles that spring back into words. */
const SHAPES = [
  ['PRASHANT\nMAHARANA'], ['PROJECTS', 'projects'], ['EXPERIENCE', 'experience'], ['SKILLS', 'skills'], ['SAY HELLO', 'contact'],
];

const VERT = 'varying vec2 uv_; void main() { uv_ = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }';
const HEAD = 'varying vec2 uv_; uniform vec2 px; uniform float dt, aspect; uniform sampler2D a, b;';
const FRAG = {
  splat: 'uniform vec2 at; uniform vec3 add; uniform float size; void main() { vec2 d = uv_ - at; d.x *= aspect; gl_FragColor = vec4(texture2D(a, uv_).xyz + add * exp(-dot(d, d) / size), 1.); }',
  advect: 'uniform float fade; void main() { vec2 from = uv_ - dt * texture2D(b, uv_).xy / vec2(aspect, 1.); gl_FragColor = vec4(texture2D(a, from).xyz / (1. + fade * dt), 1.); }',
  curl: 'void main() { float l = texture2D(a, uv_ - vec2(px.x, 0)).y, r = texture2D(a, uv_ + vec2(px.x, 0)).y, d = texture2D(a, uv_ - vec2(0, px.y)).x, u = texture2D(a, uv_ + vec2(0, px.y)).x; gl_FragColor = vec4(.5 * (r - l - u + d), 0, 0, 1); }',
  vorticity: `void main() {
    float l = abs(texture2D(b, uv_ - vec2(px.x, 0)).x), r = abs(texture2D(b, uv_ + vec2(px.x, 0)).x), d = abs(texture2D(b, uv_ - vec2(0, px.y)).x), u = abs(texture2D(b, uv_ + vec2(0, px.y)).x);
    vec2 n = vec2(u - d, l - r); n /= length(n) + 1e-4;
    gl_FragColor = vec4(texture2D(a, uv_).xy + n * texture2D(b, uv_).x * 14. * dt, 0, 1); }`,
  divergence: `void main() {
    float l = texture2D(a, uv_ - vec2(px.x, 0)).x, r = texture2D(a, uv_ + vec2(px.x, 0)).x, d = texture2D(a, uv_ - vec2(0, px.y)).y, u = texture2D(a, uv_ + vec2(0, px.y)).y; vec2 c = texture2D(a, uv_).xy;
    if (uv_.x < px.x) l = -c.x; if (uv_.x > 1. - px.x) r = -c.x; if (uv_.y < px.y) d = -c.y; if (uv_.y > 1. - px.y) u = -c.y;
    gl_FragColor = vec4(.5 * (r - l + u - d), 0, 0, 1); }`,
  pressure: 'void main() { gl_FragColor = vec4((texture2D(a, uv_ - vec2(px.x, 0)).x + texture2D(a, uv_ + vec2(px.x, 0)).x + texture2D(a, uv_ - vec2(0, px.y)).x + texture2D(a, uv_ + vec2(0, px.y)).x - texture2D(b, uv_).x) * .25, 0, 0, 1); }',
  project: 'void main() { gl_FragColor = vec4(texture2D(a, uv_).xy - .5 * vec2(texture2D(b, uv_ + vec2(px.x, 0)).x - texture2D(b, uv_ - vec2(px.x, 0)).x, texture2D(b, uv_ + vec2(0, px.y)).x - texture2D(b, uv_ - vec2(0, px.y)).x), 0, 1); }',
  // xy is position in screen heights from the centre, zw is velocity
  particle: `uniform sampler2D home; uniform vec3 burst; void main() {
    vec4 s = texture2D(a, uv_); vec2 h = texture2D(home, uv_).xy;
    s.zw += (h - s.xy) * 22. * dt;
    vec2 away = s.xy - burst.xy; s.zw += normalize(away + 1e-4) * burst.z * exp(-dot(away, away) * 14.);
    s.zw *= exp(-5. * dt);
    s.xy += (s.zw + texture2D(b, s.xy / vec2(aspect, 1.) + .5).xy * .9) * dt;
    gl_FragColor = s; }`,
};

export async function create(stage) {
  const { T, scene, renderer } = stage;
  const floats = renderer.extensions.has('EXT_color_buffer_float') ? T.FloatType : T.HalfFloatType;
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const simScene = new T.Scene().add(quad), simCamera = new T.Camera();

  const aspect = { value: 1 }, delta = { value: .016 };
  const pass = Object.fromEntries(Object.entries(FRAG).map(([name, body]) => [name, new T.ShaderMaterial({
    vertexShader: VERT, fragmentShader: HEAD + body, depthTest: false, depthWrite: false, blending: T.NoBlending,
    uniforms: { aspect, dt: delta, px: { value: new T.Vector2() }, a: { value: null }, b: { value: null }, at: { value: new T.Vector2() }, add: { value: new T.Vector3() }, size: { value: 0 }, fade: { value: 0 }, home: { value: null }, burst: { value: new T.Vector3() } },
  })]));
  const target = (type, filter) => new T.WebGLRenderTarget(1, 1, { type, minFilter: filter, magFilter: filter, depthBuffer: false });
  const pair = (type = T.HalfFloatType, filter = T.LinearFilter) => ({ read: target(type, filter), write: target(type, filter) });
  const velocity = pair(), pressure = pair(), dye = pair(), curl = target(T.HalfFloatType, T.LinearFilter), div = target(T.HalfFloatType, T.LinearFilter);
  const side = stage.coarse ? 150 : 256, swarm = pair(floats, T.NearestFilter);
  swarm.read.setSize(side, side); swarm.write.setSize(side, side);

  function run(name, out, a, b, values = {}) {
    const { uniforms } = quad.material = pass[name];
    const dest = out.write ?? out;
    uniforms.px.value.set(1 / dest.width, 1 / dest.height);
    uniforms.a.value = a.texture;
    uniforms.b.value = b?.texture ?? null;
    for (const k in values) uniforms[k].value = values[k];
    renderer.setRenderTarget(dest);
    renderer.render(simScene, simCamera);
    if (out.write) [out.read, out.write] = [out.write, out.read];
  }

  // --- Drawing: tinted dye behind, particles in front ---
  const ink = new T.ShaderMaterial({
    vertexShader: VERT, depthTest: false, depthWrite: false,
    uniforms: { dye: { value: null }, bg: { value: new T.Color() } },
    // Mixing towards the dye colour, not adding it, keeps light themes readable.
    fragmentShader: 'varying vec2 uv_; uniform sampler2D dye; uniform vec3 bg; void main() { vec3 c = max(texture2D(dye, uv_).rgb, 0.); float d = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(mix(bg, c / max(d, 1e-4), (1. - exp(-d * 1.1)) * .85), 1.); }',
  });
  const backdrop = new T.Mesh(quad.geometry, ink);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;

  const grains = new T.BufferGeometry();
  grains.setAttribute('position', new T.BufferAttribute(new Float32Array(Array.from({ length: side * side }, (_, i) => [(i % side + .5) / side, (Math.floor(i / side) + .5) / side, 0]).flat()), 3));
  const dots = new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { state: { value: null }, aspect, size: { value: 2 }, slow: { value: new T.Color() }, fast: { value: new T.Color() } },
    vertexShader: 'uniform sampler2D state; uniform float aspect, size; varying float speed; void main() { vec4 s = texture2D(state, position.xy); speed = length(s.zw); gl_Position = vec4(s.xy * 2. / vec2(aspect, 1.), 0., 1.); gl_PointSize = size; }',
    fragmentShader: 'uniform vec3 slow, fast; varying float speed; void main() { if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(mix(slow, fast, smoothstep(.05, .7, speed)), .85); }',
  });
  const points = new T.Points(grains, dots);
  points.frustumCulled = false;
  scene.add(backdrop, points);
  let inks = [];
  stage.onTheme(() => {
    ink.uniforms.bg.value = stage.css('bg');
    dots.uniforms.slow.value = stage.css('ink');
    dots.uniforms.fast.value = stage.css('accent');
    inks = ['c1', 'c2', 'c3', 'c4'].map(stage.css);
  });

  // --- Words: one random pixel of the drawn text per particle ---
  const home = new T.DataTexture(new Float32Array(side * side * 4), side, side, T.RGBAFormat, T.FloatType);
  pass.particle.uniforms.home.value = home;
  let shape = 0, shownFor = 0;
  function spell() {
    const [text, section] = SHAPES[shape];
    const c = document.createElement('canvas');
    c.width = 1200; c.height = Math.round(1200 / aspect.value);
    const g = c.getContext('2d', { willReadFrequently: true });
    const lines = (stage.portrait ? text.replace(' ', '\n') : text).split('\n');
    g.font = '800 100px Unbounded';
    const size = Math.min(c.width * .84 / Math.max(...lines.map((l) => g.measureText(l).width)) * 100, c.height * .55 / lines.length);
    g.font = `800 ${size}px Unbounded`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, c.width / 2, c.height * .48 + (i - (lines.length - 1) / 2) * size * 1.08));
    const { data } = g.getImageData(0, 0, c.width, c.height), lit = [];
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) lit.push(i >> 2);
    for (let i = 0; i < side * side; i++) {
      const k = lit[Math.floor(Math.random() * lit.length)];
      home.image.data[i * 4] = ((k % c.width + Math.random()) / c.width - .5) * aspect.value;
      home.image.data[i * 4 + 1] = .5 - (Math.floor(k / c.width) + Math.random()) / c.height;
    }
    home.needsUpdate = true;
    shownFor = 0;
    stage.ui.prompt(section && `Read ${section}`, section && (() => { location.hash = section }));
  }
  const next = () => { shape = (shape + 1) % SHAPES.length; spell() };

  let queue = [], last = null, hue = 0, clock = 0, energy = 0;
  const stir = (x, y, dx, dy, strength = 1) => queue.push({ x, y, dx, dy, strength });
  const burst = new T.Vector3();

  return {
    help: 'Move through the fluid to stir it. Tap to blow the particles apart.',
    actions: [['Next word', next]],
    resize() {
      const { width, height } = stage;
      aspect.value = width / height;
      const fit = (n) => (aspect.value > 1 ? [Math.round(n * aspect.value), n] : [n, Math.round(n / aspect.value)]);
      for (const t of [velocity.read, velocity.write, pressure.read, pressure.write, curl, div]) t.setSize(...fit(stage.coarse ? 112 : 176));
      for (const t of [dye.read, dye.write]) t.setSize(...fit(stage.coarse ? 384 : 720));
      dots.uniforms.size.value = Math.max(1.5, Math.min(width, height) / 420) * renderer.getPixelRatio();
      spell();
    },
    down(p) {
      last = p;
      stage.sound.thud(.6, 1.8);
      burst.set((p.x - .5) * aspect.value, .5 - p.y, 2.4);
    },
    move(p) {
      if (last) energy = Math.min(1, energy + Math.hypot(p.x - last.x, p.y - last.y) * 3);
      if (last) stir(p.x, 1 - p.y, (p.x - last.x) * aspect.value, last.y - p.y);
      last = p;
    },
    up() { last = null },
    step(dt) {
      delta.value = dt;
      clock += dt;
      energy *= Math.exp(-2 * dt);
      stage.sound.stream(energy);
      if (!stage.calm) {
        // Two slow stirrers keep it alive when nobody is touching it.
        for (const s of [0, 2.6]) {
          const t = clock * .45 + s;
          const push = .0025 * Math.min(1, aspect.value * .7);
          stir(.5 + .38 * Math.cos(t * 1.3), .5 + .36 * Math.sin(t * 1.9), -Math.sin(t * 1.3) * push, Math.cos(t * 1.9) * push, .5);
        }
        if ((shownFor += dt) > 9) next();
      }
      for (const { x, y, dx, dy, strength } of queue) {
        const at = new T.Vector2(x, y), c = inks[Math.floor(hue += .02) % inks.length], k = Math.min(1, Math.hypot(dx, dy) * 40) * strength * .5;
        run('splat', velocity, velocity.read, null, { at, add: new T.Vector3(dx, dy, 0).multiplyScalar(26), size: .0022 });
        run('splat', dye, dye.read, null, { at, add: new T.Vector3(c.r, c.g, c.b).multiplyScalar(k), size: .0035 });
      }
      queue = [];

      run('curl', curl, velocity.read);
      run('vorticity', velocity, velocity.read, curl);
      run('divergence', div, velocity.read);
      for (let i = 0; i < 24; i++) run('pressure', pressure, pressure.read, div);
      run('project', velocity, velocity.read, pressure.read);
      run('advect', velocity, velocity.read, velocity.read, { fade: .5 });
      run('advect', dye, dye.read, velocity.read, { fade: .55 });
      run('particle', swarm, swarm.read, velocity.read, { burst });
      burst.z = 0;
      renderer.setRenderTarget(null);
      ink.uniforms.dye.value = dye.read.texture;
      dots.uniforms.state.value = swarm.read.texture;
    },
    dispose() {
      stage.ui.prompt();
      for (const t of [velocity, pressure, dye, swarm]) { t.read.dispose(); t.write.dispose() }
      curl.dispose(); div.dispose(); home.dispose();
      Object.values(pass).forEach((m) => m.dispose());
    },
  };
}
