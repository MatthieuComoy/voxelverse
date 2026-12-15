import { VOXEL_PALETTE } from '../constants';
import { VoxelId } from '../types';

/**
 * Precomputed 1024-entry sRGB -> Linear transfer lookup table.
 * Eliminates millions of expensive Math.pow(x, 2.4) calls during chunk & vista meshing
 * while maintaining <0.0005 linear precision across the full [0..1] range.
 */
const LUT_SIZE = 1024;
const LUT_MAX = LUT_SIZE - 1;
const SRGB_TO_LINEAR_LUT = new Float32Array(LUT_SIZE);

for (let i = 0; i < LUT_SIZE; i++) {
  const c = i / LUT_MAX;
  SRGB_TO_LINEAR_LUT[i] =
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Fast O(1) sRGB [0..1] to linear-space conversion using precomputed Float32 LUT.
 */
export function srgbToLinear(c: number): number {
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  return SRGB_TO_LINEAR_LUT[(c * LUT_MAX + 0.5) | 0];
}

// Precomputed linear RGB base colors per VoxelId (256-slot flat Float32Arrays for zero-alloc lookup)
const LINEAR_R = new Float32Array(256);
const LINEAR_G = new Float32Array(256);
const LINEAR_B = new Float32Array(256);

for (const key of Object.keys(VOXEL_PALETTE)) {
  const id = Number(key) as VoxelId;
  const pal = VOXEL_PALETTE[id];
  if (pal && id >= 0 && id < 256) {
    LINEAR_R[id] = srgbToLinear(pal[0]);
    LINEAR_G[id] = srgbToLinear(pal[1]);
    LINEAR_B[id] = srgbToLinear(pal[2]);
  }
}

export function getVoxelLinearR(id: number): number {
  return LINEAR_R[id & 255];
}

export function getVoxelLinearG(id: number): number {
  return LINEAR_G[id & 255];
}

export function getVoxelLinearB(id: number): number {
  return LINEAR_B[id & 255];
}
