export interface SceneryDefinition {
  id: string;
  indexLabel: string;
  shortName: string;
  title: string;
  realm: string;
  subtitle: string;
  description: string;
  image: string;
  video?: string;
  cameraSpec: string;
  renderSpec: string;
  elevationLabel: string;
  coordinatesLabel: string;
  /** UV boxes [uMin, vMin, uMax, vMax] (bottom-left origin 0..1) where vertical waterfall flow displacement applies */
  waterfallZones: [number, number, number, number][];
  /** V threshold (0..1 from bottom) below which subtle horizontal river/lagoon ripple shimmer applies */
  waterLineMaxV: number;
  /** Default solar progression 0.0 (Golden Hour) -> 1.0 (Starlit Twilight) */
  defaultTwilight: number;
  petalIntensity: number;
  waterAudioGain: number;
  /** 3D foreground camera & target for Three.js petals, butterflies, mist & birds */
  camPos: [number, number, number];
  camTarget: [number, number, number];
}

export interface EcologicalHotspot {
  id: string;
  title: string;
  latin: string;
  detail: string;
  metric: string;
  sceneryId: string;
}

export const SCENERIES: SceneryDefinition[] = [
  {
    id: 'twin-waterfalls',
    indexLabel: '01',
    shortName: 'Twin Waterfalls',
    title: 'I. Grand Twin Waterfalls & Alpine Gorge',
    realm: 'Sanctuary Hero Vista',
    subtitle: 'Twin Cascades & Sunlit Mountain Saddle',
    description:
      'Two roaring mountain waterfalls plunge down lichen-etched crags into an emerald river, framed by towering sunlit granite peaks, soaring valley birds, and wildflower-lined banks.',
    image: '/renders/scenery-01-twin-waterfalls.jpg',
    video: '/videos/hero-twin-waterfalls.mp4',
    cameraSpec: '26mm Full-Frame · f/9.0 · Focus 24.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Volumetric Sunbeam & Twin Falls',
    elevationLabel: '412 m ASL',
    coordinatesLabel: '14°38′N · Twin Falls Gorge',
    waterfallZones: [
      [0.32, 0.36, 0.40, 0.54],
      [0.57, 0.33, 0.71, 0.66],
    ],
    waterLineMaxV: 0.36,
    defaultTwilight: 0.06,
    petalIntensity: 1.0,
    waterAudioGain: 0.55,
    camPos: [-2.6, 2.65, 19.5],
    camTarget: [0.8, 5.2, -22.0],
  },
  {
    id: 'alpine-lagoon',
    indexLabel: '02',
    shortName: 'Alpine Lagoon',
    title: 'II. Mirror Alpine Cliff Lagoon',
    realm: 'Highland Lake Sanctuary',
    subtitle: 'Sunlit Granite Peak, Tall Pine & Cliff Cascade',
    description:
      'A glass-calm highland lagoon mirrors a colossal golden-lit granite mountain peak, an ancient shoreline pine, and a thundering whitewater cliff cascade.',
    image: '/renders/scenery-02-alpine-cliff-lagoon.jpg',
    cameraSpec: '25mm Full-Frame · f/9.0 · Focus 38.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Raytraced Mirror Lagoon',
    elevationLabel: '618 m ASL',
    coordinatesLabel: '14°41′N · Mirror Highland',
    waterfallZones: [
      [0.59, 0.24, 0.70, 0.56],
      [0.0, 0.0, 0.0, 0.0],
    ],
    waterLineMaxV: 0.30,
    defaultTwilight: 0.08,
    petalIntensity: 0.85,
    waterAudioGain: 0.65,
    camPos: [-1.5, 2.55, 18.0],
    camTarget: [1.5, 5.5, -24.0],
  },
  {
    id: 'wildflower-meadow',
    indexLabel: '03',
    shortName: 'Wildflower Valley',
    title: 'III. Blossom & Wildflower Mountain Meadow',
    realm: 'Flower Garden',
    subtitle: 'Mossy Boulders, Drifting Petals & Distant Peaks',
    description:
      'Low amid sun-warmed mossy boulders and blooming rose-gold wildflowers, delicate petals drift on valley thermals before twin waterfalls and misty alpine ridges.',
    image: '/renders/scenery-03-wildflower-mountain-meadow.jpg',
    cameraSpec: '28mm Macro-Wide · f/5.6 · Focus 8.5m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Subsurface Botanical Flora',
    elevationLabel: '389 m ASL',
    coordinatesLabel: '14°38′24″N · West Blossom Bank',
    waterfallZones: [
      [0.33, 0.39, 0.40, 0.56],
      [0.61, 0.36, 0.76, 0.69],
    ],
    waterLineMaxV: 0.35,
    defaultTwilight: 0.14,
    petalIntensity: 1.55,
    waterAudioGain: 0.42,
    camPos: [-5.2, 1.65, 16.0],
    camTarget: [-0.5, 3.2, -14.0],
  },
  {
    id: 'sunbeam-forest',
    indexLabel: '04',
    shortName: 'Sunbeam Forest',
    title: 'IV. Cathedral Sunbeam Rainforest',
    realm: 'Explore Nature',
    subtitle: 'Ancient Canopy Glade & Golden Crags',
    description:
      'Filtered golden-hour rays illuminate ancient broadleaf canopies, wild gazanias, and fern-draped river stones beneath towering sunlit cliff walls and twin forest falls.',
    image: '/renders/scenery-04-cathedral-sunbeam-forest.jpg',
    cameraSpec: '28mm Full-Frame · f/6.3 · Focus 16.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Volumetric Canopy Scatter',
    elevationLabel: '398 m ASL',
    coordinatesLabel: '14°38′19″N · Canopy East',
    waterfallZones: [
      [0.41, 0.38, 0.49, 0.56],
      [0.74, 0.36, 0.91, 0.74],
    ],
    waterLineMaxV: 0.24,
    defaultTwilight: 0.12,
    petalIntensity: 0.95,
    waterAudioGain: 0.48,
    camPos: [6.5, 2.35, 14.5],
    camTarget: [-3.5, 4.2, -16.0],
  },
  {
    id: 'emerald-plunge',
    indexLabel: '05',
    shortName: 'Waterfall Gorge',
    title: 'V. Emerald Plunge Cascade Close-Up',
    realm: 'Water World',
    subtitle: 'Sandstone Escarpment & Rising Spray Mist',
    description:
      'Standing at the misty edge of the upper gorge where silky whitewater threads surge between weathered sandstone cliffs beneath glowing golden mountain crags.',
    image: '/renders/scenery-05-emerald-plunge-gorge.jpg',
    cameraSpec: '26mm Full-Frame · f/7.1 · Focus 16.5m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Multi-Tendril Cascade',
    elevationLabel: '426 m ASL',
    coordinatesLabel: '14°38′52″N · Upper Plunge Gorge',
    waterfallZones: [
      [0.41, 0.24, 0.66, 0.78],
      [0.0, 0.0, 0.0, 0.0],
    ],
    waterLineMaxV: 0.22,
    defaultTwilight: 0.10,
    petalIntensity: 0.75,
    waterAudioGain: 0.95,
    camPos: [0.8, 2.05, 11.5],
    camTarget: [4.2, 5.6, -20.0],
  },
  {
    id: 'twilight-falls',
    indexLabel: '06',
    shortName: 'Twilight Falls',
    title: 'VI. Bioluminescent Starlight & Twilight Falls',
    realm: 'Sunset & Twilight Experience',
    subtitle: 'Blue-Hour Peaks, Glowing Plunge Pool & Fireflies',
    description:
      'As dusk settles behind the jagged mountain silhouette, bioluminescent cyan-emerald waters illuminate the twin waterfalls while golden fireflies dance above the blossoms.',
    image: '/renders/scenery-06-twilight-starlight-falls.jpg',
    cameraSpec: '26mm Full-Frame · f/8.0 · Blue-Hour Exposure',
    renderSpec: 'Blender 5.3 Cycles OptiX · Bioluminescent Basin Lighting',
    elevationLabel: '445 m ASL',
    coordinatesLabel: '14°38′41″N · Starlight Overlook',
    waterfallZones: [
      [0.33, 0.35, 0.40, 0.51],
      [0.58, 0.34, 0.70, 0.63],
    ],
    waterLineMaxV: 0.35,
    defaultTwilight: 0.88,
    petalIntensity: 0.9,
    waterAudioGain: 0.52,
    camPos: [-3.8, 3.6, 19.0],
    camTarget: [0.6, 5.8, -22.0],
  },
];

