# Porting a 2D React Website to 3D Spatial with the PICO WebSpatial SDK

A complete, reproducible walkthrough: take an ordinary **Vite + React + TypeScript**
website and make it run as a **spatial Web App** on a PICO OS 6 headset — a transparent
floating window, panels lifted off the page plane, and a real **volumetric 3D graph** you
can physically walk around. The desktop browser version keeps working unchanged the whole
time, because WebSpatial APIs are ignored automatically off-headset.

> **End result:** the K5 graph visualizer. On desktop: a normal 2D/3D canvas graph. On the
> headset: the window goes transparent, the card + slider float at depth, and the graph
> renders as real spheres-and-edges floating in your room.

---

## 0. Prerequisites

- An existing **2D React website** built with **Vite + TypeScript** (this guide uses a small
  K5 "complete graph" visualizer: a `<canvas>` graph + a range slider + explanatory text).
- **Node.js + npm**.
- A **PICO OS 6** device, or the **PICO OS 6 emulator** (this guide uses the emulator via `adb`).
- Basic React/TypeScript familiarity.

> 🎥 **On camera:** open the starting site in a normal browser first. Establish that it's a
> plain 2D website. Everything we add is *additive* — we'll re-open the browser at the end to
> prove it still works.

---

## 1. Pull the official WebSpatial docs into the project

WebSpatial ships an "AI resources" bundle (full docs + agent skills) you can drop into any repo.
Do this first — it's the source of truth for exact package names and config keys.

```bash
npx @webspatial/starter ai
```

This creates `.webspatial/docs/` (the complete documentation), plus project guidance files.
You'll reference `.webspatial/docs/introduction/getting-started.md` and
`.webspatial/docs/api/` throughout.

> ✅ **Checkpoint:** a `.webspatial/docs/` folder now exists in your project.

---

## 2. Install the runtime SDK

```bash
npm install @webspatial/react-sdk @webspatial/core-sdk
```

Install **both** packages. You write code against `@webspatial/react-sdk`; `@webspatial/core-sdk`
is its required peer (don't import from core directly).

> ❗ **PICO OS 6 needs no packaging.** Its OS-level Web App Runtime already includes the
> WebSpatial Runtime, so you do **not** install `@webspatial/builder` or any platform package.
> (Those are only for platforms like visionOS that need native app packaging.)

---

## 3. Enable the WebSpatial JSX runtime

WebSpatial works by hooking React's JSX runtime so ordinary tags can become spatial.

**`tsconfig.json`** — add `jsxImportSource`:

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@webspatial/react-sdk"
    // ...rest unchanged
  }
}
```

**`vite.config.ts`** — pass the same source to the React plugin, and enable LAN access so the
headset can reach your dev server:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react({ jsxImportSource: '@webspatial/react-sdk' })],
  base: './',                 // keeps asset paths relative (works under GitHub Pages subpaths)
  server: { host: true },     // lets the headset reach the dev server over the network
})
```

> ✅ **Checkpoint:** `npm run build` still type-checks and builds. Nothing has visually changed yet.

---

## 4. Add a minimal PWA manifest

A spatial Web App is a PWA. PICO needs a Web App Manifest to offer "Open as app" and to
configure the start window.

**`public/app.webmanifest`:**

```json
{
  "name": "K5 Graph Visualizer",
  "short_name": "K5 Graph",
  "start_url": "/",
  "scope": "/",
  "display": "minimal-ui",
  "background_color": "#1a1a18",
  "theme_color": "#1d9e75",
  "xr_main_scene": {
    "baseplate_visibility": "hidden"
  },
  "icons": [
    { "src": "/icon-512.png",  "sizes": "512x512",   "type": "image/png", "purpose": "any" },
    { "src": "/icon-1024.png", "sizes": "1024x1024", "type": "image/png", "purpose": "maskable" }
  ]
}
```

**`index.html`** — link it in `<head>`:

```html
<link rel="manifest" href="./app.webmanifest" />
```

Add the two icon PNGs to `public/` (a `512×512` "any" and a `1024×1024` "maskable" — the
1024 one must have no transparency and no rounded corners). WebSpatial provides a sample icon
pack if you don't have your own.

Key fields and **why they matter**:
- `start_url` / `scope` = `/` — relative values like `./` can fail the installability check, so
  the "Open as app" button never appears.
