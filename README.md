# indi3crimson.github.io

My portfolio: four physics worlds behind one menu, four themes, and a plain readable page underneath.

| World | Physics |
| :--- | :--- |
| Playground | Rigid bodies you can grab and throw ([Rapier](https://rapier.rs)) |
| Drive | Ray-cast vehicle with suspension and tyre friction (Rapier) |
| Fluid | Navier-Stokes solver on the GPU, carrying up to 65,536 particles |
| Orbit | N-body gravity with a velocity Verlet integrator |

## Run it

There is no build step.

```sh
python3 -m http.server 8000
```

## Change it

- **Content** lives in `index.html`. The worlds read their projects and skills from that markup.
- **Theme colours** live at the top of `style.css`, and material settings in `src/themes.js`.
- **Worlds** are one file each in `src/worlds/`.

`vendor/three.js` is three.js 0.188.0 bundled with its bloom, rounded box and room environment addons.
