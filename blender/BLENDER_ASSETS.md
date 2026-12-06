# EVERGLOW — Blender 5.3 Source Scene & Asset Architecture

The editable master Blender project and full-resolution Cycles renders are stored locally in:

```text
D:\projects\everglow-nature-experience\blender\
├── everglow_master_scene.blend      # Master Blender 5.3 Cycles OptiX scene (5 collections + 5 cameras)
├── assets_glb/                      # Uncompressed source GLB exports from Blender
│   ├── everglow-valley.glb
│   ├── falling-petals.glb
│   ├── forest-tree.glb
│   ├── hero-blossoms.glb
│   ├── meadow-flora.glb
│   ├── rocks-cliffs.glb
│   └── wildlife.glb
├── renders/                         # 1920x1080 Cycles OptiX Gallery Field Studies
│   ├── 01-golden-valley-sanctuary.jpg
│   ├── 02-ancient-canopy-glade.jpg
│   ├── 03-wildflower-petal-meadow.jpg
│   ├── 04-twilight-alpine-ridges.jpg
│   └── 05-emerald-waterfall-cascade.jpg
└── textures_web/                    # Web-scaled Poly Haven CC0 PBR surface maps
```

## Collection Hierarchy (`everglow_master_scene.blend`)

- `01_Terrain_Mountains` — `Valley_Terrain` (sculpted asymmetric river gorge & meadow) and `Distant_Mountains` (multifractal alpine ridges).
- `02_River_Waterfall` — `River_Stream`, `Waterfall_Cascade` (3 feathered falling tendrils), and `Waterfall_Plunge_Foam`.
- `03_Forest_Trees` — Instanced Poly Haven `jacaranda_tree` & `island_tree_01` canopies plus `Everglow_Web_Tree` real-time LOD template.
- `04_Wildflower_Meadow` — Custom multi-petal `Everglow_Hero_Blossom` (`Rose`, `Coral`, `Ivory`) alongside Poly Haven `flower_gazania`, `periwinkle_plant`, `celandine_01`, `fern_02`, and `grass_medium_01`.
- `05_Falling_Petals_Wildlife` — 3 individual aerodynamic petal variants (`Petal_Asset_01..03`), articulated `Everglow_Butterfly` (`Wing_L` / `Wing_R`), and soaring `Everglow_Bird` flock.
- `06_Rocks_Cliffs` — Poly Haven `rock_face_02` sandstone waterfall escarpment and `boulder_01` mossy river stones.
- `07_Lighting_Atmosphere_Cameras` — `Everglow_Golden_Sun`, `Valley_Atmospheric_Fog` (`Principled Volume`), and 5 calibrated full-frame cameras (`Cam_01_Hero_Valley` through `Cam_05_Water_World`).

## Re-Exporting Web GLBs

All compressed real-time web models live in `public/models/*.glb` (`1.82 MB` total). After editing meshes in Blender and exporting raw GLBs to `public/models/raw/`, run:

```bash
npm run optimize:models
```