- `display: "minimal-ui"` — WebSpatial only supports `"standalone"` or `"minimal-ui"`.
- `xr_main_scene.baseplate_visibility: "hidden"` — **this is what lets the window go fully
  transparent later.** CSS alone isn't enough; the OS draws the window's backplate, and this
  manifest key tells it not to. The `xr_` prefix is required (it's a WebSpatial extension).

> ✅ **Checkpoint:** visit `http://localhost:5173/app.webmanifest` — it should return your JSON.

---

## 5. Run it on the headset (Website Mode)

```bash
npm run dev
```

On the PICO (emulator or device), open the **PICO Browser** and navigate to your dev server:

- Emulator: `http://10.0.2.2:5173/` (`10.0.2.2` is the emulator's alias for your host machine).
  Alternatively, with `adb` connected: `adb -s emulator-5554 reverse tcp:5173 tcp:5173` then use
  `http://localhost:5173/`.
- Real device: `http://<your-PC-LAN-IP>:5173/`.

You should see your normal 2D site. Now click **"Open as app"** in the browser to launch it as a
standalone spatial Web App.

> ⚠️ **Gotcha — relaunch, don't refresh.** The manifest's `xr_main_scene` settings are read
> *once*, when the app window is created. After you change the manifest, fully **close and
> reopen** the app — a page refresh won't pick up window-level settings.

> ✅ **Checkpoint:** the "Open as app" button appears and launches a windowed app. (If it
> doesn't appear, re-check Step 4 — usually `start_url`/`scope` or a missing icon.)

---

## 6. Make the window transparent + float the panels

This is the first real "spatial" effect, and it's pure CSS + one attribute. WebSpatial adds
CSS custom properties prefixed with `--xr-`; they're **ignored on desktop**, so this is safe.

**`src/styles.css`** — transparent window:

```css
html {
  --xr-background-material: transparent;  /* no opaque window backplate */
}
```

**`src/App.tsx`** — mark the panels as spatialized with the `enable-xr` attribute:

```tsx
<section className="card" enable-xr>
  <div className="slider-row" enable-xr>
    {/* slider */}
  </div>
  <K5Canvas depth={depth} />
  {/* caption */}
</section>
```

**`src/styles.css`** — lift them along Z and (optionally) drop their fills:

```css
.card {
  background: transparent;                  /* see-through panel (set to a color for desktop) */
  position: relative;                       /* required on spatialized elements */
  --xr-background-material: transparent;    /* no frosted backplate on headset */
  --xr-back: 40px;                          /* lift the card 40px toward the viewer */
}

.slider-row {
  position: relative;
  --xr-back: 40px;                          /* lift the slider in front of the card */
}
```

How depth stacking works:
- `--xr-back` lifts a spatialized element toward the viewer.
- A child's `back` is measured **relative to its nearest spatialized ancestor**, so the slider
  (inside the card) floats *in front of* the card.
- `--xr-background-material`: `transparent` (no backplate), `translucent` (frosted glass), or
  `none` (default opaque). Try `translucent` on `.card` for a frosted-card look.

> ⚠️ **Gotcha — two background layers.** A spatialized element has *both* the headset backplate
> (`--xr-background-material`) **and** its ordinary CSS `background`. To truly see through, set
> **both** to transparent. (`--xr-` is headset-only; plain `background` affects desktop too — so
> if you want a white card on desktop, keep `background: <color>` and only make
> `--xr-background-material` transparent.)

> ⚠️ **Gotcha — spatial CSS is not animatable.** Don't put `--xr-back` in a CSS `transition`;
> spatialized elements don't support CSS animations. Animate depth in JS by updating the style
> value if you ever need to.

> ✅ **Checkpoint (relaunch the app):** the window has no panel behind it — your UI floats in the
> room, with the slider hovering in front of the card. Desktop browser still looks normal.

---

## 7. Render real volumetric 3D content (the graph)

Now the headline feature: replace the flat canvas graph with **real 3D objects** that pop out and
that you can physically walk around.

### 7a. Detect the runtime and split renderers

WebSpatial's 3D engine (`<Reality>`) only renders inside the headset runtime — in a normal
browser it shows nothing. So you keep a normal renderer for the browser and use `<Reality>` only
on-headset. Detect with the user agent (set once at module load):

```ts
const IS_XR =
  typeof navigator !== 'undefined' && /WebSpatial/.test(navigator.userAgent)
```

```tsx
export default function K5Canvas(props: Props) {
  return IS_XR ? <K5Reality3D {...props} /> : <K5BrowserGraph {...props} />
}
```

For the browser branch (`K5BrowserGraph`), use whatever you like — a 2D `<canvas>`, or **Three.js**
for a flat-but-nice 3D render. (Three.js in a `<canvas>` is a *flat picture* on the headset — it
won't pop out — which is exactly why we use `<Reality>` for the spatial branch.)

### 7b. Build the graph with `<Reality>` — the position-only technique

The single most important lesson: **only animate `position`** on 3D entities. Build geometry once
at a fixed size and move it with `position` (and, if needed, the `rotation`/`scale` transforms —
but those have sharp edges; see Gotchas). The most bulletproof way to draw an **edge between two
points** is a short **string of small spheres** — pure position, no rotation, no scale, no axis
conventions to get wrong.

```tsx
import { useMemo } from 'react'
import { Reality, World, Sphere, Material } from '@webspatial/react-sdk'

// K5 vertex layouts
const P3 = [[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1],[0,0,0]]      // 3D tetrahedron + center
const P2 = Array.from({ length: 5 }, (_, i) => {                 // flat pentagon (z=0)
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return [Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0]
})
const EDGES: [number, number][] = []
for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) EDGES.push([i, j])

const UNIT_M = 0.085   // meters per unit — overall size (too big overlaps the UI)
const Z_PUSH = 0.06    // shove the whole graph toward the viewer (out of the panel)
const EDGE_DOTS = 7    // beads per edge — more/overlapping = more line-like

function buildScene(t: number) {  // t: 0 = 3D, 1 = flat 2D
  const nodes = P3.map((_, i) => ({
    x: ((1 - t) * P3[i][0] + t * P2[i][0]) * UNIT_M,
    y: ((1 - t) * P3[i][1] + t * P2[i][1]) * UNIT_M,
    z: ((1 - t) * P3[i][2] + t * P2[i][2]) * UNIT_M + Z_PUSH,
  }))
  const dots: typeof nodes = []
  EDGES.forEach(([a, b]) => {
    for (let k = 1; k <= EDGE_DOTS; k++) {
      const f = k / (EDGE_DOTS + 1)
      dots.push({
        x: nodes[a].x + (nodes[b].x - nodes[a].x) * f,
        y: nodes[a].y + (nodes[b].y - nodes[a].y) * f,
        z: nodes[a].z + (nodes[b].z - nodes[a].z) * f,
      })
    }
  })
  return { nodes, dots }
}

function K5Reality3D({ depth }: { depth: number }) {
  const t = 1 - depth / 100
  const scene = useMemo(() => buildScene(t), [t])

  return (
    <Reality
      className="k5-canvas"
      style={{ width: '100%', height: '340px', display: 'block', '--xr-depth': '900px' } as React.CSSProperties}
    >
      <Material type="unlit" id="node-mat" color="#1d9e75" />
      <Material type="unlit" id="edge-mat" color="#5f5e5a" />
      <World>
        {scene.nodes.map((n, i) => (
          <Sphere key={`n${i}`} radius={0.022} materials={['node-mat']} position={n} />
        ))}
        {scene.dots.map((d, i) => (
          <Sphere key={`d${i}`} radius={0.011} materials={['edge-mat']} position={d} />
        ))}
      </World>
    </Reality>
  )
}
```

Notes on the API (all sizes/positions are in **meters**; `0.1` = 10 cm):
- `<Reality>` is the 3D container; `--xr-depth` is the depth of its local 3D box (in px). Its
  origin sits at the box center, so keep your geometry within ± half the depth or it clips.
- `<World>` is the scene-graph root; primitives (`<Sphere>`, `<Box>`, `<Cylinder>`, …) go inside.
- `<Material type="unlit" …>` gives a flat color with no lighting setup.
- `position` is `{ x, y, z }` (meters), `+Y` up, `+Z` toward the viewer.

> ✅ **Checkpoint (relaunch):** the graph is now real 3D — spheres for nodes, beaded lines for
> edges — floating in front of the panel. Walk around it; the structure holds in space. Move the
> slider to morph between the flat pentagon (2D) and the tetrahedron (3D).

---

## 8. Tuning knobs

All in `src/K5Canvas.tsx` unless noted:

| Want | Change |
| --- | --- |
| Bigger / more presence | raise `UNIT_M` (e.g. `0.085 → 0.11`) |
| Pop out further toward you | raise `Z_PUSH` (e.g. `0.06 → 0.12`) |
| Geometry getting clipped front/back | raise `--xr-depth` (e.g. `900px → 1200px`) |
| Edges look too dotted | raise `EDGE_DOTS`, or bump the edge sphere `radius` |
| Overlapping the slider UI | lower `UNIT_M` |
| Frosted card instead of fully clear | `.card { --xr-background-material: translucent }` |

---

## 9. Verify it still works as a normal website

Open the project in a **desktop browser** (`npm run dev` → `http://localhost:5173/`). It should
look and behave exactly like the original 2D site — all the `--xr-*` props and `enable-xr`
attributes are ignored off-headset, and the browser branch (`K5BrowserGraph`) renders instead of
`<Reality>`. This is the whole promise of WebSpatial: **one codebase, additive spatial features.**

---

## 10. Gotchas & hard-won lessons (great video material)

These are the traps that cost real time. Calling them out will make your video genuinely useful.

1. **Never animate geometry options every frame.** Changing a primitive's `radius`/`height`/
   `width`/`depth` rebuilds the native mesh asynchronously. Do it at 60fps and half-built meshes
   pile up into a giant dark **blob**. Build geometry once at a fixed size; animate with
   transforms (`position`/`rotation`/`scale`) only.

2. **Rotation is in DEGREES, not radians.** The SDK feeds `rotation` into `DOMMatrix.rotate()`,
   which takes degrees. Passing radians makes a 90° turn render as ~1.5° — geometry that barely
   moves. Convert with `* 180 / Math.PI`.

3. **Primitive "long axis" conventions are not obvious.** Trying to orient a `<Cylinder>` or
   `<Box>` to connect two points means guessing which local axis is the length and how `scale`
   maps to it — easy to get bars that lie flat or point the wrong way. If you can't verify on a
   device, **sidestep it entirely**: draw edges as a **string of small spheres** (position-only).
   It cannot have an orientation bug. *(If you do orient a solid: a `<Box>` with `rotation={{x, y,
   z:0}}` in degrees is composed as `Ry·Rx`, which points its +Z along your direction.)*

4. **Transparent window needs the manifest, not just CSS.** `--xr-background-material:
   transparent` removes the CSS-level backplate, but the OS window backplate is controlled by
   `xr_main_scene.baseplate_visibility: "hidden"` in the manifest. You need both.

5. **Relaunch vs refresh.** Manifest/window settings are read at app-create time. Always fully
   close and reopen the app after changing the manifest.

6. **A canvas never "pops out."** Three.js (or any `<canvas>`) renders a *flat picture* of 3D.
   To the headset it's a textured plane — walk around it and you see a thin sheet. Real depth /
   walk-around requires `<Reality>` volumetric entities (head-tracked native rendering) or a
   WebXR immersive session.

7. **Debug with Chrome DevTools over `adb`.** PICO is Android-based:
   `adb forward tcp:9222 localabstract:chrome_devtools_remote`, then open `chrome://inspect` on
   your PC and inspect the **`com.picoxr.webapp.*`** target (the standalone app — *not*
   `com.picoxr.browser`). `console.log` from your React code shows up there.

---

## Appendix: file change checklist

| File | Change |
| --- | --- |
| `package.json` | add `@webspatial/react-sdk`, `@webspatial/core-sdk` (and `three` if used for the browser branch) |
| `tsconfig.json` | `jsx: "react-jsx"`, `jsxImportSource: "@webspatial/react-sdk"` |
| `vite.config.ts` | `react({ jsxImportSource })`, `server: { host: true }` |
| `index.html` | `<link rel="manifest" href="./app.webmanifest" />` |
| `public/app.webmanifest` | name, `start_url`/`scope` `/`, `display`, icons, `xr_main_scene.baseplate_visibility: "hidden"` |
| `public/icon-512.png`, `public/icon-1024.png` | PWA icons |
| `src/styles.css` | `html { --xr-background-material: transparent }`; `.card`/`.slider-row` `position: relative` + `--xr-back` + transparent backgrounds |
| `src/App.tsx` | `enable-xr` on `.card` and `.slider-row` |
| `src/K5Canvas.tsx` | `IS_XR` split: `<Reality>` (spheres + sphere-string edges) on headset, normal renderer on desktop |

---

*Built and verified against PICO OS 6 + `@webspatial/react-sdk`. Local docs in
`.webspatial/docs/` are the canonical API reference.*
