import * as THREE from 'three';
import { getSharedMicroVoxelMaterial, hexToPal, MV } from './microVoxelActors';
import { CustomPaletteEntry, VoxelMeshAccumulator, VoxelVolume } from './voxelVolumeMesher';
import { WildlifeFoodType } from './wildlifeCatalog';

export interface WildlifeRigResult {
  group: THREE.Group;
  legs: THREE.Group[];
  tail?: THREE.Group;
}

function seededPick(seed: number, salt: number, count: number): number {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return Math.floor((x - Math.floor(x)) * count);
}

function compileMesh(
  vol: VoxelVolume,
  palette: Record<number, CustomPaletteEntry>,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  seed: number
): THREE.Mesh {
  const acc = new VoxelMeshAccumulator();
  acc.appendVolume(vol, {
    worldX: offsetX,
    worldY: offsetY,
    worldZ: offsetZ,
    customPalette: palette,
    seed,
  });
  const { opaqueGeometry } = acc.build();
  const geo = opaqueGeometry ?? new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geo, getSharedMicroVoxelMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildFourLegs(
  group: THREE.Group,
  palette: Record<number, CustomPaletteEntry>,
  legOffsets: [number, number][],
  legW: number,
  legH: number,
  upperColor: number,
  lowerColor: number,
  seed: number,
  lowerRows = 2
): THREE.Group[] {
  const legs: THREE.Group[] = [];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, legH * MV, lz);
    const lv = new VoxelVolume(legW, legH, legW, MV);
    lv.fillBox(0, 0, 0, legW - 1, Math.min(legH - 1, lowerRows - 1), legW - 1, lowerColor);
    if (legH > lowerRows) {
      lv.fillBox(0, lowerRows, 0, legW - 1, legH - 1, legW - 1, upperColor);
    }
    pivot.add(
      compileMesh(lv, palette, -(legW * 0.5) * MV, -legH * MV, -(legW * 0.5) * MV, seed + i * 7)
    );
    group.add(pivot);
    legs.push(pivot);
  }
  return legs;
}

/** Spotted Meadow & River Valley Cow (raw H ~1.46m, scaled to ~1.58m) */
export function buildCowRig(seed: number): WildlifeRigResult {
  const variant = seededPick(seed, 17, 3);
  const coatBase = variant === 1 ? 0x8f5633 : variant === 2 ? 0xd9c29f : 0xf4f0e6;
  const spotColor = variant === 1 ? 0xf2ece0 : 0x2d2622;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(coatBase, 0.025),
    2: hexToPal(spotColor, 0.025),
    3: hexToPal(0xeab5ad, 0.02), // pink muzzle & udder
    4: hexToPal(0x221d19, 0.02), // hooves & nostrils
    5: hexToPal(0xe3d6bd, 0.02), // curved horns
    6: hexToPal(0x14171d, 0.01), // eyes
    7: hexToPal(0xd6a446, 0.02), // brass cowbell
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 15, 26, MV);
  // Broad barrel torso
  bv.fillBox(2, 1, 2, 11, 10, 19, 1);
  bv.fillBox(3, 10, 3, 10, 11, 18, 1);
  // Iconic cow patches
  bv.fillBox(2, 4, 4, 3, 9, 10, 2);
  bv.fillBox(10, 3, 11, 11, 9, 16, 2);
  bv.fillBox(4, 10, 7, 9, 11, 13, 2);
  // Pink udder underneath
  bv.fillBox(5, 0, 5, 8, 1, 8, 3);
  // Thick neck + brass bell
  bv.fillBox(4, 4, 18, 9, 11, 21, 1);
  bv.fillBox(6, 3, 20, 7, 4, 21, 7);
  // Broad sculpted cow head + wide snout
  bv.fillBox(3, 6, 20, 10, 12, 24, 1);
  bv.fillBox(4, 9, 21, 7, 12, 24, 2);
  bv.fillBox(4, 6, 24, 9, 9, 25, 3); // pink snout
  bv.set(5, 8, 25, 4);
  bv.set(8, 8, 25, 4);
  bv.set(3, 10, 23, 6);
  bv.set(10, 10, 23, 6);
  // Ears & short cream horns
  bv.fillBox(1, 10, 21, 2, 11, 22, 1);
  bv.fillBox(11, 10, 21, 12, 11, 22, 1);
  bv.fillBox(2, 12, 21, 3, 14, 21, 5);
  bv.fillBox(10, 12, 21, 11, 14, 21, 5);

  group.add(compileMesh(bv, P, -7 * MV, 9 * MV, -12 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 17 * MV, -10.5 * MV);
  const tv = new VoxelVolume(2, 9, 2, MV);
  tv.fillBox(0, 2, 0, 1, 8, 1, 1);
  tv.fillBox(0, 0, 0, 1, 2, 1, 2);
  tail.add(compileMesh(tv, P, -1 * MV, -8 * MV, -1 * MV, seed + 3));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.26, 0.36],
      [0.26, 0.36],
      [-0.26, -0.44],
      [0.26, -0.44],
    ],
    3,
    10,
    1,
    4,
    seed + 11,
    2
  );

  return { group, legs, tail };
}

