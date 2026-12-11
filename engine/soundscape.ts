/**
 * 100% Procedural Chill & Balanced Web Audio Soundscape:
 * - Warm master bus with gentle lowpass shelf & soft dynamics compressor
 * - Soft, calm wind/breeze bed (never loud or hissy)
 * - Spatial babbling river stream
 * - Rhythmic coastal ocean surf (wave swell + receding foam) & distant seagulls
 * - Forest canopy leaf rustle, woodland songbirds/cuckoo, distant woodpecker & night owl
 * - Cozy village ambiance: warm hearth crackle, distant church bell, soft forge anvil, gentle town warmth
 * - Adaptive chill acoustic music (felt-piano chords + harp/kalimba/music-box phrases with soft echo)
 * - Cute tactile foley & Animal Crossing-inspired UI sounds
 */

export interface SoundscapeContext {
  altitude: number;
  speed: number;
  isGliding: boolean;
  riverFactor: number;
  coastalFactor: number;
  forestFactor: number;
  isInCave: boolean;
  inVillage: boolean;
  hasChurchSpire: boolean;
  hasForge: boolean;
  nearCampfire: boolean;
  nightFactor: number;
}

// D Major Pentatonic — warm sunny pastoral wanderer
const SCALE_PLAINS = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0, // A5
];

// G Major / Folk — welcoming cozy village warmth
const SCALE_VILLAGE = [
  293.66, // D4
  329.63, // E4
  392.0, // G4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  783.99, // G5
];

// F Lydian / C Major9 — airy sunlit seaside shimmer
const SCALE_SEASIDE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0, // G4
  440.0, // A4
  493.88, // B4
  523.25, // C5
  659.25, // E5
  783.99, // G5
];

// B Minor9 / D Major — dreamy woodland calm
const SCALE_FOREST = [
  246.94, // B3
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
];

// Delicate lullaby pentatonic for starlit nights
const SCALE_NIGHT = [
  392.0, // G4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
];

type MusicMood = 'plains' | 'village' | 'seaside' | 'forest' | 'night' | 'cave';

export class ProceduralSoundscape {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private masterGain: GainNode | null = null;

  // Continuous ambient layers
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private riverGain: GainNode | null = null;
  private riverFilter: BiquadFilterNode | null = null;

  private seaLowGain: GainNode | null = null;
  private seaLowFilter: BiquadFilterNode | null = null;
  private seaFoamGain: GainNode | null = null;
  private seaFoamFilter: BiquadFilterNode | null = null;

  private forestGain: GainNode | null = null;
  private forestFilter: BiquadFilterNode | null = null;

  private brownNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private volume = 0.6;
  private initialized = false;

  // Smooth internal environmental states
  private smoothForest = 0;
  private smoothCoast = 0;
  private waveClock = 0;

  // Event timers (spaced generously for a calm, unhurried vibe)
  private musicTimer = 3.8;
  private birdTimer = 3.2;
  private woodpeckerTimer = 14.0;
  private owlTimer = 10.0;
  private seagullTimer = 7.5;
  private cricketTimer = 2.4;
  private hearthTimer = 0.9;
  private bellTimer = 18.0;
  private anvilTimer = 11.0;
  private villageLifeTimer = 9.0;
  private phraseIndex = 0;

  public unlock(): void {
    if (!this.initialized) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        this.ctx = new AudioCtx();

        // Warm balanced master chain: mixBus -> soft warmth filter -> gentle compressor -> masterGain
        this.mixBus = this.ctx.createGain();
        this.mixBus.gain.value = 1.0;

        const warmthFilter = this.ctx.createBiquadFilter();
        warmthFilter.type = 'lowpass';
        warmthFilter.frequency.value = 7600;
        warmthFilter.Q.value = 0.5;

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -18;
        compressor.knee.value = 18;
        compressor.ratio.value = 3.2;
        compressor.attack.value = 0.025;
        compressor.release.value = 0.25;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? this.volume : 0;

        this.mixBus.connect(warmthFilter);
        warmthFilter.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        // Build seamless 4-second brown & pink noise buffers (normalized to calm amplitude)
        const sampleRate = this.ctx.sampleRate;
        const length = sampleRate * 4;
        this.brownNoiseBuffer = this.createSeamlessBrownNoise(length, sampleRate);
        this.pinkNoiseBuffer = this.createSeamlessPinkNoise(length, sampleRate);

        // 1. Soft Breeze / Altitude Wind Bed (much gentler & warmer than before)
        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = this.brownNoiseBuffer;
        windSrc.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 220;
        this.windFilter.Q.value = 0.9;

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.014;

        windSrc.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.mixBus);
        windSrc.start();

