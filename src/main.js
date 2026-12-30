import { load, progress } from './load.js';
import { sound } from './sound.js';

const $ = (s) => document.querySelector(s);
const hero = $('.hero'), status = $('.status'), prompt = $('.prompt'), pads = $('.pads'), dialog = $('#detail'), score = $('.score');
const WORLDS = ['playground', 'drive', 'fluid', 'orbit'];
let stage, current, wanted;

// --- UI the worlds can talk to -------------------------------------------
const ui = {
  /** Shows the page's own markup for an id, so content is written once. */
  open(id) {
    const copy = document.getElementById(id).cloneNode(true);
    copy.querySelectorAll('.phone').forEach((n) => n.remove());
    copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    dialog.firstElementChild.replaceChildren(...copy.childNodes);
    stage.keys.clear();
    dialog.showModal();
  },
  prompt(text, action) {
    prompt.hidden = !text;
    prompt.textContent = text ?? '';
    prompt.onclick = action;
  },
  score(text = '') { score.textContent = text },
};

// --- Themes ----------------------------------------------------------------
const root = document.documentElement;
const radios = [...document.querySelectorAll('[name=theme]')];
const saved = radios.find((r) => r.value === root.dataset.theme) ?? radios[0];
saved.checked = true;
root.dataset.theme = saved.value;
for (const r of radios) r.onchange = () => {
  root.dataset.theme = r.value;
  try { localStorage.theme = r.value } catch {}
  stage?.applyTheme();
};

// --- Menu and worlds, driven by the URL hash so Back works -----------------
function setState(state, message = '') {
  hero.dataset.state = state;
  status.textContent = message;
}

async function start(name) {
  if (name === current) return;
  wanted = name;
  current = null;
  stage?.unmount();
  setState('loading');
  const ticker = setInterval(() => { if (wanted === name) status.textContent = `Loading ${progress(name)}%` }, 80);
  try {
    const [{ createStage }, world] = await load(name).finally(() => clearInterval(ticker));
    if (wanted !== name) return;
    stage ??= createStage($('#stage'), ui);
    setState('playing');
    const live = await stage.mount(world.create);
    if (!live) return;
    current = name;
    $('.help').textContent = live.help;
    $('.actions').replaceChildren(
      ...live.actions.map(([label, run]) => Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: run })),
      Object.assign(document.createElement('a'), { href: '#menu', textContent: 'Menu' }),
    );
    pads.hidden = name !== 'drive';
    $('#stage').focus({ preventScroll: true });
  } catch (err) {
    if (wanted !== name) return;
    console.error(err);
    stage?.unmount();
    setState('error', 'This world needs WebGL 2, and it could not start here. Everything it shows is in the sections below.');
  }
}

function route() {
  dialog.close(); // a link inside it may have brought us here
  const name = location.hash.slice(1);
  if (WORLDS.includes(name)) {
    scrollTo({ top: 0, behavior: 'instant' });
    start(name);
  } else if (name === '' || name === 'menu') {
    wanted = current = null;
    stage?.unmount();
    ui.prompt();
    ui.score();
    setState('menu');
  }
}
addEventListener('hashchange', route);
route();

// Start fetching as soon as someone shows interest in a world.
for (const link of document.querySelectorAll('.worlds a'))
  for (const type of ['pointerenter', 'focus', 'touchstart'])
    link.addEventListener(type, () => load(link.hash.slice(1)).catch(() => {}), { passive: true });

// --- Sound -------------------------------------------------------------------
const soundButton = $('.sound');
soundButton.setAttribute('aria-pressed', sound.on);
soundButton.onclick = () => soundButton.setAttribute('aria-pressed', sound.toggle());

// --- The Flutter app, loaded only when asked for ----------------------------
$('.phone button').onclick = (e) => {
  const frame = Object.assign(document.createElement('iframe'), { src: 'levelup/', title: 'LevelUp Daily, running with sample data' });
  e.currentTarget.replaceWith(frame);
  frame.focus();
};

// --- Keyboard and touch pads -----------------------------------------------
const GAME_KEYS = /^(Arrow(Up|Down|Left|Right)|Key[WASDR]|Space)$/;
addEventListener('keydown', (e) => {
  if (!stage?.running || dialog.open || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('a, button, input')) return;
  if (e.code === 'Enter' && !prompt.hidden) {
    e.preventDefault(); // or the same key press would hit the dialog's Close button
    return prompt.click();
  }
  if (!GAME_KEYS.test(e.code) || !stage.usesKeys) return;
  e.preventDefault();
  stage.keys.add(e.code);
});
addEventListener('keyup', (e) => stage?.keys.delete(e.code));
addEventListener('blur', () => stage?.keys.clear());
for (const b of pads.children) {
  b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); stage.keys.add(b.dataset.key) };
  b.onpointerup = b.onpointercancel = () => stage.keys.delete(b.dataset.key);
  b.oncontextmenu = (e) => e.preventDefault();
}