/** Bold Striped Savanna Zebra (raw H ~1.64m, scaled to ~1.72m) */
export function buildZebraRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xf5f3ee, 0.015), // crisp white coat
    2: hexToPal(0x1f1e22, 0.02),  // charcoal stripes
    3: hexToPal(0x363338, 0.02),  // muzzle & hooves
    4: hexToPal(0x14171d, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 18, 25, MV);
  // Athletic equine torso
  bv.fillBox(2, 1, 2, 7, 8, 16, 1);
  // Bold vertical zebra stripes along barrel
  for (const sz of [3, 6, 9, 12, 15]) {
    bv.fillBox(2, 2, sz, 7, 8, sz, 2);
  }
  // Arched equine neck + spiky upright mane
  bv.fillBox(3, 6, 14, 6, 14, 18, 1);
  for (const ny of [8, 10, 12]) {
    bv.fillBox(3, ny, 14, 6, ny, 18, 2);
  }
  bv.fillBox(4, 8, 13, 5, 16, 14, 2); // upright striped mane
  // Sculpted equine head + dark muzzle
  bv.fillBox(3, 12, 17, 6, 16, 21, 1);
  bv.fillBox(3, 12, 21, 6, 14, 24, 3);
  bv.fillBox(3, 14, 18, 6, 15, 19, 2);
  bv.set(3, 15, 20, 4);
  bv.set(6, 15, 20, 4);
  // Tall pointed ears
  bv.fillBox(3, 16, 17, 3, 17, 18, 1);
  bv.fillBox(6, 16, 17, 6, 17, 18, 1);
  bv.set(3, 17, 17, 2);
  bv.set(6, 17, 17, 2);

  group.add(compileMesh(bv, P, -5 * MV, 11 * MV, -11 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 17 * MV, -9.5 * MV);
  const tv = new VoxelVolume(2, 8, 2, MV);
  tv.fillBox(0, 3, 0, 1, 7, 1, 1);
  tv.fillBox(0, 0, 0, 1, 3, 1, 2);
  tail.add(compileMesh(tv, P, -1 * MV, -7 * MV, -1 * MV, seed + 5));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.19, 0.34],
      [0.19, 0.34],
      [-0.19, -0.44],
      [0.19, -0.44],
    ],
    2,
    12,
    1,
    3,
    seed + 15,
    2
  );

  return { group, legs, tail };
}

