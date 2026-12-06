import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import gsap from 'gsap';
import { REALM_STOPS, type CameraStop } from '../../data/everglowData';

export type QualityTier = 'ultra' | 'balanced' | 'eco';

export interface EverglowCallbacks {
  onProgress?: (pct: number, label: string) => void;
  onReady?: () => void;
  onFallback?: (reason: string) => void;
  onTwilightChange?: (val: number) => void;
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
 * Exact mathematical mirror of our Blender sculpted valley height & river curve,
 * mapped to Three.js Y-up coordinates:
 *   x_bl = x_three
 *   y_bl = -z_three
 *   z_bl = y_three
 */
function riverCenterXFromBlY(yBl: number): number {
  const t = Math.max(0, Math.min(1, (yBl + 30.0) / 56.0));
  return -2.2 + 8.8 * Math.pow(t, 1.45) + 2.4 * Math.sin(yBl * 0.085);
}

function approxValleyY(xThree: number, zThree: number): number {
  const x = xThree;
  const y = -zThree;
  const rx = riverCenterXFromBlY(y);
  const distRiver = Math.abs(x - rx);
  const slopeY = Math.max(0, (y + 35.0) * 0.032);

  const promX = Math.max(0, Math.min(1, (x + 1.5) / 11.0));
  const promY = Math.max(0, Math.min(1, (y - 22.5) / 8.5));
  const promMask = Math.pow(promX, 1.4) * Math.pow(promY, 1.8) * (3.0 - 2.0 * promY);
  const cliffRise = 10.6 * promMask;

  const westHill = 12.5 * Math.pow(Math.max(0, (-x - 9.5) / 26.0), 1.75) * (1.0 + 0.25 * Math.sin(y * 0.06));
  const eastHill = 14.0 * Math.pow(Math.max(0, (x - 13.5) / 25.0), 1.75);

  const poolCx = riverCenterXFromBlY(22.0);
  const distPool = Math.hypot((x - poolCx) / 6.2, (y - 21.8) / 5.2);
  const poolCarve = 2.0 * Math.exp(-Math.pow(distPool, 2.2));

  const inRiverY = 1.0 - Math.max(0, Math.min(1, (y - 23.5) / 3.5));
  const riverW = 3.2 + 0.55 * Math.sin(y * 0.14);
  const channelCarve = 1.65 * Math.exp(-Math.pow(distRiver / riverW, 2.4)) * inRiverY;

  const gentleRoll = 0.45 * Math.sin(x * 0.09 + 1.1) * Math.cos(y * 0.08 - 0.6);
  return slopeY + cliffRise + westHill + eastHill - channelCarve - poolCarve + gentleRoll;
}

export class EverglowWorld {
  private container: HTMLElement;
  private callbacks: EverglowCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private loader!: GLTFLoader;
  private texLoader = new THREE.TextureLoader();

  private quality: QualityTier = 'balanced';
  private isDisposed = false;
  private rafId = 0;
  private clock = new THREE.Clock();

  // Camera & Interaction State
  private baseCamPos = new THREE.Vector3(...REALM_STOPS.hero.position);
  private baseCamTarget = new THREE.Vector3(...REALM_STOPS.hero.target);
  private renderCamPos = new THREE.Vector3(...REALM_STOPS.hero.position);
  private renderCamTarget = new THREE.Vector3(...REALM_STOPS.hero.target);
  private pointer = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private mouseWorldRay = new THREE.Raycaster();
  private mouseWindPoint = new THREE.Vector3(0, -999, 0);
  private gustBoost = 0;

  // Lighting & Atmosphere
  private twilightMix = 0.08;
  private manualTwilightOverride: number | null = null;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private gorgeLight!: THREE.PointLight;
  private skyMat!: THREE.ShaderMaterial;
  private riverMat!: THREE.ShaderMaterial;
  private waterfallMat!: THREE.ShaderMaterial;
  private godRayGroup = new THREE.Group();
  private godRayMats: THREE.ShaderMaterial[] = [];

  // Wind-animated materials uniform registry
  private windUniforms: Array<{ uTime: { value: number }; uWindStrength: { value: number } }> = [];

  // Falling Petals System
  private petalMeshes: THREE.InstancedMesh[] = [];
  private petals: PetalState[] = [];
  private petalDummy = new THREE.Object3D();
  private petalIntensity = 1.0;

  // Pollen / Bioluminescent Firefly & Waterfall Mist Particles
  private fireflyPoints!: THREE.Points;
  private fireflyMat!: THREE.ShaderMaterial;
  private mistPoints!: THREE.Points;
  private mistMat!: THREE.ShaderMaterial;

  // Wildlife Actors
  private butterflies: ButterflyActor[] = [];
  private birds: BirdActor[] = [];

