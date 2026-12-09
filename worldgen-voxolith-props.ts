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
): 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' {
  const r = Math.max(0, Math.min(0.999999, roll));
  const weights: Record<string, readonly [string, number][]> = {
    forest: [['deer', .24], ['rabbit', .20], ['fox', .18], ['wolf', .12], ['pig', .10], ['sheep', .08], ['cow', .04], ['chicken', .04]],
    birch_forest: [['deer', .27], ['rabbit', .20], ['fox', .14], ['wolf', .09], ['pig', .08], ['sheep', .10], ['cow', .06], ['chicken', .06]],
    redwood_forest: [['deer', .24], ['rabbit', .17], ['fox', .19], ['wolf', .16], ['pig', .08], ['sheep', .08], ['cow', .04], ['chicken', .04]],
    taiga: [['wolf', .22], ['fox', .18], ['deer', .18], ['rabbit', .15], ['sheep', .10], ['pig', .07], ['cow', .05], ['chicken', .05]],
    snow: [['wolf', .22], ['fox', .20], ['rabbit', .19], ['deer', .12], ['sheep', .12], ['pig', .06], ['cow', .04], ['chicken', .05]],
    glacier: [['wolf', .23], ['fox', .19], ['rabbit', .18], ['deer', .13], ['sheep', .12], ['pig', .05], ['cow', .04], ['chicken', .06]],
    meadow: [['deer', .27], ['rabbit', .20], ['sheep', .16], ['cow', .13], ['chicken', .09], ['pig', .08], ['fox', .05], ['wolf', .02]],
    flower_fields: [['deer', .25], ['rabbit', .20], ['sheep', .15], ['cow', .13], ['chicken', .12], ['pig', .08], ['fox', .05], ['wolf', .02]],
    swamp: [['pig', .20], ['rabbit', .18], ['chicken', .16], ['fox', .12], ['cow', .10], ['sheep', .10], ['deer', .08], ['wolf', .06]],
    tropical_forest: [['rabbit', .20], ['fox', .15], ['deer', .14], ['pig', .14], ['chicken', .13], ['cow', .10], ['sheep', .09], ['wolf', .05]],
  };
  const entries = weights[biome] ?? [['pig', .16], ['sheep', .16], ['cow', .14], ['chicken', .14], ['rabbit', .14], ['fox', .10], ['wolf', .08], ['deer', .08]];
  let accumulated = 0;
  for (const [kind, weight] of entries) {
    accumulated += weight;
    if (r < accumulated) return kind as ReturnType<typeof chooseBiomeCreature>;
  }
  return 'rabbit';
}
