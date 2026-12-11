/** Shared deterministic voxel terrain generation used by the sim and client renderer. */
import { sampleTectonicRelief } from './worldgen-geology.js';
import { sampleHydraulicErosion } from './worldgen-hydraulic-erosion.js';
import { sampleClimate } from './worldgen-climate.js';
import { classifySurface } from './worldgen-surface.js';
import { sampleVoxelProps } from './worldgen-voxolith-props.js';
export const TERRAIN_CHUNK_SIZE = 8;
export const TERRAIN_WORLD_HEIGHT = 96;
/** Elevates the original landform band to reserve 24 additional blocks below it for deeper geology. */
export const TERRAIN_VERTICAL_OFFSET = 24;
const LEGACY_TERRAIN_HEIGHT = 40;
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
export const CLAY_BLOCK = 56;
export const MUD_BLOCK = 57;
export const ICE_BLOCK = 58;
export const BASALT_BLOCK = 59;
export const MOSS_BLOCK = 60;
export const RED_SAND_BLOCK = 61;
export const PACKED_DIRT_BLOCK = 62;
export const AMETHYST_ORE_BLOCK = 63;
export const CLAY_BALL_ITEM = 64;
export const AMETHYST_SHARD_ITEM = 65;
export const SWEET_BERRIES_ITEM = 66;
export const CACTUS_FRUIT_ITEM = 67;
export const BIRCH_LOG_BLOCK = 68;
export const BIRCH_LEAVES_BLOCK = 69;
export const PINE_LOG_BLOCK = 70;
export const PINE_LEAVES_BLOCK = 71;
export const FLOWING_WATER_75_BLOCK = 72;
export const FLOWING_WATER_50_BLOCK = 73;
export const FLOWING_WATER_25_BLOCK = 74;
export const LIMESTONE_BLOCK = 75;
export const MARBLE_BLOCK = 76;
export const GLOWSTONE_BLOCK = 77;
export const AMBER_ORE_BLOCK = 78;
export const AMBER_ITEM = 79;
export const GLOW_BERRIES_ITEM = 80;
export const BLUE_ORCHID_BLOCK = 81;
export const PINE_CONE_ITEM = 82;
export const BROWN_MUSHROOM_BLOCK = 83;
export const RED_MUSHROOM_BLOCK = 84;
export const FERN_BLOCK = 85;
export const COPPER_INGOT_ITEM = 86;
export const SULFUR_CRYSTAL_ITEM = 87;
export const LAVA_BLOCK = 88;
export const MAGMA_BLOCK = 89;
export const MANGROVE_LOG_BLOCK = 90;
export const MANGROVE_LEAVES_BLOCK = 91;
export const ACACIA_LOG_BLOCK = 92;
export const ACACIA_LEAVES_BLOCK = 93;
export const CHERRY_LOG_BLOCK = 94;
export const CHERRY_LEAVES_BLOCK = 95;
export const BAMBOO_BLOCK = 96;
export const CRYSTAL_ORE_BLOCK = 97;
export const RAW_RABBIT_ITEM = 98;
export const RABBIT_HIDE_ITEM = 99;
export const BIRCH_PLANKS_ITEM = 100;
export const PINE_PLANKS_ITEM = 101;
export const MANGROVE_PLANKS_ITEM = 102;
export const ACACIA_PLANKS_ITEM = 103;
export const CHERRY_PLANKS_ITEM = 104;
export const BAMBOO_PLANKS_ITEM = 105;
export const FOX_PELT_ITEM = 106;
export const CRYSTAL_ITEM = 107;
export const FROST_BERRY_ITEM = 108;
export const LAVA_GEM_ITEM = 109;
export const MOSSY_MARBLE_BLOCK = 110;
export const DRIED_MUD_BLOCK = 111;
export const TUFF_BLOCK = 144;
export const TUFF_BRICKS_BLOCK = 145;
export const REDWOOD_LOG_BLOCK = 146;
export const REDWOOD_PLANKS_ITEM = 147;
export const DRIPSTONE_BLOCK = 148;
export const POINTED_DRIPSTONE_BLOCK = 149;
export const MANGROVE_ROOTS_BLOCK = 150;
export const GLOW_LICHEN_BLOCK = 151;
export const SCULK_BLOCK = 152;
export const SCULK_SENSOR_BLOCK = 153;
export const SUSPICIOUS_SAND_BLOCK = 154;
export const CHISELED_STONE_BLOCK = 155;
export const COPPER_GRATE_BLOCK = 156;
export const BEETROOT_ITEM = 157;
export const BEETROOT_SEEDS_ITEM = 158;
export const AMETHYST_CLUSTER_BLOCK = 159;
export const DEER_ANTLER_ITEM = 160;
export const WOLF_PELT_ITEM = 161;
export const REDWOOD_LEAVES_BLOCK = 162;
export const WHITE_DAISY_BLOCK = 163;
export const PURPLE_WILDFLOWER_BLOCK = 164;
export const GLOWCAP_BLOCK = 165;
export const MOSSY_BRICKS_BLOCK = 166;
export const CRACKED_STONE_BRICKS_BLOCK = 167;
export const QUARTZ_BLOCK = 168;
export const COPPER_BLOCK = 169;
export const BLUE_ICE_BLOCK = 170;
export const IRON_PICKAXE_ITEM = 171;
export const GOAT_HORN_ITEM = 172;
export const FROG_SLIME_ITEM = 173;
export const TURTLE_SHELL_ITEM = 174;
export const DUCK_FEATHER_ITEM = 175;
export const REED_SEEDS_ITEM = 176;
export const MOSSY_OAK_PLANKS_BLOCK = 177;
export const SLATE_TILES_BLOCK = 178;
export const BEAR_HIDE_ITEM = 179;
export const OWL_FEATHER_ITEM = 180;
export const BLUEBERRY_ITEM = 181;
export const BLUEBERRY_BUSH_BLOCK = 182;
export const SNOW_PINE_LEAVES_BLOCK = 183;
export const ICE_BRICKS_BLOCK = 184;
export const PACKED_SNOW_BLOCK = 185;
export const COPPER_LANTERN_BLOCK = 186;
export const FROZEN_DIRT_BLOCK = 187;
export const COPPER_PICKAXE_ITEM = 188;
export const COPPER_AXE_ITEM = 189;
export const FISHING_ROD_ITEM = 190;
export const BERRY_SYRUP_ITEM = 191;
export const PENGUIN_FEATHER_ITEM = 192;
export const SNOWBALL_ITEM = 193;
export const SNOW_BRICKS_BLOCK = 194;
export const SNOW_SHOVEL_ITEM = 195;
export const SEAL_PELT_ITEM = 196;
export const REINDEER_ANTLER_ITEM = 197;
export const CALCITE_BLOCK = 117;
export const DEEPSLATE_BLOCK = 118;
export const DEEPSLATE_BRICKS_BLOCK = 119;
export const MOSSY_COBBLESTONE_BLOCK = 120;
export const SMOOTH_SANDSTONE_BLOCK = 121;
export const TERRACOTTA_BLOCK = 122;
export const PRISMARINE_BLOCK = 123;
export const SEA_LANTERN_BLOCK = 124;
export const PACKED_ICE_BLOCK = 125;
export const DARK_OAK_LOG_BLOCK = 126;
export const DARK_OAK_LEAVES_BLOCK = 127;
export const DARK_OAK_PLANKS_ITEM = 128;
export const SALT_ORE_BLOCK = 129;
export const SALT_CRYSTAL_ITEM = 130;
export const TIN_ORE_BLOCK = 131;
export const RAW_TIN_ITEM = 132;
export const TIN_INGOT_ITEM = 133;
export const TIN_BLOCK_BLOCK = 134;
export const MARBLE_BRICKS_BLOCK = 135;
export const POLISHED_BASALT_BLOCK = 136;
export const ROSE_QUARTZ_ORE_BLOCK = 137;
export const ROSE_QUARTZ_ITEM = 138;
export const BEEHIVE_BLOCK = 139;
export const HONEYCOMB_ITEM = 140;
export const HONEY_BOTTLE_ITEM = 141;
export const WOLF_FANG_ITEM = 142;
export const DOG_TREAT_ITEM = 143;
export const SEA_LEVEL = 8 + TERRAIN_VERTICAL_OFFSET;
export const LAKE_LEVEL = 8 + TERRAIN_VERTICAL_OFFSET;

export type TerrainModifications = Record<string, Record<string, number>>;

