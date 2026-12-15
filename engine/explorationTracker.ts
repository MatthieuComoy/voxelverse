export const MAP_EXPLORE_RADIUS = 300;
const ANCHOR_SPACING = 36; // Record a new trail point whenever traveler moves > 36m from existing trail
const MAX_ANCHORS = 1800;

export interface ExploredAnchor {
  x: number;
  z: number;
}

/**
 * Tracks every area the traveler has explored so the 3D World Map reveals a
 * smooth 300-block radius around the player's entire journey and cloaks
 * unvisited territory in Fog of War. Persisted per world seed in localStorage.
 */
export class ExplorationTracker {
  private seed = 0;
  private anchors: ExploredAnchor[] = [];
  private version = 0;
  private radiusMultiplier = 1.0;

  public getVersion(): number {
    return this.version;
  }

  public setRadiusMultiplier(mult: number): void {
    const next = Math.max(1.0, Math.min(2.0, mult));
    if (Math.abs(next - this.radiusMultiplier) > 0.001) {
      this.radiusMultiplier = next;
      this.version++;
    }
  }

  public getExploreRadius(): number {
    return Math.round(MAP_EXPLORE_RADIUS * this.radiusMultiplier);
  }

  public loadForSeed(seed: number): void {
    this.seed = seed;
    this.anchors = [];
    this.version++;
    try {
      const raw = localStorage.getItem(this.storageKey(seed));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (
              Array.isArray(item) &&
              item.length === 2 &&
              typeof item[0] === 'number' &&
              typeof item[1] === 'number'
            ) {
              this.anchors.push({ x: item[0], z: item[1] });
            }
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  public recordPosition(worldX: number, worldZ: number): boolean {
    const rx = Math.round(worldX);
    const rz = Math.round(worldZ);
    const spacingSq = ANCHOR_SPACING * ANCHOR_SPACING;

    for (let i = this.anchors.length - 1; i >= 0; i--) {
      const a = this.anchors[i];
      const dx = rx - a.x;
      const dz = rz - a.z;
      if (dx * dx + dz * dz < spacingSq) {
        return false;
      }
    }

    this.anchors.push({ x: rx, z: rz });
    if (this.anchors.length > MAX_ANCHORS) {
      this.anchors.shift();
    }
    this.version++;
    this.save();
    return true;
  }

  /**
   * Returns only anchors that can possibly influence a map area centered at (cx, cz).
   * Keeps per-cell Fog of War distance checks ultra-fast during diorama rebuilds.
   */
  public getAnchorsNear(cx: number, cz: number, areaRadius: number): ExploredAnchor[] {
    const maxDist = areaRadius + this.getExploreRadius() + 40;
    const maxDistSq = maxDist * maxDist;
    const result: ExploredAnchor[] = [];
    for (let i = 0; i < this.anchors.length; i++) {
      const a = this.anchors[i];
      const dx = a.x - cx;
      const dz = a.z - cz;
      if (dx * dx + dz * dz <= maxDistSq) {
        result.push(a);
      }
    }
    return result;
  }

  public isExplored(worldX: number, worldZ: number, radius = this.getExploreRadius()): boolean {
    const rSq = radius * radius;
    for (let i = this.anchors.length - 1; i >= 0; i--) {
      const a = this.anchors[i];
      const dx = worldX - a.x;
      const dz = worldZ - a.z;
      if (dx * dx + dz * dz <= rSq) {
        return true;
      }
    }
    return false;
  }

  public distanceToExplored(
    worldX: number,
    worldZ: number,
    localAnchors?: readonly ExploredAnchor[]
  ): number {
    const list = localAnchors ?? this.anchors;
    let minSq = Infinity;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const dx = worldX - a.x;
      const dz = worldZ - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSq) minSq = dSq;
    }
    return Math.sqrt(minSq);
  }

  private storageKey(seed: number): string {
    return `voxelverse_explored_trail_${seed}`;
  }

  private save(): void {
    try {
      const compact = this.anchors.map((a) => [a.x, a.z]);
      localStorage.setItem(this.storageKey(this.seed), JSON.stringify(compact));
    } catch {
      // Ignore storage access errors
    }
  }
}
