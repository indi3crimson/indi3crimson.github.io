// Every sound is synthesised, so there are no audio files to load. Off until asked for.
let ctx, out, noise, on = false, lastThud = 0;
const loops = {};
try { on = localStorage.sound === 'on' } catch {}

function wake() {
  if (!on) return;
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = .5;
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ctx.resume();
}
// Browsers only allow audio after a click, tap or key press.
for (const type of ['pointerup', 'keydown']) addEventListener(type, wake);

function tone(type, from, to, volume, seconds) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(.001, t + seconds);
  o.connect(g).connect(out);
  o.start(); o.stop(t + seconds);
}
const ready = () => on && ctx?.state === 'running';

function loop(name, make) {
  if (loops[name]) return loops[name];
  const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
  gain.gain.value = 0;
  filter.type = 'lowpass';
  filter.connect(gain).connect(out);
  const source = make();
  source.connect(filter);
  source.start();
  return loops[name] = { gain, filter, source };
}
const glide = (param, value) => param.setTargetAtTime(value, ctx.currentTime, .06);

export const sound = {
  get on() { return on },
  toggle() {
    on = !on;
    try { localStorage.sound = on ? 'on' : 'off' } catch {}
    if (on) wake(); else ctx?.suspend();
    return on;
  },
  /** strength is 0 to 1; bigger things sound lower. */
  thud(strength, size = 1) {
    if (!ready() || performance.now() - lastThud < 35) return;
    lastThud = performance.now();
    const f = (150 + Math.random() * 50) / size;
    tone('triangle', f, f * .45, Math.min(1, strength) * .6, .16);
  },
  ping(step = 0) { if (ready()) tone('sine', 440 * 2 ** (step / 12), 440 * 2 ** (step / 12), .25, .5) },
  whoosh() { if (ready()) tone('sine', 220, 900, .18, .35) },
  engine(speed, gas) {
    if (!ready()) return;
    const e = loop('engine', () => { const o = ctx.createOscillator(); o.type = 'sawtooth'; return o });
    glide(e.source.frequency, 42 + speed * 5);
    glide(e.filter.frequency, 220 + speed * 28 + (gas ? 260 : 0));
    glide(e.gain.gain, gas ? .2 : .1);
  },
  stream(level) {
    if (!ready()) return;
    const s = loop('stream', () => Object.assign(ctx.createBufferSource(), { buffer: noise, loop: true }));
    glide(s.filter.frequency, 180 + level * 1300);
    glide(s.gain.gain, .05 + level * .3);
  },
  /** Silences the running loops, for leaving a world or scrolling away. */
  hush() { for (const l of Object.values(loops)) glide(l.gain.gain, 0) },
};