// Authoritative terrain uses stateless hash/value noise only. Do not import a stateful third-party
// noise generator into the simulation module graph: the same absolute coordinates must produce
// the same terrain during rollback, replay and cross-engine validation. FastNoiseLite remains
// confined to client-only decorative visuals in client/visual-noise.ts.
// Height fields are immutable for a given seed and absolute coordinate. Bounded caches matter
// more now that tectonic/climate/erosion fields compose several noise samples per raw height.
const rawTerrainHeightBaseCache = new Map<string, number>();
const rawTerrainHeightCache = new Map<string, number>();
const terrainHeightCache = new Map<string, number>();
const MAX_TERRAIN_HEIGHT_CACHE = 16_384;
function terrainSampleKey(seed: number, x: number, z: number): string { return `${seed | 0}:${x}:${z}`; }
function cacheHeightSample(cache: Map<string, number>, key: string, height: number): number {
  cache.set(key, height);
  if (cache.size > MAX_TERRAIN_HEIGHT_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  return height;
}
function noise2D(seed: number, x: number, z: number, scale: number, salt: number): number {
  const safeScale = Math.max(1, Math.trunc(scale));
  return valueNoise2D(seed, x, z, safeScale, salt);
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

export type TerrainBiome = 'desert' | 'plains' | 'forest' | 'snow' | 'beach' | 'swamp' | 'savanna' | 'badlands' | 'taiga' | 'meadow' | 'volcanic' | 'birch_forest' | 'cherry_grove' | 'mushroom_fields' | 'alpine' | 'tropical_forest' | 'salt_flats' | 'bamboo_jungle' | 'glacier' | 'flower_fields' | 'redwood_forest';
const RUIN_BIOMES: ReadonlySet<TerrainBiome> = new Set(['plains', 'forest', 'birch_forest', 'meadow', 'flower_fields', 'redwood_forest']);

export function isWaterBlockType(type: number): boolean {
  return type === WATER_BLOCK || type === FLOWING_WATER_75_BLOCK || type === FLOWING_WATER_50_BLOCK || type === FLOWING_WATER_25_BLOCK;
}

export function isLavaBlockType(type: number): boolean { return type === LAVA_BLOCK; }
export function isFluidBlockType(type: number): boolean { return isWaterBlockType(type) || isLavaBlockType(type); }

export function waterFillForBlock(type: number): number {
  if (type === FLOWING_WATER_75_BLOCK) return 0.75;
  if (type === FLOWING_WATER_50_BLOCK) return 0.50;
  if (type === FLOWING_WATER_25_BLOCK) return 0.25;
  return type === WATER_BLOCK ? 1 : 0;
}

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

/**
 * Ridged multifrequency noise makes long mountain spines with smaller fractured crests.
 * Unlike a raw absolute-noise threshold, it is continuous in absolute world coordinates,
 * so the same ridge crosses chunk borders without seams.
 */
function mountainRidgeField(seed: number, x: number, z: number): number {
  const primary = 1 - Math.abs(noise2D(seed, x, z, 47, 404) * 0.72 + noise2D(seed, x, z, 23, 405) * 0.28);
  const detail = 1 - Math.abs(valueNoise2D(seed, x, z, 16, 406) * 0.68 + noise2D(seed, x, z, 8, 407) * 0.32);
  return Math.max(0, Math.min(1, primary * 0.76 + detail * 0.24));
}

export function isOceanLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 22) return false;
  return continentField(seed, x, z) < -0.58;
}

function riverField(seed: number, x: number, z: number): number {
  const broad = valueNoise2D(seed, x, z, 54, 82) * 0.70;
  const meander = valueNoise2D(seed, x, z, 19, 83) * 0.30;
  // Absolute-coordinate value noise keeps the channel continuous across chunk boundaries.
  return Math.abs(broad + meander);
}

export function isRiverLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 28 || continentField(seed, x, z) < -0.58) return false;
  const mountainField = mountainFieldAt(seed, x, z);
  return mountainField < 0.24 && riverField(seed, x, z) < 0.052;
}

export function isLakeLocation(seed: number, x: number, z: number): boolean {
  if (Math.sqrt(x * x + z * z) < 26 || isOceanLocation(seed, x, z)) return false;
  // Keep lake basins in lowlands and hills instead of carving through the high mountain ridges.
  const mountainField = mountainFieldAt(seed, x, z);
  if (mountainField > 0.32) return false;
  return lakeField(seed, x, z) > 0.43;
}

export function terrainWaterLevel(seed: number, x: number, z: number, height = terrainHeight(seed, x, z)): number {
  const ocean = height < SEA_LEVEL && isOceanLocation(seed, x, z);
  if (ocean) return SEA_LEVEL;
  const climate = sampleClimate(seed, x, z, height - TERRAIN_VERTICAL_OFFSET, noise2D, valueNoise2D);
  const arid = climate.temperature > 0.25 && climate.moisture < -0.10;
  if (!arid && height < SEA_LEVEL && isRiverLocation(seed, x, z)) return SEA_LEVEL;
  if (!arid && height < LAKE_LEVEL && isLakeLocation(seed, x, z)) return LAKE_LEVEL;
  return 0;
}

