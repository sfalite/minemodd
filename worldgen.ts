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
export const SHORT_GRASS_BLOCK = 29;
export const TALL_GRASS_BLOCK = 30;
export const WATER_BLOCK = 32;
// New block IDs intentionally start at 40: atlas tiles 33–35 are reserved for
// grass-side, grass-top and log-end textures used by the original blocks.
export const SANDSTONE_BLOCK = 40;
export const COBBLESTONE_BLOCK = 41;
export const BRICK_BLOCK = 42;
export const IRON_ORE_BLOCK = 43;
export const GOLD_ORE_BLOCK = 44;
export const TORCH_BLOCK = 45;
export const MOSSY_STONE_BLOCK = 46;
export const FURNACE_BLOCK = 47;
export const GRANITE_BLOCK = 50;
export const OBSIDIAN_BLOCK = 51;
export const DIAMOND_ORE_BLOCK = 52;
export const COPPER_ORE_BLOCK = 53;
export const SEA_LEVEL = 8;
export const LAKE_LEVEL = 8;

export type TerrainModifications = Record<string, Record<string, number>>;

// Stateless noise for the authoritative simulation. FastNoise Lite's class instances
// used to live in a module-level cache shared by the sim's execution realm. Although
// intended as a performance optimization, that cache sits outside rollback snapshots.
// Use pure arithmetic/hash value noise for all authoritative terrain fields instead;
// it depends only on (seed, coordinates, scale, salt) and has no mutable generator state.
function noise2D(seed: number, x: number, z: number, scale: number, salt: number): number {
  return valueNoise2D(seed, x, z, Math.max(1, Math.trunc(scale)), salt);
}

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

function continentField(seed: number, x: number, z: number): number {
  return noise2D(seed, x, z, 248, 51) * 0.68 + noise2D(seed, x, z, 116, 52) * 0.32;
}

function lakeField(seed: number, x: number, z: number): number {
  return noise2D(seed, x, z, 54, 61) * 0.52 + valueNoise2D(seed, x, z, 23, 62) * 0.38 + noise2D(seed, x, z, 11, 63) * 0.10;
}

function islandField(seed: number, x: number, z: number): number {
  return noise2D(seed, x, z, 38, 97) * 0.68 + noise2D(seed, x, z, 16, 98) * 0.32;
}

function mountainFieldAt(seed: number, x: number, z: number): number {
  return noise2D(seed, x, z, 160, 70) * 0.72 + noise2D(seed, x, z, 64, 71) * 0.28;
}

export function isOceanLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 22) return false;
  return continentField(seed, x, z) < -0.58;
}

function riverField(seed: number, x: number, z: number): number {
  const broad = valueNoise2D(seed, x, z, 54, 82) * 0.70;
  const meander = valueNoise2D(seed, x, z, 19, 83) * 0.30;
  return Math.abs(broad + meander);
}

export function isRiverLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 28 || continentField(seed, x, z) < -0.58) return false;
  const mountainField = mountainFieldAt(seed, x, z);
  return mountainField < 0.24 && riverField(seed, x, z) < 0.045;
}

export function isLakeLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 26 || isOceanLocation(seed, x, z)) return false;
  // Keep lake basins in lowlands and hills instead of carving through the high mountain ridges.
  const mountainField = mountainFieldAt(seed, x, z);
  if (mountainField > 0.32) return false;
  return lakeField(seed, x, z) > 0.43;
}

export function terrainWaterLevel(seed: number, x: number, z: number, height = terrainHeight(seed, x, z)): number {
  if (height < SEA_LEVEL && (isOceanLocation(seed, x, z) || isRiverLocation(seed, x, z))) return SEA_LEVEL;
  if (height < LAKE_LEVEL && isLakeLocation(seed, x, z)) return LAKE_LEVEL;
  return 0;
}

