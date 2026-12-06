# EVERGLOW — Immersive 3D Nature Experience

**EVERGLOW** is a production-quality, real-time 3D interactive nature sanctuary crafted with **Blender 5.3 Cycles**, **Poly Haven CC0** botanical & geological assets, **Astro 5**, **TypeScript**, **Tailwind CSS v4**, **Three.js (WebGL2)**, and **GSAP**.

## Highlights

- **Breathtaking Real-Time 3D Sanctuary**: Sculpted river valley, multifractal alpine mountain ranges, ancient forest canopy, 4-species wildflower meadows, cascading multi-tendril waterfall, and emerald plunge pool.
- **Aerodynamic Falling Flower Petals**: Up to 660 GPU-instanced 3D cupped blossom petals tumbling naturally in valley wind currents with cursor-vortex repulsion and on-demand thermal wind gusts.
- **Sunset-to-Twilight Atmospheric Engine**: Live custom GLSL Rayleigh/Mie sky shader, volumetric sunbeam god-rays, emerging twilight starfield, and bioluminescent fireflies controlled seamlessly by scroll or interactive solar scrubber.
- **Living Bio-Ecosystem & Procedural WebAudio**: Articulated flapping 3D swallowtail butterflies, soaring valley bird flocks, wind-swaying botanical vertex shaders, and a zero-dependency WebAudio procedural nature soundscape (canopy breeze, river/waterfall acoustics, golden-hour songbirds, twilight crickets).
- **Performance-Engineered for Laptop & Mobile**: Meshopt geometry + WebP texture compression (`@gltf-transform`), `InstancedMesh` batching, adaptive FPS tier scaling (`Ultra / Balanced / Eco`), and high-resolution Blender Cycles raytraced fallbacks.

## Project Structure

```text
everglow-nature-experience/
├── blender/                     # Master Blender 5.3 (.blend) source, raw GLBs & Cycles renders (local source archive)
├── public/
│   ├── models/                  # Meshopt + WebP compressed real-time GLB assets
│   ├── renders/                 # 1920x1080 Blender Cycles OptiX field study renders
│   ├── textures/                # Seamless Poly Haven PBR terrain & cliff maps
│   └── favicon.svg
├── scripts/
│   └── optimize-models.mjs      # Automated glTF-Transform Meshopt + WebP compression pipeline
├── src/
│   ├── components/              # Modular Astro UI & section components
│   ├── data/everglowData.ts     # Camera splines, ecological telemetry & gallery metadata
│   ├── layouts/BaseLayout.astro # SEO, OpenGraph, JSON-LD & editorial typography
│   ├── lib/
│   │   ├── audio/               # Procedural WebAudio NatureAudioEngine
│   │   └── webgl/               # Three.js EverglowWorld engine & custom GLSL shaders
│   ├── pages/index.astro        # Main sanctuary experience route
│   ├── scripts/                 # GSAP ScrollTrigger & UI controller
│   └── styles/global.css        # Tailwind CSS v4 & bespoke editorial glass styling
├── astro.config.mjs
├── package.json
├── tsconfig.json
└── vercel.json
```

## Running Locally

### Prerequisites
- **Node.js** `>= 20.x`
- **npm** `>= 10.x`

### Development Server
```bash
npm install
npm run dev
```
Open `http://localhost:4321` in your browser.

### Re-optimizing Blender GLB Exports
If you modify and re-export raw `.glb` assets from `blender/everglow_master_scene.blend` into `public/models/raw/`:
```bash
npm run optimize:models
```

### Typecheck & Production Build
```bash
npm run build
npm run preview
```

## Credits & Attribution
- **3D Direction, Shaders & Engineering**: Raqueeb ([@raqueeeb](https://github.com/raqueeeb))
- **Botanical & Geological Scans / PBR Maps**: [Poly Haven](https://polyhaven.com/) (CC0 Public Domain)
