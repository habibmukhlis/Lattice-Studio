<p align="left">
  <img src="public/logo.svg" alt="Lattice Studio logo" width="64" height="64" />
</p>

# Lattice Studio

A deterministic, browser-based developer art studio for generating interactive halftone, particle, and Unicode Braille dot artwork—with real-time code export across **Kotlin Jetpack Compose**, **Android XML**, **HTML/CSS**, **React**, **Dart/Flutter**, **SVG**, and pure **TXT**.

Everything runs 100% locally in the browser using deterministic math and seeded PRNG physics (zero AI, zero backend uploads).

---

## Features

### Three Workspaces
- **Studio** — Interactive 60fps stage with live parameter controls, **Card / Square / Full** canvas aspect modes (visible on both mobile and desktop), and a real-time **Export Code** pane (`Code`, `Preview`, `Split`). On mobile and narrow screens, a bottom dock switches cleanly between **Canvas**, **Controls**, and **Export** with a pinned live preview while adjusting controls.
- **Draw** — Freehand 512×512 sketch canvas with undo support, starter stencils (**Crescent**, **Sunburst**, **Lotus Ring**, **Armillary**), file import onto the canvas, and live particle preview. Saved drawings persist in `localStorage` and appear in both Studio and Gallery.
- **Gallery** — Browse live-animated previews of all **5 Art Forms**, **9 Braille Designs**, and your **Custom Designs** (sketches, uploaded images/SVGs, and imported Braille `.txt` patterns). Open any card directly in Studio, edit sketches in Draw, or download `.txt` patterns.

### Art Collections
- **5 Procedural Art Forms**
  - *Topographic Ripple* — Multi-peak elevation contour lines with harmonic ridge sweeps
  - *Orbital Lattice* — Tilted logarithmic spiral disk with twinkling arm nodes
  - *Wave Interference* — Three-source standing-wave superposition rings
  - *Constellation Flow* — Calligraphic harmonic ribbons traced in crisp micro-particles
  - *Cellular Stipple* — Voronoi distance membranes and seed stars
- **9 Built-in Braille Dot Designs**
  - *Human Brain*, *Lily Stem*, *Floral Swirl*, *Winged Angel*, *Tulip Bouquet*, *Jellyfish*, *Lotus Flower*, *Meditating Figure*, and *Spiral Galaxy*
  - Each design uses exact Unicode Braille dot bit positions and dedicated kinetic choreography + entrance transitions.
- **Custom Designs & Unified Local Import**
  - Import **PNG/JPG/WebP images**, **SVG drawings**, or **Unicode Braille `.txt` files** via one shared client-side importer.
  - Upload directly from:
    - **Studio** toolbar (**Upload** button on mobile/small displays) or the **Design** tab in Controls
    - **Gallery** (**Upload to Gallery**, **Upload File**, or empty-state button)
    - **Draw** toolbar (**Upload** button to place and edit assets on the 512×512 canvas)
  - Raster/SVG imports include **Image Detail** (Sobel edge boost), **Auto Contrast**, and **Invert Tone** tuning. Braille `.txt` imports decode losslessly for crisp dot rendering and exact `.txt` re-export.

### Styling, Physics & Effects
- **4 Palettes:** Sage Paper, Carbon Ink, Cobalt Print, Mineral Clay
- **8 Particle Shapes:** Square (default), Dots, Diamond, Ring, Cross, Triangle, Dash, Star
- **Detail & Tone:**
  - **Dot Density** (`25%`–`240%`) — Single primary control scaling both dot count and fine detail
  - **Particle Scale** (`0.35x`–`1.15x`)
  - **Contrast** (`0.65`–`1.70`)
  - **3D Depth & Relief** + **3D Pointer Tilt** toggle
- **Effects:**
  - **Invert Colors** — High-contrast light/dark polarity inversion across canvases and exports
  - **Reflection / Mirror** — `Off`, `Bottom`, `Top`, `Left`, or `Right` with **Reflection Strength** slider
