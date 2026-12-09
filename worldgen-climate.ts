/** Shared climate field: temperature, moisture, rainfall and aridity for terrain and biomes. */
export type ClimateNoise = (seed: number, x: number, z: number, scale: number, salt: number) => number;

export type ClimateSample = {
  temperature: number;
  moisture: number;
  precipitation: number;
  aridity: number;
  windward: number;
};

function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)); }

export function sampleClimate(
  seed: number,
  x: number,
  z: number,
  surfaceHeight: number,
  noise: ClimateNoise,
  valueNoise: ClimateNoise,
): ClimateSample {
  const baseTemperature = valueNoise(seed, x, z, 144, 21) * 0.82 + noise(seed, x, z, 144, 121) * 0.18;
  const baseMoisture = valueNoise(seed, x, z, 61, 22) * 0.78 + noise(seed, x, z, 61, 122) * 0.22;
  // Prevailing winds create an asymmetric wet side and a drier rain-shadow side of highlands.
  const windward = valueNoise(seed, x + 23, z - 11, 176, 901) * 0.58 + noise(seed, x + 23, z - 11, 176, 902) * 0.42;
  const elevation = Math.max(0, surfaceHeight - 13);
  const temperature = baseTemperature - elevation * 0.035 - Math.max(0, surfaceHeight - 30) * 0.014;
  const moisture = clamp(baseMoisture + windward * 0.085, -1, 1);
  return {
    temperature,
    moisture,
    precipitation: clamp((moisture + 0.18) / 1.18, 0, 1),
    aridity: clamp((temperature - moisture + 0.08) / 1.24, 0, 1),
    windward,
  };
}