/** Massive Shaggy Highland & Tundra Yak (raw H ~1.60m, scaled to ~1.84m) */
export function buildYakRig(seed: number): WildlifeRigResult {
  const isSnowy = seededPick(seed, 23, 3) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isSnowy ? 0xd9d4cc : 0x3b2d26, 0.03), // main shaggy coat
    2: hexToPal(isSnowy ? 0xbab3a8 : 0x261d18, 0.03), // lower shaggy skirt
    3: hexToPal(0xe5dbc8, 0.02),                      // wide curved horns
    4: hexToPal(0x1f1916, 0.02),                      // hooves & nose
    5: hexToPal(0x14171d, 0.01),                      // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(18, 17, 26, MV);
  // Broad humped torso + shaggy skirt hanging low
  bv.fillBox(3, 3, 2, 14, 12, 20, 1);
  bv.fillBox(4, 12, 9, 13, 15, 19, 1); // muscular shoulder hump
  bv.fillBox(2, 0, 3, 15, 4, 19, 2);   // thick shaggy skirt
  // Low heavy yak head + shaggy brow
  bv.fillBox(5, 5, 19, 12, 12, 24, 1);
  bv.fillBox(6, 5, 24, 11, 8, 25, 4);
  bv.fillBox(5, 11, 20, 12, 13, 23, 2);
  bv.set(5, 9, 23, 5);
  bv.set(12, 9, 23, 5);
  // Dramatic wide curved yak horns
  bv.fillBox(1, 11, 21, 5, 12, 22, 3);
  bv.fillBox(12, 11, 21, 16, 12, 22, 3);
  bv.fillBox(0, 12, 21, 1, 16, 22, 3);
  bv.fillBox(16, 12, 21, 17, 16, 22, 3);

  group.add(compileMesh(bv, P, -9 * MV, 7.5 * MV, -12 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 15 * MV, -10.5 * MV);
  const tv = new VoxelVolume(3, 8, 3, MV);
  tv.fillBox(0, 0, 0, 2, 7, 2, 2);
  tail.add(compileMesh(tv, P, -1.5 * MV, -7 * MV, -1.5 * MV, seed + 4));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.3, 0.36],
      [0.3, 0.36],
      [-0.3, -0.44],
      [0.3, -0.44],
    ],
    4,
    8,
    2,
    4,
    seed + 19,
    2
  );

  return { group, legs, tail };
}

/** Cozy Blossom Grove Panda (raw H ~1.28m, scaled to ~1.44m) */
export function buildPandaRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xf6f3ec, 0.02),  // cream-white fur
    2: hexToPal(0x1f2024, 0.02),  // charcoal black patches
    3: hexToPal(0x14171d, 0.01),  // nose & eyes
    4: hexToPal(0xd6d0c4, 0.02),  // soft shading
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 15, 22, MV);
  // Plump white torso with iconic black shoulder band
  bv.fillBox(2, 1, 2, 11, 9, 16, 1);
  bv.fillBox(3, 9, 3, 10, 10, 15, 1);
  bv.fillBox(2, 1, 11, 11, 10, 15, 2); // black shoulder saddle
  // Cute round white panda head
  bv.fillBox(3, 5, 15, 10, 12, 20, 1);
  bv.fillBox(5, 5, 20, 8, 8, 21, 1);
  bv.fillBox(6, 7, 21, 7, 7, 21, 3); // nose
  // Iconic black eye patches + round ears
  bv.fillBox(3, 8, 19, 4, 10, 20, 2);
  bv.fillBox(9, 8, 19, 10, 10, 20, 2);
  bv.fillBox(2, 12, 16, 4, 14, 18, 2);
  bv.fillBox(9, 12, 16, 11, 14, 18, 2);
  // Short stubby white tail
  bv.fillBox(6, 5, 1, 7, 7, 2, 1);

  group.add(compileMesh(bv, P, -7 * MV, 6.5 * MV, -10 * MV, seed));

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.28, 0.28],
      [0.28, 0.28],
      [-0.28, -0.38],
      [0.28, -0.38],
    ],
    4,
    7,
    2,
    2,
    seed + 21,
    2
  );

  return { group, legs };
}