function rawTerrainHeightBase(seed: number, x: number, z: number): number {
  const key = terrainSampleKey(seed, x, z);
  const cachedHeight = rawTerrainHeightBaseCache.get(key);
  if (cachedHeight !== undefined) return cachedHeight;
  // Two deterministic, low-frequency warp fields bend broad hills and the fine relief so
  // repeated noise cells do not form obvious square/parallel bands. The warp is based only on
  // absolute world coordinates, so adjacent chunks still meet without seams. Rivers, shorelines,
  // climate masks and lake basins deliberately keep their unwarped coordinates.
  const warpX = (valueNoise2D(seed, x, z, 67, 401) * 2 - 1) * 3.5;
  const warpZ = (valueNoise2D(seed, x, z, 59, 402) * 2 - 1) * 3.5;
  const terrainX = x + warpX;
  const terrainZ = z + warpZ;
  // Use a quiet broad field for the ordinary lowlands; local roughness fades in as the
  // mountain field strengthens, so plains have larger readable flats instead of everywhere
  // looking like a pile of unrelated noise layers.
  const mountainField = mountainFieldAt(seed, x, z);
  const mountainMask = smooth((mountainField + 0.10) / 0.55);
  const ridgeShape = mountainRidgeField(seed, terrainX, terrainZ);
  const plainRelief = 0.34 + mountainMask * 0.66;
  const macroLandform = valueNoise2D(seed, terrainX, terrainZ, 208, 17) * 2.15;
  const broad = macroLandform + valueNoise2D(seed, terrainX, terrainZ, 112, 11) * 4.5 + noise2D(seed, terrainX, terrainZ, 128, 111) * 0.9;
  const hills = (valueNoise2D(seed, terrainX, terrainZ, 43, 12) * 2.25 + noise2D(seed, terrainX, terrainZ, 47, 112) * 0.65) * plainRelief;
  // Keep fine variation mainly in rugged terrain; the gentler plains read as wider level patches.
  const detail = (valueNoise2D(seed, terrainX, terrainZ, 18, 13) * 0.24 + noise2D(seed, terrainX, terrainZ, 19, 113) * 0.08) * (0.42 + mountainMask * 0.58);
  // Separate continental relief from the mountain spine field. The mask fades foothills
  // gradually into the plain instead of creating noisy abrupt boundaries between landforms.
  const foothills = mountainMask * 3.0;
  const mountainMass = Math.pow(Math.max(0, mountainField - 0.07), 1.12) * 25.5;
  const mountainSpines = Math.pow(Math.max(0, ridgeShape - 0.20), 1.18) * 10.0 * mountainMask;
  const tectonics = sampleTectonicRelief(seed, x, z, noise2D, hash01);
  const mountains = foothills + mountainMass + mountainSpines + tectonics.uplift - tectonics.rift;
  const ridgeDetail = valueNoise2D(seed, terrainX, terrainZ, 31, 15) * 0.14;
  // Long valley forms and a small amount of high-frequency rock breakup keep slopes from
  // reading as simple stacked-noise hills while preserving the one-block voxel silhouette.
  const valleyCarve = Math.max(0, 0.22 - valueNoise2D(seed, terrainX, terrainZ, 90, 16)) * 1.65;
  const ravineField = Math.abs(valueNoise2D(seed, terrainX, terrainZ, 48, 250) * 0.76 + noise2D(seed, terrainX, terrainZ, 20, 251) * 0.24);
  const ravineCut = ravineField < 0.022 ? (1 - smooth(ravineField / 0.022)) * (0.6 + hash01(seed, x, 0, z, 252) * 1.5) : 0;
  let landHeight = Math.max(4, Math.min(LEGACY_TERRAIN_HEIGHT - 4, Math.round(10 + broad + hills + detail + mountains + ridgeDetail - valleyCarve - ravineCut)));
  const continental = continentField(seed, x, z);
  const climate = sampleClimate(seed, x, z, landHeight, noise2D, valueNoise2D);
  const temperature = climate.temperature;
  const moisture = climate.moisture;
  const slopePotential = Math.max(0, Math.min(1, 0.20 + mountainMask * 0.46 + ridgeShape * 0.34));
  const erosion = sampleHydraulicErosion(seed, x, z, moisture, slopePotential, noise2D);
  // Carve drainage branches where runoff and slope provide enough stream power; a small amount
  // of sediment is deposited on gentler banks to form floodplains instead of uniformly lowering hills.
  landHeight = Math.max(4, Math.min(LEGACY_TERRAIN_HEIGHT - 4, Math.round(landHeight - erosion.incision + erosion.deposition)));
  const volcanicField = noise2D(seed, x, z, 76, 208) * 0.62 + noise2D(seed, x, z, 27, 209) * 0.38;
  const badlandsField = noise2D(seed, x, z, 97, 210) * 0.7 + noise2D(seed, x, z, 35, 211) * 0.3;
  const saltField = noise2D(seed, x, z, 43, 231) * 0.62 + noise2D(seed, x, z, 17, 232) * 0.38;
  // Distinct biome-specific landforms: wet floodplains, wind-shaped dunes, stepped mesas
  // and volcanic uplifts, each faded by its climate mask to avoid abrupt biome borders.
  const swampMask = smooth((moisture - 0.30) / 0.24) * smooth((temperature + 0.12) / 0.30) * smooth((16 - landHeight) / 4);
  if (swampMask > 0) landHeight = Math.round(lerp(landHeight, 8.5 + valueNoise2D(seed, x, z, 21, 212) * 1.8, swampMask * 0.78));
  const dryMask = smooth((temperature - 0.08) / 0.34) * smooth((-moisture - 0.02) / 0.30) * (0.72 + climate.aridity * 0.28);
  const duneShape = 1 - Math.abs(noise2D(seed, terrainX, terrainZ, 33, 412) * 0.68 + valueNoise2D(seed, terrainX, terrainZ, 14, 413) * 0.32);
  const duneMask = dryMask * (1 - smooth((badlandsField - 0.00) / 0.18)) * (1 - smooth((saltField - 0.42) / 0.16));
  landHeight += Math.round((duneShape - 0.43) * 1.35 * duneMask);
  // Badlands keep broad mesa silhouettes without forcing every column into hard two-block steps.
  if (temperature > 0.14 && moisture < -0.12 && badlandsField > 0.04) {
    const terrace = Math.round(landHeight / 2) * 2;
    landHeight = Math.round(lerp(landHeight, terrace, 0.22));
  }
  if (temperature > 0.05 && landHeight > 12) {
    const volcanicMask = smooth((volcanicField - 0.46) / 0.24);
    const volcanicLift = Math.max(0, volcanicField - 0.46) * 11 * volcanicMask;
    landHeight = Math.min(32, landHeight + Math.round(volcanicLift));
  }
  if (temperature > 0.18 && moisture < -0.12 && saltField > 0.45 && landHeight < 14) landHeight = Math.min(11, Math.max(7, Math.round(landHeight * 0.72)));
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
      // Broad shelf variation gives the seabed shallow banks and deeper troughs instead of
      // a perfectly uniform flat plane, while still leaving enough room for an ocean column.
      const oceanDepth = 2.8 + Math.max(0, -continental - 0.68) * 4.6
        + valueNoise2D(seed, x, z, 23, 53) * 1.35 + noise2D(seed, x, z, 9, 54) * 0.75;
      // Keep the deepest ocean floor below the Y=8 legacy sea plane while broadening
      // shallow shelves and deep troughs. The +24 world offset preserves the expanded world.
      height = Math.max(2, Math.min(7, Math.round(oceanDepth)));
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
    const lakeTerrainMask = smooth((0.36 - mountainField) / 0.08);
    if (lake > 0.30 && lakeTerrainMask > 0) {
      let lakeTarget: number;
      if (lake <= 0.43) {
        const shore = smooth((lake - 0.30) / 0.13);
        lakeTarget = landHeight * (1 - shore) + 8 * shore;
      } else {
        const lakeFloorNoise = Math.max(0, Math.min(1,
          (valueNoise2D(seed, x, z, 13, 72) * 0.62 + valueNoise2D(seed, x, z, 6, 74) * 0.38) * 0.5 + 0.5));
        const lakeFloor = 1 + Math.round(lakeFloorNoise * 5);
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
    // A wider alluvial valley lowers nearby terrain gradually, then the narrow channel
    // carves down to the water plane. This makes rivers read as drainage systems rather
    // than isolated blue lines cut into otherwise level terrain.
    const valleyMask = smooth((0.19 - lane) / 0.19);
    if (valleyMask > 0) height = Math.max(4, height - Math.round(valleyMask * 2.4));
    if (lane < 0.13) {
      const riverBedNoise = Math.max(0, Math.min(1,
        (valueNoise2D(seed, x, z, 11, 85) * 0.65 + valueNoise2D(seed, x, z, 5, 86) * 0.35) * 0.5 + 0.5));
      const riverBed = 1 + Math.round(riverBedNoise * 3);
      if (lane < 0.052) {
        // The channel floor deepens toward the centre, but reaches the waterline at the edge.
        // In the legacy local band the bank top is y=8; the exported world level is SEA_LEVEL after the +24 offset.
        const channelDepth = smooth(lane / 0.052);
        height = Math.round(riverBed * (1 - channelDepth) + 7 * channelDepth);
      } else {
        // Shore shoulders interpolate from the bank top back to ordinary terrain.
        const shoulder = smooth((0.13 - lane) / (0.13 - 0.052));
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
  // Keep all the original noise/biome/river math in its legacy vertical band, then lift it
  // into the expanded world. That creates extra mineable depth without clipping peaks.
  return cacheHeightSample(rawTerrainHeightBaseCache, key, Math.max(2, Math.min(LEGACY_TERRAIN_HEIGHT - 4, height)) + TERRAIN_VERTICAL_OFFSET);
}

/**
 * Low-pass the final landform field to reduce isolated spikes, one-column cliffs, and abrupt
 * biome-feature joins. This only samples the unsmoothed base field at absolute world coordinates,
 * so neighbouring chunks use precisely the same 5x5 neighborhood and cannot develop seams.
 * The small spawn platform remains exact, and wet columns are kept below their water plane.
 */
function rawTerrainHeight(seed: number, x: number, z: number): number {
  const key = terrainSampleKey(seed, x, z);
  const cachedHeight = rawTerrainHeightCache.get(key);
  if (cachedHeight !== undefined) return cachedHeight;
  const center = rawTerrainHeightBase(seed, x, z);
  const spawnDistance = Math.sqrt(x * x + z * z);
  if (spawnDistance <= 5) return cacheHeightSample(rawTerrainHeightCache, key, center);
  const wetCoreLevel = terrainWaterLevel(seed, x, z, center);
  // A separable triangular 5x5 kernel dampens single-column peaks and cliff-like biome joins.
  // The stronger blend below improves readable shelves and smoother slopes without expanding
  // the neighbourhood (and terrain generation cost) on every sample. Absolute coordinates keep
  // neighbouring chunks exactly seam-free.
  const kernel = [1, 2, 3, 2, 1];
  let weightedHeight = center * 9;
  let totalWeight = 9;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dz === 0) continue;
      const weight = kernel[dx + 2] * kernel[dz + 2];
      weightedHeight += rawTerrainHeightBase(seed, x + dx, z + dz) * weight;
      totalWeight += weight;
    }
  }
  const neighborhoodAverage = weightedHeight / totalWeight;
  // Preserve the broad shape while allowing up to eight blocks of smoothing at abrupt joins.
  // Real wet columns stay at least one voxel below their water plane, preventing raised seabeds.
  const ridgePreservation = smooth((mountainFieldAt(seed, x, z) - 0.36) / 0.42);
  const smoothingBlend = 0.92 - ridgePreservation * 0.16;
  const blendedHeight = center + (neighborhoodAverage - center) * smoothingBlend;
  const limitedHeight = center + Math.max(-4.5, Math.min(4.5, blendedHeight - center));
  let smoothedHeight = Math.round(limitedHeight);
  if (wetCoreLevel > center) smoothedHeight = Math.min(smoothedHeight, wetCoreLevel - 1);
  return cacheHeightSample(rawTerrainHeightCache, key, smoothedHeight);
}

/**
 * Public height field with a deterministic one-block shoreline shelf.
 * Water level is the world-space top of the surface. Dry land next to a wet column or shore shelf
 * is raised to waterLevel - 1 so its top face meets the water surface instead of
 * leaving water visibly floating over a lower neighbouring block. Heights are based
 * on raw neighbouring samples, avoiding recursive calls and preserving chunk seams.
 */
export function terrainHeight(seed: number, x: number, z: number): number {
  const key = terrainSampleKey(seed, x, z);
  const cachedHeight = terrainHeightCache.get(key);
  if (cachedHeight !== undefined) return cachedHeight;
  const base = rawTerrainHeight(seed, x, z);
  const ownWaterLevel = terrainWaterLevel(seed, x, z, base);
  // Do not alter columns that genuinely have a water volume above the terrain.
  if (ownWaterLevel > base + 1) return cacheHeightSample(terrainHeightCache, key, base);
  let height = base;
  const neighbours: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of neighbours) {
    const nx = x + dx, nz = z + dz;
    const neighbourHeight = rawTerrainHeight(seed, nx, nz);
    const neighbourWaterLevel = terrainWaterLevel(seed, nx, nz, neighbourHeight);
    if (neighbourWaterLevel >= neighbourHeight + 1) {
      height = Math.max(height, neighbourWaterLevel - 1);
    }
  }
  return cacheHeightSample(terrainHeightCache, key, Math.max(TERRAIN_VERTICAL_OFFSET + 2, Math.min(TERRAIN_WORLD_HEIGHT - 4, height)));
}

