import * as THREE from 'three';
import { HERALDRY_PALETTES, SEA_LEVEL, VOXEL_PALETTE } from '../constants';
import {
  BiomeId,
  LandmarkDescriptor,
  MapOverlaySnapshot,
  ProjectedKingdomLabel,
  ProjectedMapMarker,
  ProjectedRegionLabel,
  RoadSegment,
  VoxelId,
} from '../types';
import {
  ECONOMY_LABELS_I18N,
  Language,
  translateKingdomCrest,
  translateKingdomMotto,
  translateKingdomName,
  UI_STRINGS,
} from '../i18n';
import { ExplorationTracker, MAP_EXPLORE_RADIUS } from './explorationTracker';
import { toKingdomCrestData } from './kingdoms';
import { distanceToMeanderingRoad } from './landmarks';
import { hash2D, smoothstep } from './noise';
import { WorldGenerator } from './worldGen';

const MAP_STEP = 6;
const MAP_HALF_CELLS = 60; // 121x121 cells => 726m x 726m diorama clearly framing the 300m explored radius & fog rim
const MAP_Y_SCALE = 1.32; // Expressive vertical relief like Cube World's 3D map
const REBUILD_THRESHOLD = 48;

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

function getVoxelLinearRgb(vox: VoxelId, jitter = 0): [number, number, number] {
  const p = VOXEL_PALETTE[vox];
  return [
    srgbToLinear(p[0] + jitter),
    srgbToLinear(p[1] + jitter),
    srgbToLinear(p[2] + jitter),
  ];
}