/** Massive Woodland & Mountain Brown Bear (raw H ~1.28m, scaled to ~1.72m) */
export function buildBrownBearRig(seed: number): WildlifeRigResult {
  const variant = seededPick(seed, 29, 3);
  const furMain = variant === 1 ? 0x5c3c24 : variant === 2 ? 0x734a2c : 0x4d331f;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(furMain, 0.03),
    2: hexToPal(0x3a2415, 0.025), // darker legs & dorsal shade
    3: hexToPal(0xa87c52, 0.02),  // warm tan muzzle
    4: hexToPal(0x1b1614, 0.015), // nose & claws
    5: hexToPal(0x14171d, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 15, 25, MV);
  bv.fillBox(2, 1, 2, 11, 10, 18, 1);
  bv.fillBox(3, 10, 10, 10, 12, 18, 1); // grizzly shoulder hump
  bv.fillBox(3, 1, 2, 10, 3, 17, 2);
  // Broad heavy bear head + tan muzzle
  bv.fillBox(3, 5, 17, 10, 12, 22, 1);
  bv.fillBox(5, 5, 22, 8, 8, 24, 3);
  bv.fillBox(6, 7, 24, 7, 7, 24, 4);
  bv.set(3, 9, 21, 5);
  bv.set(10, 9, 21, 5);
  // Rounded bear ears + stubby tail
  bv.fillBox(2, 12, 18, 4, 14, 19, 1);
  bv.fillBox(9, 12, 18, 11, 14, 19, 1);
  bv.fillBox(6, 6, 1, 7, 8, 2, 2);

  group.add(compileMesh(bv, P, -7 * MV, 7 * MV, -11 * MV, seed));

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.28, 0.36],
      [0.28, 0.36],
      [-0.28, -0.42],
      [0.28, -0.42],
    ],
    4,
    8,
    1,
    4,
    seed + 31,
    2
  );

  return { group, legs };
}

/** Regal Golden Savanna Lion / Lioness (raw H ~1.18m, scaled to ~1.44m) */
export function buildLionRig(seed: number): WildlifeRigResult {
  const isMale = seededPick(seed, 37, 2) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xdca856, 0.025), // golden tawny coat
    2: hexToPal(0x75411d, 0.03),  // rich dark amber mane & tail tuft
    3: hexToPal(0xf2dbb0, 0.02),  // cream belly & muzzle
    4: hexToPal(0x281e18, 0.015), // nose & dark accents
    5: hexToPal(0x16191f, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 14, 24, MV);
  // Lithe muscular body
  bv.fillBox(4, 1, 2, 9, 7, 17, 1);
  bv.fillBox(5, 0, 4, 8, 1, 16, 3);
  if (isMale) {
    // Full regal lion mane framing shoulders and head
    bv.fillBox(2, 2, 14, 11, 12, 20, 2);
    bv.fillBox(3, 12, 15, 10, 13, 19, 2);
  }
  // Sculpted feline head + snout
  bv.fillBox(4, 5, 17, 9, 10, 22, 1);
  bv.fillBox(5, 5, 22, 8, 7, 23, 3);
  bv.fillBox(6, 6, 23, 7, 6, 23, 4);
  bv.set(4, 8, 21, 5);
  bv.set(9, 8, 21, 5);
  // Rounded ears
  bv.fillBox(3, 10, 18, 4, 11, 19, 1);
  bv.fillBox(9, 10, 18, 10, 11, 19, 1);

  group.add(compileMesh(bv, P, -7 * MV, 8 * MV, -11 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 12.5 * MV, -9.5 * MV);
  const tv = new VoxelVolume(3, 3, 12, MV);
  tv.fillBox(1, 1, 3, 1, 1, 11, 1);
  tv.fillBox(0, 0, 0, 2, 2, 3, 2); // dark tufted tip
  tail.add(compileMesh(tv, P, -1.5 * MV, -1.5 * MV, -11 * MV, seed + 7));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.2, 0.34],
      [0.2, 0.34],
      [-0.2, -0.44],
      [0.2, -0.44],
    ],
    3,
    9,
    1,
    3,
    seed + 41,
    2
  );

  return { group, legs, tail };
}

