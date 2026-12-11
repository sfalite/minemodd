/**
 * Moddcraft: a small deterministic, multiplayer voxel-survival sandbox.
 * World rules live here; the client only draws the state and sends typed input.
 */
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defineSim } from '@moddio/sim';
import { addComponent, addEntity, createWorld, query, removeEntity } from 'bitecs';
import { chooseBiomeCreature } from './worldgen-voxolith-props.js';
import { bodyFingerprint, rapier } from '@moddio/sim/rapier';
import { generateTerrainChunk, terrainChunkIndex, terrainChunkKey, terrainHeight, TERRAIN_CHUNK_SIZE, TERRAIN_WORLD_HEIGHT, TERRAIN_VERTICAL_OFFSET, SHORT_GRASS_BLOCK, TALL_GRASS_BLOCK, WATER_BLOCK, FLOWING_WATER_75_BLOCK, FLOWING_WATER_50_BLOCK, FLOWING_WATER_25_BLOCK, CLAY_BLOCK, MUD_BLOCK, ICE_BLOCK, BASALT_BLOCK, MOSS_BLOCK, RED_SAND_BLOCK, PACKED_DIRT_BLOCK, AMETHYST_ORE_BLOCK, CLAY_BALL_ITEM, AMETHYST_SHARD_ITEM, SWEET_BERRIES_ITEM, CACTUS_FRUIT_ITEM, BIRCH_LOG_BLOCK, BIRCH_LEAVES_BLOCK, PINE_LOG_BLOCK, PINE_LEAVES_BLOCK, LIMESTONE_BLOCK, MARBLE_BLOCK, GLOWSTONE_BLOCK, AMBER_ORE_BLOCK, AMBER_ITEM, GLOW_BERRIES_ITEM, BLUE_ORCHID_BLOCK, PINE_CONE_ITEM, BROWN_MUSHROOM_BLOCK, RED_MUSHROOM_BLOCK, FERN_BLOCK, COPPER_INGOT_ITEM, SULFUR_CRYSTAL_ITEM, LAVA_BLOCK, MAGMA_BLOCK, MANGROVE_LOG_BLOCK, MANGROVE_LEAVES_BLOCK, ACACIA_LOG_BLOCK, ACACIA_LEAVES_BLOCK, CHERRY_LOG_BLOCK, CHERRY_LEAVES_BLOCK, BAMBOO_BLOCK, CRYSTAL_ORE_BLOCK, RAW_RABBIT_ITEM, RABBIT_HIDE_ITEM, BIRCH_PLANKS_ITEM, PINE_PLANKS_ITEM, MANGROVE_PLANKS_ITEM, ACACIA_PLANKS_ITEM, CHERRY_PLANKS_ITEM, BAMBOO_PLANKS_ITEM, FOX_PELT_ITEM, CRYSTAL_ITEM, FROST_BERRY_ITEM, LAVA_GEM_ITEM, MOSSY_MARBLE_BLOCK, DRIED_MUD_BLOCK, TUFF_BLOCK, TUFF_BRICKS_BLOCK, REDWOOD_LOG_BLOCK, REDWOOD_PLANKS_ITEM, DRIPSTONE_BLOCK, POINTED_DRIPSTONE_BLOCK, MANGROVE_ROOTS_BLOCK, GLOW_LICHEN_BLOCK, SCULK_BLOCK, SCULK_SENSOR_BLOCK, SUSPICIOUS_SAND_BLOCK, CHISELED_STONE_BLOCK, COPPER_GRATE_BLOCK, BEETROOT_ITEM, BEETROOT_SEEDS_ITEM, AMETHYST_CLUSTER_BLOCK, DEER_ANTLER_ITEM, WOLF_PELT_ITEM, REDWOOD_LEAVES_BLOCK, WHITE_DAISY_BLOCK, PURPLE_WILDFLOWER_BLOCK, GLOWCAP_BLOCK, MOSSY_BRICKS_BLOCK, CRACKED_STONE_BRICKS_BLOCK, QUARTZ_BLOCK, COPPER_BLOCK, BLUE_ICE_BLOCK, IRON_PICKAXE_ITEM, GOAT_HORN_ITEM, FROG_SLIME_ITEM, TURTLE_SHELL_ITEM, DUCK_FEATHER_ITEM, REED_SEEDS_ITEM, CALCITE_BLOCK, DEEPSLATE_BLOCK, DEEPSLATE_BRICKS_BLOCK, MOSSY_COBBLESTONE_BLOCK, SMOOTH_SANDSTONE_BLOCK, TERRACOTTA_BLOCK, PRISMARINE_BLOCK, SEA_LANTERN_BLOCK, PACKED_ICE_BLOCK, DARK_OAK_LOG_BLOCK, DARK_OAK_LEAVES_BLOCK, DARK_OAK_PLANKS_ITEM, SALT_ORE_BLOCK, SALT_CRYSTAL_ITEM, TIN_ORE_BLOCK, RAW_TIN_ITEM, TIN_INGOT_ITEM, TIN_BLOCK_BLOCK, MARBLE_BRICKS_BLOCK, POLISHED_BASALT_BLOCK, ROSE_QUARTZ_ORE_BLOCK, ROSE_QUARTZ_ITEM, BEEHIVE_BLOCK, HONEYCOMB_ITEM, HONEY_BOTTLE_ITEM, WOLF_FANG_ITEM, DOG_TREAT_ITEM, BEAR_HIDE_ITEM, OWL_FEATHER_ITEM, BLUEBERRY_ITEM, BLUEBERRY_BUSH_BLOCK, MOSSY_OAK_PLANKS_BLOCK, SLATE_TILES_BLOCK, SNOW_PINE_LEAVES_BLOCK, ICE_BRICKS_BLOCK, PACKED_SNOW_BLOCK, COPPER_LANTERN_BLOCK, FROZEN_DIRT_BLOCK, COPPER_PICKAXE_ITEM, COPPER_AXE_ITEM, FISHING_ROD_ITEM, BERRY_SYRUP_ITEM, PENGUIN_FEATHER_ITEM, SNOWBALL_ITEM, SNOW_BRICKS_BLOCK, SNOW_SHOVEL_ITEM, SEAL_PELT_ITEM, REINDEER_ANTLER_ITEM, terrainBiome, terrainWaterLevel, isLavaBlockType, isWaterBlockType, type TerrainModifications } from './worldgen.js';

const WORLD_H = TERRAIN_WORLD_HEIGHT;
const CHUNK_SIZE = TERRAIN_CHUNK_SIZE;
const SPAWN_GROUND_Y = TERRAIN_VERTICAL_OFFSET + 10;
const SPAWN_FEET_Y = SPAWN_GROUND_Y + 1;
const TICK_RATE = 20;
const DAY_TICKS = TICK_RATE * 60 * 20; // 20-minute day at the actual room tick rate
const WALK_SPEED = 4.25;
const SPRINT_SPEED = 5.9;
const CROUCH_SPEED = 2.1;
const CROUCH_HEIGHT = 1.5;
const STANDING_EYE_HEIGHT = 1.62;
const CROUCH_EYE_HEIGHT = 1.22;
const PLAYER_ATTACK_COOLDOWN_TICKS = Math.round(TICK_RATE * 0.6);
const JUMP_SPEED = 9.2;
const TERRAIN_GROUPS = 0x00010004; // terrain collides with dropped items; player motion uses voxel queries
const DROP_GROUPS = 0x00040005; // drops collide with terrain and other drops
const PLAYER_HEIGHT = 1.8;
const PLAYER_RADIUS = 0.27;
const PLAYER_HALF_HEIGHT = PLAYER_HEIGHT / 2;
const REACH = 5.5;
const MAX_STACK = 64;

// Block/item IDs are shared with client/items.ts.
const AIR = 0;
const GRASS = 1;
const DIRT = 2;
const STONE = 3;
const LOG = 4;
const LEAVES = 5;
const SAND = 6;
const COAL_ORE = 7;
const SNOW = 8;
const PLANKS = 9;
const CRAFTING_TABLE = 10;
const STONE_BRICKS = 11;
const COAL = 12;
const STICKS = 13;
const WOODEN_PICKAXE = 14;
const STONE_PICKAXE = 15;
const APPLE = 16;
const BEDROCK = 17;
const CACTUS = 18;
const YELLOW_FLOWER = 19;
const RED_FLOWER = 20;
const WOOL = 21;
const RAW_PORK = 22;
const RAW_BEEF = 23;
const LEATHER = 24;
const RAW_CHICKEN = 25;
const FEATHER = 26;
const SEEDS = 27;
const RAW_MUTTON = 28;
const SHORT_GRASS = SHORT_GRASS_BLOCK;
const TALL_GRASS = TALL_GRASS_BLOCK;
const WATER = WATER_BLOCK;
const SANDSTONE = 40;
const COBBLESTONE = 41;
const BRICK_BLOCK = 42;
const IRON_ORE = 43;
const GOLD_ORE = 44;
const TORCH = 45;
const MOSSY_STONE = 46;
const FURNACE = 47;
const RAW_IRON = 48;
const RAW_GOLD = 49;
const GRANITE = 50;
const OBSIDIAN = 51;
const DIAMOND_ORE = 52;
const COPPER_ORE = 53;
const DIAMOND = 54;
const RAW_COPPER = 55;
const CLAY = CLAY_BLOCK;
const MUD = MUD_BLOCK;
const ICE = ICE_BLOCK;
const BASALT = BASALT_BLOCK;
const MOSS = MOSS_BLOCK;
const RED_SAND = RED_SAND_BLOCK;
const PACKED_DIRT = PACKED_DIRT_BLOCK;
const AMETHYST_ORE = AMETHYST_ORE_BLOCK;
const CLAY_BALL = CLAY_BALL_ITEM;
const AMETHYST_SHARD = AMETHYST_SHARD_ITEM;
const SWEET_BERRIES = SWEET_BERRIES_ITEM;
const CACTUS_FRUIT = CACTUS_FRUIT_ITEM;
const BIRCH_LOG = BIRCH_LOG_BLOCK;
const BIRCH_LEAVES = BIRCH_LEAVES_BLOCK;
const PINE_LOG = PINE_LOG_BLOCK;
const PINE_LEAVES = PINE_LEAVES_BLOCK;
const FLOWING_WATER_75 = FLOWING_WATER_75_BLOCK;
const FLOWING_WATER_50 = FLOWING_WATER_50_BLOCK;
const FLOWING_WATER_25 = FLOWING_WATER_25_BLOCK;
const LIMESTONE = LIMESTONE_BLOCK;
const MARBLE = MARBLE_BLOCK;
const GLOWSTONE = GLOWSTONE_BLOCK;
const AMBER_ORE = AMBER_ORE_BLOCK;
const AMBER = AMBER_ITEM;
const GLOW_BERRIES = GLOW_BERRIES_ITEM;
const BLUE_ORCHID = BLUE_ORCHID_BLOCK;
const PINE_CONE = PINE_CONE_ITEM;
const BROWN_MUSHROOM = BROWN_MUSHROOM_BLOCK;
const RED_MUSHROOM = RED_MUSHROOM_BLOCK;
const FERN = FERN_BLOCK;
const COPPER_INGOT = COPPER_INGOT_ITEM;
const SULFUR_CRYSTAL = SULFUR_CRYSTAL_ITEM;
const LAVA = LAVA_BLOCK, MAGMA = MAGMA_BLOCK;
const MANGROVE_LOG = MANGROVE_LOG_BLOCK, MANGROVE_LEAVES = MANGROVE_LEAVES_BLOCK;
const ACACIA_LOG = ACACIA_LOG_BLOCK, ACACIA_LEAVES = ACACIA_LEAVES_BLOCK;
const CHERRY_LOG = CHERRY_LOG_BLOCK, CHERRY_LEAVES = CHERRY_LEAVES_BLOCK;
const BAMBOO = BAMBOO_BLOCK, CRYSTAL_ORE = CRYSTAL_ORE_BLOCK;
const RAW_RABBIT = RAW_RABBIT_ITEM, RABBIT_HIDE = RABBIT_HIDE_ITEM;
const BIRCH_PLANKS = BIRCH_PLANKS_ITEM, PINE_PLANKS = PINE_PLANKS_ITEM, MANGROVE_PLANKS = MANGROVE_PLANKS_ITEM;
const ACACIA_PLANKS = ACACIA_PLANKS_ITEM, CHERRY_PLANKS = CHERRY_PLANKS_ITEM, BAMBOO_PLANKS = BAMBOO_PLANKS_ITEM;
const FOX_PELT = FOX_PELT_ITEM, CRYSTAL = CRYSTAL_ITEM, FROST_BERRY = FROST_BERRY_ITEM, LAVA_GEM = LAVA_GEM_ITEM;
const MOSSY_MARBLE = MOSSY_MARBLE_BLOCK, DRIED_MUD = DRIED_MUD_BLOCK;
const TUFF = TUFF_BLOCK, TUFF_BRICKS = TUFF_BRICKS_BLOCK, REDWOOD_LOG = REDWOOD_LOG_BLOCK, REDWOOD_PLANKS = REDWOOD_PLANKS_ITEM;
const DRIPSTONE = DRIPSTONE_BLOCK, POINTED_DRIPSTONE = POINTED_DRIPSTONE_BLOCK, MANGROVE_ROOTS = MANGROVE_ROOTS_BLOCK;
const GLOW_LICHEN = GLOW_LICHEN_BLOCK, SCULK = SCULK_BLOCK, SCULK_SENSOR = SCULK_SENSOR_BLOCK;
const SUSPICIOUS_SAND = SUSPICIOUS_SAND_BLOCK, CHISELED_STONE = CHISELED_STONE_BLOCK, COPPER_GRATE = COPPER_GRATE_BLOCK;
const BEETROOT = BEETROOT_ITEM, BEETROOT_SEEDS = BEETROOT_SEEDS_ITEM, AMETHYST_CLUSTER = AMETHYST_CLUSTER_BLOCK;
const DEER_ANTLER = DEER_ANTLER_ITEM, WOLF_PELT = WOLF_PELT_ITEM, REDWOOD_LEAVES = REDWOOD_LEAVES_BLOCK;
const WHITE_DAISY = WHITE_DAISY_BLOCK, PURPLE_WILDFLOWER = PURPLE_WILDFLOWER_BLOCK, GLOWCAP = GLOWCAP_BLOCK;
const MOSSY_BRICKS = MOSSY_BRICKS_BLOCK, CRACKED_STONE_BRICKS = CRACKED_STONE_BRICKS_BLOCK;
const QUARTZ = QUARTZ_BLOCK, COPPER_BLOCK_TYPE = COPPER_BLOCK, BLUE_ICE = BLUE_ICE_BLOCK;
const IRON_PICKAXE = IRON_PICKAXE_ITEM, GOAT_HORN = GOAT_HORN_ITEM, FROG_SLIME = FROG_SLIME_ITEM;
const TURTLE_SHELL = TURTLE_SHELL_ITEM, DUCK_FEATHER = DUCK_FEATHER_ITEM, REED_SEEDS = REED_SEEDS_ITEM;
const CALCITE = CALCITE_BLOCK, DEEPSLATE = DEEPSLATE_BLOCK, DEEPSLATE_BRICKS = DEEPSLATE_BRICKS_BLOCK;
const MOSSY_COBBLESTONE = MOSSY_COBBLESTONE_BLOCK, SMOOTH_SANDSTONE = SMOOTH_SANDSTONE_BLOCK, TERRACOTTA = TERRACOTTA_BLOCK;
const PRISMARINE = PRISMARINE_BLOCK, SEA_LANTERN = SEA_LANTERN_BLOCK, PACKED_ICE = PACKED_ICE_BLOCK;
const DARK_OAK_LOG = DARK_OAK_LOG_BLOCK, DARK_OAK_LEAVES = DARK_OAK_LEAVES_BLOCK, DARK_OAK_PLANKS = DARK_OAK_PLANKS_ITEM;
const SALT_ORE = SALT_ORE_BLOCK, SALT_CRYSTAL = SALT_CRYSTAL_ITEM, TIN_ORE = TIN_ORE_BLOCK;
const RAW_TIN = RAW_TIN_ITEM, TIN_INGOT = TIN_INGOT_ITEM, TIN_BLOCK = TIN_BLOCK_BLOCK;
const MARBLE_BRICKS = MARBLE_BRICKS_BLOCK, POLISHED_BASALT = POLISHED_BASALT_BLOCK, ROSE_QUARTZ_ORE = ROSE_QUARTZ_ORE_BLOCK;
const ROSE_QUARTZ = ROSE_QUARTZ_ITEM, BEEHIVE = BEEHIVE_BLOCK, HONEYCOMB = HONEYCOMB_ITEM;
const HONEY_BOTTLE = HONEY_BOTTLE_ITEM, WOLF_FANG = WOLF_FANG_ITEM, DOG_TREAT = DOG_TREAT_ITEM;
const SNOW_PINE_LEAVES = SNOW_PINE_LEAVES_BLOCK, ICE_BRICKS = ICE_BRICKS_BLOCK, PACKED_SNOW = PACKED_SNOW_BLOCK;
const COPPER_LANTERN = COPPER_LANTERN_BLOCK, FROZEN_DIRT = FROZEN_DIRT_BLOCK;
const COPPER_PICKAXE = COPPER_PICKAXE_ITEM, COPPER_AXE = COPPER_AXE_ITEM, FISHING_ROD = FISHING_ROD_ITEM;
const BERRY_SYRUP = BERRY_SYRUP_ITEM, PENGUIN_FEATHER = PENGUIN_FEATHER_ITEM, SNOWBALL = SNOWBALL_ITEM;
const SNOW_BRICKS = SNOW_BRICKS_BLOCK, SNOW_SHOVEL = SNOW_SHOVEL_ITEM;
const SEAL_PELT = SEAL_PELT_ITEM, REINDEER_ANTLER = REINDEER_ANTLER_ITEM;

type Player = {
  name: string;
  dead: boolean;
  respawnRequested: boolean;
  lastRespawnAction: number;
  respawnSeen: boolean;
  lastDropAction: number;
  dropRequested: boolean;
  dropWholeStack: boolean;
  x: number;
  y: number;
  z: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  move: [number, number];
  sprinting: boolean;
  crouching: boolean;
  lastInputTick: number;
  jumpHeld: boolean;
  jumpRequested: boolean;
  jumpSerial: number;
  fallThroughWater: boolean;
  jumpBuffer: number;
  coyoteTicks: number;
  mine: boolean;
  place: boolean;
  // Rising-edge latch: one physical right-click may place at most one block.
  placePressed: boolean;
  lastPlaceAction: number;
  craft: number;
  craftingTableOpen: boolean;
  lastInteractAction: number;
  lastCloseCraftAction: number;
  craftSlots: number[];
  craftCounts: number[];
  lastInventoryAction: number;
  inventoryFrom: number;
  inventoryTo: number;
  selected: number;
  slots: number[];
  counts: number[];
  health: number;
  hunger: number;
  thirst: number;
  thirstTimer: number;
  dehydrationTimer: number;
  lastDrinkAction: number;
  drinkRequested: boolean;
  air: number;
  drownTicks: number;
  xp: number;
  attackCooldown: number;
  hurtTicks: number;
  knockbackX: number;
  knockbackZ: number;
  hungerTimer: number;
  starvationTimer: number;
  regenTimer: number;
  grounded: boolean;
  fallTop: number;
  actionCooldown: number;
  hurtCooldown: number;
  notice: string;
  noticeUntil: number;
  body: number;
  mineX: number;
  mineY: number;
  mineZ: number;
  mineBlock: number;
  mineProgress: number;
};

function playerHeight(player: Pick<Player, 'crouching'>): number { return player.crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT; }
function playerEyeHeight(player: Pick<Player, 'crouching'>): number { return player.crouching ? CROUCH_EYE_HEIGHT : STANDING_EYE_HEIGHT; }

type DroppedItem = { id: number; item: number; count: number; body: number; x: number; y: number; z: number; age: number };
type BlockBreakEvent = { id: number; x: number; y: number; z: number; block: number; time: number };
type FallingSand = { x: number; y: number; z: number; progress: number; block: number; displacedWater?: number };
type FlowingWater = { x: number; y: number; z: number; distance: number; level: number; falling?: boolean };
type AnimalKind = 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' | 'goat' | 'frog' | 'duck' | 'turtle' | 'bear' | 'owl' | 'penguin' | 'seal' | 'reindeer';
type Animal = { id: number; kind: AnimalKind; x: number; y: number; z: number; yaw: number; direction: number; dirX: number; dirZ: number; hp: number; hurtTicks: number; knockbackX: number; knockbackZ: number; nextWanderAt: number; speed: number; targetPlayerId?: string; angerUntil?: number; biteCooldown?: number };
type AnimalDeathEvent = { eventId: number; animalId: number; kind: AnimalKind; x: number; y: number; z: number; yaw: number; time: number };
type CriticalHitEvent = { eventId: number; x: number; y: number; z: number; time: number };
type TerrainWorld = {
  seed: number;
  // Sparse player edits persist even after distant chunks are unloaded.
  modified: TerrainModifications;
  // Versions are stored only for edited chunks and their mesh-neighbours.
  versions: Record<string, number>;
};

// Immutable memoization for base terrain only. A cache entry is a pure function of
// world seed + chunk coordinates; gameplay edits are NOT written into this cache.
// This avoids a rollback hazard where a mutable WeakMap cache could retain a block
// edit from a future predicted frame after the authoritative state has been restored.
// The bounded cache affects performance only, never the simulation result.
const BASE_TERRAIN_CACHE_LIMIT = 384;
const baseTerrainChunkCache = new Map<string, Uint8Array>();

function getBaseTerrainChunk(seed: number, cx: number, cz: number): Uint8Array {
  const key = `${seed}:${terrainChunkKey(cx, cz)}`;
  const cached = baseTerrainChunkCache.get(key);
  if (cached) {
    // Refresh LRU order without changing the immutable bytes.
    baseTerrainChunkCache.delete(key);
    baseTerrainChunkCache.set(key, cached);
    return cached;
  }
  const generated = generateTerrainChunk(seed, cx, cz);
  baseTerrainChunkCache.set(key, generated);
  while (baseTerrainChunkCache.size > BASE_TERRAIN_CACHE_LIMIT) {
    const oldestKey = baseTerrainChunkCache.keys().next().value;
    if (oldestKey === undefined) break;
    baseTerrainChunkCache.delete(oldestKey);
  }
  return generated;
}
type ModdcraftState = {
  blocks: TerrainWorld;
  players: Record<string, Player>;
  drops: DroppedItem[];
  animals: Animal[];
  // Short-lived, serializable kill events let every client animate the same animal death.
  animalDeathEvents: AnimalDeathEvent[];
  nextAnimalDeathEventId: number;
  criticalHitEvents: CriticalHitEvent[];
  nextCriticalHitEventId: number;
  fallingSand: FallingSand[];
  flowingWater: FlowingWater[];
  breakEvents: BlockBreakEvent[];
  nextBreakEventId: number;
  nextAnimalId: number;
  physicsChunkHandles: Record<string, number>;
  physicsChunkVersions: Record<string, number>;
  nextDropId: number;
  time: number;
};
type RapierWorld = InstanceType<typeof RAPIER.World>;

// bitECS phase 1: maintain a data-oriented index for player position, velocity,
// input and vitals, while preserving the existing authoritative Player records.
// Each simulation gets its own component objects and world; ECS internals live in
// a WeakMap rather than ModdcraftState, so no non-serializable data enters snapshots.
// If rollback creates a new state object, the registry is rebuilt from Player records.
type PlayerEcsComponents = {
  player: { active: number[] };
  position: { x: number[]; y: number[]; z: number[] };
  velocity: { x: number[]; y: number[]; z: number[] };
  input: {
    moveX: number[];
    moveY: number[];
    yaw: number[];
    pitch: number[];
    jumpHeld: number[];
    jumpRequested: number[];
    mine: number[];
    place: number[];
  };
  vitals: { health: number[]; hunger: number[] };
};

type PlayerEcs = {
  world: ReturnType<typeof createWorld>;
  components: PlayerEcsComponents;
  entityByPlayerId: Map<string, number>;
  playerIdByEntity: Map<number, string>;
};
const playerEcsByState = new WeakMap<ModdcraftState, PlayerEcs>();