export const SCENERY_BY_ID: Record<string, SceneryDefinition> = Object.fromEntries(
  SCENERIES.map((s) => [s.id, s])
);

/** Map each website scroll section to its signature real-life Blender Cycles scenery */
export const SECTION_SCENERY_MAP: Record<string, string> = {
  hero: 'twin-waterfalls',
  sceneries: 'alpine-lagoon',
  explore: 'sunbeam-forest',
  garden: 'wildflower-meadow',
  sunset: 'twilight-falls',
  water: 'emerald-plunge',
  about: 'alpine-lagoon',
  gallery: 'twin-waterfalls',
};

export const EXPLORE_HOTSPOTS: EcologicalHotspot[] = [
  {
    id: 'canopy-arch',
    title: 'Cathedral Sunbeam Glade',
    latin: 'Jacaranda & Alpine Pine Ecotone',
    detail:
      'Ancient broadleaf crowns and tall highland pines filter low-angle golden sunlight across craggy canyon walls and twin waterfalls.',
    metric: 'Scenery 04 · Canopy East',
    sceneryId: 'sunbeam-forest',
  },
  {
    id: 'alpine-mirror',
    title: 'Highland Cliff & Mirror Lagoon',
    latin: 'Granite Massif & Coastal Escarpment',
    detail:
      'Sun-drenched alpine granite ridges tower above a glass-still lagoon fed by a sheer twelve-meter cliffside waterfall.',
    metric: 'Scenery 02 · 618 m ASL',
    sceneryId: 'alpine-lagoon',
  },
  {
    id: 'twin-gorge',
    title: 'Twin Falls Valley Corridor',
    latin: 'Riparian Moss & Thermal Saddle',
    detail:
      'Dual waterfalls oxygenate the emerald stream while warm mountain updrafts lift blossom petals and thermal bird flocks across the saddle.',
    metric: 'Scenery 01 · 412 m ASL',
    sceneryId: 'twin-waterfalls',
  },
];
