export interface CameraStop {
  id: string;
  label: string;
  subtitle: string;
  /** Three.js Y-up coordinates converted from our Blender valley space (X_three = X_bl, Y_three = Z_bl, Z_three = -Y_bl) */
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Default solar progression 0.0 (Golden Hour) -> 1.0 (Deep Twilight) */
  twilightMix: number;
  petalIntensity: number;
  waterAudioGain: number;
  elevationLabel: string;
  coordinatesLabel: string;
}

export interface GalleryRenderItem {
  id: string;
  title: string;
  realm: string;
  caption: string;
  image: string;
  cameraSpec: string;
  renderSpec: string;
  stopId: string;
}

export interface EcologicalHotspot {
  id: string;
  title: string;
  latin: string;
  detail: string;
  metric: string;
  cameraOffset: [number, number, number];
  lookTarget: [number, number, number];
}

/**
 * Coordinate mapping note:
 * Blender glTF exporter with `export_yup=True` maps:
 *   Blender (x, y, z)  --->  Three.js (x, z, -y)
 * In Blender:
 *   - Foreground meadow: y_bl = -22  => z_three = +22
 *   - Central river bend: y_bl = 0   => z_three = 0
 *   - Plunge pool & waterfall: x_bl = +5.6, y_bl = +23..+28 => x_three = +5.6, z_three = -23..-28
 *   - Distant mountain saddle: y_bl = +95, z_bl = +28 => z_three = -95, y_three = +28
 */
export const REALM_STOPS: Record<string, CameraStop> = {
  hero: {
    id: 'hero',
    label: 'Sanctuary Vista',
    subtitle: 'Golden Hour Overlook',
    position: [-4.8, 3.1, 22.5],
    target: [1.2, 5.0, -22.0],
    fov: 45,
    twilightMix: 0.08,
    petalIntensity: 1.0,
    waterAudioGain: 0.25,
    elevationLabel: '412 m ASL',
    coordinatesLabel: '14°38′N · 121°04′E',
  },
  explore: {
    id: 'explore',
    label: 'Explore Nature',
    subtitle: 'Ancient Canopy Glade',
    position: [9.6, 2.8, 12.0],
    target: [-4.8, 3.9, -15.5],
    fov: 43,
    twilightMix: 0.16,
    petalIntensity: 0.85,
    waterAudioGain: 0.38,
    elevationLabel: '398 m ASL',
    coordinatesLabel: '14°38′19″N · Canopy East',
  },
  garden: {
    id: 'garden',
    label: 'Flower Garden',
    subtitle: 'Wildflower & Petal Meadow',
    position: [-6.1, 1.55, 15.8],
    target: [-0.8, 2.6, -12.0],
    fov: 39,
    twilightMix: 0.24,
    petalIntensity: 1.45,
    waterAudioGain: 0.3,
    elevationLabel: '389 m ASL',
    coordinatesLabel: '14°38′24″N · West Meadow',
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset Experience',
    subtitle: 'Amber Ridge to Twilight',
    position: [-9.2, 7.6, 18.5],
    target: [-1.5, 13.5, -68.0],
    fov: 42,
    twilightMix: 0.62,
    petalIntensity: 0.95,
    waterAudioGain: 0.22,
    elevationLabel: '468 m ASL',
    coordinatesLabel: '14°38′41″N · High Ridge',
  },
  water: {
    id: 'water',
    label: 'Water World',
    subtitle: 'Emerald Cascade & Plunge Pool',
    position: [1.1, 2.15, -10.2],
    target: [6.0, 5.8, -26.8],
    fov: 46,
    twilightMix: 0.34,
    petalIntensity: 0.75,
    waterAudioGain: 0.92,
    elevationLabel: '394 m ASL',
    coordinatesLabel: '14°38′52″N · Upper Gorge',
  },
  about: {
    id: 'about',
    label: 'Philosophy',
    subtitle: 'Light, Leaf & Craft',
    position: [-5.5, 4.4, 14.0],
    target: [2.2, 4.5, -24.0],
    fov: 44,
    twilightMix: 0.48,
    petalIntensity: 0.9,
    waterAudioGain: 0.35,
    elevationLabel: '420 m ASL',
    coordinatesLabel: '14°38′30″N · Sanctuary Core',
  },
  gallery: {
    id: 'gallery',
    label: 'Archives',
    subtitle: 'Cycles Raytraced Studies',
    position: [-7.2, 5.8, 20.0],
    target: [1.0, 6.2, -30.0],
    fov: 44,
    twilightMix: 0.78,
    petalIntensity: 0.7,
    waterAudioGain: 0.28,
    elevationLabel: '445 m ASL',
    coordinatesLabel: '14°38′12″N · Twilight Overlook',
  },
};

