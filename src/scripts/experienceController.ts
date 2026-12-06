import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { EverglowWorld, QualityTier } from '../lib/webgl/EverglowWorld';
import { NatureAudioEngine } from '../lib/audio/NatureAudioEngine';
import { GALLERY_RENDERS, REALM_STOPS } from '../data/everglowData';

gsap.registerPlugin(ScrollTrigger);

const FALLBACK_IMAGES: Record<string, string> = {
  hero: '/renders/01-golden-valley-sanctuary.jpg',
  explore: '/renders/02-ancient-canopy-glade.jpg',
  garden: '/renders/03-wildflower-petal-meadow.jpg',
  sunset: '/renders/04-twilight-alpine-ridges.jpg',
  water: '/renders/05-emerald-waterfall-cascade.jpg',
  about: '/renders/01-golden-valley-sanctuary.jpg',
  gallery: '/renders/04-twilight-alpine-ridges.jpg',
};

function formatTwilightClock(val: number): string {
  // 0.0 -> 17:15 (Golden Hour), 1.0 -> 19:45 (Starlight Twilight)
  const totalMinutes = Math.round(17 * 60 + 15 + val * 150);
  const hh = Math.floor(totalMinutes / 60);
  const mm = String(totalMinutes % 60).padStart(2, '0');
  const phase =
    val < 0.25
      ? 'Golden Hour'
      : val < 0.55
        ? 'Molten Sunset'
        : val < 0.8
          ? 'Rose Dusk'
          : 'Starlit Twilight';
  return `${hh}:${mm} · ${phase}`;
}

