/**
 * Moddcraft: a small deterministic, multiplayer voxel-survival sandbox.
 * World rules live here; the client only draws the state and sends typed input.
 */
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defineSim } from '@moddio/sim';
import { addComponent, addEntity, createWorld, query, removeEntity } from 'bitecs';
import { bodyFingerprint, rapier } from '@moddio/sim/rapier';
import { generateTerrainChunk, terrainChunkIndex, terrainChunkKey, terrainHeight, TERRAIN_CHUNK_SIZE, TERRAIN_WORLD_HEIGHT, SHORT_GRASS_BLOCK, TALL_GRASS_BLOCK, WATER_BLOCK, type TerrainModifications } from './worldgen.js';

const WORLD_H = TERRAIN_WORLD_HEIGHT;
const CHUNK_SIZE = TERRAIN_CHUNK_SIZE;
const TICK_RATE = 20;
const DAY_TICKS = TICK_RATE * 60 * 20; // 20-minute day at the actual room tick rate
const WALK_SPEED = 6.2;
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

type Player = {
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  move: [number, number];
  lastInputTick: number;
  jumpHeld: boolean;
  jumpRequested: boolean;
  jumpBuffer: number;
  coyoteTicks: number;
  mine: boolean;
  place: boolean;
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

type DroppedItem = { id: number; item: number; body: number; x: number; y: number; z: number; age: number };
type FallingSand = { x: number; y: number; z: number };
type FlowingWater = { x: number; y: number; z: number; distance: number };
type AnimalKind = 'pig' | 'sheep' | 'cow' | 'chicken';
type Animal = { id: number; kind: AnimalKind; x: number; y: number; z: number; yaw: number; direction: number; dirX: number; dirZ: number; hp: number; hurtTicks: number; knockbackX: number; knockbackZ: number; nextWanderAt: number; speed: number };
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
  fallingSand: FallingSand[];
  flowingWater: FlowingWater[];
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
      data: { id: [], item: [], body: [], x: [], y: [], z: [], age: [] },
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
  return type === YELLOW_FLOWER || type === RED_FLOWER || type === SHORT_GRASS || type === TALL_GRASS;
}

function isNonSolidBlock(type: number): boolean {
  return type === AIR || type === WATER || isDecorationBlock(type);
}

function highestBlock(blocks: TerrainWorld, x: number, z: number): number {
  for (let y = WORLD_H - 1; y >= 0; y--) {
    const type = blockAt(blocks, x, y, z);
    if (!isNonSolidBlock(type)) return y;
  }
  return 0;
}

function animalHealth(kind: AnimalKind): number { return kind === 'chicken' ? 2 : 4; }
function animalSpeed(kind: AnimalKind): number { return kind === 'chicken' ? 1.25 : kind === 'pig' ? 1.05 : 0.92; }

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

function trySpawnAnimal(state: ModdcraftState, kind: AnimalKind, x: number, z: number, rng: () => number): boolean {
  const bx = Math.floor(x), bz = Math.floor(z);
  const groundY = terrainHeight(state.blocks.seed, bx, bz);
  const surface = blockAt(state.blocks, bx, groundY, bz);
  if (surface !== GRASS && surface !== SNOW) return false;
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
    nextWanderAt: state.time + 30 + Math.floor(rng() * 150), speed: animalSpeed(kind),
  });
  return true;
}

function seedStartingAnimals(state: ModdcraftState, rng: () => number): void {
  const kinds: AnimalKind[] = ['pig', 'sheep', 'cow', 'chicken'];
  let attempts = 0;
  while (state.animals.length < 10 && attempts < 200) {
    attempts++;
    const offset = randomGridOffset(rng, 9, 34);
    const kind = kinds[Math.floor(rng() * kinds.length)];
    trySpawnAnimal(state, kind, offset.x, offset.z, rng);
  }
}

function spawnWildlifeNearPlayers(state: ModdcraftState, rng: () => number): void {
  if (state.time % (TICK_RATE * 4) !== 0 || state.animals.length >= 36) return;
  const playerIds = Object.keys(state.players).sort();
  if (!playerIds.length) return;
  // At most one animal is added per four seconds, keeping exploration populated but bounded.
  for (const playerId of playerIds) {
    if (rng() > 0.7) continue;
    const player = state.players[playerId];
    const offset = randomGridOffset(rng, 9, 28);
    const x = Math.floor(player.x) + offset.x;
    const z = Math.floor(player.z) + offset.z;
    const kinds: AnimalKind[] = ['pig', 'sheep', 'cow', 'chicken'];
    if (trySpawnAnimal(state, kinds[Math.floor(rng() * kinds.length)], x, z, rng)) return;
  }
}

