import * as THREE from 'three';
import { SEA_LEVEL } from '../constants';
import {
  LostItemPickupPrompt,
  LostItemVisualKind,
  QuestRecord,
} from '../types';
import {
  CustomPaletteEntry,
  VoxelMeshAccumulator,
  VoxelVolume,
} from './voxelVolumeMesher';
import { WorldGenerator } from './worldGen';

interface SpawnedLostItem {
  quest: QuestRecord;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  itemGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  sparkleGroup: THREE.Group;
  sparkleMeshes: THREE.Mesh[];
  glintBeam: THREE.Mesh;
}

const LOST_ITEM_PALETTE: Record<number, CustomPaletteEntry> = {
  1: [0.54, 0.34, 0.19, 0.04, 0], // Warm saddle leather
  2: [0.36, 0.22, 0.12, 0.04, 0], // Dark oak / deep leather
  3: [0.92, 0.74, 0.24, 0.03, 0], // Gleaming brass / gold
  4: [0.76, 0.22, 0.20, 0.02, 0], // Crimson cloth / tassel / velvet
  5: [0.95, 0.91, 0.80, 0.02, 0], // Cream parchment / linen
  6: [0.58, 0.62, 0.68, 0.04, 0], // Forged steel / iron
  7: [0.78, 0.60, 0.32, 0.04, 0], // Golden wicker / wheat
  8: [0.32, 0.56, 0.30, 0.04, 0], // Fresh herb / emerald trim
  9: [1.0, 0.86, 0.44, 0.01, 1], // Warm emissive golden glint / lantern core
  10: [0.22, 0.24, 0.29, 0.03, 0], // Dark wrought iron
};

function buildLostItemGeometries(kind: LostItemVisualKind): {
  opaque: THREE.BufferGeometry | null;
  emissive: THREE.BufferGeometry | null;
} {
  // 0.08m micro-voxels on a 10x10x10 grid (~0.8m footprint) so lost items look crisp, tactile, and clearly recognizable!
  const vol = new VoxelVolume(10, 10, 10, 0.08, -0.4, 0, -0.4);

  if (kind === 'pouch') {
    // Bulging stitched leather travel satchel with brass clasp & strap
    vol.fillBox(2, 0, 3, 7, 4, 7, 1);
    vol.fillBox(3, 1, 2, 6, 4, 8, 1);
    vol.fillBox(2, 5, 3, 7, 5, 6, 2); // Top flap
    vol.fillBox(4, 3, 7, 5, 4, 8, 3); // Brass buckle
    vol.fillBox(3, 6, 4, 6, 6, 5, 2); // Cinched top
    vol.set(4, 5, 7, 9); // Subtle brass glint
    vol.fillBox(1, 0, 4, 1, 2, 5, 2); // Coiled leather strap beside pouch
  } else if (kind === 'tool') {
    // Artisan forging hammer / carving tool resting on a rolled leather cloth
    vol.fillBox(1, 0, 2, 8, 0, 7, 1); // Unrolled leather cloth
    vol.fillBox(2, 1, 4, 6, 1, 5, 2); // Oak tool handle
    vol.fillBox(6, 1, 2, 8, 3, 7, 6); // Heavy steel head
    vol.fillBox(7, 2, 3, 7, 3, 6, 3); // Brass collar band
    vol.set(7, 3, 4, 9); // Specular glint
  } else if (kind === 'key') {
    // Ornate golden-brass cellar key on an iron ring with crimson cloth tassel
    vol.fillBox(1, 0, 3, 4, 1, 6, 3); // Key bow
    vol.set(2, 0, 4, 0);
    vol.set(2, 1, 4, 0);
    vol.set(3, 0, 5, 0);
    vol.set(3, 1, 5, 0);
    vol.fillBox(4, 0, 4, 8, 1, 5, 3); // Key shaft
    vol.fillBox(7, 0, 6, 8, 1, 7, 3); // Key bit teeth
    vol.fillBox(6, 0, 6, 6, 1, 6, 3);
    vol.fillBox(0, 0, 4, 1, 1, 5, 6); // Iron ring
    vol.fillBox(0, 0, 6, 2, 1, 8, 4); // Crimson ribbon tassel
    vol.set(5, 1, 4, 9); // Golden glint
  } else if (kind === 'book') {
    // Leather-bound recipe ledger / prayer book with cream pages & brass clasp
    vol.fillBox(2, 0, 2, 7, 0, 7, 2); // Bottom leather cover
    vol.fillBox(2, 1, 2, 7, 2, 7, 5); // Thick cream parchment pages
    vol.fillBox(2, 3, 2, 7, 3, 7, 4); // Deep crimson-bound top cover
    vol.fillBox(2, 0, 2, 2, 3, 7, 2); // Ribbed spine
    vol.fillBox(7, 1, 4, 8, 2, 5, 3); // Brass clasp
    vol.fillBox(4, 3, 4, 5, 3, 5, 3); // Gilded cover emblem
    vol.set(5, 3, 4, 9);
  } else if (kind === 'lantern') {
    // Brass & iron storm lantern with glowing warm amber core
    vol.fillBox(3, 0, 3, 6, 1, 6, 10); // Dark iron base
    vol.fillBox(3, 2, 3, 3, 5, 3, 3); // 4 brass corner struts
    vol.fillBox(6, 2, 3, 6, 5, 3, 3);
    vol.fillBox(3, 2, 6, 3, 5, 6, 3);
    vol.fillBox(6, 2, 6, 6, 5, 6, 3);
    vol.fillBox(4, 2, 4, 5, 5, 5, 9); // Glowing warm glass core!
    vol.fillBox(2, 6, 2, 7, 6, 7, 3); // Brass hood brim
    vol.fillBox(3, 7, 3, 6, 7, 6, 10); // Chimney cap
    vol.fillBox(4, 8, 4, 5, 8, 5, 3); // Hanging ring
  } else if (kind === 'basket') {
    // Woven wicker basket with cream cloth & golden loaves/herbs inside
    vol.fillBox(2, 0, 2, 7, 3, 7, 7); // Wicker body
    vol.fillBox(3, 1, 3, 6, 3, 6, 5); // Cream cloth liner
    vol.fillBox(3, 3, 3, 5, 4, 5, 1); // Golden bread / goods
    vol.fillBox(5, 3, 5, 6, 4, 6, 8); // Fresh herbs peeking out
    vol.fillBox(2, 3, 4, 2, 5, 5, 2); // Arched wicker handle
    vol.fillBox(7, 3, 4, 7, 5, 5, 2);
    vol.fillBox(3, 6, 4, 6, 6, 5, 2);
    vol.set(4, 4, 4, 9);
  } else {
    // 'locket': Open velvet-lined wooden trinket box displaying a gleaming golden locket/signet
    vol.fillBox(2, 0, 3, 7, 2, 7, 2); // Wooden box base
    vol.fillBox(3, 2, 4, 6, 2, 6, 4); // Plush crimson velvet bed
    vol.fillBox(2, 3, 3, 7, 5, 3, 2); // Open hinged lid
    vol.fillBox(3, 3, 4, 6, 4, 4, 4); // Lid velvet lining
    vol.fillBox(4, 3, 5, 5, 3, 6, 3); // Gleaming golden locket/signet
    vol.set(4, 3, 5, 9); // Warm golden sparkle
    vol.fillBox(4, 1, 7, 5, 1, 7, 3); // Brass box latch
  }

  const acc = new VoxelMeshAccumulator();
  acc.appendVolume(vol, { customPalette: LOST_ITEM_PALETTE, seed: 503, cullBottomAtZero: true });
  const built = acc.build();
  return { opaque: built.opaqueGeometry, emissive: built.emissiveGeometry };
}