export function terrainHeight(seed: number, x: number, z: number): number {
  const broad = valueNoise2D(seed, x, z, 76, 11) * 4.9 + noise2D(seed, x, z, 88, 111) * 1.45;
  const hills = valueNoise2D(seed, x, z, 31, 12) * 3.55 + noise2D(seed, x, z, 34, 112) * 1.28;
  const detail = valueNoise2D(seed, x, z, 10, 13) * 1.22 + noise2D(seed, x, z, 12, 113) * 0.48;
  // A separate, multi-scale ridge field avoids seed-specific broad noise bias and creates distinct mountain chains.
  const mountainField = mountainFieldAt(seed, x, z);
  const mountains = Math.pow(Math.max(0, mountainField - 0.18), 1.28) * 34;
  const ridgeDetail = valueNoise2D(seed, x, z, 19, 15) * 1.1;
  const valleyCarve = Math.max(0, 0.2 - valueNoise2D(seed, x, z, 88, 16)) * 3.2;
  const landHeight = Math.max(5, Math.min(28, Math.round(10 + broad + hills + detail + mountains + ridgeDetail - valleyCarve)));
  const continental = continentField(seed, x, z);
  let height = landHeight;

  // Broad offshore basins create oceans; the transition band produces beaches and shelves.
  if (continental < -0.68) {
    // Local noise peaks become small offshore islands inside the ocean basin. Their
    // outlines are continuous across chunks because the field uses absolute coordinates.
    const island = islandField(seed, x, z);
    if (Math.sqrt(x * x + z * z) > 32 && island > 0.53) {
      const crest = valueNoise2D(seed, x, z, 12, 99) * 1.2;
      height = Math.max(8, Math.min(15, Math.round(8 + (island - 0.55) * 28 + crest)));
    } else {
      height = Math.max(2, Math.min(3, Math.round(2.5 + valueNoise2D(seed, x, z, 35, 53) * 0.45))); // deeper ocean bed
    }
  } else if (continental < -0.58) {
    const coast = smooth((continental + 0.68) / 0.10);
    height = Math.round(7 * (1 - coast) + Math.max(8, landHeight) * coast);
  }

  // Inland noise-carved basins become lakes. Shoreline and basin phases meet at the
  // same height so crossing the lake threshold cannot create a sudden cliff.
  const spawnDistance = Math.sqrt(x * x + z * z);
  if (spawnDistance >= 26 && continental >= -0.58) {
    const lake = lakeField(seed, x, z);
    // Fully carve the lake only in lowlands; fade the terrain effect at the mountain edge
    // instead of abruptly turning the whole basin on/off at one noise threshold.
    const lakeTerrainMask = smooth((0.34 - mountainField) / 0.02);
    if (lake > 0.30 && lakeTerrainMask > 0) {
      let lakeTarget: number;
      if (lake <= 0.43) {
        const shore = smooth((lake - 0.30) / 0.13);
        lakeTarget = landHeight * (1 - shore) + 8 * shore;
      } else {
        const lakeFloor = 2 + Math.floor(hash01(seed, x, 0, z, 72) * 2);
        const basin = smooth((lake - 0.43) / 0.20);
        lakeTarget = 8 * (1 - basin) + lakeFloor * basin;
      }
      height = Math.round(landHeight * (1 - lakeTerrainMask) + lakeTarget * lakeTerrainMask);
    }
  }

  // Meandering rivers carve lowland channels with soft banks, avoiding mountain ridges
  // and the central spawn. The same world-coordinate field is used across chunk borders.
  if (spawnDistance >= 28 && continental >= -0.58 && mountainField < 0.24) {
    const lane = riverField(seed, x, z);
    if (lane < 0.13) {
      const riverBed = 2 + Math.floor(hash01(seed, x, 0, z, 85) * 2);
      if (lane < 0.045) {
        // The channel floor deepens toward the centre, but reaches the waterline at the edge.
        // This keeps the last wet voxel's surface level aligned with the dry bank at y=8.
        const channelDepth = smooth(lane / 0.045);
        height = Math.round(riverBed * (1 - channelDepth) + 7 * channelDepth);
      } else {
        // Shore shoulders interpolate from the bank top back to ordinary terrain.
        const shoulder = smooth((0.13 - lane) / (0.13 - 0.045));
        height = Math.round(landHeight * (1 - shoulder) + 7 * shoulder);
      }
    }
  }

  // Keep the starting region safe and level even if the surrounding continent field is oceanic.
  if (spawnDistance <= 5) height = 10;
  else if (spawnDistance < 12) {
    const t = smooth((spawnDistance - 5) / 7);
    height = Math.round(10 * (1 - t) + height * t);
  }
  return Math.max(2, Math.min(TERRAIN_WORLD_HEIGHT - 4, height));
}

