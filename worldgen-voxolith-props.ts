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
  const rockChance = dry ? 0.005 : cliff ? 0.11 : slope >= 2 ? 0.10 : 0.018;
  const shrubBiome = biome === 'forest' || biome === 'birch_forest' || biome === 'redwood_forest' || biome === 'meadow' || biome === 'flower_fields' || biome === 'taiga' || biome === 'cherry_grove' || biome === 'swamp' || biome === 'tropical_forest' || biome === 'bamboo_jungle';
  const shrubChance = shrubBiome ? (biome === 'swamp' || biome === 'tropical_forest' ? 0.085 : 0.042) : 0.003;
  const grassBiome = biome === 'plains' || biome === 'meadow' || biome === 'flower_fields' || biome === 'savanna' || biome === 'forest' || biome === 'birch_forest';
  const grassChance = grassBiome ? (moisture > 0.25 ? 0.18 : 0.10) : 0.012;
  return {
    rock: hash(seed, x, 0, z, 941) < rockChance,
    shrub: hash(seed, x, 0, z, 942) < shrubChance,
    // Quantized world-space hashes form coherent patches instead of isolated single-block grass.
    grassPatch: hash(seed, Math.floor(x / 5), 0, Math.floor(z / 5), 943) < grassChance * 1.7,
    rockRadius: hash(seed, x, 0, z, 944) < 0.30 ? 2 : 1,
    shrubHeight: hash(seed, x, 0, z, 945) < 0.42 ? 2 : 1,
    ruinCell: hash(seed, Math.floor(x / 8), 0, Math.floor(z / 8), 946) < 0.008,
  };
}

/** Weighted fauna choice: retains Moddcraft's existing server-side animal models and behaviour. */
export function chooseBiomeCreature(
  biome: PropBiome,
  roll: number,
): 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' | 'goat' | 'frog' {
  const r = Math.max(0, Math.min(0.999999, roll));
  const weights: Record<string, readonly [string, number][]> = {
    forest: [['deer', .24], ['rabbit', .20], ['fox', .18], ['wolf', .12], ['pig', .10], ['sheep', .08], ['cow', .04], ['chicken', .04]],
    birch_forest: [['deer', .27], ['rabbit', .20], ['fox', .14], ['wolf', .09], ['pig', .08], ['sheep', .10], ['cow', .06], ['chicken', .06]],
    redwood_forest: [['deer', .24], ['rabbit', .17], ['fox', .19], ['wolf', .16], ['pig', .08], ['sheep', .08], ['cow', .04], ['chicken', .04]],
    taiga: [['wolf', .20], ['goat', .16], ['fox', .16], ['deer', .16], ['rabbit', .13], ['sheep', .08], ['pig', .05], ['cow', .03], ['chicken', .03]],
    snow: [['wolf', .20], ['goat', .18], ['fox', .17], ['rabbit', .17], ['deer', .10], ['sheep', .09], ['pig', .04], ['cow', .02], ['chicken', .03]],
    glacier: [['wolf', .21], ['goat', .20], ['fox', .17], ['rabbit', .16], ['deer', .10], ['sheep', .08], ['pig', .03], ['cow', .02], ['chicken', .03]],
    meadow: [['deer', .27], ['rabbit', .20], ['sheep', .16], ['cow', .13], ['chicken', .09], ['pig', .08], ['fox', .05], ['wolf', .02]],
    flower_fields: [['deer', .25], ['rabbit', .20], ['sheep', .15], ['cow', .13], ['chicken', .12], ['pig', .08], ['fox', .05], ['wolf', .02]],
    swamp: [['frog', .26], ['pig', .16], ['rabbit', .15], ['chicken', .13], ['fox', .10], ['cow', .08], ['sheep', .06], ['deer', .04], ['wolf', .02]],
    tropical_forest: [['frog', .22], ['rabbit', .17], ['fox', .13], ['deer', .12], ['pig', .12], ['chicken', .10], ['cow', .07], ['sheep', .05], ['wolf', .02]],
  };
  const entries = weights[biome] ?? [['pig', .16], ['sheep', .16], ['cow', .14], ['chicken', .14], ['rabbit', .14], ['fox', .10], ['wolf', .08], ['deer', .08]];
  let accumulated = 0;
  for (const [kind, weight] of entries) {
    accumulated += weight;
    if (r < accumulated) return kind as ReturnType<typeof chooseBiomeCreature>;
  }
  return 'rabbit';
}
