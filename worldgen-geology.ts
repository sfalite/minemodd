/** Deterministic, chunk-independent tectonic plate fields for voxel terrain. */
export type HashField = (seed: number, x: number, y: number, z: number, salt?: number) => number;
export type NoiseField = (seed: number, x: number, z: number, scale: number, salt: number) => number;

export type TectonicSample = {
  /** Positive uplift where plates compress; strongest at convergent boundaries. */
  uplift: number;
  /** Gentle subsidence along diverging boundaries. */
  rift: number;
  /** 0 in plate interiors, 1 at a plate boundary. */
  boundary: number;
  /** Signed convergence strength in [-1, 1]. */
  convergence: number;
};

function smooth01(v: number): number {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
}

/**
 * Samples a jittered Voronoi plate map with deterministic plate-motion vectors. The relative
 * velocity of the two nearest plates distinguishes uplift-producing convergence from rift zones.
 * The callback-based API keeps hashing/noise ownership in worldgen.ts and prevents module cycles.
 */
export function sampleTectonicRelief(seed: number, x: number, z: number, noise: NoiseField, hash: HashField): TectonicSample {
  const warpedX = x + noise(seed, x, z, 137, 701) * 10;
  const warpedZ = z + noise(seed, x, z, 127, 702) * 10;
  const cellSize = 168;
  const cellX = Math.floor(warpedX / cellSize);
  const cellZ = Math.floor(warpedZ / cellSize);
  type Plate = { gx: number; gz: number; x: number; z: number; distance2: number };
  let a: Plate | null = null;
  let b: Plate | null = null;
  // Keep only the two nearest plate sites instead of allocating/sorting a 9-item array for
  // each terrain sample. This field is evaluated frequently while new chunks are generated.
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = cellX + dx, gz = cellZ + dz;
      const px = (gx + 0.18 + hash(seed, gx, 0, gz, 703) * 0.64) * cellSize;
      const pz = (gz + 0.18 + hash(seed, gx, 0, gz, 704) * 0.64) * cellSize;
      const ddx = warpedX - px, ddz = warpedZ - pz;
      const plate: Plate = { gx, gz, x: px, z: pz, distance2: ddx * ddx + ddz * ddz };
      if (a === null || plate.distance2 < a.distance2) { b = a; a = plate; }
      else if (b === null || plate.distance2 < b.distance2) b = plate;
    }
  }
  if (a === null || b === null) return { uplift: 0, rift: 0, boundary: 0, convergence: 0 };
  const nearestDistance = Math.sqrt(a.distance2);
  const secondDistance = Math.sqrt(b.distance2);
  const gap = Math.max(0, secondDistance - nearestDistance);
  const boundary = 1 - smooth01((gap - 5) / 35);
  if (boundary <= 0.001) return { uplift: 0, rift: 0, boundary: 0, convergence: 0 };

  const normalLength = Math.max(0.0001, Math.hypot(b.x - a.x, b.z - a.z));
  const nx = (b.x - a.x) / normalLength;
  const nz = (b.z - a.z) / normalLength;
  const angleA = hash(seed, a.gx, 0, a.gz, 705) * Math.PI * 2;
  const angleB = hash(seed, b.gx, 0, b.gz, 705) * Math.PI * 2;
  const closingSpeed = (Math.cos(angleA) - Math.cos(angleB)) * nx + (Math.sin(angleA) - Math.sin(angleB)) * nz;
  const convergence = Math.max(-1, Math.min(1, closingSpeed / 1.35));
  const compressive = Math.max(0, convergence);
  const divergent = Math.max(0, -convergence);
  const roughness = 0.88 + Math.max(-1, Math.min(1, noise(seed, x, z, 29, 706))) * 0.22;
  return {
    uplift: boundary * compressive * (5.8 + Math.max(0, noise(seed, x, z, 41, 707)) * 2.8) * roughness,
    rift: boundary * divergent * (1.2 + Math.max(0, noise(seed, x, z, 63, 708)) * 1.4),
    boundary,
    convergence,
  };
}