/** Spotted Savanna Hyena with sloped back & dark muzzle (raw H ~1.02m, scaled to ~1.12m) */
export function buildHyenaRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xb89668, 0.03),  // sandy ochre fur
    2: hexToPal(0x403125, 0.025), // dark brown spots & dorsal ruff
    3: hexToPal(0x28211c, 0.02),  // dark muzzle & paws
    4: hexToPal(0x14171d, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 13, 20, MV);
  // Characteristic sloped hyena profile (taller shoulders, lower hindquarters)
  bv.fillBox(2, 1, 2, 7, 5, 9, 1);
  bv.fillBox(2, 2, 9, 7, 7, 15, 1);
  bv.fillBox(4, 7, 7, 5, 8, 15, 2); // bristled dorsal crest
  // Spots along flanks
  for (const [sx, sy, sz] of [
    [2, 3, 4], [2, 5, 8], [2, 4, 12], [7, 3, 5], [7, 5, 10], [7, 4, 13],
  ]) {
    bv.set(sx, sy, sz, 2);
  }
  // Sturdy head + dark snout + rounded ears
  bv.fillBox(2, 5, 14, 7, 10, 18, 1);
  bv.fillBox(3, 5, 18, 6, 7, 19, 3);
  bv.set(2, 8, 17, 4);
  bv.set(7, 8, 17, 4);
  bv.fillBox(2, 10, 15, 3, 12, 16, 2);
  bv.fillBox(6, 10, 15, 7, 12, 16, 2);

  group.add(compileMesh(bv, P, -5 * MV, 6.5 * MV, -9 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 10.5 * MV, -7.5 * MV);
  const tv = new VoxelVolume(2, 3, 6, MV);
  tv.fillBox(0, 0, 0, 1, 2, 5, 2);
  tail.add(compileMesh(tv, P, -1 * MV, -1.5 * MV, -5.5 * MV, seed + 5));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.17, 0.28],
      [0.17, 0.28],
      [-0.17, -0.34],
      [0.17, -0.34],
    ],
    2,
    8,
    1,
    3,
    seed + 51,
    3
  );

  return { group, legs, tail };
}

/** Sleek Golden-Silver Desert & Savanna Jackal (raw H ~0.92m, scaled to ~0.98m) */
export function buildJackalRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xc99c58, 0.025), // warm golden coat
    2: hexToPal(0x4a4542, 0.025), // silver-black saddle back
    3: hexToPal(0xf2e4c9, 0.02),  // pale cream belly & throat
    4: hexToPal(0x231e1b, 0.015), // nose & tail tip
    5: hexToPal(0x14171d, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(8, 11, 19, MV);
  bv.fillBox(1, 1, 2, 6, 5, 13, 1);
  bv.fillBox(2, 4, 3, 5, 5, 12, 2); // dark-silver saddle
  bv.fillBox(2, 0, 4, 5, 1, 13, 3);
  bv.fillBox(2, 4, 12, 5, 8, 16, 1);
  bv.fillBox(3, 4, 16, 4, 6, 18, 1);
  bv.set(3, 5, 18, 4);
  bv.set(4, 5, 18, 4);
  bv.set(2, 6, 15, 5);
  bv.set(5, 6, 15, 5);
  // Tall alert jackal ears
  bv.fillBox(2, 8, 13, 2, 10, 14, 1);
  bv.fillBox(5, 8, 13, 5, 10, 14, 1);

  group.add(compileMesh(bv, P, -4 * MV, 6 * MV, -8.5 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 9.5 * MV, -7 * MV);
  const tv = new VoxelVolume(3, 3, 8, MV);
  tv.fillBox(0, 0, 3, 2, 2, 7, 1);
  tv.fillBox(0, 0, 0, 2, 2, 3, 4);
  tail.add(compileMesh(tv, P, -1.5 * MV, -1.5 * MV, -7.5 * MV, seed + 6));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.14, 0.26],
      [0.14, 0.26],
      [-0.14, -0.32],
      [0.14, -0.32],
    ],
    2,
    7,
    1,
    3,
    seed + 61,
    2
  );

  return { group, legs, tail };
}

