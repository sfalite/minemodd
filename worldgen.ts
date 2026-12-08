/** Shared deterministic voxel terrain generation used by the sim and client renderer. */
export const TERRAIN_CHUNK_SIZE = 8;
export const TERRAIN_WORLD_HEIGHT = 32;
export const AIR_BLOCK = 0;
export const GRASS_BLOCK = 1;
export const DIRT_BLOCK = 2;
export const STONE_BLOCK = 3;
export const LOG_BLOCK = 4;
export const LEAVES_BLOCK = 5;
export const SAND_BLOCK = 6;
export const COAL_ORE_BLOCK = 7;
export const SNOW_BLOCK = 8;
export const BEDROCK_BLOCK = 17;
export const CACTUS_BLOCK = 18;
export const YELLOW_FLOWER_BLOCK = 19;
export const RED_FLOWER_BLOCK = 20;

export type TerrainModifications = Record<string, Record<string, number>>;

export function terrainChunkKey(cx: number, cz: number): string {
  return `${Math.trunc(cx)},${Math.trunc(cz)}`;
}

export function terrainChunkIndex(localX: number, y: number, localZ: number): number {
  return (y * TERRAIN_CHUNK_SIZE + localZ) * TERRAIN_CHUNK_SIZE + localX;
}

export function floorDiv(value: number, divisor: number): number {
  return Math.floor(value / divisor);
}