export function terrainBiome(seed: number, x: number, z: number, height: number): TerrainBiome {
  const temperature = valueNoise2D(seed, x, z, 144, 21) * 0.82 + noise2D(seed, x, z, 144, 121) * 0.18 - Math.max(0, height - 13) * 0.035;
  const moisture = valueNoise2D(seed, x, z, 61, 22) * 0.78 + noise2D(seed, x, z, 61, 122) * 0.22;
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
      const waterLevel = terrainWaterLevel(seed, x, z, h);
      const underwater = waterLevel > h;
      heights[lx * size + lz] = h;
      biomes[lx * size + lz] = biome;
      for (let y = 0; y <= h; y++) {
        let type = STONE_BLOCK;
        if (y === 0) type = BEDROCK_BLOCK;
        else if (y === h) type = underwater || biome === 'desert' ? SAND_BLOCK : biome === 'snow' ? SNOW_BLOCK : GRASS_BLOCK;
        else if (y >= h - (biome === 'desert' ? 4 : 2)) type = biome === 'desert' ? SAND_BLOCK : DIRT_BLOCK;
        else if (biome === 'desert' && y >= h - 7) type = SANDSTONE_BLOCK;
        else if (y >= 3 && y < h - 3 && y <= 6 && hash01(seed, x, y, z, 152) < 0.003) type = OBSIDIAN_BLOCK;
        else if (y >= 3 && y < h - 3 && y <= 7 && hash01(seed, x, y, z, 151) < 0.005) type = DIAMOND_ORE_BLOCK;
        else if (y >= 3 && y < h - 3 && y <= 18 && valueNoise3D(seed, x, y, z, 7, 4, 7, 153) > 0.16 && hash01(seed, x, y, z, 154) < 0.06) type = COPPER_ORE_BLOCK;
        else if (y >= 3 && y < h - 3 && hash01(seed, x, y, z, 155) < 0.085) type = GRANITE_BLOCK;
        else if (y >= 3 && y < h - 3 && y <= 9 && valueNoise3D(seed, x, y, z, 5, 3, 5, 104) > 0.42 && hash01(seed, x, y, z, 105) < 0.075) type = GOLD_ORE_BLOCK;
        else if (y >= 3 && y < h - 3 && valueNoise3D(seed, x, y, z, 6, 3, 6, 102) > 0.34 && hash01(seed, x, y, z, 103) < 0.09) type = IRON_ORE_BLOCK;
        else if (y >= 3 && y < h - 3 && y <= 12 && hash01(seed, x, y, z, 106) < 0.0035) type = MOSSY_STONE_BLOCK;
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
      if (terrainWaterLevel(seed, x, z, h) > h) continue;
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
            // Keep desert columns cactus-only and avoid branches dipping into water.
            if (biomes[lx * size + lz] === 'desert') continue;
            if (terrainWaterLevel(seed, tx, tz, terrainHeight(seed, tx, tz)) >= ty) continue;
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
      if (terrainWaterLevel(seed, x, z, h) > h) continue;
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
      if (terrainWaterLevel(seed, x, z, h) > h) continue;
      if (Math.sqrt(x * x + z * z) < 9) continue;
      const roll = hash01(seed, x, 0, z, 93);
      if (roll > (biome === 'forest' ? 0.009 : 0.018)) continue;
      const y = h + 1;
      if (y >= TERRAIN_WORLD_HEIGHT - 1) continue;
      const index = localIndex(x - startX, y, z - startZ);
      if (blocks[index] === AIR_BLOCK) blocks[index] = hash01(seed, x, 0, z, 94) < 0.55 ? YELLOW_FLOWER_BLOCK : RED_FLOWER_BLOCK;
    }
  }

  // A mix of short and tall grass gives plains and forest clearings more visual texture.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const lx = x - startX, lz = z - startZ;
      const h = heights[lx * size + lz];
      const biome = biomes[lx * size + lz];
      if (biome !== 'plains' && biome !== 'forest') continue;
      if (Math.sqrt(x * x + z * z) < 9 || terrainWaterLevel(seed, x, z, h) > h) continue;
      const y = h + 1;
      if (y >= TERRAIN_WORLD_HEIGHT - 2) continue;
      if (blocks[localIndex(lx, y, lz)] !== AIR_BLOCK) continue;
      const roll = hash01(seed, x, 0, z, 95);
      const tallChance = biome === 'forest' ? 0.07 : 0.055;
      const totalChance = biome === 'forest' ? 0.24 : 0.18;
      if (roll < tallChance) blocks[localIndex(lx, y, lz)] = TALL_GRASS_BLOCK;
      else if (roll < totalChance) blocks[localIndex(lx, y, lz)] = SHORT_GRASS_BLOCK;
    }
  }

  // Fill oceans and lakes after vegetation, ensuring the water surface is continuous at chunk edges.
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz;
      const h = heights[lx * size + lz];
      const waterLevel = terrainWaterLevel(seed, x, z, h);
      // waterLevel is the world-space top surface. A water voxel at y has its top face
      // at y+1, so fill only while y < waterLevel to prevent water floating one block above shores.
      for (let y = h + 1; y < waterLevel && y < TERRAIN_WORLD_HEIGHT; y++) {
        blocks[localIndex(lx, y, lz)] = WATER_BLOCK;
      }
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