function createPlayerEcs(): PlayerEcs {
  return {
    world: createWorld(),
    components: {
      player: { active: [] },
      position: { x: [], y: [], z: [] },
      velocity: { x: [], y: [], z: [] },
      input: {
        moveX: [], moveY: [], yaw: [], pitch: [], jumpHeld: [], jumpRequested: [], mine: [], place: [],
      },
      vitals: { health: [], hunger: [] },
    },
    entityByPlayerId: new Map<string, number>(),
    playerIdByEntity: new Map<number, string>(),
  };
}

function writePlayerToEcs(ecs: PlayerEcs, playerId: string, p: Player): number {
  let eid = ecs.entityByPlayerId.get(playerId);
  if (eid === undefined) {
    eid = addEntity(ecs.world);
    addComponent(ecs.world, eid, ecs.components.player);
    addComponent(ecs.world, eid, ecs.components.position);
    addComponent(ecs.world, eid, ecs.components.velocity);
    addComponent(ecs.world, eid, ecs.components.input);
    addComponent(ecs.world, eid, ecs.components.vitals);
    ecs.entityByPlayerId.set(playerId, eid);
    ecs.playerIdByEntity.set(eid, playerId);
  }
  const { player, position, velocity, input, vitals } = ecs.components;
  player.active[eid] = 1;
  position.x[eid] = p.x;
  position.y[eid] = p.y;
  position.z[eid] = p.z;
  velocity.x[eid] = p.vx;
  velocity.y[eid] = p.vy;
  velocity.z[eid] = p.vz;
  input.moveX[eid] = p.move[0];
  input.moveY[eid] = p.move[1];
  input.yaw[eid] = p.yaw;
  input.pitch[eid] = p.pitch;
  input.jumpHeld[eid] = p.jumpHeld ? 1 : 0;
  input.jumpRequested[eid] = p.jumpRequested ? 1 : 0;
  input.mine[eid] = p.mine ? 1 : 0;
  input.place[eid] = p.place ? 1 : 0;
  vitals.health[eid] = p.health;
  vitals.hunger[eid] = p.hunger;
  return eid;
}

function synchronizePlayerEcs(state: ModdcraftState): PlayerEcs {
  let ecs = playerEcsByState.get(state);
  if (!ecs) {
    ecs = createPlayerEcs();
    playerEcsByState.set(state, ecs);
  }
  const playerIds = Object.keys(state.players).sort();
  const liveIds = new Set(playerIds);
  for (const [playerId, eid] of ecs.entityByPlayerId) {
    if (!liveIds.has(playerId)) {
      removeEntity(ecs.world, eid);
      ecs.entityByPlayerId.delete(playerId);
      ecs.playerIdByEntity.delete(eid);
    }
  }
  for (const playerId of playerIds) {
    const p = state.players[playerId];
    if (p) writePlayerToEcs(ecs, playerId, p);
  }
  return ecs;
}

function queryOrderedPlayerIds(state: ModdcraftState, ecs: PlayerEcs): string[] {
  const playerIds: string[] = [];
  const { player, position, velocity, input, vitals } = ecs.components;
  for (const eid of query(ecs.world, [player, position, velocity, input, vitals])) {
    const playerId = ecs.playerIdByEntity.get(eid);
    if (playerId && state.players[playerId]) playerIds.push(playerId);
  }
  // Preserve the prior deterministic order used by multiplayer interactions.
  playerIds.sort();
  return playerIds;
}

// bitECS phase 2: dropped items are entities too. Rapier remains responsible for
// their rigid-body physics; ECS owns the item metadata and per-tick lifecycle data.
// The plain state.drops array is only the serializable/render snapshot, while this
// registry is rebuilt from that snapshot if modd.io replaces the state object.
type DropEcsComponents = {
  drop: { active: number[] };
  data: {
    id: number[];
    item: number[];
    body: number[];
    x: number[];
    y: number[];
    z: number[];
    age: number[];
    count: number[];
  };
};
type DropEcs = {
  world: ReturnType<typeof createWorld>;
  components: DropEcsComponents;
  entityByDropId: Map<number, number>;
  dropIdByEntity: Map<number, number>;
};
const dropEcsByState = new WeakMap<ModdcraftState, DropEcs>();

function createDropEcs(): DropEcs {
  return {
    world: createWorld(),
    components: {
      drop: { active: [] },
      data: { id: [], item: [], count: [], body: [], x: [], y: [], z: [], age: [] },
    },
    entityByDropId: new Map<number, number>(),
    dropIdByEntity: new Map<number, number>(),
  };
}

function writeDropToEcs(ecs: DropEcs, drop: DroppedItem): number {
  let eid = ecs.entityByDropId.get(drop.id);
  if (eid === undefined) {
    eid = addEntity(ecs.world);
    addComponent(ecs.world, eid, ecs.components.drop);
    addComponent(ecs.world, eid, ecs.components.data);
    ecs.entityByDropId.set(drop.id, eid);
    ecs.dropIdByEntity.set(eid, drop.id);
  }
  const { drop: identity, data } = ecs.components;
  identity.active[eid] = 1;
  data.id[eid] = drop.id;
  data.item[eid] = drop.item;
  data.count[eid] = Math.max(1, Math.floor(drop.count || 1));
  data.body[eid] = drop.body;
  data.x[eid] = drop.x;
  data.y[eid] = drop.y;
  data.z[eid] = drop.z;
  data.age[eid] = drop.age;
  return eid;
}

function ensureDropEcs(state: ModdcraftState): DropEcs {
  let ecs = dropEcsByState.get(state);
  if (!ecs) {
    ecs = createDropEcs();
    dropEcsByState.set(state, ecs);
  }
  // Treat the plain state snapshot as the restore source on every entry. This
  // also handles rollback systems that restore fields on the same state object.
  const liveDropIds = new Set<number>();
  for (const drop of state.drops) liveDropIds.add(drop.id);
  for (const [dropId] of ecs.entityByDropId) {
    if (!liveDropIds.has(dropId)) removeDropFromEcs(ecs, dropId);
  }
  for (const drop of state.drops) writeDropToEcs(ecs, drop);
  return ecs;
}

function removeDropFromEcs(ecs: DropEcs, dropId: number): void {
  const eid = ecs.entityByDropId.get(dropId);
  if (eid === undefined) return;
  removeEntity(ecs.world, eid);
  ecs.entityByDropId.delete(dropId);
  ecs.dropIdByEntity.delete(eid);
}

function snapshotDrop(ecs: DropEcs, eid: number): DroppedItem {
  const data = ecs.components.data;
  return {
    id: data.id[eid],
    item: data.item[eid],
    count: Math.max(1, Math.floor(data.count[eid] || 1)),
    body: data.body[eid],
    x: data.x[eid],
    y: data.y[eid],
    z: data.z[eid],
    age: data.age[eid],
  };
}

type Hit = { x: number; y: number; z: number; placeX: number; placeY: number; placeZ: number; type: number; distance: number };

function indexOf(x: number, y: number, z: number): number {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  return terrainChunkIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE);
}

function inside(_x: number, y: number, _z: number): boolean {
  // X/Z have no world border; only the vertical build height is bounded.
  return y >= 0 && y < WORLD_H;
}

function blockAt(blocks: TerrainWorld, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_H) return AIR;
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const key = terrainChunkKey(cx, cz);
  const index = indexOf(x, y, z);
  // Sparse edits are authoritative. Test against undefined, not truthiness, because
  // AIR (0) is a meaningful edit when a player removes a generated block.
  const edits = blocks.modified[key];
  if (edits && edits[String(index)] !== undefined) return edits[String(index)];
  return getBaseTerrainChunk(blocks.seed, cx, cz)[index] ?? AIR;
}

function isDecorationBlock(type: number): boolean {
  return type === YELLOW_FLOWER || type === RED_FLOWER || type === WHITE_DAISY || type === PURPLE_WILDFLOWER || type === GLOWCAP || type === SHORT_GRASS || type === TALL_GRASS || type === TORCH || type === BLUE_ORCHID || type === BROWN_MUSHROOM || type === RED_MUSHROOM || type === FERN || type === GLOW_LICHEN || type === BAMBOO || type === BLUEBERRY_BUSH_BLOCK || type === SNOW_PINE_LEAVES;
}

function isNonSolidBlock(type: number): boolean {
  return type === AIR || isWaterBlockType(type) || isLavaBlockType(type) || isDecorationBlock(type);
}

function highestBlock(blocks: TerrainWorld, x: number, z: number): number {
  for (let y = WORLD_H - 1; y >= 0; y--) {
    const type = blockAt(blocks, x, y, z);
    if (!isNonSolidBlock(type)) return y;
  }
  return 0;
}

/** Find the same central-clearing spawn style for joins and respawns. The first valid
 * position is returned (not overwritten by later search radii), with solid ground and
 * enough vertical clearance, while avoiding other living players. */
function ensureSpawnPlatform(state: ModdcraftState): void {
  // A maintained 9x9 spawn pad guarantees a stable support surface even if players edited
  // the original terrain; clearance above it is kept empty before join/respawn selection.
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    setWorldBlock(state, x, SPAWN_GROUND_Y, z, STONE_BRICKS, false);
    for (let y = SPAWN_FEET_Y; y <= SPAWN_GROUND_Y + 4; y++) if (blockAt(state.blocks, x, y, z) !== AIR) setWorldBlock(state, x, y, z, AIR, false);
  }
}

function findSpawnPosition(state: ModdcraftState, ignorePlayerId?: string, avoidPosition?: { x: number; z: number }): { x: number; y: number; z: number } {
  ensureSpawnPlatform(state);
  const preferred = [[0,0], [2,0], [-2,0], [0,2], [0,-2], [2,2], [-2,2], [2,-2], [-2,-2], [4,0], [-4,0], [0,4], [0,-4], [4,4], [-4,4], [4,-4], [-4,-4]];
  let bestUnoccupied: { x: number; y: number; z: number; distance: number } | null = null;
  const distanceFromAvoid = (x: number, z: number) => avoidPosition ? Math.hypot(x - avoidPosition.x, z - avoidPosition.z) : Infinity;
  const occupiedAt = (x: number, z: number, threshold = 1.0) => Object.keys(state.players).sort().some((id) => {
    if (id === ignorePlayerId) return false;
    const other = state.players[id];
    return !!other && !other.dead && Math.abs(other.x - x) < threshold && Math.abs(other.z - z) < threshold;
  });
  for (const [dx, dz] of preferred) {
    const x = dx + 0.5, z = dz + 0.5, y = SPAWN_FEET_Y;
    const distance = distanceFromAvoid(x, z);
    if (occupiedAt(x, z) || !canOccupy(state.blocks, x, y, z)) continue;
    if (!bestUnoccupied || distance > bestUnoccupied.distance) bestUnoccupied = { x, y, z, distance };
    // Prefer a clearly different location after death, even if the player died on the spawn pad.
    if (!avoidPosition || distance >= 2.5) return { x, y, z };
  }
  for (let radius = 0; radius <= 8; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const x = dx, z = dz;
        let feetY = -1;
        for (let by = WORLD_H - 2; by >= 1; by--) {
          const support = blockAt(state.blocks, x, by, z);
          if (isNonSolidBlock(support) || support === LEAVES || support === LOG || support === CACTUS || support === BEDROCK || support === BIRCH_LEAVES || support === BIRCH_LOG || support === PINE_LEAVES || support === PINE_LOG) continue;
          const candidateY = by + 1;
          if (!canOccupy(state.blocks, x + 0.5, candidateY, z + 0.5)) continue;
          feetY = candidateY;
          break;
        }
        if (feetY < 0) continue;
        const px = x + 0.5, pz = z + 0.5;
        const distance = distanceFromAvoid(px, pz);
        if (occupiedAt(px, pz, 1.2)) continue;
        if (!bestUnoccupied || distance > bestUnoccupied.distance) bestUnoccupied = { x: px, y: feetY, z: pz, distance };
        if (!avoidPosition || distance >= 2.5) return { x: px, y: feetY, z: pz };
      }
    }
  }
  if (bestUnoccupied) return { x: bestUnoccupied.x, y: bestUnoccupied.y, z: bestUnoccupied.z };
  // If all clear positions are occupied, choose the farthest clear central platform point
  // from the death coordinate as a last resort, rather than returning the corpse position.
  if (avoidPosition) {
    let farthest: { x: number; y: number; z: number; distance: number } | null = null;
    for (const [dx, dz] of preferred) {
      const x = dx + 0.5, z = dz + 0.5, y = SPAWN_FEET_Y;
      const distance = distanceFromAvoid(x, z);
      if (canOccupy(state.blocks, x, y, z) && (!farthest || distance > farthest.distance)) farthest = { x, y, z, distance };
    }
    if (farthest) return { x: farthest.x, y: farthest.y, z: farthest.z };
  }
  // Deterministic fallback remains on the central spawn platform, never at the death site.
  const centerY = Math.max(1, highestBlock(state.blocks, 0, 0) + 1);
  if (canOccupy(state.blocks, 0.5, centerY, 0.5)) return { x: 0.5, y: centerY, z: 0.5 };
  // Last-resort vertically clear point in the central region if a player built over spawn.
  for (let y = WORLD_H - 3; y >= 1; y--) {
    if (canOccupy(state.blocks, 0.5, y, 0.5)) return { x: 0.5, y, z: 0.5 };
  }
  return { x: 0.5, y: WORLD_H - 2, z: 0.5 };
}

function animalHealth(kind: AnimalKind): number { return kind === 'owl' || kind === 'chicken' || kind === 'rabbit' || kind === 'frog' || kind === 'duck' || kind === 'penguin' ? 2 : kind === 'seal' ? 7 : kind === 'reindeer' ? 8 : kind === 'fox' || kind === 'wolf' || kind === 'turtle' ? 5 : kind === 'deer' || kind === 'goat' ? 6 : kind === 'bear' ? 18 : 4; }
function animalSpeed(kind: AnimalKind): number { return kind === 'owl' ? 0.92 : kind === 'penguin' ? 0.78 : kind === 'seal' ? 0.88 : kind === 'reindeer' ? 1.62 : kind === 'bear' ? 0.96 : kind === 'chicken' ? 1.25 : kind === 'rabbit' ? 1.55 : kind === 'frog' ? 1.35 : kind === 'duck' ? 1.02 : kind === 'turtle' ? 0.48 : kind === 'fox' ? 1.42 : kind === 'wolf' ? 1.22 : kind === 'deer' ? 1.48 : kind === 'goat' ? 1.16 : kind === 'pig' ? 1.05 : 0.92; }

// Use a small, fixed direction table inside the authoritative simulation. This avoids
// introducing new cross-engine trig differences in wildlife movement during rollback/replay.
const ANIMAL_DIAGONAL = 0.7071067811865476;
const ANIMAL_DIRECTIONS = [
  // Animal meshes face local -Z. Yaw signs below match the actual world movement vector.
  { dx: 0, dz: -1, yaw: 0, scale: 1 },
  { dx: 1, dz: -1, yaw: -Math.PI / 4, scale: ANIMAL_DIAGONAL },
  { dx: 1, dz: 0, yaw: -Math.PI / 2, scale: 1 },
  { dx: 1, dz: 1, yaw: -Math.PI * 3 / 4, scale: ANIMAL_DIAGONAL },
  { dx: 0, dz: 1, yaw: Math.PI, scale: 1 },
  { dx: -1, dz: 1, yaw: Math.PI * 3 / 4, scale: ANIMAL_DIAGONAL },
  { dx: -1, dz: 0, yaw: Math.PI / 2, scale: 1 },
  { dx: -1, dz: -1, yaw: Math.PI / 4, scale: ANIMAL_DIAGONAL },
] as const;

function randomGridOffset(rng: () => number, minimumRadius: number, maximumRadius: number): { x: number; z: number } {
  const max = Math.max(minimumRadius, Math.floor(maximumRadius));
  const minSquared = minimumRadius * minimumRadius;
  const maxSquared = max * max;
  for (let attempt = 0; attempt < 16; attempt++) {
    const x = Math.floor(rng() * (max * 2 + 1)) - max;
    const z = Math.floor(rng() * (max * 2 + 1)) - max;
    const distanceSquared = x * x + z * z;
    if (distanceSquared >= minSquared && distanceSquared <= maxSquared) return { x, z };
  }
  return { x: minimumRadius, z: 0 };
}

function trySpawnAnimal(state: ModdcraftState, kind: AnimalKind, x: number, z: number, rng: () => number, relaxed = false): boolean {
  const bx = Math.floor(x), bz = Math.floor(z);
  const groundY = terrainHeight(state.blocks.seed, bx, bz);
  const surface = blockAt(state.blocks, bx, groundY, bz);
  const biome = terrainBiome(state.blocks.seed, bx, bz, groundY);
  const goatGround = kind === 'goat' && (surface === GRASS || surface === SNOW);
  const frogGround = kind === 'frog' && (surface === GRASS || surface === MUD || surface === MOSS);
  const duckGround = kind === 'duck' && (surface === GRASS || surface === SAND || surface === MUD);
  const turtleGround = kind === 'turtle' && (surface === SAND || surface === GRASS || surface === MUD);
  const penguinGround = kind === 'penguin' && (surface === SNOW || surface === PACKED_SNOW || surface === ICE || surface === PACKED_ICE || surface === STONE);
  const sealGround = kind === 'seal' && (surface === SNOW || surface === PACKED_SNOW || surface === ICE || surface === PACKED_ICE || surface === SAND || surface === GRASS);
  const reindeerGround = kind === 'reindeer' && (surface === SNOW || surface === GRASS || surface === DIRT || surface === PACKED_SNOW);
  const validGround = !isNonSolidBlock(surface) && !isWaterBlockType(surface) && !isLavaBlockType(surface) && surface !== LOG && surface !== LEAVES && surface !== BIRCH_LOG && surface !== BIRCH_LEAVES && surface !== PINE_LOG && surface !== PINE_LEAVES && surface !== CACTUS;
  if (!validGround) return false;
  if (!relaxed && !goatGround && !frogGround && !duckGround && !turtleGround && !penguinGround && !sealGround && !reindeerGround && surface !== GRASS && surface !== SNOW && surface !== SAND && surface !== MUD && surface !== MOSS && surface !== DIRT && surface !== STONE && surface !== STONE_BRICKS) return false;
  const forestBiomes = ['forest', 'birch_forest', 'taiga', 'redwood_forest', 'tropical_forest', 'bamboo_jungle', 'alpine', 'snow', 'glacier'];
  const deerBiomes = ['forest', 'birch_forest', 'redwood_forest', 'meadow', 'flower_fields', 'taiga', 'cherry_grove', 'alpine'];
  if (!relaxed && kind === 'wolf' && !forestBiomes.includes(biome)) return false;
  if (!relaxed && kind === 'bear' && !['forest', 'birch_forest', 'redwood_forest', 'taiga', 'snow', 'alpine', 'meadow'].includes(biome)) return false;
  if (!relaxed && kind === 'owl' && !['forest', 'birch_forest', 'redwood_forest', 'taiga', 'snow', 'alpine', 'cherry_grove'].includes(biome)) return false;
  if (!relaxed && kind === 'penguin' && !['snow', 'glacier'].includes(biome)) return false;
  if (!relaxed && kind === 'seal' && !['snow', 'glacier', 'beach'].includes(biome)) return false;
  if (!relaxed && kind === 'reindeer' && !['snow', 'glacier', 'taiga', 'alpine'].includes(biome)) return false;
  if (!relaxed && kind === 'deer' && !deerBiomes.includes(biome)) return false;
  if (!relaxed && kind === 'goat' && !['taiga', 'alpine', 'glacier', 'snow'].includes(biome)) return false;
  if (!relaxed && kind === 'frog' && !['swamp', 'tropical_forest'].includes(biome)) return false;
  if (!relaxed && kind === 'duck' && !['beach', 'swamp', 'tropical_forest', 'plains', 'meadow'].includes(biome)) return false;
  if (!relaxed && kind === 'turtle' && !['beach', 'swamp', 'tropical_forest'].includes(biome)) return false;
  if ((kind === 'duck' || kind === 'turtle') && terrainWaterLevel(state.blocks.seed, bx, bz, groundY) > groundY) return false;
  const above = blockAt(state.blocks, bx, groundY + 1, bz);
  if (!isNonSolidBlock(above)) return false;
  if (state.animals.some((animal) => (animal.x - (bx + 0.5)) ** 2 + (animal.z - (bz + 0.5)) ** 2 < 2.4 ** 2)) return false;
  const direction = Math.floor(rng() * ANIMAL_DIRECTIONS.length);
  state.animals.push({
    id: state.nextAnimalId++, kind,
    x: bx + 0.5, y: groundY + 1, z: bz + 0.5,
    direction, yaw: ANIMAL_DIRECTIONS[direction].yaw,
    hp: animalHealth(kind), hurtTicks: 0, knockbackX: 0, knockbackZ: 0,
    dirX: ANIMAL_DIRECTIONS[direction].dx, dirZ: ANIMAL_DIRECTIONS[direction].dz,
    nextWanderAt: state.time + 30 + Math.floor(rng() * 150), speed: animalSpeed(kind), targetPlayerId: undefined, angerUntil: 0, biteCooldown: 0,
  });
  return true;
}

function seedStartingAnimals(state: ModdcraftState, rng: () => number): void {
  // Spawn wildlife after the terrain has a valid surface and retry broadly across biomes.
  // The old 200-attempt loop could finish with zero mobs when every sampled column failed
  // the narrow grass/snow surface test.
  let attempts = 0;
  while (state.animals.length < 10 && attempts < 1200) {
    attempts++;
    const offset = randomGridOffset(rng, 7, 30);
    const groundY = terrainHeight(state.blocks.seed, offset.x, offset.z);
    const biome = terrainBiome(state.blocks.seed, offset.x, offset.z, groundY);
    const kind = chooseBiomeCreature(biome, rng());
    if (trySpawnAnimal(state, kind, offset.x, offset.z, rng)) continue;
    const fallbackKinds: AnimalKind[] = ['rabbit', 'chicken', 'pig', 'sheep', 'cow'];
    const fallback = fallbackKinds[Math.floor(rng() * fallbackKinds.length)];
    trySpawnAnimal(state, fallback, offset.x + 1, offset.z + 1, rng, true);
  }
  // Deterministic last-resort ring around spawn: even an unusual biome seed must begin with fauna.
  for (let radius = 7; state.animals.length < 10 && radius <= 22; radius += 1) {
    for (let dx = -radius; dx <= radius && state.animals.length < 10; dx += 2) {
      for (let dz = -radius; dz <= radius && state.animals.length < 10; dz += 2) {
        if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const kind: AnimalKind = (Math.abs(dx + dz) % 4 === 0) ? 'rabbit' : (Math.abs(dx - dz) % 3 === 0) ? 'chicken' : 'pig';
        trySpawnAnimal(state, kind, dx, dz, rng, true);
      }
    }
  }
}

function spawnWildlifeNearPlayers(state: ModdcraftState, rng: () => number): void {
  if (state.time % (TICK_RATE * 2) !== 0 || state.animals.length >= 64) return;
  const playerIds = Object.keys(state.players).sort();
  if (!playerIds.length) return;
  // Keep nearby ecosystems populated. The hard cap and small per-pass spawn budget prevent
  // multiplayer rooms from accumulating an unbounded number of authoritative AI agents.
  let spawnedThisPass = 0;
  for (const playerId of playerIds) {
    if (rng() > 0.70) continue;
    const player = state.players[playerId];
    for (let attempt = 0; attempt < 8; attempt++) {
      const offset = randomGridOffset(rng, 7, 23);
      const x = Math.floor(player.x) + offset.x;
      const z = Math.floor(player.z) + offset.z;
      const groundY = terrainHeight(state.blocks.seed, x, z);
      const biome = terrainBiome(state.blocks.seed, x, z, groundY);
      const kind = chooseBiomeCreature(biome, rng());
      if (trySpawnAnimal(state, kind, x, z, rng)) { spawnedThisPass++; break; }
      const fallbackKinds: AnimalKind[] = ['rabbit', 'chicken', 'pig', 'sheep'];
      if (trySpawnAnimal(state, fallbackKinds[Math.floor(rng() * fallbackKinds.length)], x + 1, z + 1, rng, true)) { spawnedThisPass++; break; }
    }
    if (spawnedThisPass >= 2 || state.animals.length >= 64) return;
  }
}

