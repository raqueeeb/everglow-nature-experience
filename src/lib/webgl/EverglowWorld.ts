import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import gsap from 'gsap';
import { SCENERIES, SCENERY_BY_ID, type SceneryDefinition } from '../../data/everglowData';

export type QualityTier = 'ultra' | 'balanced' | 'eco';

export interface EverglowCallbacks {
  onProgress?: (pct: number, label: string) => void;
  onReady?: () => void;
  onFallback?: (reason: string) => void;
  onTwilightChange?: (val: number) => void;
  onSceneryChange?: (scenery: SceneryDefinition) => void;
}

interface PetalState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  phase: number;
  variant: number;
}

interface ButterflyActor {
  root: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  anchor: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

interface BirdActor {
  mesh: THREE.Object3D;
  center: THREE.Vector3;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
}

/**
 * Photorealistic Hybrid Cinema + Real-Time 3D WebGL Engine for EVERGLOW.
 *
 * Combines:
 *  1. Full-resolution 1920x1080 Blender 5.3 Cycles OptiX raytraced sceneries (6 distinct worlds)
 *     rendered through a custom 60fps GLSL Living-Water & Depth-Parallax Cinema Shader
 *     (animating rushing twin waterfalls, shimmering river/lagoon ripples, atmospheric sun-mist,
 *      smooth crossfades between sceneries, and Golden-Hour -> Starlit-Twilight grading).
 *  2. Live 3D WebGL foreground ecosystem (`falling-petals.glb` aerodynamic 3D petals with
 *     cursor-vortex physics, `wildlife.glb` articulated flapping swallowtail butterflies & soaring
 *     birds, rising waterfall mist plumes, and bioluminescent twilight fireflies).
 */
export class EverglowWorld {
  private container: HTMLElement;
  private callbacks: EverglowCallbacks;
  private renderer!: THREE.WebGLRenderer;

  // Orthographic fullscreen photorealistic cinema stage
  private bgScene = new THREE.Scene();
  private bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cinemaMat!: THREE.ShaderMaterial;

  // Perspective 3D foreground ecosystem stage
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;

  private loader!: GLTFLoader;
  private texLoader = new THREE.TextureLoader();
  private sceneryTextures = new Map<string, THREE.Texture>();

  private quality: QualityTier = 'balanced';
  private isDisposed = false;
  private rafId = 0;
  private clock = new THREE.Clock();

  private activeScenery: SceneryDefinition = SCENERIES[0];
  private crossfadeTween: gsap.core.Tween | null = null;

  // Camera & Pointer Parallax
  private baseCamPos = new THREE.Vector3(...SCENERIES[0].camPos);
  private baseCamTarget = new THREE.Vector3(...SCENERIES[0].camTarget);
  private renderCamPos = new THREE.Vector3(...SCENERIES[0].camPos);
  private renderCamTarget = new THREE.Vector3(...SCENERIES[0].camTarget);
  private pointer = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private mouseWorldRay = new THREE.Raycaster();
  private mouseWindPoint = new THREE.Vector3(0, -999, 0);
  private gustBoost = 0;

  // Atmosphere & Lighting for 3D foreground petals/butterflies
  private twilightMix = SCENERIES[0].defaultTwilight;
  private manualTwilightOverride: number | null = null;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;

  // 3D Falling Petals, Particles & Wildlife
  private petalMeshes: THREE.InstancedMesh[] = [];
  private petals: PetalState[] = [];
  private petalDummy = new THREE.Object3D();
  private petalIntensity = 1.0;

  private fireflyPoints!: THREE.Points;
  private fireflyMat!: THREE.ShaderMaterial;
  private mistPoints!: THREE.Points;
  private mistMat!: THREE.ShaderMaterial;

  private butterflies: ButterflyActor[] = [];
  private birds: BirdActor[] = [];

  private frameSampleCount = 0;
  private frameSampleAccum = 0;
  private hasAutoDowngraded = false;

  constructor(container: HTMLElement, callbacks: EverglowCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = this.detectInitialQuality();
  }

  private detectInitialQuality(): QualityTier {
    if (typeof window === 'undefined') return 'balanced';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'eco';
    const isMobile = window.innerWidth < 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    if (isMobile) return 'eco';
    const cores = navigator.hardwareConcurrency || 4;
    return cores >= 8 && window.innerWidth >= 1280 ? 'ultra' : 'balanced';
  }

  public async init(): Promise<void> {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) {
        this.callbacks.onFallback?.('WebGL is unavailable on this device.');
        return;
      }

      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: this.quality !== 'eco',
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
      this.renderer.autoClear = false;
      this.applyRendererQuality();
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.04;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.container.appendChild(this.renderer.domElement);

