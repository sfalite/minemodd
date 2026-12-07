/**
 * Moddcraft: a small deterministic, multiplayer voxel-survival sandbox.
 * World rules live here; the client only draws the state and sends typed input.
 */
import { defineSim } from '@moddio/sim';

const WORLD_W = 64;
const WORLD_D = 64;
const WORLD_H = 32;
const CHUNK_SIZE = 8;
const CHUNKS_PER_AXIS = WORLD_W / CHUNK_SIZE;
const PLAYER_HEIGHT = 1.8;
const PLAYER_RADIUS = 0.27;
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
  jumpHeld: boolean;
  jumpRequested: boolean;
  jumpBuffer: number;
  coyoteTicks: number;
  mine: boolean;
  place: boolean;
  craft: number;
  selected: number;
  slots: number[];
  counts: number[];
  health: number;
  hunger: number;
  hungerTimer: number;
  starvationTimer: number;
  regenTimer: number;
  grounded: boolean;
  fallTop: number;
  actionCooldown: number;
  hurtCooldown: number;
  notice: string;
  noticeUntil: number;
};

type ModdcraftState = {
  blocks: Uint8Array;
  players: Record<string, Player>;
  chunkVersions: number[];
  time: number;
};

type Hit = { x: number; y: number; z: number; placeX: number; placeY: number; placeZ: number; type: number };

function indexOf(x: number, y: number, z: number): number {
  return (y * WORLD_D + z) * WORLD_W + x;
}

function inside(x: number, y: number, z: number): boolean {
  return x >= 0 && x < WORLD_W && z >= 0 && z < WORLD_D && y >= 0 && y < WORLD_H;
}

function blockAt(blocks: Uint8Array, x: number, y: number, z: number): number {
  if (!inside(x, y, z)) return AIR;
  return blocks[indexOf(x, y, z)] || AIR;
}

function setBlock(blocks: Uint8Array, x: number, y: number, z: number, type: number): void {
  if (inside(x, y, z)) blocks[indexOf(x, y, z)] = type;
}

function highestBlock(blocks: Uint8Array, x: number, z: number): number {
  for (let y = WORLD_H - 1; y >= 0; y--) {
    if (blockAt(blocks, x, y, z) !== AIR) return y;
  }
  return 0;
}

function markChunkDirty(state: ModdcraftState, x: number, z: number): void {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const mark = (nx: number, nz: number) => {
    if (nx >= 0 && nx < CHUNKS_PER_AXIS && nz >= 0 && nz < CHUNKS_PER_AXIS) {
      state.chunkVersions[nz * CHUNKS_PER_AXIS + nx]++;
    }
  };
  mark(cx, cz);
  if (x % CHUNK_SIZE === 0) mark(cx - 1, cz);
  if (x % CHUNK_SIZE === CHUNK_SIZE - 1) mark(cx + 1, cz);
  if (z % CHUNK_SIZE === 0) mark(cx, cz - 1);
  if (z % CHUNK_SIZE === CHUNK_SIZE - 1) mark(cx, cz + 1);
}

function setWorldBlock(state: ModdcraftState, x: number, y: number, z: number, type: number): void {
  if (!inside(x, y, z)) return;
  state.blocks[indexOf(x, y, z)] = type;
  markChunkDirty(state, x, z);
}

function solidAt(blocks: Uint8Array, x: number, y: number, z: number): boolean {
  if (x < 0 || x >= WORLD_W || z < 0 || z >= WORLD_D || y < 0) return true;
  if (y >= WORLD_H) return false;
  return blockAt(blocks, x, y, z) !== AIR;
}

function canOccupy(blocks: Uint8Array, x: number, y: number, z: number): boolean {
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
  p.noticeUntil = time + 70;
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
  setNotice(p, made ? 'Crafted!' : 'Need materials and hotbar space', time);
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
    if (type !== AIR) {
      return { x, y, z, placeX: previousX, placeY: previousY, placeZ: previousZ, type };
    }
  }
  return null;
}

function canPlaceAt(state: ModdcraftState, p: Player, x: number, y: number, z: number): boolean {
  if (!inside(x, y, z) || blockAt(state.blocks, x, y, z) !== AIR || y === 0) return false;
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
  if (block === GRASS) return DIRT;
  if (block === COAL_ORE) return COAL;
  if (block === BEDROCK) return AIR;
  return block;
}