        // 2. Babbling River Stream
        const riverSrc = this.ctx.createBufferSource();
        riverSrc.buffer = this.pinkNoiseBuffer;
        riverSrc.loop = true;

        this.riverFilter = this.ctx.createBiquadFilter();
        this.riverFilter.type = 'bandpass';
        this.riverFilter.frequency.value = 820;
        this.riverFilter.Q.value = 1.05;

        this.riverGain = this.ctx.createGain();
        this.riverGain.gain.value = 0;

        riverSrc.connect(this.riverFilter);
        this.riverFilter.connect(this.riverGain);
        this.riverGain.connect(this.mixBus);
        riverSrc.start();

        // 3. Seaside Ocean Surf (deep rolling wave swell + soft shoreline foam wash)
        const seaLowSrc = this.ctx.createBufferSource();
        seaLowSrc.buffer = this.brownNoiseBuffer;
        seaLowSrc.loop = true;

        this.seaLowFilter = this.ctx.createBiquadFilter();
        this.seaLowFilter.type = 'lowpass';
        this.seaLowFilter.frequency.value = 230;
        this.seaLowFilter.Q.value = 0.7;

        this.seaLowGain = this.ctx.createGain();
        this.seaLowGain.gain.value = 0;

        seaLowSrc.connect(this.seaLowFilter);
        this.seaLowFilter.connect(this.seaLowGain);
        this.seaLowGain.connect(this.mixBus);
        seaLowSrc.start();

        const seaFoamSrc = this.ctx.createBufferSource();
        seaFoamSrc.buffer = this.pinkNoiseBuffer;
        seaFoamSrc.loop = true;

        this.seaFoamFilter = this.ctx.createBiquadFilter();
        this.seaFoamFilter.type = 'bandpass';
        this.seaFoamFilter.frequency.value = 680;
        this.seaFoamFilter.Q.value = 0.8;

        this.seaFoamGain = this.ctx.createGain();
        this.seaFoamGain.gain.value = 0;

        seaFoamSrc.connect(this.seaFoamFilter);
        this.seaFoamFilter.connect(this.seaFoamGain);
        this.seaFoamGain.connect(this.mixBus);
        seaFoamSrc.start();

        // 4. Forest Canopy Leaf Rustle
        const forestSrc = this.ctx.createBufferSource();
        forestSrc.buffer = this.pinkNoiseBuffer;
        forestSrc.loop = true;

        this.forestFilter = this.ctx.createBiquadFilter();
        this.forestFilter.type = 'bandpass';
        this.forestFilter.frequency.value = 780;
        this.forestFilter.Q.value = 0.9;

        this.forestGain = this.ctx.createGain();
        this.forestGain.gain.value = 0;

        forestSrc.connect(this.forestFilter);
        this.forestFilter.connect(this.forestGain);
        this.forestGain.connect(this.mixBus);
        forestSrc.start();

