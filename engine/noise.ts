/**
 * Deterministic, zero-allocation 2D and 3D gradient noise (Perlin-grade)
 * with flat Int8 gradient tables, fBM, ridged multifractal, and spatial hashing
 * optimized for high-throughput procedural voxel chunk & vista streaming.
 */

// Flattened 12-direction 3D gradient vectors (avoids JS tuple array indirection on every sample)
const GRAD3_X = new Int8Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]);
const GRAD3_Y = new Int8Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]);
const GRAD3_Z = new Int8Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1]);

export class SeededNoise {
  public readonly seed: number;
  private readonly perm = new Uint8Array(512);
  private readonly permMod12 = new Uint8Array(512);

  constructor(seed: number) {
    this.seed = seed >>> 0;
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    // Mulberry32 shuffle
    let s = this.seed || 1337;
    const nextRand = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = 255; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }

    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
  }

  public noise2D(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const X = ix & 255;
    const Y = iy & 255;
    const xf = x - ix;
    const yf = y - iy;

    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);

    const perm = this.perm;
    const pm12 = this.permMod12;

    const pX = perm[X];
    const pX1 = perm[X + 1];

    const aa = pm12[pX + Y];
    const ab = pm12[pX + Y + 1];
    const ba = pm12[pX1 + Y];
    const bb = pm12[pX1 + Y + 1];

    const xf1 = xf - 1;
    const yf1 = yf - 1;

    const n00 = GRAD3_X[aa] * xf + GRAD3_Y[aa] * yf;
    const n10 = GRAD3_X[ba] * xf1 + GRAD3_Y[ba] * yf;
    const n01 = GRAD3_X[ab] * xf + GRAD3_Y[ab] * yf1;
    const n11 = GRAD3_X[bb] * xf1 + GRAD3_Y[bb] * yf1;

    const x1 = n00 + u * (n10 - n00);
    const x2 = n01 + u * (n11 - n01);

    return x1 + v * (x2 - x1);
  }

  public noise3D(x: number, y: number, z: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const X = ix & 255;
    const Y = iy & 255;
    const Z = iz & 255;

    const xf = x - ix;
    const yf = y - iy;
    const zf = z - iz;

    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const w = zf * zf * zf * (zf * (zf * 6 - 15) + 10);

    const perm = this.perm;
    const pm12 = this.permMod12;

    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;

    const xf1 = xf - 1;
    const yf1 = yf - 1;
    const zf1 = zf - 1;

    const gAA = pm12[AA];
    const gBA = pm12[BA];
    const gAB = pm12[AB];
    const gBB = pm12[BB];
    const gAA1 = pm12[AA + 1];
    const gBA1 = pm12[BA + 1];
    const gAB1 = pm12[AB + 1];
    const gBB1 = pm12[BB + 1];

    const dAA = GRAD3_X[gAA] * xf + GRAD3_Y[gAA] * yf + GRAD3_Z[gAA] * zf;
    const dBA = GRAD3_X[gBA] * xf1 + GRAD3_Y[gBA] * yf + GRAD3_Z[gBA] * zf;
    const dAB = GRAD3_X[gAB] * xf + GRAD3_Y[gAB] * yf1 + GRAD3_Z[gAB] * zf;
    const dBB = GRAD3_X[gBB] * xf1 + GRAD3_Y[gBB] * yf1 + GRAD3_Z[gBB] * zf;

    const x1 = dAA + u * (dBA - dAA);
    const x2 = dAB + u * (dBB - dAB);
    const y1 = x1 + v * (x2 - x1);

    const dAA1 = GRAD3_X[gAA1] * xf + GRAD3_Y[gAA1] * yf + GRAD3_Z[gAA1] * zf1;
    const dBA1 = GRAD3_X[gBA1] * xf1 + GRAD3_Y[gBA1] * yf + GRAD3_Z[gBA1] * zf1;
    const dAB1 = GRAD3_X[gAB1] * xf + GRAD3_Y[gAB1] * yf1 + GRAD3_Z[gAB1] * zf1;
    const dBB1 = GRAD3_X[gBB1] * xf1 + GRAD3_Y[gBB1] * yf1 + GRAD3_Z[gBB1] * zf1;

    const x3 = dAA1 + u * (dBA1 - dAA1);
    const x4 = dAB1 + u * (dBB1 - dAB1);
    const y2 = x3 + v * (x4 - x3);

    return y1 + w * (y2 - y1);
  }

  public fbm2D(x: number, y: number, octaves: number, lacunarity = 2.0, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise2D(x * freq, y * freq) * amp;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / norm;
  }

  public ridged2D(x: number, y: number, octaves: number, lacunarity = 2.05, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const raw = this.noise2D(x * freq, y * freq);
      let n = 1.0 - (raw < 0 ? -raw : raw);
      n = n * n * weight;
      const w = n * 1.8;
      weight = w > 1 ? 1 : w < 0 ? 0 : w;
      sum += n * amp;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / norm;
  }
}

export function hash2D(x: number, z: number, seed: number): number {
  let h =
    (Math.imul(x | 0, 374761393) +
      Math.imul(z | 0, 668265263) +
      Math.imul(seed | 0, 1442695041)) |
    0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3D(x: number, y: number, z: number, seed: number): number {
  let h =
    (Math.imul(x | 0, 374761393) +
      Math.imul(y | 0, 1597334677) +
      Math.imul(z | 0, 668265263) +
      Math.imul(seed | 0, 1442695041)) |
    0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = (x - edge0) / (edge1 - edge0);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}