- **Touch & Motion:**
  - **Touch Modes:** `Scatter`, `Repel`, `Attract` with **Touch Radius** and **Touch Force**
  - **Matrix to Cloud** (`0%`–`100%`) dispersal morph
  - Interactive tap shockwave rings, drag heat shift, **Replay Intro** choreographed entrance, and toolbar **Animation** slider (`0` = completely static)
- **Advanced:**
  - **Detail Cap** (`Low` = 6k, `Balanced` = 12k, `High` = 24k particles)
  - **Spring Return** stiffness
  - **Screen-Time Overlay** mockup toggle
  - Deterministic **Seed** shuffle & reset

### Real-Time Code Exports
Every tweak updates generated code live in seven formats:
| Format | Output |
| --- | --- |
| **Compose** | Kotlin Jetpack Compose `Canvas` composable with touch physics & animations |
| **XML** | Android custom `View` / drawable XML integration |
| **HTML** | Standalone HTML5 + CSS + Canvas interactive file |
| **React** | Self-contained React TypeScript (`.tsx`) component |
| **Dart** | Self-contained Flutter `CustomPainter` widget (`.dart`) |
| **SVG** | Crisp vector SVG preserving dot shape, inverted palette, and reflection layer |
| **TXT** | Pure design-only Unicode Braille artwork (no headers or code wrappers) |

---

## Getting Started

### Prerequisites
- Node.js 20+ (or compatible runtime)
- npm

### Install & Run
```bash
npm install
npm run dev
```
The development server runs at `http://localhost:3000`.

### Scripts
| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port 3000 |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Type-check the codebase with `tsc --noEmit` |
| `npm run clean` | Remove build artifacts |

### Unit Tests
Run the pure engine, importer, Braille decoder, and exporter test suite with Node's built-in test runner:
```bash
npx --yes tsx --test src/engine/engine.test.ts
```

---

## Project Structure

```text
src/
├── App.tsx                     # Root layout, view routing, unified upload handler, mobile dock
├── index.css                   # Tailwind CSS v4 entry & custom slider/scroll styling
├── main.tsx                    # React entry point
├── components/
│   ├── BrailleDotCanvas.tsx    # Interactive 60fps Canvas renderer for Braille designs
│   ├── ControlRail.tsx         # Design / Style / Touch / Advanced controls panel
│   ├── DrawView.tsx            # 512×512 sketch editor, stencils, import, live dot preview
│   ├── ExportPanel.tsx         # 6-format exporter with Code / Preview / Split modes
│   ├── GalleryView.tsx         # Live preview cards for Art Forms, Braille & Custom Designs
│   └── ProceduralCanvas.tsx    # Interactive 60fps Canvas renderer for procedural & custom art
├── engine/
│   ├── brailleDotEngine.ts     # Exact Unicode Braille decoder, scene animations & waves
│   ├── brailleLibrary.ts       # Built-in 9-design Braille collection & TXT encoders
│   ├── customDesigns.ts        # Unified local importer, stencil painter & localStorage helpers
│   ├── densityFields.ts        # Mathematical density fields for all 5 procedural presets
│   ├── engine.test.ts          # 19 unit tests covering physics, imports, Braille & exports
│   ├── particles.ts            # Deterministic PRNG, particle builder, 3D projection, effects
│   └── types.ts                # Core config, palette, shape, mirror & quality cap types
└── exporters/
    ├── brailleExporters.ts     # Kotlin-first & multi-platform Braille exporters
    ├── codeGenerators.ts       # Compose, XML, HTML, React, Dart, SVG & TXT generators
    ├── dartExporters.ts        # Flutter CustomPainter exporters (procedural & Braille)
    └── highlight.tsx           # Lightweight syntax highlighter with aligned line-number table
```

---

## Tech Stack
- **React 19** + **TypeScript**
- **Vite**
- **Tailwind CSS v4**
- **Lucide Icons**
- **HTML5 Canvas 2D** (zero-GC typed-array projection buffers)
- **localStorage** for saving Custom Designs client-side

---

## Privacy & Persistence
All image conversion, SVG rasterization, Braille decoding, particle simulation, and code generation execute strictly in your browser. Saved Custom Designs are stored in your browser's `localStorage` under `lattice_studio_custom_designs_v1`.
