import * as THREE from 'three';

/**
 * Reusable growable TypedArray mesh builder shared across chunk, volume, and distant-horizon meshers.
 * Avoids JS number[] GC churn and automatically emits compact Uint16Array index buffers when <= 65,535 vertices.
 */
export class GrowableMeshBuffer {
  public pos: Float32Array;
  public norm: Float32Array;
  public col: Float32Array;
  public idx: Uint32Array;
  public vertCount = 0;
  public idxCount = 0;

  private vertCapacity: number;
  private idxCapacity: number;

  constructor(initialVerts = 4096, initialIndices = 6144) {
    this.vertCapacity = initialVerts;
    this.idxCapacity = initialIndices;
    this.pos = new Float32Array(initialVerts * 3);
    this.norm = new Float32Array(initialVerts * 3);
    this.col = new Float32Array(initialVerts * 3);
    this.idx = new Uint32Array(initialIndices);
  }

  public reset(): void {
    this.vertCount = 0;
    this.idxCount = 0;
  }

  public ensureCapacity(extraVerts: number, extraIndices: number): void {
    const reqVerts = this.vertCount + extraVerts;
    if (reqVerts > this.vertCapacity) {
      let nextCap = this.vertCapacity;
      while (nextCap < reqVerts) nextCap = nextCap < 65536 ? nextCap * 2 : nextCap + 32768;
      const nextPos = new Float32Array(nextCap * 3);
      nextPos.set(this.pos.subarray(0, this.vertCount * 3));
      const nextNorm = new Float32Array(nextCap * 3);
      nextNorm.set(this.norm.subarray(0, this.vertCount * 3));
      const nextCol = new Float32Array(nextCap * 3);
      nextCol.set(this.col.subarray(0, this.vertCount * 3));
      this.pos = nextPos;
      this.norm = nextNorm;
      this.col = nextCol;
      this.vertCapacity = nextCap;
    }

    const reqIdx = this.idxCount + extraIndices;
    if (reqIdx > this.idxCapacity) {
      let nextIdxCap = this.idxCapacity;
      while (nextIdxCap < reqIdx) nextIdxCap = nextIdxCap < 131072 ? nextIdxCap * 2 : nextIdxCap + 65536;
      const nextIdx = new Uint32Array(nextIdxCap);
      nextIdx.set(this.idx.subarray(0, this.idxCount));
      this.idx = nextIdx;
      this.idxCapacity = nextIdxCap;
    }
  }

  public pushVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number
  ): void {
    const o = this.vertCount * 3;
    this.pos[o] = px;
    this.pos[o + 1] = py;
    this.pos[o + 2] = pz;
    this.norm[o] = nx;
    this.norm[o + 1] = ny;
    this.norm[o + 2] = nz;
    this.col[o] = r;
    this.col[o + 1] = g;
    this.col[o + 2] = b;
    this.vertCount++;
  }

  public pushQuadIndices(a: number, b: number, c: number, d: number): void {
    const io = this.idxCount;
    this.idx[io] = a;
    this.idx[io + 1] = b;
    this.idx[io + 2] = c;
    this.idx[io + 3] = a;
    this.idx[io + 4] = c;
    this.idx[io + 5] = d;
    this.idxCount = io + 6;
  }

  public pushTriIndices(a: number, b: number, c: number): void {
    const io = this.idxCount;
    this.idx[io] = a;
    this.idx[io + 1] = b;
    this.idx[io + 2] = c;
    this.idxCount = io + 3;
  }

  public toBufferGeometry(computeBox = false): THREE.BufferGeometry | null {
    if (this.vertCount === 0 || this.idxCount === 0) return null;

    const v3 = this.vertCount * 3;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, v3), 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(this.norm.slice(0, v3), 3));
    geom.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, v3), 3));

    if (this.vertCount <= 65535) {
      const u16 = new Uint16Array(this.idxCount);
      for (let i = 0; i < this.idxCount; i++) {
        u16[i] = this.idx[i];
      }
      geom.setIndex(new THREE.BufferAttribute(u16, 1));
    } else {
      geom.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.idxCount), 1));
    }

    if (computeBox) {
      geom.computeBoundingBox();
    }
    geom.computeBoundingSphere();
    return geom;
  }
}