export function initEverglowExperience(): void {
  const stageEl = document.getElementById('everglow-webgl-stage');
  const loaderEl = document.getElementById('everglow-loader');
  const loaderBar = document.getElementById('loader-bar');
  const loaderStatus = document.getElementById('loader-status');
  const loaderPct = document.getElementById('loader-pct');
  const staticFallback = document.getElementById('everglow-static-fallback') as HTMLImageElement | null;

  const hudRealm = document.getElementById('hud-realm');
  const hudCoords = document.getElementById('hud-coords');
  const hudElevation = document.getElementById('hud-elevation');

  const twilightSlider = document.getElementById('twilight-scrubber') as HTMLInputElement | null;
  const twilightReadout = document.getElementById('twilight-readout');

  const audioEngine = new NatureAudioEngine();
  let world: EverglowWorld | null = null;
  let usingFallbackOnly = false;
  let currentWaterGain = 0.25;

  const dismissLoader = () => {
    if (!loaderEl) return;
    loaderEl.style.opacity = '0';
    loaderEl.style.pointerEvents = 'none';
    window.setTimeout(() => {
      loaderEl.style.display = 'none';
    }, 1050);
  };

  if (stageEl) {
    import('../lib/webgl/EverglowWorld')
      .then(({ EverglowWorld: WorldClass }) => {
        world = new WorldClass(stageEl, {
          onProgress: (pct, label) => {
            if (loaderBar) loaderBar.style.width = `${pct}%`;
            if (loaderPct) loaderPct.textContent = `${Math.round(pct)}%`;
            if (loaderStatus) loaderStatus.textContent = label;
          },
          onReady: () => {
            if (staticFallback) staticFallback.style.opacity = '0';
            const qLabel = document.getElementById('quality-label');
            if (qLabel && world) {
              qLabel.textContent = `Quality: ${world.getQualityTier().toUpperCase()}`;
            }
            dismissLoader();
          },
          onFallback: () => {
            usingFallbackOnly = true;
            if (staticFallback) staticFallback.style.opacity = '0.88';
            dismissLoader();
          },
          onTwilightChange: (val) => {
            if (twilightSlider) twilightSlider.value = String(Math.round(val * 100));
            if (twilightReadout) twilightReadout.textContent = formatTwilightClock(val);
            audioEngine.setEnvironmentState(currentWaterGain, val);
          },
        });
        world.init();
      })
      .catch(() => {
        usingFallbackOnly = true;
        dismissLoader();
      });
  } else {
    dismissLoader();
  }

  // Safety timeout so loader never blocks interaction even on ultra-slow connections
  window.setTimeout(dismissLoader, 5500);

  // Activate a named realm stop (updates 3D camera, HUD telemetry, audio mix & fallback backdrop)
  const activateRealm = (realmId: string) => {
    const stop = REALM_STOPS[realmId];
    if (!stop) return;
    currentWaterGain = stop.waterAudioGain;

    if (hudRealm) hudRealm.textContent = stop.label;
    if (hudCoords) hudCoords.textContent = stop.coordinatesLabel;
    if (hudElevation) hudElevation.textContent = stop.elevationLabel;

    if (world && !usingFallbackOnly) {
      world.transitionToStop(stop);
      audioEngine.setEnvironmentState(stop.waterAudioGain, world.getTwilight());
    } else if (staticFallback && FALLBACK_IMAGES[realmId]) {
      staticFallback.src = FALLBACK_IMAGES[realmId];
    }
  };

  // GSAP ScrollTrigger for each section
  const sections = document.querySelectorAll<HTMLElement>('[data-realm-section]');
  sections.forEach((sec) => {
    const realmId = sec.dataset.realmSection;
    if (!realmId) return;

    ScrollTrigger.create({
      trigger: sec,
      start: 'top 58%',
      end: 'bottom 42%',
      onEnter: () => activateRealm(realmId),
      onEnterBack: () => activateRealm(realmId),
    });

    // Subtle entrance animation for editorial blocks
    const contentBox = sec.querySelector('.relative.z-10');
    if (contentBox) {
      gsap.fromTo(
        contentBox,
        { opacity: 0.15, y: 28 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: sec,
            start: 'top 78%',
            toggleActions: 'play none none reverse',
          },
        }
      );
    }
  });

  // Audio Toggle Button
  const btnAudio = document.getElementById('btn-audio-toggle');
  const audioLabel = document.getElementById('audio-label');
  const eqBars = [
    document.getElementById('eq-bar-1'),
    document.getElementById('eq-bar-2'),
    document.getElementById('eq-bar-3'),
  ];
  btnAudio?.addEventListener('click', async () => {
    const playing = await audioEngine.toggle();
    btnAudio.setAttribute('aria-pressed', String(playing));
    if (audioLabel) audioLabel.textContent = playing ? 'Sound Live' : 'Sound Off';
    eqBars.forEach((b, i) => {
      if (!b) return;
      b.style.height = playing ? `${10 - (i % 2) * 3}px` : '4px';
    });
    if (playing && world) {
      audioEngine.setEnvironmentState(currentWaterGain, world.getTwilight());
    }
  });

  // Quality Tier Cycle Button
  const btnQuality = document.getElementById('btn-quality-cycle');
  const qLabel = document.getElementById('quality-label');
  const tiers: QualityTier[] = ['ultra', 'balanced', 'eco'];
  btnQuality?.addEventListener('click', () => {
    if (!world) return;
    const next = tiers[(tiers.indexOf(world.getQualityTier()) + 1) % tiers.length];
    world.setQualityTier(next);
    if (qLabel) qLabel.textContent = `Quality: ${next.toUpperCase()}`;
  });

  // Mobile Menu Drawer
  const btnMobile = document.getElementById('btn-mobile-menu');
  const drawer = document.getElementById('mobile-nav-drawer');
  btnMobile?.addEventListener('click', () => {
    if (!drawer) return;
    const isHidden = drawer.classList.toggle('hidden');
    btnMobile.setAttribute('aria-expanded', String(!isHidden));
  });
  document.querySelectorAll('[data-mobile-link]').forEach((link) => {
    link.addEventListener('click', () => {
      drawer?.classList.add('hidden');
      btnMobile?.setAttribute('aria-expanded', 'false');
    });
  });

  // Interactive Petal Gust Triggers
  document.querySelectorAll('[data-trigger-gust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      world?.triggerPetalGust();
      audioEngine.triggerGustSwell();
    });
  });

  // Interactive Petal Cadence Buttons
  const cadenceBtns = document.querySelectorAll<HTMLButtonElement>('[data-petal-cadence]');
  cadenceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = parseFloat(btn.dataset.petalCadence || '1.0');
      if (world) {
        const stop = { ...REALM_STOPS.garden, petalIntensity: val };
        world.transitionToStop(stop, 1.2);
        world.triggerPetalGust();
      }
      cadenceBtns.forEach((b) => b.classList.remove('border-[#e88d7d]/60', 'text-[#fdfaf3]'));
      btn.classList.add('border-[#e88d7d]/60', 'text-[#fdfaf3]');
    });
  });

  // Interactive Micro-Habitat & Gorge Camera Hotspots
  document.querySelectorAll<HTMLButtonElement>('[data-hotspot-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const posStr = btn.dataset.hotspotPos;
      const targetStr = btn.dataset.hotspotTarget;
      if (!posStr || !targetStr || !world) return;
      const pos = posStr.split(',').map(Number) as [number, number, number];
      const target = targetStr.split(',').map(Number) as [number, number, number];
      world.flyToCustomView(pos, target);
    });
  });

  // Sunset-to-Twilight Slider & Presets
  twilightSlider?.addEventListener('input', () => {
    const v = Number(twilightSlider.value) / 100;
    world?.setManualTwilight(v);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-twilight-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetVal = parseFloat(btn.dataset.twilightPreset || '0.5');
      if (!world) return;
      const proxy = { v: world.getTwilight() };
      gsap.to(proxy, {
        v: targetVal,
        duration: 1.5,
        ease: 'power2.inOut',
        onUpdate: () => world?.setManualTwilight(proxy.v),
      });
    });
  });

  document.getElementById('btn-twilight-auto')?.addEventListener('click', () => {
    world?.setManualTwilight(null);
    activateRealm('sunset');
  });

  // Gallery "Fly 3D Camera Here" Teleport Buttons
  document.querySelectorAll<HTMLButtonElement>('[data-teleport-stop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stopId = btn.dataset.teleportStop;
      if (!stopId) return;
      const targetSec = document.getElementById(stopId);
      targetSec?.scrollIntoView({ behavior: 'smooth' });
      activateRealm(stopId);
    });
  });

  // Gallery Full-Screen Lightbox
  const lb = document.getElementById('gallery-lightbox');
  const lbImg = document.getElementById('lb-image') as HTMLImageElement | null;
  const lbTitle = document.getElementById('lb-title');
  const lbMeta = document.getElementById('lb-meta');
  const lbCaption = document.getElementById('lb-caption');
  let activeLbIndex = 0;

  const renderLightbox = (index: number) => {
    activeLbIndex = (index + GALLERY_RENDERS.length) % GALLERY_RENDERS.length;
    const item = GALLERY_RENDERS[activeLbIndex];
    if (!item) return;
    if (lbImg) {
      lbImg.src = item.image;
      lbImg.alt = item.title;
    }
    if (lbTitle) lbTitle.textContent = item.title;
    if (lbMeta) lbMeta.textContent = `${item.cameraSpec} · ${item.renderSpec}`;
    if (lbCaption) lbCaption.textContent = item.caption;
  };

  document.querySelectorAll<HTMLButtonElement>('[data-lightbox-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.lightboxOpen || '0');
      renderLightbox(idx);
      lb?.classList.remove('hidden');
      lb?.classList.add('flex');
    });
  });

  const closeLightbox = () => {
    lb?.classList.add('hidden');
    lb?.classList.remove('flex');
  };

  document.getElementById('lb-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lb-prev')?.addEventListener('click', () => renderLightbox(activeLbIndex - 1));
  document.getElementById('lb-next')?.addEventListener('click', () => renderLightbox(activeLbIndex + 1));
  lb?.addEventListener('click', (e) => {
    if (e.target === lb) closeLightbox();
  });
  window.addEventListener('keydown', (e) => {
    if (!lb || lb.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') renderLightbox(activeLbIndex - 1);
    if (e.key === 'ArrowRight') renderLightbox(activeLbIndex + 1);
  });
}