function simulateAnimals(state: ModdcraftState, rng: () => number): void {
  spawnWildlifeNearPlayers(state, rng);
  const dt = 1 / TICK_RATE;
  const players = Object.keys(state.players).sort().map((id) => state.players[id]).filter(Boolean);
  let writeIndex = 0;
  for (let animalIndex = 0; animalIndex < state.animals.length; animalIndex++) {
    const animal = state.animals[animalIndex];
    if (animal.hurtTicks > 0) animal.hurtTicks--;
    // Keep only a fixed next-change time in replicated state; don't mutate countdowns every tick.
    if (state.time >= animal.nextWanderAt) {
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
      const nx = animal.x + direction.dx * step + animal.knockbackX * dt;
      const nz = animal.z + direction.dz * step + animal.knockbackZ * dt;
      animal.knockbackX *= 0.78;
      animal.knockbackZ *= 0.78;
      const gx = Math.floor(nx), gz = Math.floor(nz);
      const groundY = terrainHeight(state.blocks.seed, gx, gz);
      const surface = blockAt(state.blocks, gx, groundY, gz);
      const obstacle = blockAt(state.blocks, gx, groundY + 1, gz);
      const verticalDifference = Math.abs((groundY + 1) - animal.y);
      if ((surface === GRASS || surface === SNOW) && verticalDifference <= 1.25 &&
          (obstacle === AIR || isDecorationBlock(obstacle))) {
        animal.x = nx; animal.z = nz; animal.y = groundY + 1;
      } else {
        // Turn to another fixed direction when blocked, rather than accumulating a random float angle.
        animal.direction = (animal.direction + 2 + Math.floor(rng() * 5)) % ANIMAL_DIRECTIONS.length;
        animal.yaw = ANIMAL_DIRECTIONS[animal.direction].yaw;
        animal.dirX = ANIMAL_DIRECTIONS[animal.direction].dx;
        animal.dirZ = ANIMAL_DIRECTIONS[animal.direction].dz;
        animal.nextWanderAt = state.time + 20 + Math.floor(rng() * 40);
      }
    }
    // Remove wildlife that has been left far behind; nearby players always retain local fauna.
    const nearby = players.length === 0 || players.some((player) => (player.x - animal.x) ** 2 + (player.z - animal.z) ** 2 <= 128 ** 2);
    if (nearby) {
      if (writeIndex !== animalIndex) state.animals[writeIndex] = animal;
      writeIndex++;
    }
  }
  // Preserve array/object identity on ordinary ticks; only mutate the collection when wildlife is removed.
  if (writeIndex !== state.animals.length) state.animals.length = writeIndex;
}

type AnimalRayHit = { animal: Animal; distance: number };
function traceAnimal(state: ModdcraftState, p: Player): AnimalRayHit | null {
  const ox = p.x, oy = p.y + 1.62, oz = p.z;
  const cp = Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
  let closest: AnimalRayHit | null = null;
  for (const animal of state.animals) {
    const ax = animal.x - ox, ay = animal.y + (animal.kind === 'chicken' ? 0.42 : 0.56) - oy, az = animal.z - oz;
    const along = ax * dx + ay * dy + az * dz;
    if (along <= 0 || along > REACH || (closest && along >= closest.distance)) continue;
    const perpendicular2 = Math.max(0, ax * ax + ay * ay + az * az - along * along);
    const radius = animal.kind === 'chicken' ? 0.38 : animal.kind === 'cow' ? 0.67 : 0.56;
    if (perpendicular2 <= radius * radius) closest = { animal, distance: along };
  }
  return closest;
}

type PlayerRayHit = { playerId: string; player: Player; distance: number };
function tracePlayer(state: ModdcraftState, playerId: string, p: Player): PlayerRayHit | null {
  const ox = p.x, oy = p.y + 1.62, oz = p.z;
  const cp = Math.cos(p.pitch);
  const dx = Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
  const horizontalSquared = dx * dx + dz * dz;
  let closest: PlayerRayHit | null = null;
  if (horizontalSquared < 0.0001) return null;
  // A vertical cylinder approximates the avatar hitbox better than a sphere around its chest.
  for (const otherId of Object.keys(state.players).sort()) {
    if (otherId === playerId) continue;
    const other = state.players[otherId];
    if (!other || other.health <= 0) continue;
    const ax = other.x - ox, az = other.z - oz;
    const along = (ax * dx + az * dz) / horizontalSquared;
    if (along <= 0 || along > REACH || (closest && along >= closest.distance)) continue;
    const rx = ox + dx * along - other.x;
    const rz = oz + dz * along - other.z;
    if (rx * rx + rz * rz > 0.62 * 0.62) continue;
    const rayY = oy + dy * along;
    if (rayY < other.y + 0.05 || rayY > other.y + PLAYER_HEIGHT + 0.05) continue;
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
  const maxY = Math.min(WORLD_H - 1, Math.floor(p.y + PLAYER_HEIGHT - 0.08));
  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (blockAt(blocks, x, y, z) === CACTUS) return true;
      }
    }
  }
  return false;
}