/** Tufted-Ear Woodland & Taiga Lynx (raw H ~0.96m, scaled to ~1.05m) */
export function buildLynxRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xc49c74, 0.03),  // soft tawny-grey fur
    2: hexToPal(0x69503b, 0.025), // subtle spots
    3: hexToPal(0xf2eadc, 0.02),  // ruffed white cheeks & belly
    4: hexToPal(0x1f1c1a, 0.015), // ear tufts & bobtail tip
    5: hexToPal(0x14171d, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 12, 18, MV);
  bv.fillBox(2, 1, 2, 7, 6, 13, 1);
  bv.fillBox(3, 0, 4, 6, 1, 12, 3);
  for (const [sx, sy, sz] of [
    [2, 3, 4], [2, 4, 8], [7, 3, 5], [7, 4, 10],
  ]) {
    bv.set(sx, sy, sz, 2);
  }
  // Wide ruffed lynx face
  bv.fillBox(2, 4, 13, 7, 9, 17, 1);
  bv.fillBox(1, 4, 14, 8, 6, 16, 3); // fluffy cheek ruffs
  bv.set(2, 7, 16, 5);
  bv.set(7, 7, 16, 5);
  bv.fillBox(4, 5, 17, 5, 6, 17, 4);
  // Pointed ears with black lynx tufts
  bv.fillBox(2, 9, 14, 3, 10, 15, 1);
  bv.fillBox(6, 9, 14, 7, 10, 15, 1);
  bv.set(2, 11, 14, 4);
  bv.set(7, 11, 14, 4);

  group.add(compileMesh(bv, P, -5 * MV, 6.5 * MV, -8 * MV, seed));

  // Short lynx bobtail
  const tail = new THREE.Group();
  tail.position.set(0, 10.5 * MV, -6.5 * MV);
  const tv = new VoxelVolume(2, 2, 4, MV);
  tv.fillBox(0, 0, 2, 1, 1, 3, 1);
  tv.fillBox(0, 0, 0, 1, 1, 1, 4);
  tail.add(compileMesh(tv, P, -1 * MV, -1 * MV, -3.5 * MV, seed + 3));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.17, 0.24],
      [0.17, 0.24],
      [-0.17, -0.32],
      [0.17, -0.32],
    ],
    2,
    8,
    1,
    3,
    seed + 71,
    2
  );

  return { group, legs, tail };
}

/** Jungle Jaguar (with rare sleek Black Panther variant!) (raw H ~1.12m, scaled to ~1.28m) */
export function buildJaguarRig(seed: number): WildlifeRigResult {
  const isPanther = seededPick(seed, 43, 4) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isPanther ? 0x24232a : 0xd6963a, 0.025), // golden or panther black
    2: hexToPal(isPanther ? 0x16151a : 0x2b2018, 0.02),  // rosettes
    3: hexToPal(isPanther ? 0x33313b : 0xf4e3be, 0.02),  // pale belly
    4: hexToPal(isPanther ? 0xd4b644 : 0x16191f, 0.01),  // bright amber panther eyes / dark eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 11, 22, MV);
  bv.fillBox(2, 1, 2, 7, 7, 16, 1);
  bv.fillBox(3, 0, 4, 6, 1, 15, 3);
  for (const [sx, sy, sz] of [
    [2, 4, 4], [2, 5, 8], [2, 3, 12], [7, 4, 5], [7, 5, 10], [7, 3, 14], [4, 7, 7], [5, 7, 12],
  ]) {
    bv.set(sx, sy, sz, 2);
  }
  bv.fillBox(2, 4, 16, 7, 9, 20, 1);
  bv.fillBox(3, 4, 20, 6, 6, 21, 3);
  bv.set(2, 7, 19, 4);
  bv.set(7, 7, 19, 4);
  bv.fillBox(2, 9, 17, 3, 10, 18, 1);
  bv.fillBox(6, 9, 17, 7, 10, 18, 1);

  group.add(compileMesh(bv, P, -5 * MV, 7.5 * MV, -10 * MV, seed));

  const tail = new THREE.Group();
  tail.position.set(0, 11.5 * MV, -8.5 * MV);
  const tv = new VoxelVolume(2, 2, 11, MV);
  tv.fillBox(0, 0, 0, 1, 1, 10, 1);
  tv.fillBox(0, 0, 0, 1, 1, 2, 2);
  tail.add(compileMesh(tv, P, -1 * MV, -1 * MV, -10.5 * MV, seed + 9));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.18, 0.34],
      [0.18, 0.34],
      [-0.18, -0.4],
      [0.18, -0.4],
    ],
    3,
    8,
    1,
    2,
    seed + 81,
    2
  );

  return { group, legs, tail };
}