function animalRadius(kind: AnimalKind): number {
  return kind === 'bear' ? 0.62 : kind === 'seal' ? 0.42 : kind === 'reindeer' ? 0.40 : kind === 'owl' ? 0.25 : kind === 'penguin' ? 0.31 : kind === 'frog' ? 0.28 : kind === 'duck' ? 0.28 : kind === 'turtle' ? 0.36 : kind === 'chicken' ? 0.22 : kind === 'rabbit' ? 0.24 : kind === 'fox' ? 0.33 : kind === 'wolf' ? 0.36 : kind === 'deer' ? 0.38 : kind === 'goat' ? 0.39 : kind === 'cow' ? 0.43 : kind === 'sheep' ? 0.37 : 0.36;
}
function animalHeight(kind: AnimalKind): number {
  return kind === 'bear' ? 1.75 : kind === 'seal' ? 0.72 : kind === 'reindeer' ? 2.12 : kind === 'owl' ? 0.72 : kind === 'penguin' ? 0.95 : kind === 'frog' ? 0.50 : kind === 'duck' ? 0.82 : kind === 'turtle' ? 0.62 : kind === 'chicken' ? 0.92 : kind === 'rabbit' ? 0.58 : kind === 'fox' ? 0.90 : kind === 'wolf' ? 1.12 : kind === 'deer' ? 2.05 : kind === 'goat' ? 1.40 : kind === 'cow' ? 1.30 : kind === 'sheep' ? 1.20 : 1.10;
}

function animalCanOccupyAt(blocks: TerrainWorld, kind: AnimalKind, x: number, feetY: number, z: number): boolean {
  const radius = animalRadius(kind);
  const minX = Math.floor(x - radius + 0.002), maxX = Math.floor(x + radius - 0.002);
  const minZ = Math.floor(z - radius + 0.002), maxZ = Math.floor(z + radius - 0.002);
  const minY = Math.floor(feetY + 0.025), maxY = Math.floor(feetY + animalHeight(kind) - 0.025);
  for (let y = minY; y <= maxY; y++) {
    for (let bx = minX; bx <= maxX; bx++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        if (!isNonSolidBlock(blockAt(blocks, bx, y, bz))) return false;
      }
    }
  }
  return true;
}

function findAnimalFeetY(blocks: TerrainWorld, kind: AnimalKind, x: number, z: number, referenceY: number): number | null {
  const bx = Math.floor(x), bz = Math.floor(z);
  const start = Math.min(WORLD_H - 2, Math.floor(referenceY) + 1);
  const end = Math.max(0, Math.floor(referenceY) - 5);
  for (let y = start; y >= end; y--) {
    const support = blockAt(blocks, bx, y, bz);
    // Wildlife cannot use leaves, trunks, cactus or bedrock as walkable ground.
    if (isNonSolidBlock(support) || support === LOG || support === LEAVES || support === CACTUS || support === BEDROCK) continue;
    const feetY = y + 1;
    if (animalCanOccupyAt(blocks, kind, x, feetY, z)) return feetY;
  }
  return null;
}

function moveAnimalWithCollision(state: ModdcraftState, animal: Animal, dx: number, dz: number): boolean {
  const distance = Math.max(Math.abs(dx), Math.abs(dz));
  const steps = Math.max(1, Math.ceil(distance / 0.035));
  const sx = dx / steps, sz = dz / steps;
  let blocked = false;
  const attempt = (nx: number, nz: number): boolean => {
    const feetY = findAnimalFeetY(state.blocks, animal.kind, nx, nz, animal.y);
    if (feetY === null || Math.abs(feetY - animal.y) > 1.05 || !animalCanOccupyAt(state.blocks, animal.kind, nx, feetY, nz)) return false;
    animal.x = nx; animal.z = nz; animal.y = feetY;
    return true;
  };
  for (let i = 0; i < steps; i++) {
    if (Math.abs(sx) > 0.000001 && !attempt(animal.x + sx, animal.z)) blocked = true;
    if (Math.abs(sz) > 0.000001 && !attempt(animal.x, animal.z + sz)) blocked = true;
  }
  return !blocked;
}

function simulateAnimals(state: ModdcraftState, world: RapierWorld, rng: () => number): void {
  spawnWildlifeNearPlayers(state, rng);
  const dt = 1 / TICK_RATE;
  const players = Object.keys(state.players).sort().map((id) => ({ id, player: state.players[id] })).filter((entry) => !!entry.player);
  const predatorKills = new Map<number, { prey: Animal; predator: Animal }>();
  // Search a stable snapshot: the compacting loop below writes into the live array as it goes.
  // Without this snapshot, hunters could inspect duplicate references created by compaction.
  const ecosystemCandidates = state.animals.slice();
  let writeIndex = 0;
  for (let animalIndex = 0; animalIndex < state.animals.length; animalIndex++) {
    const animal = state.animals[animalIndex];
    if (animal.hp <= 0) continue;
    if (animal.hurtTicks > 0) animal.hurtTicks--;
    if ((animal.biteCooldown || 0) > 0) animal.biteCooldown = (animal.biteCooldown || 0) - 1;

    let chasing = false;
    let target: Player | undefined;
    if ((animal.kind === 'wolf' || animal.kind === 'bear') && animal.targetPlayerId && state.time < (animal.angerUntil || 0)) {
      target = state.players[animal.targetPlayerId];
      if (!target || target.dead || target.health <= 0 || (target.x - animal.x) ** 2 + (target.z - animal.z) ** 2 > 42 ** 2) {
        animal.targetPlayerId = undefined;
        animal.angerUntil = 0;
        target = undefined;
      }
    } else if ((animal.kind === 'wolf' || animal.kind === 'bear') && animal.targetPlayerId) {
      animal.targetPlayerId = undefined;
      animal.angerUntil = 0;
    }

    if (target && (animal.kind === 'wolf' || animal.kind === 'bear')) {
      const dx = target.x - animal.x, dz = target.z - animal.z;
      const distance = Math.hypot(dx, dz) || 1;
      let chaseDirection = 0;
      let bestDot = -Infinity;
      for (let dir = 0; dir < ANIMAL_DIRECTIONS.length; dir++) {
        const candidate = ANIMAL_DIRECTIONS[dir];
        const dot = candidate.dx * dx + candidate.dz * dz;
        if (dot > bestDot) { bestDot = dot; chaseDirection = dir; }
      }
      animal.direction = chaseDirection;
      animal.yaw = ANIMAL_DIRECTIONS[chaseDirection].yaw;
      animal.dirX = ANIMAL_DIRECTIONS[chaseDirection].dx;
      animal.dirZ = ANIMAL_DIRECTIONS[chaseDirection].dz;
      animal.speed = distance > 1.0 ? (animal.kind === 'bear' ? 4.8 : 6.5) : 0;
      animal.nextWanderAt = state.time + 10;
      chasing = true;

      // Server-side bite: short reach, vertical check and cooldown. Player damage remains authoritative.
      if (distance <= 1.12 && Math.abs(target.y - animal.y) <= 1.75 && (animal.biteCooldown || 0) <= 0 && target.hurtCooldown <= 0) {
        target.health = Math.max(0, target.health - (animal.kind === 'bear' ? 3 : 2));
        target.hurtTicks = Math.max(target.hurtTicks, 12);
        target.hurtCooldown = Math.max(target.hurtCooldown, Math.round(TICK_RATE * 0.85));
        target.knockbackX = Math.max(-20, Math.min(20, target.knockbackX + (dx / distance) * 7.5));
        target.knockbackZ = Math.max(-20, Math.min(20, target.knockbackZ + (dz / distance) * 7.5));
        target.vy = Math.max(target.vy, 2.2);
        target.grounded = false;
        target.fallTop = Math.max(target.fallTop, target.y);
        animal.biteCooldown = Math.round(TICK_RATE * 1.05);
        setNotice(target, animal.kind === 'bear' ? 'A bear attacks you (-3 HP)!' : 'A wolf bites you (-2 HP)!', state.time);
      }
    }

    // Ecosystem AI: wolves hunt rabbits/chickens/deer, foxes hunt rabbits/chickens,
    // and bears opportunistically hunt deer/pigs/goats. Herbivores flee nearby predators.
    // Candidate ordering follows the serialized animal array, keeping prediction deterministic.
    let preyTarget: Animal | undefined;
    let fleeTarget: Animal | undefined;
    if (!target && (animal.kind === 'wolf' || animal.kind === 'fox' || animal.kind === 'bear')) {
      const huntRadius = animal.kind === 'bear' ? 5.8 : animal.kind === 'wolf' ? 8.2 : 6.4;
      let nearestSquared = huntRadius * huntRadius;
      for (const other of ecosystemCandidates) {
        if (other.id === animal.id || other.hp <= 0) continue;
        const validPrey = animal.kind === 'wolf'
          ? ['rabbit', 'chicken', 'deer', 'sheep', 'penguin', 'reindeer', 'seal'].includes(other.kind)
          : animal.kind === 'fox'
            ? ['rabbit', 'chicken'].includes(other.kind)
            : ['deer', 'reindeer', 'pig', 'goat', 'rabbit', 'seal'].includes(other.kind);
        if (!validPrey) continue;
        const d2 = (other.x - animal.x) ** 2 + (other.z - animal.z) ** 2;
        if (d2 < nearestSquared) { nearestSquared = d2; preyTarget = other; }
      }
    }
    const canFlee = ['rabbit', 'chicken', 'deer', 'reindeer', 'sheep', 'goat', 'pig', 'duck', 'penguin', 'seal'].includes(animal.kind);
    if (!target && !preyTarget && canFlee) {
      let nearestSquared = 6.5 * 6.5;
      for (const other of ecosystemCandidates) {
        if (other.id === animal.id || other.hp <= 0) continue;
        if (!['wolf', 'fox', 'bear'].includes(other.kind)) continue;
        const d2 = (other.x - animal.x) ** 2 + (other.z - animal.z) ** 2;
        if (d2 < nearestSquared) { nearestSquared = d2; fleeTarget = other; }
      }
    }
    if (!chasing && preyTarget) {
      const dx = preyTarget.x - animal.x, dz = preyTarget.z - animal.z;
      const distance = Math.hypot(dx, dz) || 1;
      let bestDirection = 0, bestDot = -Infinity;
      for (let dir = 0; dir < ANIMAL_DIRECTIONS.length; dir++) {
        const candidate = ANIMAL_DIRECTIONS[dir];
        const dot = candidate.dx * dx + candidate.dz * dz;
        if (dot > bestDot) { bestDot = dot; bestDirection = dir; }
      }
      animal.direction = bestDirection;
      animal.yaw = ANIMAL_DIRECTIONS[bestDirection].yaw;
      animal.dirX = ANIMAL_DIRECTIONS[bestDirection].dx;
      animal.dirZ = ANIMAL_DIRECTIONS[bestDirection].dz;
      animal.speed = distance > 0.95 ? (animal.kind === 'bear' ? 3.25 : animal.kind === 'wolf' ? 3.9 : 3.1) : 0;
      animal.nextWanderAt = state.time + 8;
      chasing = true;
      if (distance <= 1.05 && Math.abs(preyTarget.y - animal.y) <= 1.4 && (animal.biteCooldown || 0) <= 0) {
        preyTarget.hp -= animal.kind === 'bear' ? 2 : 1;
        preyTarget.hurtTicks = Math.max(preyTarget.hurtTicks, 8);
        animal.biteCooldown = Math.round(TICK_RATE * (animal.kind === 'bear' ? 2.0 : 1.35));
        if (preyTarget.hp <= 0) predatorKills.set(preyTarget.id, { prey: preyTarget, predator: animal });
      }
    } else if (!chasing && fleeTarget) {
      const awayX = animal.x - fleeTarget.x, awayZ = animal.z - fleeTarget.z;
      let bestDirection = animal.direction, bestDot = -Infinity;
      for (let dir = 0; dir < ANIMAL_DIRECTIONS.length; dir++) {
        const candidate = ANIMAL_DIRECTIONS[dir];
        const dot = candidate.dx * awayX + candidate.dz * awayZ;
        if (dot > bestDot) { bestDot = dot; bestDirection = dir; }
      }
      animal.direction = bestDirection;
      animal.yaw = ANIMAL_DIRECTIONS[bestDirection].yaw;
      animal.dirX = ANIMAL_DIRECTIONS[bestDirection].dx;
      animal.dirZ = ANIMAL_DIRECTIONS[bestDirection].dz;
      animal.speed = animalSpeed(animal.kind) * 1.75;
      animal.nextWanderAt = state.time + 6;
      chasing = true;
    }

    // Owls become much more active at night and settle down through the brightest part of day.
    if (animal.kind === 'owl' && !chasing) {
      const phase = (state.time % DAY_TICKS) / DAY_TICKS;
      const daylight = Math.max(0, Math.sin((phase + 0.25) * Math.PI * 2));
      animal.speed = animalSpeed('owl') * (daylight > 0.35 ? 0.38 : 1.35);
    }

    // Passive animals and untargeted predators retain deterministic wandering.
    if (!chasing && state.time >= animal.nextWanderAt) {
      animal.nextWanderAt = state.time + 50 + Math.floor(rng() * 130);
      animal.direction = Math.floor(rng() * ANIMAL_DIRECTIONS.length);
      animal.yaw = ANIMAL_DIRECTIONS[animal.direction].yaw;
      animal.dirX = ANIMAL_DIRECTIONS[animal.direction].dx;
      animal.dirZ = ANIMAL_DIRECTIONS[animal.direction].dz;
      if (rng() < 0.22) animal.speed = 0;
      else animal.speed = animalSpeed(animal.kind) * (0.75 + rng() * 0.35);
    }
    if (animal.speed > 0.05 || Math.abs(animal.knockbackX) + Math.abs(animal.knockbackZ) > 0.08) {
      const direction = ANIMAL_DIRECTIONS[animal.direction] || ANIMAL_DIRECTIONS[0];
      const step = animal.speed * dt * direction.scale;
      const supportType = blockAt(state.blocks, Math.floor(animal.x), Math.max(0, Math.floor(animal.y - 0.05)), Math.floor(animal.z));
      const iceSlide = supportType === ICE || supportType === PACKED_ICE ? 1.32 : 1;
      const dx = direction.dx * step * iceSlide + animal.knockbackX * dt;
      const dz = direction.dz * step * iceSlide + animal.knockbackZ * dt;
      animal.knockbackX *= 0.72;
      animal.knockbackZ *= 0.72;
      const moved = moveAnimalWithCollision(state, animal, dx, dz);
      if (!moved) {
        // Chasing wolves turn around obstacle edges; passive wildlife keeps randomized wandering.
        animal.direction = chasing ? (animal.direction + 1) % ANIMAL_DIRECTIONS.length : (animal.direction + 2 + Math.floor(rng() * 5)) % ANIMAL_DIRECTIONS.length;
        animal.yaw = ANIMAL_DIRECTIONS[animal.direction].yaw;
        animal.dirX = ANIMAL_DIRECTIONS[animal.direction].dx;
        animal.dirZ = ANIMAL_DIRECTIONS[animal.direction].dz;
        if (!chasing) animal.nextWanderAt = state.time + 20 + Math.floor(rng() * 40);
      }
    }
    const nearby = players.length === 0 || players.some(({ player }) => (player.x - animal.x) ** 2 + (player.z - animal.z) ** 2 <= 128 ** 2);
    if (nearby) {
      if (writeIndex !== animalIndex) state.animals[writeIndex] = animal;
      writeIndex++;
    }
  }
  if (writeIndex !== state.animals.length) state.animals.length = writeIndex;
  if (predatorKills.size > 0) {
    const killedIds = new Set<number>();
    for (const [preyId, record] of Array.from(predatorKills.entries()).sort((a, b) => a[0] - b[0])) {
      if (killedIds.has(preyId)) continue;
      killedIds.add(preyId);
      const prey = record.prey;
      const dropX = Math.floor(prey.x), dropY = Math.floor(prey.y), dropZ = Math.floor(prey.z);
      if (prey.kind === 'rabbit') spawnDrop(state, world, RAW_RABBIT, dropX, dropY, dropZ, rng);
      else if (prey.kind === 'chicken') spawnDrop(state, world, RAW_CHICKEN, dropX, dropY, dropZ, rng);
      else if (prey.kind === 'deer' || prey.kind === 'sheep' || prey.kind === 'goat') spawnDrop(state, world, RAW_MUTTON, dropX, dropY, dropZ, rng);
      else if (prey.kind === 'pig') spawnDrop(state, world, RAW_PORK, dropX, dropY, dropZ, rng);
      if (prey.kind === 'rabbit' && rng() < 0.45) spawnDrop(state, world, RABBIT_HIDE, dropX, dropY, dropZ, rng);
      if (prey.kind === 'chicken' && rng() < 0.55) spawnDrop(state, world, FEATHER, dropX, dropY, dropZ, rng);
      state.animalDeathEvents.push({ eventId: state.nextAnimalDeathEventId++, animalId: prey.id, kind: prey.kind, x: prey.x, y: prey.y, z: prey.z, yaw: prey.yaw, time: state.time });
    }
    state.animalDeathEvents = state.animalDeathEvents.slice(-64);
    state.animals = state.animals.filter((animal) => animal.hp > 0 && !killedIds.has(animal.id));
  }
}

type AnimalRayHit = { animal: Animal; distance: number };
function traceAnimal(state: ModdcraftState, p: Player): AnimalRayHit | null {
  const ox = p.x, oy = p.y + playerEyeHeight(p), oz = p.z;
  const cp = Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
  let closest: AnimalRayHit | null = null;
  for (const animal of state.animals) {
    const ax = animal.x - ox, ay = animal.y + (animal.kind === 'chicken' ? 0.42 : 0.56) - oy, az = animal.z - oz;
    const along = ax * dx + ay * dy + az * dz;
    if (along <= 0 || along > REACH + 0.35 || (closest && along >= closest.distance)) continue;
    const perpendicular2 = Math.max(0, ax * ax + ay * ay + az * az - along * along);
    const radius = animal.kind === 'chicken' ? 0.38 : animal.kind === 'rabbit' ? 0.30 : animal.kind === 'fox' ? 0.43 : animal.kind === 'cow' ? 0.67 : 0.56;
    if (perpendicular2 <= radius * radius) closest = { animal, distance: along };
  }
  return closest;
}

type PlayerRayHit = { playerId: string; player: Player; distance: number };
function tracePlayer(state: ModdcraftState, playerId: string, p: Player): PlayerRayHit | null {
  const ox = p.x, oy = p.y + playerEyeHeight(p), oz = p.z;
  const cp = Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
  const horizontalSquared = dx * dx + dz * dz;
  let closest: PlayerRayHit | null = null;
  if (horizontalSquared < 0.0001) return null;
  // A vertical cylinder approximates the avatar hitbox better than a sphere around its chest.
  for (const otherId of Object.keys(state.players).sort()) {
    if (otherId === playerId) continue;
    const other = state.players[otherId];
    if (!other || other.dead || other.health <= 0) continue;
    const ax = other.x - ox, az = other.z - oz;
    const along = (ax * dx + az * dz) / horizontalSquared;
    if (along <= 0 || along > REACH + 0.35 || (closest && along >= closest.distance)) continue;
    const rx = ox + dx * along - other.x;
    const rz = oz + dz * along - other.z;
    if (rx * rx + rz * rz > 0.78 * 0.78) continue;
    const rayY = oy + dy * along;
    if (rayY < other.y + 0.05 || rayY > other.y + playerHeight(other) + 0.05) continue;
    closest = { playerId: otherId, player: other, distance: along };
  }
  return closest;
}

function touchesCactus(blocks: TerrainWorld, p: Player): boolean {
  // Slightly expand the horizontal bounds so brushing the side of a solid cactus hurts,
  // even though voxel collision stops the player just before entering its block.
  const minX = Math.floor(p.x - PLAYER_RADIUS - 0.055);
  const maxX = Math.floor(p.x + PLAYER_RADIUS + 0.055);
  const minZ = Math.floor(p.z - PLAYER_RADIUS - 0.055);
  const maxZ = Math.floor(p.z + PLAYER_RADIUS + 0.055);
  const minY = Math.max(0, Math.floor(p.y + 0.08));
  const maxY = Math.min(WORLD_H - 1, Math.floor(p.y + playerHeight(p) - 0.08));
  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (blockAt(blocks, x, y, z) === CACTUS) return true;
      }
    }
  }
  return false;
}

function emitCriticalHit(state: ModdcraftState, x: number, y: number, z: number): void {
  state.criticalHitEvents.push({ eventId: state.nextCriticalHitEventId++, x, y, z, time: state.time });
  if (state.criticalHitEvents.length > 48) state.criticalHitEvents = state.criticalHitEvents.slice(-48);
}

