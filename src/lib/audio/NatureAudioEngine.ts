/**
 * Procedural WebAudio Nature Soundscape Engine for EVERGLOW.
 * Generates organic forest wind, flowing river & waterfall hydro-acoustics,
 * daytime birdsong, and twilight harmonic crickets—zero external MP3 dependencies.
 */
export class NatureAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private isPlaying = false;
  private birdTimer: number | null = null;
  private twilightMix = 0.1;
  private targetWaterLevel = 0.25;

  public async toggle(): Promise<boolean> {
    if (!this.ctx) {
      this.initGraph();
    }
    if (!this.ctx || !this.masterGain) return false;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    if (this.isPlaying) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.45);
      this.isPlaying = false;
      if (this.birdTimer !== null) {
        window.clearInterval(this.birdTimer);
        this.birdTimer = null;
      }
    } else {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.42, now, 0.8);
      this.isPlaying = true;
      this.startBioAcousticLoop();
    }
    return this.isPlaying;
  }

  public get active(): boolean {
    return this.isPlaying;
  }

  public setEnvironmentState(waterProximity: number, twilight: number): void {
    this.targetWaterLevel = Math.max(0.12, Math.min(1.0, waterProximity));
    this.twilightMix = Math.max(0.0, Math.min(1.0, twilight));

    if (!this.ctx || !this.waterGain || !this.windGain) return;
    const now = this.ctx.currentTime;
    this.waterGain.gain.setTargetAtTime(0.06 + this.targetWaterLevel * 0.24, now, 0.6);
    this.windGain.gain.setTargetAtTime(0.14 + (1.0 - this.targetWaterLevel * 0.35) * 0.12, now, 0.8);
  }

  /** Trigger a soft organic wind-chime / leaf rustle swell when user releases a petal gust */
  public triggerGustSwell(): void {
    if (!this.ctx || !this.isPlaying || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(792, now + 1.4);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.035, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 2.2);
  }

  private initGraph(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

    // Create 4-second seamless pink-brown noise buffer
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 4;
    const noiseBuffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = noiseBuffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
    }

    // 1. Canopy Breeze Layer (Bandpass noise swept gently by slow LFO)
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.85;

    const windLfo = this.ctx.createOscillator();
    windLfo.frequency.value = 0.11;
    const windLfoGain = this.ctx.createGain();
    windLfoGain.gain.value = 160;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.2;

    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();
    windLfo.start();

    // 2. Flowing Stream & Waterfall Layer (Warm lowpass roar + sparkling droplet high-shelf)
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = noiseBuffer;
    waterSrc.loop = true;
    waterSrc.playbackRate.value = 1.18;

    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 920;

    this.waterGain = this.ctx.createGain();
    this.waterGain.gain.value = 0.12;

    waterSrc.connect(waterFilter);
    waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.masterGain);
    waterSrc.start();
  }

  private startBioAcousticLoop(): void {
    if (this.birdTimer !== null) window.clearInterval(this.birdTimer);
    this.birdTimer = window.setInterval(() => {
      if (!this.ctx || !this.isPlaying || !this.masterGain) return;
      if (Math.random() > 0.58) return;

      const now = this.ctx.currentTime;
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.random() * 1.6 - 0.8;
      panner.connect(this.masterGain);

      if (this.twilightMix < 0.58) {
        // Golden-hour forest songbird double-note call
        const notes = [1760, 2093, 2349, 2637];
        const base = notes[Math.floor(Math.random() * notes.length)];
        for (let n = 0; n < 2; n++) {
          const t0 = now + n * 0.16;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(base * (n === 0 ? 1 : 1.18), t0);
          osc.frequency.exponentialRampToValueAtTime(base * (n === 0 ? 1.24 : 0.96), t0 + 0.12);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.022, t0 + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
          osc.connect(g);
          g.connect(panner);
          osc.start(t0);
          osc.stop(t0 + 0.15);
        }
      } else {
        // Serene twilight cricket / harmonic dusk pulse
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(3950, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.012, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(g);
        g.connect(panner);
        osc.start(now);
        osc.stop(now + 0.3);
      }
    }, 2900);
  }
}