      this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.4, 400);
      this.camera.position.copy(this.baseCamPos);
      this.camera.lookAt(this.baseCamTarget);

      this.loader = new GLTFLoader();
      this.loader.setMeshoptDecoder(MeshoptDecoder);

      this.setupForegroundLighting();
      this.setupAtmosphericParticles();
      this.bindEvents();

      this.callbacks.onProgress?.(22, 'Loading Twin Waterfalls & Alpine Gorge…');
      // Load Hero Scenery 01 + Twilight Scenery 06 immediately for instant photorealistic vista & twilight blending!
      const [heroTex, twilightTex] = await Promise.all([
        this.loadSceneryTexture(SCENERIES[0]),
        this.loadSceneryTexture(SCENERIES[5]),
      ]);
      this.setupCinemaBackdropStage(heroTex, twilightTex);

      this.callbacks.onProgress?.(64, 'Awakening 3D falling blossom petals…');
      await this.loadFallingPetals();

      this.applyAtmosphere(this.twilightMix);
      this.clock.start();
      this.animate();

      this.callbacks.onProgress?.(88, 'Streaming companion sceneries & wildlife…');
      await Promise.all([
        this.loadWildlife(),
        // Preload remaining 4 sceneries smoothly in parallel so switching is instantaneous!
        ...SCENERIES.slice(1, 5).map((s) => this.loadSceneryTexture(s)),
      ]);

