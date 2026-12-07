/**
 * MineModd: a small deterministic, multiplayer voxel-survival sandbox.
 * World rules live here; the client only draws the state and sends typed input.
 */
import { defineSim } from '@moddio/sim';

const WORLD_W = 48;
const WORLD_D = 48;
const WORLD_H = 24;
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
  mine: boolean;
  place: boolean;
  craft: number;
  selected: number;
  slots: number[];
  counts: number[];
  health: number;
  grounded: boolean;
  fallTop: number;
  actionCooldown: number;
  hurtCooldown: number;
  notice: string;
  noticeUntil: number;
};

type MineModdState = {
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

function markChunkDirty(state: MineModdState, x: number, z: number): void {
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

function setWorldBlock(state: MineModdState, x: number, y: number, z: number, type: number): void {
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

function traceBlock(state: MineModdState, p: Player): Hit | null {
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

function canPlaceAt(state: MineModdState, p: Player, x: number, y: number, z: number): boolean {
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

function makeWorld(rng: () => number): Uint8Array {
  const blocks = new Uint8Array(WORLD_W * WORLD_D * WORLD_H);
  const heights: number[][] = Array.from({ length: WORLD_W }, () => Array<number>(WORLD_D).fill(0));

  for (let x = 0; x < WORLD_W; x++) {
    for (let z = 0; z < WORLD_D; z++) {
      const h = 7 + Math.floor(rng() * 4);
      heights[x][z] = h;
      const biome = x < 9 ? 0 : x >= 39 ? 2 : 1; // desert, plains, snowy hills
      for (let y = 0; y <= h; y++) {
        let type = STONE;
        if (y === 0) type = BEDROCK;
        else if (y === h) type = biome === 0 ? SAND : biome === 2 ? SNOW : GRASS;
        else if (y >= h - 2) type = biome === 0 ? SAND : DIRT;
        else if (y < h - 2 && y > 0 && rng() < 0.035) type = COAL_ORE;
        setBlock(blocks, x, y, z, type);
      }
      if (x === 0 || z === 0 || x === WORLD_W - 1 || z === WORLD_D - 1) {
        for (let y = 1; y < WORLD_H; y++) setBlock(blocks, x, y, z, BEDROCK);
      }
    }
  }

  // Scatter small trees across the plains, leaving the spawn area clear.
  for (let x = 10; x < 38; x++) {
    for (let z = 2; z < WORLD_D - 2; z++) {
      const nearSpawn = Math.abs(x - 24) < 4 && Math.abs(z - 24) < 4;
      if (nearSpawn || rng() >= 0.035) continue;
      const ground = heights[x][z];
      const trunkHeight = 3 + Math.floor(rng() * 2);
      for (let y = ground + 1; y <= ground + trunkHeight; y++) setBlock(blocks, x, y, z, LOG);
      const crownY = ground + trunkHeight;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = -1; dy <= 2; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) > 4) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            const tx = x + dx, ty = crownY + dy, tz = z + dz;
            if (inside(tx, ty, tz) && blockAt(blocks, tx, ty, tz) === AIR) setBlock(blocks, tx, ty, tz, LEAVES);
          }
        }
      }
    }
  }

  // A few shallow, compact caves under the hills.
  for (let cave = 0; cave < 7; cave++) {
    const cx = 4 + Math.floor(rng() * (WORLD_W - 8));
    const cz = 4 + Math.floor(rng() * (WORLD_D - 8));
    const cy = 2 + Math.floor(rng() * 4);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx * dx + dz * dz + dy * dy * 2 > 5) continue;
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
    jumpHeld: false, jumpRequested: false, mine: false, place: false, craft: 0,
    selected: 0,
    slots: Array<number>(9).fill(AIR),
    counts: Array<number>(9).fill(0),
    health: 20,
    grounded: false,
    fallTop: y,
    actionCooldown: 0,
    hurtCooldown: 0,
    notice: 'Mine blocks and build your own place',
    noticeUntil: 100,
  };
}

export default defineSim({
  name: 'minemodd',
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

  init(ctx): MineModdState {
    const blocks = makeWorld(() => ctx.rng());
    return {
      blocks,
      players: {},
      chunkVersions: Array<number>(CHUNKS_PER_AXIS * CHUNKS_PER_AXIS).fill(0),
      time: 0,
    };
  },

  join(state, id, ctx, info) {
    let sx = 24;
    let sz = 24;
    // If a later map edit blocks the usual spawn, find a clear column nearby.
    for (let radius = 0; radius < 8; radius++) {
      let found = false;
      for (let dx = -radius; dx <= radius && !found; dx++) {
        for (let dz = -radius; dz <= radius && !found; dz++) {
          const x = 24 + dx, z = 24 + dz;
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

  step(state) {
    state.time++;
    for (const id of Object.keys(state.players).sort()) {
      const p = state.players[id];
      p.yaw = p.yaw > Math.PI ? p.yaw - Math.PI * 2 : p.yaw < -Math.PI ? p.yaw + Math.PI * 2 : p.yaw;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
      if (p.actionCooldown > 0) p.actionCooldown--;
      if (p.hurtCooldown > 0) p.hurtCooldown--;

      if (p.craft > 0) {
        craft(p, p.craft, state.time);
        p.craft = 0;
      }

      // Movement relative to the player's view direction.
      let strafe = p.move[0];
      let forward = -p.move[1];
      const moveLength = Math.sqrt(strafe * strafe + forward * forward);
      if (moveLength > 1) { strafe /= moveLength; forward /= moveLength; }
      const speed = 0.145;
      const dx = (Math.sin(p.yaw) * forward + Math.cos(p.yaw) * strafe) * speed;
      const dz = (-Math.cos(p.yaw) * forward + Math.sin(p.yaw) * strafe) * speed;

      const nextX = p.x + dx;
      if (canOccupy(state.blocks, nextX, p.y, p.z)) p.x = nextX;
      else if (p.grounded && canOccupy(state.blocks, nextX, p.y + 1, p.z)) { p.x = nextX; p.y += 1; }
      const nextZ = p.z + dz;
      if (canOccupy(state.blocks, p.x, p.y, nextZ)) p.z = nextZ;
      else if (p.grounded && canOccupy(state.blocks, p.x, p.y + 1, nextZ)) { p.z = nextZ; p.y += 1; }

      if (p.jumpRequested && p.grounded) {
        p.vy = 0.42;
        p.grounded = false;
        p.fallTop = p.y;
      }
      p.jumpRequested = false;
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
        const sx = 24, sz = 24;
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
              if (hit.type === LEAVES && drop === LEAVES) {
                // A small extra chance of sticks from leaves, using the deterministic room RNG is intentionally omitted.
              }
              setNotice(p, `Mined ${drop === COAL ? 'coal' : hit.type === LOG ? 'wood' : 'block'}`, state.time);
              p.actionCooldown = hasPickaxe ? 2 : 5;
            }
          }
        } else {
          p.actionCooldown = 3;
        }
      } else if (p.actionCooldown === 0 && p.place) {
        const item = selectedItem(p);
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
        p.actionCooldown = 3;
      }
    }
  },
});
