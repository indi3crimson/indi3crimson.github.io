// Unpacked sizes, for a progress figure: servers only report the compressed size.
const PARTS = { 'vendor/three.js': 783288, 'vendor/rapier.js': 4340256 };
const RAPIER = 'vendor/rapier.js', THREE = 'vendor/three.js';
const NEEDS = { playground: [THREE, RAPIER], drive: [THREE, RAPIER], fluid: [THREE], orbit: [THREE] };
const files = {}, worlds = {};

/** Reads a file into the browser cache, so the import that follows finds it there. */
function warm(path) {
  if (files[path]) return files[path];
  const file = files[path] = { bytes: 0 };
  file.done = (async () => {
    const reader = (await fetch(path)).body.getReader();
    for (let chunk; !(chunk = await reader.read()).done;) file.bytes += chunk.value.length;
  })().catch(() => {}); // the import reports any real failure
  return file;
}

/** Starts loading a world. Safe to call early and often; a failed load can be retried. */
export function load(name) {
  return worlds[name] ??= (async () => {
    await Promise.all(NEEDS[name].map((path) => warm(path).done));
    return Promise.all([
      import('./stage.js'), import(`./worlds/${name}.js`), document.fonts.load('700 40px Unbounded'),
    ]);
  })().catch((err) => {
    delete worlds[name];
    for (const path of NEEDS[name]) delete files[path];
    throw err;
  });
}

/** 0 to 100 for a world that is loading. */
export function progress(name) {
  const need = NEEDS[name];
  const got = need.reduce((sum, path) => sum + Math.min(files[path]?.bytes ?? 0, PARTS[path]), 0);
  return Math.floor(100 * got / need.reduce((sum, path) => sum + PARTS[path], 0));
}