/**
 * Manages 3D micro-voxel Lost Quest Objects spawned near villages
 * for active fetch quests. Objects sit naturally on the ground with
 * a warm golden glint ring and gentle rising sparkles.
 */
export class QuestWorldObjectsSystem {
  public readonly group = new THREE.Group();

  private readonly itemsByQuestId = new Map<string, SpawnedLostItem>();
  private readonly geoCache = new Map<
    LostItemVisualKind,
    { opaque: THREE.BufferGeometry | null; emissive: THREE.BufferGeometry | null }
  >();

  private readonly opaqueMaterial: THREE.MeshStandardMaterial;
  private readonly emissiveMaterial: THREE.MeshStandardMaterial;
  private readonly sparkleGeo: THREE.OctahedronGeometry;
  private readonly sparkleMat: THREE.MeshBasicMaterial;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly beamGeo: THREE.CylinderGeometry;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly isSoftwareGl: boolean;
  private elapsed = 0;

  constructor(
    scene: THREE.Scene,
    sharedTerrainMat: THREE.MeshStandardMaterial,
    sharedEmissiveMat: THREE.MeshStandardMaterial,
    isSoftwareGl: boolean
  ) {
    this.opaqueMaterial = sharedTerrainMat;
    this.emissiveMaterial = sharedEmissiveMat;
    this.isSoftwareGl = isSoftwareGl;

    this.sparkleGeo = new THREE.OctahedronGeometry(0.065, 0);
    this.sparkleMat = new THREE.MeshBasicMaterial({
      color: 0xffe48a,
      transparent: true,
      opacity: 0.9,
    });

    this.ringGeo = new THREE.RingGeometry(0.56, 0.72, 24);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xf7c956,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Subtle warm golden light-mote column so lost items are discoverable in tall grass/woods
    this.beamGeo = new THREE.CylinderGeometry(0.08, 0.28, 5.2, 8, 1, true);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd978,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    scene.add(this.group);
  }