function killAnimal(state: ModdcraftState, world: RapierWorld, animal: Animal, p: Player, rng: () => number): void {
  const amount = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  if (animal.kind === 'rabbit') {
    spawnDrop(state, world, RAW_RABBIT, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.55) spawnDrop(state, world, RABBIT_HIDE, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'fox') {
    if (rng() < 0.75) spawnDrop(state, world, FOX_PELT, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.30) spawnDrop(state, world, FROST_BERRY, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'bear') {
    spawnDrop(state, world, BEAR_HIDE_ITEM, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.65) spawnDrop(state, world, RAW_BEEF, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'owl') {
    spawnDrop(state, world, OWL_FEATHER_ITEM, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'penguin') {
    spawnDrop(state, world, PENGUIN_FEATHER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng, 1 + (rng() < 0.45 ? 1 : 0));
    if (rng() < 0.30) spawnDrop(state, world, SNOWBALL, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng, 2);
  } else if (animal.kind === 'seal') {
    spawnDrop(state, world, SEAL_PELT, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng, 1 + (rng() < 0.25 ? 1 : 0));
  } else if (animal.kind === 'reindeer') {
    spawnDrop(state, world, REINDEER_ANTLER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.65) spawnDrop(state, world, RAW_MUTTON, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'wolf') {
    if (rng() < 0.8) spawnDrop(state, world, WOLF_PELT, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.45) spawnDrop(state, world, RAW_MUTTON, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.36) spawnDrop(state, world, WOLF_FANG, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'deer') {
    for (let i = 0; i < amount(1, 2); i++) spawnDrop(state, world, RAW_MUTTON, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.32) spawnDrop(state, world, DEER_ANTLER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'goat') {
    spawnDrop(state, world, RAW_MUTTON, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.62) spawnDrop(state, world, GOAT_HORN, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'frog') {
    if (rng() < 0.9) spawnDrop(state, world, FROG_SLIME, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'duck') {
    spawnDrop(state, world, DUCK_FEATHER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.36) spawnDrop(state, world, REED_SEEDS, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'turtle') {
    if (rng() < 0.78) spawnDrop(state, world, TURTLE_SHELL, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'pig') {
    spawnDrop(state, world, RAW_PORK, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.45) spawnDrop(state, world, RAW_PORK, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  }
  else if (animal.kind === 'cow') {
    for (let i = 0; i < amount(1, 3); i++) spawnDrop(state, world, RAW_BEEF, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.8) spawnDrop(state, world, LEATHER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else if (animal.kind === 'sheep') {
    spawnDrop(state, world, RAW_MUTTON, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.8) spawnDrop(state, world, WOOL, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  } else {
    spawnDrop(state, world, RAW_CHICKEN, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
    if (rng() < 0.7) spawnDrop(state, world, FEATHER, Math.floor(animal.x), Math.floor(animal.y), Math.floor(animal.z), rng);
  }
  p.xp += 5;
  setNotice(p, `${animal.kind[0].toUpperCase()}${animal.kind.slice(1)} defeated (+5 XP)`, state.time);
  // Replicate a deterministic death event before removing the authoritative mob. The
  // client animates this event only; drops, XP and actual removal remain server-owned.
  state.animalDeathEvents.push({
    eventId: state.nextAnimalDeathEventId++, animalId: animal.id, kind: animal.kind,
    x: animal.x, y: animal.y, z: animal.z, yaw: animal.yaw, time: state.time,
  });
  if (state.animalDeathEvents.length > 64) state.animalDeathEvents = state.animalDeathEvents.slice(-64);
  state.animals = state.animals.filter((entry) => entry.id !== animal.id);
}

function markChunkDirty(state: ModdcraftState, x: number, z: number): void {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const localX = x - cx * CHUNK_SIZE;
  const localZ = z - cz * CHUNK_SIZE;
  const affected = new Set<string>([terrainChunkKey(cx, cz)]);
  if (localX === 0) affected.add(terrainChunkKey(cx - 1, cz));
  if (localX === CHUNK_SIZE - 1) affected.add(terrainChunkKey(cx + 1, cz));
  if (localZ === 0) affected.add(terrainChunkKey(cx, cz - 1));
  if (localZ === CHUNK_SIZE - 1) affected.add(terrainChunkKey(cx, cz + 1));
  // Replace the version map instead of mutating a nested object in place. The SDK's
  // render-state replication then reliably observes each voxel edit and invalidates
  // the matching visual mesh, avoiding visible blocks that no longer collide.
  const nextVersions = { ...state.blocks.versions };
  for (const key of Array.from(affected).sort()) nextVersions[key] = (nextVersions[key] || 0) + 1;
  state.blocks.versions = nextVersions;
}

function isSandLike(type: number): boolean { return type === SAND || type === RED_SAND; }

function setWorldBlock(state: ModdcraftState, x: number, y: number, z: number, type: number, scheduleSupportCheck = true): void {
  if (!inside(x, y, z)) return;
  const currentType = blockAt(state.blocks, x, y, z);
  if (currentType === type) return;
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const key = terrainChunkKey(cx, cz);
  const index = indexOf(x, y, z);
  state.blocks.modified = {
    ...state.blocks.modified,
    [key]: { ...(state.blocks.modified[key] || {}), [String(index)]: type },
  };
  markChunkDirty(state, x, z);
  if (scheduleSupportCheck) {
    if (isSandLike(type)) scheduleFallingSand(state, x, y, z, isWaterBlockType(currentType) ? currentType : undefined);
    if (isNonSolidBlock(type)) scheduleFallingSand(state, x, y + 1, z);
  }
}

function scheduleFallingSand(state: ModdcraftState, x: number, y: number, z: number, displacedWater?: number): void {
  const block = blockAt(state.blocks, x, y, z);
  if (y <= 1 || !isSandLike(block) || !isNonSolidBlock(blockAt(state.blocks, x, y - 1, z))) return;
  if (state.fallingSand.some((entry) => entry.x === x && entry.y === y && entry.z === z)) {
    if (isWaterBlockType(displacedWater ?? AIR)) {
      setWorldBlock(state, x, y, z, AIR, false);
      setWorldBlock(state, x, y, z, displacedWater!, false);
    }
    return;
  }
  // The visual entity carries its own block ID so red-sand pillars keep their material.
  state.fallingSand = [...state.fallingSand, { x, y, z, progress: 0, block, displacedWater: isWaterBlockType(displacedWater ?? AIR) ? displacedWater : undefined }].sort((a, b) => a.x - b.x || a.z - b.z || b.y - a.y);
  setWorldBlock(state, x, y, z, AIR, false);
  // If the placed sand occupied a water voxel, immediately restore that fluid while the
  // sand is represented by the falling visual entity. This avoids creating a breathable air pocket.
  if (isWaterBlockType(displacedWater ?? AIR)) setWorldBlock(state, x, y, z, displacedWater!, false);
  // Removing a supported segment invalidates the entire column above it, from bottom to top.
  if (y + 1 < WORLD_H && isSandLike(blockAt(state.blocks, x, y + 1, z))) scheduleFallingSand(state, x, y + 1, z);
}

function plantSupportDrop(block: number): number {
  if (block === SHORT_GRASS || block === TALL_GRASS) return SEEDS;
  return dropFor(block);
}

function releaseUnsupportedPlants(state: ModdcraftState, world: RapierWorld, x: number, y: number, z: number, rng: () => number): void {
  // Queue the sand directly above the broken block even when no plant sits in between.
  // This was the missing path that left unsupported sand floating until another edit.
  scheduleFallingSand(state, x, y + 1, z);
  // Uproot consecutive plants sitting on the removed support (including cactus stacks).
  // Each removed plant dirties its chunk, so its visible mesh is rebuilt on the next frame.
  let plantY = y + 1;
  for (let count = 0; count < 8 && plantY < WORLD_H; count++, plantY++) {
    const plant = blockAt(state.blocks, x, plantY, z);
    if (!isDecorationBlock(plant) && plant !== CACTUS) break;
    setWorldBlock(state, x, plantY, z, AIR);
    const drop = plantSupportDrop(plant);
    if (drop !== AIR) spawnDrop(state, world, drop, x, plantY, z, rng);
  }
  scheduleFallingSand(state, x, plantY, z);
}

function simulateFallingSand(state: ModdcraftState): void {
  if (state.fallingSand.length === 0) return;
  // Lower blocks update first, making an entire unsupported column collapse as one
  // visually coherent cascade. Falling blocks live in this queue until they settle.
  const queued = state.fallingSand.slice().sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
  state.fallingSand = [];
  const remaining: FallingSand[] = [];
  for (const sand of queued) {
    const x = sand.x, y = sand.y, z = sand.z;
    const belowY = y - 1;
    const progress = Math.min(1, (sand.progress || 0) + 0.12); // ~2.4 voxel steps per second
    if (belowY > 0 && isNonSolidBlock(blockAt(state.blocks, x, belowY, z))) {
      // Keep falling through air, water and plants. Clear fragile decorations in its path.
      const belowType = blockAt(state.blocks, x, belowY, z);
      if (isDecorationBlock(belowType) || belowType === CACTUS) setWorldBlock(state, x, belowY, z, AIR, false);
      if (progress < 1) {
        remaining.push({ x, y, z, progress, block: sand.block, displacedWater: sand.displacedWater });
      } else {
        // At each voxel boundary, advance the visual entity down one cell. No world block
        // is placed until support is reached, so no floating/intermediate solid block appears.
        remaining.push({ x, y: belowY, z, progress: 0, block: sand.block, displacedWater: sand.displacedWater });
      }
      continue;
    }

    // The sand has reached ground or a solid support. A collision may have been built
    // where the original column stood while it was falling, so search upward safely.
    let landY = Math.max(1, y);
    if (!isNonSolidBlock(blockAt(state.blocks, x, landY, z))) {
      let found = false;
      for (let candidate = landY + 1; candidate < WORLD_H - 1; candidate++) {
        if (isNonSolidBlock(blockAt(state.blocks, x, candidate, z)) && !isNonSolidBlock(blockAt(state.blocks, x, candidate - 1, z))) {
          landY = candidate; found = true; break;
        }
      }
      if (!found) continue;
    }
    setWorldBlock(state, x, landY, z, sand.block, false);
    // If the settled voxel now supports another queued sand segment, the next segment
    // will independently stop on top of it on a later tick.
  }
  const all = [...remaining, ...state.fallingSand].sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
  const unique = new Map<string, FallingSand>();
  for (const sand of all) {
    const key = `${sand.x},${sand.y},${sand.z}`;
    const old = unique.get(key);
    if (!old || sand.progress > old.progress) unique.set(key, sand);
  }
  state.fallingSand = Array.from(unique.values());
}

const MAX_FLOWING_WATER_CELLS = 128;
const WATER_FLOW_CELLS_PER_PULSE = 8;

function queueFlowCell(state: ModdcraftState, x: number, y: number, z: number, distance: number, level: number, falling = false): void {
  if (!inside(x, y, z) || distance > 8 || level > 3) return;
  const type = blockAt(state.blocks, x, y, z);
  if (type !== AIR && !isDecorationBlock(type)) return;
  const key = `${x},${y},${z}`;
  const existingIndex = state.flowingWater.findIndex((entry) => `${entry.x},${entry.y},${entry.z}` === key);
  if (existingIndex >= 0) {
    const existing = state.flowingWater[existingIndex];
    if (distance < existing.distance || (distance === existing.distance && level < existing.level) || (falling && !existing.falling)) {
      state.flowingWater[existingIndex] = {
        ...existing,
        distance: Math.min(existing.distance, distance),
        level: falling ? 0 : Math.min(existing.level, level),
        falling: falling || existing.falling,
      };
    }
    return;
  }
  if (state.flowingWater.length >= MAX_FLOWING_WATER_CELLS) return;
  state.flowingWater.push({ x, y, z, distance, level: falling ? 0 : level, falling });
}

function scheduleWaterFlow(state: ModdcraftState, x: number, y: number, z: number): void {
  // When a block is opened beside water, let gravity take the first route before surface spread.
  // The frontier is deliberately bounded: digging beside an ocean must not flood the whole map.
  const type = blockAt(state.blocks, x, y, z);
  if (type !== AIR && !isDecorationBlock(type)) return;
  // Gravity has priority only when the source water is above this cell. Water below
  // a newly opened cell must never be interpreted as a vertical source (that made water rise).
  if (isWaterBlockType(blockAt(state.blocks, x, y + 1, z))) {
    queueFlowCell(state, x, y, z, 0, 0, true);
    return;
  }
  const sideSource = isWaterBlockType(blockAt(state.blocks, x + 1, y, z)) ||
    isWaterBlockType(blockAt(state.blocks, x - 1, y, z)) ||
    isWaterBlockType(blockAt(state.blocks, x, y, z + 1)) ||
    isWaterBlockType(blockAt(state.blocks, x, y, z - 1));
  if (sideSource) queueFlowCell(state, x, y, z, 0, 1, false);
}

function simulateWaterFlow(state: ModdcraftState): void {
  // Four-tick pulses are responsive enough to read as flowing water while keeping the
  // authoritative deterministic simulation bounded on busy multiplayer rooms.
  if (state.flowingWater.length === 0 || state.time % 4 !== 0) return;
  const queued = state.flowingWater.slice().sort((a, b) => a.distance - b.distance || b.y - a.y || a.x - b.x || a.z - b.z);
  const next = new Map<string, FlowingWater>();
  const keep = (entry: FlowingWater) => {
    const key = `${entry.x},${entry.y},${entry.z}`;
    const old = next.get(key);
    if (!old && next.size >= MAX_FLOWING_WATER_CELLS) return;
    if (!old || entry.distance < old.distance || (entry.distance === old.distance && entry.level < old.level) || (entry.falling && !old.falling)) {
      next.set(key, entry);
    }
  };
  let processed = 0;
  for (const cell of queued) {
    if (processed >= WATER_FLOW_CELLS_PER_PULSE || next.size >= MAX_FLOWING_WATER_CELLS) { keep(cell); continue; }
    const type = blockAt(state.blocks, cell.x, cell.y, cell.z);
    if (type !== AIR && !isDecorationBlock(type)) continue;
    const waterAbove = isWaterBlockType(blockAt(state.blocks, cell.x, cell.y + 1, cell.z));
    const waterBeside = isWaterBlockType(blockAt(state.blocks, cell.x + 1, cell.y, cell.z)) ||
      isWaterBlockType(blockAt(state.blocks, cell.x - 1, cell.y, cell.z)) ||
      isWaterBlockType(blockAt(state.blocks, cell.x, cell.y, cell.z + 1)) ||
      isWaterBlockType(blockAt(state.blocks, cell.x, cell.y, cell.z - 1));
    // A water voxel below the target is not a source for filling the cell above it.
    // Re-check at processing time too, so stale queued cells cannot make water climb.
    if (!waterAbove && !waterBeside) continue;
    // Falling columns stay full height. Only water that has landed on a solid surface
    // loses level as it spreads horizontally, which avoids the old staircase of half-blocks.
    const effectiveLevel = cell.falling ? 0 : Math.min(3, Math.max(cell.level, Math.floor(cell.distance / 2)));
    const flowType = effectiveLevel <= 0 ? WATER : effectiveLevel === 1 ? FLOWING_WATER_75 : effectiveLevel === 2 ? FLOWING_WATER_50 : FLOWING_WATER_25;
    setWorldBlock(state, cell.x, cell.y, cell.z, flowType);
    processed++;
    if (cell.distance >= 8) continue;
    const below: [number, number, number] = [cell.x, cell.y - 1, cell.z];
    const belowType = blockAt(state.blocks, below[0], below[1], below[2]);
    if (belowType === AIR || isDecorationBlock(belowType)) {
      // Downward water carries full-height volume; distance is only a simulation safety bound.
      keep({ x: below[0], y: below[1], z: below[2], distance: cell.distance + 1, level: 0, falling: true });
      continue;
    }
    // Supported water forms a narrow runnel. Stable coordinate hashing selects directions,
    // so replay/rollback generates the same result on every peer.
    const horizontals: [number, number, number][] = [
      [cell.x - 1, cell.y, cell.z], [cell.x, cell.y, cell.z - 1],
      [cell.x, cell.y, cell.z + 1], [cell.x + 1, cell.y, cell.z],
    ];
    const start = Math.abs((cell.x * 31 + cell.z * 17 + cell.distance * 13) | 0) % 4;
    const nextLevel = Math.max(1, effectiveLevel + 1);
    const choices = nextLevel <= 2 ? 2 : 1;
    for (let step = 0; step < choices; step++) {
      const [x, y, z] = horizontals[(start + step) % 4];
      if (!inside(x, y, z)) continue;
      const targetType = blockAt(state.blocks, x, y, z);
      if ((targetType === AIR || isDecorationBlock(targetType)) && nextLevel <= 3) {
        keep({ x, y, z, distance: cell.distance + 1, level: nextLevel, falling: false });
      }
    }
  }
  state.flowingWater = Array.from(next.values())
    .sort((a, b) => a.distance - b.distance || b.y - a.y || a.x - b.x || a.z - b.z)
    .slice(0, MAX_FLOWING_WATER_CELLS);
}

function solidAt(blocks: TerrainWorld, _x: number, y: number, _z: number): boolean {
  if (y < 0) return true;
  if (y >= WORLD_H) return false;
  return !isNonSolidBlock(blockAt(blocks, _x, y, _z));
}

function canOccupy(blocks: TerrainWorld, x: number, y: number, z: number, height = PLAYER_HEIGHT): boolean {
  const minX = Math.floor(x - PLAYER_RADIUS + 0.001);
  const maxX = Math.floor(x + PLAYER_RADIUS - 0.001);
  const minZ = Math.floor(z - PLAYER_RADIUS + 0.001);
  const maxZ = Math.floor(z + PLAYER_RADIUS - 0.001);
  const minY = Math.floor(y + 0.001);
  const maxY = Math.floor(y + height - 0.001);
  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (solidAt(blocks, bx, by, bz)) return false;
      }
    }
  }
  return true;
}

function setNotice(p: Player, message: string, time: number): void {
  p.notice = message;
  p.noticeUntil = time + TICK_RATE * 3;
}

function itemCount(p: Player, item: number): number {
  let total = 0;
  for (let i = 0; i < p.slots.length; i++) {
    if (p.slots[i] === item) total += p.counts[i];
  }
  return total;
}

function addItem(p: Player, item: number, amount: number): number {
  let remaining = amount;
  for (let i = 0; i < p.slots.length && remaining > 0; i++) {
    if (p.slots[i] === item && p.counts[i] < MAX_STACK) {
      const added = Math.min(remaining, MAX_STACK - p.counts[i]);
      p.counts[i] += added;
      remaining -= added;
    }
  }
  for (let i = 0; i < p.slots.length && remaining > 0; i++) {
    if (p.slots[i] === AIR || p.counts[i] <= 0) {
      const added = Math.min(remaining, MAX_STACK);
      p.slots[i] = item;
      p.counts[i] = added;
      remaining -= added;
    }
  }
  return remaining;
}

function removeItem(p: Player, item: number, amount: number): boolean {
  if (itemCount(p, item) < amount) return false;
  let remaining = amount;
  for (let i = 0; i < p.slots.length && remaining > 0; i++) {
    if (p.slots[i] !== item) continue;
    const taken = Math.min(remaining, p.counts[i]);
    p.counts[i] -= taken;
    remaining -= taken;
    if (p.counts[i] <= 0) {
      p.counts[i] = 0;
      p.slots[i] = AIR;
    }
  }
  return remaining === 0;
}

function hasOutputSpace(p: Player, output: number, amount: number, ingredients: { item: number; count: number }[]): boolean {
  const slots = [...p.slots];
  const counts = [...p.counts];
  for (const ingredient of ingredients) {
    let remaining = ingredient.count;
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      if (slots[i] !== ingredient.item) continue;
      const taken = Math.min(remaining, counts[i]);
      counts[i] -= taken;
      remaining -= taken;
      if (counts[i] <= 0) { counts[i] = 0; slots[i] = AIR; }
    }
    if (remaining > 0) return false;
  }
  let room = 0;
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] === output) room += MAX_STACK - counts[i];
    else if (slots[i] === AIR || counts[i] <= 0) room += MAX_STACK;
  }
  return room >= amount;
}

function planksForLog(item: number): number {
  if (item === BIRCH_LOG) return BIRCH_PLANKS;
  if (item === PINE_LOG) return PINE_PLANKS;
  if (item === MANGROVE_LOG) return MANGROVE_PLANKS;
  if (item === ACACIA_LOG) return ACACIA_PLANKS;
  if (item === CHERRY_LOG) return CHERRY_PLANKS;
  if (item === REDWOOD_LOG) return REDWOOD_PLANKS;
  if (item === DARK_OAK_LOG) return DARK_OAK_PLANKS;
  if (item === BAMBOO) return BAMBOO_PLANKS;
  return PLANKS;
}
const WOOD_LOG_TYPES = [LOG, BIRCH_LOG, PINE_LOG, MANGROVE_LOG, ACACIA_LOG, CHERRY_LOG, REDWOOD_LOG, DARK_OAK_LOG, BAMBOO];
const WOOD_PLANK_TYPES = [PLANKS, BIRCH_PLANKS, PINE_PLANKS, MANGROVE_PLANKS, ACACIA_PLANKS, CHERRY_PLANKS, BAMBOO_PLANKS, REDWOOD_PLANKS, DARK_OAK_PLANKS];

function selectedItem(p: Player): number {
  return p.slots[p.selected] || AIR;
}

function craft(p: Player, recipe: number, time: number): void {
  let crafts = 0;
  // One crafting-button press repeats the recipe while ingredients and output room remain.
  // This makes 4 logs yield 16 planks instead of consuming the stack for only 4 planks.
  for (let attempt = 0; attempt < 36 * MAX_STACK; attempt++) {
    let made = false;
    if (recipe === 1 && WOOD_LOG_TYPES.some((log) => itemCount(p, log) > 0 && hasOutputSpace(p, planksForLog(log), 4, [{ item: log, count: 1 }]))) {
      const log = WOOD_LOG_TYPES.find((candidate) => itemCount(p, candidate) > 0 && hasOutputSpace(p, planksForLog(candidate), 4, [{ item: candidate, count: 1 }]));
      if (log !== undefined) { removeItem(p, log, 1); addItem(p, planksForLog(log), 4); made = true; }
    } else if (recipe === 2 && WOOD_PLANK_TYPES.some((plank) => itemCount(p, plank) >= 2 && hasOutputSpace(p, STICKS, 4, [{ item: plank, count: 2 }]))) {
      const plank = WOOD_PLANK_TYPES.find((candidate) => itemCount(p, candidate) >= 2 && hasOutputSpace(p, STICKS, 4, [{ item: candidate, count: 2 }]));
      if (plank !== undefined) { removeItem(p, plank, 2); addItem(p, STICKS, 4); made = true; }
    } else if (recipe === 3 && WOOD_PLANK_TYPES.some((plank) => itemCount(p, plank) >= 4 && hasOutputSpace(p, CRAFTING_TABLE, 1, [{ item: plank, count: 4 }]))) {
      const plank = WOOD_PLANK_TYPES.find((candidate) => itemCount(p, candidate) >= 4 && hasOutputSpace(p, CRAFTING_TABLE, 1, [{ item: candidate, count: 4 }]));
      if (plank !== undefined) { removeItem(p, plank, 4); addItem(p, CRAFTING_TABLE, 1); made = true; }
    } else if (recipe === 4 && WOOD_PLANK_TYPES.some((plank) => itemCount(p, plank) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, WOODEN_PICKAXE, 1, [{ item: plank, count: 3 }, { item: STICKS, count: 2 }]))) {
      const plank = WOOD_PLANK_TYPES.find((candidate) => itemCount(p, candidate) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, WOODEN_PICKAXE, 1, [{ item: candidate, count: 3 }, { item: STICKS, count: 2 }]));
      if (plank !== undefined) { removeItem(p, plank, 3); removeItem(p, STICKS, 2); addItem(p, WOODEN_PICKAXE, 1); made = true; }
    } else if (recipe === 5 && itemCount(p, COBBLESTONE) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, STONE_PICKAXE, 1, [{ item: COBBLESTONE, count: 3 }, { item: STICKS, count: 2 }])) {
      removeItem(p, COBBLESTONE, 3); removeItem(p, STICKS, 2); addItem(p, STONE_PICKAXE, 1); made = true;
    } else if (recipe === 6 && itemCount(p, COAL) >= 1 && itemCount(p, STICKS) >= 1 && hasOutputSpace(p, TORCH, 4, [{ item: COAL, count: 1 }, { item: STICKS, count: 1 }])) {
      removeItem(p, COAL, 1); removeItem(p, STICKS, 1); addItem(p, TORCH, 4); made = true;
    } else if (recipe === 7 && itemCount(p, SAND) >= 4 && hasOutputSpace(p, SANDSTONE, 4, [{ item: SAND, count: 4 }])) {
      removeItem(p, SAND, 4); addItem(p, SANDSTONE, 4); made = true;
    } else if (recipe === 8 && itemCount(p, COBBLESTONE) >= 4 && hasOutputSpace(p, STONE_BRICKS, 4, [{ item: COBBLESTONE, count: 4 }])) {
      removeItem(p, COBBLESTONE, 4); addItem(p, STONE_BRICKS, 4); made = true;
    } else if (recipe === 9 && itemCount(p, COBBLESTONE) >= 8 && hasOutputSpace(p, FURNACE, 1, [{ item: COBBLESTONE, count: 8 }])) {
      removeItem(p, COBBLESTONE, 8); addItem(p, FURNACE, 1); made = true;
    } else if (recipe === 10 && itemCount(p, TUFF) >= 4 && hasOutputSpace(p, TUFF_BRICKS, 4, [{ item: TUFF, count: 4 }])) {
      removeItem(p, TUFF, 4); addItem(p, TUFF_BRICKS, 4); made = true;
    } else if (recipe === 11 && itemCount(p, REDWOOD_LOG) > 0 && hasOutputSpace(p, REDWOOD_PLANKS, 4, [{ item: REDWOOD_LOG, count: 1 }])) {
      removeItem(p, REDWOOD_LOG, 1); addItem(p, REDWOOD_PLANKS, 4); made = true;
    } else if (recipe === 12 && itemCount(p, CRYSTAL) >= 1 && hasOutputSpace(p, QUARTZ, 4, [{ item: CRYSTAL, count: 1 }])) {
      removeItem(p, CRYSTAL, 1); addItem(p, QUARTZ, 4); made = true;
    } else if (recipe === 13 && itemCount(p, COPPER_INGOT_ITEM) >= 4 && hasOutputSpace(p, COPPER_BLOCK_TYPE, 1, [{ item: COPPER_INGOT_ITEM, count: 4 }])) {
      removeItem(p, COPPER_INGOT_ITEM, 4); addItem(p, COPPER_BLOCK_TYPE, 1); made = true;
    } else if (recipe === 14 && itemCount(p, ICE) >= 4 && hasOutputSpace(p, BLUE_ICE, 4, [{ item: ICE, count: 4 }])) {
      removeItem(p, ICE, 4); addItem(p, BLUE_ICE, 4); made = true;
    } else if (recipe === 15 && itemCount(p, RAW_IRON) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, IRON_PICKAXE, 1, [{ item: RAW_IRON, count: 3 }, { item: STICKS, count: 2 }])) {
      removeItem(p, RAW_IRON, 3); removeItem(p, STICKS, 2); addItem(p, IRON_PICKAXE, 1); made = true;
    } else if (recipe === 16 && itemCount(p, RAW_TIN) >= 2 && hasOutputSpace(p, TIN_INGOT, 1, [{ item: RAW_TIN, count: 2 }])) {
      removeItem(p, RAW_TIN, 2); addItem(p, TIN_INGOT, 1); made = true;
    } else if (recipe === 17 && itemCount(p, DEEPSLATE) >= 4 && hasOutputSpace(p, DEEPSLATE_BRICKS, 4, [{ item: DEEPSLATE, count: 4 }])) {
      removeItem(p, DEEPSLATE, 4); addItem(p, DEEPSLATE_BRICKS, 4); made = true;
    } else if (recipe === 18 && itemCount(p, HONEYCOMB) >= 3 && hasOutputSpace(p, HONEY_BOTTLE, 1, [{ item: HONEYCOMB, count: 3 }])) {
      removeItem(p, HONEYCOMB, 3); addItem(p, HONEY_BOTTLE, 1); made = true;
    } else if (recipe === 19 && itemCount(p, RAW_MUTTON) >= 1 && itemCount(p, HONEY_BOTTLE) >= 1 && hasOutputSpace(p, DOG_TREAT, 2, [{ item: RAW_MUTTON, count: 1 }, { item: HONEY_BOTTLE, count: 1 }])) {
      removeItem(p, RAW_MUTTON, 1); removeItem(p, HONEY_BOTTLE, 1); addItem(p, DOG_TREAT, 2); made = true;
    } else if (recipe === 20 && itemCount(p, TIN_INGOT) >= 4 && hasOutputSpace(p, TIN_BLOCK, 1, [{ item: TIN_INGOT, count: 4 }])) {
      removeItem(p, TIN_INGOT, 4); addItem(p, TIN_BLOCK, 1); made = true;
    } else if (recipe === 21 && itemCount(p, PLANKS) >= 4 && hasOutputSpace(p, MOSSY_OAK_PLANKS_BLOCK, 4, [{ item: PLANKS, count: 4 }])) {
      removeItem(p, PLANKS, 4); addItem(p, MOSSY_OAK_PLANKS_BLOCK, 4); made = true;
    } else if (recipe === 22 && itemCount(p, DEEPSLATE) >= 4 && hasOutputSpace(p, SLATE_TILES_BLOCK, 4, [{ item: DEEPSLATE, count: 4 }])) {
      removeItem(p, DEEPSLATE, 4); addItem(p, SLATE_TILES_BLOCK, 4); made = true;
    } else if (recipe === 23 && itemCount(p, PINE_LEAVES) >= 4 && hasOutputSpace(p, SNOW_PINE_LEAVES, 4, [{ item: PINE_LEAVES, count: 4 }])) {
      removeItem(p, PINE_LEAVES, 4); addItem(p, SNOW_PINE_LEAVES, 4); made = true;
    } else if (recipe === 24 && itemCount(p, ICE) >= 4 && hasOutputSpace(p, ICE_BRICKS, 4, [{ item: ICE, count: 4 }])) {
      removeItem(p, ICE, 4); addItem(p, ICE_BRICKS, 4); made = true;
    } else if (recipe === 25 && itemCount(p, SNOW) >= 4 && hasOutputSpace(p, PACKED_SNOW, 1, [{ item: SNOW, count: 4 }])) {
      removeItem(p, SNOW, 4); addItem(p, PACKED_SNOW, 1); made = true;
    } else if (recipe === 26 && itemCount(p, COPPER_INGOT_ITEM) >= 2 && itemCount(p, COAL) >= 1 && hasOutputSpace(p, COPPER_LANTERN, 1, [{ item: COPPER_INGOT_ITEM, count: 2 }, { item: COAL, count: 1 }])) {
      removeItem(p, COPPER_INGOT_ITEM, 2); removeItem(p, COAL, 1); addItem(p, COPPER_LANTERN, 1); made = true;
    } else if (recipe === 27 && itemCount(p, DIRT) >= 2 && itemCount(p, SNOW) >= 1 && hasOutputSpace(p, FROZEN_DIRT, 2, [{ item: DIRT, count: 2 }, { item: SNOW, count: 1 }])) {
      removeItem(p, DIRT, 2); removeItem(p, SNOW, 1); addItem(p, FROZEN_DIRT, 2); made = true;
    } else if (recipe === 28 && itemCount(p, COPPER_INGOT_ITEM) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, COPPER_PICKAXE, 1, [{ item: COPPER_INGOT_ITEM, count: 3 }, { item: STICKS, count: 2 }])) {
      removeItem(p, COPPER_INGOT_ITEM, 3); removeItem(p, STICKS, 2); addItem(p, COPPER_PICKAXE, 1); made = true;
    } else if (recipe === 29 && itemCount(p, COPPER_INGOT_ITEM) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, COPPER_AXE, 1, [{ item: COPPER_INGOT_ITEM, count: 3 }, { item: STICKS, count: 2 }])) {
      removeItem(p, COPPER_INGOT_ITEM, 3); removeItem(p, STICKS, 2); addItem(p, COPPER_AXE, 1); made = true;
    } else if (recipe === 30 && itemCount(p, STICKS) >= 3 && itemCount(p, TIN_INGOT) >= 1 && hasOutputSpace(p, FISHING_ROD, 1, [{ item: STICKS, count: 3 }, { item: TIN_INGOT, count: 1 }])) {
      removeItem(p, STICKS, 3); removeItem(p, TIN_INGOT, 1); addItem(p, FISHING_ROD, 1); made = true;
    } else if (recipe === 31 && itemCount(p, PACKED_SNOW) >= 4 && hasOutputSpace(p, SNOW_BRICKS, 4, [{ item: PACKED_SNOW, count: 4 }])) {
      removeItem(p, PACKED_SNOW, 4); addItem(p, SNOW_BRICKS, 4); made = true;
    } else if (recipe === 32 && itemCount(p, COPPER_INGOT_ITEM) >= 2 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, SNOW_SHOVEL, 1, [{ item: COPPER_INGOT_ITEM, count: 2 }, { item: STICKS, count: 2 }])) {
      removeItem(p, COPPER_INGOT_ITEM, 2); removeItem(p, STICKS, 2); addItem(p, SNOW_SHOVEL, 1); made = true;
    } else if (recipe === 33 && itemCount(p, BLUEBERRY_ITEM) >= 2 && itemCount(p, HONEY_BOTTLE) >= 1 && hasOutputSpace(p, BERRY_SYRUP, 1, [{ item: BLUEBERRY_ITEM, count: 2 }, { item: HONEY_BOTTLE, count: 1 }])) {
      removeItem(p, BLUEBERRY_ITEM, 2); removeItem(p, HONEY_BOTTLE, 1); addItem(p, BERRY_SYRUP, 1); made = true;
    }
    if (!made) break;
    crafts++;
  }
  setNotice(p, crafts > 0 ? (crafts > 1 ? `Crafted ${crafts} times!` : 'Crafted!') : 'Need materials and inventory space', time);
}

type CraftGridRecipe = { item: number; amount: number; consumed: number[] };
function getCraftGridRecipe(p: Player): CraftGridRecipe | null {
  const grid = p.craftingTableOpen ? p.craftSlots.slice(0, 9) : p.craftSlots.slice(0, 4);
  const occupied = grid.map((item, index) => item > 0 ? index : -1).filter((index) => index >= 0);
  if (occupied.length === 1 && WOOD_LOG_TYPES.includes(grid[occupied[0]])) {
    return { item: planksForLog(grid[occupied[0]]), amount: 4, consumed: [occupied[0]] };
  }

  if (occupied.length === 1 && grid[occupied[0]] === SUSPICIOUS_SAND) return { item: BEETROOT_SEEDS, amount: 2, consumed: [occupied[0]] };
  if (occupied.length === 4 && grid.every((item) => item === TUFF)) return { item: TUFF_BRICKS, amount: 4, consumed: occupied };

  // A 2×2 square of planks crafts a table in either grid size.
  const squareStarts = p.craftingTableOpen ? [0, 1, 3, 4] : [0];
  for (const topLeft of squareStarts) {
    const row = p.craftingTableOpen ? Math.floor(topLeft / 3) : 0;
    const col = p.craftingTableOpen ? topLeft % 3 : 0;
    const indices = p.craftingTableOpen
      ? [row * 3 + col, row * 3 + col + 1, (row + 1) * 3 + col, (row + 1) * 3 + col + 1]
      : [0, 1, 2, 3];
    if (indices.every((index) => WOOD_PLANK_TYPES.includes(grid[index])) && new Set(indices.map((index) => grid[index])).size === 1 && occupied.length === 4 && indices.every((index) => occupied.includes(index))) {
      return { item: CRAFTING_TABLE, amount: 1, consumed: indices };
    }
  }

  if (occupied.length === 2 && occupied.every((index) => WOOD_PLANK_TYPES.includes(grid[index])) && grid[occupied[0]] === grid[occupied[1]]) {
    const a = occupied[0], b = occupied[1];
    const width = p.craftingTableOpen ? 3 : 2;
    const adjacent = (Math.floor(a / width) === Math.floor(b / width) && Math.abs(a - b) === 1) || Math.abs(a - b) === width;
    if (adjacent) return { item: STICKS, amount: 4, consumed: occupied };
  }

  if (occupied.length === 2 && p.craftCounts.some((count) => count > 0)) {
    const width = p.craftingTableOpen ? 3 : 2;
    const coalIndex = occupied.find((index) => grid[index] === COAL);
    const stickIndex = occupied.find((index) => grid[index] === STICKS);
    if (coalIndex !== undefined && stickIndex !== undefined && Math.abs(coalIndex - stickIndex) === width && Math.floor(coalIndex / width) < Math.floor(stickIndex / width)) {
      return { item: TORCH, amount: 4, consumed: [coalIndex, stickIndex] };
    }
  }

  if (occupied.length === 4) {
    const squareStarts = p.craftingTableOpen ? [0, 1, 3, 4] : [0];
    for (const topLeft of squareStarts) {
      const row = p.craftingTableOpen ? Math.floor(topLeft / 3) : 0;
      const col = p.craftingTableOpen ? topLeft % 3 : 0;
      const indices = p.craftingTableOpen
        ? [row * 3 + col, row * 3 + col + 1, (row + 1) * 3 + col, (row + 1) * 3 + col + 1]
        : [0, 1, 2, 3];
      if (!indices.every((index) => occupied.includes(index))) continue;
      if (indices.every((index) => grid[index] === COBBLESTONE)) return { item: STONE_BRICKS, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === STONE_BRICKS)) return { item: CRACKED_STONE_BRICKS, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === SAND)) return { item: SANDSTONE, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === CRYSTAL)) return { item: QUARTZ, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === COPPER_INGOT_ITEM)) return { item: COPPER_BLOCK_TYPE, amount: 1, consumed: indices };
      if (indices.every((index) => grid[index] === ICE)) return { item: BLUE_ICE, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === DEEPSLATE)) return { item: DEEPSLATE_BRICKS, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === SANDSTONE)) return { item: SMOOTH_SANDSTONE, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === BASALT)) return { item: POLISHED_BASALT, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === MARBLE)) return { item: MARBLE_BRICKS, amount: 4, consumed: indices };
      if (indices.every((index) => grid[index] === ICE)) return { item: PACKED_ICE, amount: 1, consumed: indices };
      if (indices.every((index) => grid[index] === TIN_INGOT)) return { item: TIN_BLOCK, amount: 1, consumed: indices };
      if (indices.every((index) => grid[index] === CLAY)) return { item: TERRACOTTA, amount: 4, consumed: indices };
      if (indices.filter((index) => grid[index] === COBBLESTONE).length === 3 && indices.filter((index) => grid[index] === MOSS).length === 1) return { item: MOSSY_COBBLESTONE, amount: 4, consumed: indices };
      if (indices.filter((index) => grid[index] === PRISMARINE).length === 3 && indices.filter((index) => grid[index] === SALT_CRYSTAL).length === 1) return { item: SEA_LANTERN, amount: 1, consumed: indices };
    }
  }

  if (occupied.length === 3 && occupied.every((index) => grid[index] === HONEYCOMB)) {
    const width = p.craftingTableOpen ? 3 : 2;
    const row = occupied.map((index) => Math.floor(index / width));
    const col = occupied.map((index) => index % width);
    const horizontal = row.every((value) => value === row[0]) && Math.max(...col) - Math.min(...col) === 2;
    const vertical = col.every((value) => value === col[0]) && Math.max(...row) - Math.min(...row) === 2;
    if (horizontal || vertical) return { item: HONEY_BOTTLE, amount: 1, consumed: occupied };
  }

  if (occupied.length === 2 && occupied.some((index) => grid[index] === RAW_MUTTON) && occupied.some((index) => grid[index] === HONEY_BOTTLE)) {
    const [a, b] = occupied; const width = p.craftingTableOpen ? 3 : 2;
    const adjacent = (Math.floor(a / width) === Math.floor(b / width) && Math.abs(a - b) === 1) || Math.abs(a - b) === width;
    if (adjacent) return { item: DOG_TREAT, amount: 2, consumed: occupied };
  }

  if (p.craftingTableOpen && occupied.length === 9 && grid.every((item) => item === ICE)) return { item: PACKED_ICE, amount: 1, consumed: occupied };

  if (p.craftingTableOpen && occupied.length === 5) {
    const brickCorners = [0, 2, 6, 8];
    if (brickCorners.every((index) => grid[index] === STONE_BRICKS) && grid[4] === MOSS_BLOCK && occupied.every((index) => brickCorners.includes(index) || index === 4)) {
      return { item: MOSSY_BRICKS, amount: 4, consumed: [...brickCorners, 4] };
    }
  }

  if (p.craftingTableOpen && occupied.length === 8) {
    const ring = [0, 1, 2, 3, 5, 6, 7, 8];
    if (ring.every((index) => grid[index] === COBBLESTONE) && (grid[4] || AIR) === AIR) {
      return { item: FURNACE, amount: 1, consumed: ring };
    }
  }

  if (p.craftingTableOpen && occupied.length === 5) {
    const woodPick = WOOD_PLANK_TYPES.includes(grid[0]) && grid[1] === grid[0] && grid[2] === grid[0] && grid[4] === STICKS && grid[7] === STICKS;
    const stonePick = grid[0] === COBBLESTONE && grid[1] === COBBLESTONE && grid[2] === COBBLESTONE && grid[4] === STICKS && grid[7] === STICKS;
    const ironPick = grid[0] === RAW_IRON && grid[1] === RAW_IRON && grid[2] === RAW_IRON && grid[4] === STICKS && grid[7] === STICKS;
    if (woodPick) return { item: WOODEN_PICKAXE, amount: 1, consumed: [0, 1, 2, 4, 7] };
    if (stonePick) return { item: STONE_PICKAXE, amount: 1, consumed: [0, 1, 2, 4, 7] };
    if (ironPick) return { item: IRON_PICKAXE, amount: 1, consumed: [0, 1, 2, 4, 7] };
  }
  return null;
}