        this.initialized = true;
      } catch {
        // Audio unavailable
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createSeamlessBrownNoise(length: number, sampleRate: number): AudioBuffer {
    const buffer = this.ctx!.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    let maxAbs = 0.001;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last;
      if (Math.abs(last) > maxAbs) maxAbs = Math.abs(last);
    }
    const scale = 0.85 / maxAbs;
    for (let i = 0; i < length; i++) data[i] *= scale;
    // Crossfade last 2048 samples with start for click-free loop
    const fade = Math.min(2048, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[length - fade + i] = data[length - fade + i] * (1 - t) + data[i] * t;
    }
    return buffer;
  }

  private createSeamlessPinkNoise(length: number, sampleRate: number): AudioBuffer {
    const buffer = this.ctx!.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    let maxAbs = 0.001;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const val = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = val;
      if (Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
    }
    const scale = 0.72 / maxAbs;
    for (let i = 0; i < length; i++) data[i] *= scale;
    const fade = Math.min(2048, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[length - fade + i] = data[length - fade + i] * (1 - t) + data[i] * t;
    }
    return buffer;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) this.unlock();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,
        this.ctx.currentTime,
        0.14
      );
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public update(dt: number, ctxState: SoundscapeContext): void {
    if (!this.initialized || !this.ctx || !this.enabled || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    this.waveClock += dt;

    const {
      altitude,
      speed,
      isGliding,
      riverFactor,
      coastalFactor,
      forestFactor,
      isInCave,
      inVillage,
      hasChurchSpire,
      hasForge,
      nearCampfire,
      nightFactor,
    } = ctxState;

    // Smoothly blend biome intensities so crossing edges feels organic
    const blendRate = Math.min(1, dt * 1.4);
    this.smoothForest += (Math.max(0, Math.min(1, forestFactor)) - this.smoothForest) * blendRate;
    this.smoothCoast += (Math.max(0, Math.min(1, coastalFactor)) - this.smoothCoast) * blendRate;

    const caveDamp = isInCave ? 0.22 : 1.0;

    // 1. Calm, Soft Breeze / Altitude Wind Bed (drastically gentler than before)
    const altBoost = Math.max(0, Math.min(1, (altitude - 34) / 55));
    const glideBoost = isGliding ? 0.45 + Math.min(0.45, speed / 28) : 0;
    const forestWindShield = 1 - this.smoothForest * 0.35;
    const villageWindShield = inVillage ? 0.72 : 1.0;

    const targetWindFreq = isInCave ? 130 : 195 + altBoost * 165 + glideBoost * 240;
    const targetWindGain =
      (0.015 + altBoost * 0.045 + glideBoost * 0.068) *
      caveDamp *
      forestWindShield *
      villageWindShield;

    this.windFilter?.frequency.setTargetAtTime(targetWindFreq, now, 0.28);
    this.windGain?.gain.setTargetAtTime(targetWindGain, now, 0.28);

    // 2. Spatial Babbling River (soft & soothing, fades nicely when ocean waves dominate)
    const riverAmt = Math.min(1, Math.max(0, riverFactor)) * (1 - this.smoothCoast * 0.65);
    const ripple = 760 + Math.sin(now * 2.1) * 120 + Math.sin(now * 4.3) * 60;
    this.riverFilter?.frequency.setTargetAtTime(ripple, now, 0.2);
    this.riverGain?.gain.setTargetAtTime(riverAmt * 0.075 * caveDamp, now, 0.28);

    // 3. Seaside Ocean Waves (slow organic ~8.5s wave cycle + receding surf foam)
    const seaAmt = this.smoothCoast * caveDamp;
    const swellWave =
      0.5 + 0.38 * Math.sin(this.waveClock * 0.72) + 0.12 * Math.sin(this.waveClock * 0.43 + 1.1);
    const foamWave =
      0.5 +
      0.38 * Math.sin(this.waveClock * 0.72 - 0.85) +
      0.12 * Math.sin(this.waveClock * 0.43 + 0.25);

    this.seaLowFilter?.frequency.setTargetAtTime(160 + swellWave * 165, now, 0.22);
    this.seaLowGain?.gain.setTargetAtTime(seaAmt * (0.028 + swellWave * 0.078), now, 0.26);

    this.seaFoamFilter?.frequency.setTargetAtTime(520 + foamWave * 360, now, 0.22);
    this.seaFoamGain?.gain.setTargetAtTime(seaAmt * (0.008 + foamWave * 0.036), now, 0.26);

    // 4. Forest Canopy Leaf Rustle (gentle swaying branches)
    const forestAmt = this.smoothForest * caveDamp;
    const sway =
      0.5 + 0.34 * Math.sin(this.waveClock * 0.58) + 0.16 * Math.sin(this.waveClock * 1.17 + 0.7);
    this.forestFilter?.frequency.setTargetAtTime(640 + sway * 340, now, 0.25);
    this.forestGain?.gain.setTargetAtTime(forestAmt * (0.016 + sway * 0.032), now, 0.3);

    // 5. Daytime Meadow & Forest Songbirds
    if (!isInCave && nightFactor < 0.45 && altitude < 66 && this.smoothCoast < 0.78) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        const forestBonus = this.smoothForest > 0.35 ? 0.78 : 1.0;
        this.birdTimer = (4.2 + Math.random() * 5.8) * forestBonus;
        if (this.smoothForest > 0.4 && Math.random() < 0.34) {
          this.playForestCuckoo();
        } else {
          this.playCuteSongbird(this.smoothForest > 0.35);
        }
      }
    }

    // 6. Soft Woodland Woodpecker (deep forests during daytime)
    if (!isInCave && nightFactor < 0.4 && this.smoothForest > 0.45 && !inVillage) {
      this.woodpeckerTimer -= dt;
      if (this.woodpeckerTimer <= 0) {
        this.woodpeckerTimer = 18 + Math.random() * 18;
        this.playWoodpecker();
      }
    }

    // 7. Distant Calm Seagulls (seaside daytime)
    if (!isInCave && nightFactor < 0.45 && this.smoothCoast > 0.35) {
      this.seagullTimer -= dt;
      if (this.seagullTimer <= 0) {
        this.seagullTimer = 11 + Math.random() * 14;
        this.playDistantSeagull(this.smoothCoast);
      }
    }

    // 8. Calm Woodland Owl at Night
    if (!isInCave && nightFactor > 0.42 && this.smoothForest > 0.35) {
      this.owlTimer -= dt;
      if (this.owlTimer <= 0) {
        this.owlTimer = 16 + Math.random() * 16;
        this.playNightOwl(nightFactor);
      }
    }

    // 9. Cozy Evening & Night Crickets
    if (!isInCave && nightFactor > 0.35 && altitude < 58 && this.smoothCoast < 0.72) {
      this.cricketTimer -= dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 2.1 + Math.random() * 3.0;
        this.playCozyCricket(nightFactor);
      }
    }

    // 10. Warm Campfire / Village Hearth Crackles
    if (nearCampfire || (inVillage && nightFactor > 0.22)) {
      this.hearthTimer -= dt;
      if (this.hearthTimer <= 0) {
        this.hearthTimer = nearCampfire
          ? 0.35 + Math.random() * 0.75
          : 1.1 + Math.random() * 1.6;
        this.playHearthCrackle(nearCampfire ? 1.0 : 0.55);
      }
    }

    // 11. Village Ambiance: Distant Church Bell, Soft Forge Anvil & Cozy Town Warmth
    if (inVillage && !isInCave) {
      if (hasChurchSpire) {
        this.bellTimer -= dt;
        if (this.bellTimer <= 0) {
          this.bellTimer = 34 + Math.random() * 24;
          this.playVillageBell();
        }
      }

      if (hasForge && nightFactor < 0.42) {
        this.anvilTimer -= dt;
        if (this.anvilTimer <= 0) {
          this.anvilTimer = 14 + Math.random() * 15;
          this.playDistantAnvil();
        }
      }

      if (nightFactor < 0.58) {
        this.villageLifeTimer -= dt;
        if (this.villageLifeTimer <= 0) {
          this.villageLifeTimer = 11 + Math.random() * 12;
          this.playVillageWindChime();
        }
      }
    }

    // 12. Chill Adaptive Acoustic Music Phrases (generous calm pauses between phrases)
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      const mood = this.pickMusicMood(
        isInCave,
        nightFactor,
        inVillage,
        this.smoothCoast,
        this.smoothForest
      );
      this.musicTimer =
        mood === 'village'
          ? 8.2 + Math.random() * 4.8
          : mood === 'night' || mood === 'cave'
            ? 11.0 + Math.random() * 6.5
            : 9.5 + Math.random() * 6.0;
      this.playChillMusicPhrase(mood);
    }
  }

  private pickMusicMood(
    isInCave: boolean,
    nightFactor: number,
    inVillage: boolean,
    coast: number,
    forest: number
  ): MusicMood {
    if (isInCave) return 'cave';
    if (nightFactor > 0.55) return 'night';
    if (inVillage) return 'village';
    if (coast > 0.45) return 'seaside';
    if (forest > 0.45) return 'forest';
    return 'plains';
  }

  /** Warm melodic daytime songbird chirp (richer flute tone in forests) */
  private playCuteSongbird(inForest: boolean): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const base = inForest ? 1550 + Math.random() * 750 : 1800 + Math.random() * 820;
    const chirpCount = Math.random() > 0.45 ? 3 : 2;
    const peak = inForest ? 0.017 : 0.015;

    for (let i = 0; i < chirpCount; i++) {
      const start = now + i * (0.12 + Math.random() * 0.055);
      const dur = 0.095 + Math.random() * 0.05;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';

      const pitchJump = i === chirpCount - 1 ? 1.2 : 1.0 + i * 0.11;
      osc.frequency.setValueAtTime(base * pitchJump, start);
      osc.frequency.exponentialRampToValueAtTime(
        base * pitchJump * (Math.random() > 0.4 ? 1.22 : 0.85),
        start + dur
      );

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  /** Classic soft two-note woodland cuckoo call */
  private playForestCuckoo(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const hi = 690 + Math.random() * 45;
    const lo = hi * 0.81; // Warm major-third interval down
    const notes = [
      { f: hi, offset: 0, dur: 0.16 },
      { f: lo, offset: 0.28, dur: 0.24 },
    ];
    for (const n of notes) {
      const start = now + n.offset;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f * 0.97, start);
      osc.frequency.exponentialRampToValueAtTime(n.f, start + 0.035);
      osc.frequency.exponentialRampToValueAtTime(n.f * 0.98, start + n.dur);

      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.018, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + n.dur + 0.03);
    }
  }

  /** Soft distant hollow wooden woodpecker drumming */
  private playWoodpecker(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const taps = 4 + Math.floor(Math.random() * 3);
    const baseFreq = 620 + Math.random() * 140;

    for (let i = 0; i < taps; i++) {
      const start = now + i * 0.068;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * (0.96 + Math.random() * 0.08), start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, start + 0.028);

      filter.type = 'bandpass';
      filter.frequency.value = 850;
      filter.Q.value = 2.0;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.016, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + 0.038);
    }
  }

  /** Calm distant woodland owl ("hoo... hoo-hoo") */
  private playNightOwl(nightFactor: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const root = 385 + Math.random() * 40;
    const hoots = [
      { offset: 0, dur: 0.34, f: root * 1.04 },
      { offset: 0.62, dur: 0.2, f: root },
      { offset: 0.9, dur: 0.42, f: root * 0.96 },
    ];
    for (const h of hoots) {
      const start = now + h.offset;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(h.f * 0.96, start);
      osc.frequency.exponentialRampToValueAtTime(h.f, start + 0.07);
      osc.frequency.exponentialRampToValueAtTime(h.f * 0.94, start + h.dur);

      filter.type = 'lowpass';
      filter.frequency.value = 720;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.019 * nightFactor, start + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + h.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + h.dur + 0.04);
    }
  }

  /** Soft distant seaside seagull cry */
  private playDistantSeagull(coastStrength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const calls = Math.random() > 0.45 ? 2 : 1;
    const base = 1080 + Math.random() * 240;

    for (let i = 0; i < calls; i++) {
      const start = now + i * (0.42 + Math.random() * 0.14);
      const dur = 0.34 + Math.random() * 0.12;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * 0.92, start);
      osc.frequency.exponentialRampToValueAtTime(base * 1.16, start + dur * 0.28);
      osc.frequency.exponentialRampToValueAtTime(base * 0.72, start + dur);

      filter.type = 'bandpass';
      filter.frequency.value = 1280;
      filter.Q.value = 1.6;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.015 * coastStrength, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + dur + 0.04);
    }
  }

  /** Soft rhythmic night cricket trill */
  private playCozyCricket(nightFactor: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const freq = 3450 + Math.random() * 380;
    const pulses = 3 + Math.floor(Math.random() * 2);

    for (let i = 0; i < pulses; i++) {
      const start = now + i * 0.072;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.0082 * nightFactor, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.052);

      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + 0.06);
    }
  }

  /** Subtle warm fireplace / campfire wood pop */
  private playHearthCrackle(intensity = 1.0): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + Math.random() * 900, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.025);

    filter.type = 'bandpass';
    filter.frequency.value = 1250;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.013 * intensity, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  /** Warm distant village church bell toll (soft harmonic bronze partials) */
  private playVillageBell(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const strikes = Math.random() > 0.5 ? 2 : 1;
    const fundamental = 293.66; // Warm D4 bronze bell

    for (let s = 0; s < strikes; s++) {
      const start = now + s * 2.15;
      const partials: Array<[number, number, number]> = [
        [1.0, 0.018, 3.6],
        [2.0, 0.0085, 2.5],
        [2.4, 0.0045, 1.8],
      ];

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1350;
      filter.connect(this.mixBus);

      for (const [ratio, amp, decay] of partials) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fundamental * ratio, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(amp, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);

        osc.connect(gain);
        gain.connect(filter);
        osc.start(start);
        osc.stop(start + decay + 0.06);
      }
    }
  }

  /** Soft distant blacksmith anvil clink during village daytime */
  private playDistantAnvil(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const hits = Math.random() > 0.45 ? 3 : 2;
    const base = 780 + Math.random() * 80;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1850;
    filter.connect(this.mixBus);

    for (let i = 0; i < hits; i++) {
      const start = now + i * (0.44 + Math.random() * 0.06);
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(base, start);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(base * 2.13, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.011, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(filter);
      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + 0.38);
      osc2.stop(start + 0.38);
    }
  }

  /** Delicate wooden porch wind-chime flutter in peaceful villages */
  private playVillageWindChime(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const chimeNotes = [587.33, 659.25, 783.99, 880.0];
    const count = 2 + Math.floor(Math.random() * 2);

    for (let i = 0; i < count; i++) {
      const start = now + i * (0.16 + Math.random() * 0.14);
      const freq = chimeNotes[Math.floor(Math.random() * chimeNotes.length)];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.012, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);

      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(start);
      osc.stop(start + 1.2);
    }
  }

  /**
   * Adaptive Chill Acoustic Music Phrase:
   * - Soft warm felt-piano / rhodes pad chord underneath
   * - Lyrical 4–5 note harp / kalimba / music-box melody with airy soft echo
   */
  private playChillMusicPhrase(mood: MusicMood): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    this.phraseIndex = (this.phraseIndex + 1) % 6;

    const scale =
      mood === 'village'
        ? SCALE_VILLAGE
        : mood === 'seaside'
          ? SCALE_SEASIDE
          : mood === 'forest'
            ? SCALE_FOREST
            : mood === 'night'
              ? SCALE_NIGHT
              : SCALE_PLAINS;

    // 1. Warm sustained open-voicing pad chord underneath (soft felt piano bloom)
    const rootIdx = this.phraseIndex % 3; // Gentle I -> ii/iii -> IV/V harmonic drift
    const padRoot = scale[rootIdx] * (mood === 'night' ? 0.5 : 0.5);
    const padFifth = scale[Math.min(scale.length - 1, rootIdx + 3)] * 0.5;
    const padNotes = mood === 'cave' ? [padRoot * 0.85, padFifth * 0.85] : [padRoot, padFifth];
    const padDur = mood === 'cave' ? 5.2 : 4.1;

    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = mood === 'night' ? 950 : 1250;
    padFilter.connect(this.mixBus);

    for (const pf of padNotes) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pf, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.02, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + padDur);

      osc.connect(gain);
      gain.connect(padFilter);
      osc.start(now);
      osc.stop(now + padDur + 0.08);
    }

    // 2. Stepwise lyrical plucked melody with gentle breathing rhythm & soft echo
    const noteCount = mood === 'cave' ? 3 : mood === 'village' ? 5 : 4;
    const stepBase =
      mood === 'village' ? 0.42 : mood === 'night' || mood === 'cave' ? 0.68 : 0.52;

    let idx = Math.min(scale.length - 2, Math.max(1, 2 + (this.phraseIndex % 3)));
    let cursor = now + 0.18;

    for (let i = 0; i < noteCount; i++) {
      const freq =
        scale[Math.min(scale.length - 1, Math.max(0, idx))] * (mood === 'cave' ? 0.75 : 1.0);

      this.triggerSoftPluck(cursor, freq, mood, 1.0);
      // Airy soft echo repeat for lush chill depth
      if (i === noteCount - 1 || (mood === 'seaside' && i % 2 === 0) || mood === 'cave') {
        this.triggerSoftPluck(cursor + 0.42, freq, mood, 0.32);
      }

      // Smooth melodic contour: mostly gentle steps, occasional lyrical leap
      const r = Math.random();
      if (r < 0.42) idx += 1;
      else if (r < 0.78) idx -= 1;
      else if (r < 0.9) idx += 2;
      else idx -= 2;
      idx = Math.max(0, Math.min(scale.length - 1, idx));

      cursor += stepBase * (i === 1 && Math.random() > 0.5 ? 1.45 : 0.9 + Math.random() * 0.35);
    }
  }

  private triggerSoftPluck(start: number, freq: number, mood: MusicMood, gainScale: number): void {
    if (!this.ctx || !this.mixBus) return;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * (mood === 'night' ? 3.0 : 2.0), start);
    overGain.gain.setValueAtTime(mood === 'night' ? 0.08 : 0.11, start);
    overGain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

    filter.type = 'lowpass';
    filter.frequency.value = mood === 'night' ? 2800 : 2100;

    const decay = mood === 'cave' ? 3.4 : mood === 'night' ? 2.6 : 2.15;
    const peak = (mood === 'village' ? 0.034 : 0.03) * gainScale;

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.024);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);

    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);

    osc.start(start);
    overtone.start(start);
    osc.stop(start + decay + 0.06);
    overtone.stop(start + decay + 0.06);
  }

  /** Soft grass/pebble footstep or cute water splash */
  public playFootstep(isWater: boolean): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = isWater ? 'sine' : 'triangle';
    const baseFreq = isWater ? 270 + Math.random() * 130 : 120 + Math.random() * 32;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isWater ? baseFreq * 1.4 : 60, now + 0.065);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(isWater ? 0.03 : 0.02, now + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /** Warm wooden hull splash + cheerful chord when launching or boarding a boat */
  public playBoatLaunch(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.9;
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(980, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.34);

      const nGain = this.ctx!.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.065, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.mixBus!);
      src.start(now);
      src.stop(now + 0.38);
    }

    const notes = [329.63, 440.0, 523.25];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.065;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /** Gentle rhythmic water dip when rowing oars */
  public playOarStroke(): void {
    if (!this.isReady() || !this.pinkNoiseBuffer) return;
    const now = this.ctx!.currentTime;
    const src = this.ctx!.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = this.ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(440 + Math.random() * 110, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.32);

    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.034, now + 0.055);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus!);
    src.start(now);
    src.stop(now + 0.36);
  }

  /** Cute springy hop sound on jump */
  public playJump(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.036, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Soft cozy thump when touching down from a jump or glide */
  public playLand(impactSpeed: number): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const strength = Math.min(1, Math.max(0.25, impactSpeed / 16));
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.042 * strength, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Crisp tiny pebble/wood hand-hold tap while climbing a cliff */
  public playClimbHold(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = 'triangle';
    const f = 250 + Math.random() * 85;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.58, now + 0.055);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.03, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    osc.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** Cheerful little 2-note vault chirp when mantling over a cliff edge */
  public playMantle(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [330, 493.88];
    notes.forEach((f, i) => {
      const start = now + i * 0.075;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.032, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  /** Soft canvas whoosh when unfurling or folding the hang glider */
  public playGliderToggle(opened: boolean): void {
    if (!this.isReady() || !this.pinkNoiseBuffer) return;
    const now = this.ctx!.currentTime;

    const src = this.ctx!.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = this.ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(opened ? 280 : 640, now);
    filter.frequency.exponentialRampToValueAtTime(opened ? 740 : 240, now + 0.22);

    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(opened ? 0.085 : 0.06, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus!);
    src.start(now);
    src.stop(now + 0.28);
  }

  /** Friendly cute 2-note chime when a villager waves hello */
  public playVillagerGreeting(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const base = 460 + Math.random() * 140;
    const notes = [base, base * 1.25];
    notes.forEach((f, i) => {
      const start = now + i * 0.095;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, start + 0.1);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.032, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  /** Warm storybook arpeggio upon entering a village */
  public playVillageDiscoveryChime(): void {
    if (!this.isReady()) return;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    const now = this.ctx!.currentTime;
    notes.forEach((f, idx) => {
      const start = now + idx * 0.13;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.04, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.1);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 2.2);
    });
  }

  /** Cozy wooden stake thud + warm rising chord when pitching a camp */
  public playCampPitch(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [392.0, 493.88, 587.33];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.08;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  }

  /** Gentle descending wooden rustle when packing up camp */
  public playCampPack(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [523.25, 392.0];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.08;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  /** Soft dreamy descending lullaby chord as the traveler drifts off to sleep */
  public playRestLullaby(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [659.25, 587.33, 493.88, 392.0];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.19;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.042, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.35);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 1.45);
    });
  }

  /** Bright sunlit dawn chime + cheerful morning songbird trill upon waking */
  public playMorningWakeChime(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.12;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.044, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.9);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 2.0);
    });
    window.setTimeout(() => {
      if (this.isReady()) this.playCuteSongbird(false);
    }, 360);
  }

  /** Cozy ascending marimba bubble pop when opening a pocket panel or menu */
  public playUiPopOpen(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [440, 659.25];
    notes.forEach((f, i) => {
      const start = now + i * 0.055;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.92, start);
      osc.frequency.exponentialRampToValueAtTime(f, start + 0.045);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.044, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  /** Gentle descending wooden bubble tuck sound when hiding a panel or menu */
  public playUiPopClose(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [587.33, 415.3];
    notes.forEach((f, i) => {
      const start = now + i * 0.05;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.9, start + 0.06);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  /** Tactile soft wooden raindrop tap for switches, presets, and buttons */
  public playUiTap(pitchMult = 1): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const osc = this.ctx!.createOscillator();
    const harmonic = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();
    const hGain = this.ctx!.createGain();

    const base = 540 * pitchMult;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.14, now + 0.032);

    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(base * 2, now);
    hGain.gain.setValueAtTime(0.11, now);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.038, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    osc.connect(gain);
    harmonic.connect(hGain);
    hGain.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.11);
    harmonic.stop(now + 0.11);
  }

  /** Crisp papery map unfurl/fold rustle + soft bell chime */
  public playMapToggle(open: boolean): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(open ? 1150 : 1900, now);
      filter.frequency.exponentialRampToValueAtTime(open ? 2150 : 920, now + 0.14);

      const nGain = this.ctx!.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.055, now + 0.025);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.mixBus!);
      src.start(now);
      src.stop(now + 0.18);
    }

    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(open ? 587.33 : 493.88, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(open ? 739.99 : 392.0, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.036, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.mixBus!);
    osc.start(now + 0.02);
    osc.stop(now + 0.24);
  }

  /** Cheerful cozy Animal Crossing-style 3-note greeting chord when starting a conversation */
  public playDialogueOpen(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((f, i) => {
      const start = now + i * 0.055;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.04, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Playful melodic 3-syllable marimba babble when clicking a dialogue topic */
  public playDialogueTopic(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const baseIdx = 2 + Math.floor(Math.random() * 4);
    const offsets = [0, 1, Math.random() > 0.4 ? 2 : -1];
    offsets.forEach((off, i) => {
      const f = SCALE_PLAINS[Math.min(SCALE_PLAINS.length - 1, Math.max(0, baseIdx + off))];
      const start = now + i * 0.058;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.94, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, start + 0.045);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.034, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  /** Soft warm closing wave when ending conversation */
  public playDialogueClose(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [587.33, 440];
    notes.forEach((f, i) => {
      const start = now + i * 0.06;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.034, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  private isReady(): boolean {
    return (
      this.initialized &&
      this.enabled &&
      this.ctx !== null &&
      this.mixBus !== null &&
      this.ctx.state === 'running'
    );
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