/** Pale Smoky-Grey Mountain Snow Leopard with plush long tail (raw H ~1.10m, scaled to ~1.24m) */
export function buildSnowLeopardRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xd6dbe0, 0.025), // smoky silver-white fur
    2: hexToPal(0x525863, 0.025), // charcoal alpine spots
    3: hexToPal(0xf5f7fa, 0.015), // snow-white belly
    4: hexToPal(0x28303b, 0.015), // nose & eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 11, 21, MV);
  bv.fillBox(2, 1, 2, 7, 7, 15, 1);
  bv.fillBox(3, 0, 4, 6, 1, 14, 3);
  for (const [sx, sy, sz] of [
    [2, 4, 4], [2, 5, 8], [2, 3, 12], [7, 4, 5], [7, 5, 9], [7, 3, 13], [4, 7, 6], [5, 7, 11],
  ]) {
    bv.set(sx, sy, sz, 2);
  }
  bv.fillBox(2, 4, 15, 7, 9, 19, 1);
  bv.fillBox(3, 4, 19, 6, 6, 20, 3);
  bv.set(2, 7, 18, 4);
  bv.set(7, 7, 18, 4);
  bv.fillBox(2, 9, 16, 3, 10, 17, 1);
  bv.fillBox(6, 9, 16, 7, 10, 17, 1);

  group.add(compileMesh(bv, P, -5 * MV, 7.5 * MV, -9.5 * MV, seed));

  // Extra-long plush snow leopard balance tail!
  const tail = new THREE.Group();
  tail.position.set(0, 11.5 * MV, -8 * MV);
  const tv = new VoxelVolume(3, 3, 14, MV);
  tv.fillBox(0, 0, 0, 2, 2, 13, 1);
  tv.fillBox(0, 1, 2, 2, 2, 3, 2);
  tv.fillBox(0, 1, 7, 2, 2, 8, 2);
  tv.fillBox(0, 0, 0, 2, 2, 1, 2);
  tail.add(compileMesh(tv, P, -1.5 * MV, -1.5 * MV, -13.5 * MV, seed + 12));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.18, 0.32],
      [0.18, 0.32],
      [-0.18, -0.38],
      [0.18, -0.38],
    ],
    3,
    8,
    1,
    3,
    seed + 91,
    2
  );

  return { group, legs, tail };
}

/** Armored Jungle & River Crocodile (raw H ~0.58m, raw L ~2.25m, scaled to ~2.65m long!) */
export function buildCrocodileRig(seed: number): WildlifeRigResult {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x4c6b3b, 0.03),  // olive-emerald scales
    2: hexToPal(0x324a27, 0.025), // dark dorsal scutes
    3: hexToPal(0xb5b87c, 0.02),  // pale yellow-olive belly
    4: hexToPal(0xf4efe0, 0.01),  // snout teeth
    5: hexToPal(0xd6a62e, 0.01),  // golden reptilian eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 7, 24, MV);
  // Low armored trunk
  bv.fillBox(2, 1, 2, 7, 4, 15, 1);
  bv.fillBox(3, 0, 3, 6, 1, 14, 3);
  // Armored dorsal ridges
  for (let z = 3; z <= 14; z += 2) {
    bv.set(3, 5, z, 2);
    bv.set(6, 5, z, 2);
  }
  // Long flat crocodile head + toothed snout
  bv.fillBox(2, 2, 15, 7, 5, 18, 1);
  bv.fillBox(3, 2, 18, 6, 4, 23, 1);
  bv.set(3, 5, 17, 5);
  bv.set(6, 5, 17, 5);
  bv.set(3, 2, 20, 4);
  bv.set(6, 2, 20, 4);
  bv.set(3, 2, 22, 4);
  bv.set(6, 2, 22, 4);

  group.add(compileMesh(bv, P, -5 * MV, 2.5 * MV, -9 * MV, seed));

  // Long ridged swimming tail
  const tail = new THREE.Group();
  tail.position.set(0, 4.5 * MV, -7.5 * MV);
  const tv = new VoxelVolume(6, 5, 14, MV);
  tv.fillBox(1, 0, 8, 4, 3, 13, 1);
  tv.fillBox(2, 0, 3, 3, 2, 8, 1);
  tv.fillBox(2, 0, 0, 3, 1, 3, 1);
  for (let z = 2; z <= 12; z += 2) {
    tv.set(2, 3, z, 2);
    tv.set(3, 3, z, 2);
  }
  tail.add(compileMesh(tv, P, -3 * MV, -2 * MV, -13.5 * MV, seed + 14));
  group.add(tail);

  const legs = buildFourLegs(
    group,
    P,
    [
      [-0.28, 0.28],
      [0.28, 0.28],
      [-0.28, -0.34],
      [0.28, -0.34],
    ],
    2,
    4,
    1,
    2,
    seed + 101,
    1
  );

  return { group, legs, tail };
}

