/** Client-only decorative noise. Never imported by sim.ts or worldgen.ts. */
import FastNoiseLite from 'fastnoise-lite';

const visualNoise = new FastNoiseLite(739391);
visualNoise.SetSeed(739391);
visualNoise.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2);
visualNoise.SetFrequency(0.021);

/** Stable cosmetic variation for cloud silhouettes; it never affects game state. */
export function cloudVisualNoise(x: number, z: number): number {
  return Math.round(visualNoise.GetNoise(x, z) * 4096) / 4096;
}