      this.callbacks.onProgress?.(100, 'Sanctuary ready');
      this.callbacks.onReady?.();
    } catch (err) {
      console.error('[EVERGLOW WebGL Error]', err);
      this.callbacks.onFallback?.(err instanceof Error ? err.message : 'Failed to initialize 3D experience');
    }
  }

  private async loadSceneryTexture(scenery: SceneryDefinition): Promise<THREE.Texture> {
    const cached = this.sceneryTextures.get(scenery.id);
    if (cached) return cached;

    const tex = await this.texLoader.loadAsync(scenery.image);
    // Keep pre-graded Blender AgX sRGB values untouched in custom ShaderMaterial (prevents double-gamma shadow darkening!)
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    this.sceneryTextures.set(scenery.id, tex);
    return tex;
  }

  private setupCinemaBackdropStage(initialTex: THREE.Texture, twilightFallsTex: THREE.Texture): void {
    const z1 = this.activeScenery.waterfallZones[0] || [0, 0, 0, 0];
    const z2 = this.activeScenery.waterfallZones[1] || [0, 0, 0, 0];

    this.cinemaMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tCurrent: { value: initialTex },
        tNext: { value: initialTex },
        tTwilightFalls: { value: twilightFallsTex },
        uMix: { value: 0.0 },
        uTime: { value: 0.0 },
        uViewportAspect: { value: window.innerWidth / window.innerHeight },
        uImageAspect: { value: 1920 / 1080 },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uTwilight: { value: this.twilightMix },
        uIsTwinValley: { value: 1.0 },
        uWfZoneA1: { value: new THREE.Vector4(...z1) },
        uWfZoneA2: { value: new THREE.Vector4(...z2) },
        uWfZoneB1: { value: new THREE.Vector4(...z1) },
        uWfZoneB2: { value: new THREE.Vector4(...z2) },
        uWaterMaxVA: { value: this.activeScenery.waterLineMaxV },
        uWaterMaxVB: { value: this.activeScenery.waterLineMaxV },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.999, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;

        uniform sampler2D tCurrent;
        uniform sampler2D tNext;
        uniform sampler2D tTwilightFalls;
        uniform float uMix;
        uniform float uTime;
        uniform float uViewportAspect;
        uniform float uImageAspect;
        uniform vec2 uParallax;
        uniform float uTwilight;
        uniform float uIsTwinValley;

        uniform vec4 uWfZoneA1;
        uniform vec4 uWfZoneA2;
        uniform vec4 uWfZoneB1;
        uniform vec4 uWfZoneB2;
        uniform float uWaterMaxVA;
        uniform float uWaterMaxVB;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        // Aspect-preserving 'object-fit: cover' UV with subtle breathing zoom & depth-layered mouse parallax
        vec2 coverUv(vec2 uv) {
          vec2 centered = uv - 0.5;
          if (uViewportAspect > uImageAspect) {
            centered.y *= uImageAspect / uViewportAspect;
          } else {
            centered.x *= uViewportAspect / uImageAspect;
          }
          // Subtle cinema breathing dolly (1.045x overscan so edges never clip during parallax)
          float breath = 0.945 - 0.012 * sin(uTime * 0.28);
          // Foreground (bottom) shifts slightly more than distant background mountains (top) for natural 3D depth!
          float depthWeight = mix(1.35, 0.45, smoothstep(0.0, 0.85, uv.y));
          vec2 pShift = uParallax * 0.022 * depthWeight;
          return clamp(centered * breath - pShift + 0.5, 0.002, 0.998);
        }

        float boxMask(vec2 uv, vec4 z) {
          if (z.z <= z.x || z.w <= z.y) return 0.0;
          float mx = smoothstep(z.x, z.x + 0.035, uv.x) * (1.0 - smoothstep(z.z - 0.035, z.z, uv.x));
          float my = smoothstep(z.y, z.y + 0.05, uv.y) * (1.0 - smoothstep(z.w - 0.04, z.w, uv.y));
          return mx * my;
        }

        vec3 sampleLivingScenery(sampler2D tex, vec2 baseUv, vec4 wf1, vec4 wf2, float waterMaxV, out float wfMaskOut) {
          float wfMask = clamp(boxMask(baseUv, wf1) + boxMask(baseUv, wf2), 0.0, 1.0);
          wfMaskOut = wfMask;

          vec2 sampleUv = baseUv;

          // 1. Live 60fps Rushing Waterfall Displacement & Silky Foam Shimmer!
          if (wfMask > 0.001) {
            float flowA = vnoise(vec2(baseUv.x * 46.0, baseUv.y * 14.0 + uTime * 2.8));
            float flowB = vnoise(vec2(baseUv.x * 92.0 + 3.7, baseUv.y * 26.0 + uTime * 4.4));
            // Subtle vertical pouring distortion so water threads visibly rush downward
            sampleUv.y += (flowA - 0.5) * 0.014 * wfMask;
            sampleUv.x += (flowB - 0.5) * 0.0035 * wfMask;
          }

          // 2. Live River & Mirror Lagoon Horizontal Ripple Refraction!
          float riverMask = (1.0 - smoothstep(waterMaxV - 0.08, waterMaxV + 0.04, baseUv.y)) * (1.0 - wfMask);
          if (riverMask > 0.001) {
            float rip1 = sin(baseUv.y * 140.0 + uTime * 2.4 + baseUv.x * 20.0);
            float rip2 = cos(baseUv.y * 85.0 - uTime * 1.7 - baseUv.x * 14.0);
            sampleUv.x += (rip1 + rip2 * 0.5) * 0.00085 * riverMask;
            sampleUv.y += rip1 * 0.00045 * riverMask;
          }

          vec3 col = texture2D(tex, clamp(sampleUv, 0.002, 0.998)).rgb;

          // Add cascading whitewater sparkle & rising plunge mist on bright waterfall streams
          if (wfMask > 0.001) {
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            float waterBrightness = smoothstep(0.22, 0.62, lum);
            float streak = vnoise(vec2(baseUv.x * 68.0, baseUv.y * 18.0 + uTime * 3.6));
            float sparkle = pow(streak, 2.4) * 0.16 * wfMask * waterBrightness;
            col += vec3(0.88, 0.95, 1.0) * sparkle;
          }

          // Subtle golden specular shimmer on river/lagoon ripples
          if (riverMask > 0.001) {
            float glint = pow(0.5 + 0.5 * sin(baseUv.y * 95.0 + uTime * 2.3 + baseUv.x * 35.0), 8.0);
            col += vec3(1.0, 0.82, 0.55) * glint * 0.028 * riverMask * (1.0 - uTwilight * 0.7);
          }

          return col;
        }

        void main() {
          vec2 uv = coverUv(vUv);

          float wfA = 0.0;
          float wfB = 0.0;
          vec3 colA = sampleLivingScenery(tCurrent, uv, uWfZoneA1, uWfZoneA2, uWaterMaxVA, wfA);
          vec3 colB = sampleLivingScenery(tNext, uv, uWfZoneB1, uWfZoneB2, uWaterMaxVB, wfB);
          vec3 col = mix(colA, colB, smoothstep(0.0, 1.0, uMix));

          // Seamless Solar-to-Twilight Progression!
          // If viewing Twin Waterfalls Hero vista, blend directly into the real Cycles Raytraced Bioluminescent Twilight Falls render!
          if (uIsTwinValley > 0.5 && uTwilight > 0.12) {
            float wfTw = 0.0;
            vec3 twCol = sampleLivingScenery(tTwilightFalls, uv, uWfZoneA1, uWfZoneA2, uWaterMaxVA, wfTw);
            float twBlend = smoothstep(0.12, 0.88, uTwilight);
            col = mix(col, twCol, twBlend);
          } else if (uTwilight > 0.15) {
            // Physical blue-hour twilight grade + emerging stars in upper sky for any other scenery!
            float duskAmt = smoothstep(0.15, 0.95, uTwilight);
            vec3 duskTint = mix(vec3(1.0, 0.86, 0.74), vec3(0.30, 0.40, 0.68), duskAmt);
            col = mix(col, col * duskTint * 0.78, duskAmt * 0.85);
          }

          // Pinpoint circular twinkling stars in upper sky during deep twilight
          if (uTwilight > 0.45 && uv.y > 0.68) {
            float skyLum = dot(col, vec3(0.333));
            if (skyLum < 0.42) {
              vec2 starSpace = uv * vec2(460.0, 260.0);
              vec2 sGrid = floor(starSpace);
              vec2 sFrac = fract(starSpace) - 0.5;
              float st = hash(sGrid);
              if (st > 0.9955) {
                float disc = smoothstep(0.38, 0.05, length(sFrac));
                float tw = 0.55 + 0.45 * sin(uTime * 2.7 + st * 95.0);
                float vis = smoothstep(0.45, 0.92, uTwilight) * smoothstep(0.68, 0.86, uv.y);
                col += vec3(0.88, 0.93, 1.0) * disc * tw * vis * 0.85;
              }
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cinemaMat);
    quad.frustumCulled = false;
    this.bgScene.add(quad);
  }

  private applyRendererQuality(): void {
    if (!this.renderer) return;
    const maxDpr = this.quality === 'ultra' ? 1.85 : this.quality === 'balanced' ? 1.4 : 1.05;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  public setQualityTier(tier: QualityTier): void {
    this.quality = tier;
    this.applyRendererQuality();
    const ratio = tier === 'ultra' ? 1.0 : tier === 'balanced' ? 0.65 : 0.35;
    for (const pm of this.petalMeshes) {
      pm.count = Math.max(20, Math.floor(pm.instanceMatrix.count * ratio));
    }
  }

  public getQualityTier(): QualityTier {
    return this.quality;
  }

  private setupForegroundLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xffd2a1, 0x1d311c, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb56b, 2.8);
    this.sunLight.position.set(-14, 22, -45);
    this.scene.add(this.sunLight);
  }

  private setupAtmosphericParticles(): void {
    // 1. Floating Sunlit Pollen / Bioluminescent Twilight Fireflies
    const count = this.quality === 'ultra' ? 180 : this.quality === 'balanced' ? 110 : 55;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      positions[i * 3 + 2] = Math.random() * 24 - 8;
      seeds[i] = Math.random() * 100;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uTwilight: { value: this.twilightMix },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        varying float vPulse;
        uniform float uTime;
        uniform float uPixelRatio;

        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.45 + aSeed) * 0.75;
          p.y += sin(uTime * 0.62 + aSeed * 1.7) * 0.5;
          p.z += cos(uTime * 0.38 + aSeed * 1.3) * 0.75;
          vPulse = 0.45 + 0.55 * sin(uTime * 2.2 + aSeed * 3.1);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((22.0 * uPixelRatio) / max(-mv.z, 1.5), 2.0, 8.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vPulse;
        uniform float uTwilight;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.2);
          vec3 dayCol = vec3(1.0, 0.85, 0.55);
          vec3 nightCol = vec3(0.62, 1.0, 0.56);
          vec3 col = mix(dayCol, nightCol, smoothstep(0.35, 0.85, uTwilight));
          float boost = mix(0.36, 0.92, uTwilight);
          gl_FragColor = vec4(col, soft * vPulse * boost);
        }
      `,
    });

    this.fireflyPoints = new THREE.Points(geo, this.fireflyMat);
    this.scene.add(this.fireflyPoints);

    // 2. Subtle Rising Waterfall Spray Mist Plume in 3D Midground
    const mistCount = this.quality === 'eco' ? 28 : 56;
    const mistPos = new Float32Array(mistCount * 3);
    const mistSeed = new Float32Array(mistCount);
    for (let i = 0; i < mistCount; i++) {
      const isLeftFalls = i % 3 === 0;
      mistPos[i * 3] = (isLeftFalls ? -5.8 : 4.6) + (Math.random() - 0.5) * 5.2;
      mistPos[i * 3 + 1] = 1.0 + Math.random() * 3.5;
      mistPos[i * 3 + 2] = -14.0 + (Math.random() - 0.5) * 4.0;
      mistSeed[i] = Math.random() * 50;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    mistGeo.setAttribute('aSeed', new THREE.BufferAttribute(mistSeed, 1));

    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xf6ede2) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        varying float vLife;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          float cycle = fract(uTime * 0.13 + aSeed);
          vLife = cycle;
          vec3 p = position;
          p.y += cycle * 3.2;
          p.x += sin(uTime * 0.45 + aSeed * 4.0) * 0.9;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((160.0 * uPixelRatio) / max(-mv.z, 2.0), 12.0, 85.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLife;
        uniform vec3 uColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float radial = smoothstep(0.5, 0.05, d);
          float fade = sin(vLife * 3.14159265);
          gl_FragColor = vec4(uColor, radial * fade * 0.09);
        }
      `,
    });
    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.scene.add(this.mistPoints);
  }

  private async loadFallingPetals(): Promise<void> {
    const gltf = await this.loader.loadAsync('/models/falling-petals.glb');
    const variants: THREE.Mesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) variants.push(c as THREE.Mesh);
    });
    if (variants.length === 0) return;

    const totalPetals = this.quality === 'ultra' ? 420 : this.quality === 'balanced' ? 270 : 135;
    const perVariant = Math.ceil(totalPetals / variants.length);

    variants.forEach((vMesh, vIdx) => {
      const bakedGeo = vMesh.geometry.clone();
      bakedGeo.applyMatrix4(vMesh.matrixWorld);

      const mat = (vMesh.material as THREE.MeshStandardMaterial).clone();
      mat.side = THREE.DoubleSide;
      mat.roughness = 0.36;
      mat.emissive = mat.color.clone().multiplyScalar(0.18);

      const inst = new THREE.InstancedMesh(bakedGeo, mat, perVariant);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.frustumCulled = false;
      this.scene.add(inst);
      this.petalMeshes.push(inst);

      for (let i = 0; i < perVariant; i++) {
        this.petals.push(this.spawnPetalState(vIdx, true));
      }
    });
  }

  private spawnPetalState(variant: number, randomHeight = false): PetalState {
    // Spawn in foreground & midground air volume (avoiding clipping right into camera lens!)
    const x = (Math.random() - 0.5) * 26;
    const z = Math.random() * 20 - 6; // z in [-6 .. +14], safely in front of cam at z ~ 18..19.5
    const y = randomHeight ? 0.4 + Math.random() * 9.5 : 8.2 + Math.random() * 4.0;
    return {
      x,
      y,
      z,
      vx: 0.32 + Math.random() * 0.4,
      vy: -(0.35 + Math.random() * 0.38),
      vz: 0.18 + Math.random() * 0.32,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      vrx: (Math.random() - 0.5) * 2.1,
      vry: (Math.random() - 0.5) * 2.3,
      vrz: (Math.random() - 0.5) * 1.8,
      scale: 0.75 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      variant,
    };
  }

  private async loadWildlife(): Promise<void> {
    const wildlifeGltf = await this.loader.loadAsync('/models/wildlife.glb');
    wildlifeGltf.scene.updateMatrixWorld(true);

    let bfTemplate: THREE.Object3D | null = null;
    let birdTemplate: THREE.Object3D | null = null;
    wildlifeGltf.scene.children.forEach((ch) => {
      if (ch.name.includes('Butterfly')) bfTemplate = ch;
      if (ch.name.includes('Bird')) birdTemplate = ch;
    });

    if (bfTemplate) {
      const bfCount = this.quality === 'eco' ? 5 : 10;
      for (let i = 0; i < bfCount; i++) {
        const clone = (bfTemplate as THREE.Object3D).clone(true);
        let wingL: THREE.Object3D | null = null;
        let wingR: THREE.Object3D | null = null;
        clone.traverse((n) => {
          if (n.name.includes('Wing_L')) wingL = n;
          if (n.name.includes('Wing_R')) wingR = n;
          if ((n as THREE.Mesh).isMesh) {
            const mat = ((n as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
            mat.side = THREE.DoubleSide;
            mat.emissive = new THREE.Color(0x4a2408);
            (n as THREE.Mesh).material = mat;
          }
        });
        const bfGroup = new THREE.Group();
        bfGroup.add(clone);
        bfGroup.scale.setScalar(1.3);
        this.scene.add(bfGroup);

        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (2.5 + (i % 4) * 1.8);
        const z = 4.0 + (i % 5) * 1.9;
        const y = 1.1 + (i % 3) * 0.55;

        this.butterflies.push({
          root: bfGroup,
          wingL,
          wingR,
          anchor: new THREE.Vector3(x, y, z),
          radius: 1.0 + (i % 3) * 0.45,
          speed: 0.52 + (i % 4) * 0.12,
          phase: i * 1.7,
          flapSpeed: 13.5 + (i % 5) * 1.6,
        });
      }
    }

    if (birdTemplate) {
      const birdCount = 7;
      for (let i = 0; i < birdCount; i++) {
        const bClone = (birdTemplate as THREE.Object3D).clone(true);
        const birdGroup = new THREE.Group();
        birdGroup.add(bClone);
        birdGroup.scale.setScalar(1.1 + (i % 3) * 0.18);
        this.scene.add(birdGroup);
        this.birds.push({
          mesh: birdGroup,
          center: new THREE.Vector3(-2 + (i - 3) * 3.0, 11.5 + (i % 3) * 1.8, -28 - i * 2.2),
          radiusX: 14 + (i % 3) * 3.5,
          radiusZ: 7 + (i % 3) * 2.5,
          speed: 0.13 + (i % 3) * 0.02,
          phase: i * 0.55,
        });
      }
    }
  }

  /** Switch live background world to any of the 6 photorealistic Blender Cycles sceneries! */
  public async transitionToScenery(sceneryId: string, duration = 1.45): Promise<void> {
    const nextScenery = SCENERY_BY_ID[sceneryId];
    if (!nextScenery) return;

    const tex = await this.loadSceneryTexture(nextScenery);
    if (this.isDisposed || !this.cinemaMat) return;

    const isSame = this.activeScenery.id === nextScenery.id;
    this.activeScenery = nextScenery;
    this.callbacks.onSceneryChange?.(nextScenery);

    if (!isSame) {
      this.crossfadeTween?.kill();

      // Snap current blended frame as new base if mid-transition
      if (this.cinemaMat.uniforms.uMix.value > 0.5) {
        this.cinemaMat.uniforms.tCurrent.value = this.cinemaMat.uniforms.tNext.value;
        this.cinemaMat.uniforms.uWfZoneA1.value.copy(this.cinemaMat.uniforms.uWfZoneB1.value);
        this.cinemaMat.uniforms.uWfZoneA2.value.copy(this.cinemaMat.uniforms.uWfZoneB2.value);
        this.cinemaMat.uniforms.uWaterMaxVA.value = this.cinemaMat.uniforms.uWaterMaxVB.value;
      }

      const zb1 = nextScenery.waterfallZones[0] || [0, 0, 0, 0];
      const zb2 = nextScenery.waterfallZones[1] || [0, 0, 0, 0];
      this.cinemaMat.uniforms.tNext.value = tex;
      this.cinemaMat.uniforms.uWfZoneB1.value.set(...zb1);
      this.cinemaMat.uniforms.uWfZoneB2.value.set(...zb2);
      this.cinemaMat.uniforms.uWaterMaxVB.value = nextScenery.waterLineMaxV;
      this.cinemaMat.uniforms.uMix.value = 0.0;
      this.cinemaMat.uniforms.uIsTwinValley.value = nextScenery.id === 'twin-waterfalls' ? 1.0 : 0.0;

      this.crossfadeTween = gsap.to(this.cinemaMat.uniforms.uMix, {
        value: 1.0,
        duration,
        ease: 'power2.inOut',
        onComplete: () => {
          this.cinemaMat.uniforms.tCurrent.value = tex;
          this.cinemaMat.uniforms.uWfZoneA1.value.set(...zb1);
          this.cinemaMat.uniforms.uWfZoneA2.value.set(...zb2);
          this.cinemaMat.uniforms.uWaterMaxVA.value = nextScenery.waterLineMaxV;
          this.cinemaMat.uniforms.uMix.value = 0.0;
        },
      });
    }

    // Smoothly transition 3D foreground camera & atmosphere
    gsap.to(this.baseCamPos, {
      x: nextScenery.camPos[0],
      y: nextScenery.camPos[1],
      z: nextScenery.camPos[2],
      duration: duration * 1.15,
      ease: 'power3.inOut',
    });
    gsap.to(this.baseCamTarget, {
      x: nextScenery.camTarget[0],
      y: nextScenery.camTarget[1],
      z: nextScenery.camTarget[2],
      duration: duration * 1.15,
      ease: 'power3.inOut',
    });

    this.petalIntensity = nextScenery.petalIntensity;

    if (this.manualTwilightOverride === null) {
      const proxy = { t: this.twilightMix };
      gsap.to(proxy, {
        t: nextScenery.defaultTwilight,
        duration: duration,
        ease: 'sine.inOut',
        onUpdate: () => this.applyAtmosphere(proxy.t),
      });
    }
  }

  public getActiveScenery(): SceneryDefinition {
    return this.activeScenery;
  }

  public setManualTwilight(value: number | null): void {
    this.manualTwilightOverride = value;
    if (value !== null) {
      this.applyAtmosphere(value);
    }
  }

  public getTwilight(): number {
    return this.twilightMix;
  }

  public setPetalCadence(intensity: number): void {
    this.petalIntensity = intensity;
  }

  public triggerPetalGust(): void {
    this.gustBoost = 2.5;
    for (let i = 0; i < this.petals.length; i++) {
      if (Math.random() < 0.65) {
        this.petals[i].vy += 1.3 + Math.random() * 1.6;
        this.petals[i].vx += (Math.random() - 0.25) * 2.2;
        this.petals[i].vz += (Math.random() - 0.5) * 1.8;
      }
    }
  }

  private applyAtmosphere(t: number): void {
    this.twilightMix = Math.max(0, Math.min(1, t));
    this.callbacks.onTwilightChange?.(this.twilightMix);

    if (this.cinemaMat) {
      this.cinemaMat.uniforms.uTwilight.value = this.twilightMix;
    }
    if (this.fireflyMat) {
      this.fireflyMat.uniforms.uTwilight.value = this.twilightMix;
    }
    if (!this.sunLight || !this.hemiLight) return;

    const cGold = new THREE.Color(0xffb56b);
    const cNight = new THREE.Color(0x5b78b8);
    this.sunLight.color.copy(cGold.lerp(cNight, this.twilightMix));
    this.sunLight.intensity = THREE.MathUtils.lerp(2.8, 0.75, this.twilightMix);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.05, 0.52, this.twilightMix);

    if (this.mistMat) {
      const mDay = new THREE.Color(0xf6ede2);
      const mNight = new THREE.Color(0x4fc9be);
      this.mistMat.uniforms.uColor.value.copy(mDay.lerp(mNight, this.twilightMix * 0.75));
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
  }

  private onResize = (): void => {
    if (this.isDisposed || !this.renderer || !this.camera) return;
    const aspect = window.innerWidth / window.innerHeight;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (this.cinemaMat) {
      this.cinemaMat.uniforms.uViewportAspect.value = aspect;
    }
    this.applyRendererQuality();
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;

    if (this.camera) {
      this.mouseWorldRay.setFromCamera(this.pointer, this.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.5);
      this.mouseWorldRay.ray.intersectPlane(plane, this.mouseWindPoint);
    }
  };

  private animate = (): void => {
    if (this.isDisposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (!this.hasAutoDowngraded && elapsed > 4.0) {
      this.frameSampleCount++;
      this.frameSampleAccum += dt;
      if (this.frameSampleCount >= 90) {
        const avgFps = this.frameSampleCount / this.frameSampleAccum;
        if (avgFps < 28 && this.quality !== 'eco') {
          this.hasAutoDowngraded = true;
          this.setQualityTier(this.quality === 'ultra' ? 'balanced' : 'eco');
        }
        this.frameSampleCount = 0;
        this.frameSampleAccum = 0;
      }
    }

    this.gustBoost = THREE.MathUtils.lerp(this.gustBoost, 0, dt * 1.2);
    const windStrength = 1.0 + this.gustBoost * 0.85;

    this.smoothPointer.lerp(this.pointer, Math.min(1, dt * 3.2));

    if (this.cinemaMat) {
      this.cinemaMat.uniforms.uTime.value = elapsed;
      this.cinemaMat.uniforms.uParallax.value.copy(this.smoothPointer);
    }
    if (this.fireflyMat) this.fireflyMat.uniforms.uTime.value = elapsed;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = elapsed;

    // Update 3D Falling Flower Petals
    if (this.petalMeshes.length > 0) {
      const variantCounts = this.petalMeshes.map(() => 0);
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        const vIdx = p.variant;
        const instMesh = this.petalMeshes[vIdx];
        const localIdx = variantCounts[vIdx]++;
        if (!instMesh || localIdx >= instMesh.count) continue;

        const flutterX = Math.sin(elapsed * 1.85 + p.phase) * 0.72;
        const flutterZ = Math.cos(elapsed * 1.45 + p.phase * 1.3) * 0.58;
        const lift = Math.sin(elapsed * 2.5 + p.phase * 2.0) * 0.15;

        p.vx = THREE.MathUtils.lerp(p.vx, (0.42 + flutterX) * this.petalIntensity * windStrength, dt * 1.5);
        p.vz = THREE.MathUtils.lerp(p.vz, (0.22 + flutterZ) * this.petalIntensity * windStrength, dt * 1.5);
        p.vy = THREE.MathUtils.lerp(p.vy, -0.48 + lift, dt * 1.4);

        // Cursor vortex swirl
        const dx = p.x - this.mouseWindPoint.x;
        const dz = p.z - this.mouseWindPoint.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 16.0 && distSq > 0.01) {
          const push = (1.0 - distSq / 16.0) * 3.6 * dt;
          const invD = 1.0 / Math.sqrt(distSq);
          p.vx += (dx * invD - dz * invD * 0.6) * push;
          p.vz += (dz * invD + dx * invD * 0.6) * push;
          p.vy += push * 0.85;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        // Keep petals gracefully clear of camera near-plane so none ever fill the lens
        const camDx = p.x - this.renderCamPos.x;
        const camDz = p.z - this.renderCamPos.z;
        if (camDx * camDx + camDz * camDz < 9.0) {
          p.z -= 3.5 * dt;
        }

        p.rx += p.vrx * dt * windStrength;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt * windStrength;

        if (p.y < -0.5 || p.x > 18 || p.x < -18 || p.z > 15 || p.z < -12) {
          Object.assign(p, this.spawnPetalState(vIdx, false));
        }

        this.petalDummy.position.set(p.x, p.y, p.z);
        this.petalDummy.rotation.set(p.rx, p.ry, p.rz);
        this.petalDummy.scale.setScalar(p.scale);
        this.petalDummy.updateMatrix();
        instMesh.setMatrixAt(localIdx, this.petalDummy.matrix);
      }
      for (const pm of this.petalMeshes) {
        pm.instanceMatrix.needsUpdate = true;
      }
    }

    // Animate 3D Swallowtail Butterflies
    for (const bf of this.butterflies) {
      const t = elapsed * bf.speed + bf.phase;
      const nx = bf.anchor.x + Math.sin(t) * bf.radius;
      const nz = bf.anchor.z + Math.sin(t * 2.0) * bf.radius * 0.65;
      const ny = bf.anchor.y + Math.sin(t * 3.1) * 0.25;

      const dx = nx - bf.root.position.x;
      const dz = nz - bf.root.position.z;
      bf.root.position.set(nx, ny, nz);
      if (dx * dx + dz * dz > 0.00001) {
        bf.root.rotation.y = Math.atan2(dx, dz);
      }
      const flap = Math.sin(elapsed * bf.flapSpeed + bf.phase) * 0.92;
      if (bf.wingL) bf.wingL.rotation.z = flap;
      if (bf.wingR) bf.wingR.rotation.z = -flap;
    }

    // Animate Soaring Valley Birds
    for (const bd of this.birds) {
      const ang = elapsed * bd.speed + bd.phase;
      const bx = bd.center.x + Math.cos(ang) * bd.radiusX;
      const bz = bd.center.z + Math.sin(ang) * bd.radiusZ;
      const by = bd.center.y + Math.sin(ang * 2.0) * 0.9;
      const tx = -Math.sin(ang) * bd.radiusX;
      const tz = Math.cos(ang) * bd.radiusZ;
      bd.mesh.position.set(bx, by, bz);
      bd.mesh.rotation.set(0, Math.atan2(tx, tz), Math.sin(ang) * 0.22);
    }

    // Smooth camera parallax
    const desiredPos = new THREE.Vector3(
      this.baseCamPos.x + this.smoothPointer.x * 0.55,
      this.baseCamPos.y + this.smoothPointer.y * 0.32,
      this.baseCamPos.z
    );
    const desiredTarget = new THREE.Vector3(
      this.baseCamTarget.x + this.smoothPointer.x * 0.95,
      this.baseCamTarget.y + this.smoothPointer.y * 0.55,
      this.baseCamTarget.z
    );
    this.renderCamPos.lerp(desiredPos, Math.min(1, dt * 4.2));
    this.renderCamTarget.lerp(desiredTarget, Math.min(1, dt * 4.2));
    this.camera.position.copy(this.renderCamPos);
    this.camera.lookAt(this.renderCamTarget);

    // Two-pass composite: 1) Photorealistic Living Cinema Backdrop -> 2) 3D Foreground Petals, Butterflies, Mist & Fireflies!
    this.renderer.clear();
    if (this.cinemaMat) {
      this.renderer.render(this.bgScene, this.bgCamera);
    }
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.renderer?.dispose();
  }
}