export function terrainBiome(seed: number, x: number, z: number, height: number): TerrainBiome {
  const surfaceHeight = height - TERRAIN_VERTICAL_OFFSET;
  const climate = sampleClimate(seed, x, z, surfaceHeight, noise2D, valueNoise2D);
  const temperature = climate.temperature;
  const moisture = climate.moisture;
  const precipitation = climate.precipitation;
  const aridity = climate.aridity;
  const continental = continentField(seed, x, z);
  const mountain = mountainFieldAt(seed, x, z);
  const volcanic = noise2D(seed, x, z, 76, 208) * 0.62 + noise2D(seed, x, z, 27, 209) * 0.38;
  const badlands = noise2D(seed, x, z, 97, 210) * 0.7 + noise2D(seed, x, z, 35, 211) * 0.3;
  const blossom = noise2D(seed, x, z, 68, 214) * 0.65 + noise2D(seed, x, z, 25, 215) * 0.35;
  const salt = noise2D(seed, x, z, 43, 231) * 0.62 + noise2D(seed, x, z, 17, 232) * 0.38;
  const fungal = noise2D(seed, x, z, 39, 233) * 0.62 + noise2D(seed, x, z, 14, 234) * 0.38;
  const bamboo = noise2D(seed, x, z, 57, 260) * 0.62 + noise2D(seed, x, z, 21, 261) * 0.38;
  const glacier = noise2D(seed, x, z, 74, 262) * 0.65 + noise2D(seed, x, z, 29, 263) * 0.35;
  const flowers = noise2D(seed, x, z, 48, 264) * 0.65 + noise2D(seed, x, z, 17, 265) * 0.35;
  const spawnDistance = Math.sqrt(x * x + z * z);
  if (spawnDistance > 28 && temperature > 0.05 && volcanic > 0.56 && surfaceHeight >= 14) return 'volcanic';
  if (surfaceHeight >= 26 && temperature < -0.12 && glacier > -0.1) return 'glacier';
  if (surfaceHeight >= 21 && temperature > -0.36) return 'alpine';
  if (temperature > 0.18 && moisture > 0.24 && bamboo > 0.28 && surfaceHeight < 22) return 'bamboo_jungle';
  if (temperature > -0.05 && moisture > 0.13 && flowers > 0.40 && surfaceHeight >= 8 && surfaceHeight < 20) return 'flower_fields';
  if (temperature < -0.34) return moisture > -0.10 ? 'taiga' : 'snow';
  if (surfaceHeight >= 8 && surfaceHeight <= 10 && continental < -0.50 && continental > -0.68) return 'beach';
  if (temperature > 0.18 && moisture < -0.12 && salt > 0.45 && surfaceHeight <= 12 && spawnDistance > 22) return 'salt_flats';
  if (temperature > 0.14 && moisture < -0.12 && badlands > 0.04 && surfaceHeight > 7) return 'badlands';
  if (spawnDistance > 20 && moisture > 0.05 && moisture < 0.46 && fungal > 0.51 && surfaceHeight >= 8 && surfaceHeight < 17) return 'mushroom_fields';
  if (spawnDistance > 32 && temperature > -0.10 && temperature < 0.22 && moisture > 0.18 && moisture < 0.50 && surfaceHeight >= 12 && surfaceHeight < 24 && fungal < -0.20) return 'redwood_forest';
  if (temperature > 0.20 && moisture > 0.38 && precipitation > 0.44 && surfaceHeight < 20) return 'tropical_forest';
  if (moisture > 0.30 && precipitation > 0.36 && surfaceHeight < 15 && temperature > -0.12) return 'swamp';
  if (moisture > 0.26 && temperature < 0.16 && surfaceHeight < 19) return 'birch_forest';
  if (spawnDistance > 14 && blossom > 0.30 && moisture > 0.05 && moisture < 0.35 && surfaceHeight >= 9 && surfaceHeight < 18) return 'cherry_grove';
  if (temperature > 0.20 && moisture > -0.14 && moisture < 0.14 && surfaceHeight < 19) return 'savanna';
  if (moisture > 0.14 && moisture < 0.30 && temperature > -0.15 && surfaceHeight < 18) return 'meadow';
  if (temperature > 0.25 && moisture < 0.04 || temperature > 0.30 && aridity > 0.78) return 'desert';
  if (temperature < -0.28 || surfaceHeight >= 19) return 'snow';
  if (moisture > 0.24 && temperature > -0.15) return 'forest';
  return 'plains';
}

export function generateTerrainChunk(seed: number, cx: number, cz: number): Uint8Array {
  // Simulation callers still get the exact same deterministic result synchronously. The client
  // can consume the same step generator cooperatively so a blocked Worker never freezes a frame.
  const generation = createTerrainChunkGenerator(seed, cx, cz);
  let step = generation.next();
  while (!step.done) step = generation.next();
  return step.value;
}