  private getItemGeometries(kind: LostItemVisualKind): {
    opaque: THREE.BufferGeometry | null;
    emissive: THREE.BufferGeometry | null;
  } {
    let cached = this.geoCache.get(kind);
    if (!cached) {
      cached = buildLostItemGeometries(kind);
      this.geoCache.set(kind, cached);
    }
    return cached;
  }

  public syncActiveLostItems(
    quests: readonly QuestRecord[],
    worldGen: WorldGenerator,
    sampleExactGroundY?: (x: number, z: number) => number
  ): void {
    const needed = new Set<string>();
    for (const q of quests) {
      if (q.itemCollected || q.status !== 'active') continue;
      needed.add(q.id);
      if (this.itemsByQuestId.has(q.id)) continue;

      const groundY = sampleExactGroundY
        ? sampleExactGroundY(q.target.x, q.target.z) + 1
        : worldGen.sampleColumn(Math.floor(q.target.x), Math.floor(q.target.z)).height + 1;
      const y = Math.max(SEA_LEVEL + 1, groundY);

      const root = new THREE.Group();
      root.position.set(q.target.x, y, q.target.z);

      const itemGroup = new THREE.Group();
      const geos = this.getItemGeometries(q.itemVisual);
      if (geos.opaque) {
        const mesh = new THREE.Mesh(geos.opaque, this.opaqueMaterial);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = !this.isSoftwareGl;
        itemGroup.add(mesh);
      }
      if (geos.emissive) {
        const emMesh = new THREE.Mesh(geos.emissive, this.emissiveMaterial);
        itemGroup.add(emMesh);
      }
      root.add(itemGroup);

      const ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
      ringMesh.position.y = 0.06;
      root.add(ringMesh);

      const glintBeam = new THREE.Mesh(this.beamGeo, this.beamMat);
      glintBeam.position.y = 2.65;
      root.add(glintBeam);

      // 4 gentle rising golden glint motes
      const sparkleGroup = new THREE.Group();
      const sparkleMeshes: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Mesh(this.sparkleGeo, this.sparkleMat);
        sparkleGroup.add(sp);
        sparkleMeshes.push(sp);
      }
      root.add(sparkleGroup);

      this.group.add(root);
      this.itemsByQuestId.set(q.id, {
        quest: q,
        x: q.target.x,
        y,
        z: q.target.z,
        group: root,
        itemGroup,
        ringMesh,
        sparkleGroup,
        sparkleMeshes,
        glintBeam,
      });
    }

    for (const [id, entry] of this.itemsByQuestId.entries()) {
      if (!needed.has(id)) {
        this.group.remove(entry.group);
        this.itemsByQuestId.delete(id);
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    for (const entry of this.itemsByQuestId.values()) {
      // Gentle resting hover-bob + slow turn so the lost object stands out in meadow grass
      entry.itemGroup.position.y = 0.08 + Math.sin(this.elapsed * 2.4) * 0.05;
      entry.itemGroup.rotation.y = this.elapsed * 0.65;

      const ringPulse = 1 + Math.sin(this.elapsed * 3.0) * 0.1;
      entry.ringMesh.scale.set(ringPulse, 1, ringPulse);

      for (let i = 0; i < entry.sparkleMeshes.length; i++) {
        const sp = entry.sparkleMeshes[i];
        const phase = (this.elapsed * 0.72 + i * 0.25) % 1;
        const ang = i * (Math.PI * 0.5) + this.elapsed * 0.9;
        const r = 0.34 + Math.sin(phase * Math.PI) * 0.14;
        sp.position.set(Math.cos(ang) * r, 0.2 + phase * 1.15, Math.sin(ang) * r);
        const s = Math.sin(phase * Math.PI) * 1.1;
        sp.scale.setScalar(Math.max(0.05, s));
      }
    }
  }

  public findNearestLostItem(
    playerPos: THREE.Vector3,
    maxDist = 4.3
  ): { item: SpawnedLostItem; prompt: LostItemPickupPrompt } | null {
    let best: SpawnedLostItem | null = null;
    let bestDist = maxDist;
    for (const entry of this.itemsByQuestId.values()) {
      if (Math.abs(entry.y - playerPos.y) > 4.2) continue;
      const d = Math.hypot(entry.x - playerPos.x, entry.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = entry;
      }
    }
    if (!best) return null;
    return {
      item: best,
      prompt: {
        questId: best.quest.id,
        itemName: best.quest.itemName,
        itemVisual: best.quest.itemVisual,
        questTitle: best.quest.title,
        ownerName: best.quest.giverName,
        distance: Math.round(bestDist * 10) / 10,
      },
    };
  }

  public clearAll(): void {
    for (const entry of this.itemsByQuestId.values()) {
      this.group.remove(entry.group);
    }
    this.itemsByQuestId.clear();
  }

  public dispose(): void {
    this.clearAll();
    for (const geos of this.geoCache.values()) {
      geos.opaque?.dispose();
      geos.emissive?.dispose();
    }
    this.geoCache.clear();
    this.sparkleGeo.dispose();
    this.sparkleMat.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
  }
}