function returnCraftGridToInventory(p: Player): boolean {
  let fullyReturned = true;
  for (let i = 0; i < p.craftSlots.length; i++) {
    const item = p.craftSlots[i] || AIR;
    const count = p.craftCounts[i] || 0;
    if (item !== AIR && count > 0) {
      const remaining = addItem(p, item, count);
      if (remaining > 0) {
        // Keep any overflow in the table grid rather than deleting items when the
        // inventory is full. The table stays open so the player can free a slot.
        p.craftSlots[i] = item;
        p.craftCounts[i] = remaining;
        fullyReturned = false;
        continue;
      }
    }
    p.craftSlots[i] = AIR;
    p.craftCounts[i] = 0;
  }
  return fullyReturned;
}

function applyInventoryAction(p: Player, from: number, to: number, mode: number, time: number): void {
  // Normal inventory: slots 0–35, 2×2 grid 36–39, result 40.
  // At a crafting table: slots 0–35, 3×3 grid 36–44, result 45.
  const outputAddress = p.craftingTableOpen ? 45 : 40;
  const maxGridAddress = p.craftingTableOpen ? 44 : 39;
  if (from === outputAddress) {
    const recipe = getCraftGridRecipe(p);
    const runs = recipe ? Math.min(...recipe.consumed.map((index) => Math.max(0, Math.floor(p.craftCounts[index] || 0)))) : 0;
    const outputAmount = recipe ? recipe.amount * runs : 0;
    if (!recipe || runs <= 0 || !hasOutputSpace(p, recipe.item, outputAmount, [])) {
      setNotice(p, recipe && runs > 0 ? 'Inventory full' : `No matching ${p.craftingTableOpen ? '3×3' : '2×2'} recipe`, time);
      return;
    }
    addItem(p, recipe.item, outputAmount);
    // Each run consumes one item from every occupied ingredient cell. A stack of four logs
    // in one cell therefore makes 4 × 4 planks; four stacks of recipe ingredients repeat similarly.
    for (const index of recipe.consumed) {
      p.craftCounts[index] = Math.max(0, (p.craftCounts[index] || 0) - runs);
      if (p.craftCounts[index] === 0) p.craftSlots[index] = AIR;
    }
    setNotice(p, runs > 1 ? `Crafted ${runs} times!` : 'Crafted!', time);
    return;
  }
  if (from < 0 || from > maxGridAddress || to < 0 || to > maxGridAddress || from === to || to === outputAddress) return;
  const fromInventory = from < 36, toInventory = to < 36;
  const fromIndex = fromInventory ? from : from - 36;
  const toIndex = toInventory ? to : to - 36;
  const fromSlots = fromInventory ? p.slots : p.craftSlots;
  const fromCounts = fromInventory ? p.counts : p.craftCounts;
  const toSlots = toInventory ? p.slots : p.craftSlots;
  const toCounts = toInventory ? p.counts : p.craftCounts;
  if (!fromSlots[fromIndex] || fromCounts[fromIndex] <= 0) return;

  // A click-selection transfer sends one item at a time. Drag-and-drop passes mode=0
  // and retains the familiar whole-stack movement behavior.
  if (mode === 1) {
    const item = fromSlots[fromIndex];
    const destinationItem = toSlots[toIndex] || AIR;
    const destinationCount = toCounts[toIndex] || 0;
    if (destinationItem !== AIR && destinationItem !== item) return;
    if (destinationCount >= MAX_STACK) return;
    toSlots[toIndex] = item;
    toCounts[toIndex] = destinationCount + 1;
    fromCounts[fromIndex]--;
    if (fromCounts[fromIndex] <= 0) { fromCounts[fromIndex] = 0; fromSlots[fromIndex] = AIR; }
    return;
  }

  if (!fromInventory && toInventory) {
    const item = fromSlots[fromIndex];
    const count = fromCounts[fromIndex];
    const moved = addItem(p, item, count);
    if (moved === 0) { fromSlots[fromIndex] = AIR; fromCounts[fromIndex] = 0; }
    else if (moved < count) fromCounts[fromIndex] = count - moved;
    return;
  }
  if (fromInventory && !toInventory) {
    const item = fromSlots[fromIndex];
    const count = fromCounts[fromIndex];
    const destinationItem = toSlots[toIndex] || AIR;
    const destinationCount = toCounts[toIndex] || 0;
    if (destinationItem !== AIR && destinationItem !== item) return;
    const room = destinationItem === AIR ? MAX_STACK : Math.max(0, MAX_STACK - destinationCount);
    if (room <= 0) return;
    const moved = Math.min(count, room);
    toSlots[toIndex] = item;
    toCounts[toIndex] = destinationCount + moved;
    fromCounts[fromIndex] -= moved;
    if (fromCounts[fromIndex] <= 0) { fromCounts[fromIndex] = 0; fromSlots[fromIndex] = AIR; }
    return;
  }
  if (fromInventory && toInventory && fromSlots[fromIndex] === toSlots[toIndex]) {
    const room = MAX_STACK - toCounts[toIndex];
    if (room > 0) {
      const moved = Math.min(room, fromCounts[fromIndex]);
      toCounts[toIndex] += moved; fromCounts[fromIndex] -= moved;
      if (fromCounts[fromIndex] <= 0) { fromCounts[fromIndex] = 0; fromSlots[fromIndex] = AIR; }
      return;
    }
  }
  const item = toSlots[toIndex], count = toCounts[toIndex];
  toSlots[toIndex] = fromSlots[fromIndex]; toCounts[toIndex] = fromCounts[fromIndex];
  fromSlots[fromIndex] = item; fromCounts[fromIndex] = count;
}

function traceBlock(state: ModdcraftState, p: Player): Hit | null {
  const ox = p.x;
  const oy = p.y + playerEyeHeight(p);
  const oz = p.z;
  const cp = Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * cp;
  const dy = Math.sin(p.pitch);
  const dz = -Math.cos(p.yaw) * cp;
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const stepX = dx < 0 ? -1 : 1;
  const stepY = dy < 0 ? -1 : 1;
  const stepZ = dz < 0 ? -1 : 1;
  const deltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
  const deltaZ = dz === 0 ? Infinity : Math.abs(1 / dz);
  let maxX = dx < 0 ? (ox - x) * deltaX : (x + 1 - ox) * deltaX;
  let maxY = dy < 0 ? (oy - y) * deltaY : (y + 1 - oy) * deltaY;
  let maxZ = dz < 0 ? (oz - z) * deltaZ : (z + 1 - oz) * deltaZ;

  for (let i = 0; i < 80; i++) {
    const previousX = x;
    const previousY = y;
    const previousZ = z;
    let distance: number;
    if (maxX <= maxY && maxX <= maxZ) {
      distance = maxX;
      maxX += deltaX;
      x += stepX;
    } else if (maxY <= maxX && maxY <= maxZ) {
      distance = maxY;
      maxY += deltaY;
      y += stepY;
    } else {
      distance = maxZ;
      maxZ += deltaZ;
      z += stepZ;
    }
    if (distance > REACH) return null;
    if (!inside(x, y, z)) continue;
    const type = blockAt(state.blocks, x, y, z);
    if (type !== AIR && !isWaterBlockType(type)) {
      return { x, y, z, placeX: previousX, placeY: previousY, placeZ: previousZ, type, distance };
    }
  }
  return null;
}

function canPlaceAt(state: ModdcraftState, p: Player, x: number, y: number, z: number): boolean {
  if (!inside(x, y, z) || !isNonSolidBlock(blockAt(state.blocks, x, y, z)) || y === 0) return false;
  // Never create a block inside any player's body.
  for (const id of Object.keys(state.players).sort()) {
    const other = state.players[id];
    const horizontal = Math.abs(x + 0.5 - other.x) < 0.78 && Math.abs(z + 0.5 - other.z) < 0.78;
    const vertical = y < other.y + playerHeight(other) && y + 1 > other.y;
    if (horizontal && vertical) return false;
  }
  return true;
}

function dropFor(block: number): number {
  if (block === SHORT_GRASS || block === TALL_GRASS) return AIR;
  if (block === GRASS) return DIRT;
  if (block === STONE) return COBBLESTONE;
  if (block === COAL_ORE) return COAL;
  if (block === IRON_ORE) return RAW_IRON;
  if (block === GOLD_ORE) return RAW_GOLD;
  if (block === GRANITE) return GRANITE;
  if (block === OBSIDIAN) return OBSIDIAN;
  if (block === DIAMOND_ORE) return DIAMOND;
  if (block === COPPER_ORE) return RAW_COPPER;
  if (block === CLAY) return CLAY_BALL;
  if (block === AMETHYST_ORE) return AMETHYST_SHARD;
  if (block === AMBER_ORE) return AMBER;
  if (block === CRYSTAL_ORE) return CRYSTAL;
  if (block === SALT_ORE) return SALT_CRYSTAL;
  if (block === TIN_ORE) return RAW_TIN;
  if (block === ROSE_QUARTZ_ORE) return ROSE_QUARTZ;
  if (block === DEEPSLATE) return DEEPSLATE;
  if (block === BEEHIVE) return HONEYCOMB;
  if (block === LAVA || block === MAGMA || block === MOSSY_MARBLE || block === DRIED_MUD || block === TUFF || block === TUFF_BRICKS || block === REDWOOD_LOG || block === REDWOOD_LEAVES || block === DRIPSTONE || block === POINTED_DRIPSTONE || block === MANGROVE_ROOTS || block === GLOW_LICHEN || block === SCULK || block === SCULK_SENSOR || block === SUSPICIOUS_SAND || block === CHISELED_STONE || block === COPPER_GRATE || block === AMETHYST_CLUSTER || block === CALCITE || block === DEEPSLATE_BRICKS || block === MOSSY_COBBLESTONE || block === SMOOTH_SANDSTONE || block === TERRACOTTA || block === PRISMARINE || block === SEA_LANTERN || block === PACKED_ICE || block === DARK_OAK_LOG || block === DARK_OAK_LEAVES || block === DARK_OAK_PLANKS || block === TIN_BLOCK || block === MARBLE_BRICKS || block === POLISHED_BASALT || block === BEEHIVE) return block;
  if (block === BROWN_MUSHROOM || block === RED_MUSHROOM) return block;
  if (block === BLUE_ORCHID || block === FERN || block === GLOW_LICHEN || block === WHITE_DAISY || block === PURPLE_WILDFLOWER || block === GLOWCAP || block === MOSSY_BRICKS || block === CRACKED_STONE_BRICKS || block === QUARTZ || block === COPPER_BLOCK_TYPE || block === BLUE_ICE || block === TIN_BLOCK || block === SEA_LANTERN || block === DEEPSLATE_BRICKS || block === MOSSY_COBBLESTONE || block === SMOOTH_SANDSTONE || block === TERRACOTTA || block === PRISMARINE || block === PACKED_ICE || block === DARK_OAK_LEAVES || block === DARK_OAK_PLANKS || block === MARBLE_BRICKS || block === POLISHED_BASALT) return block;
  if ([SNOW_PINE_LEAVES, ICE_BRICKS, PACKED_SNOW, COPPER_LANTERN, FROZEN_DIRT, SNOW_BRICKS].includes(block)) return block;
  if (block === BEDROCK) return AIR;
  if (block === BAMBOO) return BAMBOO;
  if ([MANGROVE_LOG, ACACIA_LOG, CHERRY_LOG].includes(block)) return block;
  if (block === YELLOW_FLOWER || block === RED_FLOWER) return SEEDS;
  return block;
}