function smoothStep(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function sampleHeightGrid(grid: number[][], x: number, z: number, spacing: number): number {
  const maxX = grid.length - 1;
  const maxZ = grid[0].length - 1;
  const gridX = Math.min(maxX - 1, Math.floor(x / spacing));
  const gridZ = Math.min(maxZ - 1, Math.floor(z / spacing));
  const tx = smoothStep((x - gridX * spacing) / spacing);
  const tz = smoothStep((z - gridZ * spacing) / spacing);
  const a = grid[gridX][gridZ] * (1 - tx) + grid[gridX + 1][gridZ] * tx;
  const b = grid[gridX][gridZ + 1] * (1 - tx) + grid[gridX + 1][gridZ + 1] * tx;
  return a * (1 - tz) + b * tz;
}

function biomeAt(x: number, z: number, height: number): 'desert' | 'plains' | 'snow' {
  if (x < 19 && z > 27 && !(Math.abs(x - 32) < 10 && Math.abs(z - 32) < 10)) return 'desert';
  if ((x > 41 && z < 28) || (height >= 15 && x > 28)) return 'snow';
  return 'plains';
}

function makeWorld(rng: () => number): Uint8Array {
  const blocks = new Uint8Array(WORLD_W * WORLD_D * WORLD_H);
  const heights: number[][] = Array.from({ length: WORLD_W }, () => Array<number>(WORLD_D).fill(10));

  // Broad control points plus a smaller, softer detail grid produce connected hills
  // rather than independently randomized columns with abrupt 1–3 block spikes.
  const macroSpacing = 8;
  const detailSpacing = 4;
  const macro: number[][] = Array.from(
    { length: Math.ceil(WORLD_W / macroSpacing) + 1 },
    () => Array<number>(Math.ceil(WORLD_D / macroSpacing) + 1).fill(0),
  );
  const detail: number[][] = Array.from(
    { length: Math.ceil(WORLD_W / detailSpacing) + 1 },
    () => Array<number>(Math.ceil(WORLD_D / detailSpacing) + 1).fill(0),
  );
  for (let gx = 0; gx < macro.length; gx++) {
    for (let gz = 0; gz < macro[gx].length; gz++) macro[gx][gz] = Math.floor(rng() * 7) - 3;
  }
  for (let gx = 0; gx < detail.length; gx++) {
    for (let gz = 0; gz < detail[gx].length; gz++) detail[gx][gz] = Math.floor(rng() * 3) - 1;
  }

  for (let x = 0; x < WORLD_W; x++) {
    for (let z = 0; z < WORLD_D; z++) {
      const broad = sampleHeightGrid(macro, x, z, macroSpacing);
      const small = sampleHeightGrid(detail, x, z, detailSpacing) * 0.65;
      const mountainDistance = Math.sqrt((x - 51) * (x - 51) + (z - 15) * (z - 15));
      const mountain = Math.max(0, 1 - mountainDistance / 23) * 3.2;
      let h = Math.max(6, Math.min(18, Math.round(10 + broad + small + mountain)));

      // A deliberately flat, safe central clearing for player spawns.
      const spawnDistance = Math.sqrt((x - 32) * (x - 32) + (z - 32) * (z - 32));
      if (spawnDistance <= 5) h = 10;
      else if (spawnDistance < 11) {
        const blend = smoothStep((spawnDistance - 5) / 6);
        h = Math.round(10 * (1 - blend) + h * blend);
      }
      heights[x][z] = h;
      const biome = biomeAt(x, z, h);
      for (let y = 0; y <= h; y++) {
        let type = STONE;
        if (y === 0) type = BEDROCK;
        else if (y === h) type = biome === 'desert' ? SAND : biome === 'snow' ? SNOW : GRASS;
        else if (y >= h - (biome === 'desert' ? 4 : 2)) type = biome === 'desert' ? SAND : DIRT;
        else if (y < h - 3 && rng() < 0.024) type = COAL_ORE;
        setBlock(blocks, x, y, z, type);
      }
      // A short bedrock rim marks the edge without making a huge artificial wall.
      if (x === 0 || z === 0 || x === WORLD_W - 1 || z === WORLD_D - 1) {
        const wallTop = Math.min(WORLD_H - 1, h);
        for (let y = 1; y <= wallTop; y++) setBlock(blocks, x, y, z, BEDROCK);
      }
    }
  }

  // Forests follow the plains and snowy foothills; deserts stay mostly open.
  // A spacing check prevents overlapping trunks and giant tangled canopies.
  const treeCenters: { x: number; z: number }[] = [];
  for (let x = 4; x < WORLD_W - 4; x++) {
    for (let z = 4; z < WORLD_D - 4; z++) {
      const ground = heights[x][z];
      const biome = biomeAt(x, z, ground);
      const spawnDistance = Math.sqrt((x - 32) * (x - 32) + (z - 32) * (z - 32));
      if (spawnDistance < 8) continue;
      const chance = biome === 'desert' ? 0.002 : biome === 'snow' ? 0.018 : 0.027;
      if (rng() >= chance) continue;
      const surface = blockAt(blocks, x, ground, z);
      if (surface !== GRASS && surface !== SNOW) continue;
      let tooClose = false;
      for (const tree of treeCenters) {
        const dx = tree.x - x, dz = tree.z - z;
        if (dx * dx + dz * dz < 25) { tooClose = true; break; }
      }
      if (tooClose) continue;
      treeCenters.push({ x, z });
      const trunkHeight = biome === 'snow' ? 4 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3);
      for (let y = ground + 1; y <= ground + trunkHeight && y < WORLD_H - 2; y++) setBlock(blocks, x, y, z, LOG);
      const crownY = ground + trunkHeight;
      const radius = biome === 'snow' ? 2 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dy = -2; dy <= 2; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) > (biome === 'snow' ? 4 : 5)) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            const tx = x + dx, ty = crownY + dy, tz = z + dz;
            if (inside(tx, ty, tz) && tx > 0 && tx < WORLD_W - 1 && tz > 0 && tz < WORLD_D - 1 && blockAt(blocks, tx, ty, tz) === AIR) setBlock(blocks, tx, ty, tz, LEAVES);
          }
        }
      }
    }
  }

  // Small underground cave pockets; never punch through bedrock or the spawn clearing.
  for (let cave = 0; cave < 14; cave++) {
    const cx = 5 + Math.floor(rng() * (WORLD_W - 10));
    const cz = 5 + Math.floor(rng() * (WORLD_D - 10));
    const spawnDistance = Math.sqrt((cx - 32) * (cx - 32) + (cz - 32) * (cz - 32));
    if (spawnDistance < 10) continue;
    const cy = 3 + Math.floor(rng() * 5);
    const radius = 2 + Math.floor(rng() * 2);
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx * dx + dz * dz + dy * dy * 2 > radius * radius) continue;
          const tx = cx + dx, ty = cy + dy, tz = cz + dz;
          if (ty > 0 && blockAt(blocks, tx, ty, tz) === STONE) setBlock(blocks, tx, ty, tz, AIR);
        }
      }
    }
  }
  return blocks;
}