/**
 * Procedural CanvasTexture for floating nighttime "Z" sleep particles (SRGBColorSpace, zero 404 assets).
 */
export function createSleepZzzTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "Trebuchet MS", "Nunito", sans-serif';
    // Soft moonlit glow + crisp outline so "Z" reads clearly against dark night skies
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(28, 36, 58, 0.85)';
    ctx.strokeText('Z', 64, 68);
    ctx.fillStyle = '#fff9e6';
    ctx.fillText('Z', 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData.shared = true;
  return tex;
}

/**
 * Small stylized voxel food prop placed in front of an animal while it eats grass, fruit, or meat!
 */
export function buildFoodPropMesh(foodType: WildlifeFoodType, seed: number): THREE.Mesh {
  if (foodType === 'meat') {
    const P: Record<number, CustomPaletteEntry> = {
      1: hexToPal(0xb84336, 0.03), // rich red meat
      2: hexToPal(0xd67463, 0.02), // marbling
      3: hexToPal(0xf4eedc, 0.015), // bone tip
    };
    const v = new VoxelVolume(6, 3, 5, MV);
    v.fillBox(1, 0, 1, 4, 2, 3, 1);
    v.set(2, 2, 2, 2);
    v.set(3, 1, 1, 2);
    v.fillBox(0, 1, 2, 0, 1, 2, 3);
    v.fillBox(5, 1, 2, 5, 1, 2, 3);
    return compileMesh(v, P, -3 * MV, 0, -2.5 * MV, seed);
  }

  if (foodType === 'fruit') {
    const P: Record<number, CustomPaletteEntry> = {
      1: hexToPal(0xd93f48, 0.03), // bright berry / apple
      2: hexToPal(0xf09c32, 0.03), // golden fruit
      3: hexToPal(0x4c8f46, 0.025), // green leaves
    };
    const v = new VoxelVolume(6, 4, 6, MV);
    v.fillBox(1, 0, 1, 2, 1, 2, 1);
    v.fillBox(3, 0, 3, 4, 1, 4, 2);
    v.fillBox(3, 0, 1, 4, 1, 2, 1);
    v.fillBox(2, 2, 2, 3, 2, 3, 3);
    return compileMesh(v, P, -3 * MV, 0, -3 * MV, seed);
  }

  // Grass tuft
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x5da343, 0.03),
    2: hexToPal(0x7cc454, 0.03),
  };
  const v = new VoxelVolume(6, 4, 6, MV);
  v.fillBox(1, 0, 1, 1, 2, 1, 1);
  v.fillBox(2, 0, 3, 2, 3, 3, 2);
  v.fillBox(4, 0, 2, 4, 2, 2, 1);
  v.fillBox(3, 0, 4, 3, 3, 4, 2);
  return compileMesh(v, P, -3 * MV, 0, -3 * MV, seed);
}