function killAnimal(state: ModdcraftState, world: RapierWorld, animal: Animal, p: Player, rng: () => number): void {
  const amount = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  if (animal.kind === 'pig') {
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

function setWorldBlock(state: ModdcraftState, x: number, y: number, z: number, type: number): void {
  if (!inside(x, y, z)) return;
  const currentType = blockAt(state.blocks, x, y, z);
  if (currentType === type) return;
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const key = terrainChunkKey(cx, cz);
  const index = indexOf(x, y, z);
  // Keep the generated chunk cache immutable, and replace both levels of the sparse
  // modification map so rollback/render-state replication sees AIR (0) edits reliably.
  state.blocks.modified = {
    ...state.blocks.modified,
    [key]: { ...(state.blocks.modified[key] || {}), [String(index)]: type },
  };
  markChunkDirty(state, x, z);
}

function scheduleFallingSand(state: ModdcraftState, x: number, y: number, z: number): void {
  if (y <= 1 || blockAt(state.blocks, x, y, z) !== SAND || !isNonSolidBlock(blockAt(state.blocks, x, y - 1, z))) return;
  if (state.fallingSand.some((entry) => entry.x === x && entry.y === y && entry.z === z)) return;
  state.fallingSand = [...state.fallingSand, { x, y, z }];
}

function plantSupportDrop(block: number): number {
  if (block === SHORT_GRASS || block === TALL_GRASS) return SEEDS;
  return dropFor(block);
}

function releaseUnsupportedPlants(state: ModdcraftState, world: RapierWorld, x: number, y: number, z: number, rng: () => number): void {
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
  const queued = state.fallingSand.slice().sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
  const candidates = new Map<string, FallingSand>();
  const addCandidate = (x: number, y: number, z: number) => candidates.set(`${x},${y},${z}`, { x, y, z });
  for (const sand of queued) {
    if (blockAt(state.blocks, sand.x, sand.y, sand.z) !== SAND || sand.y <= 1) continue;
    const below = blockAt(state.blocks, sand.x, sand.y - 1, sand.z);
    if (!isNonSolidBlock(below)) continue;
    if (isDecorationBlock(below) || below === CACTUS) {
      setWorldBlock(state, sand.x, sand.y - 1, sand.z, AIR);
    }
    // One authoritative block per queued position falls one voxel each tick; it can
    // replace water and pushes the next unsupported sand block into the active queue.
    setWorldBlock(state, sand.x, sand.y, sand.z, AIR);
    setWorldBlock(state, sand.x, sand.y - 1, sand.z, SAND);
    if (sand.y - 1 > 1 && isNonSolidBlock(blockAt(state.blocks, sand.x, sand.y - 2, sand.z))) {
      addCandidate(sand.x, sand.y - 1, sand.z);
    }
    if (blockAt(state.blocks, sand.x, sand.y + 1, sand.z) === SAND && isNonSolidBlock(blockAt(state.blocks, sand.x, sand.y, sand.z))) {
      addCandidate(sand.x, sand.y + 1, sand.z);
    }
  }
  // Recheck support after every move. Candidates are coordinates in serializable state,
  // never physics handles, so rollback can replay falling identically.
  state.fallingSand = Array.from(candidates.values())
    .filter((entry) => entry.y > 1 && blockAt(state.blocks, entry.x, entry.y, entry.z) === SAND && isNonSolidBlock(blockAt(state.blocks, entry.x, entry.y - 1, entry.z)))
    .sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
}

function queueFlowCell(state: ModdcraftState, x: number, y: number, z: number, distance: number): void {
  if (!inside(x, y, z) || distance > 12) return;
  const type = blockAt(state.blocks, x, y, z);
  if (type !== AIR && !isDecorationBlock(type)) return;
  const key = `${x},${y},${z}`;
  const existing = state.flowingWater.find((entry) => `${entry.x},${entry.y},${entry.z}` === key);
  if (existing) {
    if (distance < existing.distance) {
      state.flowingWater = state.flowingWater.map((entry) => `${entry.x},${entry.y},${entry.z}` === key ? { ...entry, distance } : entry);
    }
    return;
  }
  state.flowingWater = [...state.flowingWater, { x, y, z, distance }];
}

function scheduleWaterFlow(state: ModdcraftState, x: number, y: number, z: number): void {
  // Only begin a flow where a freshly opened cell touches real water. A bounded frontier
  // prevents a single mining action from flooding the entire infinite world.
  const type = blockAt(state.blocks, x, y, z);
  if (type !== AIR && !isDecorationBlock(type)) return;
  const offsets = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  if (offsets.some(([dx, dy, dz]) => blockAt(state.blocks, x + dx, y + dy, z + dz) === WATER)) {
    queueFlowCell(state, x, y, z, 0);
  }
}

function simulateWaterFlow(state: ModdcraftState): void {
  if (state.flowingWater.length === 0) return;
  const queued = state.flowingWater.slice().sort((a, b) => a.distance - b.distance || b.y - a.y || a.x - b.x || a.z - b.z);
  const next = new Map<string, FlowingWater>();
  const keep = (entry: FlowingWater) => {
    const key = `${entry.x},${entry.y},${entry.z}`;
    const old = next.get(key);
    if (!old || entry.distance < old.distance) next.set(key, entry);
  };
  let processed = 0;
  for (const cell of queued) {
    if (processed >= 12) { keep(cell); continue; }
    const type = blockAt(state.blocks, cell.x, cell.y, cell.z);
    if (type !== AIR && !isDecorationBlock(type)) continue;
    const offsets = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
    const touchesWater = offsets.some(([dx, dy, dz]) => blockAt(state.blocks, cell.x + dx, cell.y + dy, cell.z + dz) === WATER);
    if (!touchesWater) continue;
    // Water takes the open downward route first, then spreads along connected air spaces.
    setWorldBlock(state, cell.x, cell.y, cell.z, WATER);
    processed++;
    if (cell.distance < 12) {
      const targets = [
        [cell.x, cell.y - 1, cell.z],
        [cell.x - 1, cell.y, cell.z], [cell.x, cell.y, cell.z - 1],
        [cell.x, cell.y, cell.z + 1], [cell.x + 1, cell.y, cell.z],
      ];
      for (const [x, y, z] of targets) {
        if (!inside(x, y, z)) continue;
        const targetType = blockAt(state.blocks, x, y, z);
        if (targetType === AIR || isDecorationBlock(targetType)) keep({ x, y, z, distance: cell.distance + 1 });
      }
    }
  }
  state.flowingWater = Array.from(next.values())
    .sort((a, b) => a.distance - b.distance || b.y - a.y || a.x - b.x || a.z - b.z);
}

function solidAt(blocks: TerrainWorld, _x: number, y: number, _z: number): boolean {
  if (y < 0) return true;
  if (y >= WORLD_H) return false;
  return !isNonSolidBlock(blockAt(blocks, _x, y, _z));
}

function canOccupy(blocks: TerrainWorld, x: number, y: number, z: number): boolean {
  const minX = Math.floor(x - PLAYER_RADIUS + 0.001);
  const maxX = Math.floor(x + PLAYER_RADIUS - 0.001);
  const minZ = Math.floor(z - PLAYER_RADIUS + 0.001);
  const maxZ = Math.floor(z + PLAYER_RADIUS - 0.001);
  const minY = Math.floor(y + 0.001);
  const maxY = Math.floor(y + PLAYER_HEIGHT - 0.001);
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

function selectedItem(p: Player): number {
  return p.slots[p.selected] || AIR;
}

function craft(p: Player, recipe: number, time: number): void {
  let made = false;
  if (recipe === 1 && itemCount(p, LOG) >= 1 && hasOutputSpace(p, PLANKS, 4, [{ item: LOG, count: 1 }])) {
    removeItem(p, LOG, 1); addItem(p, PLANKS, 4); made = true;
  } else if (recipe === 2 && itemCount(p, PLANKS) >= 2 && hasOutputSpace(p, STICKS, 4, [{ item: PLANKS, count: 2 }])) {
    removeItem(p, PLANKS, 2); addItem(p, STICKS, 4); made = true;
  } else if (recipe === 3 && itemCount(p, PLANKS) >= 4 && hasOutputSpace(p, CRAFTING_TABLE, 1, [{ item: PLANKS, count: 4 }])) {
    removeItem(p, PLANKS, 4); addItem(p, CRAFTING_TABLE, 1); made = true;
  } else if (recipe === 4 && itemCount(p, PLANKS) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, WOODEN_PICKAXE, 1, [{ item: PLANKS, count: 3 }, { item: STICKS, count: 2 }])) {
    removeItem(p, PLANKS, 3); removeItem(p, STICKS, 2); addItem(p, WOODEN_PICKAXE, 1); made = true;
  } else if (recipe === 5 && itemCount(p, STONE) >= 3 && itemCount(p, STICKS) >= 2 && hasOutputSpace(p, STONE_PICKAXE, 1, [{ item: STONE, count: 3 }, { item: STICKS, count: 2 }])) {
    removeItem(p, STONE, 3); removeItem(p, STICKS, 2); addItem(p, STONE_PICKAXE, 1); made = true;
  }
  setNotice(p, made ? 'Crafted!' : 'Need materials and inventory space', time);
}

type CraftGridRecipe = { item: number; amount: number; consumed: number[] };
function getCraftGridRecipe(p: Player): CraftGridRecipe | null {
  const grid = p.craftingTableOpen ? p.craftSlots.slice(0, 9) : p.craftSlots.slice(0, 4);
  const occupied = grid.map((item, index) => item > 0 ? index : -1).filter((index) => index >= 0);
  if (occupied.length === 1 && grid[occupied[0]] === LOG) {
    return { item: PLANKS, amount: 4, consumed: [occupied[0]] };
  }

  // A 2×2 square of planks crafts a table in either grid size.
  const squareStarts = p.craftingTableOpen ? [0, 1, 3, 4] : [0];
  for (const topLeft of squareStarts) {
    const row = p.craftingTableOpen ? Math.floor(topLeft / 3) : 0;
    const col = p.craftingTableOpen ? topLeft % 3 : 0;
    const indices = p.craftingTableOpen
      ? [row * 3 + col, row * 3 + col + 1, (row + 1) * 3 + col, (row + 1) * 3 + col + 1]
      : [0, 1, 2, 3];
    if (indices.every((index) => grid[index] === PLANKS) && occupied.length === 4 && indices.every((index) => occupied.includes(index))) {
      return { item: CRAFTING_TABLE, amount: 1, consumed: indices };
    }
  }

  if (occupied.length === 2 && occupied.every((index) => grid[index] === PLANKS)) {
    const a = occupied[0], b = occupied[1];
    const width = p.craftingTableOpen ? 3 : 2;
    const adjacent = (Math.floor(a / width) === Math.floor(b / width) && Math.abs(a - b) === 1) || Math.abs(a - b) === width;
    if (adjacent) return { item: STICKS, amount: 4, consumed: occupied };
  }

  if (p.craftingTableOpen && occupied.length === 5) {
    const woodPick = grid[0] === PLANKS && grid[1] === PLANKS && grid[2] === PLANKS && grid[4] === STICKS && grid[7] === STICKS;
    const stonePick = grid[0] === STONE && grid[1] === STONE && grid[2] === STONE && grid[4] === STICKS && grid[7] === STICKS;
    if (woodPick) return { item: WOODEN_PICKAXE, amount: 1, consumed: [0, 1, 2, 4, 7] };
    if (stonePick) return { item: STONE_PICKAXE, amount: 1, consumed: [0, 1, 2, 4, 7] };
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

function applyInventoryAction(p: Player, from: number, to: number, time: number): void {
  // Normal inventory: slots 0–35, 2×2 grid 36–39, result 40.
  // At a crafting table: slots 0–35, 3×3 grid 36–44, result 45.
  const outputAddress = p.craftingTableOpen ? 45 : 40;
  const maxGridAddress = p.craftingTableOpen ? 44 : 39;
  if (from === outputAddress) {
    const recipe = getCraftGridRecipe(p);
    if (!recipe || !hasOutputSpace(p, recipe.item, recipe.amount, [])) {
      setNotice(p, recipe ? 'Inventory full' : `No matching ${p.craftingTableOpen ? '3×3' : '2×2'} recipe`, time);
      return;
    }
    addItem(p, recipe.item, recipe.amount);
    for (const index of recipe.consumed) { p.craftSlots[index] = AIR; p.craftCounts[index] = 0; }
    setNotice(p, 'Crafted!', time);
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
    if (toSlots[toIndex] !== AIR && toSlots[toIndex] !== item) return;
    if (toCounts[toIndex] >= 1) return;
    toSlots[toIndex] = item; toCounts[toIndex] = 1;
    fromCounts[fromIndex]--; if (fromCounts[fromIndex] <= 0) { fromCounts[fromIndex] = 0; fromSlots[fromIndex] = AIR; }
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
  const oy = p.y + 1.62;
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
    if (type !== AIR && type !== WATER) {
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
    const vertical = y < other.y + PLAYER_HEIGHT && y + 1 > other.y;
    if (horizontal && vertical) return false;
  }
  return true;
}

function dropFor(block: number): number {
  if (block === SHORT_GRASS || block === TALL_GRASS) return AIR;
  if (block === GRASS) return DIRT;
  if (block === COAL_ORE) return COAL;
  if (block === BEDROCK) return AIR;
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

function spawnDrop(state: ModdcraftState, world: RapierWorld, item: number, x: number, y: number, z: number, rng: () => number): void {
  // Rapier supplies the physical motion; bitECS tracks identity, item type,
  // body handle, position and age so dropped-item updates use an ECS query.
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x + 0.5, y + 0.56, z + 0.5)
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
  body.setLinvel({ x: (rng() - 0.5) * 2.0, y: 2.6 + rng() * 0.7, z: (rng() - 0.5) * 2.0 }, true);
  body.setAngvel({ x: (rng() - 0.5) * 4, y: (rng() - 0.5) * 4, z: (rng() - 0.5) * 4 }, true);
  const drop: DroppedItem = {
    id: state.nextDropId++, item, body: body.handle,
    x: x + 0.5, y: y + 0.56, z: z + 0.5, age: 0,
  };
  state.drops.push(drop);
  const dropEcs = ensureDropEcs(state);
  writeDropToEcs(dropEcs, drop);
  if (state.drops.length > 192) {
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
  else if (block === LOG) ticksAt30Hz = held === WOODEN_PICKAXE || held === STONE_PICKAXE ? 14 : 22;
  else if (block === STONE) ticksAt30Hz = held === STONE_PICKAXE ? 18 : held === WOODEN_PICKAXE ? 30 : 48;
  else if (block === COAL_ORE) ticksAt30Hz = held === STONE_PICKAXE ? 22 : 36;
  else if (block === PLANKS || block === CRAFTING_TABLE) ticksAt30Hz = 15;
  else if (block === STONE_BRICKS) ticksAt30Hz = held === STONE_PICKAXE ? 24 : 52;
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

function createPlayer(name: string, x: number, y: number, z: number): Player {
  return {
    name,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, pitch: 0,
    move: [0, 0],
    lastInputTick: 0,
    jumpHeld: false, jumpRequested: false, jumpBuffer: 0, coyoteTicks: 0, mine: false, place: false, craft: 0,
    craftingTableOpen: false, lastInteractAction: 0, lastCloseCraftAction: 0,
    craftSlots: Array<number>(9).fill(AIR), craftCounts: Array<number>(9).fill(0), lastInventoryAction: 0, inventoryFrom: 0, inventoryTo: 0,
    selected: 0,
    slots: Array<number>(36).fill(AIR),
    counts: Array<number>(36).fill(0),
    health: 20,
    hunger: 20, air: 300, drownTicks: 0, xp: 0, attackCooldown: 0, hurtTicks: 0, knockbackX: 0, knockbackZ: 0,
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

export default defineSim({
  name: 'moddcraft',
  version: '0.1-alpha.27',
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
    inventoryAction: 'u8',
    interact: 'u8',
    closeCraft: 'u8',
    inventoryFrom: 'u8',
    inventoryTo: 'u8',
    buttons: { flags: ['jump', 'mine', 'place'] },
  },

  init(ctx): ModdcraftState {
    const state: ModdcraftState = {
      blocks: makeWorld(() => ctx.rng()),
      players: {},
      drops: [],
      animals: [],
      fallingSand: [],
      flowingWater: [],
      nextAnimalId: 1,
      physicsChunkHandles: {},
      physicsChunkVersions: {},
      nextDropId: 1,
      time: 0,
    };
    seedStartingAnimals(state, () => ctx.rng());
    refreshTerrainColliders(state, ctx.physics);
    return state;
  },

  join(state, id, ctx, info) {
    let sx = 0;
    let sz = 0;
    // Spawn near the flat central clearing, avoiding other players.
    for (let radius = 0; radius < 12; radius++) {
      let found = false;
      for (let dx = -radius; dx <= radius && !found; dx++) {
        for (let dz = -radius; dz <= radius && !found; dz++) {
          const x = dx, z = dz;
          const y = highestBlock(state.blocks, x, z) + 1;
          // Player iteration in the deterministic sim must use a stable order across engines.
          const occupiedByPlayer = Object.keys(state.players).sort().some((otherId) => {
            const other = state.players[otherId];
            return Math.abs(other.x - (x + 0.5)) < 1.2 && Math.abs(other.z - (z + 0.5)) < 1.2;
          });
          if (!occupiedByPlayer && canOccupy(state.blocks, x + 0.5, y, z + 0.5)) {
            sx = x; sz = z; found = true;
          }
        }
      }
      if (found) break;
    }
    const sy = highestBlock(state.blocks, sx, sz) + 1;
    const p = createPlayer(info?.name || 'Player', sx + 0.5, sy, sz + 0.5);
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
    p.move = [input.move[0] / 127, input.move[1] / 127];
    p.yaw = input.look[0] / 1000;
    p.pitch = Math.max(-1.45, Math.min(1.45, input.look[1] / 1000));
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
      applyInventoryAction(p, input.inventoryFrom, input.inventoryTo, state.time);
    }
    const jumpDown = input.buttons.jump;
    if (jumpDown && !p.jumpHeld) p.jumpRequested = true;
    p.jumpHeld = jumpDown;
    p.mine = input.buttons.mine;
    p.place = input.buttons.place;
    const playerEcs = playerEcsByState.get(state) || synchronizePlayerEcs(state);
    writePlayerToEcs(playerEcs, id, p);
  },

  step(state, ctx) {
    state.time++;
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
      if (p.attackCooldown > 0) p.attackCooldown--;
      if (p.hurtTicks > 0) p.hurtTicks--;
      // If the client stops sending inputs (for example, a suspended background tab),
      // release held movement/actions after 1.25 seconds. Active clients refresh the heartbeat.
      if (state.time - p.lastInputTick > TICK_RATE * 1.25) {
        p.move = [0, 0];
        p.jumpHeld = false;
        p.jumpRequested = false;
        p.jumpBuffer = 0;
        p.mine = false;
        p.place = false;
        p.craft = 0;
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
      p.hungerTimer++;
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
      const feetInWater = blockAt(state.blocks, waterX, Math.floor(p.y + 0.05), waterZ) === WATER;
      const torsoInWater = blockAt(state.blocks, waterX, Math.floor(p.y + PLAYER_HEIGHT * 0.52), waterZ) === WATER;
      const headUnderwater = blockAt(state.blocks, waterX, Math.floor(p.y + PLAYER_HEIGHT - 0.08), waterZ) === WATER;
      const inWater = feetInWater || torsoInWater || headUnderwater;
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
      const desiredVx = (Math.sin(ecsYaw) * forward + Math.cos(ecsYaw) * strafe) * WALK_SPEED;
      const desiredVz = (-Math.cos(ecsYaw) * forward + Math.sin(ecsYaw) * strafe) * WALK_SPEED;

      // Jump is edge-triggered and buffered for a short window, so a quick SPACE
      // press is not lost between ticks. No automatic hopping on block faces.
      if (p.jumpRequested) p.jumpBuffer = Math.max(1, Math.round(TICK_RATE * 0.15));
      p.jumpRequested = false;
      if (p.jumpBuffer > 0 && (p.grounded || p.coyoteTicks > 0 || inWater)) {
        p.vy = inWater ? Math.max(p.vy, JUMP_SPEED * 0.55) : JUMP_SPEED;
        p.grounded = false;
        p.coyoteTicks = 0;
        p.jumpBuffer = 0;
        p.fallTop = p.y;
      } else if (p.jumpBuffer > 0) {
        p.jumpBuffer--;
      }
      if (p.grounded && p.vy < 0) p.vy = 0;

      // Water is deliberately non-buoyant: the player sinks unless SPACE is held to swim up.
      if (inWater) {
        if (p.jumpHeld || p.jumpBuffer > 0) p.vy = Math.min(5.2, p.vy + 17 * dt);
        else p.vy = Math.max(-5.0, p.vy - 11 * dt);
      } else if (!p.grounded || p.vy > 0) {
        p.vy = Math.max(-PLAYER_TERMINAL_SPEED, p.vy - PLAYER_GRAVITY * dt);
      }

      // Integrate player movement against the voxel grid. Player movement deliberately
      // ignores other players: collision against a remote avatar can differ between
      // server and prediction snapshots and cause authoritative position corrections.
      // World-block collision remains authoritative; spawn positions are still separated.
      // Rapier remains active for dropped items only.
      p.vx = desiredVx * (inWater ? 0.72 : 1) + p.knockbackX;
      p.vz = desiredVz * (inWater ? 0.72 : 1) + p.knockbackZ;
      p.knockbackX *= 0.82;
      p.knockbackZ *= 0.82;
      const moved = movePlayerOnVoxels(
        state.blocks, ecsPosition.x[eid], ecsPosition.y[eid], ecsPosition.z[eid],
        p.vx * dt, p.vy * dt, p.vz * dt,
        (x, y, z) => canOccupy(state.blocks, x, y, z),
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
            target.health = Math.max(0, target.health - 2);
            target.hurtTicks = Math.max(target.hurtTicks, 12);
            target.hurtCooldown = Math.max(target.hurtCooldown, 6);
            target.knockbackX = Math.max(-14, Math.min(14, target.knockbackX + (dx / length) * 13.2));
            target.knockbackZ = Math.max(-14, Math.min(14, target.knockbackZ + (dz / length) * 13.2));
            target.vy = Math.max(target.vy, 5.1);
            target.grounded = false;
            target.fallTop = Math.max(target.fallTop, target.y);
            p.attackCooldown = Math.round(TICK_RATE * 0.45);
            setNotice(target, `Punched by ${p.name} (-2 HP)`, state.time);
            setNotice(p, `Hit ${target.name} (-2 HP)`, state.time);
          }
        } else if (animalHit && animalHit.distance < blockDistance - 0.15) {
          p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
          if (p.attackCooldown <= 0) {
            const target = animalHit.animal;
            target.hp--;
            p.attackCooldown = Math.round(TICK_RATE * 0.45);
            if (target.hp <= 0) killAnimal(state, ctx.physics, target, p, () => ctx.rng());
            else {
              target.hurtTicks = Math.max(target.hurtTicks, 10);
              const dx = target.x - p.x, dz = target.z - p.z;
              const length = Math.sqrt(dx * dx + dz * dz) || 1;
              target.knockbackX = Math.max(-10, Math.min(10, target.knockbackX + (dx / length) * 7.3));
              target.knockbackZ = Math.max(-10, Math.min(10, target.knockbackZ + (dz / length) * 7.3));
              // Pick the fixed direction most aligned with the vector away from the attacker.
              // Animals flee for three seconds using deterministic directions, then resume wandering.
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
              setNotice(p, `${target.kind[0].toUpperCase()}${target.kind.slice(1)} startled!`, state.time);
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
          const hasPickaxe = hasWoodenPickaxe || hasStonePickaxe;
          if (hit.type === COAL_ORE && !hasPickaxe) {
            p.mineProgress = 0;
            if (state.time % TICK_RATE === 0) setNotice(p, 'You need a pickaxe for coal ore', state.time);
          } else {
            // Stone can be broken by hand, but it takes 8 seconds and yields no stone item.
            const handMiningStone = hit.type === STONE && !hasPickaxe;
            const requiredTicks = handMiningStone ? TICK_RATE * 8 : miningTicks(hit.type, held);
            p.mineProgress = Math.min(1, p.mineProgress + 1 / requiredTicks);
            if (p.mineProgress >= 1) {
              const drop = handMiningStone ? AIR : dropFor(hit.type);
              setWorldBlock(state, hit.x, hit.y, hit.z, AIR);
              if (drop !== AIR) spawnDrop(state, ctx.physics, drop, hit.x, hit.y, hit.z, () => ctx.rng());
              scheduleWaterFlow(state, hit.x, hit.y, hit.z);
              releaseUnsupportedPlants(state, ctx.physics, hit.x, hit.y, hit.z, () => ctx.rng());
              // Apples are rare per leaf; a second apple from that same leaf is exceptionally rare.
              if (hit.type === LEAVES && ctx.rng() < 0.005) {
                spawnDrop(state, ctx.physics, APPLE, hit.x, hit.y, hit.z, () => ctx.rng());
                if (ctx.rng() < 0.001) spawnDrop(state, ctx.physics, APPLE, hit.x, hit.y, hit.z, () => ctx.rng());
              }
              if (hit.type === GRASS && ctx.rng() < 0.12) spawnDrop(state, ctx.physics, SEEDS, hit.x, hit.y, hit.z, () => ctx.rng());
              p.xp += hit.type === COAL_ORE ? 5 : 1;
              const message = handMiningStone ? 'Stone broken by hand — no drop' : `Broke ${hit.type === COAL_ORE ? 'coal ore' : hit.type === LOG ? 'wood' : 'block'} — collect the drop`;
              setNotice(p, message, state.time);
              p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
            }
          }
        }
      } else {
        p.mineX = -1; p.mineY = -1; p.mineZ = -1; p.mineBlock = AIR; p.mineProgress = 0;
      }

      if (!p.mine && p.actionCooldown === 0 && p.place) {
        const item = selectedItem(p);
        const foodValue = item === APPLE ? 6 : item === RAW_PORK || item === RAW_BEEF || item === RAW_MUTTON ? 4 : item === RAW_CHICKEN ? 3 : 0;
        if (foodValue > 0 && p.counts[p.selected] > 0 && p.hunger < 20) {
          p.hunger = Math.min(20, p.hunger + foodValue);
          p.counts[p.selected]--;
          if (p.counts[p.selected] <= 0) { p.counts[p.selected] = 0; p.slots[p.selected] = AIR; }
          setNotice(p, `Ate food (+${foodValue} hunger)`, state.time);
        } else {
          const placeable = item === GRASS || item === DIRT || item === STONE || item === LOG || item === LEAVES || item === SAND || item === SNOW || item === PLANKS || item === CRAFTING_TABLE || item === STONE_BRICKS || item === CACTUS || item === YELLOW_FLOWER || item === RED_FLOWER || item === WOOL;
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
        p.actionCooldown = Math.max(1, Math.round(TICK_RATE * (5 / 60)));
      }
      writePlayerToEcs(playerEcs, id, p);
    }

    simulateFallingSand(state);
    simulateWaterFlow(state);
    simulateAnimals(state, () => ctx.rng());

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
      // Keep the voxel simulation authoritative after Rapier advances the
      // kinematic target. Reading the body's solver pose here reintroduces snaps.
      if (!p.grounded) p.fallTop = Math.max(p.fallTop, p.y);
      else if (!wasGrounded[id]) {
        const fall = p.fallTop - p.y;
        if (fall > 4 && p.hurtCooldown === 0) {
          p.health = Math.max(0, p.health - Math.ceil((fall - 3) * 2));
          p.hurtTicks = Math.max(p.hurtTicks, 12);
          p.hurtCooldown = Math.max(1, Math.round(TICK_RATE * 0.5));
          setNotice(p, 'Ouch! Watch your step', state.time);
        }
        p.fallTop = p.y;
      }
      if (p.health <= 0 || p.y < -5) {
        const sx = 0, sz = 0;
        const sy = highestBlock(state.blocks, sx, sz) + 1;
        p.x = sx + 0.5; p.y = sy; p.z = sz + 0.5;
        p.vx = 0; p.vy = 0; p.vz = 0;
        p.health = 20; p.air = 300; p.drownTicks = 0; p.grounded = true; p.fallTop = p.y;
        body.setTranslation({ x: p.x, y: p.y + PLAYER_HALF_HEIGHT, z: p.z }, true);
        setNotice(p, 'Respawned — your inventory is safe', state.time);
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
      let collected = false;
      if (dropAge >= Math.max(1, Math.round(TICK_RATE * 0.3))) {
        for (const id of playerIds) {
          const p = state.players[id];
          const dx = p.x - dropX;
          const dy = p.y + 0.65 - dropY;
          const dz = p.z - dropZ;
          if (dx * dx + dy * dy + dz * dz <= 1.55 * 1.55 && addItem(p, itemType, 1) === 0) {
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
      time: state.time,
    };
  },
});