export const EXPLORE_HOTSPOTS: EcologicalHotspot[] = [
  {
    id: 'canopy-arch',
    title: 'Sun-Filtered Jacaranda Canopy',
    latin: 'Jacaranda mimosifolia · Coastal Morph',
    detail:
      'Multi-stemmed ancient crowns filter low-angle 3200K sunlight into distinct volumetric shafts, sheltering shade-loving ferns along the moist valley floor.',
    metric: '19.4 m Crown Span',
    cameraOffset: [10.4, 3.2, 11.5],
    lookTarget: [-5.5, 4.6, -14.0],
  },
  {
    id: 'moss-fern-bank',
    title: 'Riparian Fern Microclimate',
    latin: 'Nephrolepis exaltata & Lichen Basalt',
    detail:
      'Fine hydro-aerosol mist carried downstream from the waterfall cools the basalt boulders by 3.4°C, sustaining dense emerald fronds year-round.',
    metric: '88% Relative Humidity',
    cameraOffset: [4.8, 1.8, 4.5],
    lookTarget: [2.2, 1.8, -16.5],
  },
  {
    id: 'valley-corridor',
    title: 'Thermal Wind Saddle',
    latin: 'katabatic-anabatic valley draft',
    detail:
      'As the alpine granite ridges cool at dusk, gentle katabatic currents lift thousands of lightweight blossom petals into helical ribbons above the stream.',
    metric: '2.4 m/s Dusk Breeze',
    cameraOffset: [-4.2, 3.8, 16.5],
    lookTarget: [-1.0, 7.5, -45.0],
  },
];

export const GALLERY_RENDERS: GalleryRenderItem[] = [
  {
    id: 'render-01',
    title: 'I. Golden Valley Sanctuary',
    realm: 'Hero Overlook',
    caption:
      'Low-angle golden-hour sunbeams slice across the mountain saddle as soaring valley birds, wildflower banks, and drifting blossom petals converge around the river.',
    image: '/renders/01-golden-valley-sanctuary.jpg',
    cameraSpec: '28mm Full-Frame · f/8.0 · Focus 18.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Volumetric Mie Mist',
    stopId: 'hero',
  },
  {
    id: 'render-02',
    title: 'II. Ancient Canopy Glade',
    realm: 'Explore Nature',
    caption:
      'Filtered amber shafts pierce gnarled coastal trunks and fern-draped basalt banks along the lower meandering stream.',
    image: '/renders/02-ancient-canopy-glade.jpg',
    cameraSpec: '30mm Full-Frame · f/5.6 · Focus 15.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Subsurface Foliage',
    stopId: 'explore',
  },
  {
    id: 'render-03',
    title: 'III. Ephemeral Petal Drift',
    realm: 'Flower Garden',
    caption:
      'Captured at f/2.8 right inside the wildflower meadow—cupped translucent petals catch warm rim light in mid-flight before the misty waterfall gorge.',
    image: '/renders/03-wildflower-petal-meadow.jpg',
    cameraSpec: '38mm Macro-Wide · f/2.8 · Focus 3.8m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Optical Bokeh & SSS',
    stopId: 'garden',
  },
  {
    id: 'render-04',
    title: 'IV. Amber Alpine Ridges',
    realm: 'Sunset Experience',
    caption:
      'Elevated ridge perspective revealing layered multifractal granite peaks, soaring thermal flocks, and molten sunset scatter.',
    image: '/renders/04-twilight-alpine-ridges.jpg',
    cameraSpec: '34mm Full-Frame · f/11.0 · Focus 55.0m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Multiple-Scattering Sky',
    stopId: 'sunset',
  },
  {
    id: 'render-05',
    title: 'V. Emerald Plunge Cascade',
    realm: 'Water World',
    caption:
      'Multi-tendril whitewater plunging 11 meters between lichen-weathered sandstone crags into a mirror-still emerald basin.',
    image: '/renders/05-emerald-waterfall-cascade.jpg',
    cameraSpec: '28mm Full-Frame · f/6.3 · Focus 15.5m',
    renderSpec: 'Blender 5.3 Cycles OptiX · Volume Absorption Water',
    stopId: 'water',
  },
];
