/** Slope/shoreline classification adapted from the heightfield workflow of ProceduralTerrains. */
export type SurfaceClass = 'submerged' | 'shoreline' | 'alluvial' | 'rocky' | 'normal';
export type SurfaceBiome = string;

export function classifySurface(
  biome: SurfaceBiome,
  surfaceHeight: number,
  waterLevel: number,
  slopeBlocks: number,
  moisture: number,
): SurfaceClass {
  if (waterLevel > surfaceHeight + 1) return 'submerged';
  const sandyBiome = biome === 'desert' || biome === 'beach' || biome === 'savanna' || biome === 'badlands' || biome === 'salt_flats';
  const frozenBiome = biome === 'snow' || biome === 'taiga' || biome === 'glacier' || biome === 'alpine';
  const rockyBiome = biome === 'volcanic' || biome === 'alpine' || biome === 'glacier' || biome === 'badlands';
  if (waterLevel > 0 && surfaceHeight >= waterLevel - 3 && surfaceHeight <= waterLevel + 1 && !frozenBiome && !rockyBiome) return 'shoreline';
  if (!sandyBiome && !frozenBiome && biome !== 'swamp' && slopeBlocks >= 3) return 'rocky';
  if ((biome === 'swamp' || moisture > 0.48) && slopeBlocks <= 1 && waterLevel > 0 && surfaceHeight <= waterLevel + 2) return 'alluvial';
  return 'normal';
}
