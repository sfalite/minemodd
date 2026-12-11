/**
 * Deterministic voxel equivalents of the Voxolith tree/bush/grass/rock/building/creature roles.
 * These helpers select palette-compatible Minecraft blocks rather than importing a second scene
 * renderer or role-indexed asset pipeline into Moddcraft's authoritative simulation.
 */
export type VoxelPropSample = {
  rock: boolean;
  shrub: boolean;
  grassPatch: boolean;
  rockRadius: 1 | 2;
  shrubHeight: 1 | 2;
  ruinCell: boolean;
};
export type PropBiome = string;
export type PropHash = (seed: number, x: number, y: number, z: number, salt?: number) => number;

function smooth01(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}
function lerp01(a: number, b: number, t: number): number { return a + (b - a) * t; }
function smoothPatch(seed: number, x: number, z: number, cellSize: number, salt: number, hash: PropHash): number {
  // Interpolate low-frequency world-space samples so groves and boulder fields do not form
  // hard square cells at chunk edges. Every sample uses absolute coordinates and is deterministic.
  const gx = Math.floor(x / cellSize), gz = Math.floor(z / cellSize);
  const tx = smooth01((x - gx * cellSize) / cellSize), tz = smooth01((z - gz * cellSize) / cellSize);
  const a = lerp01(hash(seed, gx, 0, gz, salt), hash(seed, gx + 1, 0, gz, salt), tx);
  const b = lerp01(hash(seed, gx, 0, gz + 1, salt), hash(seed, gx + 1, 0, gz + 1, salt), tx);
  return lerp01(a, b, tz);
}

export function sampleVoxelProps(
  seed: number,
  x: number,
  z: number,
  biome: PropBiome,
  slope: number,
  moisture: number,
  hash: PropHash,
): VoxelPropSample {
  const dry = biome === 'desert' || biome === 'beach' || biome === 'salt_flats';
  const cliff = biome === 'alpine' || biome === 'glacier' || biome === 'volcanic' || biome === 'badlands';
  const rockPatch = smoothPatch(seed, x, z, 11, 960, hash);
  const shrubPatch = smoothPatch(seed, x, z, 9, 961, hash);
  const grassField = smoothPatch(seed, x, z, 8, 962, hash);
  const rockBase = dry ? 0.005 : cliff ? 0.105 : slope >= 2 ? 0.092 : 0.016;
  const rockChance = rockBase * (0.35 + rockPatch * 1.75) * (slope >= 2 ? 1.0 : 0.75);
  const shrubBiome = biome === 'forest' || biome === 'birch_forest' || biome === 'redwood_forest' || biome === 'meadow' || biome === 'flower_fields' || biome === 'taiga' || biome === 'cherry_grove' || biome === 'swamp' || biome === 'tropical_forest' || biome === 'bamboo_jungle';
  const shrubBase = shrubBiome ? (biome === 'swamp' || biome === 'tropical_forest' || biome === 'bamboo_jungle' ? 0.075 : 0.038) : 0.002;
  const moistureFactor = 0.72 + Math.max(0, Math.min(1, (moisture + 0.25) / 0.9)) * 0.62;
  const shrubChance = shrubBase * (0.32 + shrubPatch * 1.75) * moistureFactor;
  const grassBiome = biome === 'plains' || biome === 'meadow' || biome === 'flower_fields' || biome === 'savanna' || biome === 'forest' || biome === 'birch_forest';
  const grassBase = grassBiome ? (moisture > 0.25 ? 0.18 : 0.10) : biome === 'swamp' || biome === 'tropical_forest' ? 0.035 : 0.008;
  const grassChance = grassBase * (0.30 + grassField * 1.85);
  return {
    rock: hash(seed, x, 0, z, 941) < rockChance,
    shrub: hash(seed, x, 0, z, 942) < shrubChance,
    // Patch density is continuous across adjacent cells, so vegetation reads as meadows and
    // clearings rather than a checkerboard or uniform carpet.
    grassPatch: grassField > (moisture > 0.25 ? 0.31 : 0.46) && hash(seed, x, 0, z, 943) < grassChance * 1.55,
    rockRadius: hash(seed, x, 0, z, 944) < 0.30 ? 2 : 1,
    shrubHeight: hash(seed, x, 0, z, 945) < 0.42 ? 2 : 1,
    ruinCell: smoothPatch(seed, x, z, 19, 946, hash) < 0.014,
  };
}

