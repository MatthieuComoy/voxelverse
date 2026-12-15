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

import { BiomeId, FootstepSurface, NpcPersonality } from '../types';
import { isEchoingPoiProfile, PoiAmbienceProfile } from './poiAudioProfiles';

export interface NpcSpeechOptions {
  personality?: NpcPersonality;
  voiceSeed?: number;
  tone?: 'normal' | 'redirect' | 'dismissed';
  textLength?: number;
  isGreeting?: boolean;
  isFarewell?: boolean;
  pan?: number;
  volumeScale?: number;
}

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
  biome?: BiomeId;
  poiProfile?: PoiAmbienceProfile;
  poiProximity?: number;
  rainAmount?: number;
  stormAmount?: number;
  snowstormAmount?: number;
  windSpeed?: number;
  waterfallFactor?: number;
  /** Normalized depth below surface terrain (0 at entrance/surface, 1 at >=28m underground) */
  caveDepth?: number;
  /** True when exploring inside a mountain mine gallery or chamber */
  inMineTunnel?: boolean;
  /** Estimated subterranean chamber spaciousness (0 = narrow tunnel, 1 = vast natural cavern) */
  caveOpenness?: number;
  /** True when near an underground cave pool or cavern spring */
  nearSubterraneanWater?: boolean;
  /** Current driving speed (m/s) while riding in a caravan carriage */
  caravanSpeed?: number;
  /** Current cruising speed (m/s) while sailing aboard a grand packet ship */
  shipSpeed?: number;
  /** Current sailing speed (m/s) while gliding under sail in the player's own skiff */
  boatSailSpeed?: number;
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

// Warm sunlit Desert Phrygian / Hijaz-flavored scale
const SCALE_DESERT = [
  293.66, // D4
  311.13, // Eb4
  369.99, // F#4
  392.0, // G4
  440.0, // A4
  466.16, // Bb4
  587.33, // D5
  622.25, // Eb5
  739.99, // F#5
];

// Crystalline airy Tundra snow shimmer (C Lydian)
const SCALE_TUNDRA = [
  261.63, // C4
  293.66, // D4
  369.99, // F#4
  392.0, // G4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  783.99, // G5
];

// Spacious Dorian stone-chamber scale for ancient ruins & monuments
const SCALE_RUINS = [
  293.66, // D4
  329.63, // E4
  349.23, // F4
  440.0, // A4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  659.25, // E5
];

type MusicMood =
  | 'plains'
  | 'village'
  | 'seaside'
  | 'forest'
  | 'night'
  | 'cave'
  | 'desert'
  | 'tundra'
  | 'ruins';

export class ProceduralSoundscape {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private worldAcousticsBus: GainNode | null = null;
  private reverbInputBus: GainNode | null = null;
  private tunnelConvolver: ConvolverNode | null = null;
  private tunnelWetGain: GainNode | null = null;
  private cavernConvolver: ConvolverNode | null = null;
  private cavernWetGain: GainNode | null = null;
  private reverbToneFilter: BiquadFilterNode | null = null;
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

  // Biome & POI continuous environmental beds
  private desertWindGain: GainNode | null = null;
  private desertWindFilter: BiquadFilterNode | null = null;

  private arcticWindGain: GainNode | null = null;
  private arcticWindFilter: BiquadFilterNode | null = null;

  private ruinAirGain: GainNode | null = null;
  private ruinAirFilter: BiquadFilterNode | null = null;

  private caveSubDroneGain: GainNode | null = null;
  private caveSubDroneFilter: BiquadFilterNode | null = null;

  private poiTexGain: GainNode | null = null;
  private poiTexFilter: BiquadFilterNode | null = null;

  // Dynamic weather continuous beds (rain patter + howling storm/blizzard wind)
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private stormWindGain: GainNode | null = null;
  private stormWindFilter: BiquadFilterNode | null = null;

  // Spatial cascading mountain waterfall rush bed
  private waterfallGain: GainNode | null = null;
  private waterfallFilter: BiquadFilterNode | null = null;

  // Continuous vehicle beds (wooden carriage wheel rumble/gravel + sailing hull/canvas rush)
  private caravanRollGain: GainNode | null = null;
  private caravanRollFilter: BiquadFilterNode | null = null;
  private caravanGritGain: GainNode | null = null;
  private caravanGritFilter: BiquadFilterNode | null = null;
  private shipSailGain: GainNode | null = null;
  private shipSailFilter: BiquadFilterNode | null = null;

  private brownNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private volume = 0.6;
  private initialized = false;

  // Smooth internal environmental states
  private smoothForest = 0;
  private smoothCoast = 0;
  private smoothDesert = 0;
  private smoothArctic = 0;
  private smoothJungle = 0;
  private smoothPoiProx = 0;
  private activeEchoAmount = 0;
  private smoothCaveDepth = 0;
  private smoothCaveOpenness = 0.5;
  private smoothInMine = 0;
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
  private villageChatterTimer = 6.5;
  private wildlifeCallTimer = 13.0;
  private caravanCreakTimer = 2.4;
  private poiEventTimer = 3.4;
  private poiSecondaryTimer = 6.2;
  private desertGustTimer = 5.5;
  private jungleCallTimer = 6.8;
  private caveDripTimer = 1.4;
  private caveDistantAccentTimer = 4.6;
  private phraseIndex = 0;
  private footstepFlip = false;
  private hoofBeatIndex = 0;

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

        // World acoustics bus: dry direct path + parallel procedural stereo convolution reverb
        // (dynamically crossfades between tight mine tunnel IR & vast natural cavern IR)
        this.worldAcousticsBus = this.ctx.createGain();
        this.worldAcousticsBus.gain.value = 1.0;
        this.worldAcousticsBus.connect(this.mixBus);

        this.reverbInputBus = this.ctx.createGain();
        this.reverbInputBus.gain.value = 1.0;
        this.worldAcousticsBus.connect(this.reverbInputBus);

        this.reverbToneFilter = this.ctx.createBiquadFilter();
        this.reverbToneFilter.type = 'lowpass';
        this.reverbToneFilter.frequency.value = 2850;
        this.reverbToneFilter.Q.value = 0.55;
        this.reverbToneFilter.connect(this.mixBus);

        const sampleRate = this.ctx.sampleRate;

        // Build dual procedural stereo impulse responses for real-time acoustic reverb
        if (typeof this.ctx.createConvolver === 'function') {
          try {
            // A. Tight stone/timber mine tunnel & ruin gallery IR (~1.55s)
            this.tunnelConvolver = this.ctx.createConvolver();
            this.tunnelConvolver.normalize = false;
            this.tunnelConvolver.buffer = this.createProceduralReverbIR(
              sampleRate,
              1.55,
              3.55,
              16,
              0.014,
              0.072,
              0.52,
              0.42
            );
            this.tunnelWetGain = this.ctx.createGain();
            this.tunnelWetGain.gain.value = 0;
            this.reverbInputBus.connect(this.tunnelConvolver);
            this.tunnelConvolver.connect(this.tunnelWetGain);
            this.tunnelWetGain.connect(this.reverbToneFilter);

            // B. Vast echoing subterranean cavern / grotto IR (~3.1s)
            this.cavernConvolver = this.ctx.createConvolver();
            this.cavernConvolver.normalize = false;
            this.cavernConvolver.buffer = this.createProceduralReverbIR(
              sampleRate,
              3.1,
              2.05,
              22,
              0.032,
              0.145,
              0.82,
              0.62
            );
            this.cavernWetGain = this.ctx.createGain();
            this.cavernWetGain.gain.value = 0;
            this.reverbInputBus.connect(this.cavernConvolver);
            this.cavernConvolver.connect(this.cavernWetGain);
            this.cavernWetGain.connect(this.reverbToneFilter);
          } catch {
            // Convolver unavailable — fall back gracefully to dry worldAcousticsBus
            this.tunnelConvolver = null;
            this.tunnelWetGain = null;
            this.cavernConvolver = null;
            this.cavernWetGain = null;
          }
        }

        // Build seamless 4-second brown & pink noise buffers (normalized to calm amplitude)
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

        // 5. Desert Dune Wind & Dry Sand Whisper Bed
        const desertSrc = this.ctx.createBufferSource();
        desertSrc.buffer = this.pinkNoiseBuffer;
        desertSrc.loop = true;

        this.desertWindFilter = this.ctx.createBiquadFilter();
        this.desertWindFilter.type = 'bandpass';
        this.desertWindFilter.frequency.value = 520;
        this.desertWindFilter.Q.value = 1.65;

        this.desertWindGain = this.ctx.createGain();
        this.desertWindGain.gain.value = 0;

        desertSrc.connect(this.desertWindFilter);
        this.desertWindFilter.connect(this.desertWindGain);
        this.desertWindGain.connect(this.mixBus);
        desertSrc.start();

        // 6. Arctic Tundra Frost Wind Bed (whistling high-Q crystalline breeze)
        const arcticSrc = this.ctx.createBufferSource();
        arcticSrc.buffer = this.pinkNoiseBuffer;
        arcticSrc.loop = true;

        this.arcticWindFilter = this.ctx.createBiquadFilter();
        this.arcticWindFilter.type = 'bandpass';
        this.arcticWindFilter.frequency.value = 640;
        this.arcticWindFilter.Q.value = 3.1;

        this.arcticWindGain = this.ctx.createGain();
        this.arcticWindGain.gain.value = 0;

        arcticSrc.connect(this.arcticWindFilter);
        this.arcticWindFilter.connect(this.arcticWindGain);
        this.arcticWindGain.connect(this.mixBus);
        arcticSrc.start();

        // 7. Hollow Ruin / Stone Chamber Air Resonance Bed
        const ruinSrc = this.ctx.createBufferSource();
        ruinSrc.buffer = this.brownNoiseBuffer;
        ruinSrc.loop = true;

        this.ruinAirFilter = this.ctx.createBiquadFilter();
        this.ruinAirFilter.type = 'bandpass';
        this.ruinAirFilter.frequency.value = 175;
        this.ruinAirFilter.Q.value = 2.6;

        this.ruinAirGain = this.ctx.createGain();
        this.ruinAirGain.gain.value = 0;

        ruinSrc.connect(this.ruinAirFilter);
        this.ruinAirFilter.connect(this.ruinAirGain);
        this.ruinAirGain.connect(this.mixBus);
        ruinSrc.start();

        // 8. Morphing POI Local Texture Bed (hot spring steam, oasis trickle, bees, jungle cicadas, windmill sails)
        const poiTexSrc = this.ctx.createBufferSource();
        poiTexSrc.buffer = this.pinkNoiseBuffer;
        poiTexSrc.loop = true;

        this.poiTexFilter = this.ctx.createBiquadFilter();
        this.poiTexFilter.type = 'bandpass';
        this.poiTexFilter.frequency.value = 900;
        this.poiTexFilter.Q.value = 1.4;

        this.poiTexGain = this.ctx.createGain();
        this.poiTexGain.gain.value = 0;

        poiTexSrc.connect(this.poiTexFilter);
        this.poiTexFilter.connect(this.poiTexGain);
        this.poiTexGain.connect(this.mixBus);
        poiTexSrc.start();

        // 9. Dynamic Rain Shower / Downpour Patter Bed (filtered pink noise)
        const rainSrc = this.ctx.createBufferSource();
        rainSrc.buffer = this.pinkNoiseBuffer;
        rainSrc.loop = true;

        this.rainFilter = this.ctx.createBiquadFilter();
        this.rainFilter.type = 'bandpass';
        this.rainFilter.frequency.value = 1450;
        this.rainFilter.Q.value = 0.55;

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0;