export function hash01(seed: number, x: number, y: number, z: number, salt = 0): number {
  let h = (seed | 0) ^ Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca6b) ^ Math.imul(z | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function valueNoise2D(seed: number, x: number, z: number, scale: number, salt: number): number {
  const gx = Math.floor(x / scale);
  const gz = Math.floor(z / scale);
  const tx = smooth((x - gx * scale) / scale);
  const tz = smooth((z - gz * scale) / scale);
  const a = lerp(hash01(seed, gx, 0, gz, salt) * 2 - 1, hash01(seed, gx + 1, 0, gz, salt) * 2 - 1, tx);
  const b = lerp(hash01(seed, gx, 0, gz + 1, salt) * 2 - 1, hash01(seed, gx + 1, 0, gz + 1, salt) * 2 - 1, tx);
  return lerp(a, b, tz);
}

function valueNoise3D(seed: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, salt: number): number {
  const gx = Math.floor(x / sx), gy = Math.floor(y / sy), gz = Math.floor(z / sz);
  const tx = smooth((x - gx * sx) / sx), ty = smooth((y - gy * sy) / sy), tz = smooth((z - gz * sz) / sz);
  const c000 = hash01(seed, gx, gy, gz, salt) * 2 - 1;
  const c100 = hash01(seed, gx + 1, gy, gz, salt) * 2 - 1;
  const c010 = hash01(seed, gx, gy + 1, gz, salt) * 2 - 1;
  const c110 = hash01(seed, gx + 1, gy + 1, gz, salt) * 2 - 1;
  const c001 = hash01(seed, gx, gy, gz + 1, salt) * 2 - 1;
  const c101 = hash01(seed, gx + 1, gy, gz + 1, salt) * 2 - 1;
  const c011 = hash01(seed, gx, gy + 1, gz + 1, salt) * 2 - 1;
  const c111 = hash01(seed, gx + 1, gy + 1, gz + 1, salt) * 2 - 1;
  const x00 = lerp(c000, c100, tx), x10 = lerp(c010, c110, tx);
  const x01 = lerp(c001, c101, tx), x11 = lerp(c011, c111, tx);
  return lerp(lerp(x00, x10, ty), lerp(x01, x11, ty), tz);
}

export type TerrainBiome = 'desert' | 'plains' | 'forest' | 'snow';

export function terrainHeight(seed: number, x: number, z: number): number {
  const broad = valueNoise2D(seed, x, z, 76, 11) * 5.7;
  const hills = valueNoise2D(seed, x, z, 31, 12) * 3.8;
  const detail = valueNoise2D(seed, x, z, 10, 13) * 1.25;
  const ridgeNoise = valueNoise2D(seed, x, z, 112, 14);
  const mountains = Math.max(0, ridgeNoise - 0.14) * 12;
  const ridgeDetail = valueNoise2D(seed, x, z, 19, 15) * 1.1;
  const valleyCarve = Math.max(0, 0.2 - valueNoise2D(seed, x, z, 88, 16)) * 3.2;
  let height = Math.max(5, Math.min(23, Math.round(10 + broad + hills + detail + mountains + ridgeDetail - valleyCarve)));
  const spawnDistance = Math.sqrt(x * x + z * z);
  if (spawnDistance <= 5) height = 10;
  else if (spawnDistance < 12) {
    const t = smooth((spawnDistance - 5) / 7);
    height = Math.round(10 * (1 - t) + height * t);
  }
  return height;
}

export function terrainBiome(seed: number, x: number, z: number, height: number): TerrainBiome {
  const temperature = valueNoise2D(seed, x, z, 144, 21) - Math.max(0, height - 13) * 0.035;
  const moisture = valueNoise2D(seed, x, z, 61, 22);
  if (temperature < -0.28 || height >= 18) return 'snow';
  if (temperature > 0.25 && moisture < 0.04) return 'desert';
  if (moisture > 0.24 && temperature > -0.15) return 'forest';
  return 'plains';
}

export function generateTerrainChunk(seed: number, cx: number, cz: number): Uint8Array {
  const size = TERRAIN_CHUNK_SIZE;
  const blocks = new Uint8Array(size * TERRAIN_WORLD_HEIGHT * size);
  const startX = cx * size;
  const startZ = cz * size;
  const heights = new Int16Array(size * size);
  const biomes: TerrainBiome[] = new Array(size * size);
  const localIndex = (lx: number, y: number, lz: number) => terrainChunkIndex(lx, y, lz);

  // Generate a coherent height field from world coordinates so chunk edges always match.
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz;
      const h = terrainHeight(seed, x, z);
      const biome = terrainBiome(seed, x, z, h);
      heights[lx * size + lz] = h;
      biomes[lx * size + lz] = biome;
      for (let y = 0; y <= h; y++) {
        let type = STONE_BLOCK;
        if (y === 0) type = BEDROCK_BLOCK;
        else if (y === h) type = biome === 'desert' ? SAND_BLOCK : biome === 'snow' ? SNOW_BLOCK : GRASS_BLOCK;
        else if (y >= h - (biome === 'desert' ? 4 : 2)) type = biome === 'desert' ? SAND_BLOCK : DIRT_BLOCK;
        else if (y >= 3 && y < h - 3 && hash01(seed, x, y, z, 31) > 0.988) type = COAL_ORE_BLOCK;
        if (y >= 3 && y < h - 3) {
          const caveWide = valueNoise3D(seed, x, y, z, 8, 4, 8, 41);
          const caveFine = valueNoise3D(seed, x, y, z, 4, 3, 4, 42);
          const cavePocket = valueNoise3D(seed, x, y, z, 17, 7, 17, 43);
          // Fine tunnels and rarer broader chambers add underground variation without opening caves onto the surface.
          if ((caveWide > 0.58 && caveFine > 0.24) || (cavePocket > 0.74 && caveFine > 0.02)) continue;
        }
        blocks[localIndex(lx, y, lz)] = type;
      }
    }
  }

  // Trees are chosen from world-coordinate hashes and clipped into this chunk. Adjacent
  // chunks therefore produce the same canopy fragments without requiring neighbour data.
  for (let x = startX - 2; x < startX + size + 2; x++) {
    for (let z = startZ - 2; z < startZ + size + 2; z++) {
      const h = terrainHeight(seed, x, z);
      const biome = terrainBiome(seed, x, z, h);
      const spawnDistance = Math.sqrt(x * x + z * z);
      if (spawnDistance < 9) continue;
      const roll = hash01(seed, x, 0, z, 73);
      // Deserts have cacti instead of trees. Forests have denser tree clusters.
      if (biome === 'desert') continue;
      const chance = biome === 'snow' ? 0.010 : biome === 'forest' ? 0.075 : 0.014;
      if (roll >= chance) continue;
      const trunkHeight = 3 + Math.floor(hash01(seed, x, 0, z, 74) * (biome === 'snow' ? 4 : 3));
      for (let dy = 1; dy <= trunkHeight; dy++) {
        const y = h + dy;
        const lx = x - startX, lz = z - startZ;
        if (lx >= 0 && lx < size && lz >= 0 && lz < size && y < TERRAIN_WORLD_HEIGHT - 1) {
          // Do not let a neighbouring biome's trunk spill onto a desert column.
          if (biomes[lx * size + lz] === 'desert') continue;
          const index = localIndex(lx, y, lz);
          if (blocks[index] === AIR_BLOCK) blocks[index] = LOG_BLOCK;
        }
      }
      const crownY = h + trunkHeight;
      const radius = biome === 'snow' ? 2 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dy = -2; dy <= 2; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) > (biome === 'snow' ? 4 : 5)) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            const tx = x + dx, ty = crownY + dy, tz = z + dz;
            const lx = tx - startX, lz = tz - startZ;
            if (lx < 0 || lx >= size || lz < 0 || lz >= size || ty < 1 || ty >= TERRAIN_WORLD_HEIGHT) continue;
            // Keep desert columns cactus-only, even at tree-canopy borders.
            if (biomes[lx * size + lz] === 'desert') continue;
            const index = localIndex(lx, ty, lz);
            if (blocks[index] === AIR_BLOCK) blocks[index] = LEAVES_BLOCK;
          }
        }
      }
    }
  }
  // Sparse cactus columns are generated only in desert columns. Their positions and
  // heights depend on world coordinates, so adjacent/infinite chunks remain deterministic.
  for (let x = startX - 1; x < startX + size + 1; x++) {
    for (let z = startZ - 1; z < startZ + size + 1; z++) {
      const h = terrainHeight(seed, x, z);
      if (terrainBiome(seed, x, z, h) !== 'desert') continue;
      if (Math.sqrt(x * x + z * z) < 12) continue;
      if (hash01(seed, x, 0, z, 91) > 0.018) continue;
      const cactusHeight = 1 + Math.floor(hash01(seed, x, 0, z, 92) * 3);
      for (let dy = 1; dy <= cactusHeight; dy++) {
        const lx = x - startX, lz = z - startZ, y = h + dy;
        if (lx < 0 || lx >= size || lz < 0 || lz >= size || y >= TERRAIN_WORLD_HEIGHT - 1) continue;
        const index = localIndex(lx, y, lz);
        if (blocks[index] === AIR_BLOCK) blocks[index] = CACTUS_BLOCK;
      }
    }
  }

  // Small flowers add landmarks to grassy regions without creating dense, expensive foliage.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const h = heights[(x - startX) * size + (z - startZ)];
      const biome = biomes[(x - startX) * size + (z - startZ)];
      if (biome !== 'plains' && biome !== 'forest') continue;
      if (Math.sqrt(x * x + z * z) < 9) continue;
      const roll = hash01(seed, x, 0, z, 93);
      if (roll > (biome === 'forest' ? 0.009 : 0.018)) continue;
      const y = h + 1;
      if (y >= TERRAIN_WORLD_HEIGHT - 1) continue;
      const index = localIndex(x - startX, y, z - startZ);
      if (blocks[index] === AIR_BLOCK) blocks[index] = hash01(seed, x, 0, z, 94) < 0.55 ? YELLOW_FLOWER_BLOCK : RED_FLOWER_BLOCK;
    }
  }

  return blocks;
}

export function applyTerrainModifications(blocks: Uint8Array, cx: number, cz: number, modifications: TerrainModifications | undefined): void {
  if (!modifications) return;
  const edits = modifications[terrainChunkKey(cx, cz)];
  if (!edits) return;
  for (const key of Object.keys(edits).sort((a, b) => Number(a) - Number(b))) {
    const index = Number(key);
    if (Number.isInteger(index) && index >= 0 && index < blocks.length) blocks[index] = edits[key];
  }
}