export function* createTerrainChunkGenerator(seed: number, cx: number, cz: number): Generator<void, Uint8Array, void> {
  const size = TERRAIN_CHUNK_SIZE;
  const blocks = new Uint8Array(size * TERRAIN_WORLD_HEIGHT * size);
  const startX = cx * size;
  const startZ = cz * size;
  const heights = new Int16Array(size * size);
  const waterLevels = new Uint8Array(size * size);
  const slopes = new Uint8Array(size * size);
  const moistures = new Float32Array(size * size);
  const surfaceClasses = new Array<ReturnType<typeof classifySurface>>(size * size);
  const biomes: TerrainBiome[] = new Array(size * size);
  const localIndex = (lx: number, y: number, lz: number) => terrainChunkIndex(lx, y, lz);
  const extendedWidth = size + 2;
  const extendedHeights = new Int16Array(extendedWidth * extendedWidth);
  const extendedIndex = (lx: number, lz: number) => (lx + 1) * extendedWidth + (lz + 1);

  // Sample a one-column border around the chunk. The neighbour heights give seamless
  // surface slopes and allow the heightfield-terrain workflow to classify cliff, shore,
  // floodplain and ordinary ground without needing adjacent chunks to be loaded.
  for (let lx = -1; lx <= size; lx++) {
    for (let lz = -1; lz <= size; lz++) {
      extendedHeights[extendedIndex(lx, lz)] = terrainHeight(seed, startX + lx, startZ + lz);
    }
    yield;
  }
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz;
      const column = lx * size + lz;
      const h = extendedHeights[extendedIndex(lx, lz)];
      heights[column] = h;
      biomes[column] = terrainBiome(seed, x, z, h);
      waterLevels[column] = terrainWaterLevel(seed, x, z, h);
    }
    yield;
  }
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz;
      const column = lx * size + lz;
      const h = heights[column];
      const slope = Math.max(
        Math.abs(h - extendedHeights[extendedIndex(lx - 1, lz)]),
        Math.abs(h - extendedHeights[extendedIndex(lx + 1, lz)]),
        Math.abs(h - extendedHeights[extendedIndex(lx, lz - 1)]),
        Math.abs(h - extendedHeights[extendedIndex(lx, lz + 1)]),
      );
      const climate = sampleClimate(seed, x, z, h - TERRAIN_VERTICAL_OFFSET, noise2D, valueNoise2D);
      slopes[column] = Math.min(255, slope);
      moistures[column] = climate.moisture;
      surfaceClasses[column] = classifySurface(biomes[column], h, waterLevels[column], slope, climate.moisture);
    }
    yield;
  }

  // Generate voxel columns from the shared fields. All surface decisions are made from the
  // same precomputed climate/slope samples used by the procedural props pass below.
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz;
      const column = lx * size + lz;
      const h = heights[column];
      const biome = biomes[column];
      const waterLevel = waterLevels[column];
      const underwater = waterLevel > h + 1;
      const surfaceClass = surfaceClasses[column];
      for (let y = 0; y <= h; y++) {
        const geologicalY = y - TERRAIN_VERTICAL_OFFSET;
        const geologicalSurfaceY = h - TERRAIN_VERTICAL_OFFSET;
        let type = STONE_BLOCK;
        const sandyBiome = biome === 'desert' || biome === 'beach' || biome === 'savanna' || biome === 'badlands' || biome === 'salt_flats';
        if (y === 0) type = BEDROCK_BLOCK;
        else if (y === h) {
          if (biome === 'desert' && hash01(seed, x, y, z, 601) < 0.012) type = SUSPICIOUS_SAND_BLOCK;
          else if (biome === 'badlands' && hash01(seed, x, y, z, 721) < 0.18) type = TERRACOTTA_BLOCK;
          else if (underwater || surfaceClass === 'submerged') type = hash01(seed, x, y, z, 722) < 0.012 ? PRISMARINE_BLOCK : SAND_BLOCK;
          else if (surfaceClass === 'shoreline') type = biome === 'badlands' ? RED_SAND_BLOCK : SAND_BLOCK;
          else if (surfaceClass === 'alluvial') type = hash01(seed, x, y, z, 626) < 0.32 ? CLAY_BLOCK : MUD_BLOCK;
          else if (surfaceClass === 'rocky') {
            if (biome === 'volcanic') type = hash01(seed, x, y, z, 627) < 0.72 ? BASALT_BLOCK : TUFF_BLOCK;
            else if (biome === 'alpine' || biome === 'glacier') type = hash01(seed, x, y, z, 628) < 0.10 ? CALCITE_BLOCK : hash01(seed, x, y, z, 628) < 0.34 ? MARBLE_BLOCK : STONE_BLOCK;
            else if (biome === 'badlands') type = RED_SAND_BLOCK;
            else type = hash01(seed, x, y, z, 629) < 0.28 ? GRANITE_BLOCK : STONE_BLOCK;
          }
          else if (biome === 'salt_flats') type = LIMESTONE_BLOCK;
          else if ((biome === 'forest' || biome === 'swamp' || biome === 'tropical_forest') && hash01(seed, x, y, z, 222) < 0.12) type = MOSS_BLOCK;
          else if (biome === 'glacier' && hash01(seed, x, y, z, 723) < 0.12) type = PACKED_ICE_BLOCK;
          else if (biome === 'alpine' || biome === 'glacier') type = hash01(seed, x, y, z, 235) < 0.32 ? MARBLE_BLOCK : SNOW_BLOCK;
          else if (biome === 'mushroom_fields') type = MOSS_BLOCK;
          else if (biome === 'flower_fields') type = GRASS_BLOCK;
          else if (biome === 'bamboo_jungle') type = MOSS_BLOCK;
          else if (biome === 'beach' || biome === 'desert' || biome === 'savanna') type = SAND_BLOCK;
          else if (biome === 'badlands') type = RED_SAND_BLOCK;
          else if (biome === 'snow' && hash01(seed, x, y, z, 723) < 0.12) type = PACKED_ICE_BLOCK;
          else if (biome === 'snow' && h <= SEA_LEVEL + 2 && hash01(seed, x, y, z, 225) < 0.16) type = ICE_BLOCK;
          else if (biome === 'snow' || biome === 'taiga' && geologicalSurfaceY >= 13) type = SNOW_BLOCK;
          else if (biome === 'swamp') type = MUD_BLOCK;
          else if (biome === 'volcanic') type = (hash01(seed, x, y, z, 270) < 0.03 ? MAGMA_BLOCK : BASALT_BLOCK);
          else if (biome === 'meadow' && hash01(seed, x, y, z, 223) < 0.12) type = PACKED_DIRT_BLOCK;
          else type = GRASS_BLOCK;
        }
        else if (sandyBiome && y >= h - (biome === 'beach' ? 3 : 4)) type = biome === 'badlands' ? RED_SAND_BLOCK : SAND_BLOCK;
        else if (biome === 'swamp' && y >= h - 4) type = hash01(seed, x, y, z, 224) < 0.18 ? CLAY_BLOCK : MUD_BLOCK;
        else if (biome === 'salt_flats' && y >= h - 5) type = LIMESTONE_BLOCK;
        else if (biome === 'alpine' && y >= h - 4) type = hash01(seed, x, y, z, 237) < 0.28 ? MARBLE_BLOCK : STONE_BLOCK;
        else if (biome === 'mushroom_fields' && y >= h - 3) type = hash01(seed, x, y, z, 238) < 0.18 ? MUD_BLOCK : MOSS_BLOCK;
        else if (biome === 'volcanic' && y >= h - 5) type = BASALT_BLOCK;
        else if (biome === 'desert' && y >= h - 7) type = SANDSTONE_BLOCK;
        // The newly added bottom 24-block band has its own sparse deep geology instead of being an empty slab.
        else if (y >= 3 && y < TERRAIN_VERTICAL_OFFSET && y <= 7 && biome === 'volcanic' && hash01(seed, x, y, z, 620) < 0.035) type = MAGMA_BLOCK;
        else if (y >= 3 && y < TERRAIN_VERTICAL_OFFSET && y <= 12 && valueNoise3D(seed, x, y, z, 6, 4, 6, 621) > 0.39 && hash01(seed, x, y, z, 622) < 0.012) type = DIAMOND_ORE_BLOCK;
        else if (y >= 3 && y < TERRAIN_VERTICAL_OFFSET && y <= 20 && valueNoise3D(seed, x, y, z, 8, 5, 8, 623) > 0.35 && hash01(seed, x, y, z, 624) < 0.019) type = CRYSTAL_ORE_BLOCK;
        else if (y >= 3 && y < TERRAIN_VERTICAL_OFFSET && hash01(seed, x, y, z, 625) < 0.075) type = TUFF_BLOCK;
        // Shift the historic ore bands with the landform band, preserving their depth profile.
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 6 && hash01(seed, x, geologicalY, z, 152) < 0.003) type = OBSIDIAN_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 7 && hash01(seed, x, geologicalY, z, 151) < 0.005) type = DIAMOND_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 9 && valueNoise3D(seed, x, geologicalY, z, 6, 3, 6, 216) > 0.37 && hash01(seed, x, geologicalY, z, 217) < 0.016) type = AMETHYST_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 18 && valueNoise3D(seed, x, geologicalY, z, 7, 4, 7, 153) > 0.16 && hash01(seed, x, geologicalY, z, 154) < 0.06) type = COPPER_ORE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && (biome === 'badlands' || biome === 'salt_flats') && valueNoise3D(seed, x, geologicalY, z, 9, 5, 9, 239) > 0.20 && hash01(seed, x, geologicalY, z, 240) < 0.022) type = AMBER_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && biome !== 'volcanic' && hash01(seed, x, geologicalY, z, 241) < 0.055) type = LIMESTONE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && (biome === 'alpine' || biome === 'mushroom_fields') && hash01(seed, x, geologicalY, z, 242) < 0.045) type = MARBLE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && hash01(seed, x, geologicalY, z, 155) < 0.085) type = GRANITE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && valueNoise3D(seed, x, geologicalY, z, 9, 5, 9, 271) > 0.42 && hash01(seed, x, geologicalY, z, 272) < 0.014) type = CRYSTAL_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 9 && valueNoise3D(seed, x, geologicalY, z, 5, 3, 5, 104) > 0.42 && hash01(seed, x, geologicalY, z, 105) < 0.075) type = GOLD_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && valueNoise3D(seed, x, geologicalY, z, 6, 3, 6, 102) > 0.34 && hash01(seed, x, geologicalY, z, 103) < 0.09) type = IRON_ORE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 12 && hash01(seed, x, geologicalY, z, 106) < 0.0035) type = MOSSY_STONE_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && hash01(seed, x, geologicalY, z, 31) > 0.988) type = COAL_ORE_BLOCK;
        else if (geologicalY >= 5 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 15 && type === STONE_BLOCK && hash01(seed, x, geologicalY, z, 602) < 0.13) type = TUFF_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 12 && type === STONE_BLOCK && hash01(seed, x, geologicalY, z, 603) < 0.045) type = DRIPSTONE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 10 && type === STONE_BLOCK && hash01(seed, x, geologicalY, z, 604) < 0.032) type = SCULK_BLOCK;
        else if (geologicalY >= 5 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 12 && type === AMETHYST_ORE_BLOCK && hash01(seed, x, geologicalY, z, 605) < 0.16) type = AMETHYST_CLUSTER_BLOCK;
        else if (geologicalY >= 3 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 10 && biome === 'salt_flats' && hash01(seed, x, geologicalY, z, 724) < 0.045) type = SALT_ORE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 20 && valueNoise3D(seed, x, geologicalY, z, 7, 4, 7, 725) > 0.28 && hash01(seed, x, geologicalY, z, 726) < 0.035) type = TIN_ORE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 12 && valueNoise3D(seed, x, geologicalY, z, 6, 4, 6, 727) > 0.43 && hash01(seed, x, geologicalY, z, 728) < 0.014) type = ROSE_QUARTZ_ORE_BLOCK;
        else if (geologicalY >= 4 && geologicalY < geologicalSurfaceY - 3 && geologicalY <= 14 && (biome === 'alpine' || biome === 'glacier' || biome === 'mushroom_fields') && hash01(seed, x, geologicalY, z, 729) < 0.036) type = CALCITE_BLOCK;
        else if (geologicalY >= 3 && geologicalY <= 8 && type === STONE_BLOCK && hash01(seed, x, geologicalY, z, 730) < 0.44) type = DEEPSLATE_BLOCK;
        if (y >= 3 && y < h - 3) {
          const caveWide = valueNoise3D(seed, x, y, z, 8, 4, 8, 41);
          const caveFine = valueNoise3D(seed, x, y, z, 4, 3, 4, 42);
          const cavePocket = valueNoise3D(seed, x, y, z, 17, 7, 17, 43);
          // Fine tunnels and rarer broader chambers add underground variation without opening caves onto the surface.
          if ((caveWide > 0.58 && caveFine > 0.24) || (cavePocket > 0.74 && caveFine > 0.02)) {
            if ((y <= 5 || (geologicalY >= 3 && geologicalY <= 5)) && biome === 'volcanic' && hash01(seed, x, y, z, 273) < 0.28) blocks[localIndex(lx, y, lz)] = LAVA_BLOCK;
            else if (hash01(seed, x, y, z, 606) < 0.025) blocks[localIndex(lx, y, lz)] = GLOW_LICHEN_BLOCK;
            else if ((y <= 13 || (geologicalY >= 3 && geologicalY <= 13)) && hash01(seed, x, y, z, 607) < 0.012) blocks[localIndex(lx, y, lz)] = POINTED_DRIPSTONE_BLOCK;
            continue;
          }
        }
        blocks[localIndex(lx, y, lz)] = type;
      }
      yield;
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
      if (terrainWaterLevel(seed, x, z, h) > h + 1) continue;
      const roll = hash01(seed, x, 0, z, 73);
      // Two deterministic noise scales make forests form contiguous groves with broad, organic
      // clearings instead of isolated uniformly scattered trees. Absolute coordinates guarantee
      // that tree selection stays identical across adjacent chunk generation boundaries.
      const treePatch = smooth((valueNoise2D(seed, x, z, 27, 961) + 0.18) / 0.78);
      const groveField = smooth((valueNoise2D(seed, x, z, 17, 983) + 0.10) / 0.74);
      const clearingField = smooth((valueNoise2D(seed, x, z, 45, 984) + 0.10) / 0.66);
      // Dry deserts/badlands have cacti; biome-specific groves receive denser or distinct tree silhouettes.
      if (biome === 'desert' || biome === 'badlands' || biome === 'beach' || biome === 'volcanic' || biome === 'salt_flats') continue;
      const baseChance = biome === 'redwood_forest' ? 0.085 : biome === 'tropical_forest' ? 0.115 : biome === 'forest' ? 0.075 : biome === 'birch_forest' ? 0.062 : biome === 'taiga' ? 0.048 : biome === 'swamp' ? 0.035 : biome === 'cherry_grove' ? 0.036 : biome === 'mushroom_fields' ? 0.020 : biome === 'savanna' ? 0.009 : biome === 'meadow' ? 0.008 : biome === 'snow' || biome === 'alpine' ? 0.010 : 0.014;
      const treeDensity = Math.max(0.10, (0.18 + treePatch * 1.12 + groveField * 0.82) * (1 - clearingField * 0.72));
      const chance = Math.min(0.19, baseChance * treeDensity);
      if (roll >= chance) continue;
      const darkOak = biome === 'forest' && hash01(seed, x, 0, z, 778) < 0.26;
      const treeLog = darkOak ? DARK_OAK_LOG_BLOCK : biome === 'redwood_forest' ? REDWOOD_LOG_BLOCK : biome === 'birch_forest' ? BIRCH_LOG_BLOCK : biome === 'taiga' || biome === 'glacier' || biome === 'snow' ? PINE_LOG_BLOCK : biome === 'swamp' ? MANGROVE_LOG_BLOCK : biome === 'savanna' ? ACACIA_LOG_BLOCK : biome === 'cherry_grove' ? CHERRY_LOG_BLOCK : LOG_BLOCK;
      const pineSnowy = (biome === 'snow' || biome === 'glacier' || biome === 'taiga') && hash01(seed, x, 0, z, 631) < (biome === 'taiga' ? 0.24 : 0.68);
      const treeLeaves = darkOak ? DARK_OAK_LEAVES_BLOCK : biome === 'redwood_forest' ? REDWOOD_LEAVES_BLOCK : biome === 'birch_forest' ? BIRCH_LEAVES_BLOCK : biome === 'taiga' || biome === 'glacier' || biome === 'snow' ? (pineSnowy ? SNOW_PINE_LEAVES_BLOCK : PINE_LEAVES_BLOCK) : biome === 'swamp' ? MANGROVE_LEAVES_BLOCK : biome === 'savanna' ? ACACIA_LEAVES_BLOCK : biome === 'cherry_grove' ? CHERRY_LEAVES_BLOCK : LEAVES_BLOCK;
      const trunkHeight = 4 + Math.floor(hash01(seed, x, 0, z, 74) * (biome === 'redwood_forest' ? 13 : biome === 'tropical_forest' || biome === 'bamboo_jungle' ? 8 : biome === 'snow' || biome === 'taiga' || biome === 'alpine' || biome === 'glacier' ? 5 : biome === 'cherry_grove' ? 3 : 4));
      for (let dy = 1; dy <= trunkHeight; dy++) {
        const y = h + dy;
        const lx = x - startX, lz = z - startZ;
        if (lx >= 0 && lx < size && lz >= 0 && lz < size && y < TERRAIN_WORLD_HEIGHT - 1) {
          // Do not let a neighbouring biome's trunk spill onto a desert column.
          if (biomes[lx * size + lz] === 'desert' || biomes[lx * size + lz] === 'badlands' || biomes[lx * size + lz] === 'beach' || biomes[lx * size + lz] === 'volcanic') continue;
          const index = localIndex(lx, y, lz);
          if (blocks[index] === AIR_BLOCK) blocks[index] = treeLog;
        }
      }
      const crownY = h + trunkHeight;
      const radius = biome === 'tropical_forest' || biome === 'bamboo_jungle' ? 3 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dy = -2; dy <= 2; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) > ((biome === 'tropical_forest' || biome === 'bamboo_jungle') ? 7 : biome === 'glacier' ? 3 : 5)) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            const tx = x + dx, ty = crownY + dy, tz = z + dz;
            const lx = tx - startX, lz = tz - startZ;
            if (lx < 0 || lx >= size || lz < 0 || lz >= size || ty < 1 || ty >= TERRAIN_WORLD_HEIGHT) continue;
            // Keep desert columns cactus-only and avoid branches dipping into water.
            if (biomes[lx * size + lz] === 'desert' || biomes[lx * size + lz] === 'badlands' || biomes[lx * size + lz] === 'beach' || biomes[lx * size + lz] === 'volcanic') continue;
            if (terrainWaterLevel(seed, tx, tz, terrainHeight(seed, tx, tz)) >= ty) continue;
            const index = localIndex(lx, ty, lz);
            if (blocks[index] === AIR_BLOCK) blocks[index] = treeLeaves;
          }
        }
      }
      if (darkOak && hash01(seed, x, 0, z, 779) < 0.12) {
        const side = Math.floor(hash01(seed, x, 0, z, 780) * 4);
        const hiveX = x + (side === 0 ? 1 : side === 1 ? -1 : 0);
        const hiveZ = z + (side === 2 ? 1 : side === 3 ? -1 : 0);
        const hiveY = h + Math.max(2, Math.floor(trunkHeight * 0.62));
        const hiveLx = hiveX - startX, hiveLz = hiveZ - startZ;
        if (hiveLx >= 0 && hiveLx < size && hiveLz >= 0 && hiveLz < size && hiveY > 1 && hiveY < TERRAIN_WORLD_HEIGHT - 1) {
          const hiveIndex = localIndex(hiveLx, hiveY, hiveLz);
          if (blocks[hiveIndex] === AIR_BLOCK) blocks[hiveIndex] = BEEHIVE_BLOCK;
        }
      }
    }
    yield;
  }
  // Bamboo groves provide a distinct, deterministic vertical plant in humid bamboo jungle.
  for (let x = startX - 1; x < startX + size + 1; x++) {
    for (let z = startZ - 1; z < startZ + size + 1; z++) {
    const h = terrainHeight(seed, x, z), biome = terrainBiome(seed, x, z, h);
    if (biome !== 'bamboo_jungle' || Math.sqrt(x*x + z*z) < 12 || hash01(seed, x, 0, z, 274) > 0.055) continue;
    // Bamboo grows on dry, nearly level ground only. Checking water at the column surface
    // prevents stalks from appearing on top of the lake/river waterline.
    if (terrainWaterLevel(seed, x, z, h) > h) continue;
    const lx = x - startX, lz = z - startZ; if (lx < 0 || lx >= size || lz < 0 || lz >= size) continue;
    if (slopes[lx * size + lz] > 2) continue;
    const ground = blocks[localIndex(lx, h, lz)];
    if (ground === AIR_BLOCK || isWaterBlockType(ground)) continue;
    const height = 2 + Math.floor(hash01(seed, x, 0, z, 275) * 5);
    for (let dy = 1; dy <= height; dy++) { const y = h + dy; if (y < TERRAIN_WORLD_HEIGHT - 1) { const index = localIndex(lx, y, lz); if (blocks[index] === AIR_BLOCK) blocks[index] = BAMBOO_BLOCK; } }
    }
    yield;
  }

  // Sparse cactus columns are generated only in desert columns. Their positions and
  // heights depend on world coordinates, so adjacent/infinite chunks remain deterministic.
  for (let x = startX - 1; x < startX + size + 1; x++) {
    for (let z = startZ - 1; z < startZ + size + 1; z++) {
      const h = terrainHeight(seed, x, z);
      const cactusBiome = terrainBiome(seed, x, z, h);
      if (cactusBiome !== 'desert' && cactusBiome !== 'badlands') continue;
      if (terrainWaterLevel(seed, x, z, h) > h + 1) continue;
      if (Math.sqrt(x * x + z * z) < 12) continue;
      if (hash01(seed, x, 0, z, 91) > (cactusBiome === 'badlands' ? 0.008 : 0.022)) continue;
      const cactusHeight = 1 + Math.floor(hash01(seed, x, 0, z, 92) * 3);
      for (let dy = 1; dy <= cactusHeight; dy++) {
        const lx = x - startX, lz = z - startZ, y = h + dy;
        if (lx < 0 || lx >= size || lz < 0 || lz >= size || y >= TERRAIN_WORLD_HEIGHT - 1) continue;
        const index = localIndex(lx, y, lz);
        if (blocks[index] === AIR_BLOCK) blocks[index] = CACTUS_BLOCK;
      }
    }
    yield;
  }

  // Small flowers add landmarks to grassy regions without creating dense, expensive foliage.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const h = heights[(x - startX) * size + (z - startZ)];
      const biome = biomes[(x - startX) * size + (z - startZ)];
      if (biome !== 'plains' && biome !== 'forest' && biome !== 'meadow' && biome !== 'cherry_grove' && biome !== 'birch_forest' && biome !== 'tropical_forest') continue;
      if (terrainWaterLevel(seed, x, z, h) > h + 1) continue;
      if (Math.sqrt(x * x + z * z) < 9) continue;
      const roll = hash01(seed, x, 0, z, 93);
      const flowerDensity = smooth((valueNoise2D(seed, x, z, 13, 963) + 0.24) / 0.82);
      const baseFlowerChance = biome === 'forest' || biome === 'birch_forest' ? 0.014 : biome === 'meadow' || biome === 'cherry_grove' ? 0.07 : 0.018;
      const flowerChance = baseFlowerChance * (0.30 + flowerDensity * 1.78);
      if (roll > flowerChance) continue;
      const y = h + 1;
      if (y >= TERRAIN_WORLD_HEIGHT - 1) continue;
      const index = localIndex(x - startX, y, z - startZ);
      if (blocks[index] === AIR_BLOCK) {
        const variant = hash01(seed, x, 0, z, 96);
        blocks[index] = (biome === 'meadow' || biome === 'cherry_grove') && variant < 0.18
          ? WHITE_DAISY_BLOCK
          : (biome === 'meadow' || biome === 'cherry_grove' || biome === 'plains') && variant < 0.34
            ? PURPLE_WILDFLOWER_BLOCK
            : hash01(seed, x, 0, z, 94) < 0.55 ? YELLOW_FLOWER_BLOCK : RED_FLOWER_BLOCK;
      }
    }
    yield;
  }

  // A mix of short and tall grass gives plains and forest clearings more visual texture.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const lx = x - startX, lz = z - startZ;
      const h = heights[lx * size + lz];
      const biome = biomes[lx * size + lz];
      if (biome !== 'plains' && biome !== 'forest' && biome !== 'meadow' && biome !== 'cherry_grove' && biome !== 'birch_forest' && biome !== 'savanna' && biome !== 'taiga' && biome !== 'tropical_forest' && biome !== 'alpine') continue;
      if (Math.sqrt(x * x + z * z) < 9 || terrainWaterLevel(seed, x, z, h) > h + 1) continue;
      const y = h + 1;
      if (y >= TERRAIN_WORLD_HEIGHT - 2) continue;
      if (blocks[localIndex(lx, y, lz)] !== AIR_BLOCK) continue;
      const roll = hash01(seed, x, 0, z, 95);
      const tallChance = biome === 'forest' || biome === 'birch_forest' ? 0.075 : biome === 'meadow' || biome === 'cherry_grove' ? 0.11 : 0.045;
      let totalChance = biome === 'forest' || biome === 'birch_forest' ? 0.26 : biome === 'meadow' || biome === 'cherry_grove' ? 0.36 : 0.17;
      const props = sampleVoxelProps(seed, x, z, biome, slopes[lx * size + lz], moistures[lx * size + lz], hash01);
      if (props.grassPatch) totalChance = Math.max(totalChance, 0.64);
      const grassDensity = smooth((valueNoise2D(seed, x, z, 10, 964) + 0.12) / 0.78);
      totalChance = Math.min(0.78, totalChance * (0.62 + grassDensity * 0.70));
      if (roll < tallChance) blocks[localIndex(lx, y, lz)] = TALL_GRASS_BLOCK;
      else if (roll < totalChance) blocks[localIndex(lx, y, lz)] = SHORT_GRASS_BLOCK;
    }
    yield;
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
    yield;
  }

  // Deterministic biome props: mushroom glades, tropical ferns/orchids and alpine crystal lights.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const lx = x - startX, lz = z - startZ;
      const h = heights[lx * size + lz];
      const biome = biomes[lx * size + lz];
      if (h + 1 >= TERRAIN_WORLD_HEIGHT - 1 || terrainWaterLevel(seed, x, z, h) > h + 1) continue;
      if (Math.sqrt(x * x + z * z) < 12) continue;
      const roll = hash01(seed, x, 0, z, 243);
      const at = localIndex(lx, h + 1, lz);
      if (blocks[at] !== AIR_BLOCK) continue;
      if (biome === 'mushroom_fields' && roll < 0.12) {
        if (roll >= 0.09) blocks[at] = GLOWCAP_BLOCK;
        else blocks[at] = hash01(seed, x, 0, z, 244) < 0.5 ? BROWN_MUSHROOM_BLOCK : RED_MUSHROOM_BLOCK;
      }
      else if (biome === 'tropical_forest' && roll < 0.10) blocks[at] = roll < 0.035 ? BLUE_ORCHID_BLOCK : FERN_BLOCK;
      else if (biome === 'swamp' && roll < 0.035) blocks[at] = FERN_BLOCK;
      else if (biome === 'volcanic' && h > 8 && roll < 0.012) blocks[at] = GLOWSTONE_BLOCK;
      else if (biome === 'alpine' && h > 17 && roll < 0.015) blocks[at] = GLOWSTONE_BLOCK;
    }
    yield;
  }
  // Berry bushes form small, deterministic patches in cool forests and meadows.
  // They are decorative/non-solid and provide a new collectible food item when harvested.
  for (let lx = 0; lx < size; lx++) {
    for (let lz = 0; lz < size; lz++) {
      const x = startX + lx, z = startZ + lz, h = heights[lx * size + lz], biome = biomes[lx * size + lz];
      if (biome !== 'forest' && biome !== 'birch_forest' && biome !== 'taiga' && biome !== 'meadow' && biome !== 'cherry_grove') continue;
      if (Math.sqrt(x * x + z * z) < 10 || waterLevels[lx * size + lz] > h + 1) continue;
      const density = smooth((valueNoise2D(seed, x, z, 17, 981) + 0.12) / 0.82);
      if (hash01(seed, x, 0, z, 982) > 0.006 + density * 0.022) continue;
      const at = localIndex(lx, h + 1, lz);
      if (h + 1 < TERRAIN_WORLD_HEIGHT - 1 && blocks[at] === AIR_BLOCK) blocks[at] = BLUEBERRY_BUSH_BLOCK;
    }
    yield;
  }

  // Voxolith-style procedural props adapted to Moddcraft's existing block palette:
  // small biome-aware boulders, shrubs, coherent grass patches, and rare low stone ruins.
  // Every choice is keyed by absolute world coordinates, and writes are clipped to this chunk.
  const isReplaceableDecoration = (block: number): boolean =>
    block === SHORT_GRASS_BLOCK || block === TALL_GRASS_BLOCK || block === YELLOW_FLOWER_BLOCK || block === RED_FLOWER_BLOCK ||
    block === WHITE_DAISY_BLOCK || block === PURPLE_WILDFLOWER_BLOCK || block === GLOWCAP_BLOCK || block === BLUEBERRY_BUSH_BLOCK ||
    block === BLUE_ORCHID_BLOCK || block === FERN_BLOCK || block === BROWN_MUSHROOM_BLOCK || block === RED_MUSHROOM_BLOCK ||
    block === REDWOOD_LEAVES_BLOCK || block === DARK_OAK_LEAVES_BLOCK || block === MANGROVE_LEAVES_BLOCK ||
    block === BIRCH_LEAVES_BLOCK || block === PINE_LEAVES_BLOCK || block === SNOW_PINE_LEAVES_BLOCK || block === ACACIA_LEAVES_BLOCK || block === CHERRY_LEAVES_BLOCK || block === LEAVES_BLOCK;
  const isLog = (block: number): boolean =>
    block === LOG_BLOCK || block === REDWOOD_LOG_BLOCK || block === BIRCH_LOG_BLOCK || block === PINE_LOG_BLOCK ||
    block === MANGROVE_LOG_BLOCK || block === ACACIA_LOG_BLOCK || block === CHERRY_LOG_BLOCK || block === DARK_OAK_LOG_BLOCK || block === BAMBOO_BLOCK;
  const extraHeightCache = new Map<string, number>();
  const readHeight = (x: number, z: number): number => {
    const lx = x - startX, lz = z - startZ;
    if (lx >= 0 && lx < size && lz >= 0 && lz < size) return heights[lx * size + lz];
    if (lx >= -1 && lx <= size && lz >= -1 && lz <= size) return extendedHeights[extendedIndex(lx, lz)];
    const key = `${x},${z}`;
    const cached = extraHeightCache.get(key);
    if (cached !== undefined) return cached;
    const sampled = terrainHeight(seed, x, z);
    extraHeightCache.set(key, sampled);
    return sampled;
  };
  const readWaterLevel = (x: number, z: number, h: number): number => {
    const lx = x - startX, lz = z - startZ;
    return lx >= 0 && lx < size && lz >= 0 && lz < size ? waterLevels[lx * size + lz] : terrainWaterLevel(seed, x, z, h);
  };
  const placePropBlock = (x: number, y: number, z: number, block: number, allowDecoration = true): void => {
    const lx = x - startX, lz = z - startZ;
    if (lx < 0 || lx >= size || lz < 0 || lz >= size || y < 1 || y >= TERRAIN_WORLD_HEIGHT - 1) return;
    const index = localIndex(lx, y, lz);
    if (blocks[index] === AIR_BLOCK || (allowDecoration && isReplaceableDecoration(blocks[index]))) blocks[index] = block;
  };

  // Reeds soften river and pond edges. They grow on dry ground adjacent to water, never inside
  // the water volume; absolute-coordinate hashes keep the stalks consistent across chunk seams.
  for (let x = startX; x < startX + size; x++) {
    for (let z = startZ; z < startZ + size; z++) {
      const lx = x - startX, lz = z - startZ;
      const h = heights[lx * size + lz];
      const biome = biomes[lx * size + lz];
      if (biome !== 'swamp' && biome !== 'tropical_forest' && biome !== 'beach' && biome !== 'meadow') continue;
      if (waterLevels[lx * size + lz] > h + 1) continue;
      let shoreline = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, nz = z + dz;
        const nh = readHeight(nx, nz);
        const nw = readWaterLevel(nx, nz, nh);
        if (nw > nh + 1 && nw - nh <= 5) { shoreline = true; break; }
      }
      if (!shoreline) continue;
      const chance = biome === 'swamp' ? 0.22 : biome === 'tropical_forest' ? 0.10 : biome === 'beach' ? 0.035 : 0.045;
      if (hash01(seed, x, 0, z, 971) >= chance) continue;
      const stalkHeight = 1 + Math.floor(hash01(seed, x, 0, z, 972) * 3);
      for (let dy = 1; dy <= stalkHeight; dy++) placePropBlock(x, h + dy, z, BAMBOO_BLOCK, true);
    }
    yield;
  }

  // Candidate centers extend beyond the chunk edges so a boulder/shrub clipped into this
  // chunk matches the same world-space prop generated by its neighbour.
  for (let x = startX - 2; x < startX + size + 2; x++) {
    for (let z = startZ - 2; z < startZ + size + 2; z++) {
      const rockGate = hash01(seed, x, 0, z, 941) < 0.235;
      const shrubGate = hash01(seed, x, 0, z, 942) < 0.205;
      if (!rockGate && !shrubGate) continue;
      if (Math.sqrt(x * x + z * z) < 12) continue;
      const h = readHeight(x, z);
      const biome = terrainBiome(seed, x, z, h);
      if (readWaterLevel(x, z, h) > h + 1) continue;
      const lx = x - startX, lz = z - startZ;
      const column = lx >= 0 && lx < size && lz >= 0 && lz < size ? lx * size + lz : -1;
      const slope = column >= 0 ? slopes[column] : Math.max(
        Math.abs(h - readHeight(x - 1, z)), Math.abs(h - readHeight(x + 1, z)),
        Math.abs(h - readHeight(x, z - 1)), Math.abs(h - readHeight(x, z + 1)),
      );
      const moisture = column >= 0 ? moistures[column] : sampleClimate(seed, x, z, h - TERRAIN_VERTICAL_OFFSET, noise2D, valueNoise2D).moisture;
      const prop = sampleVoxelProps(seed, x, z, biome, slope, moisture, hash01);

      if (rockGate && prop.rock) {
        const radius = prop.rockRadius;
        const rockType = biome === 'volcanic' ? BASALT_BLOCK : biome === 'alpine' || biome === 'glacier' ? TUFF_BLOCK : hash01(seed, x, 0, z, 949) < 0.30 ? GRANITE_BLOCK : STONE_BLOCK;
        for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++) {
          const distance = dx * dx + dz * dz;
          if (distance > radius * radius) continue;
          const tx = x + dx, tz = z + dz;
          const lx = tx - startX, lz = tz - startZ;
          if (lx < 0 || lx >= size || lz < 0 || lz >= size) continue;
          const targetH = readHeight(tx, tz);
          if (Math.abs(targetH - h) > 1 || readWaterLevel(tx, tz, targetH) > targetH + 1) continue;
          const baseBlock = distance === radius * radius && radius === 2 ? TUFF_BLOCK : rockType;
          placePropBlock(tx, targetH + 1, tz, baseBlock, true);
          if (radius === 2 && distance <= 1 && hash01(seed, tx, 0, tz, 950) < 0.72) {
            placePropBlock(tx, targetH + 2, tz, rockType, true);
          }
        }
      }

      if (shrubGate && prop.shrub) {
        const leaves = biome === 'redwood_forest' ? REDWOOD_LEAVES_BLOCK : biome === 'birch_forest' ? BIRCH_LEAVES_BLOCK :
          biome === 'taiga' || biome === 'glacier' ? PINE_LEAVES_BLOCK : biome === 'swamp' ? MANGROVE_LEAVES_BLOCK :
          biome === 'savanna' ? ACACIA_LEAVES_BLOCK : biome === 'cherry_grove' ? CHERRY_LEAVES_BLOCK : LEAVES_BLOCK;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > 2) continue;
          const tx = x + dx, tz = z + dz;
          const lx = tx - startX, lz = tz - startZ;
          if (lx < 0 || lx >= size || lz < 0 || lz >= size) continue;
          const targetH = readHeight(tx, tz);
          if (Math.abs(targetH - h) > 1 || readWaterLevel(tx, tz, targetH) > targetH + 1) continue;
          placePropBlock(tx, targetH + 1, tz, leaves, true);
          if (prop.shrubHeight === 2 && dx === 0 && dz === 0) placePropBlock(tx, targetH + 2, tz, leaves, true);
        }
      }
    }
    yield;
  }

  // Rare, partly collapsed 5x5 ruins are a voxel equivalent of the Voxolith building
  // generator. Their footprint stays inside one chunk; deterministic flatness checks stop
  // walls from floating over hills or crossing a river/biome boundary.
  const ruinCell = sampleVoxelProps(seed, startX + 4, startZ + 4, 'plains', 0, 0, hash01).ruinCell;
  if (ruinCell && Math.sqrt((startX + 4) ** 2 + (startZ + 4) ** 2) > 24) {
    const ruinX = startX + 1 + Math.floor(hash01(seed, cx, 0, cz, 947) * 3);
    const ruinZ = startZ + 1 + Math.floor(hash01(seed, cx, 0, cz, 948) * 3);
    let minY = TERRAIN_WORLD_HEIGHT, maxY = 0, validRuin = true;
    for (let dx = -2; dx <= 2 && validRuin; dx++) for (let dz = -2; dz <= 2; dz++) {
      const tx = ruinX + dx, tz = ruinZ + dz;
      const targetH = readHeight(tx, tz);
      minY = Math.min(minY, targetH); maxY = Math.max(maxY, targetH);
      if (maxY - minY > 2 || !RUIN_BIOMES.has(terrainBiome(seed, tx, tz, targetH)) || readWaterLevel(tx, tz, targetH) > targetH + 1) { validRuin = false; break; }
      const lx = tx - startX, lz = tz - startZ;
      for (let dy = 1; dy <= 3; dy++) {
        const above = blocks[localIndex(lx, targetH + dy, lz)];
        if (isLog(above) || above !== AIR_BLOCK && !isReplaceableDecoration(above)) { validRuin = false; break; }
      }
      if (!validRuin) break;
    }
    if (validRuin) {
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const tx = ruinX + dx, tz = ruinZ + dz;
        const lx = tx - startX, lz = tz - startZ;
        const targetH = readHeight(tx, tz);
        for (let dy = 1; dy <= 3; dy++) {
          const perimeter = Math.abs(dx) === 2 || Math.abs(dz) === 2;
          if (!perimeter) continue;
          const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
          const wallHeight = corner ? 2 + Math.floor(hash01(seed, tx, 0, tz, 951) * 2) : 1 + Math.floor(hash01(seed, tx, 0, tz, 952) * 3);
          if (dy > wallHeight || hash01(seed, tx, dy, tz, 953) < (corner ? 0.05 : 0.24)) continue;
          const wallRoll = hash01(seed, tx, dy, tz, 954);
          const block = corner && dy === wallHeight ? CHISELED_STONE_BLOCK : wallRoll < 0.11 ? CRACKED_STONE_BRICKS_BLOCK : wallRoll < 0.23 ? MOSSY_BRICKS_BLOCK : wallRoll < 0.46 ? MOSSY_STONE_BLOCK : COBBLESTONE_BLOCK;
          placePropBlock(tx, targetH + dy, tz, block, true);
        }
        if (Math.abs(dx) < 2 && Math.abs(dz) < 2 && hash01(seed, tx, 0, tz, 955) < 0.23) {
          const floorRoll = hash01(seed, tx, 0, tz, 956);
          const floor = floorRoll < 0.12 ? CRACKED_STONE_BRICKS_BLOCK : floorRoll < 0.34 ? MOSSY_BRICKS_BLOCK : floorRoll < 0.62 ? MOSSY_STONE_BLOCK : COBBLESTONE_BLOCK;
          placePropBlock(tx, targetH + 1, tz, floor, true);
        }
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