        rainSrc.connect(this.rainFilter);
        this.rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.mixBus);
        rainSrc.start();

        // 10. Storm Squall & Alpine Blizzard Howling Wind Bed
        const stormWindSrc = this.ctx.createBufferSource();
        stormWindSrc.buffer = this.brownNoiseBuffer;
        stormWindSrc.loop = true;

        this.stormWindFilter = this.ctx.createBiquadFilter();
        this.stormWindFilter.type = 'bandpass';
        this.stormWindFilter.frequency.value = 340;
        this.stormWindFilter.Q.value = 1.85;

        this.stormWindGain = this.ctx.createGain();
        this.stormWindGain.gain.value = 0;

        stormWindSrc.connect(this.stormWindFilter);
        this.stormWindFilter.connect(this.stormWindGain);
        this.stormWindGain.connect(this.mixBus);
        stormWindSrc.start();

        // Continuous spatial mountain waterfall roar & misty spray hiss
        const waterfallSrc = this.ctx.createBufferSource();
        waterfallSrc.buffer = this.pinkNoiseBuffer;
        waterfallSrc.loop = true;

        this.waterfallFilter = this.ctx.createBiquadFilter();
        this.waterfallFilter.type = 'bandpass';
        this.waterfallFilter.frequency.value = 540;
        this.waterfallFilter.Q.value = 0.55;

        this.waterfallGain = this.ctx.createGain();
        this.waterfallGain.gain.value = 0;

        waterfallSrc.connect(this.waterfallFilter);
        this.waterfallFilter.connect(this.waterfallGain);
        this.waterfallGain.connect(this.mixBus);
        waterfallSrc.start();

        // 11. Deep Subterranean Cavern & Mine Tunnel Air Pressure Resonance Bed
        const caveSubSrc = this.ctx.createBufferSource();
        caveSubSrc.buffer = this.brownNoiseBuffer;
        caveSubSrc.loop = true;

        this.caveSubDroneFilter = this.ctx.createBiquadFilter();
        this.caveSubDroneFilter.type = 'lowpass';
        this.caveSubDroneFilter.frequency.value = 96;
        this.caveSubDroneFilter.Q.value = 1.35;

        this.caveSubDroneGain = this.ctx.createGain();
        this.caveSubDroneGain.gain.value = 0;

        caveSubSrc.connect(this.caveSubDroneFilter);
        this.caveSubDroneFilter.connect(this.caveSubDroneGain);
        this.caveSubDroneGain.connect(this.mixBus);
        caveSubSrc.start();

        // 12. Continuous Caravan Wagon Rolling Wheel Rumble + Gravel Tire Crunch Beds
        const caravanRollSrc = this.ctx.createBufferSource();
        caravanRollSrc.buffer = this.brownNoiseBuffer;
        caravanRollSrc.loop = true;

        this.caravanRollFilter = this.ctx.createBiquadFilter();
        this.caravanRollFilter.type = 'bandpass';
        this.caravanRollFilter.frequency.value = 145;
        this.caravanRollFilter.Q.value = 1.25;

        this.caravanRollGain = this.ctx.createGain();
        this.caravanRollGain.gain.value = 0;

        caravanRollSrc.connect(this.caravanRollFilter);
        this.caravanRollFilter.connect(this.caravanRollGain);
        this.caravanRollGain.connect(this.mixBus);
        caravanRollSrc.start();

        const caravanGritSrc = this.ctx.createBufferSource();
        caravanGritSrc.buffer = this.pinkNoiseBuffer;
        caravanGritSrc.loop = true;

        this.caravanGritFilter = this.ctx.createBiquadFilter();
        this.caravanGritFilter.type = 'bandpass';
        this.caravanGritFilter.frequency.value = 980;
        this.caravanGritFilter.Q.value = 1.1;

        this.caravanGritGain = this.ctx.createGain();
        this.caravanGritGain.gain.value = 0;

        caravanGritSrc.connect(this.caravanGritFilter);
        this.caravanGritFilter.connect(this.caravanGritGain);
        this.caravanGritGain.connect(this.mixBus);
        caravanGritSrc.start();

        // 13. Continuous Sailing Hull Wake & Billowing Sail Canvas Bed
        const shipSailSrc = this.ctx.createBufferSource();
        shipSailSrc.buffer = this.pinkNoiseBuffer;
        shipSailSrc.loop = true;

        this.shipSailFilter = this.ctx.createBiquadFilter();
        this.shipSailFilter.type = 'bandpass';
        this.shipSailFilter.frequency.value = 460;
        this.shipSailFilter.Q.value = 0.85;

        this.shipSailGain = this.ctx.createGain();
        this.shipSailGain.gain.value = 0;

        shipSailSrc.connect(this.shipSailFilter);
        this.shipSailFilter.connect(this.shipSailGain);
        this.shipSailGain.connect(this.mixBus);
        shipSailSrc.start();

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

  /**
   * Synthesize a stereo procedural acoustic Impulse Response (IR) for real-time ConvolverNode reverb.
   * Combines discrete specular rock/wall early reflections (with stereo interaural time offsets)
   * and an exponentially decaying diffused late tail with progressive air & stone HF damping.
   */
  private createProceduralReverbIR(
    sampleRate: number,
    durationSec: number,
    decayRate: number,
    earlyReflCount: number,
    earlyMinSec: number,
    earlyMaxSec: number,
    stereoSpread: number,
    hfDampAmount: number
  ): AudioBuffer {
    const length = Math.max(1024, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx!.createBuffer(2, length, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    // Deterministic LCG PRNG so IRs always sound balanced and clean across sessions
    let seed = Math.floor(durationSec * 10000) ^ (earlyReflCount * 7919) ^ 0x51a7c3;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    // 1. Discrete early reflections (stone wall, ceiling, & floor slapbacks)
    for (let r = 0; r < earlyReflCount; r++) {
      const frac = r / Math.max(1, earlyReflCount - 1);
      const baseSec =
        earlyMinSec + (earlyMaxSec - earlyMinSec) * (frac * 0.78 + nextRand() * 0.22);
      const amp = (0.48 - frac * 0.28) * (0.78 + nextRand() * 0.44);
      const signL = r % 2 === 0 ? 1 : -1;
      const signR = r % 3 === 0 ? -1 : 1;

      // Subtle interaural delay between L/R ears (1..6ms) for spacious stereo rock width
      const itdSec = (nextRand() * 2 - 1) * 0.0055 * stereoSpread;
      const idxL = Math.max(1, Math.min(length - 8, Math.floor((baseSec + Math.max(0, itdSec)) * sampleRate)));
      const idxR = Math.max(1, Math.min(length - 8, Math.floor((baseSec + Math.max(0, -itdSec)) * sampleRate)));

      const panBias = (nextRand() * 2 - 1) * 0.35 * stereoSpread;
      const gainL = amp * (1 - panBias) * signL;
      const gainR = amp * (1 + panBias) * signR;

      // Spread each reflection over a 4-sample warm stone micro-kernel (avoids metallic ringing)
      const kernel = [0.22, 0.56, 0.32, 0.12];
      for (let k = 0; k < kernel.length; k++) {
        left[idxL + k] += gainL * kernel[k];
        right[idxR + k] += gainR * kernel[k];
      }
    }

    // 2. Diffused dense stereo late tail with progressive time-varying low-pass air absorption
    const tailStartIdx = Math.floor(earlyMinSec * 1.15 * sampleRate);
    const fadeInSamples = Math.max(64, Math.floor(0.032 * sampleRate));
    let lpL = 0;
    let lpR = 0;
    let dcL = 0;
    let dcR = 0;

    for (let i = tailStartIdx; i < length; i++) {
      const tNorm = (i - tailStartIdx) / Math.max(1, length - tailStartIdx);
      const attack = i - tailStartIdx < fadeInSamples ? (i - tailStartIdx) / fadeInSamples : 1.0;
      const env = attack * Math.exp(-decayRate * tNorm * (0.85 + 0.35 * tNorm));

      // Decorrelated stereo white excitations with slight cross-feed for natural room cohesion
      const wL = nextRand() * 2 - 1;
      const wR = nextRand() * 2 - 1;
      const mixCross = (1 - stereoSpread) * 0.38;
      const rawL = wL * (1 - mixCross) + wR * mixCross;
      const rawR = wR * (1 - mixCross) + wL * mixCross;

      // Progressive HF damping: high frequencies decay faster than warm mid-low stone resonance
      const dampCoeff = Math.min(0.94, 0.28 + hfDampAmount * 0.42 + tNorm * 0.34);
      lpL = lpL * dampCoeff + rawL * (1 - dampCoeff);
      lpR = lpR * dampCoeff + rawR * (1 - dampCoeff);

      // Gentle 1-pole DC / sub-rumble blocker so convolution never builds up mud
      dcL = dcL * 0.996 + lpL * 0.004;
      dcR = dcR * 0.996 + lpR * 0.004;

      left[i] += (lpL - dcL) * env * 0.42;
      right[i] += (lpR - dcR) * env * 0.42;
    }

    // Smooth tail end to zero over final 40ms
    const endFade = Math.min(Math.floor(0.04 * sampleRate), Math.floor(length / 6));
    for (let i = 0; i < endFade; i++) {
      const f = 1 - i / endFade;
      const idx = length - endFade + i;
      left[idx] *= f;
      right[idx] *= f;
    }

    // RMS-normalize IR to consistent loudness so tunnel & cavern convolvers blend seamlessly
    let sumSq = 0;
    for (let i = 0; i < length; i++) {
      sumSq += left[i] * left[i] + right[i] * right[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, length * 2));
    const targetRms = 0.042;
    const normScale = rms > 1e-6 ? Math.min(2.4, targetRms / rms) : 1.0;
    for (let i = 0; i < length; i++) {
      left[i] = Math.max(-0.95, Math.min(0.95, left[i] * normScale));
      right[i] = Math.max(-0.95, Math.min(0.95, right[i] * normScale));
    }

    return buffer;
  }

  /**
   * Route an acoustic event with stereo panning and configurable dry/wet reverb balance.
   * Falls back gracefully if StereoPannerNode is unavailable in the host AudioContext.
   */
  private routeSpatialAcoustic(
    sourceNode: AudioNode,
    pan: number,
    dryLevel: number,
    reverbSendLevel: number
  ): void {
    if (!this.ctx || !this.mixBus) return;
    let outNode: AudioNode = sourceNode;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      sourceNode.connect(panner);
      outNode = panner;
    }
    if (dryLevel > 0.001) {
      const dryGain = this.ctx.createGain();
      dryGain.gain.value = dryLevel;
      outNode.connect(dryGain);
      dryGain.connect(this.mixBus);
    }
    if (reverbSendLevel > 0.001 && this.reverbInputBus) {
      const wetSend = this.ctx.createGain();
      wetSend.gain.value = reverbSendLevel;
      outNode.connect(wetSend);
      wetSend.connect(this.reverbInputBus);
    }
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
      biome = BiomeId.GRASSY_PLAINS,
      poiProfile = 'none',
      poiProximity = 0,
      rainAmount = 0,
      stormAmount = 0,
      snowstormAmount = 0,
      windSpeed = 3.2,
      waterfallFactor = 0,
      caveDepth = isInCave ? 0.55 : 0,
      inMineTunnel = false,
      caveOpenness = inMineTunnel ? 0.3 : 0.72,
      nearSubterraneanWater = false,
      caravanSpeed = 0,
      shipSpeed = 0,
      boatSailSpeed = 0,
    } = ctxState;

    // Smoothly blend biome & POI intensities so crossing edges feels organic
    const blendRate = Math.min(1, dt * 1.4);
    this.smoothForest += (Math.max(0, Math.min(1, forestFactor)) - this.smoothForest) * blendRate;
    this.smoothCoast += (Math.max(0, Math.min(1, coastalFactor)) - this.smoothCoast) * blendRate;

    const targetDesert =
      biome === BiomeId.GOLDEN_DESERT
        ? 1.0
        : biome === BiomeId.SUNBAKED_SAVANNA
          ? 0.42
          : poiProfile === 'desert_monument'
            ? poiProximity * 0.9
            : 0;
    const targetArctic =
      biome === BiomeId.FROZEN_TUNDRA || biome === BiomeId.ALPINE_PEAKS
        ? 1.0
        : biome === BiomeId.ROCKY_MOUNTAINS && altitude > 64
          ? 0.65
          : poiProfile === 'frozen_ship' || poiProfile === 'crystal_aurora'
            ? poiProximity * 0.65
            : 0;
    const targetJungle =
      biome === BiomeId.TROPICAL_JUNGLE
        ? 1.0
        : poiProfile === 'jungle_temple'
          ? poiProximity * 0.85
          : 0;

    this.smoothDesert += (targetDesert - this.smoothDesert) * blendRate;
    this.smoothArctic += (targetArctic - this.smoothArctic) * blendRate;
    this.smoothJungle += (targetJungle - this.smoothJungle) * blendRate;
    this.smoothPoiProx +=
      (Math.max(0, Math.min(1, poiProximity)) - this.smoothPoiProx) * Math.min(1, dt * 2.0);

    const clampedCaveDepth = isInCave ? Math.max(0.15, Math.min(1, caveDepth)) : Math.max(0, Math.min(0.4, caveDepth));
    const clampedOpenness = Math.max(0, Math.min(1, caveOpenness));
    this.smoothCaveDepth += (clampedCaveDepth - this.smoothCaveDepth) * Math.min(1, dt * 2.2);
    this.smoothCaveOpenness += (clampedOpenness - this.smoothCaveOpenness) * Math.min(1, dt * 1.8);
    this.smoothInMine += ((inMineTunnel ? 1 : 0) - this.smoothInMine) * Math.min(1, dt * 2.0);

    const isEchoPoi = isEchoingPoiProfile(poiProfile);
    const targetEcho = isInCave
      ? 0.72 + this.smoothCaveDepth * 0.28
      : isEchoPoi
        ? this.smoothPoiProx * 0.92
        : 0;
    this.activeEchoAmount += (targetEcho - this.activeEchoAmount) * Math.min(1, dt * 2.4);

    // Real-time procedural stereo reverb crossfade (tight mine tunnel IR <-> vast natural cavern IR)
    const reverbStrength = isInCave
      ? 0.56 + this.smoothCaveDepth * 0.44
      : isEchoPoi
        ? this.activeEchoAmount * 0.62
        : 0;
    const cavernMix = isInCave
      ? 0.22 + this.smoothCaveOpenness * 0.78
      : poiProfile === 'ruin_echo' || poiProfile === 'desert_monument'
        ? 0.35
        : 0.18;
    const tunnelMix = 1.0 - cavernMix * 0.68;

    this.tunnelWetGain?.gain.setTargetAtTime(reverbStrength * tunnelMix * 0.78, now, 0.32);
    this.cavernWetGain?.gain.setTargetAtTime(reverbStrength * cavernMix * 0.95, now, 0.35);
    const targetReverbTone = isInCave
      ? 2150 + (1 - this.smoothCaveOpenness) * 1150 + this.smoothInMine * 350
      : 3200;
    this.reverbToneFilter?.frequency.setTargetAtTime(targetReverbTone, now, 0.35);

    const caveDamp = isInCave ? Math.max(0.08, 0.26 - this.smoothCaveDepth * 0.18) : 1.0;

    // 1. Calm, Soft Breeze / Altitude Wind Bed
    const altBoost = Math.max(0, Math.min(1, (altitude - 34) / 55));
    const glideBoost = isGliding ? 0.45 + Math.min(0.45, speed / 28) : 0;
    const forestWindShield = 1 - this.smoothForest * 0.35;
    const villageWindShield = inVillage ? 0.72 : 1.0;
    const beaconWindBoost = poiProfile === 'beacon_tower' ? this.smoothPoiProx * 0.35 : 0;

    const targetWindFreq = isInCave
      ? 130
      : 195 + altBoost * 165 + glideBoost * 240 + beaconWindBoost * 140;
    const targetWindGain =
      (0.015 + altBoost * 0.045 + glideBoost * 0.068 + beaconWindBoost * 0.032) *
      caveDamp *
      forestWindShield *
      villageWindShield;

    this.windFilter?.frequency.setTargetAtTime(targetWindFreq, now, 0.28);
    this.windGain?.gain.setTargetAtTime(targetWindGain, now, 0.28);

    // 1b. Desert Dune Wind & Shifting Sand Whisper
    const duneGust =
      0.5 +
      0.34 * Math.sin(this.waveClock * 0.41) +
      0.16 * Math.sin(this.waveClock * 0.89 + 1.4);
    const desertMonumentBoost = poiProfile === 'desert_monument' ? 1 + this.smoothPoiProx * 0.45 : 1;
    const desertAmt = this.smoothDesert * caveDamp * (inVillage ? 0.55 : 1.0);
    this.desertWindFilter?.frequency.setTargetAtTime(360 + duneGust * 520, now, 0.32);
    this.desertWindGain?.gain.setTargetAtTime(
      desertAmt * (0.012 + duneGust * 0.034) * desertMonumentBoost,
      now,
      0.34
    );

    // 1c. Arctic Frost Wind (whistling cold air across tundra & high peaks)
    const frostGust =
      0.5 +
      0.36 * Math.sin(this.waveClock * 0.53 + 0.6) +
      0.14 * Math.sin(this.waveClock * 1.11 + 2.1);
    const arcticAmt = this.smoothArctic * caveDamp * (inVillage ? 0.55 : 1.0);
    this.arcticWindFilter?.frequency.setTargetAtTime(470 + frostGust * 380, now, 0.28);
    this.arcticWindGain?.gain.setTargetAtTime(arcticAmt * (0.009 + frostGust * 0.025), now, 0.32);

    // 1d. Hollow Ruin / Stone Chamber Resonance Bed + Deep Subterranean Air Pressure
    const ruinPulse = 0.5 + 0.5 * Math.sin(this.waveClock * 0.37 + 0.4);
    const cavernAirFreq = isInCave
      ? 122 + (1 - this.smoothCaveOpenness) * 58 + ruinPulse * 46
      : 148 + ruinPulse * 85;
    this.ruinAirFilter?.frequency.setTargetAtTime(cavernAirFreq, now, 0.35);
    this.ruinAirGain?.gain.setTargetAtTime(
      this.activeEchoAmount * (0.018 + ruinPulse * 0.022),
      now,
      0.35
    );

    const subBreath = 0.5 + 0.5 * Math.sin(this.waveClock * 0.24 + 1.2);
    const targetSubGain = isInCave
      ? (0.008 + this.smoothCaveDepth * 0.016) * (0.8 + subBreath * 0.35)
      : 0;
    this.caveSubDroneFilter?.frequency.setTargetAtTime(
      76 + (1 - this.smoothCaveOpenness) * 28 + subBreath * 14,
      now,
      0.42
    );
    this.caveSubDroneGain?.gain.setTargetAtTime(targetSubGain, now, 0.42);

    // 1e. Dynamic POI Local Texture Bed (hot springs, oasis, bees, windmill sails, tropical cicadas)
    let poiTexFreq = 900;
    let poiTexQ = 1.4;
    let poiTexTargetGain = 0;
    if (!isInCave) {
      if (poiProfile === 'hot_spring' && this.smoothPoiProx > 0.05) {
        const steamWave = 0.5 + 0.5 * Math.sin(this.waveClock * 0.85);
        poiTexFreq = 640 + steamWave * 340;
        poiTexQ = 1.1;
        poiTexTargetGain = this.smoothPoiProx * (0.018 + steamWave * 0.022);
      } else if (poiProfile === 'oasis_spring' && this.smoothPoiProx > 0.05) {
        const trickle = 0.5 + 0.5 * Math.sin(this.waveClock * 2.2);
        poiTexFreq = 1120 + trickle * 460;
        poiTexQ = 1.6;
        poiTexTargetGain = this.smoothPoiProx * (0.016 + trickle * 0.014);
      } else if (poiProfile === 'apiary_meadow' && this.smoothPoiProx > 0.05 && nightFactor < 0.55) {
        const buzz = 0.5 + 0.5 * Math.sin(this.waveClock * 1.45);
        poiTexFreq = 225 + buzz * 58;
        poiTexQ = 4.2;
        poiTexTargetGain = this.smoothPoiProx * (0.024 + buzz * 0.016) * (1 - nightFactor * 0.7);
      } else if (poiProfile === 'windmill_farm' && this.smoothPoiProx > 0.05) {
        // Gentle rhythmic whoosh of turning wooden windmill sails (~3.5s cycle)
        const sailWhoosh = Math.pow(0.5 + 0.5 * Math.sin(this.waveClock * 1.8), 2);
        poiTexFreq = 310 + sailWhoosh * 240;
        poiTexQ = 1.3;
        poiTexTargetGain = this.smoothPoiProx * (0.008 + sailWhoosh * 0.028);
      } else if (this.smoothJungle > 0.15 && nightFactor < 0.5) {
        const cicada = 0.5 + 0.5 * Math.sin(this.waveClock * 1.15);
        poiTexFreq = 3850 + cicada * 420;
        poiTexQ = 2.6;
        poiTexTargetGain = this.smoothJungle * (0.0045 + cicada * 0.006) * (1 - nightFactor * 0.7);
      }
    }
    this.poiTexFilter?.frequency.setTargetAtTime(poiTexFreq, now, 0.25);
    this.poiTexFilter?.Q.setTargetAtTime(poiTexQ, now, 0.25);
    this.poiTexGain?.gain.setTargetAtTime(poiTexTargetGain, now, 0.28);

    // 2. Spatial Babbling River & Roaring Mountain Waterfalls
    const riverAmt = Math.min(1, Math.max(0, riverFactor)) * (1 - this.smoothCoast * 0.65);
    const ripple = 760 + Math.sin(now * 2.1) * 120 + Math.sin(now * 4.3) * 60;
    this.riverFilter?.frequency.setTargetAtTime(ripple, now, 0.2);
    this.riverGain?.gain.setTargetAtTime(riverAmt * 0.075 * caveDamp, now, 0.28);

    const wfAmt = Math.min(1, Math.max(0, waterfallFactor));
    const wfSurge = 0.5 + 0.34 * Math.sin(this.waveClock * 0.92) + 0.16 * Math.sin(this.waveClock * 2.15 + 0.7);
    this.waterfallFilter?.frequency.setTargetAtTime(
      430 + wfAmt * 340 + wfSurge * 120,
      now,
      0.22
    );
    this.waterfallGain?.gain.setTargetAtTime(
      wfAmt * (0.095 + wfSurge * 0.035) * caveDamp,
      now,
      0.25
    );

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

    // 4b. Dynamic Weather Audio Beds (rolling rain patter + howling thunderstorm/blizzard squalls)
    const clampedRain = Math.max(0, Math.min(1, rainAmount));
    const clampedStorm = Math.max(0, Math.min(1, stormAmount));
    const clampedSnow = Math.max(0, Math.min(1, snowstormAmount));
    const weatherDamp = isInCave ? 0.20 : 1.0;

    // Gentle rain feels warm & cozy; downpour/thunderstorm opens upper frequencies
    const rainShimmer = 0.5 + 0.32 * Math.sin(this.waveClock * 0.47) + 0.18 * Math.sin(this.waveClock * 1.13);
    const rainFreq = isInCave
      ? 420
      : 1050 + clampedRain * 520 + clampedStorm * 480 + rainShimmer * 220;
    const rainTargetGain =
      (clampedRain * 0.095 + clampedStorm * 0.045) * weatherDamp * (0.86 + rainShimmer * 0.22);
    this.rainFilter?.frequency.setTargetAtTime(rainFreq, now, 0.28);
    this.rainGain?.gain.setTargetAtTime(rainTargetGain, now, 0.30);

    // Storm & alpine snowstorm wind gusts (higher-Q whistling howl during snowstorms, deep gusting roar in thunderstorms)
    const stormSquall =
      0.5 +
      0.34 * Math.sin(this.waveClock * 0.54 + 0.8) +
      0.16 * Math.sin(this.waveClock * 1.29 + 2.3);
    const windExcess = Math.max(0, Math.min(1, (windSpeed - 5.0) / 11.0));
    const stormWindStrength = Math.max(clampedStorm * 0.88, clampedSnow * 0.96, windExcess * 0.45);
    const stormWindFreq = isInCave
      ? 145
      : clampedSnow > clampedStorm
        ? 410 + stormSquall * 390 // Eerie whistling alpine blizzard howl
        : 220 + stormSquall * 260; // Deep rolling rainstorm gusts
    const stormWindQ = clampedSnow > clampedStorm ? 2.6 : 1.35;
    this.stormWindFilter?.frequency.setTargetAtTime(stormWindFreq, now, 0.26);
    this.stormWindFilter?.Q.setTargetAtTime(stormWindQ, now, 0.35);
    this.stormWindGain?.gain.setTargetAtTime(
      stormWindStrength * (0.024 + stormSquall * 0.068) * weatherDamp,
      now,
      0.30
    );

    // 4c. Continuous Carriage Wheel Rumble & Road Gravel Bed + Sailing Hull/Canvas Rush
    const caravanNorm = Math.max(0, Math.min(1, caravanSpeed / 15.8));
    const wheelBounce =
      0.72 +
      0.18 * Math.sin(this.waveClock * (6.5 + caravanNorm * 9.5)) +
      0.1 * Math.sin(this.waveClock * 15.2 + 0.9);
    this.caravanRollFilter?.frequency.setTargetAtTime(
      105 + caravanNorm * 85 + wheelBounce * 26,
      now,
      0.12
    );
    this.caravanRollGain?.gain.setTargetAtTime(
      caravanNorm > 0.05 ? (0.048 + caravanNorm * 0.075) * wheelBounce : 0,
      now,
      0.14
    );
    this.caravanGritFilter?.frequency.setTargetAtTime(
      760 + caravanNorm * 580 + wheelBounce * 160,
      now,
      0.12
    );
    this.caravanGritGain?.gain.setTargetAtTime(
      caravanNorm > 0.05 ? (0.014 + caravanNorm * 0.032) * wheelBounce : 0,
      now,
      0.14
    );
    if (caravanNorm > 0.18) {
      this.caravanCreakTimer -= dt;
      if (this.caravanCreakTimer <= 0) {
        this.caravanCreakTimer = 2.0 + Math.random() * 2.8;
        this.playCaravanAxleCreak(0.65 + caravanNorm * 0.45);
      }
    }

    const sailNorm = Math.max(
      Math.min(1, shipSpeed / 20.5),
      Math.min(0.85, boatSailSpeed / 12.0)
    );
    const sailWave = 0.78 + 0.22 * Math.sin(this.waveClock * 1.45);
    this.shipSailFilter?.frequency.setTargetAtTime(
      340 + sailNorm * 420 + sailWave * 110,
      now,
      0.18
    );
    this.shipSailGain?.gain.setTargetAtTime(
      sailNorm > 0.08 ? (0.026 + sailNorm * 0.058) * sailWave : 0,
      now,
      0.2
    );

    const heavyWeatherQuiet = clampedRain > 0.35 || clampedSnow > 0.28;

    // 5. Daytime Meadow & Forest Songbirds (quieter in storms, barren desert, or frozen tundra unless at an oasis!)
    const birdAllowed =
      !isInCave &&
      !heavyWeatherQuiet &&
      nightFactor < 0.45 &&
      altitude < 66 &&
      this.smoothCoast < 0.78 &&
      ((this.smoothDesert < 0.55 && this.smoothArctic < 0.55) || poiProfile === 'oasis_spring');
    if (birdAllowed) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        const forestBonus = this.smoothForest > 0.35 || poiProfile === 'oasis_spring' ? 0.78 : 1.0;
        this.birdTimer = (4.2 + Math.random() * 5.8) * forestBonus;
        if (this.smoothForest > 0.4 && Math.random() < 0.34) {
          this.playForestCuckoo();
        } else {
          this.playCuteSongbird(this.smoothForest > 0.35);
        }
      }
    }

    // 5b. Desert Shifting Sand Gusts (wind sweeping over golden dunes)
    if (!isInCave && this.smoothDesert > 0.35) {
      this.desertGustTimer -= dt;
      if (this.desertGustTimer <= 0) {
        this.desertGustTimer = 5.5 + Math.random() * 7.5;
        this.playDesertSandGust(this.smoothDesert);
      }
    }

    // 5c. Tropical Jungle Exotic Birds & Evening Tree Frogs
    if (!isInCave && !heavyWeatherQuiet && this.smoothJungle > 0.35) {
      this.jungleCallTimer -= dt;
      if (this.jungleCallTimer <= 0) {
        this.jungleCallTimer = 6.2 + Math.random() * 7.8;
        this.playJungleExoticCall(this.smoothJungle, nightFactor > 0.42);
      }
    }

    // 6. Soft Woodland Woodpecker (deep forests during daytime)
    if (!isInCave && !heavyWeatherQuiet && nightFactor < 0.4 && this.smoothForest > 0.45 && !inVillage) {
      this.woodpeckerTimer -= dt;
      if (this.woodpeckerTimer <= 0) {
        this.woodpeckerTimer = 18 + Math.random() * 18;
        this.playWoodpecker();
      }
    }

    // 7. Distant Calm Seagulls (seaside daytime)
    if (!isInCave && !heavyWeatherQuiet && nightFactor < 0.45 && this.smoothCoast > 0.35) {
      this.seagullTimer -= dt;
      if (this.seagullTimer <= 0) {
        this.seagullTimer = 11 + Math.random() * 14;
        this.playDistantSeagull(this.smoothCoast);
      }
    }

    // 8. Calm Woodland Owl at Night
    if (!isInCave && !heavyWeatherQuiet && nightFactor > 0.42 && this.smoothForest > 0.35) {
      this.owlTimer -= dt;
      if (this.owlTimer <= 0) {
        this.owlTimer = 16 + Math.random() * 16;
        this.playNightOwl(nightFactor);
      }
    }

    // 9. Cozy Evening & Night Crickets (skip storms & frozen arctic tundra)
    if (
      !isInCave &&
      !heavyWeatherQuiet &&
      nightFactor > 0.35 &&
      altitude < 58 &&
      this.smoothCoast < 0.72 &&
      this.smoothArctic < 0.55
    ) {
      this.cricketTimer -= dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 2.1 + Math.random() * 3.0;
        this.playCozyCricket(nightFactor);
      }
    }

    // 10. Warm Campfire / Village Hearth Crackles (also at POI camps & beacons!)
    const poiHasFlame =
      (poiProfile === 'camp_caravan' || poiProfile === 'beacon_tower') && this.smoothPoiProx > 0.32;
    if (nearCampfire || poiHasFlame || (inVillage && nightFactor > 0.22)) {
      this.hearthTimer -= dt;
      if (this.hearthTimer <= 0) {
        this.hearthTimer = nearCampfire
          ? 0.35 + Math.random() * 0.75
          : poiHasFlame
            ? 0.55 + Math.random() * 1.1
            : 1.1 + Math.random() * 1.6;
        this.playHearthCrackle(nearCampfire ? 1.0 : poiHasFlame ? 0.75 * this.smoothPoiProx : 0.55);
      }
    }

    // 10b. Bespoke Point-of-Interest Environmental Soundscapes (all 60 biome POIs & classic landmarks!)
    if (poiProfile !== 'none' && this.smoothPoiProx > 0.14) {
      const s = this.smoothPoiProx;
      this.poiEventTimer -= dt;
      if (this.poiEventTimer <= 0) {
        switch (poiProfile) {
          case 'ruin_echo':
            this.poiEventTimer = 3.8 + Math.random() * 4.8;
            if (Math.random() < 0.58) this.playRuinStoneEcho(s);
            else this.playRuinWindDraft(s);
            break;
          case 'desert_monument':
            this.poiEventTimer = 4.4 + Math.random() * 5.2;
            if (Math.random() < 0.55) this.playRuinWindDraft(s * 0.95);
            else this.playRuinStoneEcho(s * 0.85);
            break;
          case 'oasis_spring':
            this.poiEventTimer = 2.6 + Math.random() * 3.4;
            this.playOasisWaterLap(s);
            break;
          case 'hot_spring':
            this.poiEventTimer = 1.9 + Math.random() * 2.6;
            this.playHotSpringBubble(s);
            break;
          case 'jungle_temple':
            this.poiEventTimer = 4.2 + Math.random() * 4.8;
            if (Math.random() < 0.52) this.playBambooClack(s);
            else this.playRuinStoneEcho(s * 0.85);
            break;
          case 'crystal_aurora':
            this.poiEventTimer = 4.8 + Math.random() * 5.5;
            this.playCrystalAuroraChime(s);
            break;
          case 'zen_sacred':
            this.poiEventTimer = 5.2 + Math.random() * 5.8;
            if (Math.random() < 0.55) this.playBambooClack(s * 0.9);
            else this.playVillageWindChime();
            break;
          case 'bell_sanctuary':
            this.poiEventTimer = 12.0 + Math.random() * 10.0;
            this.playTempleGong(s);
            break;
          case 'frozen_ship':
            this.poiEventTimer = 4.2 + Math.random() * 5.2;
            this.playFrozenHullCreak(s);
            break;
          case 'lumber_mill':
            this.poiEventTimer = 5.5 + Math.random() * 6.5;
            if (nightFactor < 0.5) this.playLumberChop(s);
            break;
          case 'mine_work':
            this.poiEventTimer = 5.2 + Math.random() * 6.2;
            if (Math.random() < 0.55 && nightFactor < 0.55) this.playMinePickaxeEcho(s);
            else this.playRuinStoneEcho(s * 0.8);
            break;
          case 'windmill_farm':
            this.poiEventTimer = 5.4 + Math.random() * 5.0;
            this.playWindmillCreak(s);
            break;
          case 'apiary_meadow':
            this.poiEventTimer = 4.5 + Math.random() * 5.5;
            if (nightFactor < 0.48) this.playCuteSongbird(false);
            break;
          case 'camp_caravan':
            this.poiEventTimer = 5.2 + Math.random() * 6.0;
            if (Math.random() < 0.55) this.playBannerSnap(s * 0.85);
            else this.playDesertOudPluck(s * 0.85);
            break;
          case 'beacon_tower':
            this.poiEventTimer = 4.4 + Math.random() * 5.2;
            this.playBannerSnap(s);
            break;
          case 'ancient_tree':
            this.poiEventTimer = 5.5 + Math.random() * 6.0;
            this.playAncientTreeCreak(s);
            break;
          case 'arena_crowd':
            this.poiEventTimer = 4.8 + Math.random() * 5.6;
            this.playBannerSnap(s);
            break;
        }
      }

      // Secondary subtle acoustic accents inside rich POIs (e.g. desert monument oud shimmer, crystal draft)
      this.poiSecondaryTimer -= dt;
      if (this.poiSecondaryTimer <= 0) {
        this.poiSecondaryTimer = 9.5 + Math.random() * 9.0;
        if (poiProfile === 'desert_monument') {
          this.playDesertSandGust(s * 0.9);
        } else if (poiProfile === 'crystal_aurora') {
          this.playRuinWindDraft(s * 0.65);
        } else if (poiProfile === 'jungle_temple') {
          this.playJungleExoticCall(s * 0.85, nightFactor > 0.45);
        } else if (poiProfile === 'ruin_echo') {
          this.playRuinStoneEcho(s * 0.72);
        }
      }
    }

    // 10c. Subterranean Dripping Water, Cavern Echoes & Deep Mine Tunnel Accents
    if (isInCave || (inMineTunnel && this.smoothCaveDepth > 0.1)) {
      const moisture =
        0.58 +
        (nearSubterraneanWater ? 0.42 : 0) +
        clampedRain * 0.36 +
        (inMineTunnel ? -0.14 : 0.16) +
        this.smoothCaveDepth * 0.16;

      this.caveDripTimer -= dt;
      if (this.caveDripTimer <= 0) {
        // Organic spacing: livelier near cavern spring pools & rain seepage, calmer in dry shafts
        const baseInterval = nearSubterraneanWater
          ? 1.05 + Math.random() * 1.9
          : inMineTunnel
            ? 2.1 + Math.random() * 3.4
            : 1.45 + Math.random() * 2.6;
        const rainSpeedup = 1 - clampedRain * 0.28;
        this.caveDripTimer = Math.max(0.75, baseInterval * rainSpeedup);

        const dripStrength = Math.min(1.15, Math.max(0.45, moisture));
        const roll = Math.random();
        if (roll < (nearSubterraneanWater ? 0.34 : 0.22)) {
          // 2-4 rapid ceiling stalactite / rock seam seepage trickle drops
          this.playWaterDripCluster(dripStrength, this.smoothCaveOpenness, nearSubterraneanWater);
        } else {
          // Crisp single echoing Minnaert droplet hitting wet stone or a cavern puddle
          const isDistant = Math.random() < 0.36;
          this.playSubterraneanWaterDrip(
            dripStrength,
            this.smoothCaveOpenness,
            nearSubterraneanWater || Math.random() < 0.42,
            isDistant
          );
        }
      }

      // Secondary deeper subterranean acoustics (distant echoing shaft drops & mine shoring timber creaks)
      this.caveDistantAccentTimer -= dt;
      if (this.caveDistantAccentTimer <= 0) {
        this.caveDistantAccentTimer = 5.4 + Math.random() * 7.8;
        if (inMineTunnel && Math.random() < 0.48) {
          this.playMineTimberCreak(0.65 + this.smoothCaveDepth * 0.35);
        } else {
          this.playSubterraneanWaterDrip(
            0.78 + this.smoothCaveDepth * 0.25,
            Math.max(0.65, this.smoothCaveOpenness),
            true,
            true
          );
        }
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

        // Subtle warm ambient villager murmur / distant town square conversation
        if (!heavyWeatherQuiet) {
          this.villageChatterTimer -= dt;
          if (this.villageChatterTimer <= 0) {
            this.villageChatterTimer = 7.5 + Math.random() * 9.5;
            this.playAmbientVillageChatter();
          }
        }
      }
    } else if (!isInCave && !heavyWeatherQuiet && caravanNorm < 0.2 && sailNorm < 0.2) {
      // Gentle countryside wildlife ambiance (distant pasture sheep/goats or evening river frogs)
      this.wildlifeCallTimer -= dt;
      if (this.wildlifeCallTimer <= 0) {
        this.wildlifeCallTimer = 14 + Math.random() * 16;
        if (riverFactor > 0.28 && nightFactor > 0.35) {
          this.playRiverFrogCroak(Math.min(1, riverFactor * 1.2));
        } else if (
          nightFactor < 0.45 &&
          this.smoothDesert < 0.4 &&
          this.smoothArctic < 0.4 &&
          this.smoothCoast < 0.55 &&
          altitude < 62
        ) {
          this.playDistantSheepBleat();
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
        this.smoothForest,
        this.smoothDesert,
        this.smoothArctic,
        this.activeEchoAmount
      );
      this.musicTimer =
        mood === 'village'
          ? 8.2 + Math.random() * 4.8
          : mood === 'night' || mood === 'cave' || mood === 'ruins'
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
    forest: number,
    desert: number,
    arctic: number,
    echoAmount: number
  ): MusicMood {
    if (isInCave) return 'cave';
    if (echoAmount > 0.52) return 'ruins';
    if (nightFactor > 0.55) return 'night';
    if (inVillage) return 'village';
    if (desert > 0.55) return 'desert';
    if (arctic > 0.55) return 'tundra';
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
            : mood === 'desert'
              ? SCALE_DESERT
              : mood === 'tundra'
                ? SCALE_TUNDRA
                : mood === 'ruins'
                  ? SCALE_RUINS
                  : mood === 'night'
                    ? SCALE_NIGHT
                    : SCALE_PLAINS;

    // 1. Warm sustained open-voicing pad chord underneath (soft felt piano bloom)
    const rootIdx = this.phraseIndex % 3; // Gentle I -> ii/iii -> IV/V harmonic drift
    const padRoot = scale[rootIdx] * 0.5;
    const padFifth = scale[Math.min(scale.length - 1, rootIdx + 3)] * 0.5;
    const padNotes =
      mood === 'cave' || mood === 'ruins'
        ? [padRoot * 0.85, padFifth * 0.85]
        : [padRoot, padFifth];
    const padDur = mood === 'cave' || mood === 'ruins' ? 5.2 : 4.1;

    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = mood === 'night' || mood === 'ruins' ? 950 : 1250;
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
    const noteCount = mood === 'cave' || mood === 'ruins' ? 3 : mood === 'village' ? 5 : 4;
    const stepBase =
      mood === 'village'
        ? 0.42
        : mood === 'night' || mood === 'cave' || mood === 'ruins'
          ? 0.68
          : 0.52;

    let idx = Math.min(scale.length - 2, Math.max(1, 2 + (this.phraseIndex % 3)));
    let cursor = now + 0.18;

    for (let i = 0; i < noteCount; i++) {
      const freq =
        scale[Math.min(scale.length - 1, Math.max(0, idx))] *
        (mood === 'cave' ? 0.75 : mood === 'ruins' ? 0.88 : 1.0);

      this.triggerSoftPluck(cursor, freq, mood, 1.0);
      // Airy soft echo repeat for lush chill depth (extra echoing tail in ruins & caves!)
      if (
        i === noteCount - 1 ||
        (mood === 'seaside' && i % 2 === 0) ||
        mood === 'cave' ||
        mood === 'ruins'
      ) {
        this.triggerSoftPluck(cursor + 0.42, freq, mood, mood === 'ruins' ? 0.4 : 0.32);
        if (mood === 'ruins') {
          this.triggerSoftPluck(cursor + 0.86, freq, mood, 0.16);
        }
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
    gain.connect(
      (mood === 'cave' || mood === 'ruins') && this.worldAcousticsBus
        ? this.worldAcousticsBus
        : this.mixBus
    );

    osc.start(start);
    overtone.start(start);
    osc.stop(start + decay + 0.06);
    overtone.stop(start + decay + 0.06);
  }

  /**
   * Light, tactile, surface-reactive procedural footsteps:
   * subtly changes acoustic texture across grass, stone, sand, snow, wood, gravel, and water.
   */
  public playFootstep(
    surfaceOrWater: FootstepSurface | boolean = 'grass',
    isSprinting = false
  ): void {
    if (!this.isReady()) return;
    const ctx = this.ctx!;
    const bus = this.worldAcousticsBus ?? this.mixBus!;
    const now = ctx.currentTime;

    const surface: FootstepSurface =
      typeof surfaceOrWater === 'boolean'
        ? surfaceOrWater
          ? 'water'
          : 'grass'
        : surfaceOrWater;

    this.footstepFlip = !this.footstepFlip;
    const lrPitch = this.footstepFlip ? 1.045 : 0.955;
    const randPitch = (0.92 + Math.random() * 0.16) * lrPitch;
    const dynGain = (isSprinting ? 1.18 : 0.92) * (0.9 + Math.random() * 0.2);

    const triggerNoiseBurst = (
      buffer: AudioBuffer | null,
      startTime: number,
      dur: number,
      filterType: BiquadFilterType,
      freqStart: number,
      freqEnd: number,
      qVal: number,
      peakGain: number,
      attack = 0.008
    ) => {
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const maxOff = Math.max(0.01, buffer.duration - dur - 0.05);
      const offset = Math.random() * maxOff;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = qVal;
      filter.frequency.setValueAtTime(freqStart, startTime);
      if (Math.abs(freqEnd - freqStart) > 1) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), startTime + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(startTime, offset, dur + 0.02);
      src.stop(startTime + dur + 0.025);
    };

    const triggerSoftTone = (
      startTime: number,
      dur: number,
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      peakGain: number,
      attack = 0.005
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, fEnd), startTime + dur);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), startTime + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.012);
    };

    switch (surface) {
      case 'grass': {
        // Tactile grassy swish + grounded soft turf heel thud
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.075,
          'bandpass',
          1720 * randPitch,
          1080 * randPitch,
          1.05,
          0.048 * dynGain,
          0.01
        );
        triggerSoftTone(now, 0.06, 'sine', 112 * randPitch, 52, 0.036 * dynGain, 0.006);
        break;
      }

      case 'stone': {
        // Crisp cobbled heel clack + resonant granite boot body
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.042,
          'bandpass',
          2400 * randPitch,
          1620 * randPitch,
          1.9,
          0.054 * dynGain,
          0.003
        );
        triggerSoftTone(now, 0.046, 'triangle', 325 * randPitch, 140 * randPitch, 0.044 * dynGain, 0.003);
        break;
      }

      case 'sand': {
        // Warm dry granular beach/dune crunch & silky sand slide
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.095,
          'bandpass',
          2750 * randPitch,
          1950 * randPitch,
          1.3,
          0.052 * dynGain,
          0.016
        );
        triggerNoiseBurst(
          this.brownNoiseBuffer,
          now + 0.005,
          0.072,
          'lowpass',
          440 * randPitch,
          230,
          0.8,
          0.032 * dynGain,
          0.014
        );
        break;
      }

      case 'snow': {
        // Crisp powdery snow double-crunch + soft cushioned compression
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.058,
          'bandpass',
          3500 * randPitch,
          2350 * randPitch,
          1.75,
          0.048 * dynGain,
          0.008
        );
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now + 0.026,
          0.054,
          'highpass',
          2750 * randPitch,
          2100 * randPitch,
          1.0,
          0.036 * dynGain,
          0.007
        );
        triggerSoftTone(now, 0.06, 'sine', 128 * randPitch, 60, 0.028 * dynGain, 0.009);
        break;
      }

      case 'wood': {
        // Warm hollow timber plank / pier board step
        triggerSoftTone(now, 0.064, 'triangle', 210 * randPitch, 92 * randPitch, 0.056 * dynGain, 0.004);
        triggerSoftTone(now + 0.003, 0.04, 'sine', 430 * randPitch, 255 * randPitch, 0.024 * dynGain, 0.004);
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.046,
          'bandpass',
          1180 * randPitch,
          740 * randPitch,
          1.55,
          0.034 * dynGain,
          0.005
        );
        break;
      }

      case 'gravel': {
        // Gritty packed-earth & road-pebble step (firm heel + scattered pebble grit)
        triggerSoftTone(now, 0.054, 'triangle', 148 * randPitch, 66, 0.04 * dynGain, 0.005);
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.054,
          'bandpass',
          2150 * randPitch,
          1420 * randPitch,
          1.45,
          0.046 * dynGain,
          0.005
        );
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now + 0.022,
          0.04,
          'bandpass',
          2950 * randPitch,
          2050 * randPitch,
          2.1,
          0.032 * dynGain,
          0.005
        );
        break;
      }

      case 'water': {
        // Lively shallow wading splash / swimming breaststroke + upward water droplet chirp
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now,
          0.135,
          'bandpass',
          780 * randPitch,
          1650 * randPitch,
          1.15,
          0.064 * dynGain,
          0.012
        );
        triggerSoftTone(now + 0.01, 0.078, 'sine', 270 * randPitch, 490 * randPitch, 0.038 * dynGain, 0.008);
        break;
      }
    }

    // Subtle early floor slapback when stepping in echoing chambers (reduced when ConvolverNode reverb is active)
    if (
      this.activeEchoAmount > 0.25 &&
      (surface === 'stone' || surface === 'gravel' || surface === 'wood')
    ) {
      const slapScale = this.tunnelConvolver ? 0.38 : 1.0;
      const echoStr = this.activeEchoAmount * dynGain * slapScale;
      triggerNoiseBurst(
        this.pinkNoiseBuffer,
        now + 0.16,
        0.044,
        'bandpass',
        1250 * randPitch,
        820 * randPitch,
        2.2,
        0.0085 * echoStr,
        0.008
      );
      triggerSoftTone(
        now + 0.16,
        0.048,
        'sine',
        260 * randPitch,
        150 * randPitch,
        0.0065 * echoStr,
        0.008
      );
      if (!this.tunnelConvolver && this.activeEchoAmount > 0.55) {
        triggerNoiseBurst(
          this.pinkNoiseBuffer,
          now + 0.41,
          0.055,
          'lowpass',
          780 * randPitch,
          480,
          1.2,
          0.0042 * echoStr,
          0.012
        );
      }
    }
  }

  // =========================================================================
  // BESPOKE BIOME & POINT-OF-INTEREST ENVIRONMENTAL SOUND EFFECTS
  // =========================================================================

  /** Hollow stone-chamber water droplet / stone chime with 3 decaying cave-like echoes */
  private playRuinStoneEcho(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const base = 520 + Math.random() * 440;
    const taps = [
      { delay: 0.0, amp: 0.016 * strength, cut: 1700, dur: 0.18 },
      { delay: 0.34, amp: 0.0095 * strength, cut: 1180, dur: 0.24 },
      { delay: 0.72, amp: 0.0052 * strength, cut: 820, dur: 0.3 },
      { delay: 1.14, amp: 0.0026 * strength, cut: 580, dur: 0.35 },
    ];
    for (const tap of taps) {
      const t0 = now + tap.delay;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 0.92, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 1.18, t0 + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * 0.96, t0 + tap.dur);

      filter.type = 'lowpass';
      filter.frequency.value = tap.cut;

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, tap.amp), t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + tap.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.worldAcousticsBus ?? this.mixBus);
      osc.start(t0);
      osc.stop(t0 + tap.dur + 0.03);
    }
  }

  /**
   * Physically inspired subterranean water droplet (Minnaert upward bubble chirp + crisp contact transient),
   * spatially panned in stereo and sent heavily into the procedural tunnel/cavern convolution reverb.
   */
  private playSubterraneanWaterDrip(
    strength: number,
    openness: number,
    isPuddlePool: boolean,
    isDistant: boolean,
    startOffset = 0,
    fixedPan?: number,
    pitchBias = 1.0
  ): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime + startOffset;
    const pan = fixedPan !== undefined ? fixedPan : (Math.random() * 2 - 1) * 0.78;

    // Larger caverns & deeper pools produce slightly lower, rounder resonant water plinks
    const baseMin = isPuddlePool ? 490 : 720;
    const baseRange = isPuddlePool ? 560 : 680;
    const f0 = (baseMin + Math.random() * baseRange) * (1.06 - openness * 0.16) * pitchBias;
    const chirpRatio = isPuddlePool ? 1.52 + Math.random() * 0.34 : 1.38 + Math.random() * 0.28;
    const chirpDur = isPuddlePool ? 0.034 + Math.random() * 0.02 : 0.024 + Math.random() * 0.014;
    const decayDur = isPuddlePool ? 0.075 + Math.random() * 0.045 : 0.048 + Math.random() * 0.028;

    const dropBus = this.ctx.createGain();
    dropBus.gain.value = 1.0;

    // Optional distance tone damping so faraway shaft drops sound recessed in rock
    let targetInput: AudioNode = dropBus;
    if (isDistant) {
      const distFilter = this.ctx.createBiquadFilter();
      distFilter.type = 'lowpass';
      distFilter.frequency.value = 1650 + Math.random() * 550;
      distFilter.connect(dropBus);
      targetInput = distFilter;
    }

    // 1. Primary Minnaert bubble sine chirp (signature upward pitch sweep of water impact)
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * chirpRatio, now + chirpDur);
    osc.frequency.exponentialRampToValueAtTime(f0 * chirpRatio * 0.94, now + decayDur);

    const peakAmp = (isPuddlePool ? 0.027 : 0.021) * strength * (isDistant ? 0.72 : 1.0);
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakAmp), now + 0.0045);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + decayDur);

    osc.connect(oscGain);
    oscGain.connect(targetInput);
    osc.start(now);
    osc.stop(now + decayDur + 0.02);

    // 2. Subtle glassy 2nd harmonic shimmer
    const harm = this.ctx.createOscillator();
    const harmGain = this.ctx.createGain();
    harm.type = 'sine';
    harm.frequency.setValueAtTime(f0 * 2.02, now);
    harm.frequency.exponentialRampToValueAtTime(f0 * chirpRatio * 2.04, now + chirpDur * 0.85);
    harmGain.gain.setValueAtTime(0.0001, now);
    harmGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakAmp * 0.19), now + 0.003);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, now + chirpDur * 1.15);
    harm.connect(harmGain);
    harmGain.connect(targetInput);
    harm.start(now);
    harm.stop(now + chirpDur * 1.2 + 0.015);

    // 3. Crisp micro-splash contact transient
    if (this.pinkNoiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.pinkNoiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.value = Math.min(3600, f0 * 2.4);
      nFilter.Q.value = 2.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakAmp * 0.42), now + 0.0025);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
      nSrc.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(targetInput);
      nSrc.start(now, Math.random() * 2.2, 0.022);
      nSrc.stop(now + 0.025);
    }

    // 4. Optional tiny secondary ripple rebound droplet on cavern puddles
    if (isPuddlePool && Math.random() < 0.55) {
      const rebTime = now + 0.052 + Math.random() * 0.036;
      const rebFreq = f0 * (1.22 + Math.random() * 0.22);
      const rebOsc = this.ctx.createOscillator();
      const rebGain = this.ctx.createGain();
      rebOsc.type = 'sine';
      rebOsc.frequency.setValueAtTime(rebFreq, rebTime);
      rebOsc.frequency.exponentialRampToValueAtTime(rebFreq * 1.48, rebTime + 0.024);
      rebGain.gain.setValueAtTime(0.0001, rebTime);
      rebGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakAmp * 0.34), rebTime + 0.004);
      rebGain.gain.exponentialRampToValueAtTime(0.0001, rebTime + 0.048);
      rebOsc.connect(rebGain);
      rebGain.connect(targetInput);
      rebOsc.start(rebTime);
      rebOsc.stop(rebTime + 0.06);
    }

    // Distant drops stay quiet dry and bloom richly into the stereo cavern/tunnel reverb!
    const dryLevel = isDistant ? 0.28 : 0.74;
    const wetSendLevel = isDistant ? 1.45 : 1.05;
    this.routeSpatialAcoustic(dropBus, pan, dryLevel, wetSendLevel);
  }

  /** Rapid 2-4 drop trickle seeping off a wet cavern stalactite or mine ceiling fissure */
  private playWaterDripCluster(
    strength: number,
    openness: number,
    isPuddlePool: boolean
  ): void {
    if (!this.ctx || !this.mixBus) return;
    const drops = 2 + Math.floor(Math.random() * 3);
    const clusterPan = (Math.random() * 2 - 1) * 0.72;
    const clusterPitch = 0.88 + Math.random() * 0.28;
    let offset = 0;
    for (let i = 0; i < drops; i++) {
      const gainDecay = 1 - i * 0.14;
      const stepPitch = clusterPitch * (0.94 + Math.random() * 0.14);
      const panJitter = clusterPan + (Math.random() - 0.5) * 0.12;
      this.playSubterraneanWaterDrip(
        strength * gainDecay,
        openness,
        isPuddlePool,
        i === drops - 1 && Math.random() < 0.4,
        offset,
        panJitter,
        stepPitch
      );
      offset += 0.13 + Math.random() * 0.23;
    }
  }

  /** Subtle settling creak of heavy wooden support beams deep inside a mountain mine gallery */
  private playMineTimberCreak(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.65;
    const dur = 0.65 + Math.random() * 0.45;

    const creakBus = this.ctx.createGain();
    creakBus.gain.value = 1.0;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const fStart = 98 + Math.random() * 38;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fStart * 0.74, now + dur * 0.65);
    osc.frequency.exponentialRampToValueAtTime(fStart * 0.68, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280 + Math.random() * 110, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + dur);
    filter.Q.value = 4.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.011 * strength, now + dur * 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(creakBus);
    osc.start(now);
    osc.stop(now + dur + 0.05);

    this.routeSpatialAcoustic(creakBus, pan, 0.58, 0.92);
  }

  /** Eerie hollow breeze sighing through ruined stone arches & vaults with delayed reflection */
  private playRuinWindDraft(strength: number): void {
    if (!this.ctx || !this.mixBus || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const rootFreq = 260 + Math.random() * 190;
    const passes = [
      { delay: 0, amp: 0.022 * strength, q: 5.5, dur: 1.8 },
      { delay: 0.45, amp: 0.01 * strength, q: 4.0, dur: 1.7 },
    ];
    for (const p of passes) {
      const t0 = now + p.delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = p.q;
      filter.frequency.setValueAtTime(rootFreq * 0.85, t0);
      filter.frequency.exponentialRampToValueAtTime(rootFreq * 1.25, t0 + p.dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(rootFreq * 0.78, t0 + p.dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, p.amp), t0 + p.dur * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.worldAcousticsBus ?? this.mixBus);
      src.start(t0, Math.random() * 1.5, p.dur + 0.05);
      src.stop(t0 + p.dur + 0.06);
    }
  }

  /** Silky warm desert wind sweeping dry grains of sand across dunes & sandstone */
  private playDesertSandGust(strength: number): void {
    if (!this.ctx || !this.mixBus || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 2.1 + Math.random() * 1.4;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.9;
    const peakFreq = 950 + Math.random() * 550;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(peakFreq, now + dur * 0.42);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.026 * strength, now + dur * 0.38);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    src.start(now, Math.random() * 1.2, dur + 0.05);
    src.stop(now + dur + 0.06);
  }

  /** Soft distant desert oud / traveler lute two-note motif near caravanserais & camps */
  private playDesertOudPluck(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const idx = Math.floor(Math.random() * (SCALE_DESERT.length - 2));
    const notes = [SCALE_DESERT[idx], SCALE_DESERT[idx + 1]];
    notes.forEach((freq, i) => {
      const t0 = now + i * 0.28;
      const osc = this.ctx!.createOscillator();
      const filter = this.ctx!.createBiquadFilter();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.5, t0);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, t0);
      filter.frequency.exponentialRampToValueAtTime(420, t0 + 0.85);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.015 * strength, t0 + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(t0);
      osc.stop(t0 + 1.0);
    });
  }

  /** Delicate sparkling spring water lap & droplets at oases, lotus pools, and wishing wells */
  private playOasisWaterLap(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const drops = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < drops; i++) {
      const t0 = now + i * (0.19 + Math.random() * 0.16);
      const base = 680 + Math.random() * 520;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 0.8, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 1.42, t0 + 0.085);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.013 * strength, t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    }
  }

  /** Warm geothermal hot spring bubble bloops */
  private playHotSpringBubble(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const t0 = now + i * (0.14 + Math.random() * 0.18);
      const base = 240 + Math.random() * 180;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 2.1, t0 + 0.075);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.014 * strength, t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    }
  }

  /** Tropical canopy bird flute (day) or resonant jungle tree-frog chorus (night) */
  private playJungleExoticCall(strength: number, isNight: boolean): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    if (isNight) {
      const base = 360 + Math.random() * 140;
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.24;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(base, t0);
        osc.frequency.exponentialRampToValueAtTime(base * 1.32, t0 + 0.08);
        osc.frequency.exponentialRampToValueAtTime(base * 0.88, t0 + 0.15);
        filter.type = 'bandpass';
        filter.frequency.value = base * 1.4;
        filter.Q.value = 2.4;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.014 * strength, t0 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.mixBus);
        osc.start(t0);
        osc.stop(t0 + 0.19);
      }
      return;
    }

    const base = 1120 + Math.random() * 380;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 0.78, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(base * 0.94, now + 0.36);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.015 * strength, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);
    osc.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  /** Peaceful hollow bamboo knock / shishi-odoshi garden water-rocker clack */
  private playBambooClack(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const base = 360 + Math.random() * 90;
    const knocks = [
      { delay: 0, amp: 0.022 * strength, pitch: 1.0 },
      { delay: 0.17, amp: 0.009 * strength, pitch: 1.08 },
    ];
    for (const k of knocks) {
      const t0 = now + k.delay;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * k.pitch * 1.35, t0);
      osc.frequency.exponentialRampToValueAtTime(base * k.pitch, t0 + 0.035);
      filter.type = 'bandpass';
      filter.frequency.value = base * 2.1;
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(k.amp, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    }
  }

  /** Luminous ethereal crystal shimmer for aurora monoliths, ice citadels & crystal alcoves */
  private playCrystalAuroraChime(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const idx = Math.floor(Math.random() * SCALE_TUNDRA.length);
    const root = SCALE_TUNDRA[idx] * 2.0;
    const harmonics = [
      { mult: 1.0, delay: 0, amp: 0.014 * strength, dur: 2.3 },
      { mult: 1.5, delay: 0.18, amp: 0.009 * strength, dur: 2.6 },
      { mult: 2.0, delay: 0.42, amp: 0.0055 * strength, dur: 2.1 },
    ];
    for (const h of harmonics) {
      const t0 = now + h.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * h.mult, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(h.amp, t0 + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + h.dur);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t0);
      osc.stop(t0 + h.dur + 0.06);
    }
  }

  /** Deep meditative bronze temple / monastery gong resonating across the valley */
  private playTempleGong(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const fundamental = 146.83; // Deep warm D3
    const partials: Array<[number, number, number]> = [
      [1.0, 0.022 * strength, 4.8],
      [1.5, 0.011 * strength, 3.6],
      [2.02, 0.007 * strength, 2.9],
      [2.76, 0.0038 * strength, 2.1],
    ];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;
    filter.connect(this.mixBus);
    for (const [ratio, amp, decay] of partials) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fundamental * ratio, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(amp, now + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      osc.stop(now + decay + 0.08);
    }
  }

  /** Creaking frozen oak ship timbers & crisp ice-crystal snap */
  private playFrozenHullCreak(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92 + Math.random() * 24, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.72);
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 3.5;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.015 * strength, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  /** Soft rhythmic distant wood-chopping / lumber camp cadence */
  private playLumberChop(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const strikes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < strikes; i++) {
      const t0 = now + i * (0.58 + Math.random() * 0.14);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(215 + Math.random() * 45, t0);
      osc.frequency.exponentialRampToValueAtTime(86, t0 + 0.065);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.016 * strength, t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t0);
      osc.stop(t0 + 0.1);
    }
  }

  /** Distant pickaxe clink echoing out of a mountain mine shaft */
  private playMinePickaxeEcho(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const base = 1040 + Math.random() * 180;
    const echoes = [
      { delay: 0, amp: 0.013 * strength },
      { delay: 0.28, amp: 0.0065 * strength },
      { delay: 0.6, amp: 0.003 * strength },
    ];
    for (const e of echoes) {
      const t0 = now + e.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 0.94, t0 + 0.18);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(e.amp, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.21);
      osc.connect(gain);
      gain.connect(this.worldAcousticsBus ?? this.mixBus);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    }
  }

  /** Warm slow wooden windmill timber creak turning in the breeze */
  private playWindmillCreak(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(112, now + 0.52);
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 2.6;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.013 * strength, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** Crisp canvas banner / camp pennant flutter in elevated wind */
  private playBannerSnap(strength: number): void {
    if (!this.ctx || !this.mixBus || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const flaps = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < flaps; i++) {
      const t0 = now + i * (0.14 + Math.random() * 0.08);
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 540 + Math.random() * 220;
      filter.Q.value = 1.4;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.019 * strength, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      src.start(t0, Math.random() * 1.5, 0.16);
      src.stop(t0 + 0.17);
    }
  }

  /** Deep living wooden groan + subtle mystical rustle beneath giant ancient trees */
  private playAncientTreeCreak(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.9);
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.016 * strength, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 1.0);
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

  /** Crisp canvas snap + wooden yardarm lift when hoisting or furling the boat sail */
  public playSailToggle(deployed: boolean): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.2;
      filter.frequency.setValueAtTime(deployed ? 420 : 960, now);
      filter.frequency.exponentialRampToValueAtTime(deployed ? 1280 : 380, now + 0.22);

      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(deployed ? 0.075 : 0.052, now + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus!);
      src.start(now);
      src.stop(now + 0.3);
    }

    const notes = deployed ? [392.0, 523.25] : [440.0, 329.63];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.055;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.032, t0 + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  /** Cute springy hop + soft boot push-off sound on jump */
  public playJump(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const bus = this.worldAcousticsBus ?? this.mixBus!;
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(215, now);
    osc.frequency.exponentialRampToValueAtTime(415, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + 0.14);

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(1680, now + 0.065);
      filter.Q.value = 1.2;
      const nGain = this.ctx!.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.028, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(bus);
      src.start(now, Math.random() * 1.8, 0.09);
      src.stop(now + 0.095);
    }
  }

  /** Grounded surface-reactive landing thump when touching down from a jump or glide */
  public playLand(impactSpeed: number, surface: FootstepSurface = 'grass'): void {
    if (!this.isReady()) return;
    if (surface === 'water') {
      this.playWaterSplash(Math.min(1, Math.max(0.4, impactSpeed / 14)));
      return;
    }
    const now = this.ctx!.currentTime;
    const bus = this.worldAcousticsBus ?? this.mixBus!;
    const strength = Math.min(1.15, Math.max(0.32, impactSpeed / 14));
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    const baseFreq = surface === 'wood' ? 168 : surface === 'stone' ? 148 : 118;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.1);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.068 * strength, now + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + 0.14);

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value =
        surface === 'snow'
          ? 3100
          : surface === 'stone'
            ? 2150
            : surface === 'gravel' || surface === 'sand'
              ? 1850
              : surface === 'wood'
                ? 980
                : 1380;
      filter.Q.value = 1.3;
      const nGain = this.ctx!.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.056 * strength, now + 0.008);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(bus);
      src.start(now, Math.random() * 1.8, 0.11);
      src.stop(now + 0.12);
    }
  }

  /** Rich plunging or emerging water splash with spray hiss and buoyant bubble chirps */
  public playWaterSplash(intensity = 0.75): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const bus = this.worldAcousticsBus ?? this.mixBus!;
    const s = Math.max(0.25, Math.min(1.2, intensity));

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.85;
      filter.frequency.setValueAtTime(480, now);
      filter.frequency.exponentialRampToValueAtTime(1650, now + 0.085);
      filter.frequency.exponentialRampToValueAtTime(360, now + 0.36);

      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.095 * s, now + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(now, Math.random() * 1.6, 0.42);
      src.stop(now + 0.44);
    }

    // 3 buoyant water bubble plinks trailing the splash
    for (let i = 0; i < 3; i++) {
      const t0 = now + 0.03 + i * (0.045 + Math.random() * 0.03);
      const f0 = 320 + Math.random() * 290;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.72, t0 + 0.045);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.032 * s * (1 - i * 0.2), t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t0);
      osc.stop(t0 + 0.075);
    }
  }

  /** Crisp pebble/rock hand-hold tap + palm grip scuff while climbing a cliff */
  public playClimbHold(): void {
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const bus = this.worldAcousticsBus ?? this.mixBus!;
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();

    osc.type = 'triangle';
    const f = 250 + Math.random() * 85;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.56, now + 0.055);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.048, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + 0.075);

    if (this.pinkNoiseBuffer) {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2100 + Math.random() * 550;
      filter.Q.value = 1.9;
      const nGain = this.ctx!.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.032, now + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(bus);
      src.start(now, Math.random() * 2.0, 0.06);
      src.stop(now + 0.065);
    }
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
      gain.gain.exponentialRampToValueAtTime(0.042, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(this.worldAcousticsBus ?? this.mixBus!);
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
    gain.gain.exponentialRampToValueAtTime(opened ? 0.095 : 0.068, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus!);
    src.start(now);
    src.stop(now + 0.28);
  }

  /**
   * Expressive procedural formant-synthesized NPC speech chatter (cozy storybook RPG voice):
   * Articulates warm vowel formants (F1 + F2) with distinct voice pitch, cadence, and melodic
   * inflection driven by each NPC's personality, deterministic voiceSeed, and message tone.
   */
  public playNpcSpeech(options: NpcSpeechOptions = {}): void {
    this.unlock();
    if (!this.isReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const {
      personality = 'warm',
      voiceSeed = 42,
      tone = 'normal',
      textLength = 90,
      isGreeting = false,
      isFarewell = false,
      pan = 0,
      volumeScale = 1.0,
    } = options;

    // Deterministic per-NPC base vocal register (deep baritone ~145Hz -> bright cheerful ~325Hz)
    const hashFrac = Math.abs(Math.sin(voiceSeed * 12.9898 + 78.233) * 43758.5453) % 1;
    let basePitch = 172 + hashFrac * 138;
    let tempo = 0.088;
    let expressiveRange = 0.16;
    let waveType: OscillatorType = 'triangle';

    switch (personality) {
      case 'grumpy':
      case 'stoic':
        basePitch *= 0.78;
        tempo = 0.105;
        expressiveRange = 0.09;
        waveType = 'sawtooth';
        break;
      case 'weary':
        basePitch *= 0.86;
        tempo = 0.112;
        expressiveRange = 0.11;
        break;
      case 'proud':
      case 'scholarly':
        basePitch *= 0.94;
        tempo = 0.092;
        expressiveRange = 0.15;
        break;
      case 'jovial':
      case 'gossipy':
        basePitch *= 1.12;
        tempo = 0.074;
        expressiveRange = 0.24;
        break;
      case 'curious':
        basePitch *= 1.08;
        tempo = 0.08;
        expressiveRange = 0.22;
        break;
      case 'mystical':
        basePitch *= 0.98;
        tempo = 0.115;
        expressiveRange = 0.18;
        break;
      default:
        break;
    }

    if (tone === 'dismissed') {
      basePitch *= 0.88;
      expressiveRange *= 0.65;
    }

    const syllableCount = isGreeting
      ? 3
      : isFarewell
        ? 2
        : Math.max(3, Math.min(7, Math.round(textLength / 34) + 2));

    // Vowel formant pairs [F1, F2] in Hz: ah, eh, oh, oo, ee
    const vowels: ReadonlyArray<[number, number]> = [
      [720, 1220],
      [540, 1780],
      [480, 920],
      [340, 820],
      [360, 2150],
    ];

    const phraseBus = ctx.createGain();
    phraseBus.gain.value = 1.0;

    let cursor = now + 0.01;
    let seed = Math.floor(voiceSeed * 97 + textLength * 13 + now * 17) >>> 0;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < syllableCount; i++) {
      const isLast = i === syllableCount - 1;
      const sylDur = tempo * (isLast ? 1.32 : 0.78 + rand() * 0.38);
      const vowel = vowels[Math.floor(rand() * vowels.length)];

      // Natural conversational contour: rising on greetings/curious, gentle falling cadence on farewells/dismissals
      let contour = 1.0 + (rand() * 2 - 1) * expressiveRange;
      if (isGreeting && isLast) contour = 1.16 + expressiveRange * 0.3;
      else if (isFarewell && isLast) contour = 0.86;
      else if (tone === 'dismissed' && isLast) contour = 0.82;
      else if (personality === 'curious' && isLast) contour = 1.18;

      const fStart = basePitch * contour * (0.94 + rand() * 0.08);
      const fEnd =
        isGreeting && isLast
          ? fStart * 1.14
          : isFarewell && isLast
            ? fStart * 0.84
            : fStart * (0.95 + rand() * 0.14);

      const glottal = ctx.createOscillator();
      glottal.type = waveType;
      glottal.frequency.setValueAtTime(fStart, cursor);
      glottal.frequency.exponentialRampToValueAtTime(Math.max(70, fEnd), cursor + sylDur);

      // Dual parallel vocal-tract formant resonators (F1 warm chest + F2 vowel clarity)
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(vowel[0] * (0.92 + hashFrac * 0.18), cursor);
      f1.Q.value = 3.6;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(vowel[1] * (0.92 + hashFrac * 0.18), cursor);
      f2.Q.value = 4.4;

      const bodyGain = ctx.createGain();
      const peak = (waveType === 'sawtooth' ? 0.046 : 0.068) * volumeScale * (isLast ? 0.92 : 1.0);
      bodyGain.gain.setValueAtTime(0.0001, cursor);
      bodyGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), cursor + sylDur * 0.22);
      bodyGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.72), cursor + sylDur * 0.68);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, cursor + sylDur);

      const f2Scale = ctx.createGain();
      f2Scale.gain.value = 0.48;

      glottal.connect(f1);
      glottal.connect(f2);
      f1.connect(bodyGain);
      f2.connect(f2Scale);
      f2Scale.connect(bodyGain);
      bodyGain.connect(phraseBus);

      glottal.start(cursor);
      glottal.stop(cursor + sylDur + 0.02);

      // Soft consonant breath onset on alternating syllables for articulated speech feel
      if (this.pinkNoiseBuffer && (i === 0 || rand() < 0.55)) {
        const cSrc = ctx.createBufferSource();
        cSrc.buffer = this.pinkNoiseBuffer;
        const cFilt = ctx.createBiquadFilter();
        cFilt.type = 'bandpass';
        cFilt.frequency.value = 1800 + rand() * 1400;
        cFilt.Q.value = 2.4;
        const cGain = ctx.createGain();
        cGain.gain.setValueAtTime(0.0001, cursor);
        cGain.gain.exponentialRampToValueAtTime(0.015 * volumeScale, cursor + 0.006);
        cGain.gain.exponentialRampToValueAtTime(0.0001, cursor + 0.024);
        cSrc.connect(cFilt);
        cFilt.connect(cGain);
        cGain.connect(phraseBus);
        cSrc.start(cursor, rand() * 2.0, 0.03);
        cSrc.stop(cursor + 0.032);
      }

      // Brief natural word-pause mid-phrase on longer sentences
      const pause = i === 2 && syllableCount >= 5 ? tempo * 0.68 : tempo * (0.22 + rand() * 0.18);
      cursor += sylDur + pause;
    }

    this.routeSpatialAcoustic(phraseBus, pan, 1.0, this.activeEchoAmount > 0.2 ? 0.45 : 0);
  }

  /** Friendly vocal greeting when a nearby villager or road traveler waves hello */
  public playVillagerGreeting(personality?: NpcPersonality, voiceSeed?: number): void {
    if (!this.isReady()) return;
    this.playNpcSpeech({
      personality: personality ?? 'warm',
      voiceSeed: voiceSeed ?? Math.floor(Math.random() * 1000),
      isGreeting: true,
      pan: (Math.random() * 2 - 1) * 0.45,
      volumeScale: 0.78,
    });
  }

  /** Soft distant background villager conversation murmur in lively towns */
  private playAmbientVillageChatter(): void {
    if (!this.isReady()) return;
    const personalities: NpcPersonality[] = ['warm', 'jovial', 'gossipy', 'curious'];
    const p = personalities[Math.floor(Math.random() * personalities.length)];
    this.playNpcSpeech({
      personality: p,
      voiceSeed: Math.floor(Math.random() * 999),
      textLength: 45 + Math.floor(Math.random() * 60),
      pan: (Math.random() * 2 - 1) * 0.75,
      volumeScale: 0.28,
    });
  }

  /** Gentle distant meadow sheep/goat bleat in open pastures */
  private playDistantSheepBleat(): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.72;
    const dur = 0.52 + Math.random() * 0.24;
    const base = 245 + Math.random() * 65;

    const bus = this.ctx.createGain();
    bus.gain.value = 1.0;

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.08, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + dur);

    // Signature sheep vibrato quiver (~16Hz)
    lfo.type = 'sine';
    lfo.frequency.value = 15 + Math.random() * 4;
    lfoGain.gain.value = 14;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.value = 780 + Math.random() * 180;
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.015, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.011, now + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);

    this.routeSpatialAcoustic(bus, pan, 0.85, 0);
  }

  /** Warm evening river/pond frog croak near fresh water at dusk & night */
  private playRiverFrogCroak(strength: number): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.72;
    const bus = this.ctx.createGain();
    bus.gain.value = 1.0;

    const croaks = Math.random() < 0.6 ? 2 : 1;
    const base = 145 + Math.random() * 55;
    for (let i = 0; i < croaks; i++) {
      const t0 = now + i * 0.28;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t0 + 0.11);
      filter.type = 'bandpass';
      filter.frequency.value = 460 + Math.random() * 160;
      filter.Q.value = 4.0;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.018 * strength, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    }

    this.routeSpatialAcoustic(bus, pan, 0.9, 0);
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

  /** Warm ascending parchment-stamp chime when accepting a new bounty */
  public playQuestAccepted(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [392.0, 493.88, 587.33];
    notes.forEach((f, i) => {
      const start = now + i * 0.065;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /** Shimmering crystalline arpeggio when recovering a glowing 3D relic */
  public playRelicFound(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const start = now + i * 0.06;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.048, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  /** Celebratory storybook harp flourish when claiming a rare charm reward */
  public playQuestReward(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [440.0, 554.37, 659.25, 880.0, 1108.73];
    notes.forEach((f, i) => {
      const start = now + i * 0.07;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.052, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);
      osc.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  /** Warm brass carriage bell for caravan departure or town arrival */
  public playCaravanBell(isArrival = false): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = isArrival ? [523.25, 659.25, 783.99] : [440.0, 587.33];
    notes.forEach((f, i) => {
      const start = now + i * 0.11;
      const osc = this.ctx!.createOscillator();
      const harmonic = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      harmonic.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      harmonic.frequency.setValueAtTime(f * 2.01, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
      osc.connect(gain);
      harmonic.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 0.62);
      harmonic.stop(start + 0.62);
    });
  }

  /**
   * Rhythmic clip-clop draft-animal hooves on road cobble/gravel + subtle brass harness jingle
   * during a caravan ride (or when a passing road merchant donkey trots nearby).
   */
  public playCaravanHoofStep(distanceScale = 1.0): void {
    if (!this.isReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const vol = Math.max(0.15, Math.min(1.15, distanceScale));
    this.hoofBeatIndex = (this.hoofBeatIndex + 1) % 4;

    // Alternating double-beat clip-clop cadence (front hoof + trailing rear hoof)
    const beats = [
      { delay: 0.0, pitch: this.hoofBeatIndex % 2 === 0 ? 1.06 : 0.94, gain: 1.0 },
      { delay: 0.088 + Math.random() * 0.022, pitch: this.hoofBeatIndex % 2 === 0 ? 0.91 : 1.03, gain: 0.72 },
    ];

    for (const b of beats) {
      const t0 = now + b.delay;
      const p = b.pitch * (0.94 + Math.random() * 0.12);

      // Hollow cobble hoof clop resonance
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(245 * p, t0);
      osc.frequency.exponentialRampToValueAtTime(86 * p, t0 + 0.048);

      filt.type = 'bandpass';
      filt.frequency.value = 540 * p;
      filt.Q.value = 2.1;

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.058 * vol * b.gain, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.062);

      osc.connect(filt);
      filt.connect(gain);
      gain.connect(this.mixBus!);
      osc.start(t0);
      osc.stop(t0 + 0.072);

      // Crisp road grit scuff right on hoof contact
      if (this.pinkNoiseBuffer) {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = this.pinkNoiseBuffer;
        const nFilt = ctx.createBiquadFilter();
        nFilt.type = 'bandpass';
        nFilt.frequency.value = 1750 * p;
        nFilt.Q.value = 1.6;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, t0);
        nGain.gain.exponentialRampToValueAtTime(0.032 * vol * b.gain, t0 + 0.005);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
        nSrc.connect(nFilt);
        nFilt.connect(nGain);
        nGain.connect(this.mixBus!);
        nSrc.start(t0, Math.random() * 2.0, 0.055);
        nSrc.stop(t0 + 0.06);
      }
    }

    // Subtle brass bridle/harness ring jingle on every other stride
    if (this.hoofBeatIndex % 2 === 0 && Math.random() < 0.65) {
      const jTime = now + 0.045;
      const jOsc = ctx.createOscillator();
      const jGain = ctx.createGain();
      jOsc.type = 'sine';
      const jf = 2480 + Math.random() * 520;
      jOsc.frequency.setValueAtTime(jf, jTime);
      jOsc.frequency.exponentialRampToValueAtTime(jf * 0.97, jTime + 0.09);
      jGain.gain.setValueAtTime(0.0001, jTime);
      jGain.gain.exponentialRampToValueAtTime(0.011 * vol, jTime + 0.008);
      jGain.gain.exponentialRampToValueAtTime(0.0001, jTime + 0.1);
      jOsc.connect(jGain);
      jGain.connect(this.mixBus!);
      jOsc.start(jTime);
      jOsc.stop(jTime + 0.11);
    }
  }

  /** Warm wooden wagon suspension & axle creak while rolling down royal roads */
  private playCaravanAxleCreak(strength = 0.85): void {
    if (!this.ctx || !this.mixBus) return;
    const now = this.ctx.currentTime;
    const dur = 0.34 + Math.random() * 0.26;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const f0 = 132 + Math.random() * 44;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.78, now + dur * 0.6);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, now + dur);

    filter.type = 'bandpass';
    filter.frequency.value = 380 + Math.random() * 140;
    filter.Q.value = 3.6;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.022 * strength, now + dur * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  /** Deep resonant brass ship's bell for maritime harbor departure or port arrival */
  public playShipBell(isArrival = false): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = isArrival ? [329.63, 392.0, 523.25] : [392.0, 392.0];
    const spacing = isArrival ? 0.16 : 0.22;
    notes.forEach((f, i) => {
      const start = now + i * spacing;
      const fundamental = this.ctx!.createOscillator();
      const overtone = this.ctx!.createOscillator();
      const shimmer = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      fundamental.type = 'sine';
      overtone.type = 'triangle';
      shimmer.type = 'sine';
      fundamental.frequency.setValueAtTime(f, start);
      overtone.frequency.setValueAtTime(f * 2.0, start);
      shimmer.frequency.setValueAtTime(f * 2.756, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.068, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);

      fundamental.connect(gain);
      overtone.connect(gain);
      shimmer.connect(gain);
      gain.connect(this.mixBus!);

      fundamental.start(start);
      overtone.start(start);
      shimmer.start(start);
      fundamental.stop(start + 1.2);
      overtone.stop(start + 1.2);
      shimmer.stop(start + 1.2);
    });
  }

  /** Surging bow wave wash + warm oak ship hull timber creak while sailing aboard a packet ship */
  public playShipWaveWash(): void {
    if (!this.isReady() || !this.pinkNoiseBuffer) return;
    const now = this.ctx!.currentTime;
    const dur = 0.82 + Math.random() * 0.38;
    const src = this.ctx!.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = this.ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.15;
    filter.frequency.setValueAtTime(280 + Math.random() * 140, now);
    filter.frequency.exponentialRampToValueAtTime(760 + Math.random() * 200, now + dur * 0.42);
    filter.frequency.exponentialRampToValueAtTime(230, now + dur);

    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.056, now + dur * 0.32);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixBus!);
    src.start(now, Math.random() * 1.4, dur + 0.05);
    src.stop(now + dur + 0.06);

    // Occasional warm oak hull & mast rigging groan on rolling sea swells
    if (Math.random() < 0.52) {
      const cStart = now + 0.16;
      const cDur = 0.55 + Math.random() * 0.35;
      const osc = this.ctx!.createOscillator();
      const cFilt = this.ctx!.createBiquadFilter();
      const cGain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92 + Math.random() * 24, cStart);
      osc.frequency.exponentialRampToValueAtTime(72, cStart + cDur);
      cFilt.type = 'bandpass';
      cFilt.frequency.value = 260;
      cFilt.Q.value = 3.8;
      cGain.gain.setValueAtTime(0.0001, cStart);
      cGain.gain.exponentialRampToValueAtTime(0.018, cStart + cDur * 0.35);
      cGain.gain.exponentialRampToValueAtTime(0.0001, cStart + cDur);
      osc.connect(cFilt);
      cFilt.connect(cGain);
      cGain.connect(this.mixBus!);
      osc.start(cStart);
      osc.stop(cStart + cDur + 0.05);
    }
  }

  /**
   * Procedural rolling thunderclap triggered after a lightning flash:
   * - Sharp electrostatic crack when close (closeness > 0.55)
   * - 3 layered deep lowpass-filtered rolling rumbles echoing across valleys
   */
  public playThunderclap(closeness = 0.7): void {
    if (!this.isReady() || !this.brownNoiseBuffer || !this.pinkNoiseBuffer) return;
    const now = this.ctx!.currentTime;
    const c = Math.max(0.25, Math.min(1, closeness));

    // 1. Crisp sky crack for closer strikes
    if (c > 0.52) {
      const crackSrc = this.ctx!.createBufferSource();
      crackSrc.buffer = this.pinkNoiseBuffer;
      crackSrc.loop = true;

      const crackFilter = this.ctx!.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(920 + c * 520, now);
      crackFilter.frequency.exponentialRampToValueAtTime(180, now + 0.32);
      crackFilter.Q.value = 0.75;

      const crackGain = this.ctx!.createGain();
      crackGain.gain.setValueAtTime(0.0001, now);
      crackGain.gain.exponentialRampToValueAtTime(0.11 * c, now + 0.018);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(this.mixBus!);
      crackSrc.start(now, Math.random() * 2.5);
      crackSrc.stop(now + 0.4);
    }

    // 2. Layered rolling thunder booms & distant mountain echoes
    const booms = [
      { delay: 0.0, dur: 2.8 + c * 1.1, peak: 0.22 * c, startFreq: 165 + c * 85, endFreq: 46 },
      { delay: 0.42 + Math.random() * 0.25, dur: 3.1, peak: 0.14 * c, startFreq: 118, endFreq: 38 },
      { delay: 1.05 + Math.random() * 0.35, dur: 3.4, peak: 0.085 * c, startFreq: 92, endFreq: 34 },
    ];

    for (const b of booms) {
      const start = now + b.delay;
      const src = this.ctx!.createBufferSource();
      src.buffer = this.brownNoiseBuffer;
      src.loop = true;

      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(b.startFreq, start);
      filter.frequency.exponentialRampToValueAtTime(b.endFreq, start + b.dur);
      filter.Q.value = 0.8;

      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(b.peak, start + 0.12);
      gain.gain.exponentialRampToValueAtTime(b.peak * 0.55, start + b.dur * 0.42);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + b.dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus!);
      src.start(start, Math.random() * 3.0);
      src.stop(start + b.dur + 0.08);
    }
  }

  /** Crisp metallic twin gold-coin clink when paying carriage fare or spending coins */
  public playCoinSpend(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const clinks = [
      { offset: 0, f1: 2180, f2: 3320, dur: 0.16 },
      { offset: 0.085, f1: 2480, f2: 3740, dur: 0.22 },
    ];
    for (const c of clinks) {
      const start = now + c.offset;
      const o1 = this.ctx!.createOscillator();
      const o2 = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o1.type = 'sine';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(c.f1, start);
      o2.frequency.setValueAtTime(c.f2, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.042, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + c.dur);
      o1.connect(g);
      o2.connect(g);
      g.connect(this.mixBus!);
      o1.start(start);
      o2.start(start);
      o1.stop(start + c.dur + 0.02);
      o2.stop(start + c.dur + 0.02);
    }
  }

  /** Cheerful mercantile chime + coin clink when buying new gear at the shop */
  public playPurchaseSuccess(): void {
    this.playCoinSpend();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const notes = [587.33, 739.99, 880.0];
    notes.forEach((f, idx) => {
      const start = now + 0.09 + idx * 0.075;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.048, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(g);
      g.connect(this.mixBus!);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  /** Subtle telescoping brass slide click when raising or lowering the spyglass */
  public playSpyglassToggle(open: boolean): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    const osc = this.ctx!.createOscillator();
    const filter = this.ctx!.createBiquadFilter();
    const g = this.ctx!.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 380 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 740 : 320, now + 0.09);
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 2.0;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.036, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.mixBus!);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Warm ascending storybook brass-and-harp fanfare when earning an Explorer Achievement Badge */
  public playAchievementUnlocked(): void {
    this.unlock();
    if (!this.isReady()) return;
    const now = this.ctx!.currentTime;
    // Radiant Lydian-tinged D-major arpeggio (D5 -> F#5 -> A5 -> C#6 -> D6)
    const notes = [
      { freq: 587.33, delay: 0.0, dur: 0.34, gain: 0.048 },
      { freq: 739.99, delay: 0.08, dur: 0.36, gain: 0.05 },
      { freq: 880.0, delay: 0.16, dur: 0.42, gain: 0.052 },
      { freq: 1108.73, delay: 0.25, dur: 0.48, gain: 0.046 },
      { freq: 1174.66, delay: 0.35, dur: 0.72, gain: 0.056 },
    ];
    for (const n of notes) {
      const start = now + n.delay;
      const o1 = this.ctx!.createOscillator();
      const o2 = this.ctx!.createOscillator();
      const filter = this.ctx!.createBiquadFilter();
      const g = this.ctx!.createGain();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(n.freq, start);
      o2.frequency.setValueAtTime(n.freq * 2.0, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, start);
      filter.frequency.exponentialRampToValueAtTime(1100, start + n.dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(n.gain, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      o1.connect(filter);
      o2.connect(filter);
      filter.connect(g);
      g.connect(this.mixBus!);
      o1.start(start);
      o2.start(start);
      o1.stop(start + n.dur + 0.03);
      o2.stop(start + n.dur + 0.03);
    }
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