function createPlayer(name: string, x: number, y: number, z: number): Player {
  return {
    name,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, pitch: 0,
    move: [0, 0],
    jumpHeld: false, jumpRequested: false, jumpBuffer: 0, coyoteTicks: 0, mine: false, place: false, craft: 0,
    selected: 0,
    slots: Array<number>(9).fill(AIR),
    counts: Array<number>(9).fill(0),
    health: 20,
    hunger: 20,
    hungerTimer: 0,
    starvationTimer: 0,
    regenTimer: 0,
    grounded: false,
    fallTop: y,
    actionCooldown: 0,
    hurtCooldown: 0,
    notice: 'Mine blocks and build your own place',
    noticeUntil: 100,
  };
}

export default defineSim({
  name: 'moddcraft',
  version: '0.1-alpha',
  tickRate: 20,
  maxPlayers: 16,
  input: {
    move: ['i8', 'i8'],
    look: ['i16', 'i16'],
    selected: 'u8',
    craft: 'u8',
    buttons: { flags: ['jump', 'mine', 'place'] },
  },

  init(ctx): ModdcraftState {
    const blocks = makeWorld(() => ctx.rng());
    return {
      blocks,
      players: {},
      chunkVersions: Array<number>(CHUNKS_PER_AXIS * CHUNKS_PER_AXIS).fill(0),
      time: 0,
    };
  },

  join(state, id, ctx, info) {
    let sx = 32;
    let sz = 32;
    // If a later map edit blocks the usual spawn, find a clear column nearby.
    for (let radius = 0; radius < 12; radius++) {
      let found = false;
      for (let dx = -radius; dx <= radius && !found; dx++) {
        for (let dz = -radius; dz <= radius && !found; dz++) {
          const x = 32 + dx, z = 32 + dz;
          if (x < 2 || x >= WORLD_W - 2 || z < 2 || z >= WORLD_D - 2) continue;
          const y = highestBlock(state.blocks, x, z) + 1;
          const occupiedByPlayer = Object.keys(state.players).some((otherId) => {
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
    state.players[id] = createPlayer(info?.name || 'Player', sx + 0.5, sy, sz + 0.5);
  },

  leave(state, id) {
    delete state.players[id];
  },

  onInput(state, id, input) {
    const p = state.players[id];
    if (!p) return;
    p.move = [input.move[0] / 127, input.move[1] / 127];
    p.yaw = input.look[0] / 1000;
    p.pitch = Math.max(-1.45, Math.min(1.45, input.look[1] / 1000));
    p.selected = Math.max(0, Math.min(8, Math.trunc(input.selected)));
    p.craft = input.craft;
    // Treat jump as a press edge, not a held state. This prevents a held touch button
    // from immediately triggering another jump when the player lands.
    const jumpDown = input.buttons.jump;
    if (jumpDown && !p.jumpHeld) p.jumpRequested = true;
    p.jumpHeld = jumpDown;
    p.mine = input.buttons.mine;
    p.place = input.buttons.place;
  },

  step(state, ctx) {
    state.time++;
    for (const id of Object.keys(state.players).sort()) {
      const p = state.players[id];
      p.yaw = p.yaw > Math.PI ? p.yaw - Math.PI * 2 : p.yaw < -Math.PI ? p.yaw + Math.PI * 2 : p.yaw;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
      if (p.actionCooldown > 0) p.actionCooldown--;
      if (p.hurtCooldown > 0) p.hurtCooldown--;

      // One hunger point every 60 seconds of real game time. Apples dropped by leaves restore it.
      p.hungerTimer++;
      if (p.hungerTimer >= 1200) {
        p.hungerTimer = 0;
        if (p.hunger > 0) p.hunger--;
      }
      if (p.hunger === 0) {
        p.starvationTimer++;
        if (p.starvationTimer >= 100) {
          p.starvationTimer = 0;
          p.health = Math.max(1, p.health - 1);
        }
      } else {
        p.starvationTimer = 0;
      }
      if (p.hunger >= 18 && p.health < 20) {
        p.regenTimer++;
        if (p.regenTimer >= 300) {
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

      // Movement relative to the player's view direction.
      let strafe = p.move[0];
      let forward = -p.move[1];
      const moveLength = Math.sqrt(strafe * strafe + forward * forward);
      if (moveLength > 1) { strafe /= moveLength; forward /= moveLength; }
      // About 3.6 blocks/second at 20 Hz, closer to familiar voxel-game walking.
      const speed = 0.18;
      const previousX = p.x;
      const previousZ = p.z;
      const dx = (Math.sin(p.yaw) * forward + Math.cos(p.yaw) * strafe) * speed;
      const dz = (-Math.cos(p.yaw) * forward + Math.sin(p.yaw) * strafe) * speed;

      const nextX = p.x + dx;
      if (canOccupy(state.blocks, nextX, p.y, p.z)) p.x = nextX;
      else if (p.grounded && canOccupy(state.blocks, nextX, p.y + 1, p.z)) { p.x = nextX; p.y += 1; }
      const nextZ = p.z + dz;
      if (canOccupy(state.blocks, p.x, p.y, nextZ)) p.z = nextZ;
      else if (p.grounded && canOccupy(state.blocks, p.x, p.y + 1, nextZ)) { p.z = nextZ; p.y += 1; }
      // Expose resolved horizontal velocity for render-side prediction and motion animation.
      p.vx = (p.x - previousX) * ctx.tickRate;
      p.vz = (p.z - previousZ) * ctx.tickRate;

      // Buffer the jump for a few ticks so a press just before landing never gets lost.
      // There is no jump cooldown; a fresh press can trigger as soon as the player is grounded.
      if (p.jumpRequested) p.jumpBuffer = 5;
      p.jumpRequested = false;
      if (p.grounded) p.coyoteTicks = 3;
      else if (p.coyoteTicks > 0) p.coyoteTicks--;
      if (p.jumpBuffer > 0 && (p.grounded || p.coyoteTicks > 0)) {
        // A slightly stronger launch is more visible in first person at a 20 Hz tick rate.
        p.vy = 0.46;
        p.grounded = false;
        p.coyoteTicks = 0;
        p.jumpBuffer = 0;
        p.fallTop = p.y;
      } else if (p.jumpBuffer > 0) {
        p.jumpBuffer--;
      }
      p.vy = Math.max(-0.7, p.vy - 0.055);
      const nextY = p.y + p.vy;
      const wasGrounded = p.grounded;
      if (canOccupy(state.blocks, p.x, nextY, p.z)) {
        p.y = nextY;
        p.grounded = false;
      } else {
        if (p.vy < 0) {
          // Snap the feet to the block top instead of leaving fractional drift.
          p.y = Math.ceil(nextY - 0.0001);
          p.grounded = true;
        } else if (p.vy > 0) {
          // If the player hits a ceiling, stop just below it.
          p.y = Math.floor(p.y + PLAYER_HEIGHT + 0.0001) - PLAYER_HEIGHT;
          p.grounded = false;
        }
        p.vy = 0;
      }

      if (!p.grounded) p.fallTop = Math.max(p.fallTop, p.y);
      else if (!wasGrounded) {
        const fall = p.fallTop - p.y;
        if (fall > 4 && p.hurtCooldown === 0) {
          p.health = Math.max(0, p.health - Math.ceil((fall - 3) * 2));
          p.hurtCooldown = 20;
          setNotice(p, 'Ouch! Watch your step', state.time);
        }
        p.fallTop = p.y;
      }

      if (p.health <= 0 || p.y < -5) {
        const sx = 32, sz = 32;
        p.x = sx + 0.5; p.z = sz + 0.5;
        p.y = highestBlock(state.blocks, sx, sz) + 1;
        p.vx = 0; p.vy = 0; p.vz = 0;
        p.health = 20; p.grounded = false; p.fallTop = p.y;
        setNotice(p, 'Respawned — your inventory is safe', state.time);
      }

      if (p.actionCooldown === 0 && p.mine) {
        const hit = traceBlock(state, p);
        if (hit && hit.type !== BEDROCK) {
          const held = selectedItem(p);
          const hasPickaxe = held === WOODEN_PICKAXE || held === STONE_PICKAXE;
          if ((hit.type === STONE || hit.type === COAL_ORE) && !hasPickaxe) {
            setNotice(p, 'You need a pickaxe for stone and coal ore', state.time);
            p.actionCooldown = 7;
          } else {
            const drop = dropFor(hit.type);
            if (drop !== AIR && !p.slots.some((item, slot) => item === drop && p.counts[slot] < MAX_STACK) && !p.slots.some((item, slot) => (item === AIR || p.counts[slot] <= 0))) {
              setNotice(p, 'Inventory full', state.time);
              p.actionCooldown = 8;
            } else {
              setWorldBlock(state, hit.x, hit.y, hit.z, AIR);
              if (drop !== AIR) addItem(p, drop, 1);
              setNotice(p, `Mined ${drop === COAL ? 'coal' : hit.type === LOG ? 'wood' : 'block'}`, state.time);
              if (hit.type === LEAVES && ctx.rng() < 0.16 && addItem(p, APPLE, 1) === 0) {
                setNotice(p, 'Found an apple! Right-click to eat it', state.time);
              }
              p.actionCooldown = hasPickaxe ? 2 : 5;
            }
          }
        } else {
          p.actionCooldown = 3;
        }
      } else if (p.actionCooldown === 0 && p.place) {
        const item = selectedItem(p);
        if (item === APPLE && p.counts[p.selected] > 0 && p.hunger < 20) {
          p.hunger = Math.min(20, p.hunger + 6);
          p.counts[p.selected]--;
          if (p.counts[p.selected] <= 0) { p.counts[p.selected] = 0; p.slots[p.selected] = AIR; }
          setNotice(p, 'Ate an apple (+6 hunger)', state.time);
        } else {
          const placeable = item === GRASS || item === DIRT || item === STONE || item === LOG || item === LEAVES || item === SAND || item === SNOW || item === PLANKS || item === CRAFTING_TABLE || item === STONE_BRICKS;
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
        p.actionCooldown = 3;
      }
    }
  },
});
