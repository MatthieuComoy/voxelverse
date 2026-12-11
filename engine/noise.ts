/**
 * Deterministic, allocation-free 2D and 3D gradient noise (Perlin/Simplex-grade)
 * with fBM, ridged multifractal, and spatial hashing for infinite voxel worlds.
 */

const GRAD3: ReadonlyArray<[number, number, number]> = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];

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

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(t: number, a: number, b: number): number {
    return a + t * (b - a);
  }

  public noise2D(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = this.fade(xf);
    const v = this.fade(yf);

    const perm = this.perm;
    const pm12 = this.permMod12;

    const aa = pm12[perm[X] + Y];
    const ab = pm12[perm[X] + Y + 1];
    const ba = pm12[perm[X + 1] + Y];
    const bb = pm12[perm[X + 1] + Y + 1];

    const gAA = GRAD3[aa];
    const gBA = GRAD3[ba];
    const gAB = GRAD3[ab];
    const gBB = GRAD3[bb];

    const x1 = this.lerp(
      u,
      gAA[0] * xf + gAA[1] * yf,
      gBA[0] * (xf - 1) + gBA[1] * yf
    );
    const x2 = this.lerp(
      u,
      gAB[0] * xf + gAB[1] * (yf - 1),
      gBB[0] * (xf - 1) + gBB[1] * (yf - 1)
    );

    return this.lerp(v, x1, x2);
  }

  public noise3D(x: number, y: number, z: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;

    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const zf = z - Math.floor(z);

    const u = this.fade(xf);
    const v = this.fade(yf);
    const w = this.fade(zf);

    const perm = this.perm;
    const pm12 = this.permMod12;

    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;

    const dot = (idx: number, dx: number, dy: number, dz: number) => {
      const g = GRAD3[pm12[idx]];
      return g[0] * dx + g[1] * dy + g[2] * dz;
    };

    const x1 = this.lerp(u, dot(AA, xf, yf, zf), dot(BA, xf - 1, yf, zf));
    const x2 = this.lerp(u, dot(AB, xf, yf - 1, zf), dot(BB, xf - 1, yf - 1, zf));
    const y1 = this.lerp(v, x1, x2);

    const x3 = this.lerp(u, dot(AA + 1, xf, yf, zf - 1), dot(BA + 1, xf - 1, yf, zf - 1));
    const x4 = this.lerp(
      u,
      dot(AB + 1, xf, yf - 1, zf - 1),
      dot(BB + 1, xf - 1, yf - 1, zf - 1)
    );
    const y2 = this.lerp(v, x3, x4);

    return this.lerp(w, y1, y2);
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
      let n = 1.0 - Math.abs(this.noise2D(x * freq, y * freq));
      n = n * n * weight;
      weight = Math.min(1, Math.max(0, n * 1.8));
      sum += n * amp;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / norm;
  }
}

export function hash2D(x: number, z: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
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
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