/** Weighted fauna choice: retains Moddcraft's existing server-side animal models and behaviour. */
export function chooseBiomeCreature(
  biome: PropBiome,
  roll: number,
): 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' | 'goat' | 'frog' | 'duck' | 'turtle' | 'bear' | 'owl' | 'penguin' | 'seal' | 'reindeer' {
  const r = Math.max(0, Math.min(0.999999, roll));
  const weights: Record<string, readonly [string, number][]> = {
    forest: [['deer', .20], ['rabbit', .18], ['fox', .16], ['wolf', .12], ['bear', .06], ['owl', .08], ['pig', .08], ['sheep', .06], ['cow', .03], ['chicken', .03]],
    birch_forest: [['deer', .22], ['rabbit', .18], ['fox', .13], ['wolf', .09], ['bear', .07], ['owl', .09], ['pig', .07], ['sheep', .08], ['cow', .04], ['chicken', .03]],
    redwood_forest: [['deer', .19], ['rabbit', .15], ['fox', .17], ['wolf', .15], ['bear', .10], ['owl', .10], ['pig', .06], ['sheep', .04], ['cow', .02], ['chicken', .02]],
    taiga: [['wolf', .18], ['goat', .14], ['fox', .14], ['deer', .15], ['bear', .10], ['owl', .10], ['rabbit', .10], ['sheep', .05], ['pig', .02], ['cow', .01], ['chicken', .01]],
    snow: [['wolf', .12], ['goat', .10], ['fox', .09], ['rabbit', .11], ['deer', .12], ['bear', .07], ['owl', .06], ['penguin', .10], ['seal', .06], ['reindeer', .10], ['sheep', .04], ['pig', .01], ['cow', .005], ['chicken', .015]],
    glacier: [['wolf', .15], ['goat', .09], ['fox', .08], ['rabbit', .09], ['deer', .08], ['bear', .06], ['owl', .05], ['penguin', .16], ['seal', .10], ['reindeer', .10], ['sheep', .02], ['pig', .005], ['cow', .005], ['chicken', .005]],
    meadow: [['deer', .25], ['rabbit', .19], ['sheep', .15], ['cow', .13], ['chicken', .09], ['pig', .075], ['duck', .045], ['fox', .05], ['wolf', .02]],
    flower_fields: [['deer', .25], ['rabbit', .20], ['sheep', .15], ['cow', .13], ['chicken', .12], ['pig', .08], ['fox', .05], ['wolf', .02]],
    plains: [['pig', .15], ['sheep', .15], ['cow', .13], ['chicken', .13], ['rabbit', .15], ['duck', .08], ['fox', .09], ['deer', .07], ['wolf', .05]],
    beach: [['turtle', .39], ['duck', .32], ['chicken', .10], ['rabbit', .08], ['fox', .06], ['pig', .05]],
    swamp: [['frog', .22], ['duck', .22], ['turtle', .13], ['pig', .12], ['rabbit', .10], ['chicken', .09], ['fox', .07], ['cow', .03], ['sheep', .02]],
    tropical_forest: [['frog', .20], ['duck', .08], ['turtle', .04], ['rabbit', .15], ['fox', .13], ['deer', .12], ['pig', .12], ['chicken', .09], ['cow', .05], ['sheep', .02]],
  };
  const entries = weights[biome] ?? [['pig', .16], ['sheep', .16], ['cow', .14], ['chicken', .14], ['rabbit', .14], ['fox', .10], ['wolf', .08], ['deer', .08]];
  let accumulated = 0;
  for (const [kind, weight] of entries) {
    accumulated += weight;
    if (r < accumulated) return kind as ReturnType<typeof chooseBiomeCreature>;
  }
  return 'rabbit';
}