function pushQuad(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  nx: number,
  ny: number,
  nz: number,
  r: number,
  g: number,
  b: number
): void {
  const base = pos.length / 3;
  pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  for (let i = 0; i < 4; i++) {
    norm.push(nx, ny, nz);
    col.push(r, g, b);
  }
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushBox(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  cx: number,
  yMin: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  r: number,
  g: number,
  b: number
): void {
  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;
  const y0 = yMin;
  const y1 = yMin + h;
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;

  // Top (+Y)
  pushQuad(pos, norm, col, idx, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, r * 1.05, g * 1.05, b * 1.05);
  // Front (+Z)
  pushQuad(pos, norm, col, idx, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, r * 0.88, g * 0.88, b * 0.88);
  // Back (-Z)
  pushQuad(pos, norm, col, idx, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, r * 0.82, g * 0.82, b * 0.82);
  // Right (+X)
  pushQuad(pos, norm, col, idx, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, r * 0.93, g * 0.93, b * 0.93);
  // Left (-X)
  pushQuad(pos, norm, col, idx, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, r * 0.78, g * 0.78, b * 0.78);
}

/**
 * Interactive Cube World-style 3D Voxel World Map Diorama.
 * Renders directly through the main WebGLRenderer (zero extra WebGL contexts) with
 * stepped-voxel biome terrain relief, winding roads, turquoise rivers, miniature 3D
 * church spires/castles/villages/cities/farms/ruins, and screen-projected labels.
 */
export class WorldMap3D {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconArrow: THREE.Mesh;
  private readonly beaconRing: THREE.Mesh;

  private terrainMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private landmarkMesh: THREE.Mesh | null = null;

  private lastBuildX = Number.NaN;
  private lastBuildZ = Number.NaN;
  private lastBuildSeed = -1;
  private lastExplorationVersion = -1;
  private showBorders = true;

  // Smooth damped orbital camera state
  private targetX = 0;
  private targetZ = 0;
  private desiredTargetX = 0;
  private desiredTargetZ = 0;
  private targetY = SEA_LEVEL * MAP_Y_SCALE;

  private yaw = 0.42;
  private desiredYaw = 0.42;
  private pitch = 0.94;
  private desiredPitch = 0.94;
  private distance = 275;
  private desiredDistance = 275;

  private elapsed = 0;
  private readonly projVec = new THREE.Vector3();
  private readonly projFwd = new THREE.Vector3();

  constructor(width: number, height: number) {
    const skyBg = new THREE.Color('#84c2ee');
    this.scene.background = skyBg;
    this.scene.fog = new THREE.FogExp2('#8cc8f2', 0.00072);

    this.camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 4, 2400);

    // Crisp Cube World cartographic lighting
    const hemi = new THREE.HemisphereLight('#c4e7ff', '#4b5c48', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff4dd', 2.05);
    sun.position.set(220, 340, 170);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#9ad0ff', 0.45);
    rim.position.set(-200, 140, -190);
    this.scene.add(rim);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: false,
    });

    this.waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    // 3D Traveler Beacon (floating golden voxel chevron + ring on terrain)
    const arrowGeo = new THREE.ConeGeometry(4.2, 10.5, 4);
    arrowGeo.rotateX(Math.PI); // Point downward onto the terrain
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    this.beaconArrow = new THREE.Mesh(arrowGeo, arrowMat);
    this.beaconArrow.position.y = 9.5;
    this.beaconGroup.add(this.beaconArrow);

    const ringGeo = new THREE.RingGeometry(4.8, 7.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.beaconRing.position.y = 1.4;
    this.beaconGroup.add(this.beaconRing);

    this.scene.add(this.beaconGroup);
  }

  public onResize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public invalidate(): void {
    this.lastBuildSeed = -1;
    this.lastExplorationVersion = -1;
    this.lastBuildX = Number.NaN;
    this.lastBuildZ = Number.NaN;
  }

  public toggleShowBorders(): boolean {
    this.showBorders = !this.showBorders;
    this.invalidate();
    return this.showBorders;
  }

  public openAt(
    playerPos: THREE.Vector3,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    this.targetX = playerPos.x;
    this.targetZ = playerPos.z;
    this.desiredTargetX = playerPos.x;
    this.desiredTargetZ = playerPos.z;
    const h = worldGen.sampleColumn(Math.round(playerPos.x), Math.round(playerPos.z)).height;
    this.targetY = Math.max(SEA_LEVEL, h) * MAP_Y_SCALE;
    this.ensureDioramaBuilt(this.targetX, this.targetZ, worldGen, exploration);
  }

  public panTo(wx: number, wz: number): void {
    this.desiredTargetX = wx;
    this.desiredTargetZ = wz;
  }

  public panByScreenDelta(dx: number, dy: number): void {
    // Scale pan speed naturally with camera altitude/distance
    const scale = this.distance * 0.00175;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Screen right = (cosY, -sinY), Screen down = (sinY, cosY) projected on XZ
    this.desiredTargetX -= (dx * cosY + dy * sinY) * scale;
    this.desiredTargetZ -= (-dx * sinY + dy * cosY) * scale;
  }

  public panByKeys(forward: number, right: number, yawTurn: number, dt: number): void {
    if (yawTurn !== 0) {
      this.desiredYaw += yawTurn * dt * 1.45;
    }
    if (forward === 0 && right === 0) return;
    const speed = this.distance * 0.85 * dt;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    this.desiredTargetX += (right * cosY - forward * sinY) * speed;
    this.desiredTargetZ += (-right * sinY - forward * cosY) * speed;
  }

  public orbitByDelta(dx: number, dy: number): void {
    this.desiredYaw -= dx * 0.006;
    this.desiredPitch = THREE.MathUtils.clamp(this.desiredPitch + dy * 0.0055, 0.42, 1.42);
  }

  public zoomByDelta(deltaY: number): void {
    const mult = Math.exp(deltaY * 0.0011);
    this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance * mult, 95, 560);
  }

  public zoomByFactor(factor: number): void {
    this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance * factor, 95, 560);
  }

  private ensureDioramaBuilt(
    cx: number,
    cz: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    const snap = MAP_STEP * 4;
    const bx = Math.round(cx / snap) * snap;
    const bz = Math.round(cz / snap) * snap;
    const dist = Math.hypot(bx - this.lastBuildX, bz - this.lastBuildZ);
    const expVer = exploration.getVersion();
    if (
      this.lastBuildSeed === worldGen.seed &&
      this.lastExplorationVersion === expVer &&
      Number.isFinite(dist) &&
      dist < REBUILD_THRESHOLD
    ) {
      return;
    }
    this.lastBuildSeed = worldGen.seed;
    this.lastExplorationVersion = expVer;
    this.lastBuildX = bx;
    this.lastBuildZ = bz;
    this.rebuildDiorama(bx, bz, worldGen, exploration);
  }

  private collectRoadsAround(centerX: number, centerZ: number, worldGen: WorldGenerator): RoadSegment[] {
    return worldGen.landmarks.getNearbyRoads(centerX, centerZ);
  }

  private rebuildDiorama(
    centerX: number,
    centerZ: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    this.disposeMeshes();

    const step = MAP_STEP;
    const half = MAP_HALF_CELLS;
    const gridW = half * 2 + 1;
    const mapRadius = half * step;
    const maxR2 = (mapRadius + step * 0.5) * (mapRadius + step * 0.5);

    const heights = new Float32Array(gridW * gridW);
    const colR = new Float32Array(gridW * gridW);
    const colG = new Float32Array(gridW * gridW);
    const colB = new Float32Array(gridW * gridW);
    const isWater = new Uint8Array(gridW * gridW);
    const isDeepSea = new Uint8Array(gridW * gridW);
    const isFog = new Uint8Array(gridW * gridW);
    const active = new Uint8Array(gridW * gridW);

    const localAnchors = exploration.getAnchorsNear(centerX, centerZ, mapRadius);
    const roads = this.collectRoadsAround(centerX, centerZ, worldGen);

    // Base uncharted Fog of War cloud-sea color (soft pale atmospheric mist-blue)
    const fogEdgeStart = MAP_EXPLORE_RADIUS - 32;

    for (let gz = 0; gz < gridW; gz++) {
      const dz = (gz - half) * step;
      const wz = centerZ + dz;
      for (let gx = 0; gx < gridW; gx++) {
        const dx = (gx - half) * step;
        const wx = centerX + dx;
        const i = gx + gz * gridW;
        if (dx * dx + dz * dz > maxR2) {
          active[i] = 0;
          continue;
        }
        active[i] = 1;

        // Soft billowing cloud elevation for Fog of War
        const cloudWave =
          Math.sin(wx * 0.021 + wz * 0.017) * 2.2 +
          Math.cos(wx * 0.036 - wz * 0.029) * 1.4 +
          (hash2D(wx, wz, 991) - 0.5) * 1.4;
        const fogHeight = Math.round(SEA_LEVEL + 17 + cloudWave) * MAP_Y_SCALE;
        const cloudTone = 0.78 + cloudWave * 0.022;
        const fogR = srgbToLinear(cloudTone * 0.93);
        const fogG = srgbToLinear(cloudTone * 1.03);
        const fogB = srgbToLinear(Math.min(1, cloudTone * 1.14));

        const distToTrail = exploration.distanceToExplored(wx, wz, localAnchors);

        // Unexplored Fog of War: hide all terrain, borders, rivers, roads & landmarks beneath soft voxel clouds!
        if (distToTrail > MAP_EXPLORE_RADIUS) {
          isFog[i] = 1;
          heights[i] = fogHeight;
          colR[i] = fogR;
          colG[i] = fogG;
          colB[i] = fogB;
          continue;
        }

        const sample = worldGen.sampleColumn(wx, wz);
        let h = sample.height;
        const rDet = hash2D(wx, wz, worldGen.seed + 13);

        // Check winding cross-country roads (Royal Highways vs Country Lanes)
        let onRoad = sample.onRoad;
        let isRoyalRoad = sample.roadTier === 'royal';
        if (!onRoad && h > SEA_LEVEL) {
          for (let ri = 0; ri < roads.length; ri++) {
            const road = roads[ri];
            const width = road.tier === 'royal' ? 5.2 : 3.9;
            if (distanceToMeanderingRoad(wx, wz, road) < width) {
              onRoad = true;
              if (road.tier === 'royal') isRoyalRoad = true;
              break;
            }
          }
        }

        let vox = VoxelId.GRASS;
        let treeBump = 0;

        if (h <= SEA_LEVEL) {
          isWater[i] = 1;
          isDeepSea[i] = sample.seaFactor > 0.35 ? 1 : 0;
          vox = VoxelId.SAND;
        } else if (onRoad) {
          vox = isRoyalRoad ? VoxelId.COBBLE : VoxelId.PATH_GRAVEL;
        } else if (sample.landmark && sample.landmarkBlend > 0.55) {
          vox = sample.landmark.kind === 'farm' ? VoxelId.WHEAT_CROP : VoxelId.COBBLE;
        } else if (sample.biome === BiomeId.COASTAL_SHORE) {
          vox = h <= SEA_LEVEL + 2 ? VoxelId.SAND : rDet > 0.72 ? VoxelId.COASTAL_ROCK : VoxelId.MEADOW_GRASS;
        } else if (h >= 66 || sample.biome === BiomeId.ALPINE_PEAKS) {
          vox = VoxelId.SNOW;
        } else if (sample.biome === BiomeId.ROCKY_MOUNTAINS) {
          vox = h > 52 ? VoxelId.STONE : rDet > 0.35 ? VoxelId.ROCKY_SCREE : VoxelId.GRASS;
        } else if (sample.biome === BiomeId.SUNBAKED_SAVANNA) {
          if (rDet > 0.80) {
            vox = VoxelId.LEAVES_ACACIA;
            treeBump = 1.6;
          } else {
            vox = VoxelId.SAVANNA_GRASS;
          }
        } else if (sample.biome === BiomeId.BLOSSOM_GROVE) {
          if (rDet > 0.44) {
            vox = VoxelId.LEAVES_SAKURA;
            treeBump = 2.0;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.AUTUMN_WOODS) {
          if (rDet > 0.36) {
            vox = VoxelId.LEAVES_AUTUMN;
            treeBump = 2.2;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.PINE_TAIGA) {
          if (rDet > 0.26) {
            vox = VoxelId.LEAVES_PINE;
            treeBump = 2.6;
          } else {
            vox = VoxelId.FOREST_MOSS;
          }
        } else if (sample.biome === BiomeId.DENSE_FOREST) {
          if (rDet > 0.54) {
            vox = VoxelId.LEAVES_OAK;
            treeBump = 2.5;
          } else if (rDet > 0.28) {
            vox = VoxelId.LEAVES_BIRCH;
            treeBump = 2.1;
          } else {
            vox = VoxelId.FOREST_MOSS;
          }
        } else if (sample.biome === BiomeId.GRASSY_PLAINS) {
          if (rDet > 0.92) {
            vox = VoxelId.LEAVES_OAK;
            treeBump = 1.8;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.RIVER_VALLEY) {
          vox = rDet > 0.82 ? VoxelId.LEAVES_WILLOW : VoxelId.GRASS;
          if (rDet > 0.82) treeBump = 1.8;
        }

        // Quantize gently to stepped Cube World voxel terraces!
        const yTerrain = Math.round(h + treeBump) * MAP_Y_SCALE;
        const pal = VOXEL_PALETTE[vox];
        const j = (hash2D(wx * 3, wz * 3, worldGen.seed + 5) - 0.5) * pal[3] * 1.5;
        let r = srgbToLinear(pal[0] + j);
        let g = srgbToLinear(pal[1] + j);
        let b = srgbToLinear(pal[2] + j);

        // Soft cartographic Kingdom border tint (dry explored land only)
        if (this.showBorders && !isWater[i] && sample.seaFactor < 0.2) {
          const ks = worldGen.kingdoms.sampleKingdomAt(wx, wz);
          const kr = srgbToLinear(ks.kingdom.primaryRgb[0]);
          const kg = srgbToLinear(ks.kingdom.primaryRgb[1]);
          const kb = srgbToLinear(ks.kingdom.primaryRgb[2]);
          if (ks.borderDistance < 28) {
            // Crisp ribbon right along the realm frontier + soft inward fade
            const edgeStrength = 0.14 + 0.38 * (1 - ks.borderDistance / 28);
            r = r * (1 - edgeStrength) + kr * edgeStrength;
            g = g * (1 - edgeStrength) + kg * edgeStrength;
            b = b * (1 - edgeStrength) + kb * edgeStrength;
          } else {
            // Very delicate 5% realm glaze so you can feel which kingdom you're looking at
            r = r * 0.95 + kr * 0.05;
            g = g * 0.95 + kg * 0.05;
            b = b * 0.95 + kb * 0.05;
          }
        }

        // Soft mist frontier transition across the outer 32m of the 300m exploration radius
        if (distToTrail > fogEdgeStart) {
          const t = smoothstep(fogEdgeStart, MAP_EXPLORE_RADIUS, distToTrail);
          heights[i] = yTerrain * (1 - t * 0.65) + fogHeight * (t * 0.65);
          colR[i] = r * (1 - t * 0.78) + fogR * (t * 0.78);
          colG[i] = g * (1 - t * 0.78) + fogG * (t * 0.78);
          colB[i] = b * (1 - t * 0.78) + fogB * (t * 0.78);
          if (t > 0.55) {
            isWater[i] = 0;
            isFog[i] = 1;
          }
        } else {
          heights[i] = yTerrain;
          colR[i] = r;
          colG[i] = g;
          colB[i] = b;
        }
      }
    }

    // Build stepped-voxel terrain mesh + water sheet
    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tCol: number[] = [];
    const tIdx: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wCol: number[] = [];
    const wIdx: number[] = [];

    const waterY = (SEA_LEVEL + 0.15) * MAP_Y_SCALE;
    const shallowWaterRgb = [srgbToLinear(0.18), srgbToLinear(0.69), srgbToLinear(0.89)];
    const deepSeaRgb = [srgbToLinear(0.08), srgbToLinear(0.36), srgbToLinear(0.68)];
    const cliffPal = getVoxelLinearRgb(VoxelId.CLIFF_STONE);

    for (let gz = 0; gz < gridW; gz++) {
      const z0 = centerZ + (gz - half) * step - step * 0.5;
      const z1 = z0 + step;
      for (let gx = 0; gx < gridW; gx++) {
        const i = gx + gz * gridW;
        if (!active[i]) continue;

        const x0 = centerX + (gx - half) * step - step * 0.5;
        const x1 = x0 + step;
        const y = heights[i];
        const r = colR[i];
        const g = colG[i];
        const b = colB[i];
        const cellIsFog = isFog[i] === 1;

        // Top face
        pushQuad(tPos, tNorm, tCol, tIdx, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 1, 0, r, g, b);

        // Stepped skirts against lower neighbors (crisp granite cliffs for terrain, soft mist sides for Fog of War)
        const neighbors: Array<[number, number, number, number, [number, number, number], [number, number, number]]> = [
          [gx + 1, gz, 1, 0, [x1, 0, z1], [x1, 0, z0]],
          [gx - 1, gz, -1, 0, [x0, 0, z0], [x0, 0, z1]],
          [gx, gz + 1, 0, 1, [x0, 0, z1], [x1, 0, z1]],
          [gx, gz - 1, 0, -1, [x1, 0, z0], [x0, 0, z0]],
        ];

        for (let ni = 0; ni < 4; ni++) {
          const [nx, nz, nrmX, nrmZ, aXZ, bXZ] = neighbors[ni];
          const nIdx = nx >= 0 && nx < gridW && nz >= 0 && nz < gridW ? nx + nz * gridW : -1;
          const ny = nIdx >= 0 && active[nIdx] ? heights[nIdx] : (SEA_LEVEL - 8) * MAP_Y_SCALE;
          if (y > ny + 0.05) {
            let sr: number;
            let sg: number;
            let sb: number;
            if (cellIsFog) {
              sr = r * 0.89;
              sg = g * 0.90;
              sb = b * 0.92;
            } else {
              const steep = y - ny > 4.5 * MAP_Y_SCALE;
              sr = steep ? cliffPal[0] * 0.85 : r * 0.78;
              sg = steep ? cliffPal[1] * 0.85 : g * 0.78;
              sb = steep ? cliffPal[2] * 0.85 : b * 0.78;
            }
            pushQuad(
              tPos, tNorm, tCol, tIdx,
              [aXZ[0], ny, aXZ[2]],
              [bXZ[0], ny, bXZ[2]],
              [bXZ[0], y, bXZ[2]],
              [aXZ[0], y, aXZ[2]],
              nrmX, 0, nrmZ,
              sr, sg, sb
            );
          }
        }

        if (isWater[i]) {
          const wb = wPos.length / 3;
          const wc = isDeepSea[i] ? deepSeaRgb : shallowWaterRgb;
          wPos.push(x0, waterY, z1, x1, waterY, z1, x1, waterY, z0, x0, waterY, z0);
          wNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          for (let k = 0; k < 4; k++) {
            wCol.push(wc[0], wc[1], wc[2]);
          }
          wIdx.push(wb, wb + 1, wb + 2, wb, wb + 2, wb + 3);
        }
      }
    }

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    tGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
    tGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
    tGeo.setIndex(tIdx);
    this.terrainMesh = new THREE.Mesh(tGeo, this.terrainMat);
    this.scene.add(this.terrainMesh);

    if (wIdx.length > 0) {
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
      wGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
      wGeo.setIndex(wIdx);
      this.waterMesh = new THREE.Mesh(wGeo, this.waterMat);
      this.scene.add(this.waterMesh);
    }

    // Build 3D miniature architectural landmarks ONLY within explored territory!
    this.buildMiniatureLandmarks(centerX, centerZ, mapRadius, worldGen, exploration);
  }

  private buildMiniatureLandmarks(
    centerX: number,
    centerZ: number,
    maxRadius: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    const pos: number[] = [];
    const norm: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];

    const slate = getVoxelLinearRgb(VoxelId.DARK_SLATE);
    const gold = getVoxelLinearRgb(VoxelId.BANNER_GOLD);
    const mossy = getVoxelLinearRgb(VoxelId.MOSSY_BRICK);
    const wood = getVoxelLinearRgb(VoxelId.PLANK);
    const pierWood = getVoxelLinearRgb(VoxelId.PIER_WOOD);

    const landmarks = worldGen.landmarks.getNearbyLandmarks(centerX, centerZ, 1);
    for (const lm of landmarks) {
      if (Math.hypot(lm.centerX - centerX, lm.centerZ - centerZ) > maxRadius - 12) continue;
      // Keep landmarks completely hidden under Fog of War until player explores within 300 blocks
      if (!exploration.isExplored(lm.centerX, lm.centerZ, MAP_EXPLORE_RADIUS - 10)) continue;
      const baseY = lm.baseY * MAP_Y_SCALE;

      const kingdom =
        worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
        worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
      const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
      const kPrimary: [number, number, number] = [
        srgbToLinear(kPal.primaryRgb[0]),
        srgbToLinear(kPal.primaryRgb[1]),
        srgbToLinear(kPal.primaryRgb[2]),
      ];
      const stone = getVoxelLinearRgb(kingdom.theme.masonry);
      const plaster = getVoxelLinearRgb(kingdom.theme.wallPlaster);
      const primaryRoof = getVoxelLinearRgb(kingdom.theme.primaryRoof);

      if (lm.kind === 'village' || lm.kind === 'city') {
        // City / Capital stone perimeter wall + 4 corner towers + Royal Flag
        if (lm.kind === 'city') {
          const r = lm.radius * (lm.tier === 'capital' ? 0.92 : 0.86);
          const wallH = lm.tier === 'capital' ? 6.8 : 5.5;
          pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ - r, r * 2, wallH, 3, stone[0], stone[1], stone[2]);
          pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ + r, r * 2, wallH, 3, stone[0], stone[1], stone[2]);
          pushBox(pos, norm, col, idx, lm.centerX - r, baseY, lm.centerZ, 3, wallH, r * 2, stone[0], stone[1], stone[2]);
          pushBox(pos, norm, col, idx, lm.centerX + r, baseY, lm.centerZ, 3, wallH, r * 2, stone[0], stone[1], stone[2]);
          const corners: Array<[number, number]> = [
            [-r, -r], [r, -r], [-r, r], [r, r],
          ];
          for (const [cx, cz] of corners) {
            pushBox(pos, norm, col, idx, lm.centerX + cx, baseY, lm.centerZ + cz, 5.5, wallH + 4.2, 5.5, stone[0], stone[1], stone[2]);
            pushBox(pos, norm, col, idx, lm.centerX + cx, baseY + wallH + 4.2, lm.centerZ + cz, 4.2, 3.0, 4.2, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
          }
          // Prominent kingdom banner atop the central plaza/citadel
          pushBox(pos, norm, col, idx, lm.centerX, baseY + 11, lm.centerZ, 2.2, 7.5, 2.2, kPrimary[0], kPrimary[1], kPrimary[2]);
        }

        // Render miniature coastal harbor piers extending into sheltered bays
        for (const pier of lm.piers) {
          const midX = pier.startX + pier.dirX * pier.length * 0.5;
          const midZ = pier.startZ + pier.dirZ * pier.length * 0.5;
          const pw = pier.dirX !== 0 ? pier.length : Math.max(4, pier.width * 1.15);
          const pd = pier.dirZ !== 0 ? pier.length : Math.max(4, pier.width * 1.15);
          pushBox(pos, norm, col, idx, midX, pier.baseY * MAP_Y_SCALE - 1.2, midZ, pw, 2.2, pd, pierWood[0], pierWood[1], pierWood[2]);
        }

        // Render miniature buildings (highlighting the tall Church spire & Kingdom roof hues!)
        for (const b of lm.buildings) {
          if (b.role === 'church') {
            const cStone = getVoxelLinearRgb(b.masonryVoxel);
            pushBox(pos, norm, col, idx, b.x, baseY, b.z, 9.5, 8.5, 13.5, cStone[0], cStone[1], cStone[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + 8.5, b.z, 8.2, 3.2, 12.2, slate[0], slate[1], slate[2]);
            // Tall bell tower & spire rising dramatically above every village rooftop
            pushBox(pos, norm, col, idx, b.x, baseY + 8.0, b.z - 2.5, 6.2, 15.0, 6.2, cStone[0], cStone[1], cStone[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + 23.0, b.z - 2.5, 4.4, 7.5, 4.4, slate[0], slate[1], slate[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + 30.5, b.z - 2.5, 2.2, 5.5, 2.2, slate[0], slate[1], slate[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + 36.0, b.z - 2.5, 1.3, 3.2, 1.3, gold[0], gold[1], gold[2]);
          } else if (b.role === 'village_hall') {
            const hWall = getVoxelLinearRgb(b.wallVoxel);
            const hRoof = getVoxelLinearRgb(b.roofVoxel);
            pushBox(pos, norm, col, idx, b.x, baseY, b.z, Math.max(8, b.width * 0.9), 7.5, Math.max(7, b.depth * 0.9), hWall[0], hWall[1], hWall[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + 7.5, b.z, Math.max(7.2, b.width * 0.8), 3.6, Math.max(6.2, b.depth * 0.8), hRoof[0], hRoof[1], hRoof[2]);
          } else if (b.role !== 'market_stall' && b.role !== 'fish_stall') {
            const bWall = getVoxelLinearRgb(b.wallVoxel);
            const roof = getVoxelLinearRgb(b.roofVoxel);
            const bw = Math.max(5.5, b.width * 0.85);
            const bd = Math.max(5.5, b.depth * 0.85);
            const bh = b.stories === 2 ? 6.8 : 4.6;
            pushBox(pos, norm, col, idx, b.x, baseY, b.z, bw, bh, bd, bWall[0], bWall[1], bWall[2]);
            pushBox(pos, norm, col, idx, b.x, baseY + bh, b.z, bw * 0.9, 2.8, bd * 0.9, roof[0], roof[1], roof[2]);
          }
        }
      } else if (lm.kind === 'castle') {
        // Frontier / Highland Stone Fortress Keep + 4 Corner Turrets + Kingdom Banner
        pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 16, 13.5, 16, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX, baseY + 13.5, lm.centerZ, 11, 8.5, 11, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX, baseY + 22.0, lm.centerZ, 8.5, 4.5, 8.5, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
        pushBox(pos, norm, col, idx, lm.centerX, baseY + 26.5, lm.centerZ, 2.4, 6.5, 2.4, kPrimary[0], kPrimary[1], kPrimary[2]);
        const turrets: Array<[number, number]> = [
          [-11, -11], [11, -11], [-11, 11], [11, 11],
        ];
        for (const [tx, tz] of turrets) {
          pushBox(pos, norm, col, idx, lm.centerX + tx, baseY, lm.centerZ + tz, 6.2, 16.0, 6.2, stone[0], stone[1], stone[2]);
          pushBox(pos, norm, col, idx, lm.centerX + tx, baseY + 16.0, lm.centerZ + tz, 5.0, 4.0, 5.0, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
        }
      } else if (lm.kind === 'farm') {
        // Kingdom-styled barn + windmill tower
        pushBox(pos, norm, col, idx, lm.centerX - 6, baseY, lm.centerZ, 9.5, 5.5, 11, wood[0], wood[1], wood[2]);
        pushBox(pos, norm, col, idx, lm.centerX - 6, baseY + 5.5, lm.centerZ, 8.6, 3.2, 10, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
        if (lm.windmill) {
          pushBox(pos, norm, col, idx, lm.windmill.x, baseY, lm.windmill.z, 5.2, 15.0, 5.2, plaster[0], plaster[1], plaster[2]);
          pushBox(pos, norm, col, idx, lm.windmill.x, baseY + 15.0, lm.windmill.z, 4.0, 3.4, 4.0, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
        }
      } else if (lm.kind === 'ruins') {
        // Ancient mossy stone columns
        const cols: Array<[number, number, number]> = [
          [-7, -5, 11], [7, -5, 8.5], [-6, 6, 7.2], [6, 7, 10.5], [0, -8, 12.5],
        ];
        for (const [rx, rz, rh] of cols) {
          pushBox(pos, norm, col, idx, lm.centerX + rx, baseY, lm.centerZ + rz, 3.4, rh, 3.4, mossy[0], mossy[1], mossy[2]);
        }
      }
    }

    if (idx.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    this.landmarkMesh = new THREE.Mesh(geo, this.terrainMat);
    this.scene.add(this.landmarkMesh);
  }

  private projectToScreen(
    wx: number,
    wy: number,
    wz: number,
    width: number,
    height: number
  ): { x: number; y: number; visible: boolean } {
    this.projVec.set(wx, wy, wz).project(this.camera);
    const visible =
      this.projVec.z >= -1 &&
      this.projVec.z <= 1 &&
      this.projVec.x >= -1.08 &&
      this.projVec.x <= 1.08 &&
      this.projVec.y >= -1.08 &&
      this.projVec.y <= 1.08;
    return {
      x: (this.projVec.x * 0.5 + 0.5) * width,
      y: (-this.projVec.y * 0.5 + 0.5) * height,
      visible,
    };
  }

  public renderAndProject(
    renderer: THREE.WebGLRenderer,
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    discoveredIds: ReadonlySet<string>,
    width: number,
    height: number,
    lang: Language = 'en'
  ): MapOverlaySnapshot {
    this.elapsed += dt;

    // 1. Smoothly damp map orbital camera
    const smooth = 1 - Math.exp(-10 * dt);
    this.targetX += (this.desiredTargetX - this.targetX) * smooth;
    this.targetZ += (this.desiredTargetZ - this.targetZ) * smooth;
    this.yaw += (this.desiredYaw - this.yaw) * smooth;
    this.pitch += (this.desiredPitch - this.pitch) * smooth;
    this.distance += (this.desiredDistance - this.distance) * smooth;

    const centerExplored = exploration.isExplored(this.targetX, this.targetZ, MAP_EXPLORE_RADIUS);
    const centerCol = centerExplored
      ? worldGen.sampleColumn(Math.round(this.targetX), Math.round(this.targetZ))
      : null;
    const desiredY = centerCol
      ? Math.max(SEA_LEVEL, centerCol.height) * MAP_Y_SCALE
      : (SEA_LEVEL + 17) * MAP_Y_SCALE;
    this.targetY += (desiredY - this.targetY) * (1 - Math.exp(-6 * dt));

    // Rebuild 3D relief tile seamlessly as you pan across the world or explore new ground
    this.ensureDioramaBuilt(this.targetX, this.targetZ, worldGen, exploration);

    // Position orbital perspective camera around target
    const horizDist = Math.cos(this.pitch) * this.distance;
    const vertDist = Math.sin(this.pitch) * this.distance;
    this.camera.position.set(
      this.targetX + Math.sin(this.yaw) * horizDist,
      this.targetY + vertDist,
      this.targetZ + Math.cos(this.yaw) * horizDist
    );
    this.camera.lookAt(this.targetX, this.targetY, this.targetZ);
    this.camera.updateMatrixWorld();

    // Update 3D traveler beacon right on the map terrain
    const pGround = Math.max(
      SEA_LEVEL,
      worldGen.sampleColumn(Math.round(playerPos.x), Math.round(playerPos.z)).height
    );
    this.beaconGroup.position.set(playerPos.x, pGround * MAP_Y_SCALE, playerPos.z);
    this.beaconArrow.position.y = 9.5 + Math.sin(this.elapsed * 3.4) * 1.8;
    this.beaconArrow.rotation.y = this.elapsed * 1.4;
    const ringScale = 1 + Math.sin(this.elapsed * 2.6) * 0.14;
    this.beaconRing.scale.set(ringScale, ringScale, 1);

    // 2. Render 3D Map Diorama using the existing shared WebGLRenderer!
    renderer.render(this.scene, this.camera);

    // 3. Project Traveler position & facing direction arrow into screen space
    const pProj = this.projectToScreen(
      playerPos.x,
      pGround * MAP_Y_SCALE + 4,
      playerPos.z,
      width,
      height
    );
    // Compute player heading angle in screen space using a short forward sample along (+sin(yaw), -cos(yaw))
    const fwdX = playerPos.x + Math.sin(playerYaw) * 14;
    const fwdZ = playerPos.z - Math.cos(playerYaw) * 14;
    this.projFwd.set(fwdX, pGround * MAP_Y_SCALE + 4, fwdZ).project(this.camera);
    const fScreenX = (this.projFwd.x * 0.5 + 0.5) * width;
    const fScreenY = (-this.projFwd.y * 0.5 + 0.5) * height;
    const playerHeadingScreenRad = Math.atan2(fScreenY - pProj.y, fScreenX - pProj.x);

    // 4. Project procedural region names ONLY for explored areas!
    const playerRegion = worldGen.regions.getRegionAt(playerPos.x, playerPos.z);
    const nearbyRegions = worldGen.regions.getNearbyRegions(this.targetX, this.targetZ, 1);
    const regions: ProjectedRegionLabel[] = [];
    for (const reg of nearbyRegions) {
      let labelX = reg.centerX;
      let labelZ = reg.centerZ;
      const centerIsExplored = exploration.isExplored(reg.centerX, reg.centerZ, MAP_EXPLORE_RADIUS);

      if (!centerIsExplored) {
        // Always show the traveler's current region gently inside their explored circle
        if (reg.id === playerRegion.id) {
          const vx = reg.centerX - playerPos.x;
          const vz = reg.centerZ - playerPos.z;
          const vLen = Math.hypot(vx, vz) || 1;
          const clamped = Math.min(135, vLen);
          labelX = Math.round(playerPos.x + (vx / vLen) * clamped);
          labelZ = Math.round(playerPos.z + (vz / vLen) * clamped);
        } else {
          continue;
        }
      }

      if (Math.hypot(labelX - this.targetX, labelZ - this.targetZ) > 520) continue;
      const rh = Math.max(SEA_LEVEL, worldGen.sampleColumn(labelX, labelZ).height);
      const sp = this.projectToScreen(labelX, rh * MAP_Y_SCALE + 22, labelZ, width, height);
      if (sp.visible && sp.x > 60 && sp.x < width - 60 && sp.y > 65 && sp.y < height - 70) {
        regions.push({
          id: reg.id,
          name: reg.name,
          biome: reg.biome,
          kingdomName: translateKingdomName(reg.kingdomName, lang),
          screenX: sp.x,
          screenY: sp.y,
        });
      }
    }

    // 4b. Project explored Kingdom Crest banners (never revealing unexplored Fog of War realms!)
    const playerKingdom = worldGen.kingdoms.getKingdomAt(playerPos.x, playerPos.z);
    const nearbyKingdoms = worldGen.kingdoms.getNearbyKingdoms(this.targetX, this.targetZ, 1);
    const kingdoms: ProjectedKingdomLabel[] = [];
    const seenKingdomIds = new Set<string>();
    for (const k of nearbyKingdoms) {
      if (seenKingdomIds.has(k.id)) continue;
      seenKingdomIds.add(k.id);

      let kx = k.centerX;
      let kz = k.centerZ;
      let anchorValid = exploration.isExplored(kx, kz, MAP_EXPLORE_RADIUS - 20);

      if (!anchorValid && k.id === playerKingdom.id) {
        // Place the traveler's home kingdom crest gracefully inside their explored territory
        const vx = k.centerX - playerPos.x;
        const vz = k.centerZ - playerPos.z;
        const vLen = Math.hypot(vx, vz) || 1;
        const offset = Math.min(145, Math.max(70, vLen * 0.4));
        kx = Math.round(playerPos.x + (vx / vLen) * offset);
        kz = Math.round(playerPos.z + (vz / vLen) * offset);
        anchorValid = true;
      }

      if (!anchorValid) continue;
      if (Math.hypot(kx - this.targetX, kz - this.targetZ) > 460) continue;

      const colAtK = worldGen.sampleColumn(kx, kz);
      if (colAtK.biome === BiomeId.OPEN_SEA) continue;
      const sp = this.projectToScreen(
        kx,
        Math.max(SEA_LEVEL, colAtK.height) * MAP_Y_SCALE + 56,
        kz,
        width,
        height
      );
      if (sp.visible && sp.x > 95 && sp.x < width - 95 && sp.y > 88 && sp.y < height - 95) {
        const crest = toKingdomCrestData(k);
        kingdoms.push({
          crest: translateKingdomCrest(crest, lang) ?? crest,
          motto: translateKingdomMotto(k.motto, lang),
          screenX: sp.x,
          screenY: sp.y,
        });
      }
    }

    // 5. Project ONLY explored landmarks (discovered named markers with economy badges & explored '?' landmarks within 300m of trail)
    const nearbyLandmarks: LandmarkDescriptor[] = worldGen.landmarks.getNearbyLandmarks(
      this.targetX,
      this.targetZ,
      1
    );
    const markers: ProjectedMapMarker[] = [];
    for (const lm of nearbyLandmarks) {
      const distFromPlayer = Math.hypot(lm.centerX - playerPos.x, lm.centerZ - playerPos.z);
      const distFromTarget = Math.hypot(lm.centerX - this.targetX, lm.centerZ - this.targetZ);
      const discovered = discoveredIds.has(lm.id);
      const explored = exploration.isExplored(lm.centerX, lm.centerZ, MAP_EXPLORE_RADIUS);

      // Hide everything outside the 300-block explored Fog of War radius!
      if (!discovered && !explored) continue;
      if (distFromTarget > MAP_HALF_CELLS * MAP_STEP + 30) continue;

      const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
      const elevationOffset =
        lm.tier === 'capital'
          ? 44
          : lm.kind === 'village' || lm.kind === 'city'
            ? 38
            : lm.kind === 'castle'
              ? 32
              : 18;
      const sp = this.projectToScreen(
        lm.centerX,
        lm.baseY * MAP_Y_SCALE + elevationOffset,
        lm.centerZ,
        width,
        height
      );
      if (!sp.visible) continue;
      if (sp.x < -20 || sp.x > width + 20 || sp.y < -20 || sp.y > height + 20) continue;

      markers.push({
        id: lm.id,
        kind: lm.kind,
        tier: lm.tier,
        economy: lm.economy,
        economyLabel: ECONOMY_LABELS_I18N[lang][lm.economy],
        kingdomName: translateKingdomName(lm.kingdomName, lang),
        kingdomPrimaryHex: kPal.primaryHex,
        kingdomSecondaryHex: kPal.secondaryHex,
        name: lm.name,
        subtitle: lang === 'fr' ? lm.subtitleFr : lm.subtitle,
        description: lang === 'fr' ? lm.descriptionFr : lm.description,
        discovered,
        worldX: lm.centerX,
        worldZ: lm.centerZ,
        screenX: sp.x,
        screenY: sp.y,
        distanceFromPlayer: Math.round(distFromPlayer),
      });
    }

    const centerRegion = centerExplored
      ? worldGen.regions.getRegionAt(this.targetX, this.targetZ)
      : null;
    const rawCenterKingdom =
      centerExplored && centerCol && centerCol.biome !== BiomeId.OPEN_SEA
        ? toKingdomCrestData(worldGen.kingdoms.getKingdomAt(this.targetX, this.targetZ))
        : null;
    const centerKingdom = translateKingdomCrest(rawCenterKingdom, lang);

    return {
      centerRegionName: centerRegion ? centerRegion.name : UI_STRINGS[lang].unchartedLands,
      centerKingdom,
      centerBiome: centerCol ? centerCol.biome : 'Fog of War',
      centerWorldX: Math.round(this.targetX),
      centerWorldZ: Math.round(this.targetZ),
      zoomLevel: Math.round(((560 - this.distance) / (560 - 95)) * 100),
      showBorders: this.showBorders,
      playerScreenX: pProj.x,
      playerScreenY: pProj.y,
      playerVisible: pProj.visible && pProj.x >= 0 && pProj.x <= width && pProj.y >= 0 && pProj.y <= height,
      playerHeadingScreenRad,
      markers,
      regions,
      kingdoms,
    };
  }

  private disposeMeshes(): void {
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh = null;
    }
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      this.waterMesh = null;
    }
    if (this.landmarkMesh) {
      this.scene.remove(this.landmarkMesh);
      this.landmarkMesh.geometry.dispose();
      this.landmarkMesh = null;
    }
  }

  public dispose(): void {
    this.disposeMeshes();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.beaconArrow.geometry.dispose();
    (this.beaconArrow.material as THREE.Material).dispose();
    this.beaconRing.geometry.dispose();
    (this.beaconRing.material as THREE.Material).dispose();
  }
}