  // Adaptive FPS Monitor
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
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return 'eco';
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
        stencil: false,
      });
      this.applyRendererQuality();
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.container.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0xd99b66, 0.0068);

      this.camera = new THREE.PerspectiveCamera(
        REALM_STOPS.hero.fov,
        window.innerWidth / window.innerHeight,
        0.2,
        1200
      );
      this.camera.position.copy(this.baseCamPos);
      this.camera.lookAt(this.baseCamTarget);

      this.loader = new GLTFLoader();
      this.loader.setMeshoptDecoder(MeshoptDecoder);

      this.setupSkyAndLighting();
      this.setupVolumetricGodRays();
      this.setupAtmosphericParticles();
      this.bindEvents();

      this.callbacks.onProgress?.(18, 'Sculpting valley & mountain sanctuary…');
      await this.loadPrimaryEnvironment();

      this.callbacks.onProgress?.(58, 'Awakening falling blossom petals…');
      await this.loadFallingPetals();

      // Start render loop immediately so hero vista is live!
      this.applyAtmosphere(this.twilightMix);
      this.clock.start();
      this.animate();

      this.callbacks.onProgress?.(82, 'Rooting ancient canopy & wildflower meadows…');
      await this.loadSecondaryEcosystem();

      this.callbacks.onProgress?.(100, 'Sanctuary ready');
      this.callbacks.onReady?.();
    } catch (err) {
      console.error('[EVERGLOW WebGL Error]', err);
      this.callbacks.onFallback?.(err instanceof Error ? err.message : 'Failed to initialize 3D experience');
    }
  }

  private applyRendererQuality(): void {
    if (!this.renderer) return;
    const maxDpr = this.quality === 'ultra' ? 1.75 : this.quality === 'balanced' ? 1.35 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality !== 'eco';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  public setQualityTier(tier: QualityTier): void {
    this.quality = tier;
    this.applyRendererQuality();
    if (this.sunLight) {
      this.sunLight.castShadow = tier !== 'eco';
    }
    // Scale visible falling petal count dynamically
    const ratio = tier === 'ultra' ? 1.0 : tier === 'balanced' ? 0.65 : 0.35;
    for (const pm of this.petalMeshes) {
      pm.count = Math.max(25, Math.floor(pm.instanceMatrix.count * ratio));
    }
  }

  public getQualityTier(): QualityTier {
    return this.quality;
  }

  private setupSkyAndLighting(): void {
    // Custom Sunset -> Twilight Sky Dome with Solar Halo, Sunset Clouds & Emerging Stars
    const skyGeo = new THREE.SphereGeometry(520, 40, 28);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uTwilight: { value: this.twilightMix },
        uSunDir: { value: new THREE.Vector3(-0.18, 0.22, -0.96).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldDir;
        uniform float uTime;
        uniform float uTwilight;
        uniform vec3 uSunDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2d(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          float elev = max(dir.y, 0.0);

          // Golden Hour palette
          vec3 goldHorizon = vec3(1.00, 0.56, 0.24);
          vec3 goldMid     = vec3(0.86, 0.48, 0.44);
          vec3 goldZenith  = vec3(0.16, 0.24, 0.42);

          // Deep Twilight palette
          vec3 duskHorizon = vec3(0.38, 0.20, 0.34);
          vec3 duskMid     = vec3(0.11, 0.13, 0.28);
          vec3 duskZenith  = vec3(0.02, 0.04, 0.10);

          vec3 cHorizon = mix(goldHorizon, duskHorizon, uTwilight);
          vec3 cMid     = mix(goldMid, duskMid, uTwilight);
          vec3 cZenith  = mix(goldZenith, duskZenith, uTwilight);

          vec3 sky = mix(cHorizon, cMid, smoothstep(0.0, 0.26, elev));
          sky = mix(sky, cZenith, smoothstep(0.22, 0.78, elev));

          // Mie solar scatter & warm sun disc
          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          vec3 sunGlowCol = mix(vec3(1.0, 0.72, 0.36), vec3(0.92, 0.36, 0.32), uTwilight);
          sky += sunGlowCol * pow(sunAmt, 6.0) * (0.62 * (1.0 - uTwilight * 0.65));
          sky += vec3(1.0, 0.92, 0.76) * smoothstep(0.9982, 0.9997, sunAmt) * (1.4 * (1.0 - uTwilight * 0.85));

          // Wispy high-altitude sunset cirrus clouds
          if (dir.y > 0.02) {
            vec2 uvCloud = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.006, -uTime * 0.004);
            float cl = noise2d(uvCloud * 2.2) * 0.65 + noise2d(uvCloud * 5.1) * 0.35;
            float cloudMask = smoothstep(0.52, 0.86, cl) * smoothstep(0.02, 0.22, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
            vec3 cloudCol = mix(vec3(1.0, 0.68, 0.42), vec3(0.32, 0.24, 0.42), uTwilight);
            sky = mix(sky, cloudCol, cloudMask * 0.42);
          }

          // Emerging twilight starfield
          if (uTwilight > 0.32 && dir.y > 0.08) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.35) * 210.0);
            float st = hash(starUv);
            if (st > 0.9965) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.8 + st * 90.0);
              float vis = smoothstep(0.32, 0.88, uTwilight) * smoothstep(0.08, 0.38, dir.y);
              sky += vec3(0.88, 0.93, 1.0) * twinkle * vis * 0.85;
            }
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(skyMesh);

    // Hemisphere ambient fill
    this.hemiLight = new THREE.HemisphereLight(0xffcf96, 0x1a2e1b, 0.85);
    this.scene.add(this.hemiLight);

    // Golden-Hour Directional Sun casting soft valley shadows
    this.sunLight = new THREE.DirectionalLight(0xffb469, 3.2);
    this.sunLight.position.set(-16, 22, -78);
    this.sunLight.castShadow = this.quality !== 'eco';
    const mapSize = this.quality === 'ultra' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(mapSize, mapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 175;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // Subtle emerald-cyan waterfall plunge pool bounce light
    this.gorgeLight = new THREE.PointLight(0x7be0d6, 1.8, 28, 1.6);
    this.gorgeLight.position.set(5.6, 2.8, -22.5);
    this.scene.add(this.gorgeLight);
  }

  private setupVolumetricGodRays(): void {
    // 5 soft additive atmospheric light-shaft beams slanting from the sunset saddle into the valley
    const rayGeo = new THREE.ConeGeometry(7.5, 58, 20, 1, true);
    rayGeo.translate(0, -29, 0);

    const beamConfigs: Array<{ pos: [number, number, number]; scale: [number, number, number] }> = [
      { pos: [-8, 34, -46], scale: [1.1, 1.15, 1.1] },
      { pos: [-1, 36, -52], scale: [1.35, 1.25, 1.35] },
      { pos: [6, 33, -42], scale: [0.95, 1.05, 0.95] },
      { pos: [-12, 29, -28], scale: [0.85, 0.95, 0.85] },
      { pos: [4, 30, -30], scale: [1.0, 1.0, 1.0] },
    ];

    beamConfigs.forEach((cfg, idx) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.065 },
          uColor: { value: new THREE.Color(0xffb96e) },
          uPhase: { value: idx * 1.3 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uColor;
          uniform float uPhase;

          void main() {
            vec3 viewDir = normalize(vViewPos);
            float fresnel = pow(abs(dot(vNormalView, viewDir)), 2.2);
            float vFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
            float shimmer = 0.82 + 0.18 * sin(uTime * 0.45 + uPhase + vUv.x * 6.2831);
            float alpha = fresnel * vFade * uOpacity * shimmer;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      });
      const beam = new THREE.Mesh(rayGeo, mat);
      beam.position.set(...cfg.pos);
      beam.scale.set(...cfg.scale);
      beam.rotation.set(0.42, 0.12, -0.28);
      this.godRayGroup.add(beam);
      this.godRayMats.push(mat);
    });

    this.scene.add(this.godRayGroup);
  }

  private setupAtmosphericParticles(): void {
    // 1. Floating Golden Pollen / Bioluminescent Twilight Fireflies
    const count = this.quality === 'ultra' ? 220 : this.quality === 'balanced' ? 140 : 75;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 34;
      const z = Math.random() * 44 - 24;
      const y = approxValleyY(x, z) + 0.4 + Math.random() * 4.5;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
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
          p.x += sin(uTime * 0.45 + aSeed) * 0.65;
          p.y += sin(uTime * 0.62 + aSeed * 1.7) * 0.45;
          p.z += cos(uTime * 0.38 + aSeed * 1.3) * 0.65;
          vPulse = 0.5 + 0.5 * sin(uTime * 2.1 + aSeed * 3.1);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((24.0 * uPixelRatio) / max(-mv.z, 1.5), 2.0, 9.0);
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
          // Warm sunlit pollen by day -> glowing emerald-gold fireflies at twilight!
          vec3 dayCol = vec3(1.0, 0.84, 0.52);
          vec3 nightCol = vec3(0.68, 1.0, 0.52);
          vec3 col = mix(dayCol, nightCol, smoothstep(0.35, 0.85, uTwilight));
          float boost = mix(0.45, 0.95, uTwilight);
          gl_FragColor = vec4(col, soft * vPulse * boost);
        }
      `,
    });

    this.fireflyPoints = new THREE.Points(geo, this.fireflyMat);
    this.scene.add(this.fireflyPoints);

    // 2. Waterfall Plunge Pool Rising Mist Plume (centered at waterfall base x=5.8, z=-22.8)
    const mistCount = this.quality === 'eco' ? 36 : 72;
    const mistPos = new Float32Array(mistCount * 3);
    const mistSeed = new Float32Array(mistCount);
    for (let i = 0; i < mistCount; i++) {
      mistPos[i * 3] = 5.8 + (Math.random() - 0.5) * 6.5;
      mistPos[i * 3 + 1] = 0.4 + Math.random() * 4.2;
      mistPos[i * 3 + 2] = -22.8 + (Math.random() - 0.5) * 4.5;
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
        uColor: { value: new THREE.Color(0xf6ebe0) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        varying float vLife;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          float cycle = fract(uTime * 0.14 + aSeed);
          vLife = cycle;
          vec3 p = position;
          p.y += cycle * 3.4;
          p.x += sin(uTime * 0.5 + aSeed * 4.0) * 0.85;
          p.z += cycle * 1.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((190.0 * uPixelRatio) / max(-mv.z, 2.0), 14.0, 95.0);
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
          gl_FragColor = vec4(uColor, radial * fade * 0.14);
        }
      `,
    });
    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.scene.add(this.mistPoints);
  }

  private async loadPrimaryEnvironment(): Promise<void> {
    const [valleyGltf, meadowTex, soilTex, cliffTex, cliffNor] = await Promise.all([
      this.loader.loadAsync('/models/everglow-valley.glb'),
      this.texLoader.loadAsync('/textures/meadow-albedo.jpg'),
      this.texLoader.loadAsync('/textures/forest-soil.jpg'),
      this.texLoader.loadAsync('/textures/cliff-albedo.jpg'),
      this.texLoader.loadAsync('/textures/cliff-normal.jpg'),
    ]);

    for (const t of [meadowTex, soilTex, cliffTex]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
    }
    cliffNor.wrapS = THREE.RepeatWrapping;
    cliffNor.wrapT = THREE.RepeatWrapping;

    // Multi-layered PBR Valley Shader blending Poly Haven Meadow Turf, Damp Soil & Sandstone Cliff by slope + noise!
    const valleyPbrMat = new THREE.MeshStandardMaterial({
      map: meadowTex,
      roughness: 0.86,
      metalness: 0.02,
    });
    valleyPbrMat.onBeforeCompile = (shader) => {
      shader.uniforms.tSoil = { value: soilTex };
      shader.uniforms.tCliff = { value: cliffTex };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWPos;
           varying vec3 vWNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vWNorm = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D tSoil;
           uniform sampler2D tCliff;
           varying vec3 vWPos;
           varying vec3 vWNorm;`
        )
        .replace(
          '#include <map_fragment>',
          `
          vec2 uvMeadow = vWPos.xz * 0.28;
          vec2 uvRock = (vWPos.xy + vWPos.zy) * 0.19;
          vec4 grassSample = texture2D(map, uvMeadow) * vec4(0.46, 0.78, 0.36, 1.0);
          vec4 soilSample  = texture2D(tSoil, uvMeadow * 0.85) * vec4(0.62, 0.54, 0.44, 1.0);
          vec4 cliffSample = texture2D(tCliff, uvRock) * vec4(0.88, 0.78, 0.68, 1.0);

          float patchMix = smoothstep(-0.35, 0.45, sin(vWPos.x * 0.19) * cos(vWPos.z * 0.17));
          vec4 groundCol = mix(soilSample, grassSample, patchMix);
          float cliffFactor = 1.0 - smoothstep(0.66, 0.86, clamp(vWNorm.y, 0.0, 1.0));
          diffuseColor *= mix(groundCol, cliffSample, cliffFactor);
          `
        );
    };

    const mtnMat = new THREE.MeshStandardMaterial({
      map: cliffTex,
      normalMap: cliffNor,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: new THREE.Color(0x525a4e),
      roughness: 0.9,
      metalness: 0.02,
    });
    cliffTex.repeat.set(12, 12);
    cliffNor.repeat.set(12, 12);

    // Custom Animated Flowing River Shader
    this.riverMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.18, 0.22, -0.96).normalize() },
        uSkyHorizon: { value: new THREE.Color(0xf59d56) },
        uDeepColor: { value: new THREE.Color(0x0c332e) },
        uShallowColor: { value: new THREE.Color(0x1f6b63) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSkyHorizon;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;

        float wave(vec2 p) {
          float w1 = sin(p.x * 2.3 + p.y * 1.4 + uTime * 1.8);
          float w2 = cos(p.x * 4.1 - p.y * 2.9 + uTime * 2.4) * 0.5;
          float w3 = sin(p.x * 8.5 + p.y * 6.2 + uTime * 3.1) * 0.25;
          return (w1 + w2 + w3) * 0.04;
        }

        void main() {
          vec2 flowUv = vWorldPos.xz + vec2(0.0, -uTime * 0.85);
          float eps = 0.08;
          float h0 = wave(flowUv);
          float hx = wave(flowUv + vec2(eps, 0.0));
          float hz = wave(flowUv + vec2(0.0, eps));
          vec3 norm = normalize(vec3(h0 - hx, 0.22, h0 - hz));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, norm), 0.0), 3.6);

          vec3 waterBase = mix(uDeepColor, uShallowColor, 0.45 + 0.35 * sin(vWorldPos.z * 0.15));
          vec3 reflDir = reflect(-viewDir, norm);
          float sunSpec = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), 72.0);

          vec3 col = mix(waterBase, uSkyHorizon * 0.88, clamp(fresnel * 0.82, 0.08, 0.85));
          col += uSkyHorizon * sunSpec * 1.45;

          gl_FragColor = vec4(col, 0.92);
        }
      `,
    });

    // Custom Animated Cascading Waterfall Shader
    this.waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(0xf5f9fc) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uTint;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
        }

        void main() {
          float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          vec2 flow = vec2(vUv.x * 14.0, vUv.y * 3.5 - uTime * 2.35);
          float s1 = vnoise(flow);
          float s2 = vnoise(flow * 2.4 + vec2(3.1, -uTime * 1.2));
          float foam = smoothstep(0.22, 0.82, s1 * 0.65 + s2 * 0.45);
          float alpha = edge * (0.38 + foam * 0.58);
          vec3 col = uTint * (0.78 + foam * 0.28);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    valleyGltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.name.includes('Valley_Terrain')) {
          mesh.material = valleyPbrMat;
          mesh.receiveShadow = true;
        } else if (mesh.name.includes('Distant_Mountains')) {
          mesh.material = mtnMat;
        } else if (mesh.name.includes('River_Stream')) {
          mesh.material = this.riverMat;
        } else if (mesh.name.includes('Waterfall_Cascade')) {
          mesh.material = this.waterfallMat;
        }
      }
    });

    this.scene.add(valleyGltf.scene);
  }

  private injectWindSway(mat: THREE.Material, swayAmp = 0.08, heightScale = 1.0): THREE.Material {
    const cloned = mat.clone();
    const uTime = { value: 0 };
    const uWindStrength = { value: 1.0 };
    this.windUniforms.push({ uTime, uWindStrength });

    cloned.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWindStrength = uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWindStrength;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             vec4 instW = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #else
             vec4 instW = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #endif
           float hFactor = clamp(transformed.y / ${heightScale.toFixed(2)}, 0.0, 1.5);
           float gust = sin(uTime * 1.45 + instW.x * 0.24 + instW.z * 0.19)
                      + 0.45 * cos(uTime * 2.6 - instW.z * 0.33);
           transformed.x += gust * hFactor * hFactor * ${swayAmp.toFixed(4)} * uWindStrength;
           transformed.z += gust * hFactor * hFactor * ${(swayAmp * 0.55).toFixed(4)} * uWindStrength;`
        );
    };
    return cloned;
  }

  private async loadFallingPetals(): Promise<void> {
    const gltf = await this.loader.loadAsync('/models/falling-petals.glb');
    const variants: THREE.Mesh[] = [];
    gltf.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) variants.push(c as THREE.Mesh);
    });
    if (variants.length === 0) return;

    const totalPetals = this.quality === 'ultra' ? 660 : this.quality === 'balanced' ? 420 : 210;
    const perVariant = Math.ceil(totalPetals / variants.length);

    variants.forEach((vMesh, vIdx) => {
      vMesh.updateWorldMatrix(true, false);
      const bakedGeo = vMesh.geometry.clone();
      bakedGeo.applyMatrix4(vMesh.matrixWorld);

      const mat = (vMesh.material as THREE.MeshStandardMaterial).clone();
      mat.side = THREE.DoubleSide;
      mat.roughness = 0.38;
      mat.emissive = mat.color.clone().multiplyScalar(0.14);

      const inst = new THREE.InstancedMesh(bakedGeo, mat, perVariant);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.frustumCulled = false;
      this.scene.add(inst);
      this.petalMeshes.push(inst);

      for (let i = 0; i < perVariant; i++) {
        const p = this.spawnPetalState(vIdx, true);
        this.petals.push(p);
      }
    });
  }

  private spawnPetalState(variant: number, randomHeight = false): PetalState {
    const x = (Math.random() - 0.5) * 34;
    const z = Math.random() * 48 - 22;
    const groundY = approxValleyY(x, z);
    const y = randomHeight ? groundY + 0.5 + Math.random() * 11.5 : groundY + 8.5 + Math.random() * 5.0;
    return {
      x,
      y,
      z,
      vx: 0.35 + Math.random() * 0.45,
      vy: -(0.38 + Math.random() * 0.42),
      vz: 0.25 + Math.random() * 0.4,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      vrx: (Math.random() - 0.5) * 2.2,
      vry: (Math.random() - 0.5) * 2.4,
      vrz: (Math.random() - 0.5) * 1.9,
      scale: 0.85 + Math.random() * 0.95,
      phase: Math.random() * Math.PI * 2,
      variant,
    };
  }

  private async loadSecondaryEcosystem(): Promise<void> {
    const [treeGltf, blossomGltf, floraGltf, rocksGltf, wildlifeGltf] = await Promise.all([
      this.loader.loadAsync('/models/forest-tree.glb'),
      this.loader.loadAsync('/models/hero-blossoms.glb'),
      this.loader.loadAsync('/models/meadow-flora.glb'),
      this.loader.loadAsync('/models/rocks-cliffs.glb'),
      this.loader.loadAsync('/models/wildlife.glb'),
    ]);

    const dummy = new THREE.Object3D();

    // 1. Instanced Forest Canopy Trees (Flanking East & West Ridges + Waterfall Crest)
    const treeParts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
    treeGltf.scene.updateMatrixWorld(true);
    treeGltf.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = c as THREE.Mesh;
        const bakedGeo = m.geometry.clone();
        bakedGeo.applyMatrix4(m.matrixWorld);
        const isCanopy = m.material && (m.material as THREE.Material).name.includes('Canopy');
        const mat = isCanopy ? this.injectWindSway(m.material as THREE.Material, 0.14, 6.0) : (m.material as THREE.Material);
        if (isCanopy) (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
        treeParts.push({ geo: bakedGeo, mat });
      }
    });

    const treeCoords: Array<[number, number, number]> = [
      [-13.5, 21.0, 1.05], [-16.5, 10.0, 1.2], [-11.8, 1.5, 0.95],
      [-15.2, -8.5, 1.15], [-12.5, -19.0, 1.08], [-19.0, -26.0, 1.25],
      [-22.0, 5.0, 1.3], [-24.5, -14.0, 1.35], [-10.8, -32.0, 1.1],
      [11.5, 20.0, 1.05], [14.8, 10.5, 1.18], [11.8, -0.5, 0.98],
      [16.8, -8.0, 1.22], [14.5, -16.5, 1.12], [3.2, -31.5, 0.95],
      [11.2, -31.0, 1.1], [17.5, -29.5, 1.2], [22.0, 4.0, 1.28],
      [23.0, -12.0, 1.32], [-18.5, 17.5, 1.15], [19.2, 15.0, 1.18],
    ];

    treeParts.forEach((part) => {
      const inst = new THREE.InstancedMesh(part.geo, part.mat, treeCoords.length);
      inst.castShadow = this.quality !== 'eco';
      inst.receiveShadow = true;
      treeCoords.forEach(([tx, tz, sc], idx) => {
        dummy.position.set(tx, approxValleyY(tx, tz) - 0.25, tz);
        dummy.rotation.set(0, idx * 1.9, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });

    // 2. Waterfall Cliffs & Mossy River Boulders (`rocks-cliffs.glb`)
    let cliffMesh: THREE.Mesh | null = null;
    let boulderMesh: THREE.Mesh | null = null;
    rocksGltf.scene.updateMatrixWorld(true);
    rocksGltf.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = c as THREE.Mesh;
        if (m.name.includes('Cliff') || m.name.includes('rock_face')) cliffMesh = m;
        else boulderMesh = m;
      }
    });

    if (cliffMesh) {
      const cm = cliffMesh as THREE.Mesh;
      const cliffGeo = cm.geometry.clone();
      cliffGeo.applyMatrix4(cm.matrixWorld);
      const cliffSpots: Array<[number, number, number, number, [number, number, number]]> = [
        [2.6, 2.2, -26.8, 0.38, [1.45, 2.35, 1.4]],
        [10.2, 2.0, -26.5, -0.45, [1.55, 2.5, 1.45]],
        [5.6, 1.6, -28.4, -0.12, [1.25, 2.15, 1.2]],
        [-0.8, 1.4, -27.8, 0.62, [1.5, 1.85, 1.35]],
        [14.2, 2.6, -25.8, -0.72, [1.75, 2.55, 1.55]],
      ];
      const cInst = new THREE.InstancedMesh(cliffGeo, cm.material, cliffSpots.length);
      cInst.castShadow = this.quality !== 'eco';
      cInst.receiveShadow = true;
      cliffSpots.forEach(([cx, cy, cz, ry, sc], i) => {
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(...sc);
        dummy.updateMatrix();
        cInst.setMatrixAt(i, dummy.matrix);
      });
      cInst.instanceMatrix.needsUpdate = true;
      this.scene.add(cInst);
    }

    if (boulderMesh) {
      const bm = boulderMesh as THREE.Mesh;
      const boulderGeo = bm.geometry.clone();
      boulderGeo.applyMatrix4(bm.matrixWorld);
      const boulderCount = 46;
      const bInst = new THREE.InstancedMesh(boulderGeo, bm.material, boulderCount);
      bInst.castShadow = this.quality !== 'eco';
      bInst.receiveShadow = true;
      for (let i = 0; i < boulderCount; i++) {
        const yBl = -30 + (54 * i) / (boulderCount - 1);
        const z = -yBl;
        const rx = riverCenterXFromBlY(yBl);
        const side = i % 2 === 0 ? -1 : 1;
        const offset = i % 7 === 0 ? (i % 3 - 1) * 0.9 : side * (3.1 + (i % 4) * 0.75);
        const x = rx + offset;
        const y = approxValleyY(x, z) - 0.22;
        dummy.position.set(x, y, z);
        dummy.rotation.set((i % 3) * 0.08, i * 1.37, 0);
        dummy.scale.set(0.8 + (i % 4) * 0.22, 0.6 + (i % 3) * 0.2, 0.8 + ((i + 1) % 4) * 0.2);
        dummy.updateMatrix();
        bInst.setMatrixAt(i, dummy.matrix);
      }
      bInst.instanceMatrix.needsUpdate = true;
      this.scene.add(bInst);
    }

    // 3. Wind-Responsive Wildflowers, Ferns & Multi-Petal Hero Blossoms!
    const floraMult = this.quality === 'ultra' ? 1.0 : this.quality === 'balanced' ? 0.72 : 0.45;

    const floraMeshes: THREE.Mesh[] = [];
    floraGltf.scene.updateMatrixWorld(true);
    floraGltf.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) floraMeshes.push(c as THREE.Mesh);
    });

    floraMeshes.forEach((fm, fIdx) => {
      const bakedFloraGeo = fm.geometry.clone();
      bakedFloraGeo.applyMatrix4(fm.matrixWorld);
      const count = Math.floor(135 * floraMult);
      const swayMat = this.injectWindSway(fm.material as THREE.Material, 0.055, 0.45);
      (swayMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      (swayMat as THREE.MeshStandardMaterial).alphaTest = 0.35;
      const inst = new THREE.InstancedMesh(bakedFloraGeo, swayMat, count);
      for (let i = 0; i < count; i++) {
        const seed = i * 17.31 + fIdx * 91.7;
        const yBl = -28 + ((seed * 13.7) % 47);
        const z = -yBl;
        const rx = riverCenterXFromBlY(yBl);
        const side = (i + fIdx) % 2 === 0 ? -1 : 1;
        const x = rx + side * (3.9 + ((seed * 7.3) % 9.8));
        if (x > 2.0 && yBl > 21.0) {
          dummy.scale.setScalar(0.001);
        } else {
          dummy.position.set(x, approxValleyY(x, z) - 0.03, z);
          dummy.rotation.set(0, seed, 0);
          dummy.scale.setScalar(1.0 + (i % 5) * 0.16);
        }
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });

    // Hero Blossoms (Multi-material groups -> instance each primitive cleanly in sync)
    blossomGltf.scene.updateMatrixWorld(true);
    const blossomGroups: THREE.Object3D[] = [...blossomGltf.scene.children];
    blossomGroups.forEach((bRoot, bIdx) => {
      const count = Math.floor(52 * floraMult);
      const transforms: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const seed = i * 23.1 + bIdx * 57.4;
        const yBl = -25 + ((seed * 11.3) % 38);
        const z = -yBl;
        const rx = riverCenterXFromBlY(yBl);
        const side = (i + bIdx) % 2 === 0 ? -1 : 1;
        const x = rx + side * (4.1 + ((seed * 5.9) % 7.5));
        dummy.position.set(x, approxValleyY(x, z) - 0.02, z);
        dummy.rotation.set(((i % 3) - 1) * 0.07, seed, 0);
        dummy.scale.setScalar(0.82 + (i % 4) * 0.14);
        dummy.updateMatrix();
        transforms.push(dummy.matrix.clone());
      }

      bRoot.traverse((part) => {
        if ((part as THREE.Mesh).isMesh) {
          const pm = part as THREE.Mesh;
          const bakedBlossomGeo = pm.geometry.clone();
          bakedBlossomGeo.applyMatrix4(pm.matrixWorld);
          const swayMat = this.injectWindSway(pm.material as THREE.Material, 0.075, 0.55);
          (swayMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
          const inst = new THREE.InstancedMesh(bakedBlossomGeo, swayMat, count);
          transforms.forEach((mtx, idx) => inst.setMatrixAt(idx, mtx));
          inst.instanceMatrix.needsUpdate = true;
          this.scene.add(inst);
        }
      });
    });

    // 4. Live Articulated Butterflies & Soaring Valley Birds (`wildlife.glb`)
    let bfTemplate: THREE.Object3D | null = null;
    let birdTemplate: THREE.Object3D | null = null;
    wildlifeGltf.scene.children.forEach((ch) => {
      if (ch.name.includes('Butterfly')) bfTemplate = ch;
      if (ch.name.includes('Bird')) birdTemplate = ch;
    });

    if (bfTemplate) {
      const bfCount = this.quality === 'eco' ? 7 : 15;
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
            mat.emissive = new THREE.Color(0x442005);
            (n as THREE.Mesh).material = mat;
          }
        });
        const yBl = -21 + (i * 2.1);
        const z = -yBl;
        const side = i % 2 === 0 ? -1 : 1;
        const x = riverCenterXFromBlY(yBl) + side * (4.8 + (i % 4) * 1.4);
        const y = approxValleyY(x, z) + 0.85 + (i % 3) * 0.35;
        const bfGroup = new THREE.Group();
        bfGroup.add(clone);
        bfGroup.scale.setScalar(1.45);
        this.scene.add(bfGroup);

        this.butterflies.push({
          root: bfGroup,
          wingL,
          wingR,
          anchor: new THREE.Vector3(x, y, z),
          radius: 1.1 + (i % 3) * 0.55,
          speed: 0.55 + (i % 4) * 0.14,
          phase: i * 1.7,
          flapSpeed: 13.5 + (i % 5) * 1.8,
        });
      }
    }

    if (birdTemplate) {
      const birdCount = 9;
      for (let i = 0; i < birdCount; i++) {
        const bClone = (birdTemplate as THREE.Object3D).clone(true);
        const birdGroup = new THREE.Group();
        birdGroup.add(bClone);
        birdGroup.scale.setScalar(1.25 + (i % 3) * 0.2);
        this.scene.add(birdGroup);
        this.birds.push({
          mesh: birdGroup,
          center: new THREE.Vector3(-2 + (i - 4) * 2.6, 17.5 + (i % 3) * 2.2, -44 - i * 2.4),
          radiusX: 16 + (i % 3) * 4,
          radiusZ: 9 + (i % 4) * 3,
          speed: 0.14 + (i % 3) * 0.02,
          phase: i * 0.45,
        });
      }
    }
  }

  /** Smooth GSAP camera & atmosphere transition to a named Realm or explicit coordinates */
  public transitionToStop(stop: CameraStop, duration = 2.1): void {
    gsap.to(this.baseCamPos, {
      x: stop.position[0],
      y: stop.position[1],
      z: stop.position[2],
      duration,
      ease: 'power3.inOut',
    });
    gsap.to(this.baseCamTarget, {
      x: stop.target[0],
      y: stop.target[1],
      z: stop.target[2],
      duration,
      ease: 'power3.inOut',
    });
    gsap.to(this.camera, {
      fov: stop.fov,
      duration: duration * 0.85,
      ease: 'power2.inOut',
      onUpdate: () => this.camera.updateProjectionMatrix(),
    });

    this.petalIntensity = stop.petalIntensity;

    if (this.manualTwilightOverride === null) {
      const proxy = { t: this.twilightMix };
      gsap.to(proxy, {
        t: stop.twilightMix,
        duration: duration * 0.9,
        ease: 'sine.inOut',
        onUpdate: () => {
          this.applyAtmosphere(proxy.t);
        },
      });
    }
  }

  public flyToCustomView(pos: [number, number, number], target: [number, number, number]): void {
    gsap.to(this.baseCamPos, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: 1.8,
      ease: 'power3.inOut',
    });
    gsap.to(this.baseCamTarget, {
      x: target[0],
      y: target[1],
      z: target[2],
      duration: 1.8,
      ease: 'power3.inOut',
    });
  }

  /** User-controlled Sunset (0.0) -> Twilight (1.0) slider */
  public setManualTwilight(value: number | null): void {
    this.manualTwilightOverride = value;
    if (value !== null) {
      this.applyAtmosphere(value);
    }
  }

  public getTwilight(): number {
    return this.twilightMix;
  }

  /** Trigger a natural warm wind gust swirling hundreds of petals upward */
  public triggerPetalGust(): void {
    this.gustBoost = 2.6;
    for (let i = 0; i < this.petals.length; i++) {
      if (Math.random() < 0.65) {
        this.petals[i].vy += 1.4 + Math.random() * 1.8;
        this.petals[i].vx += (Math.random() - 0.25) * 2.4;
        this.petals[i].vz += (Math.random() - 0.5) * 2.2;
      }
    }
  }

  private applyAtmosphere(t: number): void {
    this.twilightMix = Math.max(0, Math.min(1, t));
    this.callbacks.onTwilightChange?.(this.twilightMix);

    if (!this.skyMat || !this.sunLight || !this.hemiLight) return;

    this.skyMat.uniforms.uTwilight.value = this.twilightMix;
    if (this.fireflyMat) {
      this.fireflyMat.uniforms.uTwilight.value = this.twilightMix;
    }

    // Sink sun gracefully toward & below the mountain saddle as twilight deepens
    const sunY = THREE.MathUtils.lerp(24.0, -3.5, this.twilightMix);
    this.sunLight.position.set(-16, sunY, -78);
    this.skyMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    if (this.riverMat) {
      this.riverMat.uniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    }

    // Interpolate sun & fog colors from molten amber -> twilight rose -> moonlit indigo
    const cGold = new THREE.Color(0xffb366);
    const cDusk = new THREE.Color(0xe06358);
    const cNight = new THREE.Color(0x4f6ba8);
    const sunCol =
      this.twilightMix < 0.5
        ? cGold.clone().lerp(cDusk, this.twilightMix * 2.0)
        : cDusk.clone().lerp(cNight, (this.twilightMix - 0.5) * 2.0);

    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = THREE.MathUtils.lerp(3.25, 0.55, this.twilightMix);

    const hemiSky = new THREE.Color(0xffd2a1).lerp(new THREE.Color(0x283558), this.twilightMix);
    const hemiGround = new THREE.Color(0x1f331d).lerp(new THREE.Color(0x091114), this.twilightMix);
    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.88, 0.45, this.twilightMix);

    const fogGold = new THREE.Color(0xd89660);
    const fogTwilight = new THREE.Color(0x141b2e);
    const fogCol = fogGold.lerp(fogTwilight, this.twilightMix);
    (this.scene.fog as THREE.FogExp2).color.copy(fogCol);
    (this.scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(0.0065, 0.0088, this.twilightMix);

    if (this.riverMat) {
      this.riverMat.uniforms.uSkyHorizon.value.copy(sunCol);
    }

    // Fade golden god-rays softly as twilight arrives
    const rayAlpha = THREE.MathUtils.lerp(0.068, 0.006, this.twilightMix);
    for (const gm of this.godRayMats) {
      gm.uniforms.uOpacity.value = rayAlpha;
      gm.uniforms.uColor.value.copy(sunCol);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
  }

  private onResize = (): void => {
    if (this.isDisposed || !this.renderer || !this.camera) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.applyRendererQuality();
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;

    // Project cursor ray to horizontal plane near camera target height for interactive petal wind swirl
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

    // Adaptive FPS safeguard (auto-step down if sustained < 28 fps)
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

    // Decay interactive wind gust smoothly
    this.gustBoost = THREE.MathUtils.lerp(this.gustBoost, 0, dt * 1.2);
    const windStrength = 1.0 + this.gustBoost * 0.85;

    // Update shaders
    if (this.skyMat) this.skyMat.uniforms.uTime.value = elapsed;
    if (this.riverMat) this.riverMat.uniforms.uTime.value = elapsed;
    if (this.waterfallMat) this.waterfallMat.uniforms.uTime.value = elapsed;
    if (this.fireflyMat) this.fireflyMat.uniforms.uTime.value = elapsed;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = elapsed;
    for (const gm of this.godRayMats) gm.uniforms.uTime.value = elapsed;
    for (const wu of this.windUniforms) {
      wu.uTime.value = elapsed;
      wu.uWindStrength.value = windStrength;
    }

    // Update Falling Flower Petals (aerodynamic flutter + curl breeze + mouse vortex)
    if (this.petalMeshes.length > 0) {
      const variantCounts = this.petalMeshes.map(() => 0);
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        const vIdx = p.variant;
        const instMesh = this.petalMeshes[vIdx];
        const localIdx = variantCounts[vIdx]++;
        if (!instMesh || localIdx >= instMesh.count) continue;

        // Natural valley breeze turbulence + aerodynamic side-slip flutter
        const flutterX = Math.sin(elapsed * 1.9 + p.phase) * 0.75;
        const flutterZ = Math.cos(elapsed * 1.5 + p.phase * 1.3) * 0.65;
        const lift = Math.sin(elapsed * 2.6 + p.phase * 2.0) * 0.16;

        p.vx = THREE.MathUtils.lerp(p.vx, (0.48 + flutterX) * this.petalIntensity * windStrength, dt * 1.5);
        p.vz = THREE.MathUtils.lerp(p.vz, (0.32 + flutterZ) * this.petalIntensity * windStrength, dt * 1.5);
        p.vy = THREE.MathUtils.lerp(p.vy, -0.52 + lift, dt * 1.4);

        // Subtle cursor wind swirl repulsion
        const dx = p.x - this.mouseWindPoint.x;
        const dz = p.z - this.mouseWindPoint.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 18.0 && distSq > 0.01) {
          const push = (1.0 - distSq / 18.0) * 3.8 * dt;
          const invD = 1.0 / Math.sqrt(distSq);
          p.vx += (dx * invD - dz * invD * 0.6) * push;
          p.vz += (dz * invD + dx * invD * 0.6) * push;
          p.vy += push * 0.85;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        p.rx += p.vrx * dt * windStrength;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt * windStrength;

        const floorY = approxValleyY(p.x, p.z) - 0.1;
        if (p.y < floorY || p.x > 22 || p.x < -22 || p.z > 28 || p.z < -30) {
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

    // Animate Articulated Butterflies (figure-8 flight + organic wing flap)
    for (const bf of this.butterflies) {
      const t = elapsed * bf.speed + bf.phase;
      const nx = bf.anchor.x + Math.sin(t) * bf.radius;
      const nz = bf.anchor.z + Math.sin(t * 2.0) * bf.radius * 0.65;
      const ny = bf.anchor.y + Math.sin(t * 3.1) * 0.28;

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
      const by = bd.center.y + Math.sin(ang * 2.0) * 1.1;
      const tx = -Math.sin(ang) * bd.radiusX;
      const tz = Math.cos(ang) * bd.radiusZ;
      bd.mesh.position.set(bx, by, bz);
      bd.mesh.rotation.set(0, Math.atan2(tx, tz), Math.sin(ang) * 0.22);
    }

    // Smooth mouse-responsive camera parallax + natural organic breathing
    this.smoothPointer.lerp(this.pointer, Math.min(1, dt * 3.2));
    const breathX = Math.sin(elapsed * 0.38) * 0.16;
    const breathY = Math.cos(elapsed * 0.29) * 0.09;

    const desiredPos = new THREE.Vector3(
      this.baseCamPos.x + this.smoothPointer.x * 0.85 + breathX,
      this.baseCamPos.y + this.smoothPointer.y * 0.42 + breathY,
      this.baseCamPos.z
    );
    const desiredTarget = new THREE.Vector3(
      this.baseCamTarget.x + this.smoothPointer.x * 1.35,
      this.baseCamTarget.y + this.smoothPointer.y * 0.85,
      this.baseCamTarget.z
    );

    this.renderCamPos.lerp(desiredPos, Math.min(1, dt * 4.5));
    this.renderCamTarget.lerp(desiredTarget, Math.min(1, dt * 4.5));

    this.camera.position.copy(this.renderCamPos);
    this.camera.lookAt(this.renderCamTarget);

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
