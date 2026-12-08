declare module "fastnoise-lite" {
  class FastNoiseLite {
    constructor(seed?: number);
    static NoiseType: { OpenSimplex2: number; OpenSimplex2S: number; Perlin: number; Value: number; ValueCubic: number; Cellular: number };
    SetSeed(seed: number): void;
    SetNoiseType(noiseType: number): void;
    SetFrequency(frequency: number): void;
    GetNoise(x: number, y: number): number;
  }
  export default FastNoiseLite;
}
