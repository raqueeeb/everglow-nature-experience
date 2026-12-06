import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { EverglowWorld, QualityTier } from '../lib/webgl/EverglowWorld';
import { NatureAudioEngine } from '../lib/audio/NatureAudioEngine';
import { SCENERIES, SCENERY_BY_ID, SECTION_SCENERY_MAP } from '../data/everglowData';

gsap.registerPlugin(ScrollTrigger);

function formatTwilightClock(val: number): string {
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
  const staticFallback = document.getElementById('everglow-static-fallback') as HTMLVideoElement | null;

  const hudRealm = document.getElementById('hud-realm');
  const hudCoords = document.getElementById('hud-coords');
  const hudElevation = document.getElementById('hud-elevation');

  const twilightSlider = document.getElementById('twilight-scrubber') as HTMLInputElement | null;
  const twilightReadout = document.getElementById('twilight-readout');

  const audioEngine = new NatureAudioEngine();
  let world: EverglowWorld | null = null;
  let usingFallbackOnly = false;
  let currentWaterGain = 0.55;

  const dockButtons = document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Live Scenery Switcher"] [data-select-scenery]');

  const syncActiveSceneryUI = (sceneryId: string) => {
    const sc = SCENERY_BY_ID[sceneryId];
    if (!sc) return;
    currentWaterGain = sc.waterAudioGain;

    if (hudRealm) hudRealm.textContent = sc.shortName;
    if (hudCoords) hudCoords.textContent = sc.coordinatesLabel;
    if (hudElevation) hudElevation.textContent = sc.elevationLabel;

    dockButtons.forEach((btn) => {
      const isSelected = btn.dataset.selectScenery === sceneryId;
      btn.setAttribute('aria-pressed', String(isSelected));
      if (isSelected) {
        btn.classList.add('bg-[#f5efe2]', 'text-[#070d09]', 'shadow-[0_0_20px_rgba(231,164,75,0.4)]');
        btn.classList.remove('text-[#dfd8ca]', 'hover:bg-white/10');
      } else {
        btn.classList.remove('bg-[#f5efe2]', 'text-[#070d09]', 'shadow-[0_0_20px_rgba(231,164,75,0.4)]');
        btn.classList.add('text-[#dfd8ca]', 'hover:bg-white/10');
      }
    });
  };

  const dismissLoader = () => {
    if (!loaderEl) return;
    loaderEl.style.opacity = '0';
    loaderEl.style.pointerEvents = 'none';
    window.setTimeout(() => {
      loaderEl.style.display = 'none';
    }, 950);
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
            if (staticFallback) staticFallback.style.opacity = '1';
            dismissLoader();
          },
          onTwilightChange: (val) => {
            if (twilightSlider) twilightSlider.value = String(Math.round(val * 100));
            if (twilightReadout) twilightReadout.textContent = formatTwilightClock(val);
            audioEngine.setEnvironmentState(currentWaterGain, val);
          },
          onSceneryChange: (sc) => {
            syncActiveSceneryUI(sc.id);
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

  window.setTimeout(dismissLoader, 5000);

  const activateScenery = (sceneryId: string) => {
    const sc = SCENERY_BY_ID[sceneryId];
    if (!sc) return;
    syncActiveSceneryUI(sceneryId);

    if (world && !usingFallbackOnly) {
      world.transitionToScenery(sceneryId);
      audioEngine.setEnvironmentState(sc.waterAudioGain, world.getTwilight());
    } else if (staticFallback) {
      staticFallback.poster = sc.image;
    }
  };

  // All Scenery Switcher Buttons (Dock, Sceneries Section, Explore Hotspots, Water World, Gallery)
  document.querySelectorAll<HTMLButtonElement>('[data-select-scenery]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.selectScenery;
      if (id) activateScenery(id);
    });
  });

  // GSAP ScrollTrigger transitions across sections
  const sections = document.querySelectorAll<HTMLElement>('[data-realm-section]');
  sections.forEach((sec) => {
    const realmId = sec.dataset.realmSection;
    if (!realmId) return;
    const mappedScenery = SECTION_SCENERY_MAP[realmId] || 'twin-waterfalls';

    ScrollTrigger.create({
      trigger: sec,
      start: 'top 58%',
      end: 'bottom 42%',
      onEnter: () => activateScenery(mappedScenery),
      onEnterBack: () => activateScenery(mappedScenery),
    });
  });

  // "Pure View" UI-Toggle Button (hides/shows editorial panels to admire unobstructed scenery!)
  const btnPureView = document.getElementById('btn-pure-view');
  let pureViewActive = false;
  btnPureView?.addEventListener('click', () => {
    pureViewActive = !pureViewActive;
    btnPureView.setAttribute('aria-pressed', String(pureViewActive));
    btnPureView.textContent = pureViewActive ? 'Show Text' : 'Pure View';
    document.querySelectorAll<HTMLElement>('.everglow-ui-panel').forEach((el) => {
      el.style.transition = 'opacity 0.45s ease';
      el.style.opacity = pureViewActive ? '0.02' : '1';
      el.style.pointerEvents = pureViewActive ? 'none' : '';
    });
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
      world?.setPetalCadence(val);
      world?.triggerPetalGust();
      cadenceBtns.forEach((b) => b.classList.remove('border-[#e88d7d]/60', 'text-[#fdfaf3]'));
      btn.classList.add('border-[#e88d7d]/60', 'text-[#fdfaf3]');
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
    activateScenery('twilight-falls');
  });

  // Gallery Full-Screen Lightbox
  const lb = document.getElementById('gallery-lightbox');
  const lbImg = document.getElementById('lb-image') as HTMLImageElement | null;
  const lbTitle = document.getElementById('lb-title');
  const lbMeta = document.getElementById('lb-meta');
  const lbCaption = document.getElementById('lb-caption');
  let activeLbIndex = 0;

  const renderLightbox = (index: number) => {
    activeLbIndex = (index + SCENERIES.length) % SCENERIES.length;
    const item = SCENERIES[activeLbIndex];
    if (!item) return;
    if (lbImg) {
      lbImg.src = item.image;
      lbImg.alt = item.title;
    }
    if (lbTitle) lbTitle.textContent = item.title;
    if (lbMeta) lbMeta.textContent = `${item.cameraSpec} · ${item.renderSpec}`;
    if (lbCaption) lbCaption.textContent = item.description;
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