function makeWorld(rng: () => number): TerrainWorld {
  // The seed is public to all predicted worlds, so every client generates the same chunk
  // from its world coordinates without depending on chunk load order.
  const seed = Math.max(1, Math.floor(rng() * 0x7ffffffe));
  return { seed, modified: {}, versions: {} };
}


type VoxelPoint = [number, number, number];

function collisionFacePoints(x: number, y: number, z: number, face: number): VoxelPoint[] {
  const x0 = x, x1 = x + 1, y0 = y, y1 = y + 1, z0 = z, z1 = z + 1;
  if (face === 0) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
  if (face === 1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]];
  if (face === 2) return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
  if (face === 3) return [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]];
  if (face === 4) return [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]];
  return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]];
}

function createTerrainChunkCollider(world: RapierWorld, blocks: TerrainWorld, chunkX: number, chunkZ: number): number {
  const startX = chunkX * CHUNK_SIZE;
  const endX = startX + CHUNK_SIZE;
  const startZ = chunkZ * CHUNK_SIZE;
  const endZ = startZ + CHUNK_SIZE;
  const vertices: number[] = [];
  const indices: number[] = [];
  // A compact vertex index only for this chunk. Neighbouring chunks are separate
  // colliders because player motion is resolved by the voxel controller, not Rapier.
  const side = CHUNK_SIZE + 1;
  const vertexIndices = new Int32Array(side * (WORLD_H + 1) * side);
  vertexIndices.fill(-1);
  const vertexIndex = (point: VoxelPoint): number => {
    const localX = point[0] - startX;
    const localZ = point[2] - startZ;
    const key = (point[1] * side + localZ) * side + localX;
    const existing = vertexIndices[key];
    if (existing >= 0) return existing;
    const index = vertices.length / 3;
    vertices.push(point[0], point[1], point[2]);
    vertexIndices[key] = index;
    return index;
  };
  const neighborOffsets: VoxelPoint[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  // Build one 8x8 vertical slice. Only chunks near dropped items receive Rapier terrain colliders.
  for (let y = 0; y < WORLD_H; y++) {
    for (let z = startZ; z < endZ; z++) {
      for (let x = startX; x < endX; x++) {
        const ownBlock = blockAt(blocks, x, y, z);
        if (isNonSolidBlock(ownBlock)) continue;
        for (let face = 0; face < 6; face++) {
          const offset = neighborOffsets[face];
          const neighbor = blockAt(blocks, x + offset[0], y + offset[1], z + offset[2]);
          if (!isNonSolidBlock(neighbor)) continue;
          const points = collisionFacePoints(x, y, z, face);
          const a = vertexIndex(points[0]);
          const b = vertexIndex(points[1]);
          const c = vertexIndex(points[2]);
          const d = vertexIndex(points[3]);
          indices.push(a, b, c, a, c, d);
        }
      }
    }
  }
  if (vertices.length === 0 || indices.length === 0) return -1;
  const desc = RAPIER.ColliderDesc.trimesh(
    new Float32Array(vertices),
    new Uint32Array(indices),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
  )
    .setFriction(0.8)
    .setRestitution(0)
    .setCollisionGroups(TERRAIN_GROUPS);
  return world.createCollider(desc).handle;
}

function refreshTerrainColliders(state: ModdcraftState, world: RapierWorld): void {
  // The player controller collides through voxel queries. Rapier terrain meshes are only
  // needed around dropped items; neighbour chunks are added only when a drop nears a seam.
  const wanted = new Set<string>();
  for (const drop of state.drops) {
    const cx = Math.floor(drop.x / CHUNK_SIZE);
    const cz = Math.floor(drop.z / CHUNK_SIZE);
    const localX = drop.x - cx * CHUNK_SIZE;
    const localZ = drop.z - cz * CHUNK_SIZE;
    const xs = [cx];
    const zs = [cz];
    if (localX < 1) xs.push(cx - 1);
    else if (localX > CHUNK_SIZE - 1) xs.push(cx + 1);
    if (localZ < 1) zs.push(cz - 1);
    else if (localZ > CHUNK_SIZE - 1) zs.push(cz + 1);
    for (const chunkX of xs) {
      for (const chunkZ of zs) {
        const key = terrainChunkKey(chunkX, chunkZ);
        wanted.add(key);
      }
    }
  }

  for (const key of Object.keys(state.physicsChunkHandles).sort()) {
    if (wanted.has(key)) continue;
    const handle = state.physicsChunkHandles[key];
    if (handle >= 0) {
      const oldCollider = world.getCollider(handle);
      if (oldCollider) world.removeCollider(oldCollider, true);
    }
    delete state.physicsChunkHandles[key];
    delete state.physicsChunkVersions[key];
  }

  for (const key of Array.from(wanted).sort()) {
    const version = state.blocks.versions[key] || 0;
    const oldHandle = state.physicsChunkHandles[key];
    if (oldHandle !== undefined && oldHandle >= 0 && state.physicsChunkVersions[key] === version) continue;
    if (oldHandle !== undefined && oldHandle >= 0) {
      const oldCollider = world.getCollider(oldHandle);
      if (oldCollider) world.removeCollider(oldCollider, true);
    }
    const [chunkX, chunkZ] = key.split(',').map(Number);
    const handle = createTerrainChunkCollider(world, state.blocks, chunkX, chunkZ);
    if (handle >= 0) state.physicsChunkHandles[key] = handle;
    else delete state.physicsChunkHandles[key];
    state.physicsChunkVersions[key] = version;
  }
}

function createPlayerBody(world: RapierWorld, p: Player): number {
  // The voxel controller below is the one authoritative player collision system.
  // A Rapier capsule here only added redundant contact generation against every
  // terrain triangle and could inject corrections during prediction/rollback.
  // Keep a collider-free kinematic body solely as the physics fingerprint anchor.
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(p.x, p.y + PLAYER_HALF_HEIGHT, p.z)
      .setLinearDamping(0)
      .setAngularDamping(1.0)
      .enabledRotations(false, false, false)
      .setCcdEnabled(false)
      .setCanSleep(false),
  );
  return body.handle;
}

function removeRigidBody(world: RapierWorld, handle: number): void {
  if (handle < 0) return;
  const body = world.getRigidBody(handle);
  if (body) world.removeRigidBody(body);
}

type DropSpawnOptions = {
  /** true when x/y/z are exact world coordinates rather than block coordinates */
  worldPosition?: boolean;
  /** Optional deterministic throw velocity, used for player drops */
  velocity?: { x: number; y: number; z: number };
};

function spawnDrop(
  state: ModdcraftState, world: RapierWorld, item: number, x: number, y: number, z: number,
  rng: () => number, count = 1, options: DropSpawnOptions = {},
): void {
  // Rapier supplies the physical motion; bitECS tracks identity, item type,
  // body handle, position and age so dropped-item updates use an ECS query.
  // Ordinary block drops use the center of the broken voxel. Thrown/death drops
  // may provide exact positions so they are placed outside the player hitbox.
  const px = options.worldPosition ? x : x + 0.5;
  const py = options.worldPosition ? y : y + 0.56;
  const pz = options.worldPosition ? z : z + 0.5;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(px, py, pz)
      .setLinearDamping(0.25)
      .setAngularDamping(1.2)
      .setCcdEnabled(true)
      .setCanSleep(false),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.12, 0.12, 0.12)
      .setFriction(0.75)
      .setRestitution(0.12)
      .setDensity(0.18)
      .setCollisionGroups(DROP_GROUPS),
    body,
  );
  const initialVelocity = options.velocity ?? { x: (rng() - 0.5) * 2.0, y: 2.6 + rng() * 0.7, z: (rng() - 0.5) * 2.0 };
  body.setLinvel(initialVelocity, true);
  body.setAngvel({ x: (rng() - 0.5) * 4, y: (rng() - 0.5) * 4, z: (rng() - 0.5) * 4 }, true);
  const drop: DroppedItem = {
    id: state.nextDropId++, item, count: Math.max(1, Math.floor(count || 1)), body: body.handle,
    x: px, y: py, z: pz, age: 0,
  };
  state.drops.push(drop);
  const dropEcs = ensureDropEcs(state);
  writeDropToEcs(dropEcs, drop);
  // Allow a full 16-player death drop (45 inventory/crafting stacks each) to remain in the world.
  if (state.drops.length > 2048) {
    const oldest = state.drops.shift();
    if (oldest) {
      removeDropFromEcs(dropEcs, oldest.id);
      removeRigidBody(world, oldest.body);
    }
  }
}

function miningTicks(block: number, held: number): number {
  // These durations were tuned at 30 ticks/s; scale them to keep mining time unchanged at 60 Hz.
  let ticksAt30Hz = 12;
  if (block === LEAVES || block === YELLOW_FLOWER || block === RED_FLOWER) ticksAt30Hz = 3;
  else if (block === GRASS || block === DIRT || block === SAND) ticksAt30Hz = 9;
  else if (block === SNOW) ticksAt30Hz = 6;
  else if (block === LOG) ticksAt30Hz = held === WOODEN_PICKAXE || (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 14 : 22;
  else if (block === STONE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 18 : held === WOODEN_PICKAXE ? 30 : 48;
  else if (block === COAL_ORE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 22 : 36;
  else if (block === GRANITE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 19 : 47;
  else if (block === OBSIDIAN) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 64 : 180;
  else if (block === COPPER_ORE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 23 : 56;
  else if (block === DIAMOND_ORE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 26 : 72;
  else if (block === PLANKS || block === CRAFTING_TABLE) ticksAt30Hz = 15;
  else if (block === STONE_BRICKS || block === BRICK_BLOCK || block === MOSSY_STONE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 24 : 52;
  else if (block === SANDSTONE || block === COBBLESTONE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 16 : 40;
  else if (block === IRON_ORE || block === GOLD_ORE || block === FURNACE) ticksAt30Hz = (held === STONE_PICKAXE || held === IRON_PICKAXE) ? 24 : 54;
  else if (block === TORCH) ticksAt30Hz = 5;
  if (held === COPPER_PICKAXE && [STONE, COAL_ORE, GRANITE, COPPER_ORE, IRON_ORE, GOLD_ORE, DIAMOND_ORE, OBSIDIAN, DEEPSLATE].includes(block)) ticksAt30Hz = Math.max(2, Math.floor(ticksAt30Hz * 0.64));
  if (held === COPPER_AXE && [LOG, BIRCH_LOG, PINE_LOG, DARK_OAK_LOG, REDWOOD_LOG, MANGROVE_LOG, ACACIA_LOG, CHERRY_LOG, PLANKS, DARK_OAK_PLANKS].includes(block)) ticksAt30Hz = Math.max(2, Math.floor(ticksAt30Hz * 0.60));
  if (held === SNOW_SHOVEL && [SNOW, PACKED_SNOW, FROZEN_DIRT].includes(block)) ticksAt30Hz = Math.max(2, Math.floor(ticksAt30Hz * 0.35));
  return Math.max(1, Math.round(ticksAt30Hz * TICK_RATE / 30));
}

function groundedOnVoxel(blocks: TerrainWorld, x: number, y: number, z: number, verticalVelocity: number): boolean {
  // Never call a player "grounded" while rising. Check only the thin voxel layer
  // below the feet, rather than testing the whole player AABB (which also reports
  // side walls as support and can make jump eligibility flicker at block edges).
  if (verticalVelocity > 0.15) return false;
  const probeY = Math.floor(y - 0.035);
  const minX = Math.floor(x - PLAYER_RADIUS + 0.001);
  const maxX = Math.floor(x + PLAYER_RADIUS - 0.001);
  const minZ = Math.floor(z - PLAYER_RADIUS + 0.001);
  const maxZ = Math.floor(z + PLAYER_RADIUS - 0.001);
  for (let bz = minZ; bz <= maxZ; bz++) {
    for (let bx = minX; bx <= maxX; bx++) {
      if (solidAt(blocks, bx, probeY, bz)) return true;
    }
  }
  return false;
}

const PLAYER_GRAVITY = 28;
const PLAYER_TERMINAL_SPEED = 32;
const VOXEL_MOVE_SUBSTEP = 0.04;

function hasWalkableStepSupport(blocks: TerrainWorld, x: number, feetY: number, z: number): boolean {
  const supportY = Math.floor(feetY - 0.035);
  const minX = Math.floor(x - PLAYER_RADIUS + 0.001);
  const maxX = Math.floor(x + PLAYER_RADIUS - 0.001);
  const minZ = Math.floor(z - PLAYER_RADIUS + 0.001);
  const maxZ = Math.floor(z + PLAYER_RADIUS - 0.001);
  for (let bz = minZ; bz <= maxZ; bz++) {
    for (let bx = minX; bx <= maxX; bx++) {
      const type = blockAt(blocks, bx, supportY, bz);
      // Step assist is for walkable block tops, not tree trunks/leaves or the side of a wall.
      if (type === GRASS || type === DIRT || type === STONE || type === SAND || type === SNOW ||
          type === PLANKS || type === CRAFTING_TABLE || type === STONE_BRICKS) return true;
    }
  }
  return false;
}

type VoxelMoveResult = {
  x: number; y: number; z: number;
  blockedX: boolean; blockedY: boolean; blockedZ: boolean;
};

function movePlayerOnVoxels(
  blocks: TerrainWorld,
  x: number, y: number, z: number,
  dx: number, dy: number, dz: number,
  canOccupyPosition?: (x: number, y: number, z: number) => boolean,
  allowStepUp = false,
): VoxelMoveResult {
  // Axis-separated substeps keep the player from tunnelling through voxel faces.
  // Smaller than half the capsule radius also avoids a large one-tick correction.
  const distance = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  const steps = Math.max(1, Math.ceil(distance / VOXEL_MOVE_SUBSTEP));
  const sx = dx / steps;
  const sy = dy / steps;
  const sz = dz / steps;
  let blockedX = false;
  let blockedY = false;
  let blockedZ = false;
  const canMoveTo = canOccupyPosition || ((testX: number, testY: number, testZ: number) => canOccupy(blocks, testX, testY, testZ));
  const tryStepUp = (nextX: number, nextZ: number): boolean => {
    if (!allowStepUp) return false;
    const baseY = Math.round(y);
    if (Math.abs(y - baseY) > 0.045) return false;
    const raisedY = baseY + 1;
    if (!canMoveTo(nextX, raisedY, nextZ) || !hasWalkableStepSupport(blocks, nextX, raisedY, nextZ)) return false;
    x = nextX;
    y = raisedY;
    return true;
  };

  for (let i = 0; i < steps; i++) {
    if (sx !== 0) {
      const nextX = x + sx;
      if (canMoveTo(nextX, y, z)) x = nextX;
      else if (!tryStepUp(nextX, z)) blockedX = true;
    }
    if (sz !== 0) {
      const nextZ = z + sz;
      if (canMoveTo(x, y, nextZ)) z = nextZ;
      else if (!tryStepUp(x, nextZ)) blockedZ = true;
    }
    if (sy !== 0) {
      const nextY = y + sy;
      if (canMoveTo(x, nextY, z)) {
        y = nextY;
      } else {
        blockedY = true;
        // On a downward collision, snap to the integer top of the support block.
        // Upward collisions (ceilings) stop the jump without changing the base height.
        if (sy < 0) y = Math.floor(y + 0.001);
      }
    }
  }
  return { x, y, z, blockedX, blockedY, blockedZ };
}

function resolvePlayerCollisions(state: ModdcraftState, playerIds: string[]): void {
  const minimum = PLAYER_RADIUS * 2;
  for (let i = 0; i < playerIds.length; i++) {
    const a = state.players[playerIds[i]];
    if (!a || a.dead) continue;
    for (let j = i + 1; j < playerIds.length; j++) {
      const b = state.players[playerIds[j]];
      if (!b || b.dead || a.y >= b.y + playerHeight(b) || b.y >= a.y + playerHeight(a)) continue;
      let dx = b.x - a.x, dz = b.z - a.z;
      let distance = Math.sqrt(dx * dx + dz * dz);
      if (distance >= minimum) continue;
      if (distance < 0.0001) { dx = playerIds[i] < playerIds[j] ? -1 : 1; dz = 0; distance = 1; }
      const nx = dx / distance, nz = dz / distance;
      const separation = (minimum - distance + 0.006) * 0.5;
      const aMove = movePlayerOnVoxels(state.blocks, a.x, a.y, a.z, -nx * separation, 0, -nz * separation, (x, y, z) => canOccupy(state.blocks, x, y, z, playerHeight(a)), false);
      const bMove = movePlayerOnVoxels(state.blocks, b.x, b.y, b.z, nx * separation, 0, nz * separation, (x, y, z) => canOccupy(state.blocks, x, y, z, playerHeight(b)), false);
      a.x = aMove.x; a.z = aMove.z; b.x = bMove.x; b.z = bMove.z;
      // Separation is authoritative and deterministic. The small impulse makes touching
      // avatars push against each other rather than endlessly occupying the same cylinder.
      a.knockbackX = Math.max(-8, Math.min(8, a.knockbackX - nx * 0.65));
      a.knockbackZ = Math.max(-8, Math.min(8, a.knockbackZ - nz * 0.65));
      b.knockbackX = Math.max(-8, Math.min(8, b.knockbackX + nx * 0.65));
      b.knockbackZ = Math.max(-8, Math.min(8, b.knockbackZ + nz * 0.65));
    }
  }
}

function resolvePlayerAnimalCollisions(state: ModdcraftState, playerIds: string[]): void {
  const animals = state.animals.slice().sort((a, b) => a.id - b.id);
  for (const playerId of playerIds) {
    const player = state.players[playerId];
    if (!player || player.dead) continue;
    for (const animal of animals) {
      if (!state.animals.some((entry) => entry.id === animal.id)) continue;
      if (player.y >= animal.y + animalHeight(animal.kind) || animal.y >= player.y + playerHeight(player)) continue;
      let dx = animal.x - player.x, dz = animal.z - player.z;
      let distance = Math.sqrt(dx * dx + dz * dz);
      const minimum = PLAYER_RADIUS + animalRadius(animal.kind);
      if (distance >= minimum) continue;
      if (distance < 0.0001) { dx = (playerId.length + animal.id) % 2 ? 1 : -1; dz = 0; distance = 1; }
      const nx = dx / distance, nz = dz / distance;
      const push = minimum - distance + 0.01;
      const oldX = animal.x, oldZ = animal.z;
      moveAnimalWithCollision(state, animal, nx * push, nz * push);
      if (Math.hypot(animal.x - oldX, animal.z - oldZ) < push * 0.2) {
        const moved = movePlayerOnVoxels(state.blocks, player.x, player.y, player.z, -nx * push * 0.7, 0, -nz * push * 0.7, (x, y, z) => canOccupy(state.blocks, x, y, z, playerHeight(player)), false);
        player.x = moved.x; player.z = moved.z;
      }
    }
  }
}

function createPlayer(name: string, x: number, y: number, z: number): Player {
  return {
    name,
    x, y, z,
    spawnX: x, spawnY: y, spawnZ: z,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, pitch: 0,
    move: [0, 0],
    sprinting: false, crouching: false,
    dead: false, respawnRequested: false, lastRespawnAction: 0, respawnSeen: false,
    lastDropAction: 0, dropRequested: false, dropWholeStack: false,
    lastInputTick: 0,
    jumpHeld: false, jumpRequested: false, jumpSerial: 0, fallThroughWater: false, jumpBuffer: 0, coyoteTicks: 0, mine: false, place: false, placePressed: false, lastPlaceAction: 0, craft: 0,
    craftingTableOpen: false, lastInteractAction: 0, lastCloseCraftAction: 0,
    craftSlots: Array<number>(9).fill(AIR), craftCounts: Array<number>(9).fill(0), lastInventoryAction: 0, inventoryFrom: 0, inventoryTo: 0,
    selected: 0,
    slots: Array<number>(36).fill(AIR),
    counts: Array<number>(36).fill(0),
    health: 20,
    hunger: 20, thirst: 20, thirstTimer: 0, dehydrationTimer: 0, lastDrinkAction: 0, drinkRequested: false, air: 300, drownTicks: 0, xp: 0, attackCooldown: 0, hurtTicks: 0, knockbackX: 0, knockbackZ: 0,
    hungerTimer: 0,
    starvationTimer: 0,
    regenTimer: 0,
    grounded: false,
    fallTop: y,
    actionCooldown: 0,
    hurtCooldown: 0,
    notice: '',
    noticeUntil: 0,
    body: -1,
    mineX: -1, mineY: -1, mineZ: -1, mineBlock: AIR, mineProgress: 0,
  };
}

function dropPlayerInventory(state: ModdcraftState, world: RapierWorld, p: Player, rng: () => number): void {
  // Scatter all inventory stacks around the death location and kick them outward.
  // A golden-angle layout avoids the old pile of drops spawning on the exact same
  // coordinates, while randomized impulses stay deterministic through ctx.rng().
  let stackIndex = 0;
  const dropStack = (item: number, count: number): void => {
    if (item <= AIR || count <= 0) return;
    const angle = stackIndex * 2.399963229728653 + (rng() - 0.5) * 0.22;
    const radius = 0.78 + rng() * 0.55;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const x = p.x + dx * radius;
    const y = Math.max(1.2, Math.min(WORLD_H - 1.2, p.y + 0.86));
    const z = p.z + dz * radius;
    const speed = 1.15 + rng() * 1.1;
    spawnDrop(state, world, item, x, y, z, rng, count, {
      worldPosition: true,
      velocity: { x: dx * speed, y: 2.2 + rng() * 0.45, z: dz * speed },
    });
    stackIndex++;
  };
  for (let i = 0; i < p.slots.length; i++) {
    dropStack(p.slots[i] || AIR, Math.max(0, Math.floor(p.counts[i] || 0)));
  }
  // The crafting grid is part of the player's inventory too; never silently discard ingredients.
  for (let i = 0; i < p.craftSlots.length; i++) {
    dropStack(p.craftSlots[i] || AIR, Math.max(0, Math.floor(p.craftCounts[i] || 0)));
  }
  p.slots.fill(AIR); p.counts.fill(0);
  p.craftSlots.fill(AIR); p.craftCounts.fill(0);
  p.craftingTableOpen = false;
  p.selected = 0;
}

function respawnPlayer(state: ModdcraftState, playerId: string, p: Player, world: RapierWorld): void {
  // Always use the same central safe-spawn selector used by join(). Do not reuse the
  // saved coordinates as a preference: terrain edits or replication can make the old
  // coordinate stale, which previously allowed respawn to remain at/near the death site.
  const spawn = findSpawnPosition(state, playerId, { x: p.x, z: p.z });
  p.x = spawn.x; p.y = spawn.y; p.z = spawn.z;
  p.spawnX = spawn.x; p.spawnY = spawn.y; p.spawnZ = spawn.z;
  p.vx = 0; p.vy = 0; p.vz = 0; p.move = [0, 0]; p.sprinting = false; p.crouching = false;
  p.jumpHeld = false; p.jumpRequested = false; p.jumpBuffer = 0; p.coyoteTicks = 0; p.fallThroughWater = false;
  p.mine = false; p.place = false; p.placePressed = false; p.craft = 0;
  p.health = 20; p.hunger = 20; p.thirst = 20; p.thirstTimer = 0; p.dehydrationTimer = 0; p.drinkRequested = false; p.air = 300; p.drownTicks = 0;
  p.dropRequested = false; p.dropWholeStack = false;
  p.attackCooldown = 0; p.hurtTicks = 0; p.knockbackX = 0; p.knockbackZ = 0;
  p.hungerTimer = 0; p.starvationTimer = 0; p.regenTimer = 0;
  p.grounded = true; p.fallTop = p.y; p.actionCooldown = 0; p.hurtCooldown = 0;
  p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
  p.dead = false; p.respawnRequested = false; p.lastInputTick = state.time; p.notice = 'Respawned — inventory empty'; p.noticeUntil = state.time + TICK_RATE * 3;
  const body = world.getRigidBody(p.body);
  body?.setTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z }, true);
  body?.setLinvel({ x: 0, y: 0, z: 0 }, true);
  setNotice(p, 'Respawned — inventory empty', state.time);
}

export default defineSim({
  name: 'moddcraft',
  version: '0.1-alpha.115',
  // Predict the shared world so remote-player motion starts from current inputs. Chunk terrain is
  // generated deterministically and distant simulation chunks are pruned to bound memory.
  predict: 'world',
  tickRate: TICK_RATE,
  maxPlayers: 16,
  physics: rapier(RAPIER, {
    gravity: { x: 0, y: -28, z: 0 },
    timestep: 1 / TICK_RATE,
  }),
  input: {
    move: ['i8', 'i8'],
    look: ['i16', 'i16'],
    selected: 'u8',
    craft: 'u8',
    heartbeat: 'u16',
    placeAction: 'u16',
    dropAction: 'u8',
    dropMode: 'u8',
    drinkAction: 'u8',
    inventoryAction: 'u8',
    interact: 'u8',
    closeCraft: 'u8',
    inventoryFrom: 'u8',
    inventoryTo: 'u8',
    inventoryMode: 'u8',
    respawn: 'u8',
    buttons: { flags: ['jump', 'mine', 'place', 'sprint', 'crouch'] },
  },

  init(ctx): ModdcraftState {
    const state: ModdcraftState = {
      blocks: makeWorld(() => ctx.rng()),
      players: {},
      drops: [],
      animals: [],
      animalDeathEvents: [],
      nextAnimalDeathEventId: 1,
      criticalHitEvents: [],
      nextCriticalHitEventId: 1,
      fallingSand: [],
      flowingWater: [],
      breakEvents: [],
      nextBreakEventId: 1,
      nextAnimalId: 1,
      physicsChunkHandles: {},
      physicsChunkVersions: {},
      nextDropId: 1,
      time: 0,
    };
    ensureSpawnPlatform(state);
    seedStartingAnimals(state, () => ctx.rng());
    refreshTerrainColliders(state, ctx.physics);
    return state;
  },

  join(state, id, ctx, info) {
    // Joins and respawns share the same explicit safe-spawn selector.
    const spawn = findSpawnPosition(state, id);
    const p = createPlayer(info?.name || 'Player', spawn.x, spawn.y, spawn.z);
    p.lastInputTick = state.time;
    p.body = createPlayerBody(ctx.physics, p);
    p.grounded = true;
    state.players[id] = p;
    writePlayerToEcs(synchronizePlayerEcs(state), id, p);
  },

  leave(state, id, ctx) {
    const p = state.players[id];
    if (p) removeRigidBody(ctx.physics, p.body);
    delete state.players[id];
    synchronizePlayerEcs(state);
  },

  onInput(state, id, input) {
    const p = state.players[id];
    if (!p) return;
    p.lastInputTick = state.time;
    const respawnAction = (Number(input.respawn) || 0) & 0xff;
    // Establish a baseline on the first packet. A reconnecting client initializes its local
    // sequence to zero; treating that baseline as a button press could respawn unintentionally.
    if (!p.respawnSeen) {
      p.lastRespawnAction = respawnAction;
      p.respawnSeen = true;
    } else if (respawnAction !== p.lastRespawnAction) {
      p.lastRespawnAction = respawnAction;
      // The UI can show the death screen one frame before the server flips `dead`.
      // Preserve that click when health has already reached zero, then complete it after
      // the authoritative death transition instead of losing the request.
      if (p.dead || p.health <= 0) p.respawnRequested = true;
    }
    // Edge-triggered G action: update the sequence even while dead, but never queue a drop
    // for later after respawn. A normal G drops one unit; Shift+G drops the selected stack.
    const drinkAction = (Number(input.drinkAction) || 0) & 0xff;
    if (drinkAction !== p.lastDrinkAction) {
      p.lastDrinkAction = drinkAction;
      if (!p.dead && p.health > 0) p.drinkRequested = true;
    }
    const dropAction = (Number(input.dropAction) || 0) & 0xff;
    if (dropAction !== p.lastDropAction) {
      p.lastDropAction = dropAction;
      if (!p.dead && p.health > 0) {
        p.dropRequested = true;
        p.dropWholeStack = ((Number(input.dropMode) || 0) & 1) !== 0;
      }
    }
    if (p.dead) {
      // A dead player can only request Respawn. Ignore stale movement, mining, placement,
      // inventory and crafting input until the authoritative respawn transition.
      p.move = [0, 0]; p.jumpHeld = false; p.jumpRequested = false; p.jumpBuffer = 0; p.sprinting = false; p.crouching = false; p.drinkRequested = false;
      p.mine = false; p.place = false; p.placePressed = false; p.craft = 0; p.dropRequested = false; p.dropWholeStack = false;
      const deadEcs = playerEcsByState.get(state) || synchronizePlayerEcs(state);
      writePlayerToEcs(deadEcs, id, p);
      return;
    }
    const rawMoveX = Number(input.move[0]);
    const rawMoveY = Number(input.move[1]);
    p.move = [
      Math.max(-1, Math.min(1, Number.isFinite(rawMoveX) ? rawMoveX / 127 : 0)),
      Math.max(-1, Math.min(1, Number.isFinite(rawMoveY) ? rawMoveY / 127 : 0)),
    ];
    p.sprinting = !!input.buttons.sprint && !input.buttons.crouch;
    if (input.buttons.crouch) p.crouching = true;
    else if (canOccupy(state.blocks, p.x, p.y, p.z, PLAYER_HEIGHT)) p.crouching = false;
    if (p.crouching) p.sprinting = false;
    const receivedYaw = Number(input.look[0]) / 1000;
    const receivedPitch = Number(input.look[1]) / 1000;
    if (Number.isFinite(receivedYaw)) p.yaw = Math.atan2(Math.sin(receivedYaw), Math.cos(receivedYaw));
    if (Number.isFinite(receivedPitch)) p.pitch = Math.max(-1.45, Math.min(1.45, receivedPitch));
    p.selected = Math.max(0, Math.min(8, Math.trunc(input.selected)));
    p.craft = input.craft;
    if (input.interact !== p.lastInteractAction) {
      p.lastInteractAction = input.interact;
      const wasTableOpen = p.craftingTableOpen;
      const target = traceBlock(state, p);
      const wantsTable = !!target && target.type === CRAFTING_TABLE;
      if (wasTableOpen && !wantsTable) {
        const returned = returnCraftGridToInventory(p);
        p.craftingTableOpen = !returned;
      } else {
        p.craftingTableOpen = wantsTable;
      }
    }
    // Process close after open/interact in the same packet, so a very quick E-open/E-close
    // cannot leave the server's 3×3 crafting mode active after the panel was closed.
    if (input.closeCraft !== p.lastCloseCraftAction) {
      p.lastCloseCraftAction = input.closeCraft;
      if (p.craftingTableOpen) {
        const returned = returnCraftGridToInventory(p);
        p.craftingTableOpen = !returned;
      }
    }
    if (input.inventoryAction !== p.lastInventoryAction) {
      p.lastInventoryAction = input.inventoryAction;
      p.inventoryFrom = input.inventoryFrom; p.inventoryTo = input.inventoryTo;
      applyInventoryAction(p, input.inventoryFrom, input.inventoryTo, input.inventoryMode || 0, state.time);
    }
    const jumpDown = input.buttons.jump;
    if (jumpDown && !p.jumpHeld) p.jumpRequested = true;
    p.jumpHeld = jumpDown;
    p.mine = input.buttons.mine;
    const placeDown = input.buttons.place;
    const placeSequence = (Number(input.placeAction) || 0) & 0xffff;
    if (placeSequence !== p.lastPlaceAction) {
      p.lastPlaceAction = placeSequence;
      p.placePressed = true;
    }
    p.place = placeDown;
    const playerEcs = playerEcsByState.get(state) || synchronizePlayerEcs(state);
    writePlayerToEcs(playerEcs, id, p);
  },

  step(state, ctx) {
    state.time++;
    // Keep short-lived deterministic block-break events long enough for every renderer frame to see them.
    state.breakEvents = state.breakEvents.filter((event) => state.time - event.time <= 12);
    // Animal death events are replicated briefly so each client can play the visual sequence once.
    state.animalDeathEvents = state.animalDeathEvents.filter((event) => state.time - event.time <= TICK_RATE * 2);
    state.criticalHitEvents = state.criticalHitEvents.filter((event) => state.time - event.time <= TICK_RATE * 2);
    const playerEcs = synchronizePlayerEcs(state);
    const playerIds = queryOrderedPlayerIds(state, playerEcs);
    const { position: ecsPosition, velocity: ecsVelocity, input: ecsInput } = playerEcs.components;
    const wasGrounded: Record<string, boolean> = {};

    for (const id of playerIds) {
      const p = state.players[id];
      const eid = playerEcs.entityByPlayerId.get(id);
      if (!p || eid === undefined) continue;
      let body = ctx.physics.getRigidBody(p.body);
      // Physics fingerprints use a collider-free anchor. If rollback/restoration ever drops
      // its handle, rebuild it at the authoritative pose rather than freezing player simulation.
      if (!body) {
        p.body = createPlayerBody(ctx.physics, p);
        body = ctx.physics.getRigidBody(p.body);
      }
      if (!body) continue;
      if (p.dead) {
        p.move = [0, 0]; p.jumpHeld = false; p.jumpRequested = false; p.sprinting = false; p.crouching = false; p.mine = false; p.place = false; p.placePressed = false;
        if (p.respawnRequested) {
          respawnPlayer(state, id, p, ctx.physics);
          body = ctx.physics.getRigidBody(p.body) || body;
          // The voxel movement step below starts from ECS coordinates. If these values
          // remain at the death pose, they overwrite p.x/y/z and undo the respawn.
          ecsPosition.x[eid] = p.x; ecsPosition.y[eid] = p.y; ecsPosition.z[eid] = p.z;
          ecsVelocity.x[eid] = 0; ecsVelocity.y[eid] = 0; ecsVelocity.z[eid] = 0;
        } else {
          body.setNextKinematicTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z });
          writePlayerToEcs(playerEcs, id, p);
          continue;
        }
      }
      if (p.dropRequested) {
        const wholeStack = p.dropWholeStack;
        p.dropRequested = false;
        p.dropWholeStack = false;
        if (!p.dead && p.health > 0) {
          const slot = Math.max(0, Math.min(8, Math.trunc(p.selected)));
          const item = p.slots[slot] || AIR;
          const count = Math.max(0, Math.floor(p.counts[slot] || 0));
          if (item > AIR && count > 0) {
            const amount = wholeStack ? count : 1;
            const forwardX = Math.sin(p.yaw);
            const forwardZ = -Math.cos(p.yaw);
            const rightX = Math.cos(p.yaw);
            const rightZ = Math.sin(p.yaw);
            const dropY = Math.max(1.2, Math.min(WORLD_H - 1.2, p.y + 0.92));
            // Start beyond pickup range, in front of the player. If a wall blocks
            // the forward point, try side-offset points instead of spawning inside
            // the player or inside a solid voxel.
            const candidates = [
              [1.9, 0], [1.75, 0.5], [1.75, -0.5], [1.5, 0.9], [1.5, -0.9],
              [1.25, 1.2], [1.25, -1.2], [0.7, 1.55], [0.7, -1.55],
              [-1.75, 0.55], [-1.75, -0.55],
            ];
            let targetX = p.x + forwardX * 1.9;
            let targetZ = p.z + forwardZ * 1.9;
            let foundOpenPoint = false;
            for (const [forward, side] of candidates) {
              const candidateX = p.x + forwardX * forward + rightX * side;
              const candidateZ = p.z + forwardZ * forward + rightZ * side;
              const cellX = Math.floor(candidateX), cellZ = Math.floor(candidateZ);
              const lowY = Math.floor(dropY - 0.14), highY = Math.floor(dropY + 0.14);
              if (solidAt(state.blocks, cellX, lowY, cellZ) || solidAt(state.blocks, cellX, highY, cellZ)) continue;
              targetX = candidateX; targetZ = candidateZ; foundOpenPoint = true; break;
            }
            // A fallback still launches the item upwards/outwards if the player is
            // boxed in, and the normal pickup grace period gives it time to leave.
            const outX = targetX - p.x, outZ = targetZ - p.z;
            const outLength = Math.max(0.001, Math.hypot(outX, outZ));
            const rng = () => ctx.rng();
            spawnDrop(state, ctx.physics, item, targetX, dropY, targetZ, rng, amount, {
              worldPosition: true,
              velocity: {
                x: (outX / outLength) * (foundOpenPoint ? 3.4 : 2.4) + (rng() - 0.5) * 0.18,
                y: foundOpenPoint ? 2.35 + rng() * 0.25 : 3.05 + rng() * 0.25,
                z: (outZ / outLength) * (foundOpenPoint ? 3.4 : 2.4) + (rng() - 0.5) * 0.18,
              },
            });
            p.counts[slot] = count - amount;
            if (p.counts[slot] <= 0) {
              p.counts[slot] = 0;
              p.slots[slot] = AIR;
            }
            setNotice(p, wholeStack ? `Dropped stack (${amount})` : 'Dropped 1 item', state.time);
          } else {
            setNotice(p, 'Selected slot is empty', state.time);
          }
        }
      }
      if (p.attackCooldown > 0) p.attackCooldown--;
      if (p.hurtTicks > 0) p.hurtTicks--;
      // If the client stops sending inputs (for example, a suspended background tab),
      // release held movement/actions after 1.25 seconds. Active clients refresh the heartbeat.
      if (state.time - p.lastInputTick > TICK_RATE * 1.25) {
        p.move = [0, 0];
        p.jumpHeld = false;
        p.jumpRequested = false;
        p.jumpBuffer = 0;
        p.sprinting = false;
        if (canOccupy(state.blocks, p.x, p.y, p.z, PLAYER_HEIGHT)) p.crouching = false;
        p.mine = false;
        p.place = false;
        p.placePressed = false;
        p.craft = 0;
        p.drinkRequested = false;
      }
      // p.x/y/z and velocities are the authoritative voxel-simulation state.
      // Never pull these values back from the physics solver: that is the source
      // of abrupt corrections seen with a dynamic capsule on the terrain trimesh.
      wasGrounded[id] = p.grounded;
      p.yaw = p.yaw > Math.PI ? p.yaw - Math.PI * 2 : p.yaw < -Math.PI ? p.yaw + Math.PI * 2 : p.yaw;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
      // Reflect focus-loss timeout and angle normalization into the ECS input components.
      ecsInput.moveX[eid] = p.move[0];
      ecsInput.moveY[eid] = p.move[1];
      ecsInput.yaw[eid] = p.yaw;
      ecsInput.pitch[eid] = p.pitch;
      ecsInput.jumpHeld[eid] = p.jumpHeld ? 1 : 0;
      ecsInput.jumpRequested[eid] = p.jumpRequested ? 1 : 0;
      ecsInput.mine[eid] = p.mine ? 1 : 0;
      ecsInput.place[eid] = p.place ? 1 : 0;
      if (p.actionCooldown > 0) p.actionCooldown--;
      if (p.hurtCooldown > 0) p.hurtCooldown--;

      // One hunger point every 60 seconds at the actual room tick rate.
      p.hungerTimer += p.sprinting && (Math.abs(p.move[0]) + Math.abs(p.move[1]) > 0.08) ? 1.65 : 1;
      if (p.hungerTimer >= TICK_RATE * 60) {
        p.hungerTimer = 0;
        if (p.hunger > 0) p.hunger--;
      }
      if (p.hunger === 0) {
        p.starvationTimer++;
        if (p.starvationTimer >= TICK_RATE * 5) {
          p.starvationTimer = 0;
          p.health = Math.max(1, p.health - 1);
        }
      } else {
        p.starvationTimer = 0;
      }
      if (p.hunger >= 18 && p.health < 20) {
        p.regenTimer++;
        if (p.regenTimer >= TICK_RATE * 10) {
          p.regenTimer = 0;
          p.health = Math.min(20, p.health + 1);
          p.hunger = Math.max(0, p.hunger - 1);
        }
      } else {
        p.regenTimer = 0;
      }
      if (p.craft > 0) {
        craft(p, p.craft, state.time);
        p.craft = 0;
      }

      // Ground support comes only from the thin voxel layer beneath the feet.
      const dt = 1 / TICK_RATE;
      p.grounded = groundedOnVoxel(state.blocks, p.x, p.y, p.z, p.vy);
      const waterX = Math.floor(p.x), waterZ = Math.floor(p.z);
      const feetInWater = isWaterBlockType(blockAt(state.blocks, waterX, Math.floor(p.y + 0.05), waterZ));
      const currentPlayerHeight = playerHeight(p);
      const torsoInWater = isWaterBlockType(blockAt(state.blocks, waterX, Math.floor(p.y + currentPlayerHeight * 0.52), waterZ));
      const headUnderwater = isWaterBlockType(blockAt(state.blocks, waterX, Math.floor(p.y + currentPlayerHeight - 0.08), waterZ));
      const inWater = feetInWater || torsoInWater || headUnderwater;
      // Hydration is part of survival: movement and swimming consume thirst faster than resting.
      p.thirstTimer += p.sprinting && (Math.abs(p.move[0]) + Math.abs(p.move[1]) > 0.08) ? 1.85 : inWater ? 1.28 : 1;
      if (p.thirstTimer >= TICK_RATE * 55) {
        p.thirstTimer = 0;
        p.thirst = Math.max(0, p.thirst - 1);
      }
      if (p.thirst <= 0) {
        p.dehydrationTimer++;
        if (p.dehydrationTimer >= TICK_RATE * 8) {
          p.dehydrationTimer = 0;
          p.health = Math.max(0, p.health - 1);
          p.hurtTicks = Math.max(p.hurtTicks, 8);
          setNotice(p, 'Dehydrated! Press F near water to drink', state.time);
        }
      } else p.dehydrationTimer = 0;
      if (p.drinkRequested) {
        const drinkX = Math.floor(p.x + Math.sin(p.yaw) * 1.25);
        const drinkZ = Math.floor(p.z - Math.cos(p.yaw) * 1.25);
        const drinkY = Math.floor(p.y + Math.min(playerHeight(p) * 0.68, 1.15));
        const nearWater = inWater || isWaterBlockType(blockAt(state.blocks, drinkX, drinkY, drinkZ)) ||
          isWaterBlockType(blockAt(state.blocks, drinkX, Math.max(0, drinkY - 1), drinkZ));
        if (nearWater) {
          const restored = Math.min(8, 20 - p.thirst);
          p.thirst = Math.min(20, p.thirst + 8);
          p.thirstTimer = 0; p.dehydrationTimer = 0;
          setNotice(p, restored > 0 ? `Drank water (+${restored} hydration)` : 'You are fully hydrated', state.time);
        } else {
          setNotice(p, 'Look at nearby water and press F to drink', state.time);
        }
        p.drinkRequested = false;
      }
      // Entering water after a fall absorbs the entire impact, including when the player
      // continues down to the lake bed while submerged.
      if (inWater && p.fallTop - p.y > 1.25) p.fallThroughWater = true;
      if (headUnderwater) {
        p.air = Math.max(0, p.air - 1);
        if (p.air === 0) {
          p.drownTicks++;
          if (p.drownTicks >= TICK_RATE) {
            p.drownTicks = 0;
            p.health = Math.max(0, p.health - 1);
            p.hurtTicks = Math.max(p.hurtTicks, 8);
            setNotice(p, 'Drowning! Swim up with SPACE', state.time);
          }
        } else {
          p.drownTicks = 0;
        }
      } else {
        p.air = Math.min(300, p.air + 4);
        p.drownTicks = 0;
      }
      if (p.grounded) p.coyoteTicks = Math.max(1, Math.round(TICK_RATE * 0.1));
      else if (p.coyoteTicks > 0) p.coyoteTicks--;

      let strafe = ecsInput.moveX[eid];
      let forward = -ecsInput.moveY[eid];
      const moveLength = Math.sqrt(strafe * strafe + forward * forward);
      if (moveLength > 1) { strafe /= moveLength; forward /= moveLength; }
      const ecsYaw = ecsInput.yaw[eid];
      const hungerSpeedFactor = p.hunger <= 2 ? 0.72 : p.hunger <= 5 ? 0.86 : 1;
      const thirstSpeedFactor = p.thirst <= 2 ? 0.74 : p.thirst <= 5 ? 0.88 : 1;
      const movementSpeed = (p.crouching ? CROUCH_SPEED : p.sprinting ? SPRINT_SPEED : WALK_SPEED) * hungerSpeedFactor * thirstSpeedFactor;
      const desiredVx = (Math.sin(ecsYaw) * forward + Math.cos(ecsYaw) * strafe) * movementSpeed;
      const desiredVz = (-Math.cos(ecsYaw) * forward + Math.sin(ecsYaw) * strafe) * movementSpeed;

      // Jump is edge-triggered and buffered for a short window, so a quick SPACE
      // press is not lost between ticks. No automatic hopping on block faces.
      if (p.jumpRequested && !inWater) p.jumpBuffer = Math.max(1, Math.round(TICK_RATE * 0.15));
      p.jumpRequested = false;
      if (p.jumpBuffer > 0 && !inWater && (p.grounded || p.coyoteTicks > 0)) {
        p.vy = JUMP_SPEED;
        p.jumpSerial = (p.jumpSerial + 1) & 0xffff;
        p.grounded = false;
        p.coyoteTicks = 0;
        p.jumpBuffer = 0;
        p.fallTop = p.y;
      } else if (p.jumpBuffer > 0) {
        p.jumpBuffer--;
      }
      if (p.grounded && p.vy < 0) p.vy = 0;

      // Water has buoyancy rather than ground-jumping. SPACE adds upward swim force;
      // without SPACE, vertical velocity settles gently toward the water surface.
      if (inWater) {
        if (p.crouching) p.vy = Math.max(-2.6, p.vy - 10.5 * dt);
        else if (p.jumpHeld) p.vy = Math.min(3.8, p.vy + 13.5 * dt);
        else p.vy += (-0.045 - p.vy) * Math.min(1, 1.85 * dt);
      } else if (!p.grounded || p.vy > 0) {
        p.vy = Math.max(-PLAYER_TERMINAL_SPEED, p.vy - PLAYER_GRAVITY * dt);
      }

      // Integrate player movement against the voxel grid. Player movement deliberately
      // ignores other players: collision against a remote avatar can differ between
      // server and prediction snapshots and cause authoritative position corrections.
      // World-block collision remains authoritative; spawn positions are still separated.
      // Rapier remains active for dropped items only.
      const groundType = p.grounded ? blockAt(state.blocks, Math.floor(p.x), Math.max(0, Math.floor(p.y - 0.06)), Math.floor(p.z)) : AIR;
      const onIce = groundType === ICE;
      if (onIce && p.grounded) {
        // Momentum is retained on ice; input changes direction gradually instead of snapping.
        p.vx = p.vx * 0.91 + desiredVx * 0.09 + p.knockbackX;
        p.vz = p.vz * 0.91 + desiredVz * 0.09 + p.knockbackZ;
      } else {
        p.vx = desiredVx * (inWater ? 0.72 : 1) + p.knockbackX;
        p.vz = desiredVz * (inWater ? 0.72 : 1) + p.knockbackZ;
      }
      p.knockbackX *= 0.82;
      p.knockbackZ *= 0.82;
      const moved = movePlayerOnVoxels(
        state.blocks, ecsPosition.x[eid], ecsPosition.y[eid], ecsPosition.z[eid],
        p.vx * dt, p.vy * dt, p.vz * dt,
        (x, y, z) => canOccupy(state.blocks, x, y, z, playerHeight(p)),
        p.grounded && p.vy <= 0 && moveLength > 0.01,
      );
      p.x = moved.x; p.y = moved.y; p.z = moved.z;
      ecsPosition.x[eid] = p.x;
      ecsPosition.y[eid] = p.y;
      ecsPosition.z[eid] = p.z;
      if (moved.blockedX) { p.vx = 0; p.knockbackX = 0; }
      if (moved.blockedZ) { p.vz = 0; p.knockbackZ = 0; }
      if (moved.blockedY) p.vy = 0;
      ecsVelocity.x[eid] = p.vx;
      ecsVelocity.y[eid] = p.vy;
      ecsVelocity.z[eid] = p.vz;
      p.grounded = groundedOnVoxel(state.blocks, p.x, p.y, p.z, p.vy);
      if (p.grounded && p.vy <= 0) {
        // Eliminate sub-pixel foot gaps while preserving the exact voxel surface.
        const surfaceY = Math.round(p.y);
        if (Math.abs(surfaceY - p.y) < 0.045) p.y = surfaceY;
        p.vy = 0;
      }
      body.setNextKinematicTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z });

      // Cactus sides damage players despite solid voxel collision keeping their center outside the block.
      if (p.hurtCooldown <= 0 && touchesCactus(state.blocks, p)) {
        p.health = Math.max(0, p.health - 1);
        p.hurtTicks = Math.max(p.hurtTicks, 10);
        p.hurtCooldown = Math.round(TICK_RATE * 0.55);
        setNotice(p, 'Ouch! The cactus hurts', state.time);
      }

      // Left click / Mine attacks the first valid target along the crosshair ray.
      // Player hit tests are sorted by stable connection ID, never by ECS allocation order.
      if (p.mine) {
        const hit = traceBlock(state, p);
        const animalHit = traceAnimal(state, p);
        const playerHit = tracePlayer(state, id, p);
        const blockDistance = hit ? hit.distance : Infinity;
        const playerWins = !!playerHit && playerHit.distance < blockDistance - 0.15 &&
          (!animalHit || playerHit.distance < animalHit.distance - 0.12);
        if (playerWins && playerHit) {
          p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
          if (p.attackCooldown <= 0) {
            const target = playerHit.player;
            const dx = target.x - p.x, dz = target.z - p.z;
            const length = Math.sqrt(dx * dx + dz * dz) || 1;
            const critical = !p.grounded && p.vy < -0.6;
            const damage = critical ? 4 : 2;
            const impulse = critical ? 24 : 17.0;
            target.health = Math.max(0, target.health - damage);
            target.hurtTicks = Math.max(target.hurtTicks, critical ? 18 : 12);
            target.hurtCooldown = Math.max(target.hurtCooldown, 6);
            target.knockbackX = Math.max(-20, Math.min(20, target.knockbackX + (dx / length) * impulse));
            target.knockbackZ = Math.max(-20, Math.min(20, target.knockbackZ + (dz / length) * impulse));
            target.vy = Math.max(target.vy, critical ? 6.4 : 3.8);
            target.grounded = false;
            target.fallTop = Math.max(target.fallTop, target.y);
            if (critical) emitCriticalHit(state, target.x, target.y + PLAYER_HEIGHT * 0.72, target.z);
            p.attackCooldown = PLAYER_ATTACK_COOLDOWN_TICKS;
            setNotice(target, `${critical ? 'CRITICAL HIT! ' : ''}Punched by ${p.name} (-${damage} HP)`, state.time);
            setNotice(p, `${critical ? 'Critical hit! ' : ''}Hit ${target.name} (-${damage} HP)`, state.time);
          }
        } else if (animalHit && animalHit.distance < blockDistance - 0.15) {
          p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
          if (p.attackCooldown <= 0) {
            const target = animalHit.animal;
            const critical = !p.grounded && p.vy < -0.6;
            const damage = critical ? 2 : 1;
            target.hp -= damage;
            if (critical) emitCriticalHit(state, target.x, target.y + (target.kind === 'chicken' ? 0.70 : 0.92), target.z);
            p.attackCooldown = PLAYER_ATTACK_COOLDOWN_TICKS;
            if (target.hp <= 0) killAnimal(state, ctx.physics, target, p, () => ctx.rng());
            else {
              target.hurtTicks = Math.max(target.hurtTicks, critical ? 16 : 10);
              const dx = target.x - p.x, dz = target.z - p.z;
              const length = Math.sqrt(dx * dx + dz * dz) || 1;
              const animalImpulse = critical ? 16 : 10.5;
              target.knockbackX = Math.max(-14, Math.min(14, target.knockbackX + (dx / length) * animalImpulse));
              target.knockbackZ = Math.max(-14, Math.min(14, target.knockbackZ + (dz / length) * animalImpulse));
              if (target.kind === 'wolf' || target.kind === 'bear') {
                // A harmed wolf or bear locks onto the player who attacked it and retaliates.
                // The chase is authoritative/deterministic and expires if the wolf loses track.
                target.targetPlayerId = id;
                target.angerUntil = state.time + TICK_RATE * 25;
                target.speed = 6.5;
                target.nextWanderAt = state.time + TICK_RATE * 25;
                setNotice(p, target.kind === 'bear' ? 'The bear is angry and is chasing you!' : 'The wolf is angry and is chasing you!', state.time);
              } else {
                // Passive animals flee for three seconds using deterministic directions.
                let fleeDirection = 0;
                let bestDot = -Infinity;
                for (let dir = 0; dir < ANIMAL_DIRECTIONS.length; dir++) {
                  const candidate = ANIMAL_DIRECTIONS[dir];
                  const dot = candidate.dx * dx + candidate.dz * dz;
                  if (dot > bestDot) { bestDot = dot; fleeDirection = dir; }
                }
                target.direction = fleeDirection;
                target.yaw = ANIMAL_DIRECTIONS[fleeDirection].yaw;
                target.dirX = ANIMAL_DIRECTIONS[fleeDirection].dx;
                target.dirZ = ANIMAL_DIRECTIONS[fleeDirection].dz;
                target.speed = animalSpeed(target.kind) * 2.5;
                target.nextWanderAt = state.time + TICK_RATE * 3;
                setNotice(p, `${critical ? 'Critical hit! ' : ''}${target.kind[0].toUpperCase()}${target.kind.slice(1)} startled (-${damage} HP)`, state.time);
              }
            }
          }
        } else if (!hit || hit.type === BEDROCK) {
          p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
        } else {
          const sameTarget = p.mineX === hit.x && p.mineY === hit.y && p.mineZ === hit.z && p.mineBlock === hit.type;
          if (!sameTarget) {
            p.mineX = hit.x; p.mineY = hit.y; p.mineZ = hit.z; p.mineBlock = hit.type; p.mineProgress = 0;
          }
          const held = selectedItem(p);
          const hasWoodenPickaxe = held === WOODEN_PICKAXE;
          const hasStonePickaxe = held === STONE_PICKAXE;
          const hasPickaxe = hasWoodenPickaxe || hasStonePickaxe || held === COPPER_PICKAXE || held === IRON_PICKAXE;
          const needsAnyPickaxe = hit.type === COAL_ORE || hit.type === COPPER_ORE || hit.type === AMBER_ORE || hit.type === SALT_ORE || hit.type === TIN_ORE || hit.type === DEEPSLATE;
          const needsStonePickaxe = hit.type === IRON_ORE || hit.type === GOLD_ORE || hit.type === DIAMOND_ORE || hit.type === OBSIDIAN || hit.type === AMETHYST_ORE || hit.type === ROSE_QUARTZ_ORE;
          const canMineOre = needsStonePickaxe ? hasStonePickaxe : (needsAnyPickaxe ? hasPickaxe : true);
          if ((needsAnyPickaxe || needsStonePickaxe) && !canMineOre) {
            p.mineProgress = 0;
            if (state.time % TICK_RATE === 0) {
              const needed = needsStonePickaxe ? 'a stone pickaxe' : 'a pickaxe';
              setNotice(p, `You need ${needed} for this block`, state.time);
            }
          } else {
            // Stone can be broken by hand, but it takes 8 seconds and yields no stone item.
            const handMiningStone = hit.type === STONE && !hasPickaxe;
            const requiredTicks = handMiningStone ? TICK_RATE * 8 : miningTicks(hit.type, held);
            p.mineProgress = Math.min(1, p.mineProgress + 1 / requiredTicks);
            if (p.mineProgress >= 1) {
              const drop = handMiningStone ? AIR : dropFor(hit.type);
              setWorldBlock(state, hit.x, hit.y, hit.z, AIR);
              state.breakEvents = [...state.breakEvents, { id: state.nextBreakEventId++, x: hit.x, y: hit.y, z: hit.z, block: hit.type, time: state.time }].slice(-48);
              scheduleFallingSand(state, hit.x, hit.y + 1, hit.z);
              if (drop !== AIR) {
                const yieldCount = hit.type === CLAY ? 2 + Math.floor(ctx.rng() * 3) : 1;
                spawnDrop(state, ctx.physics, drop, hit.x, hit.y, hit.z, () => ctx.rng(), yieldCount);
              }
              scheduleWaterFlow(state, hit.x, hit.y, hit.z);
              releaseUnsupportedPlants(state, ctx.physics, hit.x, hit.y, hit.z, () => ctx.rng());
              // Every tree leaf has a small fruit chance; extra fruit from one leaf remains rare.
              if ((hit.type === LEAVES || hit.type === BIRCH_LEAVES || hit.type === PINE_LEAVES || hit.type === SNOW_PINE_LEAVES) && ctx.rng() < 0.012) {
                spawnDrop(state, ctx.physics, APPLE, hit.x, hit.y, hit.z, () => ctx.rng());
                if (ctx.rng() < 0.002) spawnDrop(state, ctx.physics, APPLE, hit.x, hit.y, hit.z, () => ctx.rng());
                if (ctx.rng() < 0.16) spawnDrop(state, ctx.physics, SWEET_BERRIES, hit.x, hit.y, hit.z, () => ctx.rng());
              }
              if (hit.type === CACTUS && ctx.rng() < 0.18) spawnDrop(state, ctx.physics, CACTUS_FRUIT, hit.x, hit.y, hit.z, () => ctx.rng());
              if (hit.type === GRASS && ctx.rng() < 0.12) spawnDrop(state, ctx.physics, SEEDS, hit.x, hit.y, hit.z, () => ctx.rng());
              if ((hit.type === PINE_LEAVES || hit.type === SNOW_PINE_LEAVES) && ctx.rng() < 0.11) spawnDrop(state, ctx.physics, PINE_CONE, hit.x, hit.y, hit.z, () => ctx.rng());
              if ((hit.type === BROWN_MUSHROOM || hit.type === RED_MUSHROOM) && ctx.rng() < 0.22) spawnDrop(state, ctx.physics, GLOW_BERRIES, hit.x, hit.y, hit.z, () => ctx.rng());
              if (hit.type === AMBER_ORE && ctx.rng() < 0.22) spawnDrop(state, ctx.physics, SULFUR_CRYSTAL, hit.x, hit.y, hit.z, () => ctx.rng());
              if ((hit.type === SHORT_GRASS || hit.type === TALL_GRASS) && ctx.rng() < 0.035) spawnDrop(state, ctx.physics, BEETROOT_SEEDS, hit.x, hit.y, hit.z, () => ctx.rng());
              if ((hit.type === GLOWCAP_BLOCK || hit.type === RED_MUSHROOM_BLOCK || hit.type === BROWN_MUSHROOM_BLOCK || hit.type === BLUEBERRY_BUSH_BLOCK || hit.type === SNOW_PINE_LEAVES) && ctx.rng() < 0.28) spawnDrop(state, ctx.physics, BLUEBERRY_ITEM, hit.x, hit.y, hit.z, () => ctx.rng());
              if (hit.type === COPPER_ORE && ctx.rng() < 0.12) spawnDrop(state, ctx.physics, COPPER_INGOT, hit.x, hit.y, hit.z, () => ctx.rng());
              if ((hit.type === SNOW || hit.type === PACKED_SNOW) && ctx.rng() < 0.65) spawnDrop(state, ctx.physics, SNOWBALL, hit.x, hit.y, hit.z, () => ctx.rng(), 1 + (ctx.rng() < 0.25 ? 1 : 0));
              p.xp += hit.type === COAL_ORE || hit.type === DIAMOND_ORE || hit.type === AMETHYST_ORE ? 5 : hit.type === IRON_ORE || hit.type === GOLD_ORE || hit.type === COPPER_ORE ? 3 : 1;
              const message = handMiningStone ? 'Stone broken by hand — no drop' : `Broke ${hit.type === COAL_ORE ? 'coal ore' : hit.type === LOG ? 'wood' : 'block'} — collect the drop`;
              setNotice(p, message, state.time);
              p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
            }
          }
        }
      } else {
        p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
      }

      if (!p.mine && p.actionCooldown === 0 && p.placePressed) {
        const item = selectedItem(p);
        const foodValue = item === APPLE || item === HONEY_BOTTLE ? 6 : item === BERRY_SYRUP ? 7 : item === DOG_TREAT ? 5 : item === BEETROOT ? 3 : item === RAW_PORK || item === RAW_BEEF || item === RAW_MUTTON ? 4 : item === RAW_CHICKEN || item === CACTUS_FRUIT ? 3 : item === SWEET_BERRIES || item === GLOW_BERRIES || item === BLUEBERRY_ITEM ? 2 : item === AMBER ? 1 : 0;
        if (foodValue > 0 && p.counts[p.selected] > 0 && (p.hunger < 20 || ((item === HONEY_BOTTLE || item === BERRY_SYRUP) && p.thirst < 20))) {
          p.hunger = Math.min(20, p.hunger + foodValue);
          const hydration = item === BERRY_SYRUP ? 5 : item === HONEY_BOTTLE ? 3 : item === APPLE ? 2 : item === SWEET_BERRIES || item === GLOW_BERRIES || item === BLUEBERRY_ITEM || item === CACTUS_FRUIT ? 1 : 0;
          p.thirst = Math.min(20, p.thirst + hydration);
          p.counts[p.selected]--;
          if (p.counts[p.selected] <= 0) { p.counts[p.selected] = 0; p.slots[p.selected] = AIR; }
          setNotice(p, `Ate food (+${foodValue} hunger)`, state.time);
        } else {
          const placeable = item === GRASS || item === DIRT || item === STONE || item === LOG || item === LEAVES || item === SAND || item === SNOW || item === PLANKS || item === CRAFTING_TABLE || item === STONE_BRICKS || item === CACTUS || item === YELLOW_FLOWER || item === RED_FLOWER || item === WOOL || item === SANDSTONE || item === COBBLESTONE || item === BRICK_BLOCK || item === IRON_ORE || item === GOLD_ORE || item === TORCH || item === MOSSY_STONE || item === FURNACE || item === GRANITE || item === OBSIDIAN || item === DIAMOND_ORE || item === COPPER_ORE || item === CLAY || item === MUD || item === ICE || item === BASALT || item === MOSS || item === RED_SAND || item === PACKED_DIRT || item === AMETHYST_ORE || item === BIRCH_LOG || item === BIRCH_LEAVES || item === PINE_LOG || item === PINE_LEAVES || item === LIMESTONE || item === MARBLE || item === GLOWSTONE || item === AMBER_ORE || item === BLUE_ORCHID || item === BROWN_MUSHROOM || item === RED_MUSHROOM || item === FERN || item === LAVA || item === MAGMA || item === MANGROVE_LOG || item === MANGROVE_LEAVES || item === ACACIA_LOG || item === ACACIA_LEAVES || item === CHERRY_LOG || item === CHERRY_LEAVES || item === BAMBOO || item === CRYSTAL_ORE || item === MOSSY_MARBLE || item === DRIED_MUD || item === TUFF || item === TUFF_BRICKS || item === REDWOOD_LOG || item === REDWOOD_PLANKS || item === REDWOOD_LEAVES || item === DRIPSTONE || item === POINTED_DRIPSTONE || item === MANGROVE_ROOTS || item === GLOW_LICHEN || item === SCULK || item === SCULK_SENSOR || item === SUSPICIOUS_SAND || item === CHISELED_STONE || item === COPPER_GRATE || item === AMETHYST_CLUSTER || item === BIRCH_PLANKS || item === PINE_PLANKS || item === MANGROVE_PLANKS || item === ACACIA_PLANKS || item === CHERRY_PLANKS || item === BAMBOO_PLANKS || item === WHITE_DAISY || item === PURPLE_WILDFLOWER || item === GLOWCAP || item === MOSSY_BRICKS || item === CRACKED_STONE_BRICKS || item === QUARTZ || item === COPPER_BLOCK_TYPE || item === BLUE_ICE || item === CALCITE || item === DEEPSLATE || item === DEEPSLATE_BRICKS || item === MOSSY_COBBLESTONE || item === SMOOTH_SANDSTONE || item === TERRACOTTA || item === PRISMARINE || item === SEA_LANTERN || item === PACKED_ICE || item === DARK_OAK_LOG || item === DARK_OAK_LEAVES || item === DARK_OAK_PLANKS || item === SALT_ORE || item === TIN_ORE || item === TIN_BLOCK || item === MARBLE_BRICKS || item === POLISHED_BASALT || item === ROSE_QUARTZ_ORE || item === BEEHIVE || item === MOSSY_OAK_PLANKS_BLOCK || item === SLATE_TILES_BLOCK || item === BLUEBERRY_BUSH_BLOCK || item === SNOW_PINE_LEAVES || item === ICE_BRICKS || item === PACKED_SNOW || item === COPPER_LANTERN || item === FROZEN_DIRT || item === SNOW_BRICKS;
          if (placeable && p.counts[p.selected] > 0) {
            const hit = traceBlock(state, p);
            if (hit && canPlaceAt(state, p, hit.placeX, hit.placeY, hit.placeZ)) {
              setWorldBlock(state, hit.placeX, hit.placeY, hit.placeZ, item);
              p.counts[p.selected]--;
              if (p.counts[p.selected] <= 0) { p.counts[p.selected] = 0; p.slots[p.selected] = AIR; }
              setNotice(p, `Placed ${item === PLANKS ? 'planks' : 'block'}`, state.time);
            }
          }
        }
        // Consume this click exactly once even if it was a food-use or invalid placement attempt.
        p.placePressed = false;
        p.actionCooldown = Math.max(1, Math.round(TICK_RATE * (5 / 60)));
      }
      writePlayerToEcs(playerEcs, id, p);
    }

    simulateFallingSand(state);
    simulateWaterFlow(state);
    simulateAnimals(state, ctx.physics, () => ctx.rng());
    resolvePlayerCollisions(state, playerIds);
    resolvePlayerAnimalCollisions(state, playerIds);
    // Resync collision-free Rapier fingerprint anchors after authoritative separation.
    for (const id of playerIds) {
      const p = state.players[id];
      if (!p) continue;
      const body = ctx.physics.getRigidBody(p.body);
      body?.setNextKinematicTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z });
      writePlayerToEcs(playerEcs, id, p);
    }

    // Only chunks touched by edits rebuild their collision mesh; other colliders stay in place.
    refreshTerrainColliders(state, ctx.physics);
    ctx.physics.step();

    // Copy physics poses into plain serializable data for the renderer and prediction.
    for (const id of playerIds) {
      const p = state.players[id];
      let body = ctx.physics.getRigidBody(p.body);
      if (!body) {
        p.body = createPlayerBody(ctx.physics, p);
        body = ctx.physics.getRigidBody(p.body);
      }
      if (!body) continue;
      // Dead players stay anchored and cannot accumulate fall damage or other late-step
      // state changes while waiting for the explicit Respawn input.
      if (p.dead) {
        writePlayerToEcs(playerEcs, id, p);
        continue;
      }
      // Keep the voxel simulation authoritative after Rapier advances the
      // kinematic target. Reading the body's solver pose here reintroduces snaps.
      if (!p.grounded) p.fallTop = Math.max(p.fallTop, p.y);
      else if (!wasGrounded[id]) {
        const fall = p.fallTop - p.y;
        if (fall > 4 && p.hurtCooldown === 0 && !p.fallThroughWater) {
          p.health = Math.max(0, p.health - Math.ceil((fall - 3) * 2));
          p.hurtTicks = Math.max(p.hurtTicks, 12);
          p.hurtCooldown = Math.max(1, Math.round(TICK_RATE * 0.5));
          setNotice(p, 'Ouch! Watch your step', state.time);
        }
        p.fallTop = p.y;
        p.fallThroughWater = false;
      }
      if (!p.dead && (p.health <= 0 || p.y < -5)) {
        // Death is authoritative: release every occupied inventory/crafting stack into the world,
        // clear the player's inventory, and wait for a deliberate Respawn button action.
        const respawnWasAlreadyRequested = p.respawnRequested;
        dropPlayerInventory(state, ctx.physics, p, () => ctx.rng());
        p.dead = true; p.respawnRequested = respawnWasAlreadyRequested;
        p.health = 0; p.vx = 0; p.vy = 0; p.vz = 0; p.move = [0, 0]; p.sprinting = false; p.crouching = false;
        p.jumpHeld = false; p.jumpRequested = false; p.mine = false; p.place = false; p.placePressed = false;
        p.knockbackX = 0; p.knockbackZ = 0; p.mineProgress = 0;
        body.setTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        setNotice(p, 'You died — your items were dropped', state.time);
      }
      writePlayerToEcs(playerEcs, id, p);
    }

    // Drops are enumerated and updated through bitECS. Their Rapier bodies remain
    // authoritative for physical motion; state.drops is refreshed as a plain snapshot
    // for serialization/rendering and for rebuilding the ECS after state restoration.
    const dropEcs = ensureDropEcs(state);
    const { drop: dropIdentity, data: dropData } = dropEcs.components;
    const remainingDrops: DroppedItem[] = [];
    const dropEntities = [...query(dropEcs.world, [dropIdentity, dropData])];
    // bitECS entity IDs are an implementation detail and can differ after rollback.
    // Process drops in their persistent, serializable game-ID order so ECS allocation
    // history cannot change pickup order, state.drops order or deterministic hashes.
    dropEntities.sort((a, b) => (dropData.id[a] ?? 0) - (dropData.id[b] ?? 0));
    for (const eid of dropEntities) {
      if (!dropIdentity.active[eid]) continue;
      const dropId = dropData.id[eid];
      const bodyHandle = dropData.body[eid];
      const body = ctx.physics.getRigidBody(bodyHandle);
      if (!body) {
        removeDropFromEcs(dropEcs, dropId);
        continue;
      }
      const translation = body.translation();
      dropData.x[eid] = translation.x;
      dropData.y[eid] = translation.y;
      dropData.z[eid] = translation.z;
      dropData.age[eid] += 1;
      const dropX = dropData.x[eid];
      const dropY = dropData.y[eid];
      const dropZ = dropData.z[eid];
      const dropAge = dropData.age[eid];
      const itemType = dropData.item[eid];
      let remainingCount = Math.max(1, Math.floor(dropData.count[eid] || 1));
      let collected = false;
      if (dropAge >= Math.max(1, Math.round(TICK_RATE * 0.3))) {
        for (const id of playerIds) {
          const p = state.players[id];
          if (!p || p.dead) continue;
          const dx = p.x - dropX;
          const dy = p.y + 0.65 - dropY;
          const dz = p.z - dropZ;
          if (dx * dx + dy * dy + dz * dz > 1.55 * 1.55) continue;
          const before = remainingCount;
          remainingCount = addItem(p, itemType, remainingCount);
          if (remainingCount < before) dropData.count[eid] = remainingCount;
          if (remainingCount <= 0) {
            removeRigidBody(ctx.physics, bodyHandle);
            collected = true;
            break;
          }
        }
      }
      if (collected || dropAge > TICK_RATE * 180) {
        if (!collected) removeRigidBody(ctx.physics, bodyHandle);
        removeDropFromEcs(dropEcs, dropId);
      } else {
        remainingDrops.push(snapshotDrop(dropEcs, eid));
      }
    }
    state.drops = remainingDrops;
  },

  fingerprint(state, id, { physics }) {
    const p = state.players[id];
    if (!p || !physics.getRigidBody(p.body)) return 0;
    return bodyFingerprint(physics, p.body);
  },

  render(state) {
    // Expose only plain state data. Physics handles remain internal; positions are copied above.
    return {
      worldSeed: state.blocks.seed,
      modifiedChunks: state.blocks.modified,
      chunkVersions: state.blocks.versions,
      players: state.players,
      drops: state.drops,
      animals: state.animals,
      animalDeathEvents: state.animalDeathEvents,
      criticalHitEvents: state.criticalHitEvents,
      fallingSand: state.fallingSand,
      breakEvents: state.breakEvents,
      time: state.time,
    };
  },
});
