/** Three.js renderer for the voxel world. PixiJS 3D is used by pixi-preview.ts for the selected-block preview. */
import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { ArriveBehavior, Vector3 as YukaVector3, Vehicle } from 'yuka';
import { BloomEffect, BrightnessContrastEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, NormalPass, VignetteEffect, SSAOEffect, SMAAEffect } from 'postprocessing';
import { setAmbientSound } from './audio.js';
import { disposeLocalNavigation, navigationHeading, rebuildLocalNavMesh } from './navigation.js';
import { createBlockAtlasCanvas, createItemIconCanvas } from './textures.js';
import { cloudVisualNoise } from './visual-noise.js';
import { prefetchTerrainChunk } from './chunk-worker-client.js';
import { buildChunkMeshesOffThread, disposeChunkMeshWorker, type WorkerChunkMeshes } from './chunk-mesh-worker-client.js';
import { createMobBehaviorController, type MobBehaviorController } from './mob-behavior.js';
import { getVoxolithBridgeStatus, wantsVoxolithSnapshots, forwardVoxolithSnapshot, setVoxolithVisible, setVoxolithCameraFrame, setVoxolithGraphicsSettings, setVoxolithEntities, disposeVoxolithBridge, type VoxolithCameraFrame, type VoxolithSnapshot, setVoxolithTextureAtlas, setVoxolithMiningTexture, setVoxolithClouds, isVoxolithPrimaryRenderer } from './voxolith-bridge.js';
import { getCachedTerrainChunk, putCachedTerrainChunk } from './chunk-cache.js';
import { itemInfo } from './items.js';
import { applyTerrainModifications, terrainChunkKey, TERRAIN_CHUNK_SIZE, TERRAIN_WORLD_HEIGHT, SHORT_GRASS_BLOCK, TALL_GRASS_BLOCK, WATER_BLOCK, FLOWING_WATER_75_BLOCK, FLOWING_WATER_50_BLOCK, FLOWING_WATER_25_BLOCK, LAVA_BLOCK, MAGMA_BLOCK, MANGROVE_LOG_BLOCK, MANGROVE_LEAVES_BLOCK, ACACIA_LOG_BLOCK, ACACIA_LEAVES_BLOCK, CHERRY_LOG_BLOCK, CHERRY_LEAVES_BLOCK, BAMBOO_BLOCK, CRYSTAL_ORE_BLOCK, MOSSY_MARBLE_BLOCK, DRIED_MUD_BLOCK, CLAY_BLOCK, MUD_BLOCK, ICE_BLOCK, BASALT_BLOCK, MOSS_BLOCK, RED_SAND_BLOCK, PACKED_DIRT_BLOCK, AMETHYST_ORE_BLOCK, BIRCH_LOG_BLOCK, BIRCH_LEAVES_BLOCK, PINE_LOG_BLOCK, PINE_LEAVES_BLOCK, isWaterBlockType, waterFillForBlock, terrainBiome, terrainHeight, type TerrainBiome, SNOW_PINE_LEAVES_BLOCK, ICE_BRICKS_BLOCK, PACKED_SNOW_BLOCK, COPPER_LANTERN_BLOCK, FROZEN_DIRT_BLOCK, COPPER_PICKAXE_ITEM, COPPER_AXE_ITEM, FISHING_ROD_ITEM, BERRY_SYRUP_ITEM, PENGUIN_FEATHER_ITEM, SNOWBALL_ITEM, SNOW_BRICKS_BLOCK, SNOW_SHOVEL_ITEM, SEAL_PELT_ITEM, REINDEER_ANTLER_ITEM, type TerrainModifications } from '../worldgen.js';

// three-mesh-bvh accelerates Three.js raycasts over voxel chunk meshes. The server's
// authoritative block targeting remains a voxel DDA, so client raycasts cannot desync edits.
type BVHBufferGeometry = THREE.BufferGeometry & {
  computeBoundsTree?: () => unknown;
  disposeBoundsTree?: () => void;
};
const bvhGeometryPrototype = THREE.BufferGeometry.prototype as BVHBufferGeometry;
bvhGeometryPrototype.computeBoundsTree = computeBoundsTree as unknown as () => unknown;
bvhGeometryPrototype.disposeBoundsTree = disposeBoundsTree as unknown as () => void;
THREE.Mesh.prototype.raycast = acceleratedRaycast as typeof THREE.Mesh.prototype.raycast;

function buildChunkRaycastIndex(geometry: THREE.BufferGeometry): void {
  const positions = geometry.getAttribute('position');
  if (positions && positions.count >= 96) (geometry as BVHBufferGeometry).computeBoundsTree?.();
}

function disposeGeometry(geometry: THREE.BufferGeometry): void {
  geometry.userData.__moddcraftDisposed = true;
  (geometry as BVHBufferGeometry).disposeBoundsTree?.();
  geometry.dispose();
}

const WORLD_H = TERRAIN_WORLD_HEIGHT;
const CHUNK = TERRAIN_CHUNK_SIZE;
const RENDER_CHUNK_RADIUS = 8;
const KEEP_CHUNK_RADIUS = 9;
const MAX_CHUNK_BUILDS_PER_FRAME = 3;
const MAX_CHUNK_MESH_JOBS_LOW = 1;
const MAX_CHUNK_MESH_JOBS_HIGH = 2;
const DAY_TICKS = 24_000; // matches the 20 Hz, 20-minute server day
const STANDING_EYE_HEIGHT = 1.62;
const VISUAL_CORRECTION_RATE = 22; // visual-only ease; physics and input stay unchanged

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number;
  notice?: string; move?: [number, number]; grounded?: boolean; vy?: number; vx?: number; vz?: number; hurtTicks?: number; dead?: boolean;
  air?: number; jumpSerial?: number; attackCooldown?: number; sprinting?: boolean; crouching?: boolean; mineX?: number; mineY?: number; mineZ?: number; mineBlock?: number; mineProgress?: number; craftingTableOpen?: boolean;
  slots?: number[]; counts?: number[]; selected?: number; hunger?: number;
};
type DropView = { id: number; item: number; count?: number; x: number; y: number; z: number; age: number };
type AnimalView = { id: number; kind: 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' | 'goat' | 'frog' | 'duck' | 'turtle' | 'bear' | 'owl' | 'penguin' | 'seal' | 'reindeer'; x: number; y: number; z: number; yaw: number; dirX: number; dirZ: number; speed: number; hurtTicks: number };
type AnimalDeathView = { eventId: number; animalId: number; kind: AnimalView['kind']; x: number; y: number; z: number; yaw: number; time: number };
type CriticalHitView = { eventId: number; x: number; y: number; z: number; time: number };
type FallingSandView = { x: number; y: number; z: number; progress: number; block?: number };
type BreakEventView = { id: number; x: number; y: number; z: number; block: number; time: number };
type RenderState = { worldSeed: number; modifiedChunks: TerrainModifications; players: Record<string, PlayerView>; drops: DropView[]; animals: AnimalView[]; animalDeathEvents?: AnimalDeathView[]; criticalHitEvents?: CriticalHitView[]; fallingSand?: FallingSandView[]; chunkVersions: Record<string, number>; breakEvents?: BreakEventView[]; time: number };
type LookAngles = { yaw: number; pitch: number; thirdPerson?: boolean };
type ChunkCache = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null; waterMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> | null; version: number; signature: string };
type RendererMode = 'threejs' | 'threejs-webgpu' | 'voxolith';
type ChunkDataCache = { blocks: Uint8Array; version: number; signature: string };
type Point = [number, number, number];
type Color = [number, number, number];

type Avatar = {
  root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[];
  leftArm: THREE.Mesh; rightArm: THREE.Mesh; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh; walkPhase: number; baseColors: number[];
  lastTarget: THREE.Vector3; visualOffset: THREE.Vector3; hasTarget: boolean; lastNotice: string;
  heldRoot: THREE.Group; heldObject: THREE.Group | null; heldItemId: number;
  nameSprite: THREE.Sprite; nameTexture: THREE.CanvasTexture; nameText: string; head: THREE.Mesh; punchTimer: number; lastAttackCooldown: number;
  deathStartedAt: number; deathWasDead: boolean; deathSequenceActive: boolean; deathEffectSpawned: boolean;
  deathOrigin: THREE.Vector3; deathDirection: number; deathYaw: number;
};
type FirstPersonHand = { root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[] };
type DropMeshEntry = { root: THREE.Group; item: number; lastTarget: THREE.Vector3; visualOffset: THREE.Vector3; hasTarget: boolean };
type AnimalMeshEntry = {
  root: THREE.Group; kind: AnimalView['kind']; materials: THREE.Material[]; geometries: THREE.BufferGeometry[];
  legs: THREE.Object3D[]; baseColors: number[]; navHeading: { x: number; z: number } | null; lastNavAt: number;
  deathStartedAt: number; deathSequenceActive: boolean; deathEffectSpawned: boolean; deathOrigin: THREE.Vector3;
  deathDirection: number; deathYaw: number; deathEventId: number; behavior: MobBehaviorController;
};
type AnimalSteeringAgent = { vehicle: Vehicle; target: YukaVector3; arrive: ArriveBehavior };

const BLOCK_COLORS: Record<number, Color> = {
  1: [0.38, 0.67, 0.26], // grass
  2: [0.43, 0.28, 0.16], // dirt
  3: [0.48, 0.51, 0.53], // stone
  4: [0.43, 0.27, 0.12], // log
  5: [0.16, 0.43, 0.23], // leaves
  6: [0.81, 0.72, 0.48], // sand
  7: [0.28, 0.30, 0.31], // coal ore
  8: [0.88, 0.93, 0.95], // snow
  9: [0.70, 0.49, 0.24], // planks
  10: [0.54, 0.32, 0.15], // crafting table
  11: [0.43, 0.46, 0.48], // stone bricks
  12: [0.10, 0.10, 0.11], // coal drop
  13: [0.67, 0.47, 0.25], // sticks
  14: [0.78, 0.56, 0.30], // wooden pickaxe
  15: [0.58, 0.62, 0.66], // stone pickaxe
  16: [0.82, 0.12, 0.10], // apple
  17: [0.13, 0.14, 0.15], // bedrock
  18: [0.14, 0.48, 0.22], // cactus
  19: [0.95, 0.78, 0.12], // yellow flower
  20: [0.82, 0.10, 0.15], // red flower
  21: [0.88, 0.85, 0.78], // wool
  22: [0.83, 0.36, 0.42], // raw pork
  23: [0.62, 0.16, 0.16], // raw beef
  24: [0.42, 0.24, 0.12], // leather
  25: [0.86, 0.72, 0.61], // raw chicken
  26: [0.92, 0.92, 0.87], // feather
  27: [0.55, 0.58, 0.21], // seeds
  28: [0.73, 0.35, 0.38], // mutton
  29: [0.25, 0.62, 0.18], // short grass tuft
  30: [0.19, 0.54, 0.14], // tall grass tuft
  32: [0.18, 0.49, 0.72], // water
  40: [0.78, 0.67, 0.43], // sandstone
  41: [0.47, 0.49, 0.51], // cobblestone
  42: [0.64, 0.29, 0.23], // brick block
  43: [0.63, 0.61, 0.56], // iron ore
  44: [0.80, 0.62, 0.21], // gold ore
  45: [1.00, 0.66, 0.19], // torch
  46: [0.36, 0.45, 0.33], // mossy stone
  47: [0.39, 0.41, 0.44], // furnace
  50: [0.63, 0.43, 0.39], // granite
  51: [0.16, 0.14, 0.24], // obsidian
  52: [0.30, 0.54, 0.55], // diamond ore
  53: [0.58, 0.39, 0.26], // copper ore
  56: [0.67, 0.47, 0.45], 57: [0.35, 0.28, 0.21], 58: [0.78, 0.91, 0.96],
  59: [0.21, 0.21, 0.23], 60: [0.32, 0.48, 0.24], 61: [0.77, 0.43, 0.30],
  62: [0.55, 0.44, 0.29], 63: [0.35, 0.27, 0.50], 68: [0.84, 0.78, 0.60],
  69: [0.39, 0.66, 0.35], 70: [0.38, 0.26, 0.16], 71: [0.15, 0.36, 0.22],
  75: [0.78, 0.76, 0.66], 76: [0.84, 0.86, 0.89], 77: [1.0, 0.78, 0.34], 78: [0.62, 0.43, 0.24],
  81: [0.38, 0.55, 0.87], 83: [0.50, 0.30, 0.18], 84: [0.82, 0.18, 0.17], 85: [0.20, 0.52, 0.26],
  88: [1.0, 0.22, 0.035], 89: [0.44, 0.12, 0.08], 90: [0.39, 0.25, 0.15], 91: [0.20, 0.43, 0.26],
  92: [0.58, 0.37, 0.22], 93: [0.43, 0.62, 0.25], 94: [0.54, 0.34, 0.25], 95: [0.82, 0.49, 0.66],
  96: [0.50, 0.66, 0.24], 97: [0.35, 0.80, 0.90], 100: [0.86,0.79,0.62], 101: [0.49,0.32,0.20],
  102: [0.57,0.37,0.27], 103: [0.75,0.48,0.29], 104: [0.82,0.59,0.64], 105: [0.74,0.66,0.35],
  98: [0.79,0.42,0.39], 99: [0.67,0.53,0.42], 106: [0.70,0.37,0.18], 108: [0.37,0.68,0.84],
  110: [0.52,0.58,0.50], 111: [0.46,0.36,0.26],
  144: [0.45,0.48,0.44], 145: [0.39,0.42,0.39], 146: [0.36,0.22,0.14], 147: [0.67,0.45,0.29],
  148: [0.54,0.37,0.29], 149: [0.63,0.43,0.32], 150: [0.47,0.31,0.22], 151: [0.30,0.74,0.55],
  152: [0.09,0.21,0.24], 153: [0.17,0.34,0.37], 154: [0.78,0.67,0.45], 155: [0.53,0.57,0.56],
  156: [0.60,0.42,0.30], 157: [0.70,0.18,0.28], 158: [0.55,0.63,0.24], 159: [0.62,0.39,0.86],
  160: [0.76,0.64,0.43], 161: [0.48,0.43,0.38], 162: [0.20,0.42,0.26],
  163: [0.94,0.90,0.78], 164: [0.64,0.43,0.88], 165: [0.18,0.68,0.58],
  166: [0.38,0.49,0.35], 167: [0.46,0.49,0.51],
  168: [0.88, 0.85, 0.80], 169: [0.67, 0.37, 0.23], 170: [0.56, 0.82, 0.94],
  171: [0.76, 0.80, 0.82], 172: [0.72, 0.63, 0.42], 173: [0.32, 0.61, 0.24],
  177: [0.31, 0.36, 0.22], 178: [0.34, 0.38, 0.43], 182: [0.30, 0.44, 0.22], 179: [0.47, 0.28, 0.15], 180: [0.79, 0.72, 0.58], 181: [0.24, 0.32, 0.70],
  183: [0.42, 0.58, 0.49], 184: [0.65, 0.82, 0.93], 185: [0.88, 0.94, 0.98],
  186: [0.87, 0.52, 0.24], 187: [0.52, 0.44, 0.35], 194: [0.82, 0.89, 0.94],
};

const FACE_NORMALS: Point[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const FACE_LIGHT = [0.77, 0.74, 1.0, 0.49, 0.83, 0.69];
const TRIANGLE_ORDER = [0, 1, 2, 0, 2, 3];

function getLocalIndex(x: number, y: number, z: number): number {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  return (y * CHUNK + (z - cz * CHUNK)) * CHUNK + (x - cx * CHUNK);
}

function shade(color: Color, factor: number): Color {
  return [color[0] * factor, color[1] * factor, color[2] * factor];
}

function facePoints(x: number, y: number, z: number, face: number): Point[] {
  const x0 = x, x1 = x + 1, y0 = y, y1 = y + 1, z0 = z, z1 = z + 1;
  if (face === 0) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
  if (face === 1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]];
  if (face === 2) return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
  if (face === 3) return [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]];
  if (face === 4) return [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]];
  return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]];
}

const ATLAS_COLUMNS = 8;
const ATLAS_ROWS = 25;
const ATLAS_TILE_SIZE = 64;
const ATLAS_WIDTH = ATLAS_COLUMNS * ATLAS_TILE_SIZE;
const ATLAS_HEIGHT = ATLAS_ROWS * ATLAS_TILE_SIZE;

function atlasUv(tileId: number, corner: number): [number, number] {
  const tile = Math.max(0, Math.min(ATLAS_COLUMNS * ATLAS_ROWS - 1, Math.floor(tileId)));
  const col = tile % ATLAS_COLUMNS;
  const row = Math.floor(tile / ATLAS_COLUMNS);
  const inset = 1;
  const u0 = (col * ATLAS_TILE_SIZE + inset) / ATLAS_WIDTH;
  const u1 = ((col + 1) * ATLAS_TILE_SIZE - inset) / ATLAS_WIDTH;
  const vTop = 1 - (row * ATLAS_TILE_SIZE + inset) / ATLAS_HEIGHT;
  const vBottom = 1 - ((row + 1) * ATLAS_TILE_SIZE - inset) / ATLAS_HEIGHT;
  const corners: [number, number][] = [[u0, vBottom], [u0, vTop], [u1, vTop], [u1, vBottom]];
  return corners[corner] || corners[0];
}

/** Build a runtime-only flat-color version of a pixel-art canvas. Each tile becomes one
 * representative color while its original alpha mask stays intact for plants/item silhouettes.
 * This never mutates the source canvas or packaged texture assets.
 */
function createFlatColorCanvas(source: HTMLCanvasElement, columns = 1, rows = 1): HTMLCanvasElement {
  const output = document.createElement('canvas');
  output.width = Math.max(1, source.width);
  output.height = Math.max(1, source.height);
  const context = output.getContext('2d', { willReadFrequently: true });
  if (!context || source.width <= 0 || source.height <= 0) return output;
  context.drawImage(source, 0, 0, output.width, output.height);
  let image: ImageData;
  try { image = context.getImageData(0, 0, output.width, output.height); }
  catch { return output; }
  const tileWidth = output.width / Math.max(1, columns);
  const tileHeight = output.height / Math.max(1, rows);
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const x0 = Math.floor(col * tileWidth), x1 = Math.min(output.width, Math.ceil((col + 1) * tileWidth));
    const y0 = Math.floor(row * tileHeight), y1 = Math.min(output.height, Math.ceil((row + 1) * tileHeight));
    let r = 0, g = 0, b = 0, count = 0;
    const stepX = Math.max(1, Math.floor((x1 - x0) / 24));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 24));
    for (let y = y0; y < y1; y += stepY) for (let x = x0; x < x1; x += stepX) {
      const i = (y * output.width + x) * 4;
      if (image.data[i + 3] < 96) continue;
      r += image.data[i]; g += image.data[i + 1]; b += image.data[i + 2]; count++;
    }
    const color = count ? [Math.round(r / count), Math.round(g / count), Math.round(b / count)] : [112, 112, 112];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * output.width + x) * 4;
      if (image.data[i + 3] === 0) continue;
      image.data[i] = color[0]; image.data[i + 1] = color[1]; image.data[i + 2] = color[2];
    }
  }
  context.putImageData(image, 0, 0);
  return output;
}

/**
 * Runtime-only PBR maps derived from the original pixel-art atlas. The source atlas is never
 * edited or replaced. Per-tile roughness keeps stone/wood matte, ice/glass smoother, and ore
 * flecks mildly metallic; the height-derived normal map is intentionally subtle for voxel art.
 */
function createBlockPbrAtlases(source: HTMLCanvasElement, columns = ATLAS_COLUMNS, rows = ATLAS_ROWS): {
  normal: HTMLCanvasElement; roughness: HTMLCanvasElement; metalness: HTMLCanvasElement;
} {
  // Half-resolution PBR maps keep the added texture memory and startup work modest on Vega 11/mobile.
  // Their normalized UVs still line up exactly with the original atlas and retain nearest filtering.
  const width = Math.max(1, Math.floor(source.width / 2)), height = Math.max(1, Math.floor(source.height / 2));
  const makeCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas;
  };
  const normalCanvas = makeCanvas(), roughnessCanvas = makeCanvas(), metalnessCanvas = makeCanvas();
  const scaledSource = document.createElement('canvas'); scaledSource.width = width; scaledSource.height = height;
  const scaledContext = scaledSource.getContext('2d', { willReadFrequently: true });
  if (!scaledContext) return { normal: normalCanvas, roughness: roughnessCanvas, metalness: metalnessCanvas };
  scaledContext.imageSmoothingEnabled = false;
  scaledContext.drawImage(source, 0, 0, width, height);
  const srcCtx = scaledContext;
  const normalCtx = normalCanvas.getContext('2d');
  const roughCtx = roughnessCanvas.getContext('2d');
  const metalCtx = metalnessCanvas.getContext('2d');
  if (!srcCtx || !normalCtx || !roughCtx || !metalCtx) return { normal: normalCanvas, roughness: roughnessCanvas, metalness: metalnessCanvas };
  let src: ImageData;
  try { src = srcCtx.getImageData(0, 0, width, height); }
  catch { return { normal: normalCanvas, roughness: roughnessCanvas, metalness: metalnessCanvas }; }
  const normal = normalCtx.createImageData(width, height);
  const roughness = roughCtx.createImageData(width, height);
  const metalness = metalCtx.createImageData(width, height);
  const tileWidth = width / columns, tileHeight = height / rows;
  const clearGlassTiles = new Set([58, 76, 97, 108, 170]);
  const crystalTiles = new Set([63, 159, 164]);
  const oreTiles = new Set([7, 43, 44, 52, 53, 63, 98, 108, 159]);
  const woodTiles = new Set([4, 9, 10, 14, 40, 83, 84, 90, 91, 92, 93, 94, 99, 101, 102, 103, 105, 106, 111, 146, 147, 148, 149, 150]);
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  const lumaAt = (x: number, y: number, x0: number, y0: number, x1: number, y1: number): number => {
    const sx = Math.max(x0, Math.min(x1 - 1, x));
    const sy = Math.max(y0, Math.min(y1 - 1, y));
    const i = (sy * width + sx) * 4;
    return (src.data[i] * 0.2126 + src.data[i + 1] * 0.7152 + src.data[i + 2] * 0.0722) / 255;
  };
  for (let y = 0; y < height; y++) {
    const tileY = Math.min(rows - 1, Math.floor(y / tileHeight));
    const y0 = Math.floor(tileY * tileHeight) + 1, y1 = Math.min(height, Math.ceil((tileY + 1) * tileHeight) - 1);
    for (let x = 0; x < width; x++) {
      const tileX = Math.min(columns - 1, Math.floor(x / tileWidth));
      const tileId = tileY * columns + tileX;
      const x0 = Math.floor(tileX * tileWidth) + 1, x1 = Math.min(width, Math.ceil((tileX + 1) * tileWidth) - 1);
      const i = (y * width + x) * 4;
      const r = src.data[i], g = src.data[i + 1], b = src.data[i + 2], alpha = src.data[i + 3];
      const lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const saturation = maxC > 0 ? (maxC - minC) / maxC : 0;
      let baseRoughness = 0.91;
      if (clearGlassTiles.has(tileId)) baseRoughness = 0.24;
      else if (crystalTiles.has(tileId)) baseRoughness = 0.32;
      else if (tileId === 51) baseRoughness = 0.43; // obsidian
      else if (tileId === 156) baseRoughness = 0.47; // copper grate
      else if (woodTiles.has(tileId)) baseRoughness = 0.84;
      else if (tileId === 8 || tileId === 21 || tileId === 76) baseRoughness = 0.96;
      const noiseByte = ((Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263) ^ (tileId * 1442695041)) >>> 0) & 255;
      const microVariation = (noiseByte / 255 - 0.5) * 0.055;
      const pixelVariation = (lum - 0.5) * 0.035;
      const roughValue = Math.round(clamp01(baseRoughness + microVariation + pixelVariation) * 255);
      roughness.data[i] = roughness.data[i + 1] = roughness.data[i + 2] = roughValue; roughness.data[i + 3] = 255;

      // Only visibly colored ore inclusions and the copper grate get a metallic response.
      let metal = 0.006;
      if (tileId === 156) metal = 0.34;
      else if (tileId === 155) metal = 0.14;
      else if (oreTiles.has(tileId) && saturation > 0.22 && lum > 0.24 && alpha > 40) metal = 0.12 + Math.min(0.12, saturation * 0.12);
      const metalValue = Math.round(clamp01(metal) * 255);
      metalness.data[i] = metalness.data[i + 1] = metalness.data[i + 2] = metalValue; metalness.data[i + 3] = 255;

      if (alpha < 8) {
        normal.data[i] = 128; normal.data[i + 1] = 128; normal.data[i + 2] = 255; normal.data[i + 3] = 255;
        continue;
      }
      const dx = lumaAt(x + 1, y, x0, y0, x1, y1) - lumaAt(x - 1, y, x0, y0, x1, y1);
      const dy = lumaAt(x, y + 1, x0, y0, x1, y1) - lumaAt(x, y - 1, x0, y0, x1, y1);
      const nx0 = -dx * 0.72, ny0 = dy * 0.72, nz0 = 1;
      const norm = Math.hypot(nx0, ny0, nz0) || 1;
      normal.data[i] = Math.round((nx0 / norm * 0.5 + 0.5) * 255);
      normal.data[i + 1] = Math.round((ny0 / norm * 0.5 + 0.5) * 255);
      normal.data[i + 2] = Math.round((nz0 / norm * 0.5 + 0.5) * 255);
      normal.data[i + 3] = 255;
    }
  }
  normalCtx.putImageData(normal, 0, 0);
  roughCtx.putImageData(roughness, 0, 0);
  metalCtx.putImageData(metalness, 0, 0);
  return { normal: normalCanvas, roughness: roughnessCanvas, metalness: metalnessCanvas };
}

/** Convert a non-negative float to IEEE-754 binary16 for a small runtime-generated HDRI. */
function createProceduralHdriTexture(): THREE.DataTexture {
  const width = 512, height = 256;
  const pixels = new Uint16Array(width * height * 4);
  const floatValue = new Float32Array(1);
  const intValue = new Uint32Array(floatValue.buffer);
  const toHalf = (value: number): number => {
    floatValue[0] = Math.max(0, Math.min(65504, value));
    const bits = intValue[0];
    const sign = (bits >>> 16) & 0x8000;
    let exponent = ((bits >>> 23) & 0xff) - 127 + 15;
    let mantissa = bits & 0x7fffff;
    if (exponent <= 0) {
      if (exponent < -10) return sign;
      mantissa = (mantissa | 0x800000) >>> (1 - exponent);
      return sign | ((mantissa + 0x1000) >>> 13);
    }
    if (exponent >= 31) return sign | 0x7c00;
    let roundedMantissa = (mantissa + 0x1000) >>> 13;
    if (roundedMantissa >= 0x400) {
      exponent += 1;
      roundedMantissa = 0;
      if (exponent >= 31) return sign | 0x7c00;
    }
    return sign | (exponent << 10) | roundedMantissa;
  };
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const sunAzimuth = 0.48, sunElevation = 0.29;
  for (let y = 0; y < height; y++) {
    const elevation = Math.cos((y / (height - 1)) * Math.PI);
    const skyBlend = Math.pow(Math.max(0, 1 - elevation), 1.18);
    const groundBlend = Math.pow(Math.max(0, -elevation), 0.85);
    const horizonBlend = [lerp(0.18, 1.15, skyBlend), lerp(0.34, 1.26, skyBlend), lerp(0.68, 1.38, skyBlend)];
    const base = elevation >= 0
      ? horizonBlend
      : [lerp(1.15, 0.115, groundBlend), lerp(1.26, 0.10, groundBlend), lerp(1.38, 0.075, groundBlend)];
    for (let x = 0; x < width; x++) {
      const azimuth = ((x / (width - 1)) - 0.5) * Math.PI * 2;
      const deltaAz = Math.atan2(Math.sin(azimuth - sunAzimuth), Math.cos(azimuth - sunAzimuth));
      const angularDistance = Math.hypot(deltaAz * Math.max(0.25, Math.cos(elevation)), elevation - sunElevation);
      const core = Math.exp(-(angularDistance * angularDistance) / (2 * 0.018 * 0.018));
      const halo = Math.exp(-(angularDistance * angularDistance) / (2 * 0.115 * 0.115));
      const i = (y * width + x) * 4;
      pixels[i] = toHalf(base[0] + core * 34 + halo * 1.85);
      pixels[i + 1] = toHalf(base[1] + core * 27 + halo * 1.46);
      pixels[i + 2] = toHalf(base[2] + core * 17 + halo * 0.88);
      pixels[i + 3] = toHalf(1);
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.name = 'Moddcraft Procedural HDR Environment';
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createPbrCanvasTexture(canvas: HTMLCanvasElement, name: string): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = name;
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable for the water texture.');
  ctx.fillStyle = '#276f9c'; ctx.fillRect(0, 0, 32, 32);
  for (let y = 1; y < 32; y += 6) {
    ctx.fillStyle = y % 12 ? '#3e8db5' : '#68b8d6';
    ctx.fillRect((y * 3) % 13, y, 13 + (y % 3) * 4, 2);
    ctx.fillStyle = '#1b5d87';
    ctx.fillRect(((y * 7) % 18), y + 3, 8 + (y % 4) * 2, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createWaterNormalTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is unavailable for the water normal map.');
  const image = ctx.createImageData(size, size);
  const heightAt = (x: number, y: number): number => {
    const px = x * Math.PI * 2 / size, py = y * Math.PI * 2 / size;
    // Two crossing, tileable wave fields give water a moving specular ripple rather than
    // changing the original pixel-art diffuse texture.
    return Math.sin(px * 3 + Math.sin(py * 2) * 0.72) * 0.48
      + Math.sin(py * 4 - px * 1.7) * 0.31
      + Math.sin((px + py) * 5.0) * 0.12;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * 1.8;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * 1.8;
      const nx = -dx, ny = -dy, nz = 1.0;
      const length = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      image.data[i] = Math.round((nx / length * 0.5 + 0.5) * 255);
      image.data[i + 1] = Math.round((ny / length * 0.5 + 0.5) * 255);
      image.data[i + 2] = Math.round((nz / length * 0.5 + 0.5) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'Moddcraft Procedural Water Ripples';
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createCrackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable for the block-crack texture.');
  ctx.clearRect(0, 0, 32, 32);
  // Pixel-art fractures: a dark edge and a pale inner glint make progress visible on every cube face.
  const paths = [
    [[17, 0], [14, 6], [19, 10], [13, 15], [15, 21], [7, 27], [5, 31]],
    [[14, 6], [7, 7], [4, 12], [0, 14]],
    [[13, 15], [22, 16], [26, 21], [31, 22]],
    [[15, 21], [20, 24], [21, 30]],
    [[7, 7], [10, 3], [8, 0]],
  ];
  for (const path of paths) {
    ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
    for (const point of path.slice(1)) ctx.lineTo(point[0], point[1]);
    ctx.strokeStyle = '#17120f'; ctx.lineWidth = 3; ctx.lineJoin = 'miter'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
    for (const point of path.slice(1)) ctx.lineTo(point[0], point[1]);
    ctx.strokeStyle = '#e2ddd0'; ctx.lineWidth = 1; ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 24; canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable for snowflakes.');
  ctx.clearRect(0, 0, 24, 24);
  ctx.translate(12, 12);
  ctx.strokeStyle = '#f4fbff'; ctx.fillStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm++) {
    ctx.save(); ctx.rotate(arm * Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, -10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(-3, -8); ctx.moveTo(0, -6); ctx.lineTo(3, -8); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 1.7, 0, Math.PI * 2); ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
}

function createRainDropletTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable for rain droplets.');
  ctx.clearRect(0, 0, 16, 24);
  ctx.beginPath();
  ctx.moveTo(8, 1);
  ctx.bezierCurveTo(6, 5, 2, 10, 2, 14);
  ctx.bezierCurveTo(2, 19, 4.5, 22, 8, 22);
  ctx.bezierCurveTo(11.5, 22, 14, 19, 14, 14);
  ctx.bezierCurveTo(14, 10, 10, 5, 8, 1);
  ctx.closePath(); ctx.fillStyle = '#a8dfff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(7, 5); ctx.bezierCurveTo(5, 9, 4.5, 11, 4.5, 13);
  ctx.strokeStyle = '#e8f8ff'; ctx.lineWidth = 1.4; ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
}

function appendBox(positions: number[], colors: number[], normals: number[], uvs: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Color, tileId: number): void {
  const faces: Point[][] = [
    [[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]],
    [[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[x0,y0,z0]],
    [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
    [[x0,y0,z1],[x0,y0,z0],[x1,y0,z0],[x1,y0,z1]],
    [[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[x0,y0,z1]],
    [[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0]],
  ];
  for (let face = 0; face < 6; face++) {
    for (const vertexIndex of TRIANGLE_ORDER) {
      const point = faces[face][vertexIndex];
      positions.push(point[0], point[1], point[2]);
      colors.push(FACE_LIGHT[face], FACE_LIGHT[face], FACE_LIGHT[face]);
      normals.push(FACE_NORMALS[face][0], FACE_NORMALS[face][1], FACE_NORMALS[face][2]);
      const uv = atlasUv(tileId, vertexIndex); uvs.push(uv[0], uv[1]);
    }
  }
}

function appendPlantBlade(positions: number[], colors: number[], normals: number[], uvs: number[], points: Point[], normal: Point, tileId: number, tint: Color = [1, 1, 1]): void {
  const tri = [0, 1, 2, 0, 2, 3];
  const back = [0, 2, 1, 0, 3, 2];
  for (let side = 0; side < 2; side++) {
    const order = side === 0 ? tri : back;
    const n: Point = side === 0 ? normal : [-normal[0], -normal[1], -normal[2]];
    for (const index of order) {
      const p = points[index];
      positions.push(p[0], p[1], p[2]);
      const brightness = normal[1] === 0 ? 0.86 : 1.0;
      colors.push(brightness * tint[0], brightness * tint[1], brightness * tint[2]);
      normals.push(n[0], n[1], n[2]);
      const uv = atlasUv(tileId, index); uvs.push(uv[0], uv[1]);
    }
  }
}

function appendGrassPlant(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, height: number, tileId: number): void {
  const y0 = y + 0.02, y1 = y + height;
  appendPlantBlade(positions, colors, normals, uvs, [
    [x + 0.16, y0, z + 0.18], [x + 0.84, y0, z + 0.82],
    [x + 0.84, y1, z + 0.82], [x + 0.16, y1, z + 0.18],
  ], [0.68, 0, -0.73], tileId);
  appendPlantBlade(positions, colors, normals, uvs, [
    [x + 0.82, y0, z + 0.16], [x + 0.18, y0, z + 0.84],
    [x + 0.18, y1, z + 0.84], [x + 0.82, y1, z + 0.16],
  ], [-0.73, 0, -0.68], tileId);
}

function appendVoxelGrass(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, height: number, variety = 0): void {
  // Three tapered, double-sided blades use an opaque grass tile. This preserves crisp pixel
  // texture detail while avoiding alpha-card cutouts and keeping vertex count low.
  const bladeA: Point[] = [[x+0.31,y+0.02,z+0.34],[x+0.43,y+0.02,z+0.39],[x+0.57,y+height*0.76,z+0.53],[x+0.48,y+height*0.44,z+0.47]];
  const bladeB: Point[] = [[x+0.59,y+0.02,z+0.33],[x+0.70,y+0.02,z+0.39],[x+0.48,y+height*0.65,z+0.56],[x+0.57,y+height*0.34,z+0.50]];
  const bladeC: Point[] = [[x+0.43,y+0.02,z+0.60],[x+0.54,y+0.02,z+0.64],[x+0.39,y+height,z+0.45],[x+0.46,y+height*0.50,z+0.54]];
  appendPlantBlade(positions, colors, normals, uvs, bladeA, [0.35,0,-0.94], 34, [0.72,0.94,0.50]);
  appendPlantBlade(positions, colors, normals, uvs, bladeB, [-0.50,0,-0.86], 34, variety % 2 ? [0.58,0.84,0.41] : [0.65,0.89,0.46]);
  appendPlantBlade(positions, colors, normals, uvs, bladeC, [0.73,0,-0.68], 34, [0.78,0.96,0.56]);
}

function appendFlowerModel(positions: number[], colors: number[], normals: number[], uvs: number[], x: number, y: number, z: number, type: number, height: number): void {
  const stemTop = type === 165 ? height * 0.60 : height * 0.78;
  appendBox(positions, colors, normals, uvs, x+0.475,y+0.025,z+0.475,x+0.525,y+stemTop,z+0.525,[0.58,0.84,0.43],34);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.36,y+height*0.34,z+0.47],[x+0.48,y+height*0.37,z+0.49],[x+0.53,y+height*0.49,z+0.50],[x+0.43,y+height*0.42,z+0.47]],[0.4,0.1,-0.91],5,[0.70,0.92,0.49]);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.52,y+height*0.45,z+0.50],[x+0.64,y+height*0.48,z+0.53],[x+0.59,y+height*0.59,z+0.54],[x+0.51,y+height*0.53,z+0.51]],[-0.2,0.1,-0.97],5,[0.61,0.88,0.42]);
  if (type === 165) {
    appendBox(positions,colors,normals,uvs,x+0.30,y+height*0.58,z+0.30,x+0.70,y+height*0.78,z+0.70,[0.38,0.88,0.77],21);
    appendBox(positions,colors,normals,uvs,x+0.42,y+height*0.73,z+0.40,x+0.47,y+height*0.78,z+0.45,[0.93,1.0,0.95],21);
    return;
  }
  const petal: Color = type === 19 ? [1.0,0.84,0.20] : type === 20 ? [0.96,0.28,0.31] : type === 81 ? [0.48,0.65,1.0] : type === 163 ? [0.98,0.95,0.86] : [0.76,0.51,0.98];
  const cy = y + height*0.79;
  // Three opaque diamond petals make a compact flower head without transparent square textures.
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.36,cy-0.045,z+0.50],[x+0.50,cy-0.065,z+0.40],[x+0.64,cy+0.015,z+0.50],[x+0.50,cy+0.065,z+0.60]],[0.0,1.0,0.0],21,petal);
  appendPlantBlade(positions,colors,normals,uvs,[[x+0.50,cy-0.045,z+0.36],[x+0.60,cy-0.065,z+0.50],[x+0.50,cy+0.015,z+0.64],[x+0.40,cy+0.065,z+0.50]],[0.0,1.0,0.0],21,petal);
  appendBox(positions,colors,normals,uvs,x+0.46,cy-0.04,z+0.46,x+0.54,cy+0.045,z+0.54,type === 163 ? [0.95,0.75,0.18] : [1.0,0.86,0.30],6);
}

function makeChunkGeometry(getBlockAt: (x: number, y: number, z: number) => number, chunkX: number, chunkZ: number): THREE.BufferGeometry {
  // The caller supplies a compact typed-array sampler for the chunk plus its cardinal border.
  // Avoid allocating a string-keyed Map entry for every block coordinate during meshing.
  const getBlockCached = getBlockAt;
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const startX = chunkX * CHUNK;
  const startZ = chunkZ * CHUNK;

  for (let y = 0; y < WORLD_H; y++) {
    for (let z = startZ; z < startZ + CHUNK; z++) {
      for (let x = startX; x < startX + CHUNK; x++) {
        const type = getBlockCached(x, y, z);
        if (type === 0 || isWaterBlockType(type)) continue;
        if (type === 19 || type === 20 || type === 81 || type === 163 || type === 164 || type === 165) {
          // World flowers/glowcaps use compact opaque voxel models, not full-block alpha cards.
          appendFlowerModel(positions, colors, normals, uvs, x, y, z, type, type === 165 ? 0.62 : type === 164 ? 0.87 : type === 163 ? 0.82 : 0.78);
          continue;
        }
        if (type === SHORT_GRASS_BLOCK) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.62, type);
          continue;
        }
        if (type === TALL_GRASS_BLOCK) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.92, type);
          continue;
        }
        if (type === 85) {
          appendVoxelGrass(positions, colors, normals, uvs, x, y, z, 0.78, type);
          continue;
        }
        if (type === BAMBOO_BLOCK) {
          // The same slim stalk and node ring are used in the direct Three.js fallback.
          appendBox(positions, colors, normals, uvs, x + 0.415, y + 0.015, z + 0.415, x + 0.585, y + 0.985, z + 0.585, [0.78, 0.94, 0.59], BAMBOO_BLOCK);
          appendBox(positions, colors, normals, uvs, x + 0.395, y + 0.19, z + 0.395, x + 0.605, y + 0.235, z + 0.605, [0.39, 0.64, 0.31], BAMBOO_BLOCK);
          continue;
        }
        if (type === 83 || type === 84) {
          // Dedicated atlas tiles prevent stem/cap/spot textures from contaminating
          // one another. Each part gets a matching tile rather than reusing the full
          // flat inventory icon on every side of each cuboid.
          const capColor = type === 83 ? [0.49, 0.29, 0.16] as Color : [0.83, 0.16, 0.15] as Color;
          appendBox(positions, colors, normals, uvs, x + 0.43, y + 0.02, z + 0.43, x + 0.57, y + 0.34, z + 0.57, [0.92, 0.84, 0.68], 112);
          appendBox(positions, colors, normals, uvs, x + 0.25, y + 0.28, z + 0.25, x + 0.75, y + 0.51, z + 0.75, capColor, type === 83 ? 113 : 114);
          if (type === 84) {
            for (const dot of [[0.36,0.43,0.36],[0.58,0.45,0.42],[0.47,0.46,0.61]] as const) {
              appendBox(positions, colors, normals, uvs, x+dot[0],y+dot[1],z+dot[2],x+dot[0]+0.055,y+dot[1]+0.015,z+dot[2]+0.055,[1.0,0.96,0.82],115);
            }
          }
          continue;
        }
        if (type === 156) {
          // Copper grate is an open lattice, never a transparent full-cube sprite.
          const copper: Color = [0.66, 0.43, 0.29];
          appendBox(positions, colors, normals, uvs, x + 0.04, y + 0.04, z + 0.04, x + 0.14, y + 0.96, z + 0.14, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.86, y + 0.04, z + 0.04, x + 0.96, y + 0.96, z + 0.14, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.04, y + 0.04, z + 0.86, x + 0.14, y + 0.96, z + 0.96, copper, 156);
          appendBox(positions, colors, normals, uvs, x + 0.86, y + 0.04, z + 0.86, x + 0.96, y + 0.96, z + 0.96, copper, 156);
          for (let k = 1; k <= 3; k++) {
            const q = 0.19 + k * 0.15;
            appendBox(positions, colors, normals, uvs, x + q, y + 0.04, z + 0.04, x + q + 0.045, y + 0.96, z + 0.96, copper, 156);
            appendBox(positions, colors, normals, uvs, x + 0.04, y + q, z + 0.04, x + 0.96, y + q + 0.045, z + 0.96, copper, 156);
          }
          continue;
        }
        if (type === 151) {
          // Glow lichen is a thin wall patch using an opaque leaf tile, not its alpha sprite.
          const side = ((x + y + z) & 1) === 0;
          if (side) appendBox(positions, colors, normals, uvs, x + 0.06, y + 0.12, z + 0.94, x + 0.94, y + 0.82, z + 0.985, [0.30, 0.82, 0.62], 5);
          else appendBox(positions, colors, normals, uvs, x + 0.015, y + 0.12, z + 0.06, x + 0.055, y + 0.82, z + 0.94, [0.30, 0.82, 0.62], 5);
          continue;
        }
        if (type === 149) {
          appendBox(positions, colors, normals, uvs, x + 0.36, y + 0.02, z + 0.36, x + 0.64, y + 0.36, z + 0.64, [0.65, 0.45, 0.32], 149);
          appendBox(positions, colors, normals, uvs, x + 0.41, y + 0.34, z + 0.41, x + 0.59, y + 0.70, z + 0.59, [0.68, 0.48, 0.34], 149);
          appendBox(positions, colors, normals, uvs, x + 0.46, y + 0.68, z + 0.46, x + 0.54, y + 0.96, z + 0.54, [0.73, 0.52, 0.37], 149);
          continue;
        }
        if (type === 159) {
          appendBox(positions, colors, normals, uvs, x + 0.25, y + 0.04, z + 0.25, x + 0.75, y + 0.30, z + 0.75, [0.45, 0.30, 0.68], 159);
          appendBox(positions, colors, normals, uvs, x + 0.34, y + 0.25, z + 0.36, x + 0.47, y + 0.88, z + 0.49, [0.74, 0.53, 0.96], 159);
          appendBox(positions, colors, normals, uvs, x + 0.52, y + 0.24, z + 0.46, x + 0.64, y + 0.72, z + 0.60, [0.55, 0.38, 0.81], 159);
          continue;
        }
        if (type === 45) {
          // Torch components use opaque wood/wool tiles instead of its transparent inventory sprite.
          appendBox(positions, colors, normals, uvs, x + 0.43, y + 0.08, z + 0.43, x + 0.57, y + 0.66, z + 0.57, [0.46, 0.28, 0.14], 4);
          appendBox(positions, colors, normals, uvs, x + 0.34, y + 0.58, z + 0.34, x + 0.66, y + 0.86, z + 0.66, [1.0, 0.72, 0.28], 21);
          continue;
        }
        // Full cube faces are emitted by the greedy mesher below; special plants above
        // retain their own compact textured geometry because they are non-cubic.
        continue;
      }
    }
  }

  // Atlas-safe voxel meshing: cull internal faces, but do not stretch one tile over
  // multiple adjacent blocks. One quad per exposed block face keeps each pixel texture
  // on its own tile. This costs more vertices than greedy merging but prevents textures
  // from appearing smeared or mixed across neighbouring blocks.
  const transparentForFaces = (id: number): boolean => id === 0 || isWaterBlockType(id) ||
    id === SHORT_GRASS_BLOCK || id === TALL_GRASS_BLOCK || id === BAMBOO_BLOCK || id === 19 || id === 20 || id === 45 || id === 81 || id === 83 || id === 84 || id === 85 || id === 149 || id === 151 || id === 156 || id === 159 || id === 163 || id === 164 || id === 165;
  const emitGreedyQuad = (face: number, slice: number, uStart: number, vStart: number, width: number, height: number, type: number) => {
    const gx = startX, gz = startZ;
    let points: Point[];
    if (face === 0) { const px = gx + slice + 1, y = vStart, z = gz + uStart; points = [[px,y,z],[px,y+height,z],[px,y+height,z+width],[px,y,z+width]]; }
    else if (face === 1) { const px = gx + slice, y = vStart, z = gz + uStart; points = [[px,y,z+width],[px,y+height,z+width],[px,y+height,z],[px,y,z]]; }
    else if (face === 2) { const py = slice + 1, x = gx + uStart, z = gz + vStart; points = [[x,py,z],[x,py,z+height],[x+width,py,z+height],[x+width,py,z]]; }
    else if (face === 3) { const py = slice, x = gx + uStart, z = gz + vStart; points = [[x,py,z+height],[x,py,z],[x+width,py,z],[x+width,py,z+height]]; }
    else if (face === 4) { const pz = gz + slice + 1, x = gx + uStart, y = vStart; points = [[x+width,y,pz],[x+width,y+height,pz],[x,y+height,pz],[x,y,pz]]; }
    else { const pz = gz + slice, x = gx + uStart, y = vStart; points = [[x,y,pz],[x,y+height,pz],[x+width,y+height,pz],[x+width,y,pz]]; }
    let textureId = type;
    if (type === 162) textureId = 5;
    if (type === 1) textureId = face === 2 ? 34 : face === 3 ? 2 : 33;
    if (type === 4 && (face === 2 || face === 3)) textureId = 35;
    const normal = FACE_NORMALS[face];
    for (const corner of TRIANGLE_ORDER) {
      const point = points[corner]; positions.push(point[0], point[1], point[2]);
      const lighting = FACE_LIGHT[face]; colors.push(lighting, lighting, lighting);
      normals.push(normal[0], normal[1], normal[2]);
      const uv = atlasUv(textureId, corner); uvs.push(uv[0], uv[1]);
    }
  };
  for (let face = 0; face < 6; face++) {
    const slices = (face === 0 || face === 1 || face === 4 || face === 5) ? CHUNK : WORLD_H;
    const maskWidth = CHUNK;
    const maskHeight = (face === 0 || face === 1 || face === 4 || face === 5) ? WORLD_H : CHUNK;
    for (let slice = 0; slice < slices; slice++) {
      const mask = new Int16Array(maskWidth * maskHeight);
      for (let v = 0; v < maskHeight; v++) for (let u = 0; u < maskWidth; u++) {
        let x: number, y: number, z: number;
        if (face === 0 || face === 1) { x = startX + slice; y = v; z = startZ + u; }
        else if (face === 2 || face === 3) { x = startX + u; y = slice; z = startZ + v; }
        else { x = startX + u; y = v; z = startZ + slice; }
        const type = getBlockCached(x, y, z);
        if (type === 0 || isWaterBlockType(type) || type === SHORT_GRASS_BLOCK || type === TALL_GRASS_BLOCK || type === BAMBOO_BLOCK || type === 19 || type === 20 || type === 45 || type === 81 || type === 83 || type === 84 || type === 85 || type === 149 || type === 151 || type === 156 || type === 159 || type === 163 || type === 164 || type === 165) continue;
        let nx = x, ny = y, nz = z;
        if (face === 0) nx++; else if (face === 1) nx--; else if (face === 2) ny++; else if (face === 3) ny--; else if (face === 4) nz++; else nz--;
        if (transparentForFaces(getBlockCached(nx, ny, nz))) mask[v * maskWidth + u] = type;
      }
      for (let v = 0; v < maskHeight; v++) for (let u = 0; u < maskWidth;) {
        const type = mask[v * maskWidth + u];
        if (!type) { u++; continue; }
        // Keep one atlas tile per visible block face. Merging adjacent cells stretches
        // a single tile over multiple blocks and makes textures look mixed/smeared.
        // Internal faces are still culled above, so only exposed faces are emitted.
        const width = 1;
        const height = 1;
        emitGreedyQuad(face, slice, u, v, width, height, type);
        mask[v * maskWidth + u] = 0;
        u++;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function makeWaterGeometry(getBlockAt: (x: number, y: number, z: number) => number, chunkX: number, chunkZ: number): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], normals: number[] = [], uvs: number[] = [];
  const startX = chunkX * CHUNK, startZ = chunkZ * CHUNK;
  const isPlant = (type: number) => type === SHORT_GRASS_BLOCK || type === TALL_GRASS_BLOCK || type === BAMBOO_BLOCK || type === 19 || type === 20 || type === 45 || type === 81 || type === 83 || type === 84 || type === 85 || type === 149 || type === 151 || type === 156 || type === 159 || type === 163 || type === 164 || type === 165;
  const sidePoints = (x: number, y: number, z: number, face: number, low: number, high: number): Point[] => {
    const y0 = y + low, y1 = y + high;
    if (face === 0) return [[x + 1,y0,z],[x + 1,y1,z],[x + 1,y1,z + 1],[x + 1,y0,z + 1]];
    if (face === 1) return [[x,y0,z + 1],[x,y1,z + 1],[x,y1,z],[x,y0,z]];
    if (face === 4) return [[x + 1,y0,z + 1],[x + 1,y1,z + 1],[x,y1,z + 1],[x,y0,z + 1]];
    return [[x,y0,z],[x,y1,z],[x + 1,y1,z],[x + 1,y0,z]];
  };
  for (let y = 0; y < WORLD_H; y++) for (let z = startZ; z < startZ + CHUNK; z++) for (let x = startX; x < startX + CHUNK; x++) {
    const current = getBlockAt(x, y, z);
    if (!isWaterBlockType(current)) continue;
    const fill = waterFillForBlock(current);
    if (fill <= 0) continue;
    const neighbors = [getBlockAt(x + 1,y,z),getBlockAt(x - 1,y,z),getBlockAt(x,y + 1,z),getBlockAt(x,y - 1,z),getBlockAt(x,y,z + 1),getBlockAt(x,y,z - 1)];
    for (let face = 0; face < 6; face++) {
      const neighbor = neighbors[face], neighborWater = isWaterBlockType(neighbor);
      if ((face === 2 || face === 3) && neighborWater) continue;
      if (face !== 2 && face !== 3 && neighborWater && waterFillForBlock(neighbor) >= fill) continue;
      if (!neighborWater && neighbor !== 0 && !isPlant(neighbor)) continue;
      let points: Point[];
      if (face === 2) {
        const top = y + fill; points = [[x,top,z],[x,top,z + 1],[x + 1,top,z + 1],[x + 1,top,z]];
      } else if (face === 3) points = facePoints(x, y, z, 3);
      else points = sidePoints(x, y, z, face, neighborWater ? waterFillForBlock(neighbor) : 0, fill);
      const normal = FACE_NORMALS[face];
      for (const pointIndex of TRIANGLE_ORDER) {
        const point = points[pointIndex]; positions.push(point[0], point[1], point[2]);
        const brightness = FACE_LIGHT[face]; colors.push(brightness, brightness, brightness); normals.push(normal[0], normal[1], normal[2]);
        const uv: [number, number] = face === 2 || face === 3 ? [point[0] * 0.45, point[2] * 0.45] : face === 0 || face === 1 ? [point[2] * 0.45, point[1] * 0.45] : [point[0] * 0.45, point[1] * 0.45];
        uvs.push(uv[0], uv[1]);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function playerTint(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const palette = [0x48aeeF, 0xef7348, 0xb37be5, 0xe9b83f, 0x45c58b, 0xe875a0];
  return palette[Math.abs(hash) % palette.length];
}

function createAvatar(id: string): Avatar {
  const root = new THREE.Group();
  // The temporary Jack skin is the only selectable skin. Apply it consistently to every avatar.
  const shirt = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.82, metalness: 0.0 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb77f59, roughness: 0.74, metalness: 0.0 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x142544, roughness: 0.9, metalness: 0.0 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x101013, roughness: 0.92, metalness: 0.0 });
  const beard = new THREE.MeshStandardMaterial({ color: 0x593722, roughness: 0.94, metalness: 0.0 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x34383f, roughness: 0.95, metalness: 0.0 });
  const eyes = new THREE.MeshStandardMaterial({ color: 0x2b1f17, roughness: 0.8, metalness: 0.0 });
  const materials: THREE.Material[] = [shirt, skin, pants, hair, beard, boots, eyes];
  const geometries: THREE.BufferGeometry[] = [];
  const addPart = (geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    geometries.push(geometry);
    return mesh;
  };
  addPart(new THREE.BoxGeometry(0.48, 0.78, 0.30), shirt, 0, 1.03, 0);
  const head = addPart(new THREE.BoxGeometry(0.40, 0.40, 0.40), skin, 0, 1.64, 0);
  const addHeadPart = (geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    head.add(mesh); geometries.push(geometry); return mesh;
  };
  // Black voxel hair, side locks and brown beard are child meshes so they follow head look animation.
  addHeadPart(new THREE.BoxGeometry(0.42, 0.12, 0.42), hair, 0, 0.155, 0.005);
  addHeadPart(new THREE.BoxGeometry(0.34, 0.075, 0.055), hair, 0, 0.105, -0.191);
  addHeadPart(new THREE.BoxGeometry(0.075, 0.16, 0.30), hair, -0.174, 0.015, 0.005);
  addHeadPart(new THREE.BoxGeometry(0.075, 0.16, 0.30), hair, 0.174, 0.015, 0.005);
  addHeadPart(new THREE.BoxGeometry(0.255, 0.105, 0.045), beard, 0, -0.112, -0.205);
  addHeadPart(new THREE.BoxGeometry(0.17, 0.055, 0.06), beard, 0, -0.171, -0.178);
  addHeadPart(new THREE.BoxGeometry(0.045, 0.045, 0.022), eyes, -0.085, 0.022, -0.207);
  addHeadPart(new THREE.BoxGeometry(0.045, 0.045, 0.022), eyes, 0.085, 0.022, -0.207);
  const leftArm = addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, -0.325, 1.04, 0);
  const rightArm = addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, 0.325, 1.04, 0);
  const leftLeg = addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, -0.135, 0.31, 0);
  const rightLeg = addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, 0.135, 0.31, 0);
  addPart(new THREE.BoxGeometry(0.205, 0.14, 0.285), boots, -0.135, 0.075, -0.035);
  addPart(new THREE.BoxGeometry(0.205, 0.14, 0.285), boots, 0.135, 0.075, -0.035);
  const heldRoot = new THREE.Group();
  heldRoot.position.set(0.39, 0.83, -0.17);
  heldRoot.rotation.set(0.15, 0.18, -0.2);
  root.add(heldRoot);
  const nameCanvas = document.createElement('canvas'); nameCanvas.width = 512; nameCanvas.height = 96;
  const nameContext = nameCanvas.getContext('2d')!;
  nameContext.clearRect(0, 0, 512, 96); nameContext.fillStyle = 'rgba(10,15,20,0.72)';
  nameContext.beginPath(); nameContext.roundRect(10, 10, 492, 76, 18); nameContext.fill();
  nameContext.font = 'bold 42px system-ui, sans-serif'; nameContext.textAlign = 'center'; nameContext.textBaseline = 'middle';
  nameContext.fillStyle = '#ffffff'; nameContext.strokeStyle = 'rgba(0,0,0,.85)'; nameContext.lineWidth = 4;
  nameContext.strokeText(id.slice(0, 20), 256, 49, 460); nameContext.fillText(id.slice(0, 20), 256, 49, 460);
  const nameTexture = new THREE.CanvasTexture(nameCanvas); nameTexture.colorSpace = THREE.SRGBColorSpace;
  const nameMaterial = new THREE.SpriteMaterial({ map: nameTexture, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  const nameSprite = new THREE.Sprite(nameMaterial); nameSprite.position.set(0, 2.35, 0); nameSprite.scale.set(1.55, 0.30, 1); nameSprite.renderOrder = 999; root.add(nameSprite);
  materials.push(nameMaterial);
  return {
    root, materials, geometries, leftArm, rightArm, leftLeg, rightLeg, head, nameSprite, nameTexture, nameText: id, punchTimer: 0, lastAttackCooldown: 0, walkPhase: 0,
    baseColors: [shirt.color.getHex(), skin.color.getHex(), pants.color.getHex(), hair.color.getHex(), beard.color.getHex(), boots.color.getHex(), eyes.color.getHex(), 0xffffff],
    lastTarget: new THREE.Vector3(), visualOffset: new THREE.Vector3(), hasTarget: false, lastNotice: '',
    heldRoot, heldObject: null, heldItemId: 0,
    deathStartedAt: -1, deathWasDead: false, deathSequenceActive: false, deathEffectSpawned: false,
    deathOrigin: new THREE.Vector3(), deathDirection: 1, deathYaw: 0,
  };
}

export function createRenderer(canvas: HTMLCanvasElement) {
  // Graphics quality is now user-controlled from Settings; never change presets from FPS or hardware hints.
  const maxQualityTier = 4;
  const initialQualityTier = 1; // Medium by default, keeping integrated graphics usable.
  const pixelRatioCapForTier = (tier: number): number => [0.90, 1.0, 1.15, 1.35, 1.5][Math.max(0, Math.min(4, tier))];
  const pixelBudgetForTier = (tier: number): number => [1_250_000, 2_100_000, 3_000_000, 4_200_000, 5_500_000][Math.max(0, Math.min(4, tier))];
  const cameraFarForTier = (tier: number): number => [108, 140, 176, 210, 242][Math.max(0, Math.min(4, tier))];
  const fogDensityForTier = (tier: number): number => [0.014, 0.0105, 0.008, 0.006, 0.0048][Math.max(0, Math.min(4, tier))];
  const renderPixelRatioForTier = (tier: number, width: number, height: number): number => {
    const safeWidth = Math.max(1, width), safeHeight = Math.max(1, height);
    const deviceRatio = Math.max(0.5, Math.min(2, window.devicePixelRatio || 1));
    const pixelBudgetRatio = Math.sqrt(pixelBudgetForTier(tier) / (safeWidth * safeHeight));
    return Math.max(0.5, Math.min(deviceRatio, pixelRatioCapForTier(tier), pixelBudgetRatio));
  };
  let activeQualityTier = initialQualityTier; // 0=Low, 1=Medium, 2=High, 3=Ultra, 4=Extreme
  let manualShadowsEnabled = true;
  let manualTexturesEnabled = true;
  let manualResolutionScale = 1.0;
  let manualReflectionsEnabled = true;
  let manualPostProcessingEnabled = false; // Recovery default: render the base scene directly until post-FX are manually enabled.
  let manualGlobalIlluminationEnabled = false;
  let manualVolumetricCloudsEnabled = true;
  const lowPowerDevice = false;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    // SMAA runs in the composer. Avoid extra MSAA on low-power devices where it doubles
    // part of the anti-aliasing cost without a meaningful benefit at voxel resolution.
    antialias: !lowPowerDevice,
    // Alpha is normally fully covered by scene.background. When an external Voxolith
    // WebGPU host is available, the canvas can be made transparent so the host's terrain
    // surface is visible underneath the Three.js entity/effect layer.
    alpha: true,
    powerPreference: 'high-performance',
  });
  // Cap internal render resolution adaptively; CSS resolution stays full-size.
  renderer.setPixelRatio(renderPixelRatioForTier(initialQualityTier, Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)));
  THREE.ColorManagement.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), false);

  // Separate canvas lets the player select Three.js WebGPU without requesting a second graphics
  // context from #c. It is only made visible in the explicit threejs-webgpu Settings mode; its
  // canvas is pointer-transparent, so input continues through #c and WebGL remains the fallback.
  const threeWebGpuCanvas = document.createElement('canvas');
  threeWebGpuCanvas.id = 'moddcraft-three-webgpu';
  threeWebGpuCanvas.setAttribute('aria-hidden', 'true');
  threeWebGpuCanvas.style.cssText = 'position:fixed;inset:0;display:none;width:100vw;height:100vh;pointer-events:none;z-index:2;outline:none;';
  (canvas.parentElement || document.body).insertBefore(threeWebGpuCanvas, canvas);
  let rendererMode: RendererMode = 'threejs';
  let rendererDestroyed = false;
  let threeWebGpuRenderer: any = null;
  let threeWebGpuPipeline: any = null;
  let threeWebGpuPostProcessingFailed = false;
  let threeWebGpuReady = false;
  let threeWebGpuInitStarted = false;
  let threeWebGpuFailed = false;
  let threeWebGpuFallbackAllowed = false;
  let threeWebGpuEligibleSince = performance.now();
  let threeWebGpuFirstFrame = false;
  let threeWebGpuCanvasDisplayState: string | null = null;
  let baseCanvasOpacityState: string | null = null;
  const setThreeWebGpuCanvasVisible = (visible: boolean, hideBaseCanvas = visible): void => {
    const display = visible ? 'block' : 'none';
    const baseOpacity = hideBaseCanvas ? '0' : '1';
    // CSS mutations trigger style/layout work even if they assign the same value. The old
    // render loop rewrote display and opacity on every RAF, sometimes toggling opacity twice.
    if (threeWebGpuCanvasDisplayState !== display || threeWebGpuCanvas.style.display !== display) {
      threeWebGpuCanvas.style.display = display;
      threeWebGpuCanvasDisplayState = display;
    }
    // Keep #c hit-testable for pointer-lock/input while preventing a second renderer from
    // painting over an alternate canvas. State changes only when the selected renderer changes.
    if (baseCanvasOpacityState !== baseOpacity || canvas.style.opacity !== baseOpacity) {
      canvas.style.opacity = baseOpacity;
      baseCanvasOpacityState = baseOpacity;
    }
  };
  function setRendererMode(mode: RendererMode): void {
    rendererMode = mode;
    setThreeWebGpuCanvasVisible(false, false);
    setThreeWebGPUFallbackAllowed(mode === 'threejs-webgpu');
    syncAdvancedGraphicsPipeline();
    if (mode !== 'threejs') releaseWaterReflectionProbe();
    syncWaterReflectionMaterial();
  }

  // Voxolith can only hide the Three.js scene when it is the player's explicitly selected
  // renderer. A stale or late WebGPU host must never make the terrain canvas transparent.
  const isVoxolithActivePrimary = (): boolean => rendererMode === 'voxolith' && isVoxolithPrimaryRenderer();

  // Real directional shadows are updated in small time/position batches below instead of
  // every RAF; this preserves their depth cues without forcing an expensive shadow pass per frame.
  renderer.shadowMap.enabled = activeQualityTier > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let lastShadowRefresh = 0;
  // Three.js throttled shadows must invalidate the renderer's shadow map, not only the
  // light's shadow object. Mark the initial map dirty so shadows appear on the first real frame.
  const requestShadowRefresh = (): void => {
    renderer.shadowMap.needsUpdate = true;
    if (threeWebGpuReady && threeWebGpuRenderer?.shadowMap) threeWebGpuRenderer.shadowMap.needsUpdate = true;
    lastShadowRefresh = performance.now();
  };
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  const daySky = new THREE.Color(0x72b6ea);
  const nightSky = new THREE.Color(0x080e22);
  const stormSky = new THREE.Color(0x56697e);
  const lightningSky = new THREE.Color(0xc7dfff);
  scene.background = daySky.clone();
  scene.fog = new THREE.FogExp2(daySky, fogDensityForTier(activeQualityTier));
  // Runtime-generated half-float equirectangular HDRI-style lighting avoids remote assets and
  // supplies image-based light/reflections to PBR blocks, water, player models and animals.
  const environmentHdri = createProceduralHdriTexture();
  scene.environment = environmentHdri;
  scene.environmentIntensity = 0.66;

  const camera = new THREE.PerspectiveCamera(74, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight), 0.05, cameraFarForTier(activeQualityTier));
  // Keep camera-attached first-person equipment in the scene graph so it is rendered.
  scene.add(camera);
  // A stable first-person Euler order avoids the old lookAt/up-vector instability.
  camera.rotation.order = 'YXZ';
  // Atmospheric dome: local shader-based sky gradient, horizon haze, a soft sun halo and
  // sparse night stars. It avoids external sky assets and is centered on the camera, so the
  // infinite voxel world never exposes a hard skybox edge.
  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x397fc1) },
      uHorizonColor: { value: new THREE.Color(0x9bc9e9) },
      uSunDirection: { value: new THREE.Vector3(0.2, 0.6, -0.7) },
      uNightStrength: { value: 0.0 },
      uSunGlow: { value: 0.22 },
      uClock: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vAtmosphereDirection;
      void main() {
        vAtmosphereDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDirection;
      uniform float uNightStrength;
      uniform float uSunGlow;
      uniform float uClock;
      varying vec3 vAtmosphereDirection;
      float starHash(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
      }
      void main() {
        vec3 direction = normalize(vAtmosphereDirection);
        float vertical = direction.y;
        float gradient = pow(clamp((vertical + 0.075) / 1.075, 0.0, 1.0), 0.72);
        vec3 sky = mix(uHorizonColor, uZenithColor, gradient);
        float horizonBand = exp(-pow((vertical + 0.012) * 8.8, 2.0));
        sky = mix(sky, mix(uHorizonColor, vec3(0.80, 0.86, 0.91), 0.24), horizonBand * 0.34);
        float sunDot = max(dot(direction, normalize(uSunDirection)), 0.0);
        float halo = pow(sunDot, 12.0) * uSunGlow;
        float innerHalo = pow(sunDot, 72.0) * uSunGlow;
        sky += vec3(1.0, 0.57, 0.31) * halo * 0.10;
        sky += vec3(1.0, 0.84, 0.61) * innerHalo * 0.22;
        vec3 starCell = floor((direction + 1.0) * 520.0);
        float starVisibility = uNightStrength * smoothstep(0.07, 0.34, vertical);
        sky = mix(sky, vec3(0.006, 0.012, 0.035), uNightStrength * 0.34);
        if (uNightStrength > 0.2) {
          vec3 starCell = floor((direction + 1.0) * 520.0);
          float star = step(0.99885, starHash(starCell));
          sky += star * starVisibility * vec3(0.58, 0.70, 0.92) * (0.45 + 0.15 * sin(uClock * 0.7 + starCell.x));
        }
        gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const atmosphereDome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 20), atmosphereMaterial);
  atmosphereDome.name = 'Moddcraft Procedural Atmosphere';
  atmosphereDome.frustumCulled = false;
  atmosphereDome.renderOrder = -1000;
  atmosphereDome.scale.setScalar(Math.max(80, camera.far * 0.94));
  scene.add(atmosphereDome);

  // SSAOEffect's API is (camera, normalTexture, options), not (scene, camera, options).
  // Passing the Scene as its camera left projectionMatrix undefined and crashed in Matrix4/Matrix3
  // setup while the client was starting. Create a real normal pass first and feed its texture in.
  // If SSAO initialization fails on a browser/GPU, retain the lighter postprocessing chain instead
  // of preventing the entire 3D renderer from starting.
  const bloom = () => new BloomEffect({ intensity: 0.20, luminanceThreshold: 0.98, luminanceSmoothing: 0.24, mipmapBlur: true });
  const brightness = () => new BrightnessContrastEffect({ brightness: 0.002, contrast: 0.058 });
  const vignette = () => new VignetteEffect({ offset: 0.58, darkness: 0.065 });
  const projectedSunScratch = new THREE.Vector3();
  const shaderLookUniforms = {
    sunScreenPosition: new THREE.Uniform<THREE.Vector2>(new THREE.Vector2(0.78, 0.72)),
    sunRayStrength: new THREE.Uniform<number>(0.0),
    colorGradeStrength: new THREE.Uniform<number>(0.72),
  };
  const makeShaderLookEffect = (): Effect => new Effect('ModdcraftShaderPackLook', `
    uniform vec2 sunScreenPosition;
    uniform float sunRayStrength;
    uniform float colorGradeStrength;
    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      vec3 source = inputColor.rgb;
      float luminance = dot(source, vec3(0.2126, 0.7152, 0.0722));
      float shadows = 1.0 - smoothstep(0.055, 0.43, luminance);
      float highlights = smoothstep(0.58, 0.96, luminance);
      // Restrained cool shadow / warm sunlight split-tone, without flattening pixel textures.
      vec3 graded = source;
      graded += vec3(0.004, 0.008, 0.016) * shadows * colorGradeStrength;
      graded += vec3(0.015, 0.007, -0.002) * highlights * colorGradeStrength;
      graded = (graded - vec3(0.5)) * 1.025 + vec3(0.5);

      // A very light 5-tap sun-scattering approximation. It is intentionally subtle: it adds
      // a shader-pack glow around bright sky/sun pixels without blurring the entire image.
      vec2 rayStep = (sunScreenPosition - uv) * 0.18;
      vec2 rayUv = uv;
      float rays = 0.0;
      float weight = 1.0;
      for (int i = 0; i < 5; i++) {
        rayUv += rayStep;
        vec3 tapColor = texture2D(inputBuffer, clamp(rayUv, vec2(0.002), vec2(0.998))).rgb;
        float tapLuma = dot(tapColor, vec3(0.2126, 0.7152, 0.0722));
        rays += smoothstep(0.66, 0.98, tapLuma) * weight;
        weight *= 0.78;
      }
      rays = clamp(rays * 0.15, 0.0, 0.65);
      float sunDistance = length(uv - sunScreenPosition);
      float softHalo = exp(-sunDistance * 20.0) * 0.04;
      graded += vec3(1.0, 0.77, 0.52) * (rays * sunRayStrength + softHalo * sunRayStrength);
      outputColor = vec4(max(graded, vec3(0.0)), inputColor.a);
    }
  `, { uniforms: new Map([
    ['sunScreenPosition', shaderLookUniforms.sunScreenPosition],
    ['sunRayStrength', shaderLookUniforms.sunRayStrength],
    ['colorGradeStrength', shaderLookUniforms.colorGradeStrength],
  ]) });
  let sharpnessStrengthUniform: THREE.Uniform<number> | null = null;
  const makeSharpnessEffect = (): Effect => {
    const strengthUniform = new THREE.Uniform<number>(activeQualityTier >= 3 ? 0.12 : activeQualityTier === 2 ? 0.095 : activeQualityTier === 1 ? 0.068 : 0.045);
    sharpnessStrengthUniform = strengthUniform;
    return new Effect('ModdcraftVoxelSharpness', `
      uniform float strength;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 north = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
        vec3 south = texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb;
        vec3 east = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
        vec3 west = texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb;
        vec3 sharpened = inputColor.rgb * (1.0 + 4.0 * strength) - (north + south + east + west) * strength;
        outputColor = vec4(clamp(sharpened, vec3(0.0), vec3(1.0)), inputColor.a);
      }
    `, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['strength', strengthUniform]]),
    });
  };
  const buildComposer = (withSsao: boolean): EffectComposer => {
    const value = new EffectComposer(renderer);
    value.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
    value.addPass(new RenderPass(scene, camera));
    if (withSsao) {
      const normalPass = new NormalPass(scene, camera, { resolutionScale: 0.5 });
      value.addPass(normalPass);
      const ssao = new SSAOEffect(camera, normalPass.texture, {
        samples: 12, rings: 4, radius: 2.85, intensity: 1.38, luminanceInfluence: 0.58,
        resolutionScale: 0.5,
      });
      value.addPass(new EffectPass(camera, ssao, bloom(), brightness(), vignette(), makeShaderLookEffect()));
    } else {
      value.addPass(new EffectPass(camera, bloom(), brightness(), vignette(), makeShaderLookEffect()));
    }
    value.addPass(new EffectPass(camera, new SMAAEffect()));
    // Run the small convolution pass separately after SMAA so it restores block-edge clarity
    // without introducing temporal ghosting or the blurry look of high-strength TAA.
    value.addPass(new EffectPass(camera, makeSharpnessEffect()));
    return value;
  };
  let composer: EffectComposer;
  let composerFailed = false;
  try {
    const useSsao = !lowPowerDevice && window.innerWidth * window.innerHeight <= 3_200_000;
    composer = buildComposer(useSsao);
  } catch (error) {
    console.warn('Moddcraft: SSAO initialization failed; using fallback postprocessing.', error);
    composer = buildComposer(false);
  }

  // Ultra/Extreme can use Three.js's dedicated screen-space-reflection path. It is loaded
  // only when requested, so Low/Medium do not pay the startup or memory cost.
  let advancedComposer: any = null;
  let advancedSsrPass: any = null;
  let advancedSharpenTexelSize: THREE.Vector2 | null = null;
  let lastSsrWaterTargetsRefresh = 0;
  let advancedComposerLoading = false;
  let advancedComposerFailed = false;
  function shouldUseAdvancedSsrPipeline(): boolean {
    return rendererMode === 'threejs' && activeQualityTier >= 3 && manualReflectionsEnabled && manualPostProcessingEnabled;
  }
  async function ensureAdvancedSsrPipeline(): Promise<void> {
    if (advancedComposer || advancedComposerLoading || advancedComposerFailed || rendererDestroyed) return;
    advancedComposerLoading = true;
    try {
      const [composerMod, renderPassMod, ssrPassMod, ssaoPassMod, bloomPassMod, smaaPassMod, shaderPassMod, outputPassMod] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/SSRPass.js'),
        import('three/addons/postprocessing/SSAOPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/SMAAPass.js'),
        import('three/addons/postprocessing/ShaderPass.js'),
        import('three/addons/postprocessing/OutputPass.js'),
      ]);
      if (rendererDestroyed || !shouldUseAdvancedSsrPipeline()) return;
      const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
      const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
      const nextComposer = new composerMod.EffectComposer(renderer);
      nextComposer.setSize(width, height);
      nextComposer.addPass(new renderPassMod.RenderPass(scene, camera));
      const ao = new ssaoPassMod.SSAOPass(scene, camera, width, height);
      ao.kernelRadius = activeQualityTier >= 4 ? 9 : 6;
      ao.minDistance = 0.001;
      ao.maxDistance = 0.12;
      nextComposer.addPass(ao);
      const ssr = new ssrPassMod.SSRPass({ renderer, scene, camera, width, height });
      // SSRPass downsamples its reflection buffers when resolutionScale < 1, and its default
      // blur pass visibly smears voxel edges/reflections. Ultra uses 86% of the render buffer;
      // Extreme traces at full internal resolution and leaves sharpening to the final pass.
      ssr.resolutionScale = activeQualityTier >= 4 ? 1.0 : 0.86;
      ssr.maxDistance = activeQualityTier >= 4 ? 88 : 64;
      ssr.thickness = activeQualityTier >= 4 ? 0.022 : 0.028;
      ssr.opacity = activeQualityTier >= 4 ? 0.86 : 0.76;
      ssr.blur = false;
      ssr.fresnel = true;
      ssr.distanceAttenuation = true;
      ssr.bouncing = activeQualityTier >= 4;
      // SSR is intended to sharpen water reflections, not turn every rough voxel into a mirror.
      // Refresh this selective list as streamed chunk water meshes are installed/removed.
      ssr.selective = true;
      ssr.selects = [];
      nextComposer.addPass(ssr);
      nextComposer.addPass(new bloomPassMod.UnrealBloomPass(new THREE.Vector2(width, height), activeQualityTier >= 4 ? 0.22 : 0.14, 0.42, 0.88));
      nextComposer.addPass(new smaaPassMod.SMAAPass(width, height));
      // Preserve the warm-highlight/cool-shadow shader-pack look in the advanced SSR route too.
      const cinematicGrade = new shaderPassMod.ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uGradeStrength: { value: activeQualityTier >= 4 ? 0.84 : 0.70 },
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uGradeStrength;
          varying vec2 vUv;
          void main() {
            vec4 src = texture2D(tDiffuse, vUv);
            float luminance = dot(src.rgb, vec3(0.2126, 0.7152, 0.0722));
            vec3 shadowTint = vec3(0.955, 0.985, 1.035);
            vec3 sunlightTint = vec3(1.045, 1.012, 0.955);
            vec3 tint = mix(shadowTint, sunlightTint, smoothstep(0.22, 0.84, luminance));
            vec3 graded = (src.rgb * tint - 0.5) * 1.035 + 0.5;
            graded = max(graded, vec3(0.0));
            gl_FragColor = vec4(mix(src.rgb, graded, uGradeStrength), src.a);
          }
        `,
      });
      nextComposer.addPass(cinematicGrade);
      advancedSharpenTexelSize = new THREE.Vector2(
        1 / Math.max(1, width * renderer.getPixelRatio()),
        1 / Math.max(1, height * renderer.getPixelRatio()),
      );
      const sharpness = activeQualityTier >= 4 ? 0.052 : 0.038;
      const sharpPass = new shaderPassMod.ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uTexelSize: { value: advancedSharpenTexelSize },
          uStrength: { value: sharpness },
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform vec2 uTexelSize;
          uniform float uStrength;
          varying vec2 vUv;
          void main() {
            vec4 center = texture2D(tDiffuse, vUv);
            vec3 north = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
            vec3 south = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
            vec3 east = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
            vec3 west = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
            vec3 crisp = center.rgb * (1.0 + 4.0 * uStrength) - (north + south + east + west) * uStrength;
            gl_FragColor = vec4(clamp(crisp, vec3(0.0), vec3(1.0)), center.a);
          }
        `,
      });
      nextComposer.addPass(sharpPass);
      // OutputPass must remain last to apply the final tone mapping and sRGB conversion once.
      nextComposer.addPass(new outputPassMod.OutputPass());
      advancedComposer = nextComposer;
      advancedSsrPass = ssr;
      lastSsrWaterTargetsRefresh = 0;
      advancedComposerFailed = false;
    } catch (error) {
      advancedComposerFailed = true;
      console.warn('Moddcraft: screen-space reflections could not initialize on this renderer; environment reflections remain enabled.', error);
    } finally {
      advancedComposerLoading = false;
    }
  }
  function releaseAdvancedGraphicsPipeline(): void {
    // Reclaim high-resolution render targets when the player switches away from Ultra/Extreme.
    // If dynamic imports are still pending, ensureAdvancedSsrPipeline checks the active settings
    // before allocating any render targets.
    if (advancedComposerLoading) return;
    try {
      const passes = advancedComposer?.passes ?? [];
      for (const pass of passes) { try { pass?.dispose?.(); } catch { /* a failed pass must not block cleanup */ } }
      advancedComposer?.dispose?.();
    } catch { /* best-effort cleanup of optional SSR targets */ }
    advancedComposer = null;
    advancedSsrPass = null;
    advancedSharpenTexelSize = null;
    lastSsrWaterTargetsRefresh = 0;
    advancedComposerFailed = false;
  }
  function syncAdvancedGraphicsPipeline(): void {
    if (shouldUseAdvancedSsrPipeline()) {
      if (advancedSsrPass) {
        advancedSsrPass.resolutionScale = activeQualityTier >= 4 ? 1.0 : 0.86;
        advancedSsrPass.maxDistance = activeQualityTier >= 4 ? 88 : 64;
        advancedSsrPass.thickness = activeQualityTier >= 4 ? 0.022 : 0.028;
        advancedSsrPass.opacity = activeQualityTier >= 4 ? 0.86 : 0.76;
        advancedSsrPass.blur = false;
        advancedSsrPass.bouncing = activeQualityTier >= 4;
        // SSRPass allocates its scaled buffers in setSize(). Re-size AFTER changing its scale;
        // otherwise changing profiles only updates the number and leaves old low-res targets.
        if (advancedComposer) {
          const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
          const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
          advancedComposer.setSize(width, height);
          advancedSharpenTexelSize?.set(
            1 / Math.max(1, width * renderer.getPixelRatio()),
            1 / Math.max(1, height * renderer.getPixelRatio()),
          );
        }
      } else void ensureAdvancedSsrPipeline();
    } else {
      releaseAdvancedGraphicsPipeline();
    }
  }

  function refreshSsrWaterTargets(now: number): void {
    if (!advancedSsrPass || now - lastSsrWaterTargetsRefresh < 650) return;
    const targets: THREE.Mesh[] = [];
    for (const chunk of chunks.values()) if (chunk.waterMesh) targets.push(chunk.waterMesh);
    advancedSsrPass.selective = true;
    advancedSsrPass.selects = targets;
    lastSsrWaterTargetsRefresh = now;
  }

  async function initializeThreeWebGpuFallback(): Promise<void> {
    if (!threeWebGpuFallbackAllowed || threeWebGpuInitStarted || threeWebGpuReady || threeWebGpuFailed || isVoxolithActivePrimary()) return;
    threeWebGpuInitStarted = true;
    let candidate: any = null;
    try {
      // WebGPURenderer shares the exact scene and PBR assets with the WebGL renderer. TSL's
      // RenderPipeline adds a WebGPU-native bloom + FXAA chain; it does not use WebGL EffectComposer.
      const [threeWebGpuModule, tslModule, bloomModule, fxaaModule] = await Promise.all([
        import('three/webgpu'),
        import('three/tsl'),
        import('three/addons/tsl/display/BloomNode.js'),
        import('three/addons/tsl/display/FXAANode.js'),
      ]);
      candidate = new threeWebGpuModule.WebGPURenderer({
        canvas: threeWebGpuCanvas,
        antialias: activeQualityTier >= 1,
        alpha: false,
        powerPreference: 'high-performance',
      });
      const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
      const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
      candidate.setPixelRatio(renderPixelRatioForTier(activeQualityTier, width, height));
      candidate.setSize(width, height, false);
      candidate.toneMapping = THREE.ACESFilmicToneMapping;
      candidate.toneMappingExposure = 1.06;
      candidate.outputColorSpace = THREE.SRGBColorSpace;
      if (candidate.shadowMap) {
        candidate.shadowMap.enabled = manualShadowsEnabled;
        candidate.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      await candidate.init();
      if (typeof candidate.compileAsync === 'function') await candidate.compileAsync(scene, camera);
      if (!threeWebGpuFallbackAllowed || isVoxolithActivePrimary()) {
        candidate.dispose?.();
        threeWebGpuInitStarted = false;
        return;
      }
      threeWebGpuRenderer = candidate;
      threeWebGpuReady = true;
      threeWebGpuFirstFrame = false;
      threeWebGpuCanvas.style.display = 'none';

      // Native TSL post-processing for WebGPU. renderOutput applies ACES/output color transform
      // before FXAA, as required by Three.js's FXAA node. If a node fails on a device, raw
      // WebGPURenderer remains usable instead of tearing down the selected renderer.
      try {
        const pipeline = new threeWebGpuModule.RenderPipeline(candidate);
        pipeline.outputColorTransform = false;
        const scenePass = tslModule.pass(scene, camera);
        const linearScene = scenePass.getTextureNode('output');
        const glow = bloomModule.bloom(linearScene, 0.17, 0.28, 0.90);
        const toneMappedOutput = tslModule.renderOutput(linearScene.add(glow));
        pipeline.outputNode = fxaaModule.fxaa(toneMappedOutput);
        threeWebGpuPipeline = pipeline;
        threeWebGpuPostProcessingFailed = false;
      } catch (error) {
        threeWebGpuPipeline = null;
        threeWebGpuPostProcessingFailed = true;
        console.warn('Moddcraft: WebGPU post-processing nodes could not initialize; using WebGPURenderer without TSL effects.', error);
      }
    } catch (error) {
      try { candidate?.dispose?.(); } catch { /* best-effort cleanup */ }
      threeWebGpuFailed = true;
      threeWebGpuReady = false;
      threeWebGpuRenderer = null;
      threeWebGpuPipeline = null;
      setThreeWebGpuCanvasVisible(false);
      console.warn('Moddcraft: Three.js WebGPURenderer could not initialize; keeping the proven WebGL fallback.', error);
    }
  }

  function renderThreeWebGpuFrame(): void {
    if (!threeWebGpuRenderer) throw new Error('Three.js WebGPU renderer is not ready.');
    if (manualPostProcessingEnabled && threeWebGpuPipeline && !threeWebGpuPostProcessingFailed) {
      try {
        threeWebGpuPipeline.render();
        return;
      } catch (error) {
        try { threeWebGpuPipeline.dispose?.(); } catch { /* best-effort cleanup */ }
        threeWebGpuPipeline = null;
        threeWebGpuPostProcessingFailed = true;
        console.warn('Moddcraft: TSL post-processing failed on this WebGPU device; drawing the scene directly.', error);
      }
    }
    threeWebGpuRenderer.render(scene, camera);
  }

  function setThreeWebGPUFallbackAllowed(allowed: boolean): void {
    threeWebGpuFallbackAllowed = !!allowed;
    if (threeWebGpuFallbackAllowed) {
      // WebGPU starts immediately only after the player explicitly selects it in Settings.
      threeWebGpuEligibleSince = performance.now() - 10501;
      if (threeWebGpuFailed) { threeWebGpuInitStarted = false; threeWebGpuFailed = false; }
    } else {
      setThreeWebGpuCanvasVisible(false);
    }
  }

  // A compact, articulated voxel hand anchored in the lower-right of the view.
  // The cuff separates the sleeve from the skin and small fingers make the silhouette readable.
  const handRoot = new THREE.Group();
  const sleeveMaterial = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.82, metalness: 0.0 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xb77f59, roughness: 0.73, metalness: 0.0 });
  const cuffMaterial = new THREE.MeshStandardMaterial({ color: 0x202024, roughness: 0.78, metalness: 0.0 });
  const handMaterials: THREE.Material[] = [sleeveMaterial, skinMaterial, cuffMaterial];
  const handBaseColors = handMaterials.map((material) => (material as THREE.MeshStandardMaterial).color.getHex());
  const handGeometries: THREE.BufferGeometry[] = [];
  const addHandPart = (geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    handRoot.add(mesh);
    handGeometries.push(geometry);
    return mesh;
  };
  addHandPart(new THREE.BoxGeometry(0.235, 0.47, 0.23), sleeveMaterial, 0, 0.07, 0);
  addHandPart(new THREE.BoxGeometry(0.245, 0.075, 0.24), cuffMaterial, 0, -0.18, 0.005);
  addHandPart(new THREE.BoxGeometry(0.205, 0.18, 0.205), skinMaterial, 0, -0.29, 0.018);
  // A simple palm and thumb read better at first-person scale than a row of oversized fingers.
  addHandPart(new THREE.BoxGeometry(0.195, 0.065, 0.07), skinMaterial, 0, -0.387, 0.055);
  addHandPart(new THREE.BoxGeometry(0.065, 0.115, 0.085), skinMaterial, -0.12, -0.30, 0.005);
  handRoot.scale.setScalar(0.78);
  handRoot.position.set(0.48, -0.52, -0.86);
  handRoot.rotation.set(0.05, 0.02, -0.32);
  camera.add(handRoot);
  const heldItemRoot = new THREE.Group();
  heldItemRoot.position.set(0.43, -0.59, -0.99);
  heldItemRoot.rotation.set(-0.28, 0.18, 0.10);
  heldItemRoot.visible = false;
  camera.add(heldItemRoot);

  const hemisphere = new THREE.HemisphereLight(0xc8e5ff, 0x53412d, 1.25);
  scene.add(hemisphere);
  const giBounceLight = new THREE.HemisphereLight(0xa7d5ff, 0x7a5a3c, 0);
  giBounceLight.name = 'Moddcraft Hybrid GI Bounce Fill';
  giBounceLight.position.set(0, 10, 0);
  scene.add(giBounceLight);
  // Dynamic spherical-harmonic irradiance gives PBR materials a broad diffuse environment
  // response. The scene HDR environment supplies specular IBL; this probe approximates sky/ground
  // bounce lighting without pretending to be a path tracer or requiring a server-side bake.
  const globalIrradianceProbe = new THREE.LightProbe();
  globalIrradianceProbe.name = 'Moddcraft Dynamic Diffuse Irradiance Probe';
  scene.add(globalIrradianceProbe);
  // LightProbe spherical-harmonic coefficients are Vector3 values (x/y/z), not Color
  // values (r/g/b). Never pass a THREE.Color directly to Vector3.copy/lerp/add/sub:
  // that reads undefined components and produces NaNs that can black out every PBR block.
  // Reuse these vectors each frame to avoid creating per-frame garbage.
  const shZenith = new THREE.Vector3();
  const shHorizon = new THREE.Vector3();
  const shGroundBounce = new THREE.Vector3();
  const updateGlobalIrradianceProbe = (zenith: THREE.Color, horizon: THREE.Color, daylight: number, raining: boolean): void => {
    const coefficients = globalIrradianceProbe.sh.coefficients;
    const groundBounce = new THREE.Color(0x514634).lerp(new THREE.Color(0x526f43), Math.max(0, Math.min(1, daylight * 0.56)));
    if (raining) groundBounce.lerp(new THREE.Color(0x394858), 0.24);
    shZenith.set(zenith.r, zenith.g, zenith.b);
    shHorizon.set(horizon.r, horizon.g, horizon.b);
    shGroundBounce.set(groundBounce.r, groundBounce.g, groundBounce.b);
    coefficients[0].copy(shZenith).lerp(shHorizon, 0.46).add(shGroundBounce).multiplyScalar(0.28);
    coefficients[1].copy(shZenith).sub(shGroundBounce).multiplyScalar(0.16);
    coefficients[2].copy(shHorizon).sub(shGroundBounce).multiplyScalar(0.14);
    coefficients[3].copy(shZenith).sub(shHorizon).multiplyScalar(0.12);
    coefficients[4].set(0, 0, 0);
    coefficients[5].set(0, 0, 0);
    coefficients[6].copy(shGroundBounce).sub(shHorizon).multiplyScalar(0.035);
    coefficients[7].set(0, 0, 0);
    coefficients[8].set(0, 0, 0);
    // Defensive invariant: one bad color must never permanently poison the world's SH lighting.
    for (const coefficient of coefficients) {
      if (!Number.isFinite(coefficient.x) || !Number.isFinite(coefficient.y) || !Number.isFinite(coefficient.z)) {
        coefficient.set(0, 0, 0);
      }
    }
    globalIrradianceProbe.intensity = manualGlobalIlluminationEnabled
      ? [0.32, 0.44, 0.58, 0.72, 0.82][activeQualityTier] * (raining ? 0.90 : 1.0)
      : 0;
    // A dedicated bounce light stays independent from the daylight hemisphere below;
    // the GI checkbox therefore changes the visible fill instead of being overwritten later.
    giBounceLight.intensity = manualGlobalIlluminationEnabled
      ? [0.10, 0.14, 0.19, 0.25, 0.31][activeQualityTier] * (0.45 + daylight * 0.55) * (raining ? 0.78 : 1.0)
      : 0;
  };
  const sun = new THREE.DirectionalLight(0xfff0d2, 1.6);
  sun.position.set(0, 34, -26);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = activeQualityTier > 0;
  sun.shadow.mapSize.set(activeQualityTier === 0 ? 512 : activeQualityTier === 1 ? 1024 : 2048, activeQualityTier === 0 ? 512 : activeQualityTier === 1 ? 1024 : 2048);
  const shadowCoverageByTier = [12, 18, 24, 32, 42];
  const initialShadowRadius = shadowCoverageByTier[activeQualityTier];
  sun.shadow.camera.left = -initialShadowRadius;
  sun.shadow.camera.right = initialShadowRadius;
  sun.shadow.camera.top = initialShadowRadius;
  sun.shadow.camera.bottom = -initialShadowRadius;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = Math.max(95, initialShadowRadius * 2.7);
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = activeQualityTier === 0 ? 0.021 : activeQualityTier === 1 ? 0.011 : 0.0065;
  sun.shadow.radius = activeQualityTier === 0 ? 1.1 : activeQualityTier === 1 ? 1.85 : 2.35;
  scene.add(sun, sun.target);
  let lastShadowUpdateBucket = -1;
  let lastShadowAnchorX = Number.NaN;
  let lastShadowAnchorZ = Number.NaN;

  const sunDiscMaterial = new THREE.MeshBasicMaterial({ color: 0xffe18a, fog: false, depthWrite: false, toneMapped: false });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.35, 16, 12), sunDiscMaterial);
  sunDisc.frustumCulled = false;
  sunDisc.castShadow = false;
  sunDisc.receiveShadow = false;
  scene.add(sunDisc);
  const moonRoot = new THREE.Group();
  const moonMaterial = new THREE.MeshBasicMaterial({ color: 0xe8edf2, fog: false, depthWrite: false, toneMapped: false });
  const moonCraterMaterial = new THREE.MeshBasicMaterial({ color: 0xb9c1ca, fog: false, depthWrite: false, toneMapped: false });
  const moonBall = new THREE.Mesh(new THREE.SphereGeometry(1.75, 16, 12), moonMaterial);
  moonBall.castShadow = false;
  moonBall.receiveShadow = false;
  moonRoot.add(moonBall);
  for (const crater of [[-0.55, 0.48, -1.42, 0.34], [0.50, -0.28, -1.48, 0.25], [0.12, 0.82, -1.48, 0.17]] as const) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(crater[3], 10, 8), moonCraterMaterial);
    mesh.position.set(crater[0], crater[1], crater[2]);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    moonRoot.add(mesh);
  }
  moonRoot.frustumCulled = false;
  scene.add(moonRoot);

  // Batch all cloud puffs into one InstancedMesh to avoid a large draw-call increase per chunk/scene.
  const cloudRoot = new THREE.Group();
  const cloudGeometry = new THREE.SphereGeometry(1, 10, 7);
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98, metalness: 0.0, fog: true });
  const cloudBaseSeeds: [number, number, number, number, number][] = [
    [-76, 28, -61, 1.00, 0], [-50, 32, -26, 1.35, 1], [-24, 29, 45, 0.78, 2],
    [3, 34, -68, 1.5, 3], [31, 30, 18, 0.88, 4], [64, 35, 58, 1.25, 5],
    [79, 27, -4, 0.72, 6], [-67, 36, 35, 1.65, 7], [-35, 30, 70, 0.92, 3],
    [-7, 32, -18, 1.12, 2], [22, 28, -43, 0.84, 5], [50, 33, -70, 1.42, 1],
    [73, 31, 39, 1.08, 4], [-80, 29, 2, 0.76, 6], [-43, 34, -77, 1.55, 0],
    [-11, 37, 65, 1.3, 7], [43, 29, 75, 0.82, 2], [6, 30, 5, 0.70, 4],
    [-89, 32, -42, 1.1, 5], [87, 35, -49, 1.45, 3], [15, 39, 81, 1.0, 7],
    [-19, 31, -82, 1.28, 1], [58, 37, -20, 0.95, 0],
  ];
  const cloudShapes: [number, number, number, number, number, number][][] = [
    [[0, 0, 0, 5.4, 1.0, 2.8], [-2.2, 0.18, 0.1, 3.3, 1.45, 2.5], [1.8, 0.35, 0, 3.7, 1.65, 2.4], [4.3, 0.05, 0.1, 2.8, 0.9, 2.0], [-0.5, 0.75, 0.1, 2.8, 1.3, 2.1]],
    [[0, 0, 0, 3.3, 1.2, 3.7], [-2.0, 0.25, 0, 2.7, 1.6, 2.9], [1.6, 0.55, 0.4, 2.7, 1.8, 2.8], [0.4, 0.85, 0.0, 1.8, 1.3, 1.8]],
    [[0, 0, 0, 7.2, 0.9, 1.9], [-3.0, 0.25, 0, 2.7, 1.1, 2.2], [2.0, 0.5, 0, 3.0, 1.4, 2.1]],
    [[0, 0, 0, 4.0, 1.4, 4.0], [-2.3, 0.35, 0.3, 3.1, 1.5, 3.1], [2.1, 0.55, -0.2, 2.9, 1.8, 3.2], [0.1, 1.2, 0.0, 2.4, 1.5, 2.5], [-0.8, 1.65, 0.0, 1.4, 1.0, 1.7]],
    [[0, 0, 0, 4.8, 0.9, 2.0], [0, 0.32, -0.7, 2.6, 1.3, 2.6], [2.7, 0.02, 0.2, 2.1, 1.0, 1.8], [-2.6, 0.12, -0.2, 1.9, 0.9, 1.7]],
    [[0, 0, 0, 3.0, 1.0, 5.8], [-0.4, 0.3, -2.2, 2.7, 1.4, 2.6], [0.8, 0.55, 2.0, 2.5, 1.4, 2.7], [0.1, 0.7, 0.0, 2.8, 1.2, 2.9]],
    [[0, 0, 0, 2.8, 0.85, 2.7], [-1.2, 0.16, 1.1, 1.9, 1.2, 1.8], [1.5, 0.27, -0.8, 1.8, 1.35, 1.7]],
    [[0, 0, 0, 6.5, 0.8, 2.8], [-3.3, 0.22, 0.2, 2.5, 1.4, 2.5], [2.6, 0.45, 0.1, 3.4, 1.55, 2.6], [0.2, 0.7, 0, 2.6, 1.25, 2.1], [4.8, 0.08, 0.2, 1.7, 0.7, 1.7]],
  ];
  type CloudAnchor = { x: number; y: number; z: number };
  type CloudPuffTransform = { anchorIndex: number; ox: number; oy: number; oz: number; sx: number; sy: number; sz: number };
  const cloudAnchors: CloudAnchor[] = [];
  const cloudPuffTransforms: CloudPuffTransform[] = [];
  const CLOUD_CELL_SIZE = 72;
  const CLOUD_CELL_RADIUS = 9;
  const MAX_CLOUD_PUFFS = 1650; // Dense 19x19 streaming field, still rendered in one instanced draw.
  const cloudDummy = new THREE.Object3D();
  let cloudInstances: THREE.InstancedMesh | null = null;
  let cloudRegionX = Number.NaN;
  let cloudRegionZ = Number.NaN;
  function cloudGridHash(gx: number, gz: number, salt: number): number {
    let h = Math.imul((gx + 8192) | 0, 0x9e3779b1) ^ Math.imul((gz + 4096) | 0, 0x85ebca6b) ^ Math.imul((salt + 17) | 0, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function appendCloudSeed(seed: [number, number, number, number, number]): void {
    const heightVariation = cloudVisualNoise(seed[0], seed[2]);
    const sizeVariation = cloudVisualNoise(seed[2] + 37, seed[0] - 19);
    const anchorIndex = cloudAnchors.length;
    cloudAnchors.push({ x: seed[0], y: seed[1] + heightVariation * 1.35, z: seed[2] });
    const shapes = cloudShapes[seed[4] % cloudShapes.length];
    const scale = seed[3] * 1.55 * (1 + sizeVariation * 0.06);
    for (const shape of shapes) cloudPuffTransforms.push({
      anchorIndex, ox: shape[0] * scale, oy: shape[1] * scale, oz: shape[2] * scale,
      sx: shape[3] * scale, sy: shape[4] * scale, sz: shape[5] * scale,
    });
  }
  function updateCloudInstances(): void {
    if (!cloudInstances) return;
    const cloudFraction = [0.38, 0.60, 0.84, 1.0, 1.0][activeQualityTier];
    const fullCount = Math.min(cloudPuffTransforms.length, MAX_CLOUD_PUFFS);
    cloudInstances.count = Math.min(Math.floor(fullCount * cloudFraction), MAX_CLOUD_PUFFS);
    for (let i = 0; i < cloudInstances.count; i++) {
      const sourceIndex = Math.min(fullCount - 1, Math.floor(i * fullCount / Math.max(1, cloudInstances.count)));
      const puff = cloudPuffTransforms[sourceIndex];
      const anchor = cloudAnchors[puff.anchorIndex];
      cloudDummy.position.set(anchor.x + puff.ox, anchor.y + puff.oy, anchor.z + puff.oz);
      cloudDummy.scale.set(puff.sx, puff.sy, puff.sz);
      cloudDummy.rotation.set(0, 0, 0);
      cloudDummy.updateMatrix();
      cloudInstances.setMatrixAt(i, cloudDummy.matrix);
    }
    cloudInstances.instanceMatrix.needsUpdate = true;
  }
  function publishCloudsToVoxolith(): void {
    const cloudFraction = [0.38, 0.60, 0.84, 1.0, 1.0][activeQualityTier];
    const fullCount = cloudPuffTransforms.length;
    const sendCount = Math.min(MAX_CLOUD_PUFFS, Math.floor(fullCount * cloudFraction));
    const cloudGpuTransforms = new Float32Array(sendCount * 6);
    // Sample evenly across the deterministic field instead of taking only one edge of it.
    for (let i = 0; i < sendCount; i++) {
      const sourceIndex = Math.min(fullCount - 1, Math.floor(i * fullCount / Math.max(1, sendCount)));
      const puff = cloudPuffTransforms[sourceIndex];
      const anchor = cloudAnchors[puff.anchorIndex];
      const o = i * 6;
      cloudGpuTransforms[o] = anchor.x + puff.ox; cloudGpuTransforms[o + 1] = anchor.y + puff.oy; cloudGpuTransforms[o + 2] = anchor.z + puff.oz;
      cloudGpuTransforms[o + 3] = puff.sx; cloudGpuTransforms[o + 4] = puff.sy; cloudGpuTransforms[o + 5] = puff.sz;
    }
    setVoxolithClouds(cloudGpuTransforms);
  }
  function rebuildCloudField(centerCellX: number, centerCellZ: number): void {
    if (centerCellX === cloudRegionX && centerCellZ === cloudRegionZ) return;
    cloudRegionX = centerCellX; cloudRegionZ = centerCellZ;
    cloudAnchors.length = 0;
    cloudPuffTransforms.length = 0;
    // Persistent spawn landmarks use the same high-altitude layer as streamed clouds.
    for (const seed of cloudBaseSeeds) appendCloudSeed([seed[0], seed[1] + 70, seed[2], seed[3], seed[4]]);
    // The visible set streams around the player, but every generated cloud has an absolute,
    // deterministic world-grid position. Moving the player never translates existing clouds.
    for (let gx = centerCellX - CLOUD_CELL_RADIUS; gx <= centerCellX + CLOUD_CELL_RADIUS; gx++) {
      for (let gz = centerCellZ - CLOUD_CELL_RADIUS; gz <= centerCellZ + CLOUD_CELL_RADIUS; gz++) {
        if (cloudGridHash(gx, gz, 0) < 0.27) continue; // ~73% cell coverage instead of ~58%.
        const scaleRand = cloudGridHash(gx, gz, 1);
        const x = gx * CLOUD_CELL_SIZE + (cloudGridHash(gx, gz, 2) - 0.5) * 32;
        const z = gz * CLOUD_CELL_SIZE + (cloudGridHash(gx, gz, 3) - 0.5) * 32;
        const y = 98 + cloudGridHash(gx, gz, 4) * 24; // Cloud deck at Y=98..122, well above terrain.
        const scale = 0.72 + scaleRand * 1.1;
        const shape = Math.min(7, Math.floor(cloudGridHash(gx, gz, 5) * 8));
        appendCloudSeed([x, y, z, scale, shape]);
      }
    }
    if (cloudPuffTransforms.length > MAX_CLOUD_PUFFS) cloudPuffTransforms.length = MAX_CLOUD_PUFFS;
    updateCloudInstances();
    publishCloudsToVoxolith();
  }
  rebuildCloudField(0, 0);
  cloudInstances = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, MAX_CLOUD_PUFFS);
  cloudInstances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloudInstances.castShadow = false;
  cloudInstances.receiveShadow = false;
  cloudInstances.frustumCulled = false;
  // Solid terrain meshes have renderOrder 0 and write depth first; clouds are drawn afterward
  // but still depth-tested, so blocks and mountains correctly hide distant cloud puffs.
  cloudInstances.renderOrder = 10;
  cloudRoot.add(cloudInstances);
  updateCloudInstances();
  publishCloudsToVoxolith();
  scene.add(cloudRoot);
  updateCloudInstances();
  publishCloudsToVoxolith();

  // Ray-marched volumetric cloud layer. The ray intersects a finite cloud slab and integrates
  // procedural density, absorption and sun scattering; Low/Medium/High keep the batched puffs.
  const volumeCloudUniforms = {
    uCameraPosition: new THREE.Uniform(new THREE.Vector3()),
    uSunDirection: new THREE.Uniform(new THREE.Vector3(0.2, 0.7, 0.3)),
    uSunColor: new THREE.Uniform(new THREE.Color(0xffe0ad)),
    uCloudTint: new THREE.Uniform(new THREE.Color(0xf3f6fb)),
    uTime: new THREE.Uniform(0),
    uWind: new THREE.Uniform(new THREE.Vector2()),
    uCloudBase: new THREE.Uniform(98),
    uCloudThickness: new THREE.Uniform(28),
    uCoverage: new THREE.Uniform(0.56),
    uSteps: new THREE.Uniform(12),
    uDensity: new THREE.Uniform(0.92),
    uMaxDistance: new THREE.Uniform(176),
    uAmbient: new THREE.Uniform(0.23),
    uSunIntensity: new THREE.Uniform(0.6),
  };
  const volumeCloudMaterial = new THREE.ShaderMaterial({
    uniforms: volumeCloudUniforms,
    vertexShader: `
      varying vec3 vVolumeRay;
      void main() {
        vVolumeRay = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCameraPosition;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uCloudTint;
      uniform float uTime;
      uniform vec2 uWind;
      uniform float uCloudBase;
      uniform float uCloudThickness;
      uniform float uCoverage;
      uniform float uSteps;
      uniform float uDensity;
      uniform float uMaxDistance;
      uniform float uAmbient;
      uniform float uSunIntensity;
      varying vec3 vVolumeRay;
      float hashCloud(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noiseCloud(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hashCloud(cell);
        float b = hashCloud(cell + vec2(1.0, 0.0));
        float c = hashCloud(cell + vec2(0.0, 1.0));
        float d = hashCloud(cell + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float cloudFbm(vec2 p) {
        float n = noiseCloud(p) * 0.56;
        n += noiseCloud(p * 2.02 + vec2(19.3, 7.7)) * 0.29;
        n += noiseCloud(p * 4.08 + vec2(4.1, 31.2)) * 0.15;
        return n;
      }
      void main() {
        vec3 ray = normalize(vVolumeRay);
        if (abs(ray.y) < 0.018) discard;
        float a = (uCloudBase - uCameraPosition.y) / ray.y;
        float b = (uCloudBase + uCloudThickness - uCameraPosition.y) / ray.y;
        float enterDistance = max(0.0, min(a, b));
        float exitDistance = min(uMaxDistance, max(a, b));
        if (exitDistance <= enterDistance) discard;
        float stepLength = (exitDistance - enterDistance) / max(uSteps, 1.0);
        vec3 accumulated = vec3(0.0);
        float transmittance = 1.0;
        vec3 sunDir = normalize(uSunDirection);
        for (int i = 0; i < 24; i++) {
          if (float(i) >= uSteps || transmittance < 0.025) break;
          float distanceAlongRay = enterDistance + (float(i) + 0.5) * stepLength;
          vec3 point = uCameraPosition + ray * distanceAlongRay;
          float height01 = (point.y - uCloudBase) / max(uCloudThickness, 0.001);
          float verticalShape = smoothstep(0.015, 0.22, height01) * (1.0 - smoothstep(0.69, 0.99, height01));
          vec2 cloudUv = point.xz * 0.0088 + uWind;
          float largeShape = cloudFbm(cloudUv);
          float detail = noiseCloud(point.xz * 0.035 + uWind * 2.2);
          float threshold = 0.62 - uCoverage * 0.28;
          float density = smoothstep(threshold, threshold + 0.18, largeShape + (detail - 0.5) * 0.20) * verticalShape * uDensity;
          if (density > 0.006) {
            // Forward scattering and a short offset density sample approximate light absorption
            // inside the volume at a fraction of the cost of secondary full ray marches.
            float shadowNoise = noiseCloud(point.xz * 0.010 + uWind + sunDir.xz * 0.17);
            float selfShadow = mix(0.52, 1.0, smoothstep(0.18, 0.78, shadowNoise));
            float phase = 0.42 + 0.58 * pow(max(dot(-ray, sunDir), 0.0), 2.2);
            vec3 litCloud = uCloudTint * (uAmbient + uSunIntensity * selfShadow * (0.56 + phase * 0.38));
            litCloud += uSunColor * (uSunIntensity * phase * 0.13 * selfShadow);
            float sampleAlpha = 1.0 - exp(-density * stepLength * 0.038);
            accumulated += transmittance * sampleAlpha * litCloud;
            transmittance *= (1.0 - sampleAlpha);
          }
        }
        float alpha = 1.0 - transmittance;
        if (alpha < 0.025) discard;
        gl_FragColor = vec4(accumulated / max(alpha, 0.001), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
  });
  const volumetricCloudDome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28), volumeCloudMaterial);
  volumetricCloudDome.name = 'Moddcraft Ray-Marched Volumetric Clouds';
  volumetricCloudDome.frustumCulled = false;
  volumetricCloudDome.renderOrder = -999;
  volumetricCloudDome.visible = false;
  scene.add(volumetricCloudDome);

  const blockAtlasCanvas = createBlockAtlasCanvas();
  const flatBlockAtlasCanvas = createFlatColorCanvas(blockAtlasCanvas, 8, 22);
  setVoxolithTextureAtlas(blockAtlasCanvas);
  const blockAtlasTexture = new THREE.CanvasTexture(blockAtlasCanvas);
  const flatBlockAtlasTexture = new THREE.CanvasTexture(flatBlockAtlasCanvas);
  const pbrAtlasCanvases = createBlockPbrAtlases(blockAtlasCanvas, ATLAS_COLUMNS, ATLAS_ROWS);
  const blockNormalTexture = createPbrCanvasTexture(pbrAtlasCanvases.normal, 'Moddcraft block normal atlas');
  const blockRoughnessTexture = createPbrCanvasTexture(pbrAtlasCanvases.roughness, 'Moddcraft block roughness atlas');
  const blockMetalnessTexture = createPbrCanvasTexture(pbrAtlasCanvases.metalness, 'Moddcraft block metalness atlas');
  blockAtlasTexture.colorSpace = THREE.SRGBColorSpace;
  blockAtlasTexture.magFilter = THREE.NearestFilter;
  blockAtlasTexture.minFilter = THREE.NearestFilter;
  blockAtlasTexture.wrapS = THREE.ClampToEdgeWrapping;
  blockAtlasTexture.wrapT = THREE.ClampToEdgeWrapping;
  blockAtlasTexture.generateMipmaps = false;
  blockAtlasTexture.needsUpdate = true;
  flatBlockAtlasTexture.colorSpace = THREE.SRGBColorSpace;
  flatBlockAtlasTexture.magFilter = THREE.NearestFilter;
  flatBlockAtlasTexture.minFilter = THREE.NearestFilter;
  flatBlockAtlasTexture.wrapS = THREE.ClampToEdgeWrapping;
  flatBlockAtlasTexture.wrapT = THREE.ClampToEdgeWrapping;
  flatBlockAtlasTexture.generateMipmaps = false;
  flatBlockAtlasTexture.needsUpdate = true;
  const dropTextures = new Map<number, THREE.CanvasTexture>();
  const flatDropTextures = new Map<number, THREE.CanvasTexture>();
  const blockMaterial = new THREE.MeshStandardMaterial({ map: blockAtlasTexture, normalMap: blockNormalTexture, roughnessMap: blockRoughnessTexture, metalnessMap: blockMetalnessTexture, vertexColors: true, alphaTest: 0.12, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.02 });
  blockMaterial.normalScale.set(0.12, 0.12);
  blockMaterial.envMapIntensity = 0.9;
  // Keep the rich PBR block shader and add a tiny vertex-only breeze to foliage atlas tiles.
  // The shader modifies only leaf/flower/grass tiles, leaving stone, wood and terrain rigid.
  // This remains part of the existing shared material pipeline; PBR normal/roughness maps,
  // atlas color and per-vertex lighting are preserved.
  const foliageWindUniform = new THREE.Uniform(0);
  blockMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uModdcraftFoliageWind = foliageWindUniform;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uModdcraftFoliageWind;'
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        float foliageAtlasCol = floor(uv.x * 8.0);
        float foliageAtlasRow = floor((1.0 - uv.y) * 25.0);
        float foliageAtlasTile = foliageAtlasRow * 8.0 + foliageAtlasCol;
        float foliageMask = 0.0;
        if (abs(foliageAtlasTile - 5.0) < 0.5 || abs(foliageAtlasTile - 19.0) < 0.5 ||
            abs(foliageAtlasTile - 20.0) < 0.5 || abs(foliageAtlasTile - 29.0) < 0.5 ||
            abs(foliageAtlasTile - 30.0) < 0.5 || abs(foliageAtlasTile - 60.0) < 0.5 ||
            abs(foliageAtlasTile - 69.0) < 0.5 || abs(foliageAtlasTile - 71.0) < 0.5 ||
            abs(foliageAtlasTile - 81.0) < 0.5 || abs(foliageAtlasTile - 85.0) < 0.5 ||
            abs(foliageAtlasTile - 91.0) < 0.5 || abs(foliageAtlasTile - 93.0) < 0.5 ||
            abs(foliageAtlasTile - 95.0) < 0.5 || abs(foliageAtlasTile - 150.0) < 0.5 ||
            abs(foliageAtlasTile - 151.0) < 0.5 || abs(foliageAtlasTile - 162.0) < 0.5 ||
            abs(foliageAtlasTile - 163.0) < 0.5 || abs(foliageAtlasTile - 164.0) < 0.5 ||
            abs(foliageAtlasTile - 165.0) < 0.5 || abs(foliageAtlasTile - 183.0) < 0.5) foliageMask = 1.0;
        float foliageWave = uModdcraftFoliageWind + position.x * 0.19 + position.z * 0.17;
        transformed.x += sin(foliageWave) * 0.028 * foliageMask;
        transformed.z += cos(foliageWave * 0.87) * 0.021 * foliageMask;`
    );
  };
  blockMaterial.customProgramCacheKey = () => 'moddcraft-pbr-foliage-wind-v2-atlas25';
  let currentSurfaceWetness = false;
  function updateWeatherSurfaceResponse(wet: boolean): void {
    if (currentSurfaceWetness === wet) return;
    currentSurfaceWetness = wet;
    blockMaterial.roughness = manualTexturesEnabled ? (wet ? 0.76 : 1.0) : 0.9;
  }
  // Held objects reuse the same actual 3D models as world drops (cubes, tools,
  // plants and faceted item meshes), rather than flattening non-block items into icon planes.
  // These are created lazily when a hotbar slot changes, then disposed on replacement.
  function makeHeldObject(itemId: number): THREE.Group {
    const object = makeDropObject(itemId);
    object.userData.itemId = itemId;
    return object;
  }
  function removeHeldObject(rootGroup: THREE.Group, object: THREE.Group | null): void {
    if (!object) return;
    rootGroup.remove(object);
    disposeDropObject(object);
  }
  function clearHeldObjects(rootGroup: THREE.Group): void {
    for (const child of [...rootGroup.children]) {
      rootGroup.remove(child);
      if (child instanceof THREE.Group) disposeDropObject(child);
      else if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose()); else material.dispose();
      }
    }
  }
  function syncLocalHeldItem(itemId: number): void {
    if (itemId <= 0) {
      clearHeldObjects(heldItemRoot);
      heldItemRoot.visible = false;
      return;
    }
    const current = heldItemRoot.children.find((child) => child instanceof THREE.Group && child.userData.itemId === itemId) as THREE.Group | undefined;
    if (current) { heldItemRoot.visible = true; return; }
    clearHeldObjects(heldItemRoot);
    const object = makeHeldObject(itemId);
    // First-person held items are slightly larger and tipped toward the camera so their 3D
    // silhouette is clearly visible next to the hand, including non-placeable tools and food.
    object.scale.setScalar(1.12);
    heldItemRoot.add(object);
    heldItemRoot.visible = true;
  }
  function syncAvatarHeldItem(avatar: Avatar, itemId: number): void {
    if (avatar.heldItemId === itemId && avatar.heldObject) {
      avatar.heldObject.visible = itemId > 0;
      avatar.heldRoot.visible = itemId > 0;
      return;
    }
    removeHeldObject(avatar.heldRoot, avatar.heldObject);
    avatar.heldObject = null;
    avatar.heldItemId = itemId;
    if (itemId <= 0) { avatar.heldRoot.visible = false; return; }
    avatar.heldObject = makeHeldObject(itemId);
    avatar.heldObject.scale.setScalar(0.78);
    avatar.heldRoot.add(avatar.heldObject);
    avatar.heldRoot.visible = true;
  }
  const waterTexture = createWaterTexture();
  const waterNormalTexture = createWaterNormalTexture();
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    map: waterTexture, normalMap: waterNormalTexture, vertexColors: true, transparent: true,
    opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, roughness: 0.095, metalness: 0.0,
    clearcoat: 0.9, clearcoatRoughness: 0.022, ior: 1.333, reflectivity: 0.92, envMapIntensity: 1.08,
  });
  // Water needs low roughness and restrained normal distortion to keep reflected silhouettes crisp.
  waterMaterial.normalScale.set(0.24, 0.24);
  let waterReflectionTarget: THREE.WebGLCubeRenderTarget | null = null;
  let waterReflectionCamera: THREE.CubeCamera | null = null;
  const lastWaterReflectionPosition = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  let lastWaterReflectionUpdate = 0;
  let lastReflectionTargetSize = 0;
  const crackTexture = createCrackTexture();
  setVoxolithMiningTexture(crackTexture.image as CanvasImageSource);
  const crackMaterial = new THREE.MeshBasicMaterial({ map: crackTexture, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
  const crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.012, 1.012, 1.012), crackMaterial);
  crackMesh.visible = false; crackMesh.frustumCulled = false; crackMesh.renderOrder = 2; scene.add(crackMesh);
  // One Points draw call renders textured water drops around the camera instead of line streaks.
  // One draw call, but a dense 360-degree rain volume around the camera: near droplets and a wide outer ring.
  const RAIN_COUNT = window.matchMedia?.('(pointer: coarse)').matches ? 960 : 2200;
  const rainPositions = new Float32Array(RAIN_COUNT * 3);
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainDropletTexture = createRainDropletTexture();
  const rainMaterial = new THREE.PointsMaterial({ map: rainDropletTexture, color: 0xd9efff, size: 0.26, sizeAttenuation: true, transparent: true, opacity: 0.56, alphaTest: 0.04, depthWrite: false });
  const rainDrops = new THREE.Points(rainGeometry, rainMaterial);
  rainDrops.frustumCulled = false; rainDrops.visible = false; rainDrops.renderOrder = 5; scene.add(rainDrops);
  // Low-cost snow volume (single draw call) that follows the camera and is enabled in cold biomes.
  const SNOW_COUNT = window.matchMedia?.('(pointer: coarse)').matches ? 420 : 1050;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowflakeTexture = createSnowflakeTexture();
  const snowMaterial = new THREE.PointsMaterial({ map: snowflakeTexture, color: 0xeaf7ff, size: 0.19, sizeAttenuation: true, transparent: true, opacity: 0.82, alphaTest: 0.04, depthWrite: false });
  const snowFlakes = new THREE.Points(snowGeometry, snowMaterial);
  snowFlakes.frustumCulled = false; snowFlakes.visible = false; snowFlakes.renderOrder = 5; scene.add(snowFlakes);
  const snowOffsetX = new Float32Array(SNOW_COUNT), snowOffsetZ = new Float32Array(SNOW_COUNT);
  const snowSpeed = new Float32Array(SNOW_COUNT), snowPhase = new Float32Array(SNOW_COUNT);
  let snowOffsetSeed = Number.NaN;
  let snowClock = 0;
  function prepareSnowOffsets(worldSeed: number): void {
    const seed = worldSeed >>> 0;
    if (snowOffsetSeed === seed) return;
    const seedPhase = (seed % 65521) * 0.00017;
    const goldenAngle = 2.399963229728653;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const radius = Math.sqrt((i + 0.5) / SNOW_COUNT) * 18;
      const angle = i * goldenAngle + seedPhase * 6.283185307179586;
      snowOffsetX[i] = Math.cos(angle) * radius;
      snowOffsetZ[i] = Math.sin(angle) * radius;
      snowSpeed[i] = 0.75 + ((Math.imul(i + 1, 2654435761) >>> 0) % 1000) / 1800;
      snowPhase[i] = ((Math.imul(i + 7, 2246822519) >>> 0) % 10000) / 10000 * 16;
    }
    snowOffsetSeed = seed;
  }
  function updateSnowParticles(dt: number, worldSeed: number): void {
    prepareSnowOffsets(worldSeed); snowClock += dt;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const offset = i * 3;
      const fall = (snowClock * snowSpeed[i] + snowPhase[i]) % 16;
      snowPositions[offset] = camera.position.x + snowOffsetX[i] + Math.sin(snowClock * 0.38 + snowPhase[i]) * 0.42;
      snowPositions[offset + 1] = camera.position.y + 12 - fall;
      snowPositions[offset + 2] = camera.position.z + snowOffsetZ[i] + Math.cos(snowClock * 0.31 + snowPhase[i]) * 0.42;
    }
    (snowGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
  const rainCycleIndex = new Int32Array(RAIN_COUNT); rainCycleIndex.fill(-1);
  const rainImpact = new Uint8Array(RAIN_COUNT);
  const rainLastY = new Float32Array(RAIN_COUNT); rainLastY.fill(Number.NaN);
  const rainOffsetX = new Float32Array(RAIN_COUNT);
  const rainOffsetZ = new Float32Array(RAIN_COUNT);
  let rainOffsetSeed = Number.NaN;
  let rainClock = 0;
  let rainCollisionFrame = 0;
  function prepareRainOffsets(worldSeed: number): number {
    const seed = worldSeed >>> 0;
    const seedPhase = (seed % 10007) * 0.00017;
    if (rainOffsetSeed === seed) return seedPhase;
    const goldenAngle = 2.399963229728653;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const turn = ((i * 0.7548776662466927 + seedPhase) % 1 + 1) % 1;
      const radius = 1.5 + Math.sqrt(turn) * 28;
      const angle = i * goldenAngle + seedPhase * 6.283185307179586;
      rainOffsetX[i] = Math.cos(angle) * radius;
      rainOffsetZ[i] = Math.sin(angle) * radius;
    }
    rainOffsetSeed = seed;
    rainCycleIndex.fill(-1);
    rainImpact.fill(0);
    rainLastY.fill(Number.NaN);
    return seedPhase;
  }

  type WaterSplashParticle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number };
  const MAX_RAIN_SPLASH_PARTICLES = 384;
  const rainSplashParticles: WaterSplashParticle[] = [];
  const rainSplashPositions = new Float32Array(MAX_RAIN_SPLASH_PARTICLES * 3);
  const rainSplashColors = new Float32Array(MAX_RAIN_SPLASH_PARTICLES * 3);
  const rainSplashGeometry = new THREE.BufferGeometry();
  rainSplashGeometry.setAttribute('position', new THREE.BufferAttribute(rainSplashPositions, 3));
  rainSplashGeometry.setAttribute('color', new THREE.BufferAttribute(rainSplashColors, 3));
  rainSplashGeometry.setDrawRange(0, 0);
  const rainSplashMaterial = new THREE.PointsMaterial({ color: 0xb8e9ff, size: 0.11, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
  const rainSplashPoints = new THREE.Points(rainSplashGeometry, rainSplashMaterial);
  rainSplashPoints.frustumCulled = false; rainSplashPoints.renderOrder = 6; scene.add(rainSplashPoints);

  function spawnRainSplash(x: number, y: number, z: number, seed: number): void {
    let s = (Math.imul(seed + 1, 0x45d9f3b) ^ 0x165667b1) >>> 0;
    const random = () => { s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 4; i++) {
      if (rainSplashParticles.length >= MAX_RAIN_SPLASH_PARTICLES) rainSplashParticles.shift();
      const angle = random() * Math.PI * 2;
      const speed = 0.3 + random() * 0.85;
      const life = 0.16 + random() * 0.13;
      rainSplashParticles.push({ x: x + (random() - 0.5) * 0.12, y, z: z + (random() - 0.5) * 0.12,
        vx: Math.cos(angle) * speed, vy: 0.25 + random() * 0.9, vz: Math.sin(angle) * speed, life, maxLife: life });
    }
  }

  function updateRainSplashParticles(dt: number): void {
    let count = 0;
    for (let i = rainSplashParticles.length - 1; i >= 0; i--) {
      const particle = rainSplashParticles[i]; particle.life -= dt;
      if (particle.life <= 0) { rainSplashParticles.splice(i, 1); continue; }
      particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.z += particle.vz * dt;
      particle.vy -= 4.5 * dt;
    }
    for (const particle of rainSplashParticles) {
      if (count >= MAX_RAIN_SPLASH_PARTICLES) break;
      const offset = count * 3; const fade = Math.max(0, particle.life / particle.maxLife);
      rainSplashPositions[offset] = particle.x; rainSplashPositions[offset + 1] = particle.y; rainSplashPositions[offset + 2] = particle.z;
      rainSplashColors[offset] = 0.58 * fade; rainSplashColors[offset + 1] = 0.86 * fade; rainSplashColors[offset + 2] = fade;
      count++;
    }
    rainSplashGeometry.setDrawRange(0, count);
    (rainSplashGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (rainSplashGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  // Replicated block-break particles are rendered in one Points draw call. Only events in
  // the simulation snapshot produce particles, so all clients see the same block break.
  type BreakParticle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number; r: number; g: number; b: number };
  const MAX_BREAK_PARTICLES = 768;
  const breakParticles: BreakParticle[] = [];
  const breakPositions = new Float32Array(MAX_BREAK_PARTICLES * 3);
  const breakColors = new Float32Array(MAX_BREAK_PARTICLES * 3);
  const breakGeometry = new THREE.BufferGeometry();
  breakGeometry.setAttribute('position', new THREE.BufferAttribute(breakPositions, 3));
  breakGeometry.setAttribute('color', new THREE.BufferAttribute(breakColors, 3));
  breakGeometry.setDrawRange(0, 0);
  const breakMaterial = new THREE.PointsMaterial({ size: 0.115, vertexColors: true, transparent: true, opacity: 0.94, depthWrite: false, sizeAttenuation: true });
  const breakPoints = new THREE.Points(breakGeometry, breakMaterial);
  breakPoints.frustumCulled = false; breakPoints.renderOrder = 6; scene.add(breakPoints);
  const seenBreakEvents = new Map<string, number>();
  let lastBreakEventTime = -1;

  function addBlockBreakParticles(event: BreakEventView): void {
    const base = BLOCK_COLORS[event.block] || [0.62, 0.62, 0.62];
    for (let i = 0; i < 18; i++) {
      // Cheap deterministic scatter prevents render-frame randomness from influencing simulation.
      let h = (Math.imul(event.id + 17, 0x45d9f3b) ^ Math.imul(i + event.block * 13, 0x27d4eb2d)) >>> 0;
      h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
      const r1 = (h & 0xffff) / 65535;
      h = Math.imul(h ^ 0x9e3779b9, 0x45d9f3b) >>> 0;
      const r2 = (h & 0xffff) / 65535;
      h = Math.imul(h ^ 0x85ebca6b, 0xc2b2ae35) >>> 0;
      const r3 = (h & 0xffff) / 65535;
      if (breakParticles.length >= MAX_BREAK_PARTICLES) breakParticles.shift();
      const shade = 0.78 + r3 * 0.34;
      breakParticles.push({
        x: event.x + 0.18 + r1 * 0.64, y: event.y + 0.18 + r2 * 0.64, z: event.z + 0.18 + r3 * 0.64,
        vx: (r1 - 0.5) * 3.2, vy: 1.1 + r2 * 3.0, vz: (r3 - 0.5) * 3.2,
        life: 0.42 + r1 * 0.28, maxLife: 0.70, r: Math.min(1, base[0] * shade), g: Math.min(1, base[1] * shade), b: Math.min(1, base[2] * shade),
      });
    }
  }

  function updateBlockBreakParticles(state: RenderState, dt: number): void {
    for (const event of state.breakEvents || []) {
      if (state.time - event.time > 12) continue;
      const key = `${event.id}:${event.time}:${event.x},${event.y},${event.z}`;
      if (seenBreakEvents.has(key)) continue;
      seenBreakEvents.set(key, event.time);
      addBlockBreakParticles(event);
    }
    if (state.time !== lastBreakEventTime) {
      lastBreakEventTime = state.time;
      for (const [key, eventTime] of seenBreakEvents) {
        if (state.time - eventTime > 24) seenBreakEvents.delete(key);
      }
    }
    let count = 0;
    for (let i = breakParticles.length - 1; i >= 0; i--) {
      const particle = breakParticles[i];
      particle.life -= dt;
      if (particle.life <= 0) { breakParticles.splice(i, 1); continue; }
      particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.z += particle.vz * dt;
      particle.vy -= 8.5 * dt;
    }
    for (const particle of breakParticles) {
      if (count >= MAX_BREAK_PARTICLES) break;
      const offset = count * 3;
      const fade = Math.min(1, particle.life / Math.max(0.01, particle.maxLife * 0.38));
      breakPositions[offset] = particle.x; breakPositions[offset + 1] = particle.y; breakPositions[offset + 2] = particle.z;
      breakColors[offset] = particle.r * fade; breakColors[offset + 1] = particle.g * fade; breakColors[offset + 2] = particle.b * fade;
      count++;
    }
    breakGeometry.setDrawRange(0, count);
    (breakGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (breakGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  // Death is a client-only visual sequence. The authoritative simulation still marks the
  // player dead immediately; each client animates the last replicated pose for a short time.
  type DeathParticle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number };
  const MAX_DEATH_PARTICLES = 384;
  const deathParticles: DeathParticle[] = [];
  const deathPositions = new Float32Array(MAX_DEATH_PARTICLES * 3);
  const deathColors = new Float32Array(MAX_DEATH_PARTICLES * 3);
  const deathGeometry = new THREE.BufferGeometry();
  deathGeometry.setAttribute('position', new THREE.BufferAttribute(deathPositions, 3));
  deathGeometry.setAttribute('color', new THREE.BufferAttribute(deathColors, 3));
  deathGeometry.setDrawRange(0, 0);
  const deathMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, vertexColors: true, transparent: true, opacity: 0.98, depthWrite: false, sizeAttenuation: true });
  const deathPoints = new THREE.Points(deathGeometry, deathMaterial);
  deathPoints.frustumCulled = false; deathPoints.renderOrder = 7; scene.add(deathPoints);

  function spawnDeathParticles(playerId: string, position: THREE.Vector3): void {
    let seed = 0x6d2b79f5;
    for (let i = 0; i < playerId.length; i++) seed = (Math.imul(seed ^ playerId.charCodeAt(i), 0x45d9f3b) + i) | 0;
    const random = () => {
      seed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      seed ^= seed + Math.imul(seed ^ (seed >>> 7), 61 | seed);
      return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
    };
    // White pixel-like motes appear only after the red body has disappeared.
    for (let i = 0; i < 30; i++) {
      if (deathParticles.length >= MAX_DEATH_PARTICLES) deathParticles.shift();
      const angle = random() * Math.PI * 2;
      const spread = 0.35 + random() * 0.65;
      const life = 0.48 + random() * 0.32;
      deathParticles.push({
        x: position.x + (random() - 0.5) * 0.34,
        y: position.y + (random() - 0.5) * 0.28,
        z: position.z + (random() - 0.5) * 0.34,
        vx: Math.cos(angle) * spread,
        vy: 0.55 + random() * 1.85,
        vz: Math.sin(angle) * spread,
        life, maxLife: life,
      });
    }
  }

  function updateDeathParticles(dt: number): void {
    let count = 0;
    for (let i = deathParticles.length - 1; i >= 0; i--) {
      const particle = deathParticles[i];
      particle.life -= dt;
      if (particle.life <= 0) { deathParticles.splice(i, 1); continue; }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      particle.vy -= 2.8 * dt;
    }
    for (const particle of deathParticles) {
      if (count >= MAX_DEATH_PARTICLES) break;
      const offset = count * 3;
      const fade = Math.max(0, Math.min(1, particle.life / particle.maxLife));
      deathPositions[offset] = particle.x;
      deathPositions[offset + 1] = particle.y;
      deathPositions[offset + 2] = particle.z;
      // White RGB remains neutral; fading is encoded through vertex color intensity.
      deathColors[offset] = fade;
      deathColors[offset + 1] = fade;
      deathColors[offset + 2] = fade;
      count++;
    }
    deathGeometry.setDrawRange(0, count);
    (deathGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (deathGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  type CriticalParticle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number; r: number; g: number; b: number };
  const MAX_CRITICAL_PARTICLES = 384;
  const criticalParticles: CriticalParticle[] = [];
  const criticalPositions = new Float32Array(MAX_CRITICAL_PARTICLES * 3);
  const criticalColors = new Float32Array(MAX_CRITICAL_PARTICLES * 3);
  const criticalGeometry = new THREE.BufferGeometry();
  criticalGeometry.setAttribute('position', new THREE.BufferAttribute(criticalPositions, 3));
  criticalGeometry.setAttribute('color', new THREE.BufferAttribute(criticalColors, 3));
  criticalGeometry.setDrawRange(0, 0);
  const criticalMaterial = new THREE.PointsMaterial({ size: 0.19, vertexColors: true, transparent: true, opacity: 0.98, depthWrite: false, sizeAttenuation: true });
  const criticalPoints = new THREE.Points(criticalGeometry, criticalMaterial);
  criticalPoints.frustumCulled = false; criticalPoints.renderOrder = 8; scene.add(criticalPoints);
  const seenCriticalEvents = new Map<number, number>();

  function spawnCriticalParticles(event: CriticalHitView): void {
    let seed = (Math.imul(event.eventId + 13, 0x45d9f3b) ^ 0x27d4eb2d) >>> 0;
    const random = () => { seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 15; i++) {
      if (criticalParticles.length >= MAX_CRITICAL_PARTICLES) criticalParticles.shift();
      const angle = random() * Math.PI * 2; const speed = 0.7 + random() * 2.0; const life = 0.22 + random() * 0.22;
      const hot = random();
      criticalParticles.push({ x: event.x + (random() - 0.5) * 0.2, y: event.y + (random() - 0.5) * 0.18, z: event.z + (random() - 0.5) * 0.2,
        vx: Math.cos(angle) * speed, vy: 1.0 + random() * 2.8, vz: Math.sin(angle) * speed, life, maxLife: life,
        r: 1, g: 0.45 + hot * 0.48, b: 0.05 + hot * 0.10 });
    }
  }

  function updateCriticalHitParticles(state: RenderState, dt: number): void {
    for (const event of state.criticalHitEvents || []) {
      if (state.time - event.time > 36 || seenCriticalEvents.has(event.eventId)) continue;
      seenCriticalEvents.set(event.eventId, event.time);
      spawnCriticalParticles(event);
    }
    for (const [id, tick] of seenCriticalEvents) if (state.time - tick > 50) seenCriticalEvents.delete(id);
    let count = 0;
    for (let i = criticalParticles.length - 1; i >= 0; i--) {
      const particle = criticalParticles[i]; particle.life -= dt;
      if (particle.life <= 0) { criticalParticles.splice(i, 1); continue; }
      particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.z += particle.vz * dt; particle.vy -= 5.8 * dt;
    }
    for (const particle of criticalParticles) {
      if (count >= MAX_CRITICAL_PARTICLES) break;
      const offset = count * 3; const fade = Math.max(0, particle.life / particle.maxLife);
      criticalPositions[offset] = particle.x; criticalPositions[offset + 1] = particle.y; criticalPositions[offset + 2] = particle.z;
      criticalColors[offset] = particle.r * fade; criticalColors[offset + 1] = particle.g * fade; criticalColors[offset + 2] = particle.b * fade; count++;
    }
    criticalGeometry.setDrawRange(0, count);
    (criticalGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (criticalGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  function beginAvatarDeath(avatar: Avatar, player: PlayerView, playerId: string, now: number): void {
    avatar.deathStartedAt = now;
    avatar.deathSequenceActive = true;
    avatar.deathEffectSpawned = false;
    avatar.deathWasDead = true;
    avatar.deathOrigin.set(player.x, player.y, player.z);
    avatar.deathYaw = player.yaw || 0;
    let hash = 0;
    for (let i = 0; i < playerId.length; i++) hash = (Math.imul(hash, 31) + playerId.charCodeAt(i)) | 0;
    avatar.deathDirection = (hash & 1) === 0 ? -1 : 1;
    avatar.root.position.copy(avatar.deathOrigin);
    avatar.root.rotation.set(0, -avatar.deathYaw, 0);
    avatar.root.scale.set(1, 1, 1);
  }

  // Returns true while the death pose owns the avatar transform for this frame.
  function updateAvatarDeath(avatar: Avatar, player: PlayerView, playerId: string, now: number): boolean {
    const dead = !!player.dead;
    if (dead && (!avatar.deathWasDead || avatar.deathStartedAt < 0)) beginAvatarDeath(avatar, player, playerId, now);
    if (dead) avatar.deathWasDead = true;
    else if (avatar.deathWasDead) avatar.deathWasDead = false;

    if (!avatar.deathSequenceActive) {
      if (dead) { avatar.root.visible = false; return true; }
      return false;
    }

    const elapsed = Math.max(0, now - avatar.deathStartedAt);
    const fallDuration = 540;
    const fadeStart = 540;
    const disappearAt = 1010;
    const sequenceEnd = 1370;
    const origin = avatar.deathOrigin;
    if (elapsed < fallDuration) {
      const t = Math.max(0, Math.min(1, elapsed / fallDuration));
      const eased = t * t * (3 - 2 * t);
      avatar.root.visible = true;
      avatar.root.position.set(origin.x, origin.y + Math.sin(t * Math.PI) * 0.13, origin.z);
      avatar.root.rotation.set(0.10 * eased, -avatar.deathYaw, avatar.deathDirection * 1.43 * eased);
      avatar.root.scale.set(1, 1 - 0.05 * eased, 1);
      for (const material of avatar.materials) (material as THREE.MeshStandardMaterial).color.setHex(0xb9282e);
      return true;
    }
    if (elapsed < disappearAt) {
      const t = Math.max(0, Math.min(1, (elapsed - fadeStart) / (disappearAt - fadeStart)));
      const remain = Math.max(0.015, 1 - t);
      avatar.root.visible = true;
      avatar.root.position.set(origin.x, origin.y - t * 0.20, origin.z);
      avatar.root.rotation.set(0.10, -avatar.deathYaw, avatar.deathDirection * 1.43);
      avatar.root.scale.set(remain * 0.98, remain, remain * 0.98);
      for (const material of avatar.materials) (material as THREE.MeshStandardMaterial).color.setHex(0xb9282e);
      return true;
    }

    avatar.root.visible = false;
    if (!avatar.deathEffectSpawned) {
      spawnDeathParticles(playerId, new THREE.Vector3(origin.x, origin.y + 0.82, origin.z));
      avatar.deathEffectSpawned = true;
    }
    // If the player already respawned, keep the old death animation anchored at the old
    // position until the particles have spawned, then allow the avatar to appear at spawn.
    if (!dead && elapsed >= sequenceEnd) {
      avatar.deathSequenceActive = false;
      avatar.deathStartedAt = -1;
      avatar.root.scale.set(1, 1, 1);
      avatar.root.rotation.set(0, 0, 0);
      return false;
    }
    return true;
  }

  const chunks = new Map<string, ChunkCache>();
  function syncWaterReflectionMaterial(): void {
    const dynamicProbeAllowed = manualReflectionsEnabled && activeQualityTier >= 3 && rendererMode === 'threejs';
    const nextEnvMap = dynamicProbeAllowed && waterReflectionTarget ? waterReflectionTarget.texture : null;
    let changed = false;
    if (waterMaterial.envMap !== nextEnvMap) { waterMaterial.envMap = nextEnvMap; changed = true; }
    const nextMetalness = 0.0;
    if (Math.abs(waterMaterial.metalness - nextMetalness) > 0.0001) { waterMaterial.metalness = nextMetalness; changed = true; }
    const nextEnvIntensity = manualReflectionsEnabled ? (activeQualityTier >= 4 ? 1.18 : activeQualityTier >= 3 ? 1.02 : 1.08) : 0.18;
    if (Math.abs(waterMaterial.envMapIntensity - nextEnvIntensity) > 0.001) { waterMaterial.envMapIntensity = nextEnvIntensity; changed = true; }
    if (changed) waterMaterial.needsUpdate = true;
  }
  function releaseWaterReflectionProbe(): void {
    if (waterReflectionCamera) scene.remove(waterReflectionCamera);
    waterReflectionCamera = null;
    waterReflectionTarget?.dispose();
    waterReflectionTarget = null;
    lastReflectionTargetSize = 0;
    lastWaterReflectionUpdate = 0;
    if (waterMaterial.envMap) { waterMaterial.envMap = null; waterMaterial.needsUpdate = true; }
  }
  function ensureWaterReflectionProbe(): void {
    if (!manualReflectionsEnabled || activeQualityTier < 3 || rendererMode !== 'threejs') return;
    const size = activeQualityTier >= 4 ? 1024 : 512;
    if (waterReflectionTarget && waterReflectionCamera && lastReflectionTargetSize === size) return;
    if (waterReflectionCamera) scene.remove(waterReflectionCamera);
    waterReflectionTarget?.dispose();
    waterReflectionTarget = new THREE.WebGLCubeRenderTarget(size, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    });
    waterReflectionTarget.texture.name = 'Moddcraft Dynamic Water Reflection Probe';
    waterReflectionCamera = new THREE.CubeCamera(0.1, camera.far, waterReflectionTarget);
    waterReflectionCamera.name = 'Moddcraft Dynamic Water Reflection Capture';
    scene.add(waterReflectionCamera);
    lastReflectionTargetSize = size;
    lastWaterReflectionUpdate = 0;
    lastWaterReflectionPosition.set(Number.POSITIVE_INFINITY, 0, 0);
    syncWaterReflectionMaterial();
  }
  function updateWaterReflectionProbe(now: number, voxolithPrimary: boolean): void {
    if (!manualReflectionsEnabled || activeQualityTier < 3 || rendererMode !== 'threejs' || voxolithPrimary) return;
    ensureWaterReflectionProbe();
    if (!waterReflectionCamera || !waterReflectionTarget) return;
    const minInterval = activeQualityTier >= 4 ? 1500 : 2600;
    const moveThreshold = activeQualityTier >= 4 ? 3.0 : 5.5;
    if (now - lastWaterReflectionUpdate < minInterval && camera.position.distanceTo(lastWaterReflectionPosition) < moveThreshold) return;
    const hiddenWater: Array<{ mesh: THREE.Mesh; visible: boolean }> = [];
    for (const chunk of chunks.values()) {
      if (!chunk.waterMesh) continue;
      hiddenWater.push({ mesh: chunk.waterMesh, visible: chunk.waterMesh.visible });
      chunk.waterMesh.visible = false;
    }
    const cloudsWasVisible = cloudRoot.visible;
    const volumeCloudsWasVisible = volumetricCloudDome.visible;
    const handWasVisible = handRoot.visible;
    const heldItemWasVisible = heldItemRoot.visible;
    const targetOutlineWasVisible = targetOutline.visible;
    // Keep a lightweight puffy cloud silhouette in the cubemap; don't ray-march six extra views.
    // Camera-attached items and the target outline are UI-like geometry, not part of the world.
    volumetricCloudDome.visible = false;
    cloudRoot.visible = true;
    handRoot.visible = false;
    heldItemRoot.visible = false;
    targetOutline.visible = false;
    try {
      waterReflectionCamera.position.copy(camera.position);
      for (const faceCamera of waterReflectionCamera.children) { if (faceCamera instanceof THREE.PerspectiveCamera) { faceCamera.far = camera.far; faceCamera.updateProjectionMatrix(); } }
      waterReflectionCamera.update(renderer, scene);
      lastWaterReflectionPosition.copy(camera.position);
      lastWaterReflectionUpdate = now;
      syncWaterReflectionMaterial();
    } catch (error) {
      console.warn('Moddcraft: dynamic water reflection capture skipped; environment reflections remain active.', error);
      waterMaterial.envMap = null;
      waterMaterial.needsUpdate = true;
      lastWaterReflectionUpdate = now;
    } finally {
      for (const entry of hiddenWater) entry.mesh.visible = entry.visible;
      cloudRoot.visible = cloudsWasVisible;
      volumetricCloudDome.visible = volumeCloudsWasVisible;
      handRoot.visible = handWasVisible;
      heldItemRoot.visible = heldItemWasVisible;
      targetOutline.visible = targetOutlineWasVisible;
    }
  }
  const chunkData = new Map<string, ChunkDataCache>();
  const baseChunkData = new Map<string, Uint8Array>();
  const generatedChunkPrefetch = new Map<string, Uint8Array>();
  const emptyTerrainChunk = new Uint8Array(CHUNK * WORLD_H * CHUNK);
  const pendingPrefetch = new Set<string>();
  const meshJobsInProgress = new Set<string>();
  let meshJobsInFlight = 0;
  // Reused objects for explicit chunk frustum culling. The stock Three.js frustum test
  // still culls each mesh tightly; this coarse chunk test avoids even submitting hidden
  // chunk meshes to the renderer and lets generation prioritize what the camera can see.
  const visibleChunkKeys = new Set<string>();
  const visibleChunkRaycastCandidates: THREE.Object3D[] = [];
  let lastChunkMaintenanceAt = -10000;
  let lastChunkMaintenanceCenter = '';
  let lastBlockRaycastAt = -10000;
  const chunkViewFrustum = new THREE.Frustum();
  const chunkViewProjection = new THREE.Matrix4();
  const voxolithFrustum = new THREE.Frustum();
  const voxolithViewProjection = new THREE.Matrix4();
  const voxolithInverseViewProjection = new THREE.Matrix4();
  const voxolithGpuProjection = new THREE.Matrix4();
  const voxolithFrustumPlanes = new Float32Array(24);
  const voxolithCameraForward = new THREE.Vector3();
  const voxolithCameraRight = new THREE.Vector3();
  const voxolithCameraUp = new THREE.Vector3();
  const reusableChunkBounds = new THREE.Box3();
  let chunkViewFrustumReady = false;
  let lastDrawFrameMs = 16.7;
  let drawFrameNumber = 0;
  type ChunkInstallItem = { jobKey: string; item: { key: string; cx: number; cz: number; distance: number; version: number; signature: string; entry: ChunkCache }; state: RenderState; result?: WorkerChunkMeshes; solidGeometry?: THREE.BufferGeometry; waterGeometry?: THREE.BufferGeometry };
  const pendingChunkInstalls: ChunkInstallItem[] = [];
  const pendingChunkInstallKeys = new Set<string>();
  let currentRenderState: RenderState | null = null;
  let voxolithBridgeStatus = getVoxolithBridgeStatus();
  const voxolithVisibilityListener = () => setVoxolithVisible(document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', voxolithVisibilityListener);
  setVoxolithVisible(document.visibilityState === 'visible');
  let lastVoxolithSnapshotAt = -10000;
  let lastVoxolithSnapshotTriggerAt = -10000;
  let lastVoxolithEntitiesAt = -10000;
  let hasVoxolithEntities = false;
  let lastVoxolithBridgeCheckAt = -10000;
  const chunkSignatureCache = new WeakMap<object, Map<string, string>>();
  function chunkEditSignature(state: RenderState, key: string): string {
    const owner = state.modifiedChunks && typeof state.modifiedChunks === 'object' ? state.modifiedChunks : {};
    let signatures = chunkSignatureCache.get(owner);
    if (!signatures) { signatures = new Map<string, string>(); chunkSignatureCache.set(owner, signatures); }
    const cached = signatures.get(key);
    if (cached !== undefined) return cached;
    const edits = owner[key] || {};
    const signature = Object.keys(edits).sort((a, b) => Number(a) - Number(b)).map((index) => `${index}:${edits[index]}`).join('|');
    signatures.set(key, signature);
    return signature;
  }
  // The local block outline uses the accelerated BVH raycast against chunk meshes.
  // Actual block edits are still validated by the authoritative server voxel ray.
  const blockRaycaster = new THREE.Raycaster();
  blockRaycaster.near = 0;
  blockRaycaster.far = 5.5;
  (blockRaycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true;
  const blockRayNdc = new THREE.Vector2(0, 0);
  let blockRaycastFrame = 0;
  const targetOutlineGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.018, 1.018, 1.018));
  const targetOutlineMaterial = new THREE.LineBasicMaterial({ color: 0xf1fff4, transparent: true, opacity: 0.82, depthWrite: false });
  const targetOutline = new THREE.LineSegments(targetOutlineGeometry, targetOutlineMaterial);
  targetOutline.visible = false;
  targetOutline.frustumCulled = false;
  targetOutline.renderOrder = 4;
  scene.add(targetOutline);
  const avatars = new Map<string, Avatar>();
  let localDeathAvatar: Avatar | null = null;
  const dropMeshes = new Map<number, DropMeshEntry>();
  const fallingSandMeshes = new Map<string, THREE.Mesh>();
  const animalMeshes = new Map<number, AnimalMeshEntry>();
  const animalSteering = new Map<number, AnimalSteeringAgent>();
  let canvasWidth = 0;
  let canvasHeight = 0;
  let handAction = false;
  let lastHandSwingAt = -10000;
  let lastDrawTime = performance.now();
  let walkPhase = 0;
  let walkAmount = 0;
  const skyColor = new THREE.Color();
  const localLastTarget = new THREE.Vector3();
  const localLastVisual = new THREE.Vector3();
  const localVisualOffset = new THREE.Vector3();
  let hasLocalTarget = false;
  let lastLocalNotice = '';
  let lastLocalHealth = -1;
  let lastLocalHurtTicks = 0;
  let cameraShakeUntil = 0;
  let previousSelfDead = false;
  let lastWeatherBiomeCellKey = '';
  let lastWeatherBiome: TerrainBiome = 'plains';
  let lastThirdPerson = false;
  let thirdPersonBodyYaw = 0;
  let thirdPersonBodyYawReady = false;

  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
    const desiredPixelRatio = Math.max(0.5, Math.min(2, renderPixelRatioForTier(activeQualityTier, width, height) * manualResolutionScale));
    if (width === canvasWidth && height === canvasHeight && Math.abs(renderer.getPixelRatio() - desiredPixelRatio) < 0.001) return;
    canvasWidth = width;
    canvasHeight = height;
    renderer.setPixelRatio(desiredPixelRatio);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    if (advancedComposer) {
      advancedComposer.setSize(width, height);
      advancedSharpenTexelSize?.set(
        1 / Math.max(1, width * renderer.getPixelRatio()),
        1 / Math.max(1, height * renderer.getPixelRatio()),
      );
    }
    if (threeWebGpuReady && threeWebGpuRenderer) {
      try {
        threeWebGpuRenderer.setPixelRatio(desiredPixelRatio);
        threeWebGpuRenderer.setSize(width, height, false);
      } catch { /* retried by draw's fallback handler */ }
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // Quality and resolution are applied only from the user's Settings controls; there is no
  // FPS/GPU timer or hidden tier adjustment in the render loop.

  function applyQualityTier(nextTier: number): void {
    const tier = Math.max(0, Math.min(maxQualityTier, Math.trunc(nextTier)));
    if (tier === activeQualityTier) return;
    activeQualityTier = tier;
    if (sharpnessStrengthUniform) sharpnessStrengthUniform.value = tier === 0 ? 0.045 : tier === 1 ? 0.068 : tier === 2 ? 0.095 : tier === 3 ? 0.12 : 0.13;
    const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
    const adaptivePixelRatio = Math.max(0.5, Math.min(2, renderPixelRatioForTier(tier, width, height) * manualResolutionScale));
    renderer.setPixelRatio(adaptivePixelRatio);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    if (advancedComposer) {
      advancedComposer.setSize(width, height);
      advancedSharpenTexelSize?.set(
        1 / Math.max(1, width * renderer.getPixelRatio()),
        1 / Math.max(1, height * renderer.getPixelRatio()),
      );
    }
    if (threeWebGpuReady && threeWebGpuRenderer) {
      try {
        threeWebGpuRenderer.setPixelRatio(adaptivePixelRatio);
        threeWebGpuRenderer.setSize(width, height, false);
      } catch { /* a runtime failure is handled safely in the draw branch */ }
    }
    canvasWidth = width;
    canvasHeight = height;
    // Lower tiers reduce more than render resolution: fewer distant chunks, fewer cloud
    // instances, shorter far/fog planes, lighter post-processing and lower-frequency shadows.
    camera.far = cameraFarForTier(tier);
    camera.updateProjectionMatrix();
    if (waterReflectionCamera) for (const faceCamera of waterReflectionCamera.children) { if (faceCamera instanceof THREE.PerspectiveCamera) { faceCamera.far = camera.far; faceCamera.updateProjectionMatrix(); } }
    volumetricCloudDome.scale.setScalar(Math.max(80, camera.far * 0.94));
    volumeCloudUniforms.uMaxDistance.value = camera.far * 0.82;
    volumeCloudUniforms.uSteps.value = tier >= 4 ? 18 : tier >= 3 ? 12 : 0;
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = fogDensityForTier(tier);
    renderer.shadowMap.enabled = manualShadowsEnabled;
    sun.castShadow = manualShadowsEnabled;
    if (threeWebGpuReady && threeWebGpuRenderer?.shadowMap) threeWebGpuRenderer.shadowMap.enabled = manualShadowsEnabled;
    const shadowSize = [512, 1024, 2048, 2048, 4096][tier];
    const shadowRadius = shadowCoverageByTier[tier];
    sun.shadow.camera.left = -shadowRadius;
    sun.shadow.camera.right = shadowRadius;
    sun.shadow.camera.top = shadowRadius;
    sun.shadow.camera.bottom = -shadowRadius;
    sun.shadow.camera.far = Math.max(95, shadowRadius * 2.7);
    if (sun.shadow.mapSize.x !== shadowSize || sun.shadow.mapSize.y !== shadowSize) sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = [0.024, 0.014, 0.009, 0.0065, 0.0045][tier];
    sun.shadow.radius = [0.9, 1.25, 1.8, 2.4, 3.0][tier];
    requestShadowRefresh();
    lastShadowUpdateBucket = -1;
    lastShadowAnchorX = Number.NaN;
    lastShadowAnchorZ = Number.NaN;
    updateCloudInstances();
    publishCloudsToVoxolith();
    syncAdvancedGraphicsPipeline();
    if (manualReflectionsEnabled) {
      waterMaterial.roughness = tier >= 4 ? 0.065 : tier >= 3 ? 0.082 : tier === 2 ? 0.11 : 0.15;
      waterMaterial.clearcoat = tier >= 2 ? 0.92 : 0.82;
      waterMaterial.clearcoatRoughness = tier >= 4 ? 0.012 : tier >= 3 ? 0.016 : 0.03;
      waterMaterial.normalScale.setScalar(tier >= 4 ? 0.16 : tier >= 3 ? 0.19 : tier === 2 ? 0.23 : 0.29);
      waterMaterial.needsUpdate = true;
    }
    if (tier < 3) releaseWaterReflectionProbe();
    else if (tier >= 3 && manualReflectionsEnabled) ensureWaterReflectionProbe();
    syncWaterReflectionMaterial();
  }

  // Automatic graphics adjustment is intentionally disabled. Settings are user-controlled.

  function getChunkData(state: RenderState, chunkX: number, chunkZ: number): Uint8Array {
    const key = terrainChunkKey(chunkX, chunkZ);
    const version = Math.round(state.chunkVersions?.[key] || 0);
    const signature = chunkEditSignature(state, key);
    let entry = chunkData.get(key);
    if (!entry || entry.version !== version || entry.signature !== signature) {
      // The immutable base survives block edits. Previously every changed chunk regenerated
      // its entire procedural terrain before applying the new edit, causing avoidable spikes.
      let baseBlocks = baseChunkData.get(key);
      if (!isValidTerrainChunkData(baseBlocks)) {
        baseChunkData.delete(key);
        const prefetched = generatedChunkPrefetch.get(key);
        if (!isValidTerrainChunkData(prefetched)) {
          // A render/query path must never run procedural terrain generation synchronously.
          // Enqueue the chunk and return a shared, non-cached air view until it is ready.
          enqueueTerrainPrefetch(state.worldSeed, chunkX, chunkZ, -100 + Math.abs(chunkX) + Math.abs(chunkZ), false);
          pumpTerrainPrefetchQueue();
          return emptyTerrainChunk;
        }
        baseBlocks = prefetched;
        generatedChunkPrefetch.delete(key);
        baseChunkData.set(key, baseBlocks);
        // Persistent storage contains immutable base terrain, never player edits.
        void putCachedTerrainChunk(state.worldSeed, chunkX, chunkZ, baseBlocks);
      }
      const blocks = signature ? baseBlocks.slice() : baseBlocks;
      if (signature) applyTerrainModifications(blocks, chunkX, chunkZ, state.modifiedChunks);
      entry = { blocks, version, signature };
      chunkData.set(key, entry);
    }
    return entry.blocks;
  }

  function getWorldBlock(state: RenderState, x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_H) return 0;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const blocks = getChunkData(state, cx, cz);
    return blocks[getLocalIndex(x, y, z)] || 0;
  }

  function getCachedWorldBlock(state: RenderState, x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_H) return 0;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = terrainChunkKey(cx, cz);
    if (!chunkData.has(key) && !baseChunkData.has(key) && !generatedChunkPrefetch.has(key)) return 0;
    return getChunkData(state, cx, cz)[getLocalIndex(x, y, z)] || 0;
  }

  function getReadyChunkData(state: RenderState, chunkX: number, chunkZ: number): Uint8Array | null {
    const key = terrainChunkKey(chunkX, chunkZ);
    const version = Math.round(state.chunkVersions?.[key] || 0);
    const signature = chunkEditSignature(state, key);
    const entry = chunkData.get(key);
    if (entry && entry.version === version && entry.signature === signature && entry.blocks.length === expectedTerrainChunkBytes) return entry.blocks;
    let base = baseChunkData.get(key);
    if (!isValidTerrainChunkData(base)) {
      // An invalid/zero-filled cached base must not mask a valid async result.
      baseChunkData.delete(key);
      base = generatedChunkPrefetch.get(key);
    }
    if (!isValidTerrainChunkData(base)) {
      enqueueTerrainPrefetch(state.worldSeed, chunkX, chunkZ, -500, false);
      return null;
    }
    const blocks = signature ? base.slice() : base;
    if (signature) applyTerrainModifications(blocks, chunkX, chunkZ, state.modifiedChunks);
    chunkData.set(key, { blocks, version, signature });
    generatedChunkPrefetch.delete(key);
    if (!baseChunkData.has(key)) baseChunkData.set(key, base);
    return blocks;
  }

  function createChunkBlockSampler(state: RenderState, chunkX: number, chunkZ: number): ((x: number, y: number, z: number) => number) | null {
    // A chunk mesh only queries the chunk itself and its six face-neighbour borders.
    // Load those five chunk arrays once, then copy a one-voxel shell into a compact volume.
    // This removes thousands of Map/string/signature lookups from each geometry build.
    const centre = getReadyChunkData(state, chunkX, chunkZ);
    const west = getReadyChunkData(state, chunkX - 1, chunkZ);
    const east = getReadyChunkData(state, chunkX + 1, chunkZ);
    const north = getReadyChunkData(state, chunkX, chunkZ - 1);
    const south = getReadyChunkData(state, chunkX, chunkZ + 1);
    if (!centre || !west || !east || !north || !south) {
      pumpTerrainPrefetchQueue();
      return null;
    }
    const adjacent: Uint8Array[] = [west, centre, east, north, south];
    const width = CHUNK + 2;
    const strideY = width * width;
    const volume = new Uint8Array((WORLD_H + 2) * strideY);
    for (let y = 0; y < WORLD_H; y++) {
      const yOffset = (y + 1) * strideY;
      for (let zLocal = -1; zLocal <= CHUNK; zLocal++) {
        for (let xLocal = -1; xLocal <= CHUNK; xLocal++) {
          const dx = xLocal < 0 ? -1 : xLocal >= CHUNK ? 1 : 0;
          const dz = zLocal < 0 ? -1 : zLocal >= CHUNK ? 1 : 0;
          // Corner neighbours are not queried by face culling; leave those shell cells air.
          if (dx !== 0 && dz !== 0) continue;
          let source: Uint8Array;
          if (dz === 0 && dx === -1) source = adjacent[0];
          else if (dz === 0 && dx === 1) source = adjacent[2];
          else if (dx === 0 && dz === -1) source = adjacent[3];
          else if (dx === 0 && dz === 1) source = adjacent[4];
          else source = centre;
          const lx = xLocal < 0 ? CHUNK - 1 : xLocal >= CHUNK ? 0 : xLocal;
          const lz = zLocal < 0 ? CHUNK - 1 : zLocal >= CHUNK ? 0 : zLocal;
          const sourceIndex = (y * CHUNK + lz) * CHUNK + lx;
          volume[yOffset + (zLocal + 1) * width + xLocal + 1] = source[sourceIndex] || 0;
        }
      }
    }
    const startX = chunkX * CHUNK, startZ = chunkZ * CHUNK;
    return (x: number, y: number, z: number): number => {
      const lx = x - startX, lz = z - startZ;
      if (y < -1 || y > WORLD_H || lx < -1 || lx > CHUNK || lz < -1 || lz > CHUNK) return 0;
      return volume[(y + 1) * strideY + (lz + 1) * width + lx + 1] || 0;
    };
  }

  let navLastSignature = '';
  let navBuildStartedAt = -10000;
  let navLastSignatureCheckAt = -10000;
  let navBuildPending = false;
  function isNavWalkableSolid(block: number): boolean {
    return block !== 0 && !isWaterBlockType(block) && block !== SHORT_GRASS_BLOCK && block !== TALL_GRASS_BLOCK &&
      block !== BAMBOO_BLOCK && block !== 18 && block !== 19 && block !== 20 && block !== 29 && block !== 30 && block !== 45 && block !== 81 && block !== 83 && block !== 84 && block !== 85;
  }

  // Build a bounded client-only Recast mesh around the player. It is only a steering hint;
  // the deterministic server remains the authority for animal positions and collisions.
  function updateLocalNavigation(state: RenderState, focusX: number, focusZ: number, now: number): void {
    // Navigation only steers cosmetic client-side animal hints; poll versions at 2 Hz instead
    // of concatenating 25 chunk signatures on every render frame.
    if (navBuildPending || now - navLastSignatureCheckAt < 500) return;
    navLastSignatureCheckAt = now;
    const centerX = Math.floor(focusX / CHUNK), centerZ = Math.floor(focusZ / CHUNK);
    // Don't force procedural generation on the render thread just to create a cosmetic navmesh.
    // Wait until nearby chunks have already been generated by worker meshing/prefetch.
    for (let cz = centerZ - 2; cz <= centerZ + 2; cz++) for (let cx = centerX - 2; cx <= centerX + 2; cx++) {
      const key = terrainChunkKey(cx, cz);
      if (!chunkData.has(key) && !baseChunkData.has(key) && !generatedChunkPrefetch.has(key)) return;
    }
    let signature = `${state.worldSeed}:${centerX}:${centerZ}`;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const key = `${centerX + dx},${centerZ + dz}`;
      signature += `|${state.chunkVersions?.[key] || 0}`;
    }
    if (signature === navLastSignature || now - navBuildStartedAt < 1800) return;

    const positions: number[] = [];
    const indices: number[] = [];
    // Cache each chunk array once for this nav build. Calling getWorldBlock for every vertical
    // sample would recompute edit signatures thousands of times and cause frame spikes.
    const navChunkArrays = new Map<string, Uint8Array>();
    const navBlockAt = (x: number, y: number, z: number): number => {
      if (y < 0 || y >= WORLD_H) return 0;
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      const key = terrainChunkKey(cx, cz);
      let blocks = navChunkArrays.get(key);
      if (!blocks) { blocks = getChunkData(state, cx, cz); navChunkArrays.set(key, blocks); }
      return blocks[getLocalIndex(x, y, z)] || 0;
    };
    const radius = 12;
    const minX = Math.floor(focusX) - radius, maxX = Math.floor(focusX) + radius;
    const minZ = Math.floor(focusZ) - radius, maxZ = Math.floor(focusZ) + radius;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        let topY = -1;
        for (let y = WORLD_H - 3; y >= 1; y--) {
          const block = navBlockAt(x, y, z);
          if (!isNavWalkableSolid(block)) continue;
          const above = navBlockAt(x, y + 1, z);
          const above2 = navBlockAt(x, y + 2, z);
          if (!isNavWalkableSolid(above) && !isNavWalkableSolid(above2) && above !== WATER_BLOCK && above2 !== WATER_BLOCK) {
            topY = y + 1;
            break;
          }
        }
        if (topY < 0) continue;
        const base = positions.length / 3;
        positions.push(x, topY, z, x + 1, topY, z, x + 1, topY, z + 1, x, topY, z + 1);
        // Counter-clockwise top-face triangles for a positive Y normal.
        indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
      }
    }
    navLastSignature = signature;
    navBuildStartedAt = now;
    navBuildPending = true;
    void rebuildLocalNavMesh(positions, indices, signature).catch(() => false).finally(() => { navBuildPending = false; });
  }

  function disposeChunkMesh(entry: ChunkCache): void {
    if (entry.mesh) {
      scene.remove(entry.mesh);
      disposeGeometry(entry.mesh.geometry);
      entry.mesh = null;
    }
    if (entry.waterMesh) {
      scene.remove(entry.waterMesh);
      entry.waterMesh.geometry.dispose();
      entry.waterMesh = null;
    }
  }

  function relevantChunkEdits(state: RenderState, cx: number, cz: number): TerrainModifications {
    const edits: TerrainModifications = {};
    for (const [x, z] of [[cx, cz], [cx - 1, cz], [cx + 1, cz], [cx, cz - 1], [cx, cz + 1]]) {
      const key = terrainChunkKey(x, z);
      const value = state.modifiedChunks?.[key];
      if (value) edits[key] = { ...value };
    }
    return edits;
  }
  function createGeometryFromData(data: WorkerChunkMeshes['solid']): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geometry.computeBoundingSphere();
    return geometry;
  }
  function deferRaycastIndex(geometry: THREE.BufferGeometry): void {
    const run = () => { if (geometry.userData.__moddcraftDisposed || !geometry.getAttribute('position')?.count) return; try { buildChunkRaycastIndex(geometry); } catch { /* Standard Three.js raycast remains a fallback. */ } };
    const idle = (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(run, { timeout: 1200 }); else window.setTimeout(run, 0);
  }
  function installChunkGeometry(
    item: { key: string; cx: number; cz: number; version: number; signature: string; entry: ChunkCache },
    solidGeometry: THREE.BufferGeometry,
    waterGeometry: THREE.BufferGeometry,
    state: RenderState,
    baseTerrain?: WorkerChunkMeshes['baseTerrain'],
  ): void {
    const latest = currentRenderState || state;
    const valid = activeWorldSeed === state.worldSeed && latest.worldSeed === state.worldSeed && chunks.get(item.key) === item.entry &&
      Math.round(latest.chunkVersions?.[item.key] || 0) === item.version && chunkEditSignature(latest, item.key) === item.signature;
    if (!valid) { disposeGeometry(solidGeometry); waterGeometry.dispose(); return; }
    for (const chunk of baseTerrain || []) {
      const cacheKey = terrainChunkKey(chunk.cx, chunk.cz);
      if (!baseChunkData.has(cacheKey)) {
        baseChunkData.set(cacheKey, chunk.blocks);
        void putCachedTerrainChunk(state.worldSeed, chunk.cx, chunk.cz, chunk.blocks);
      }
      // Worker meshing returns immutable BASE data, but WebGPU snapshots must include the
      // effective chunk after edits. Previously only baseChunkData was filled here while the
      // snapshot producer read chunkData exclusively, so its snapshots stayed empty forever.
      const version = Math.round(latest.chunkVersions?.[cacheKey] || 0);
      const signature = chunkEditSignature(latest, cacheKey);
      const previousData = chunkData.get(cacheKey);
      if (!previousData || previousData.version !== version || previousData.signature !== signature) {
        const base = baseChunkData.get(cacheKey) || chunk.blocks;
        const blocks = signature ? base.slice() : base;
        if (signature) applyTerrainModifications(blocks, chunk.cx, chunk.cz, latest.modifiedChunks);
        chunkData.set(cacheKey, { blocks, version, signature });
      }
    }
    // Build the replacement meshes first, then swap them in one synchronous section.
    // Previously syncChunks disposed the old mesh as soon as a version changed, leaving
    // an empty hole for several frames while the worker rebuilt the chunk (map flicker).
    const nextMesh = solidGeometry.getAttribute('position')?.count > 0
      ? new THREE.Mesh(solidGeometry, blockMaterial) : null;
    if (!nextMesh) disposeGeometry(solidGeometry);
    if (nextMesh) { nextMesh.frustumCulled = true; nextMesh.castShadow = true; nextMesh.receiveShadow = true; }
    const nextWaterMesh = waterGeometry.getAttribute('position')?.count > 0
      ? new THREE.Mesh(waterGeometry, waterMaterial) : null;
    if (!nextWaterMesh) waterGeometry.dispose();
    if (nextWaterMesh) { nextWaterMesh.frustumCulled = true; nextWaterMesh.castShadow = false; nextWaterMesh.receiveShadow = manualShadowsEnabled && activeQualityTier >= 2; nextWaterMesh.renderOrder = 1; }

    const oldMesh = item.entry.mesh;
    const oldWaterMesh = item.entry.waterMesh;
    if (nextMesh) scene.add(nextMesh);
    if (nextWaterMesh) scene.add(nextWaterMesh);
    item.entry.mesh = nextMesh;
    item.entry.waterMesh = nextWaterMesh;
    item.entry.version = item.version;
    item.entry.signature = item.signature;
    if (oldMesh) { scene.remove(oldMesh); disposeGeometry(oldMesh.geometry); }
    if (oldWaterMesh) { scene.remove(oldWaterMesh); oldWaterMesh.geometry.dispose(); }
    if (nextMesh) {
      // The first nearby terrain must cast shadows immediately. Further chunks are batched by
      // the scheduler, but a new visible mesh invalidates the renderer's shadow map explicitly.
      requestShadowRefresh();
      deferRaycastIndex(nextMesh.geometry);
    }
  }
  function isChunkInstallCurrent(job: ChunkInstallItem): boolean {
    const latest = currentRenderState || job.state;
    return activeWorldSeed === job.state.worldSeed && latest.worldSeed === job.state.worldSeed &&
      chunks.get(job.item.key) === job.item.entry &&
      Math.round(latest.chunkVersions?.[job.item.key] || 0) === job.item.version &&
      chunkEditSignature(latest, job.item.key) === job.item.signature;
  }
  function shouldBuildChunkNow(item: { key: string; distance: number }): boolean {
    // Keep a small ring around the player warm for fast turns, but defer distant chunks
    // until they enter the view frustum. This cuts CPU, memory allocation and GPU uploads
    // for the large amount of terrain behind the camera.
    return !chunkViewFrustumReady || visibleChunkKeys.has(item.key) || item.distance <= 4;
  }
  function enqueueChunkInstall(job: ChunkInstallItem): boolean {
    if (!isChunkInstallCurrent(job) || !shouldBuildChunkNow(job.item) || pendingChunkInstallKeys.has(job.jobKey)) return false;
    // Bound waiting vertex buffers if a player moves through chunks faster than the GPU can upload.
    if (pendingChunkInstalls.length >= 6) return false;
    pendingChunkInstalls.push(job);
    pendingChunkInstallKeys.add(job.jobKey);
    return true;
  }
  function drainChunkInstalls(): void {
    // Install one chunk at a time. If the previous frame was already slow, skip every other
    // upload frame so GPU buffer creation cannot compound a frame spike.
    if (lastDrawFrameMs > 27 && (drawFrameNumber & 1) === 1) return;
    pendingChunkInstalls.sort((a, b) =>
      Number(visibleChunkKeys.has(b.item.key)) - Number(visibleChunkKeys.has(a.item.key)) ||
      a.item.distance - b.item.distance || a.item.key.localeCompare(b.item.key));
    const limit = 1;
    for (let i = 0; i < limit && pendingChunkInstalls.length; i++) {
      const job = pendingChunkInstalls.shift()!;
      pendingChunkInstallKeys.delete(job.jobKey);
      if (!isChunkInstallCurrent(job) || !shouldBuildChunkNow(job.item)) {
        if (job.solidGeometry) disposeGeometry(job.solidGeometry);
        if (job.waterGeometry) job.waterGeometry.dispose();
        continue;
      }
      const solidGeometry = job.solidGeometry || (job.result ? createGeometryFromData(job.result.solid) : null);
      const waterGeometry = job.waterGeometry || (job.result ? createGeometryFromData(job.result.water) : null);
      if (!solidGeometry || !waterGeometry) continue;
      installChunkGeometry(job.item, solidGeometry, waterGeometry, currentRenderState || job.state, job.result?.baseTerrain);
    }
  }
  function scheduleChunkMesh(state: RenderState, item: { key: string; cx: number; cz: number; distance: number; version: number; signature: string; entry: ChunkCache }): void {
    const jobKey = `${state.worldSeed}:${item.key}`;
    if (meshJobsInProgress.has(jobKey) || pendingChunkInstallKeys.has(jobKey)) return;
    meshJobsInProgress.add(jobKey); meshJobsInFlight++;
    const seed = state.worldSeed;
    const edits = relevantChunkEdits(state, item.cx, item.cz);
    void (async () => {
      let completed = false;
      try {
        const result = await buildChunkMeshesOffThread(seed, item.cx, item.cz, edits);
        const job: ChunkInstallItem = { jobKey, item, state, result: result || undefined };
        if (!isChunkInstallCurrent(job)) return;
        if (result) {
          completed = enqueueChunkInstall(job);
          return;
        }
        // Compatibility fallback for editors that block module workers. Only this chunk
        // is generated synchronously, and the GPU upload is still queued/paced separately.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        const fallbackState = currentRenderState || state;
        const fallbackJob = { ...job, state: fallbackState };
        if (!isChunkInstallCurrent(fallbackJob)) return;
        const sampler = createChunkBlockSampler(fallbackState, item.cx, item.cz);
        if (!sampler) return; // terrain chunks are being generated cooperatively; retry on a later maintenance pass
        fallbackJob.solidGeometry = makeChunkGeometry(sampler, item.cx, item.cz);
        fallbackJob.waterGeometry = makeWaterGeometry(sampler, item.cx, item.cz);
        fallbackJob.result = undefined;
        completed = enqueueChunkInstall(fallbackJob);
        if (!completed) {
          disposeGeometry(fallbackJob.solidGeometry);
          fallbackJob.waterGeometry.dispose();
        }
      } catch {
        // Worker exception is non-fatal; the current chunk is retried on the next render pass.
      } finally {
        meshJobsInProgress.delete(jobKey);
        meshJobsInFlight = Math.max(0, meshJobsInFlight - 1);
      }
    })();
  }

  const desiredChunkKeys = new Set<string>();
  const pendingChunkBuilds: { key: string; cx: number; cz: number; distance: number; version: number; signature: string; entry: ChunkCache }[] = [];
  let activeWorldSeed: number | null = null;

  type TerrainPrefetchTask = { seed: number; cx: number; cz: number; key: string; priority: number; forVoxolithSnapshot: boolean };
  const terrainPrefetchQueue: TerrainPrefetchTask[] = [];
  const terrainPrefetchRetryAt = new Map<string, number>();
  let terrainPrefetchInFlight = 0;
  let terrainCacheReadUnavailable = false;
  const expectedTerrainChunkBytes = CHUNK * WORLD_H * CHUNK;

  async function readCachedChunkWithDeadline(seed: number, cx: number, cz: number, timeoutMs = 420): Promise<Uint8Array | null> {
    // IndexedDB can become blocked by another tab/editor transaction. A hung cache lookup must
    // not monopolize the only snapshot-prefetch slot forever; procedural generation is the safe fallback.
    return new Promise<Uint8Array | null>((resolve) => {
      let settled = false;
      const finish = (value: Uint8Array | null) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve(value);
      };
      const timer = globalThis.setTimeout(() => {
        terrainCacheReadUnavailable = true;
        finish(null);
      }, timeoutMs);
      void getCachedTerrainChunk(seed, cx, cz).then(finish, () => finish(null));
    });
  }

  function isValidTerrainChunkData(blocks: Uint8Array | null | undefined): blocks is Uint8Array {
    // Bedrock occupies index zero in every generated chunk. Correctly-sized, all-zero cache
    // allocations are unfinished/corrupt data and must not suppress the asynchronous retry.
    return blocks instanceof Uint8Array && blocks.length === expectedTerrainChunkBytes && blocks[0] !== 0;
  }

  function hasTerrainChunkData(key: string): boolean {
    const effective = chunkData.get(key)?.blocks;
    if (isValidTerrainChunkData(effective)) return true;
    if (isValidTerrainChunkData(baseChunkData.get(key))) return true;
    return isValidTerrainChunkData(generatedChunkPrefetch.get(key));
  }

  function enqueueTerrainPrefetch(seed: number, cx: number, cz: number, priority: number, forVoxolithSnapshot: boolean): void {
    const key = terrainChunkKey(cx, cz);
    const token = `${seed}:${key}`;
    const retryAt = terrainPrefetchRetryAt.get(token) || 0;
    if (performance.now() < retryAt || hasTerrainChunkData(key) || pendingPrefetch.has(token)) return;
    pendingPrefetch.add(token);
    terrainPrefetchQueue.push({ seed, cx, cz, key, priority, forVoxolithSnapshot });
  }

  /**
   * The render mesh worker can take several frames to return and its installation queue is
   * intentionally throttled. WebGPU snapshots used to depend on that installation path, so an
   * editor that blocks workers or repeatedly defers installs could leave the WebGPU host with an
   * empty chunk map forever. This independent, one-at-a-time terrain prefetch queue guarantees
   * that camera-near voxel arrays reach the snapshot producer without generating a whole world or
   * doing the work on every display frame. Snapshot chunks have priority over the outer prefetch
   * ring; texture resolution and the actual voxel IDs are unchanged.
   */
  function pumpTerrainPrefetchQueue(): void {
    if (terrainPrefetchInFlight >= 1) return;
    terrainPrefetchQueue.sort((a, b) => a.priority - b.priority || a.key.localeCompare(b.key));
    while (terrainPrefetchQueue.length > 0) {
      const task = terrainPrefetchQueue.shift()!;
      const token = `${task.seed}:${task.key}`;
      if (activeWorldSeed !== task.seed) {
        pendingPrefetch.delete(token);
        continue;
      }
      if (hasTerrainChunkData(task.key)) {
        pendingPrefetch.delete(token);
        continue;
      }
      terrainPrefetchInFlight++;
      let taskSucceeded = false;
      void (async () => {
        try {
          let blocks = terrainCacheReadUnavailable ? null : await readCachedChunkWithDeadline(task.seed, task.cx, task.cz);
          if (!isValidTerrainChunkData(blocks)) {
            blocks = await prefetchTerrainChunk(task.seed, task.cx, task.cz);
          }
          if (activeWorldSeed !== task.seed) return;
          if (!isValidTerrainChunkData(blocks)) return;

          // A mesh-worker result may have populated the same key while this request was in
          // flight. Preserve that authoritative immutable base instead of overwriting it.
          let base = baseChunkData.get(task.key);
          if (!isValidTerrainChunkData(base)) {
            const alreadyPrefetched = generatedChunkPrefetch.get(task.key);
            base = isValidTerrainChunkData(alreadyPrefetched) ? alreadyPrefetched : blocks;
            baseChunkData.set(task.key, base);
          }

          if (task.forVoxolithSnapshot) {
            const latest = currentRenderState;
            if (latest && latest.worldSeed === task.seed) {
              const version = Math.round(latest.chunkVersions?.[task.key] || 0);
              const signature = chunkEditSignature(latest, task.key);
              const existing = chunkData.get(task.key);
              if (!existing || existing.version !== version || existing.signature !== signature || !isValidTerrainChunkData(existing.blocks)) {
                const effective = signature ? base.slice() : base;
                if (signature) applyTerrainModifications(effective, task.cx, task.cz, latest.modifiedChunks);
                chunkData.set(task.key, { blocks: effective, version, signature });
              }
              generatedChunkPrefetch.delete(task.key);
            }
            // Ask for a prompt snapshot when a fresh near-camera chunk arrives, but rate-limit
            // these triggers so a fast worker cannot make the client stream snapshots every frame.
            const now = performance.now();
            if (now - lastVoxolithSnapshotTriggerAt > 240) {
              lastVoxolithSnapshotTriggerAt = now;
              lastVoxolithSnapshotAt = -10000;
            }
          } else if (!baseChunkData.has(task.key) && !chunkData.has(task.key)) {
            generatedChunkPrefetch.set(task.key, base);
            while (generatedChunkPrefetch.size > 100) generatedChunkPrefetch.delete(generatedChunkPrefetch.keys().next().value as string);
          }
          void putCachedTerrainChunk(task.seed, task.cx, task.cz, base);
          taskSucceeded = true;
        } catch {
          // A failed cache read/worker request is non-fatal; the chunk mesh path still retries.
        } finally {
          terrainPrefetchInFlight = Math.max(0, terrainPrefetchInFlight - 1);
          pendingPrefetch.delete(token);
          if (activeWorldSeed === task.seed) {
            if (taskSucceeded) terrainPrefetchRetryAt.delete(token);
            else terrainPrefetchRetryAt.set(token, performance.now() + 1800);
          }
          pumpTerrainPrefetchQueue();
        }
      })();
      return;
    }
  }

  function queueVoxolithSnapshotWarmup(state: RenderState, centerX: number, centerZ: number): void {
    if (!voxolithBridgeStatus.available) return;
    // Always request the player chunk first, then its 8 neighbours, then a second ring. This
    // covers the visible terrain floor even if WebGPU's chunk-map was empty at startup.
    for (let radius = 0; radius <= 2; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const cx = centerX + dx;
          const cz = centerZ + dz;
          const distance = dx * dx + dz * dz;
          const priority = radius === 0 ? -1000 : radius === 1 ? -500 + distance : distance;
          enqueueTerrainPrefetch(state.worldSeed, cx, cz, priority, true);
        }
      }
    }
    pumpTerrainPrefetchQueue();
  }

  function updateVisibleChunkMeshes(): void {
    camera.updateMatrixWorld(true);
    chunkViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    chunkViewFrustum.setFromProjectionMatrix(chunkViewProjection);
    chunkViewFrustumReady = true;
    visibleChunkKeys.clear();
    visibleChunkRaycastCandidates.length = 0;
    for (const [key, entry] of chunks) {
      const comma = key.indexOf(',');
      if (comma < 0) continue;
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      reusableChunkBounds.min.set(cx * CHUNK, 0, cz * CHUNK);
      reusableChunkBounds.max.set((cx + 1) * CHUNK, WORLD_H, (cz + 1) * CHUNK);
      const inView = chunkViewFrustum.intersectsBox(reusableChunkBounds);
      if (inView) visibleChunkKeys.add(key);
      // Solid chunk meshes remain in the Three.js scene even in WebGPU mode: they write
      // depth but not color, so entities are still correctly occluded by terrain from the
      // independent WebGPU canvas. Water stays in the transparent overlay to keep animation.
      if (entry.mesh) {
        entry.mesh.visible = inView;
        if (inView && entry.mesh.parent === scene && entry.mesh.geometry.getAttribute('position')?.count) {
          visibleChunkRaycastCandidates.push(entry.mesh);
        }
      }
      if (entry.waterMesh) entry.waterMesh.visible = inView;
    }
  }

  function syncChunks(state: RenderState, focusX: number, focusZ: number) {
    currentRenderState = state;
    const centerTag = `${state.worldSeed}:${Math.floor(focusX / CHUNK)},${Math.floor(focusZ / CHUNK)}`;
    const maintenanceNow = performance.now();
    if (centerTag === lastChunkMaintenanceCenter && maintenanceNow - lastChunkMaintenanceAt < 80) return;
    lastChunkMaintenanceCenter = centerTag;
    lastChunkMaintenanceAt = maintenanceNow;
    // World/center transitions are never throttled. On a steady camera, scanning all desired
    // chunks, scheduling mesh work and pruning caches at display rate did no extra useful work;
    // worker results and block revisions are picked up within at most 80 ms instead.
    // A renderer can survive a room/seed change. Never reuse meshes or voxel buffers from
    // the previous world, and dispose GPU resources before loading the new seed.
    if (activeWorldSeed !== state.worldSeed) {
      activeWorldSeed = state.worldSeed;
      for (const entry of chunks.values()) disposeChunkMesh(entry);
      chunks.clear();
      chunkData.clear();
      baseChunkData.clear();
      generatedChunkPrefetch.clear();
      pendingPrefetch.clear();
      terrainPrefetchQueue.length = 0;
      terrainPrefetchRetryAt.clear();
      desiredChunkKeys.clear();
      visibleChunkKeys.clear();
      chunkViewFrustumReady = false;
      pendingChunkBuilds.length = 0;
      for (const job of pendingChunkInstalls) {
        if (job.solidGeometry) disposeGeometry(job.solidGeometry);
        if (job.waterGeometry) job.waterGeometry.dispose();
      }
      pendingChunkInstalls.length = 0;
      pendingChunkInstallKeys.clear();
    }
    const centerX = Math.floor(focusX / CHUNK);
    const centerZ = Math.floor(focusZ / CHUNK);
    // createRenderer() runs before main.ts registers the optional host, so refresh the
    // capability after startup. This check is throttled and never requests a GPU device.
    const bridgeCheckNow = performance.now();
    if (bridgeCheckNow - lastVoxolithBridgeCheckAt >= 900) {
      voxolithBridgeStatus = getVoxolithBridgeStatus();
      lastVoxolithBridgeCheckAt = bridgeCheckNow;
    }
    queueVoxolithSnapshotWarmup(state, centerX, centerZ);
    // Dynamic draw radius avoids preparing hundreds of meshes on low-power devices.
    // Nearby chunks remain prewarmed even when not currently in view.
    const renderRadius = activeQualityTier === 0 ? 5 : activeQualityTier === 1 ? 7 : RENDER_CHUNK_RADIUS;
    const keepRadius = Math.min(KEEP_CHUNK_RADIUS, renderRadius + 1);
    const dataKeepRadius = keepRadius + 2;
    const desired = desiredChunkKeys;
    desired.clear();
    // Pre-generate the next ring off the main thread. Comlink worker failure is harmless:
    // getChunkData keeps the deterministic synchronous fallback.
    for (let dz = -renderRadius - 1; dz <= renderRadius + 1; dz++) for (let dx = -renderRadius - 1; dx <= renderRadius + 1; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== renderRadius + 1) continue;
      const cx = centerX + dx, cz = centerZ + dz, key = terrainChunkKey(cx, cz);
      const seed = state.worldSeed;
      const prefetchKey = `${seed}:${key}`;
      if (chunkData.has(key) || baseChunkData.has(key) || generatedChunkPrefetch.has(key) || pendingPrefetch.has(prefetchKey)) continue;
      // The camera-near snapshot queue is priority 0..124; outer-ring cache prefetch remains
      // deliberately lower priority so it cannot starve the chunks needed to activate WebGPU.
      enqueueTerrainPrefetch(seed, cx, cz, 1000 + dx * dx + dz * dz, false);
    }
    pumpTerrainPrefetchQueue();

    for (let dz = -renderRadius; dz <= renderRadius; dz++) {
      for (let dx = -renderRadius; dx <= renderRadius; dx++) {
        if (dx * dx + dz * dz > renderRadius * renderRadius) continue;
        const cx = centerX + dx, cz = centerZ + dz;
        const key = terrainChunkKey(cx, cz);
        desired.add(key);
        let entry = chunks.get(key);
        if (!entry) {
          entry = { mesh: null, waterMesh: null, version: -1, signature: '' };
          chunks.set(key, entry);
        }
        const version = Math.round(state.chunkVersions?.[key] || 0);
        const signature = chunkEditSignature(state, key);
        // Keep the current mesh displayed until a fresh worker mesh is ready. Version and
        // edit signature still trigger a replacement below; removing the old mesh here was
        // the main source of terrain blinking when edits/replication arrived.
      }
    }

    // Unload distant meshes and generated voxel buffers to keep the client memory bounded.
    for (const [key, entry] of chunks) {
      const [cx, cz] = key.split(',').map(Number);
      const distance = Math.max(Math.abs(cx - centerX), Math.abs(cz - centerZ));
      if (distance > keepRadius) {
        disposeChunkMesh(entry);
        chunks.delete(key);
      }
    }
    for (const key of chunkData.keys()) {
      const [cx, cz] = key.split(',').map(Number);
      const distance = Math.max(Math.abs(cx - centerX), Math.abs(cz - centerZ));
      if (distance > dataKeepRadius) {
        chunkData.delete(key);
        baseChunkData.delete(key);
      }
    }

    // Finish previously-built chunks first, with a strict per-frame upload budget.
    drainChunkInstalls();
    // Chunk voxel sampling + solid/water meshing run in a module worker. Installation stays
    // capped so GPU buffer upload and shadow refreshes cannot all land in one frame.
    const pending = pendingChunkBuilds;
    pending.length = 0;
    for (const key of desired) {
      const entry = chunks.get(key);
      if (!entry) continue;
      const [cx, cz] = key.split(',').map(Number);
      const desiredVersion = Math.round(state.chunkVersions?.[key] || 0);
      const desiredSignature = chunkEditSignature(state, key);
      // Existing meshes remain visible while a changed revision is being rebuilt. Only
      // skip chunks whose current geometry already represents the desired revision.
      if ((entry.mesh || entry.waterMesh) && entry.version === desiredVersion && entry.signature === desiredSignature) continue;
      const jobKey = `${state.worldSeed}:${key}`;
      if (meshJobsInProgress.has(jobKey)) continue;
      const distance = (cx - centerX) ** 2 + (cz - centerZ) ** 2;
      if (chunkViewFrustumReady && !visibleChunkKeys.has(key) && distance > 4) continue;
      pending.push({ key, cx, cz, distance, version: Math.round(state.chunkVersions?.[key] || 0), signature: chunkEditSignature(state, key), entry });
    }
    pending.sort((a, b) => Number(visibleChunkKeys.has(b.key)) - Number(visibleChunkKeys.has(a.key)) || a.distance - b.distance || a.key.localeCompare(b.key));
    const maxJobs = activeQualityTier === 0 ? MAX_CHUNK_MESH_JOBS_LOW : MAX_CHUNK_MESH_JOBS_HIGH;
    const available = Math.max(0, Math.min(maxJobs - meshJobsInFlight, 6 - meshJobsInFlight - pendingChunkInstalls.length));
    for (let buildIndex = 0; buildIndex < Math.min(pending.length, available); buildIndex++) scheduleChunkMesh(state, pending[buildIndex]);
  }

  function textureForDrop(itemId: number): THREE.CanvasTexture {
    let texture = dropTextures.get(itemId);
    if (!texture) {
      texture = new THREE.CanvasTexture(createItemIconCanvas(itemId, 64));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      dropTextures.set(itemId, texture);
    }
    return texture;
  }
  function flatTextureForDrop(itemId: number): THREE.CanvasTexture {
    let texture = flatDropTextures.get(itemId);
    if (!texture) {
      const flatCanvas = createFlatColorCanvas(createItemIconCanvas(itemId, 64));
      texture = new THREE.CanvasTexture(flatCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      flatDropTextures.set(itemId, texture);
    }
    return texture;
  }

  const solidDropBlockIds = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 17, 18, 21, 40, 41, 42, 43, 44, 45, 46, 47, 50, 51, 52, 53, 56, 57, 58, 59, 60, 61, 62, 63, 68, 69, 70, 71, 75, 76, 77, 78, 168, 169, 170, 183, 184, 185, 186, 187, 194]);
  function makeDropObject(itemId: number): THREE.Group {
    const root = new THREE.Group();
    const map = manualTexturesEnabled ? textureForDrop(itemId) : flatTextureForDrop(itemId);
    const iconMaterial = new THREE.MeshLambertMaterial({ map, color: 0xffffff, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide });
    iconMaterial.userData.moddcraftItemTextureId = itemId;
    const brownMaterial = new THREE.MeshLambertMaterial({ color: 0x8a5a32 });
    const darkMaterial = new THREE.MeshLambertMaterial({ color: 0x565e68 });
    const redMaterial = new THREE.MeshLambertMaterial({ color: 0xe24b3b });
    const materials: THREE.Material[] = [iconMaterial, brownMaterial, darkMaterial, redMaterial];
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = true;
      root.add(mesh);
    };
    if (solidDropBlockIds.has(itemId)) {
      add(new THREE.BoxGeometry(0.28, 0.28, 0.28), iconMaterial);
    } else if (itemId === 14 || itemId === 15 || itemId === IRON_PICKAXE_ITEM || itemId === COPPER_PICKAXE_ITEM) {
      add(new THREE.CylinderGeometry(0.018, 0.024, 0.27, 5), brownMaterial, 0, 0, 0, 0.12, 0, -0.25);
      const pickHead = itemId === IRON_PICKAXE_ITEM ? new THREE.MeshLambertMaterial({ color: 0xd5dce0 }) : itemId === COPPER_PICKAXE_ITEM ? new THREE.MeshLambertMaterial({ color: 0xc77e52 }) : darkMaterial;
      if (itemId === IRON_PICKAXE_ITEM || itemId === COPPER_PICKAXE_ITEM) materials.push(pickHead);
      add(new THREE.BoxGeometry(0.24, 0.06, 0.075), pickHead, 0.035, 0.095, 0, 0, 0, -0.3);
      add(new THREE.BoxGeometry(0.065, 0.11, 0.075), pickHead, 0.12, 0.05, 0, 0, 0, -0.3);
    } else if (itemId === COPPER_AXE_ITEM || itemId === SNOW_SHOVEL_ITEM) {
      const toolMetal = new THREE.MeshLambertMaterial({ color: itemId === COPPER_AXE_ITEM ? 0xc77e52 : 0xb8c7d2 }); materials.push(toolMetal);
      add(new THREE.CylinderGeometry(0.018, 0.024, 0.29, 5), brownMaterial, 0, 0, 0, 0.08, 0, -0.2);
      if (itemId === COPPER_AXE_ITEM) add(new THREE.BoxGeometry(0.15, 0.22, 0.065), toolMetal, 0.09, 0.085, 0, 0, 0, -0.28);
      else add(new THREE.BoxGeometry(0.15, 0.19, 0.05), toolMetal, 0.08, 0.13, 0, 0, 0, -0.22);
    } else if (itemId === FISHING_ROD_ITEM) {
      add(new THREE.CylinderGeometry(0.012, 0.018, 0.34, 5), brownMaterial, 0, 0, 0, 0, 0, -0.24);
      add(new THREE.BoxGeometry(0.02, 0.02, 0.19), darkMaterial, 0.045, 0.12, -0.08, 0, 0, -0.5);
    } else if (itemId === 191 || itemId === SEAL_PELT_ITEM || itemId === REINDEER_ANTLER_ITEM || itemId === PENGUIN_FEATHER_ITEM || itemId === SNOWBALL_ITEM || itemId === 192 || itemId === 193) {
      const gemColor = itemId === 191 ? 0x9d315d : itemId === SEAL_PELT_ITEM ? 0x777c83 : itemId === REINDEER_ANTLER_ITEM ? 0x9b7046 : itemId === SNOWBALL_ITEM ? 0xf6fbff : 0xe6eef4;
      const gemMaterial = new THREE.MeshLambertMaterial({ color: gemColor }); materials.push(gemMaterial);
      add(itemId === SNOWBALL_ITEM ? new THREE.IcosahedronGeometry(0.12, 1) : new THREE.DodecahedronGeometry(0.13, 0), gemMaterial, 0, 0, 0, 0.2, 0.35, 0.15);
    } else if (itemId === 172) {
      const hornMaterial = new THREE.MeshLambertMaterial({ color: 0xc8b184 });
      const hornTipMaterial = new THREE.MeshLambertMaterial({ color: 0xe4d6b7 });
      materials.push(hornMaterial, hornTipMaterial);
      add(new THREE.CylinderGeometry(0.04, 0.07, 0.11, 5), hornMaterial, -0.035, -0.025, 0, 0, 0, 0.24);
      add(new THREE.CylinderGeometry(0.025, 0.045, 0.10, 5), hornMaterial, 0.015, 0.055, 0, 0, 0, -0.50);
      add(new THREE.ConeGeometry(0.028, 0.10, 5), hornTipMaterial, 0.055, 0.13, 0, 0, 0, -0.52);
    } else if (itemId === 173) {
      const slimeMaterial = new THREE.MeshLambertMaterial({ color: 0x63b74f, transparent: true, opacity: 0.94 });
      const slimeHighlightMaterial = new THREE.MeshLambertMaterial({ color: 0xc2f88e });
      materials.push(slimeMaterial, slimeHighlightMaterial);
      add(new THREE.BoxGeometry(0.23, 0.19, 0.20), slimeMaterial, 0, 0, 0);
      add(new THREE.BoxGeometry(0.14, 0.035, 0.035), slimeHighlightMaterial, 0, 0.06, 0.085);
    } else if (itemId === 13) {
      add(new THREE.CylinderGeometry(0.018, 0.024, 0.25, 5), brownMaterial, 0, 0, 0, 0, 0, 0.42);
    } else if (itemId === 16) {
      add(new THREE.SphereGeometry(0.14, 8, 6), redMaterial);
      add(new THREE.CylinderGeometry(0.012, 0.016, 0.075, 5), brownMaterial, 0.025, 0.135, 0, 0, 0, -0.22);
    } else if (itemId === 19 || itemId === 20 || itemId === 26 || itemId === 27 || itemId === 81 || itemId === 83 || itemId === 84 || itemId === 85) {
      const color = itemId === 19 ? 0xf3d94f : itemId === 20 ? 0xd94847 : itemId === 26 ? 0xe6e3d9 : itemId === 81 ? 0x7088f5 : itemId === 83 ? 0x98613e : itemId === 84 ? 0xd94141 : itemId === 85 ? 0x35884d : 0x5f9c40;
      const plantMaterial = new THREE.MeshLambertMaterial({ color, map: itemId === 27 ? map : null, transparent: itemId === 19 || itemId === 20 || itemId === 26, alphaTest: 0.05, side: THREE.DoubleSide });
      if (itemId === 27) plantMaterial.userData.moddcraftItemTextureId = itemId;
      materials.push(plantMaterial);
      add(new THREE.PlaneGeometry(0.18, 0.28), plantMaterial, 0, 0, 0, 0, 0.0, -0.2);
      add(new THREE.PlaneGeometry(0.18, 0.28), plantMaterial, 0, 0, 0, 0, Math.PI / 2, -0.2);
      add(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 4), brownMaterial, 0, -0.055, 0);
    } else {
      // Faceted 3D mesh for non-block items instead of the old flat-icon cube.
      add(new THREE.DodecahedronGeometry(0.145, 0), iconMaterial, 0, 0, 0, 0.2, 0.35, 0.15);
    }
    root.userData.disposeMaterials = materials;
    return root;
  }
  function disposeDropObject(root: THREE.Group): void {
    const geometries = new Set<THREE.BufferGeometry>();
    root.traverse((object) => { if (object instanceof THREE.Mesh) geometries.add(object.geometry); });
    for (const geometry of geometries) geometry.dispose();
    const materials = root.userData.disposeMaterials as THREE.Material[] | undefined;
    if (materials) for (const material of new Set(materials)) material.dispose();
  }
  function syncFallingSandVisuals(falling: FallingSandView[] = []): void {
    const visible = new Set<string>();
    for (const sand of falling) {
      const key = `${sand.x},${sand.y},${sand.z}`; visible.add(key);
      let mesh = fallingSandMeshes.get(key);
      const fallingBlock = sand.block || 6;
      if (!mesh || mesh.userData.blockType !== fallingBlock) {
        if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); fallingSandMeshes.delete(key); }
        const color = fallingBlock === RED_SAND_BLOCK ? 0xc56e4d : 0xc9b47a;
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.98), new THREE.MeshLambertMaterial({ color }));
        mesh.userData.blockType = fallingBlock;
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = true;
        fallingSandMeshes.set(key, mesh); scene.add(mesh);
      }
      mesh.position.set(sand.x + 0.5, sand.y + 0.5 - Math.max(0, Math.min(1, sand.progress || 0)), sand.z + 0.5);
    }
    for (const [key, mesh] of fallingSandMeshes) {
      if (visible.has(key)) continue;
      scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); fallingSandMeshes.delete(key);
    }
  }

  function syncDrops(drops: DropView[], now: number, dt: number) {
    const visible = new Set<number>();
    for (const drop of drops || []) {
      visible.add(drop.id);
      let entry = dropMeshes.get(drop.id);
      if (!entry || entry.item !== drop.item) {
        if (entry) { scene.remove(entry.root); disposeDropObject(entry.root); dropMeshes.delete(drop.id); }
        const root = makeDropObject(drop.item);
        entry = { root, item: drop.item, lastTarget: new THREE.Vector3(), visualOffset: new THREE.Vector3(), hasTarget: false };
        dropMeshes.set(drop.id, entry); scene.add(root);
      }
      const target = new THREE.Vector3(drop.x, drop.y, drop.z);
      if (!entry.hasTarget) {
        entry.lastTarget.copy(target); entry.visualOffset.set(0, 0, 0); entry.hasTarget = true;
      } else {
        const delta = target.distanceTo(entry.lastTarget);
        if (delta > 0.005 && delta < 2.5) entry.visualOffset.set(entry.root.position.x - target.x, entry.root.position.y - target.y, entry.root.position.z - target.z);
        else if (delta >= 2.5) entry.visualOffset.set(0, 0, 0);
      }
      entry.visualOffset.multiplyScalar(Math.exp(-dt * VISUAL_CORRECTION_RATE));
      entry.root.position.set(target.x + entry.visualOffset.x, target.y + entry.visualOffset.y, target.z + entry.visualOffset.z);
      entry.lastTarget.copy(target);
      const amount = Math.max(1, Math.min(64, Math.floor(drop.count || 1)));
      entry.root.scale.setScalar(0.78 + Math.min(amount, 32) * 0.004);
      entry.root.rotation.set(0.25, now * 0.0016 + drop.id * 0.47, 0.15);
    }
    for (const [id, entry] of dropMeshes) {
      if (visible.has(id)) continue;
      scene.remove(entry.root); disposeDropObject(entry.root); dropMeshes.delete(id);
    }
  }

  function createAnimalMesh(kind: AnimalView['kind']): AnimalMeshEntry {
    const root = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const legs: THREE.Object3D[] = [];
    const addPart = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, leg = false) => {
      const geometry = new THREE.BoxGeometry(w, h, d);
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.84, metalness: 0.0 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      root.add(mesh);
      geometries.push(geometry); materials.push(material);
      if (leg) legs.push(mesh);
      return mesh;
    };
    const legsFor = (color: number, legH: number, side: number, frontZ: number, backZ: number) => {
      const addLegPivot = (x: number, z: number) => {
        const pivot = new THREE.Group();
        pivot.position.set(x, legH, z);
        const geometry = new THREE.BoxGeometry(side, legH, side);
        const material = new THREE.MeshStandardMaterial({ color, roughness: 0.84, metalness: 0.0 });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.y = -legH / 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        pivot.add(mesh); root.add(pivot);
        geometries.push(geometry); materials.push(material); legs.push(pivot);
      };
      // Four leg pivots are located at the hips, so they swing forward/back instead of spinning sideways around their centers.
      addLegPivot(-side * 1.05, frontZ); addLegPivot(side * 1.05, frontZ);
      addLegPivot(-side * 1.05, backZ); addLegPivot(side * 1.05, backZ);
    };
    if (kind === 'pig') {
      addPart(0.70, 0.52, 0.90, 0xe39a9b, 0, 0.68, 0.02);
      addPart(0.38, 0.37, 0.37, 0xe9a7a7, 0, 0.87, -0.55);
      addPart(0.25, 0.18, 0.10, 0xc9797d, 0, 0.78, -0.78);
      addPart(0.12, 0.13, 0.11, 0x292020, -0.07, 0.79, -0.835);
      addPart(0.12, 0.13, 0.11, 0x292020, 0.07, 0.79, -0.835);
      addPart(0.12, 0.18, 0.13, 0xd98b8e, -0.13, 1.08, -0.52);
      addPart(0.12, 0.18, 0.13, 0xd98b8e, 0.13, 1.08, -0.52);
      legsFor(0xb87578, 0.34, 0.15, -0.28, 0.31);
    } else if (kind === 'cow') {
      addPart(0.84, 0.72, 1.02, 0xe8e5d9, 0, 0.76, 0.03);
      addPart(0.05, 0.38, 0.34, 0x5b4638, -0.426, 0.76, 0.16);
      addPart(0.05, 0.30, 0.28, 0x5b4638, 0.426, 0.77, -0.18);
      addPart(0.40, 0.42, 0.40, 0xd2c4ae, 0, 0.97, -0.62);
      addPart(0.30, 0.20, 0.15, 0x9b7a64, 0, 0.83, -0.86);
      addPart(0.08, 0.13, 0.08, 0xb6a077, -0.17, 1.24, -0.55);
      addPart(0.08, 0.13, 0.08, 0xb6a077, 0.17, 1.24, -0.55);
      addPart(0.075, 0.07, 0.04, 0x292929, -0.115, 1.01, -0.825);
      addPart(0.075, 0.07, 0.04, 0x292929, 0.115, 1.01, -0.825);
      legsFor(0x4a4037, 0.48, 0.17, -0.34, 0.35);
    } else if (kind === 'sheep') {
      addPart(0.78, 0.70, 0.92, 0xe9e5da, 0, 0.72, 0.02);
      addPart(0.37, 0.36, 0.37, 0xd2bfa4, 0, 0.91, -0.57);
      addPart(0.25, 0.08, 0.06, 0x282828, 0, 0.91, -0.765);
      addPart(0.07, 0.07, 0.04, 0x252525, -0.11, 0.98, -0.75);
      addPart(0.07, 0.07, 0.04, 0x252525, 0.11, 0.98, -0.75);
      legsFor(0x77736b, 0.35, 0.14, -0.30, 0.31);
    } else if (kind === 'rabbit') {
      addPart(0.40, 0.34, 0.48, 0xb8a58c, 0, 0.42, 0.03);
      addPart(0.28, 0.27, 0.27, 0xd2c0a8, 0, 0.61, -0.25);
      addPart(0.09, 0.36, 0.08, 0xb8a58c, -0.08, 0.91, -0.28);
      addPart(0.09, 0.32, 0.08, 0xb8a58c, 0.08, 0.89, -0.27);
      addPart(0.05, 0.05, 0.04, 0x222222, -0.07, 0.64, -0.393);
      addPart(0.05, 0.05, 0.04, 0x222222, 0.07, 0.64, -0.393);
      addPart(0.08, 0.07, 0.07, 0xd98792, 0, 0.55, -0.40);
      legsFor(0x8c7b68, 0.24, 0.085, -0.14, 0.16);
    } else if (kind === 'fox') {
      addPart(0.52, 0.43, 0.72, 0xd87932, 0, 0.58, 0.06);
      addPart(0.34, 0.34, 0.38, 0xe17e35, 0, 0.82, -0.39);
      addPart(0.23, 0.19, 0.23, 0xf5ead7, 0, 0.69, -0.64);
      addPart(0.11, 0.12, 0.08, 0x202020, -0.09, 0.88, -0.54);
      addPart(0.11, 0.12, 0.08, 0x202020, 0.09, 0.88, -0.54);
      addPart(0.11, 0.20, 0.12, 0xd87932, -0.12, 1.05, -0.44);
      addPart(0.11, 0.20, 0.12, 0xd87932, 0.12, 1.05, -0.44);
      addPart(0.24, 0.24, 0.42, 0xd87932, 0, 0.53, 0.57);
      addPart(0.21, 0.20, 0.22, 0xf5ead7, 0, 0.53, 0.83);
      legsFor(0x6d482f, 0.36, 0.11, -0.24, 0.26);
    } else if (kind === 'wolf') {
      addPart(0.55, 0.48, 0.82, 0x77736b, 0, 0.62, 0.08);
      addPart(0.36, 0.35, 0.38, 0x85817a, 0, 0.88, -0.48);
      addPart(0.25, 0.18, 0.24, 0xd2c6b5, 0, 0.76, -0.73);
      addPart(0.10, 0.22, 0.10, 0x716c66, -0.12, 1.14, -0.49);
      addPart(0.10, 0.22, 0.10, 0x716c66, 0.12, 1.14, -0.49);
      addPart(0.07, 0.07, 0.04, 0x1e2022, -0.09, 0.92, -0.68);
      addPart(0.07, 0.07, 0.04, 0x1e2022, 0.09, 0.92, -0.68);
      legsFor(0x57534f, 0.38, 0.12, -0.25, 0.29);
    } else if (kind === 'deer') {
      addPart(0.48, 0.70, 0.90, 0x98663d, 0, 0.92, 0.04);
      addPart(0.25, 0.50, 0.25, 0xa5764b, 0, 1.32, -0.48);
      addPart(0.28, 0.28, 0.28, 0x9b6f45, 0, 1.56, -0.55);
      addPart(0.06, 0.38, 0.06, 0xb89b6b, -0.13, 1.92, -0.53);
      addPart(0.06, 0.38, 0.06, 0xb89b6b, 0.13, 1.92, -0.53);
      addPart(0.08, 0.07, 0.05, 0x251f1b, -0.08, 1.60, -0.69);
      addPart(0.08, 0.07, 0.05, 0x251f1b, 0.08, 1.60, -0.69);
      legsFor(0x77502e, 0.52, 0.10, -0.32, 0.36);
    } else if (kind === 'goat') {
      addPart(0.66, 0.58, 0.86, 0x8c6543, 0, 0.72, 0.05);
      addPart(0.35, 0.40, 0.36, 0x9b754f, 0, 1.05, -0.49);
      addPart(0.24, 0.16, 0.18, 0xd1b28a, 0, 0.92, -0.72);
      addPart(0.055, 0.24, 0.055, 0xe3d5ad, -0.13, 1.37, -0.45);
      addPart(0.055, 0.24, 0.055, 0xe3d5ad, 0.13, 1.37, -0.45);
      addPart(0.055, 0.065, 0.035, 0x221b18, -0.09, 1.09, -0.675);
      addPart(0.055, 0.065, 0.035, 0x221b18, 0.09, 1.09, -0.675);
      addPart(0.12, 0.15, 0.12, 0x6e4933, 0, 0.78, -0.31);
      legsFor(0x5c422f, 0.42, 0.13, -0.30, 0.34);
    } else if (kind === 'frog') {
      addPart(0.56, 0.26, 0.57, 0x4f9d43, 0, 0.40, 0.05);
      addPart(0.43, 0.25, 0.38, 0x63b94c, 0, 0.53, -0.24);
      addPart(0.12, 0.12, 0.11, 0x70c952, -0.14, 0.69, -0.30);
      addPart(0.12, 0.12, 0.11, 0x70c952, 0.14, 0.69, -0.30);
      addPart(0.07, 0.07, 0.06, 0xefffbc, -0.14, 0.70, -0.36);
      addPart(0.07, 0.07, 0.06, 0xefffbc, 0.14, 0.70, -0.36);
      addPart(0.035, 0.045, 0.035, 0x202b20, -0.14, 0.70, -0.39);
      addPart(0.035, 0.045, 0.035, 0x202b20, 0.14, 0.70, -0.39);
      addPart(0.25, 0.035, 0.06, 0x315b2b, 0, 0.47, -0.44);
      legsFor(0x438a3a, 0.16, 0.13, -0.18, 0.20);
    } else if (kind === 'duck') {
      addPart(0.43, 0.35, 0.60, 0xe7d6a6, 0, 0.45, 0.04);
      addPart(0.25, 0.25, 0.25, 0xf0e7c9, 0, 0.69, -0.28);
      addPart(0.17, 0.08, 0.16, 0xd78b31, 0, 0.64, -0.48);
      addPart(0.045, 0.055, 0.035, 0x22211d, -0.075, 0.72, -0.385);
      addPart(0.045, 0.055, 0.035, 0x22211d, 0.075, 0.72, -0.385);
      addPart(0.12, 0.19, 0.36, 0xd6c18f, -0.23, 0.48, 0.08);
      addPart(0.12, 0.19, 0.36, 0xd6c18f, 0.23, 0.48, 0.08);
      addPart(0.08, 0.20, 0.07, 0xd17d28, -0.10, 0.14, -0.07);
      addPart(0.08, 0.20, 0.07, 0xd17d28, 0.10, 0.14, 0.18);
    } else if (kind === 'penguin') {
      addPart(0.42, 0.60, 0.39, 0x20252c, 0, 0.54, 0.02);
      addPart(0.29, 0.40, 0.055, 0xf3f2ec, 0, 0.47, -0.205);
      addPart(0.29, 0.30, 0.29, 0x20252c, 0, 0.89, -0.12);
      addPart(0.18, 0.085, 0.14, 0xe89a38, 0, 0.81, -0.31);
      addPart(0.045, 0.05, 0.025, 0xf9f3d9, -0.075, 0.91, -0.266);
      addPart(0.045, 0.05, 0.025, 0xf9f3d9, 0.075, 0.91, -0.266);
      addPart(0.12, 0.23, 0.33, 0x333a44, -0.25, 0.53, 0.05);
      addPart(0.12, 0.23, 0.33, 0x333a44, 0.25, 0.53, 0.05);
      addPart(0.13, 0.07, 0.20, 0xe89a38, -0.10, 0.17, -0.02);
      addPart(0.13, 0.07, 0.20, 0xe89a38, 0.10, 0.17, -0.02);
    } else if (kind === 'seal') {
      addPart(0.64, 0.34, 0.94, 0x727b83, 0, 0.37, 0.02);
      addPart(0.37, 0.32, 0.36, 0x899198, 0, 0.53, -0.53);
      addPart(0.22, 0.12, 0.15, 0x575f66, 0, 0.43, -0.76);
      addPart(0.045, 0.045, 0.035, 0x1a1c1e, -0.08, 0.60, -0.68);
      addPart(0.045, 0.045, 0.035, 0x1a1c1e, 0.08, 0.60, -0.68);
      addPart(0.22, 0.08, 0.33, 0x68717a, -0.28, 0.25, 0.12);
      addPart(0.22, 0.08, 0.33, 0x68717a, 0.28, 0.25, 0.12);
      addPart(0.24, 0.08, 0.28, 0x646c73, -0.13, 0.23, 0.49);
      addPart(0.24, 0.08, 0.28, 0x646c73, 0.13, 0.23, 0.49);
    } else if (kind === 'reindeer') {
      addPart(0.52, 0.68, 0.86, 0x8b5c35, 0, 0.83, 0.04);
      addPart(0.24, 0.54, 0.24, 0x976741, 0, 1.25, -0.46);
      addPart(0.29, 0.30, 0.29, 0x95623a, 0, 1.57, -0.53);
      addPart(0.18, 0.12, 0.13, 0x5a3927, 0, 1.44, -0.73);
      addPart(0.055, 0.42, 0.055, 0x9a754c, -0.14, 1.93, -0.50);
      addPart(0.055, 0.42, 0.055, 0x9a754c, 0.14, 1.93, -0.50);
      addPart(0.20, 0.055, 0.055, 0x9a754c, -0.21, 2.10, -0.50);
      addPart(0.20, 0.055, 0.055, 0x9a754c, 0.21, 2.10, -0.50);
      addPart(0.05, 0.07, 0.035, 0x241a14, -0.09, 1.61, -0.69);
      addPart(0.05, 0.07, 0.035, 0x241a14, 0.09, 1.61, -0.69);
      legsFor(0x684528, 0.48, 0.10, -0.30, 0.34);
    } else if (kind === 'bear') {
      addPart(0.92, 0.95, 1.10, 0x62452f, 0, 0.92, 0.03);
      addPart(0.56, 0.56, 0.55, 0x76553a, 0, 1.45, -0.50);
      addPart(0.34, 0.25, 0.30, 0x34251c, 0, 1.30, -0.82);
      addPart(0.15, 0.15, 0.13, 0x241a14, -0.17, 1.53, -0.73);
      addPart(0.15, 0.15, 0.13, 0x241a14, 0.17, 1.53, -0.73);
      addPart(0.17, 0.18, 0.14, 0x62452f, -0.22, 1.82, -0.49);
      addPart(0.17, 0.18, 0.14, 0x62452f, 0.22, 1.82, -0.49);
      legsFor(0x493322, 0.48, 0.22, -0.37, 0.37);
    } else if (kind === 'owl') {
      addPart(0.48, 0.53, 0.45, 0x8a6747, 0, 0.48, 0.03);
      addPart(0.42, 0.39, 0.39, 0xa1815d, 0, 0.80, -0.12);
      addPart(0.16, 0.16, 0.08, 0xf1e4b9, -0.12, 0.83, -0.34);
      addPart(0.16, 0.16, 0.08, 0xf1e4b9, 0.12, 0.83, -0.34);
      addPart(0.07, 0.07, 0.05, 0x202020, -0.12, 0.83, -0.40);
      addPart(0.07, 0.07, 0.05, 0x202020, 0.12, 0.83, -0.40);
      addPart(0.11, 0.12, 0.12, 0xc99a38, 0, 0.69, -0.36);
      addPart(0.12, 0.26, 0.36, 0x76553a, -0.26, 0.48, 0.06);
      addPart(0.12, 0.26, 0.36, 0x76553a, 0.26, 0.48, 0.06);
      legsFor(0x60462f, 0.20, 0.09, -0.13, 0.16);
    } else if (kind === 'turtle') {
      addPart(0.62, 0.18, 0.72, 0x6c9a56, 0, 0.27, 0.04);
      addPart(0.61, 0.28, 0.65, 0x496b38, 0, 0.43, 0.05);
      addPart(0.49, 0.09, 0.52, 0x7c984b, 0, 0.58, 0.04);
      addPart(0.22, 0.19, 0.23, 0x78a45a, 0, 0.35, -0.47);
      addPart(0.05, 0.06, 0.035, 0xf3f1ce, -0.075, 0.39, -0.57);
      addPart(0.05, 0.06, 0.035, 0xf3f1ce, 0.075, 0.39, -0.57);
      addPart(0.026, 0.034, 0.022, 0x24291d, -0.075, 0.39, -0.593);
      addPart(0.026, 0.034, 0.022, 0x24291d, 0.075, 0.39, -0.593);
      addPart(0.19, 0.09, 0.24, 0x5f8746, -0.34, 0.18, -0.20);
      addPart(0.19, 0.09, 0.24, 0x5f8746, 0.34, 0.18, -0.20);
      addPart(0.19, 0.09, 0.24, 0x5f8746, -0.34, 0.18, 0.25);
      addPart(0.19, 0.09, 0.24, 0x5f8746, 0.34, 0.18, 0.25);
    } else {
      addPart(0.46, 0.44, 0.49, 0xf0eee5, 0, 0.52, 0.02);
      addPart(0.25, 0.25, 0.25, 0xf3f0e8, 0, 0.83, -0.23);
      addPart(0.16, 0.10, 0.13, 0xe5a634, 0, 0.78, -0.39);
      addPart(0.10, 0.12, 0.10, 0xc94144, 0, 1.00, -0.22);
      addPart(0.05, 0.06, 0.035, 0x202020, -0.07, 0.86, -0.354);
      addPart(0.05, 0.06, 0.035, 0x202020, 0.07, 0.86, -0.354);
      legsFor(0xd89a2e, 0.25, 0.07, -0.02, 0.12);
    }
    return {
      root, kind, materials, geometries, legs,
      baseColors: materials.map((material) => (material as THREE.MeshStandardMaterial).color.getHex()),
      navHeading: null, lastNavAt: -10000, behavior: createMobBehaviorController(),
      deathStartedAt: -1, deathSequenceActive: false, deathEffectSpawned: false,
      deathOrigin: new THREE.Vector3(), deathDirection: 1, deathYaw: 0, deathEventId: -1,
    };
  }

  const seenAnimalDeathEvents = new Set<number>();
  const animalDeathEventOrder: number[] = [];

  function releaseAnimalMesh(id: number, entry: AnimalMeshEntry): void {
    scene.remove(entry.root);
    for (const geometry of entry.geometries) geometry.dispose();
    for (const material of entry.materials) material.dispose();
    animalMeshes.delete(id);
    animalSteering.delete(id);
  }

  function beginAnimalDeath(entry: AnimalMeshEntry, event: AnimalDeathView, now: number): void {
    entry.deathStartedAt = now;
    entry.deathSequenceActive = true;
    entry.deathEffectSpawned = false;
    entry.deathOrigin.set(event.x, event.y, event.z);
    entry.deathYaw = event.yaw || 0;
    entry.deathEventId = event.eventId;
    entry.deathDirection = ((event.animalId * 1103515245 + 12345) & 1) === 0 ? -1 : 1;
    entry.root.position.copy(entry.deathOrigin);
    entry.root.rotation.set(0, -entry.deathYaw, 0);
    entry.root.scale.set(1, 1, 1);
    entry.root.visible = true;
    animalSteering.delete(event.animalId);
  }

  function updateAnimalDeath(entry: AnimalMeshEntry, now: number): boolean {
    if (!entry.deathSequenceActive) return false;
    const elapsed = Math.max(0, now - entry.deathStartedAt);
    const fallDuration = 540;
    const disappearAt = 1010;
    const sequenceEnd = 1370;
    const origin = entry.deathOrigin;
    if (elapsed < fallDuration) {
      const t = Math.max(0, Math.min(1, elapsed / fallDuration));
      const eased = t * t * (3 - 2 * t);
      entry.root.visible = true;
      entry.root.position.set(origin.x, origin.y + Math.sin(t * Math.PI) * 0.08, origin.z);
      entry.root.rotation.set(0.12 * eased, -entry.deathYaw, entry.deathDirection * 1.38 * eased);
      entry.root.scale.set(1, 1 - 0.04 * eased, 1);
      for (const material of entry.materials) (material as THREE.MeshStandardMaterial).color.setHex(0xb9282e);
      return true;
    }
    if (elapsed < disappearAt) {
      const t = Math.max(0, Math.min(1, (elapsed - fallDuration) / (disappearAt - fallDuration)));
      const remain = Math.max(0.015, 1 - t);
      entry.root.visible = true;
      entry.root.position.set(origin.x, origin.y - t * 0.18, origin.z);
      entry.root.rotation.set(0.12, -entry.deathYaw, entry.deathDirection * 1.38);
      entry.root.scale.set(remain * 0.98, remain, remain * 0.98);
      for (const material of entry.materials) (material as THREE.MeshStandardMaterial).color.setHex(0xb9282e);
      return true;
    }
    entry.root.visible = false;
    if (!entry.deathEffectSpawned) {
      spawnDeathParticles(`animal:${entry.deathEventId}`, new THREE.Vector3(origin.x, origin.y + 0.52, origin.z));
      entry.deathEffectSpawned = true;
    }
    return elapsed < sequenceEnd;
  }

  function syncAnimals(animals: AnimalView[], animalDeaths: AnimalDeathView[], cameraX: number, cameraZ: number, dt: number) {
    const visible = new Set<number>();
    const now = performance.now();
    const animationTime = now * 0.009;

    // Consume explicit kill events replicated by the authoritative simulation. This avoids
    // mistaking distant/despawned wildlife for a death and makes every client play one sequence.
    for (const event of animalDeaths || []) {
      if (seenAnimalDeathEvents.has(event.eventId)) continue;
      seenAnimalDeathEvents.add(event.eventId);
      animalDeathEventOrder.push(event.eventId);
      if (animalDeathEventOrder.length > 256) {
        const expired = animalDeathEventOrder.shift();
        if (expired !== undefined) seenAnimalDeathEvents.delete(expired);
      }
      const distanceSquared = (event.x - cameraX) ** 2 + (event.z - cameraZ) ** 2;
      if (distanceSquared > 100 ** 2) continue;
      let entry = animalMeshes.get(event.animalId);
      if (!entry || entry.kind !== event.kind) {
        if (entry) releaseAnimalMesh(event.animalId, entry);
        entry = createAnimalMesh(event.kind);
        animalMeshes.set(event.animalId, entry);
        scene.add(entry.root);
        requestShadowRefresh();
      }
      beginAnimalDeath(entry, event, now);
    }

    for (const animal of animals || []) {
      visible.add(animal.id);
      let entry = animalMeshes.get(animal.id);
      if (entry?.deathSequenceActive) continue;
      if (!entry || entry.kind !== animal.kind) {
        if (entry) releaseAnimalMesh(animal.id, entry);
        entry = createAnimalMesh(animal.kind);
        animalMeshes.set(animal.id, entry);
        scene.add(entry.root);
        requestShadowRefresh();
      }
      let agent = animalSteering.get(animal.id);
      if (!agent) {
        const target = new YukaVector3(animal.x, animal.y, animal.z);
        const vehicle = new Vehicle();
        vehicle.position.set(animal.x, animal.y, animal.z);
        vehicle.velocity.set(animal.dirX * Math.max(0.2, animal.speed), 0, animal.dirZ * Math.max(0.2, animal.speed));
        vehicle.maxSpeed = 2.15;
        vehicle.maxForce = 14;
        const arrive = new ArriveBehavior();
        arrive.target = target;
        arrive.deceleration = 1.15;
        arrive.tolerance = 0.025;
        vehicle.steering.add(arrive);
        agent = { vehicle, target, arrive };
        animalSteering.set(animal.id, agent);
      }

      const distanceToCameraSquared = (animal.x - cameraX) ** 2 + (animal.z - cameraZ) ** 2;
      entry.root.visible = distanceToCameraSquared <= 90 ** 2;
      const vehicle = agent.vehicle;
      // Steering remains a visual heading hint. The server's replicated position stays authoritative.
      const directTarget = { x: animal.x + animal.dirX * 5, y: animal.y, z: animal.z + animal.dirZ * 5 };
      if (distanceToCameraSquared <= 18 * 18 && now - entry.lastNavAt > 420 && animal.speed > 0.05) {
        const candidate = navigationHeading({ x: animal.x, y: animal.y + 0.08, z: animal.z }, directTarget);
        if (candidate) {
          const agreement = candidate.x * animal.dirX + candidate.z * animal.dirZ;
          entry.navHeading = agreement > 0.25 ? candidate : null;
        } else entry.navHeading = null;
        entry.lastNavAt = now;
      }
      const headingX = entry.navHeading ? animal.dirX * 0.72 + entry.navHeading.x * 0.28 : animal.dirX;
      const headingZ = entry.navHeading ? animal.dirZ * 0.72 + entry.navHeading.z * 0.28 : animal.dirZ;
      agent.target.set(animal.x + headingX * Math.max(0.1, animal.speed) * 0.28, animal.y, animal.z + headingZ * Math.max(0.1, animal.speed) * 0.28);
      vehicle.position.set(animal.x, animal.y, animal.z);
      vehicle.velocity.set(headingX * Math.max(0, animal.speed), 0, headingZ * Math.max(0, animal.speed));
      vehicle.maxSpeed = Math.max(0.1, animal.speed + 0.35);
      vehicle.maxForce = 14;
      vehicle.update(Math.min(0.05, Math.max(0.001, dt)));
      entry.root.position.set(animal.x, animal.y, animal.z);
      if (animal.speed > 0.05 && Math.abs(headingX) + Math.abs(headingZ) > 0.01) {
        entry.root.rotation.y = Math.atan2(-headingX, -headingZ);
      } else if (Math.abs(vehicle.velocity.x) + Math.abs(vehicle.velocity.z) > 0.08) {
        entry.root.rotation.y = Math.atan2(-vehicle.velocity.x, -vehicle.velocity.z);
      }
      const hurt = (animal.hurtTicks || 0) > 0;
      for (let i = 0; i < entry.materials.length; i++) (entry.materials[i] as THREE.MeshStandardMaterial).color.setHex(hurt ? 0xff2828 : entry.baseColors[i]);
      const visualIntent = entry.behavior.update(animal.hurtTicks || 0, animal.speed);
      const moving = visualIntent !== 'idle';
      const stride = moving ? Math.sin(animationTime + animal.id) * (visualIntent === 'flee' ? 0.48 : 0.36) : 0;
      for (let i = 0; i < entry.legs.length; i++) entry.legs[i].rotation.x = stride * ((i === 0 || i === 3) ? 1 : -1);
    }
    for (const [id, entry] of animalMeshes) {
      if (entry.deathSequenceActive) {
        updateAnimalDeath(entry, now);
        if (now - entry.deathStartedAt >= 1370) releaseAnimalMesh(id, entry);
        continue;
      }
      if (visible.has(id)) continue;
      releaseAnimalMesh(id, entry);
    }
  }

  function syncAvatars(players: Record<string, PlayerView>, localPlayerId: string, dt: number, now: number, showLocal = false, localBodyYaw = Number.NaN, localCameraYaw = Number.NaN) {
    for (const [id, avatar] of avatars) {
      if (id in players && (id !== localPlayerId || showLocal) && !(id === localPlayerId && players[id]?.dead)) continue;
      scene.remove(avatar.root);
      for (const material of avatar.materials) material.dispose();
      avatar.nameTexture.dispose();
      for (const geometry of avatar.geometries) geometry.dispose();
      avatars.delete(id);
    }

    for (const id of Object.keys(players).sort()) {
      if (id === localPlayerId && !showLocal) continue;
      const p = players[id];
      if (id === localPlayerId && p.dead) continue;
      let avatar = avatars.get(id);
      if (!avatar) {
        avatar = createAvatar(id);
        avatars.set(id, avatar);
        scene.add(avatar.root);
        requestShadowRefresh();
      }
      const target = new THREE.Vector3(p.x, p.y, p.z);
      const heldIndex = Math.max(0, Math.min(8, Math.trunc(p.selected || 0)));
      const heldId = (p.slots?.[heldIndex] || 0) > 0 && (p.counts?.[heldIndex] || 0) > 0 ? p.slots![heldIndex] : 0;
      syncAvatarHeldItem(avatar, heldId);
      if (updateAvatarDeath(avatar, p, id, now)) continue;
      // The modd.io SDK already interpolates remote state between room ticks.
      // Do not layer another position smoother over that delayed stream.
      avatar.root.visible = true;
      avatar.root.scale.set(1, p.crouching ? 0.82 : 1, 1);
      avatar.root.position.copy(target);
      if (p.name && p.name !== avatar.nameText) {
        const nameCanvas = avatar.nameTexture.image as HTMLCanvasElement; const ctx = nameCanvas.getContext('2d');
        if (ctx) { ctx.clearRect(0, 0, nameCanvas.width, nameCanvas.height); ctx.fillStyle = 'rgba(10,15,20,0.72)'; ctx.beginPath(); ctx.roundRect(10, 10, 492, 76, 18); ctx.fill(); ctx.font = 'bold 42px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 4; ctx.strokeText(p.name.slice(0, 20), 256, 49, 460); ctx.fillText(p.name.slice(0, 20), 256, 49, 460); avatar.nameTexture.needsUpdate = true; avatar.nameText = p.name; }
      }
      const cooldownNow = p.attackCooldown || 0;
      if (cooldownNow > avatar.lastAttackCooldown + 2) avatar.punchTimer = 0.24;
      avatar.lastAttackCooldown = cooldownNow; avatar.punchTimer = Math.max(0, avatar.punchTimer - dt);
      avatar.head.rotation.x = Math.max(-0.72, Math.min(0.72, -(p.pitch || 0) * 0.62));
      let bodyYaw = p.yaw;
      if (id === localPlayerId && showLocal && Number.isFinite(localBodyYaw) && Number.isFinite(localCameraYaw)) {
        bodyYaw = localBodyYaw;
        const relativeYaw = Math.atan2(Math.sin(localCameraYaw - localBodyYaw), Math.cos(localCameraYaw - localBodyYaw));
        avatar.head.rotation.y = Math.max(-0.92, Math.min(0.92, -relativeYaw));
      } else {
        avatar.head.rotation.y = 0;
      }
      avatar.root.rotation.x = 0;
      avatar.root.rotation.z = 0;
      avatar.lastTarget.copy(target);
      avatar.visualOffset.set(0, 0, 0);
      avatar.hasTarget = true;
      avatar.lastNotice = p.notice || '';
      const hurt = (p.hurtTicks || 0) > 0;
      for (let i = 0; i < avatar.materials.length; i++) (avatar.materials[i] as THREE.MeshStandardMaterial).color.setHex(hurt ? 0xff2828 : avatar.baseColors[i]);
      // Keep the shortest angular path, but do not add a second exponential rotation delay.
      const desiredYaw = -bodyYaw;
      const yawDelta = Math.atan2(Math.sin(desiredYaw - avatar.root.rotation.y), Math.cos(desiredYaw - avatar.root.rotation.y));
      avatar.root.rotation.y += yawDelta;
      const movement = p.move ? Math.min(1, Math.hypot(p.move[0], p.move[1])) : 0;
      const walking = movement > 0.04 && p.grounded !== false ? movement : 0;
      const airborne = p.grounded === false ? 1 : 0;
      avatar.walkPhase += dt * (5 + walking * (p.sprinting ? 13 : 9));
      const stride = Math.sin(avatar.walkPhase) * 0.58 * walking;
      avatar.leftLeg.rotation.x = stride + airborne * 0.15;
      avatar.rightLeg.rotation.x = -stride - airborne * 0.15;
      const punch = avatar.punchTimer > 0 ? Math.sin((1 - avatar.punchTimer / 0.24) * Math.PI) : 0;
      avatar.leftArm.rotation.x = -stride * 0.7 - airborne * 0.32;
      avatar.rightArm.rotation.x = stride * 0.7 - airborne * 0.32 - punch * 1.35;
      if (p.air !== undefined && p.air < 300) { avatar.leftArm.rotation.x -= 0.18; avatar.rightArm.rotation.x -= 0.18; avatar.leftLeg.rotation.x *= 0.45; avatar.rightLeg.rotation.x *= 0.45; }
    }
  }

  function updateLocalDeathAvatar(self: PlayerView, playerId: string, now: number): void {
    if (self.dead && !localDeathAvatar) {
      localDeathAvatar = createAvatar(playerId);
      scene.add(localDeathAvatar.root);
    }
    if (!localDeathAvatar) return;
    if (self.dead || localDeathAvatar.deathSequenceActive) {
      const handled = updateAvatarDeath(localDeathAvatar, self, playerId, now);
      if (!self.dead && !handled) localDeathAvatar.root.visible = false;
    } else {
      // The local player is first-person while alive; the extra avatar only exists for death FX.
      localDeathAvatar.root.visible = false;
    }
  }

  function updateTargetOutline(state: RenderState, self: PlayerView, now: number): void {
    if (isVoxolithActivePrimary()) {
      targetOutline.visible = false;
      return;
    }
    if (now - lastBlockRaycastAt < 33) return;
    lastBlockRaycastAt = now;
    blockRaycastFrame++;
    if (self.craftingTableOpen) {
      targetOutline.visible = false;
      return;
    }
    // updateVisibleChunkMeshes() has already refreshed camera matrices and this reusable list.
    blockRaycaster.setFromCamera(blockRayNdc, camera);
    const hits = blockRaycaster.intersectObjects(visibleChunkRaycastCandidates, false);
    const hit = hits[0];
    if (!hit?.face) {
      targetOutline.visible = false;
      return;
    }
    // Move slightly inside the hit normal before flooring so every face resolves to
    // the voxel that produced it, including negative coordinates and chunk seams.
    const normal = hit.face.normal;
    const bx = Math.floor(hit.point.x - normal.x * 0.003);
    const by = Math.floor(hit.point.y - normal.y * 0.003);
    const bz = Math.floor(hit.point.z - normal.z * 0.003);
    const blockId = getWorldBlock(state, bx, by, bz);
    if (!blockId || blockId === WATER_BLOCK) {
      targetOutline.visible = false;
      return;
    }
    targetOutline.position.set(bx + 0.5, by + 0.5, bz + 0.5);
    targetOutline.visible = true;
  }

  function renderAdaptiveFallbackFrame(dt: number): void {
    // Low skips full-screen post-processing. Medium/High use the regular composer; Ultra/Extreme
    // use the SSR composer on the WebGL renderer when reflections and post-processing are enabled.
    if (shouldUseAdvancedSsrPipeline() && advancedComposer && !advancedComposerFailed) {
      refreshSsrWaterTargets(performance.now());
      try { advancedComposer.render(dt); return; }
      catch (error) { advancedComposerFailed = true; console.warn('Moddcraft: Ultra SSR pipeline failed; using the stable Three.js post-processing chain.', error); }
    }
    if (!manualPostProcessingEnabled || composerFailed || activeQualityTier === 0) {
      if (rendererMode === 'threejs') {
        scene.background = skyColor;
        renderer.setClearColor(skyColor, 1);
        blockMaterial.colorWrite = true;
        if (canvas.style.opacity !== '1') canvas.style.opacity = '1';
      }
      renderer.render(scene, camera);
      return;
    }
    try {
      composer.render(dt);
    } catch (error) {
      composerFailed = true;
      console.warn('Moddcraft: adaptive post-processing failed; drawing the Three.js scene directly.', error);
      if (rendererMode === 'threejs') {
        scene.background = skyColor;
        renderer.setClearColor(skyColor, 1);
        blockMaterial.colorWrite = true;
        if (canvas.style.opacity !== '1') canvas.style.opacity = '1';
      }
      renderer.render(scene, camera);
    }
  }

  function draw(state: RenderState, localPlayerId: string, localLook?: LookAngles) {
    resize();
    // Recovery guard: in stable Three.js/WebGL mode, stale overlay state must never cover or
    // turn transparent the main canvas. Experimental renderers only take over after manual selection.
    if (rendererMode === 'threejs') {
      setThreeWebGpuCanvasVisible(false, false);
      if (canvas.style.display === 'none') canvas.style.display = 'block';
      if (canvas.style.opacity !== '1') canvas.style.opacity = '1';
      const staleVoxolithCanvas = document.getElementById('moddcraft-webgpu-terrain') as HTMLCanvasElement | null;
      if (staleVoxolithCanvas && staleVoxolithCanvas.style.display !== 'none') staleVoxolithCanvas.style.display = 'none';
    }
    if (!state?.players || !Number.isFinite(state.worldSeed)) return;
    const self = state.players[localPlayerId];
    if (!self) return;
    drawFrameNumber++;
    const now = performance.now();
    syncChunks(state, self.x, self.z);

    // Do not initialize the extra WebGPU context in the background. It starts only after the
    // player explicitly selects Three.js WebGPU in Settings; Voxolith is a separate manual mode.
    if (threeWebGpuFallbackAllowed && !threeWebGpuInitStarted && !threeWebGpuReady && !threeWebGpuFailed &&
        !isVoxolithActivePrimary() && now - threeWebGpuEligibleSince > 10500) {
      void initializeThreeWebGpuFallback();
    }
    const snapshotConsumerReady = wantsVoxolithSnapshots();
    if (now - lastVoxolithSnapshotAt > (snapshotConsumerReady ? 450 : 1400)) {
      lastVoxolithSnapshotAt = now;
      // Re-check WebGPU capability separately from snapshot interest. An enabled host may be
      // waiting for its adapter/device, but it must receive bootstrap chunks while initializing.
      voxolithBridgeStatus = getVoxolithBridgeStatus();
      if (snapshotConsumerReady || voxolithBridgeStatus.available) {
      const centerCx = Math.floor(self.x / CHUNK), centerCz = Math.floor(self.z / CHUNK);
      const snapshotChunks: VoxolithSnapshot['chunks'] = [];
      // Broaden the host window so an experimental WebGPU/Voxolith renderer has sufficient
      // terrain around the camera. This is only copied when a host advertises support.
      const snapshotRadius = isVoxolithActivePrimary() ? (activeQualityTier === 0 ? 1 : activeQualityTier === 1 ? 2 : 3) : 1;
      const addSnapshotChunk = (key: string, cx: number, cz: number, base: Uint8Array): void => {
        if (Math.abs(cx - centerCx) > snapshotRadius || Math.abs(cz - centerCz) > snapshotRadius) return;
        const version = Math.round(state.chunkVersions?.[key] || 0);
        const signature = chunkEditSignature(state, key);
        let entry = chunkData.get(key);
        if (!entry || entry.version !== version || entry.signature !== signature) {
          const blocks = signature ? base.slice() : base;
          if (signature) applyTerrainModifications(blocks, cx, cz, state.modifiedChunks);
          entry = { blocks, version, signature };
          chunkData.set(key, entry);
        }
        if (entry.blocks.length === CHUNK * WORLD_H * CHUNK) {
          snapshotChunks.push({ cx, cz, blocks: entry.blocks, revision: entry.version, editSignature: entry.signature });
        }
      };
      // Include both effective data and immutable base chunks. The mesh worker intentionally
      // populates baseChunkData first, so depending only on chunkData can starve the WebGPU
      // host before/after a cache prune. This path never generates new terrain synchronously.
      const snapshotKeys = new Set<string>();
      for (const [key, entry] of chunkData) {
        const [cx, cz] = key.split(',').map(Number);
        if (Math.abs(cx - centerCx) <= snapshotRadius && Math.abs(cz - centerCz) <= snapshotRadius) {
          addSnapshotChunk(key, cx, cz, baseChunkData.get(key) || entry.blocks);
          snapshotKeys.add(key);
        }
      }
      for (const [key, base] of baseChunkData) {
        if (snapshotKeys.has(key)) continue;
        const [cx, cz] = key.split(',').map(Number);
        addSnapshotChunk(key, cx, cz, base);
        snapshotKeys.add(key);
      }
      for (const [key, base] of generatedChunkPrefetch) {
        if (snapshotKeys.has(key)) continue;
        const [cx, cz] = key.split(',').map(Number);
        addSnapshotChunk(key, cx, cz, base);
        snapshotKeys.add(key);
      }
      // Guaranteed bootstrap: asynchronous mesh/cache workers must not be the only path that
      // can provide the player's actual chunk to WebGPU. A correctly-sized zero-filled cache
      // allocation is not a valid generated chunk, so validate the emitted payload itself.
      const expectedChunkBytes = CHUNK * WORLD_H * CHUNK;
      const centerHasVoxel = (blocks: Uint8Array): boolean => {
        // A generated Moddcraft chunk always contains bedrock; all-zero data means an unfinished/corrupt cache slot.
        for (let i = 0; i < blocks.length; i++) if (blocks[i] !== 0) return true;
        return false;
      };
      const centerSnapshotIndex = () => snapshotChunks.findIndex((chunk) => chunk.cx === centerCx && chunk.cz === centerCz);
      const initialCenterIndex = centerSnapshotIndex();
      const initialCenter = initialCenterIndex >= 0 ? snapshotChunks[initialCenterIndex] : null;
      const centerSnapshotValid = !!initialCenter && initialCenter.blocks instanceof Uint8Array &&
        initialCenter.blocks.length === expectedChunkBytes && centerHasVoxel(initialCenter.blocks);
      if (!centerSnapshotValid) {
        // Do not rebuild the center chunk twice on the display thread. Keep the working renderer
        // responsive while the independent, time-sliced prefetch produces a valid camera chunk.
        enqueueTerrainPrefetch(state.worldSeed, centerCx, centerCz, -2000, true);
        pumpTerrainPrefetchQueue();
        lastVoxolithSnapshotAt = now - 200; // retry after a short pause rather than every RAF
      }
      if (centerSnapshotValid) {
      // Voxolith uses a palette-indexed voxel store; Moddcraft's stable block IDs are
      // passed directly as palette slots, with 0 reserved for air/transparent space.
      const paletteRGBA = new Float32Array(256 * 4);
      paletteRGBA[3] = 0;
      for (const [idText, color] of Object.entries(BLOCK_COLORS)) {
        const id = Math.max(1, Math.min(255, Number(idText)));
        const offset = id * 4;
        paletteRGBA[offset] = color[0]; paletteRGBA[offset + 1] = color[1];
        paletteRGBA[offset + 2] = color[2]; paletteRGBA[offset + 3] = 1;
      }
      for (let id = 1; id < 168; id++) {
        const offset = id * 4;
        if (paletteRGBA[offset + 3] === 0) {
          paletteRGBA[offset] = 0.48; paletteRGBA[offset + 1] = 0.48; paletteRGBA[offset + 2] = 0.48; paletteRGBA[offset + 3] = 1;
        }
      }
      const phase = ((state.time % DAY_TICKS) + DAY_TICKS) % DAY_TICKS / DAY_TICKS;
      // Moddcraft's clock convention starts at daytime: phase 0 = noon, .25 = sunset,
      // .5 = midnight, .75 = sunrise. Translate to Voxolith's convention (0 = midnight,
      // .25 = sunrise, .5 = noon, .75 = sunset) before sending time or daylight.
      const voxolithTimeOfDay = (phase + 0.5) % 1;
      const daylight = Math.max(0, Math.sin(voxolithTimeOfDay * Math.PI * 2 - Math.PI / 2));
      const weatherCycle = Math.floor(state.time / 4800);
      const weatherHash = (Math.imul((state.worldSeed ^ weatherCycle) | 0, 1664525) + 1013904223) >>> 0;
      const weatherRoll = weatherHash / 4294967296;
      const weatherPhase = state.time % 4800;
      const raining = weatherRoll > 0.91 && weatherPhase >= 850 && weatherPhase <= 3850;
      const snapshot: VoxolithSnapshot = {
        protocolVersion: 2,
        seed: state.worldSeed,
        focus: { x: self.x, y: self.y, z: self.z },
        timeOfDay: voxolithTimeOfDay,
        chunkSize: CHUNK,
        worldHeight: WORLD_H,
        paletteRGBA,
        chunks: snapshotChunks,
        environment: { daylight, raining, storm: raining && weatherRoll > 0.982, tick: state.time },
        entities: {
          players: Object.entries(state.players).map(([id, player]) => ({
            id, name: player.name || id, x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch,
            vx: player.vx, vy: player.vy, vz: player.vz, health: player.health,
            hunger: (player as PlayerView & { hunger?: number }).hunger,
            dead: !!player.dead, hurtTicks: player.hurtTicks || 0, isLocal: id === localPlayerId,
            heldItem: player.slots?.[player.selected ?? 0] || 0,
            heldCount: player.counts?.[player.selected ?? 0] || 0,
          })),
          animals: state.animals.map((animal) => ({
            id: animal.id, kind: animal.kind, x: animal.x, y: animal.y, z: animal.z,
            yaw: animal.yaw, dirX: animal.dirX, dirZ: animal.dirZ, speed: animal.speed, hurtTicks: animal.hurtTicks,
          })),
          drops: state.drops.map((drop) => ({ id: drop.id, item: drop.item, count: drop.count || 1, x: drop.x, y: drop.y, z: drop.z, age: drop.age })),
          deaths: (state.animalDeathEvents || []).map((event) => ({ eventId: event.eventId, entityId: event.animalId, kind: event.kind, x: event.x, y: event.y, z: event.z, yaw: event.yaw, time: event.time })),
          criticalHits: (state.criticalHitEvents || []).map((event) => ({ eventId: event.eventId, x: event.x, y: event.y, z: event.z, time: event.time })),
          breakEvents: (state.breakEvents || []).map((event) => ({ id: event.id, block: event.block, x: event.x, y: event.y, z: event.z, time: event.time })),
          fallingSand: (state.fallingSand || []).map((sand) => ({ x: sand.x, y: sand.y, z: sand.z, progress: sand.progress, block: sand.block })),
          mining: {
            x: self.mineX ?? -1, y: self.mineY ?? -1, z: self.mineZ ?? -1,
            progress: Math.max(0, Math.min(1, self.mineProgress || 0)), block: self.mineBlock || 0,
          },
        },
      };
      const snapshotForwarded = forwardVoxolithSnapshot(snapshot);
      if (!snapshotForwarded && now - lastVoxolithBridgeCheckAt > 250) {
        // Recheck a bridge that changed state while the snapshot was assembled.
        voxolithBridgeStatus = getVoxolithBridgeStatus();
        lastVoxolithBridgeCheckAt = now;
      }
      }
      }
    }
    // Dynamic entity transforms are independent of terrain snapshots. A 30 Hz update is
    // enough for the 20 Hz authoritative simulation plus interpolation, and avoids allocating
    // several mapped arrays on every 60-144 Hz display callback. Camera/mouse updates stay per-frame.
    if (now - lastVoxolithEntitiesAt >= 33 || !hasVoxolithEntities) {
      lastVoxolithEntitiesAt = now;
      hasVoxolithEntities = true;
      setVoxolithEntities({
      players: Object.entries(state.players).map(([id, player]) => ({
        id, name: player.name || id, x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch,
        vx: player.vx, vy: player.vy, vz: player.vz, health: player.health,
        hunger: player.hunger, dead: !!player.dead, hurtTicks: player.hurtTicks || 0,
        isLocal: id === localPlayerId,
        heldItem: player.slots?.[player.selected ?? 0] || 0,
        heldCount: player.counts?.[player.selected ?? 0] || 0,
      })),
      animals: (state.animals || []).map((animal) => ({ id: animal.id, kind: animal.kind, x: animal.x, y: animal.y, z: animal.z, yaw: animal.yaw, dirX: animal.dirX, dirZ: animal.dirZ, speed: animal.speed, hurtTicks: animal.hurtTicks })),
      drops: (state.drops || []).map((drop) => ({ id: drop.id, item: drop.item, count: drop.count || 1, x: drop.x, y: drop.y, z: drop.z, age: drop.age })),
      deaths: (state.animalDeathEvents || []).map((event) => ({ eventId: event.eventId, entityId: event.animalId, kind: event.kind, x: event.x, y: event.y, z: event.z, yaw: event.yaw, time: event.time })),
      criticalHits: (state.criticalHitEvents || []).map((event) => ({ eventId: event.eventId, x: event.x, y: event.y, z: event.z, time: event.time })),
      breakEvents: (state.breakEvents || []).map((event) => ({ id: event.id, block: event.block, x: event.x, y: event.y, z: event.z, time: event.time })),
      fallingSand: (state.fallingSand || []).map((sand) => ({ x: sand.x, y: sand.y, z: sand.z, progress: sand.progress, block: sand.block })),
      mining: {
        x: self.mineX ?? -1, y: self.mineY ?? -1, z: self.mineZ ?? -1,
        progress: Math.max(0, Math.min(1, self.mineProgress || 0)), block: self.mineBlock || 0,
      },
      });
    }
    updateLocalNavigation(state, self.x, self.z, now);
    if ((lastLocalHealth >= 0 && self.health < lastLocalHealth) || (self.hurtTicks || 0) > lastLocalHurtTicks) cameraShakeUntil = now + 260;
    lastLocalHealth = self.health;
    lastLocalHurtTicks = self.hurtTicks || 0;
    const localHurt = (self.hurtTicks || 0) > 0;
    for (let i = 0; i < handMaterials.length; i++) (handMaterials[i] as THREE.MeshStandardMaterial).color.setHex(localHurt ? 0xff2828 : handBaseColors[i]);
    const rawFrameSeconds = Math.max(0.001, Math.min(0.25, (now - lastDrawTime) / 1000));
    const dt = Math.max(0.001, Math.min(0.05, rawFrameSeconds));
    lastDrawFrameMs = rawFrameSeconds * 1000;
    lastDrawTime = now;
    // Quality is changed only by the player through Settings; no automatic FPS adjustment.
    updateLocalDeathAvatar(self, localPlayerId, now);

    // onFrame already interpolates simulation ticks. A second smoothed follow added latency
    // on top of that interpolation, making movement feel like a slide at otherwise-high FPS.
    // Use the current interpolated/predicted pose directly for immediate camera response.

    const move = self.move || [0, 0];
    const moveAmount = Math.min(1, Math.hypot(move[0], move[1]));
    const walkingTarget = self.grounded !== false ? moveAmount : 0;
    walkAmount += (walkingTarget - walkAmount) * (1 - Math.exp(-dt * 12));
    walkPhase += dt * (5 + moveAmount * 9);
    const headBob = Math.sin(walkPhase * 2) * 0.026 * walkAmount;
    const sideBob = Math.cos(walkPhase) * 0.012 * walkAmount;

    // Camera rotation follows the mouse exactly, then subtle local-space head bob adds weight
    // to walking without modifying the actual deterministic player coordinates.
    const yaw = localLook ? localLook.yaw : self.yaw;
    const pitch = localLook ? localLook.pitch : self.pitch;
    camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    const targetPosition = new THREE.Vector3(self.x, self.y, self.z);
    const respawnNotice = 'Respawned — inventory empty';
    const newLocalRespawn = (self.notice === respawnNotice && lastLocalNotice !== respawnNotice) || (previousSelfDead && !self.dead);
    previousSelfDead = !!self.dead;
    if (hasLocalTarget) {
      const correctionDistance = targetPosition.distanceTo(localLastTarget);
      const normalFrameDistance = Math.max(0.22, dt * 9.5 + 0.06);
      if (correctionDistance >= 2.5 && newLocalRespawn) {
        // Only the confirmed respawn state is allowed to snap the first-person camera.
        localVisualOffset.set(0, 0, 0);
      } else if (correctionDistance > normalFrameDistance) {
        // Keep camera position continuous even if prediction is corrected by several blocks.
        localVisualOffset.set(
          localLastVisual.x - targetPosition.x,
          localLastVisual.y - targetPosition.y,
          localLastVisual.z - targetPosition.z,
        );
      }
    } else {
      localVisualOffset.set(0, 0, 0);
      hasLocalTarget = true;
    }
    const localCorrectionRate = localVisualOffset.length() > 0.5 ? 5.5 : VISUAL_CORRECTION_RATE;
    localVisualOffset.multiplyScalar(Math.exp(-dt * localCorrectionRate));
    const visualX = targetPosition.x + localVisualOffset.x;
    const visualY = targetPosition.y + localVisualOffset.y;
    const visualZ = targetPosition.z + localVisualOffset.z;
    camera.position.set(visualX, visualY + (self.crouching ? 1.22 : STANDING_EYE_HEIGHT), visualZ);
    localLastTarget.copy(targetPosition);
    localLastVisual.set(visualX, visualY, visualZ);
    lastLocalNotice = self.notice || '';
    camera.translateX(sideBob);
    camera.translateY(headBob);
    if (now < cameraShakeUntil) {
      const shake = Math.max(0, (cameraShakeUntil - now) / 260) * 0.15;
      camera.translateX(Math.sin(now * 0.079) * shake);
      camera.translateY(Math.cos(now * 0.103) * shake * 0.72);
    }
    const thirdPerson = !!localLook?.thirdPerson;
    if (thirdPerson && !self.dead) {
      if (!lastThirdPerson || !thirdPersonBodyYawReady) {
        thirdPersonBodyYaw = self.yaw;
        thirdPersonBodyYawReady = true;
      }
      const relativeYaw = Math.atan2(Math.sin(yaw - thirdPersonBodyYaw), Math.cos(yaw - thirdPersonBodyYaw));
      if (Math.abs(relativeYaw) > 0.92) {
        const desiredBodyYaw = yaw - Math.sign(relativeYaw) * 0.78;
        const delta = Math.atan2(Math.sin(desiredBodyYaw - thirdPersonBodyYaw), Math.cos(desiredBodyYaw - thirdPersonBodyYaw));
        thirdPersonBodyYaw += delta * (1 - Math.exp(-dt * 8));
      }
    } else {
      thirdPersonBodyYaw = self.yaw;
      thirdPersonBodyYawReady = false;
    }
    lastThirdPerson = thirdPerson;
    const deathCameraActive = !!localDeathAvatar && self.dead;
    if (deathCameraActive && localDeathAvatar) {
      const corpse = localDeathAvatar.deathOrigin;
      const yawAtDeath = localDeathAvatar.deathYaw;
      camera.position.set(corpse.x + Math.sin(yawAtDeath) * 3.4, corpse.y + 2.25, corpse.z + Math.cos(yawAtDeath) * 3.4);
      camera.lookAt(corpse.x, corpse.y + 0.72, corpse.z);
    } else if (thirdPerson && !self.dead) {
      const back = 4.4;
      const thirdPitch = Math.max(-1.15, Math.min(1.15, localLook?.pitch || 0));
      // Third-person orbit keeps a fixed trailing distance while mouse pitch raises/lowers
      // the camera and the avatar head tracks the same vertical look angle.
      camera.position.set(visualX - Math.sin(yaw) * back, visualY + 1.7 + Math.sin(thirdPitch) * back * 0.56, visualZ + Math.cos(yaw) * back);
      camera.lookAt(visualX, visualY + 1.18 + Math.sin(thirdPitch) * 0.42, visualZ);
    }
    updateVisibleChunkMeshes();

    const swingAge = (now - lastHandSwingAt) / 220;
    const swing = swingAge >= 0 && swingAge < 1 ? Math.sin(swingAge * Math.PI) : 0;
    handRoot.visible = !self.dead && !thirdPerson;
    handRoot.position.set(
      0.48 + Math.sin(walkPhase) * 0.018 * walkAmount,
      -0.52 + Math.abs(Math.sin(walkPhase)) * 0.026 * walkAmount + Math.sin(now * 0.0014) * 0.004 + swing * 0.035,
      -0.86,
    );
    const swimmingHand = self.air !== undefined && self.air < 300;
    handRoot.rotation.set(
      0.08 - swing * 0.88 + (self.grounded === false ? -0.10 : 0) + (swimmingHand ? Math.sin(now * 0.006) * 0.22 : 0),
      0.04 + Math.cos(walkPhase) * 0.025 * walkAmount,
      -0.32 + Math.sin(walkPhase) * 0.04 * walkAmount + Math.sin(now * 0.0014) * 0.006 + (swimmingHand ? Math.cos(now * 0.006) * 0.14 : 0),
    );
    // Anchor the held model directly above the palm, with its front edge visible over the fingers.
    // Keep the item/block visibly above the palm rather than below the fingers.
    heldItemRoot.position.set(0.43 + Math.sin(walkPhase) * 0.012 * walkAmount, -0.59 + swing * 0.035, -0.99);
    heldItemRoot.rotation.set(-0.28 - swing * 0.48, 0.18 + Math.cos(walkPhase) * 0.02 * walkAmount, 0.10 - swing * 0.12);
    const selectedIndex = Math.max(0, Math.min(8, Math.trunc(self.selected || 0)));
    const selectedCount = self.counts?.[selectedIndex] || 0;
    const selectedItemId = selectedCount > 0 ? (self.slots?.[selectedIndex] || 0) : 0;
    // In first person, the held item replaces the entire bare hand; the hand returns only
    // when the selected hotbar slot is empty. The item remains anchored at the palm position.
    handRoot.visible = !self.dead && !thirdPerson && selectedItemId <= 0;
    syncLocalHeldItem(selectedItemId);
    heldItemRoot.visible = !self.dead && !thirdPerson && selectedItemId > 0;

    const phase = (state.time % DAY_TICKS) / DAY_TICKS;
    const sunAngle = (phase + 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const daylight = 0.12 + 0.88 * Math.max(0, sunHeight);
    // Weather is a pure function of shared seed + authoritative game ticks, so every client
    // sees the same rain/storm state without adding per-frame random data to the sim.
    const weatherCycle = Math.floor(state.time / 4800);
    const weatherHash = (Math.imul((state.worldSeed ^ weatherCycle) | 0, 1664525) + 1013904223) >>> 0;
    const weatherRoll = weatherHash / 4294967296;
    const weatherPhase = state.time % 4800;
    const biomeCellX = Math.floor(camera.position.x / 8);
    const biomeCellZ = Math.floor(camera.position.z / 8);
    const biomeCellKey = `${state.worldSeed}:${biomeCellX}:${biomeCellZ}`;
    if (biomeCellKey !== lastWeatherBiomeCellKey) {
      const sampleX = biomeCellX * 8 + 4, sampleZ = biomeCellZ * 8 + 4;
      const sampleHeight = terrainHeight(state.worldSeed, sampleX, sampleZ);
      lastWeatherBiome = terrainBiome(state.worldSeed, sampleX, sampleZ, sampleHeight);
      lastWeatherBiomeCellKey = biomeCellKey;
    }
    const coldBiome = lastWeatherBiome === 'snow' || lastWeatherBiome === 'glacier' || lastWeatherBiome === 'taiga' || lastWeatherBiome === 'alpine';
    const snowing = coldBiome && weatherRoll > 0.25 && weatherPhase >= 500 && weatherPhase <= 4300;
    const raining = !coldBiome && weatherRoll > 0.91 && weatherPhase >= 850 && weatherPhase <= 3850;
    const storm = raining && weatherRoll > 0.982;
    foliageWindUniform.value = state.time * 0.0018 * (storm ? 1.55 : raining ? 1.18 : 1.0);
    updateWeatherSurfaceResponse(raining);
    setAmbientSound('rain', raining);
    setAmbientSound('storm', storm);
    const lightning = storm && ((state.time + ((state.worldSeed >>> 0) % 1123)) % 1120) < 2;
    skyColor.copy(nightSky).lerp(daySky, daylight);
    const horizonWarmth = Math.max(0, 1 - Math.abs(sunHeight) / 0.24);
    if (sunHeight > -0.04 && sunHeight < 0.25) skyColor.lerp(new THREE.Color(0xffa064), horizonWarmth * (1 - Math.max(0, sunHeight) * 0.5));
    if (raining) skyColor.lerp(stormSky, storm ? 0.48 : 0.26);
    if (snowing) skyColor.lerp(new THREE.Color(0xb9d1e2), 0.14);
    if (lightning) skyColor.lerp(lightningSky, 0.76);
    // Promotion is atomic: the WebGL scene is hidden only when the WebGPU host has a current,
    // validated full-scene frame. A merely initialized device, stale frame, or partial host must
    // never leave a transparent/black canvas behind.
    let voxolithFullScenePrimary = isVoxolithActivePrimary();
    scene.background = voxolithFullScenePrimary ? null : skyColor;
    renderer.setClearColor(0x000000, voxolithFullScenePrimary ? 0 : 1);
    blockMaterial.colorWrite = !voxolithFullScenePrimary;
    blockMaterial.depthTest = true;
    blockMaterial.depthWrite = true;
    if (scene.fog) scene.fog.color.copy(skyColor);
    const zenithTarget = new THREE.Color(0x16345f).lerp(new THREE.Color(0x3c83c4), daylight);
    const horizonTarget = skyColor.clone().lerp(new THREE.Color(0xb8d7ed), daylight * 0.28);
    if (raining) {
      horizonTarget.lerp(new THREE.Color(0x6b8298), storm ? 0.42 : 0.24);
      zenithTarget.lerp(new THREE.Color(0x4f6076), storm ? 0.46 : 0.28);
    }
    if (snowing) {
      horizonTarget.lerp(new THREE.Color(0xd7e6ef), 0.24);
      zenithTarget.lerp(new THREE.Color(0x839caf), 0.12);
    }
    updateGlobalIrradianceProbe(zenithTarget, horizonTarget, daylight, raining || snowing);
    atmosphereMaterial.uniforms.uZenithColor.value.copy(zenithTarget);
    atmosphereMaterial.uniforms.uHorizonColor.value.copy(horizonTarget);
    atmosphereMaterial.uniforms.uNightStrength.value = Math.max(0, 1 - daylight);
    atmosphereMaterial.uniforms.uSunGlow.value = sunHeight > -0.10 ? Math.max(0.0, 1 - Math.abs(sunHeight) * 1.8) * (raining ? 0.06 : 0.24) : 0.0;
    atmosphereMaterial.uniforms.uClock.value = state.time * 0.002;
    atmosphereDome.position.copy(camera.position);
    const atmosphereRadius = Math.max(80, camera.far * 0.94);
    if (Math.abs(atmosphereDome.scale.x - atmosphereRadius) > 0.01) atmosphereDome.scale.setScalar(atmosphereRadius);
    atmosphereDome.visible = !voxolithFullScenePrimary;
    cloudMaterial.color.setHex(storm ? 0x64707e : raining ? 0x8b9cab : snowing ? 0xdde7ef : daylight < 0.2 ? 0x969eaf : 0xffffff);
    hemisphere.intensity = (0.24 + 1.18 * daylight) * (raining ? (storm ? 0.48 : 0.72) : snowing ? 0.88 : 1) + (lightning ? 1.2 : 0);
    // Rotate the procedural half-float environment with the world clock and lower IBL during
    // night/storms. This is generated locally, so it works offline and leaves all original art intact.
    scene.environmentRotation.y = -phase * Math.PI * 2;
    scene.environmentIntensity = (0.12 + 0.62 * daylight) * (raining ? (storm ? 0.54 : 0.76) : snowing ? 0.9 : 1) + (lightning ? 0.22 : 0);
    const shaderExposure = (0.92 + 0.16 * daylight) * (raining ? 0.96 : snowing ? 0.99 : 1);
    renderer.toneMappingExposure = shaderExposure;
    if (threeWebGpuReady && threeWebGpuRenderer) threeWebGpuRenderer.toneMappingExposure = shaderExposure;
    sun.color.setRGB(1.0, 0.92 - horizonWarmth * 0.18, 0.80 - horizonWarmth * 0.30);
    sun.intensity = (0.04 + 1.95 * daylight) * (raining ? (storm ? 0.42 : 0.68) : 1) + (lightning ? 1.7 : 0);
    rainDrops.visible = raining && !voxolithFullScenePrimary;
    snowFlakes.visible = snowing && !voxolithFullScenePrimary;
    if (snowFlakes.visible) {
      updateSnowParticles(dt, state.worldSeed);
      snowMaterial.opacity = storm ? 0.94 : 0.82;
      snowMaterial.size = activeQualityTier >= 3 ? 0.20 : 0.16;
    }
    rainMaterial.opacity = storm ? 0.82 : 0.62;
    rainMaterial.size = storm ? 0.30 : 0.23;
    if (raining && !voxolithFullScenePrimary) {
      // WebGPU renders its own rain; avoid computing a second, hidden 2,200-drop field.
      // On the WebGL fallback, deterministic X/Z offsets are cached per seed, removing
      // thousands of repeated sqrt/sin/cos calls while preserving the same rain pattern.
      const seedPhase = prepareRainOffsets(state.worldSeed);
      const rainCollisionSlice = rainCollisionFrame++ % 3;
      rainClock += dt;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const ox = rainOffsetX[i];
        const oz = rainOffsetZ[i];
        const totalFall = rainClock * (storm ? 32 : 24) + i * 7.31 + seedPhase * 120;
        const cycle = Math.floor(totalFall / 22);
        const fallPhase = totalFall - cycle * 22;
        const wx = camera.position.x + ox;
        const wz = camera.position.z + oz;
        const wy = camera.position.y + 13 - fallPhase;
        if (rainCycleIndex[i] !== cycle) {
          rainCycleIndex[i] = cycle; rainImpact[i] = 0; rainLastY[i] = wy;
        }
        const offset = i * 3;
        if (!rainImpact[i] && i % 3 === rainCollisionSlice) {
          const bx = Math.floor(wx), bz = Math.floor(wz);
          const previousY = Number.isFinite(rainLastY[i]) ? rainLastY[i] : wy;
          const highCell = Math.floor(Math.max(previousY, wy));
          const lowCell = Math.floor(Math.min(previousY, wy));
          let hitY = -1;
          // Sweep from the last collision sample (not last render frame) to avoid tunnelling
          // while halving the number of terrain lookups required by the rain field.
          for (let by = highCell; by >= lowCell; by--) {
            if (getCachedWorldBlock(state, bx, by, bz) !== 0) { hitY = by; break; }
          }
          rainLastY[i] = wy;
          if (hitY >= 0) {
            spawnRainSplash(bx + 0.5, hitY + 1.015, bz + 0.5, i + cycle * RAIN_COUNT);
            rainImpact[i] = 1;
          }
        } else if (rainImpact[i]) {
          rainLastY[i] = wy;
        }
        rainPositions[offset] = wx;
        rainPositions[offset + 1] = rainImpact[i] ? camera.position.y + 60 : wy;
        rainPositions[offset + 2] = wz;
      }
      (rainGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    } else {
      rainClock += raining ? dt : dt * 0.45;
    }
    crackMesh.visible = (self.mineProgress || 0) > 0.015 && Number.isFinite(self.mineX) && Number.isFinite(self.mineY) && Number.isFinite(self.mineZ) && (self.mineY ?? -1) >= 0;
    if (crackMesh.visible) {
      crackMesh.position.set((self.mineX as number) + 0.5, (self.mineY as number) + 0.5, (self.mineZ as number) + 0.5);
      crackMaterial.opacity = 0.24 + 0.68 * Math.max(0, Math.min(1, self.mineProgress || 0));
    }
    const sunDirX = Math.cos(sunAngle);
    const sunDirZ = -Math.sin(sunAngle);
    sun.position.set(camera.position.x + sunDirX * 34, camera.position.y + Math.max(0.10, sunHeight) * 34 + 6, camera.position.z + sunDirZ * 34);
    sun.target.position.set(camera.position.x, camera.position.y - 1, camera.position.z);
    sun.target.updateMatrixWorld(true);

    // Visible celestial bodies follow the same authoritative day tick as the sky and light.
    // Both are positioned relative to the player so the infinite world never leaves them behind.
    const orbitAngle = sunAngle;
    sunDisc.position.set(
      camera.position.x + Math.cos(orbitAngle) * 76,
      camera.position.y + Math.sin(orbitAngle) * 54,
      camera.position.z - Math.sin(orbitAngle) * 58,
    );
    sunDisc.visible = sunHeight > -0.06;
    sunDisc.scale.setScalar(0.88 + Math.max(0, sunHeight) * 0.22);
    atmosphereMaterial.uniforms.uSunDirection.value.copy(sunDisc.position).sub(camera.position).normalize();
    // Reproject the moving sun after camera/light transforms are updated for shader-style scattering.
    camera.updateMatrixWorld(true);
    const projectedSun = projectedSunScratch.copy(sunDisc.position).project(camera);
    const projectedSunX = projectedSun.x * 0.5 + 0.5;
    const projectedSunY = projectedSun.y * 0.5 + 0.5;
    shaderLookUniforms.sunScreenPosition.value.set(projectedSunX, projectedSunY);
    const sunOnScreen = projectedSun.z > -1 && projectedSun.z < 1 && projectedSunX > -0.08 && projectedSunX < 1.08 && projectedSunY > -0.08 && projectedSunY < 1.08;
    const shaderSunAmount = activeQualityTier >= 3 ? 0.13 : activeQualityTier === 2 ? 0.105 : activeQualityTier === 1 ? 0.035 : 0.012;
    shaderLookUniforms.sunRayStrength.value = sunOnScreen && sunHeight > 0.03
      ? shaderSunAmount * Math.min(1, Math.max(0, sunHeight) * 2.2) * (raining ? (storm ? 0.16 : 0.34) : 1)
      : 0;
    shaderLookUniforms.colorGradeStrength.value = [0.42, 0.66, 0.88, 0.96, 1.0][activeQualityTier];
    const moonAngle = orbitAngle + Math.PI;
    moonRoot.position.set(
      camera.position.x + Math.cos(moonAngle) * 76,
      camera.position.y + Math.sin(moonAngle) * 54,
      camera.position.z - Math.sin(moonAngle) * 58,
    );
    moonRoot.visible = sunHeight < 0.2;
    moonRoot.rotation.y = phase * Math.PI * 2 * 0.035;

    // Refresh the shadow map on a small cadence or after moving the shadow anchor several blocks.
    // Geometry still renders at display rate; only the costly shadow pass is throttled.
    const shadowUpdateInterval = [48, 30, 18, 12, 8][activeQualityTier];
    const shadowAnchorThreshold = [10, 7, 5, 3, 2][activeQualityTier];
    const shadowBucket = Math.floor(state.time / shadowUpdateInterval);
    if (shadowBucket !== lastShadowUpdateBucket ||
        !Number.isFinite(lastShadowAnchorX) ||
        Math.abs(camera.position.x - lastShadowAnchorX) > shadowAnchorThreshold ||
        Math.abs(camera.position.z - lastShadowAnchorZ) > shadowAnchorThreshold) {
      requestShadowRefresh();
      lastShadowUpdateBucket = shadowBucket;
      lastShadowAnchorX = camera.position.x;
      lastShadowAnchorZ = camera.position.z;
    }
    waterTexture.offset.x = (state.time * 0.0028) % 1;
    waterTexture.offset.y = (state.time * 0.0042) % 1;
    waterNormalTexture.offset.x = (state.time * -0.0048) % 1;
    waterNormalTexture.offset.y = (state.time * 0.0033) % 1;
    // Stream deterministic cloud cells around the current world region without moving the cloud objects.
    // The grid keys are absolute world coordinates, so clouds stay put as the player walks past them.
    rebuildCloudField(Math.floor(camera.position.x / CLOUD_CELL_SIZE), Math.floor(camera.position.z / CLOUD_CELL_SIZE));
    cloudRoot.position.set(0, 0, 0);
    cloudRoot.visible = !voxolithFullScenePrimary;

    if (voxolithFullScenePrimary) {
      // The custom WebGPU scene already draws players, wildlife, drops, sand, weather and
      // hit/death effects in batched buffers. Updating a second hidden set of Three.js meshes
      // duplicates animation work, transform writes and particle simulation every frame.
      targetOutline.visible = false;
    } else {
      updateTargetOutline(state, self, now);
      syncAvatars(state.players, localPlayerId, dt, now, thirdPerson, thirdPersonBodyYaw, yaw);
      syncAnimals(state.animals || [], state.animalDeathEvents || [], camera.position.x, camera.position.z, dt);
      syncDrops(state.drops || [], now, dt);
      syncFallingSandVisuals(state.fallingSand || []);
      updateBlockBreakParticles(state, dt);
      updateDeathParticles(dt);
      updateRainSplashParticles(dt);
      updateCriticalHitParticles(state, dt);
    }
    // Send the live camera/frustum independently of voxel snapshots. External Voxolith hosts
    // can update view uniforms every display frame while chunk data remains revisioned and
    // sampled only periodically. Convert OpenGL's -1..1 depth projection to WebGPU's 0..1.
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(voxolithCameraForward).normalize();
    const cameraWorldElements = camera.matrixWorld.elements;
    voxolithCameraRight.set(cameraWorldElements[0], cameraWorldElements[1], cameraWorldElements[2]).normalize();
    voxolithCameraUp.set(cameraWorldElements[4], cameraWorldElements[5], cameraWorldElements[6]).normalize();
    voxolithGpuProjection.copy(camera.projectionMatrix);
    const pe = voxolithGpuProjection.elements;
    pe[2] = 0.5 * pe[2] + 0.5 * pe[3];
    pe[6] = 0.5 * pe[6] + 0.5 * pe[7];
    pe[10] = 0.5 * pe[10] + 0.5 * pe[11];
    pe[14] = 0.5 * pe[14] + 0.5 * pe[15];
    voxolithViewProjection.multiplyMatrices(voxolithGpuProjection, camera.matrixWorldInverse);
    voxolithInverseViewProjection.copy(voxolithViewProjection).invert();
    // Keep culling planes fresh even if chunk installation did not run during this frame.
    chunkViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    voxolithFrustum.setFromProjectionMatrix(chunkViewProjection);
    for (let i = 0; i < 6; i++) {
      const plane = voxolithFrustum.planes[i], offset = i * 4;
      voxolithFrustumPlanes[offset] = plane.normal.x;
      voxolithFrustumPlanes[offset + 1] = plane.normal.y;
      voxolithFrustumPlanes[offset + 2] = plane.normal.z;
      voxolithFrustumPlanes[offset + 3] = plane.constant;
    }
    if (voxolithBridgeStatus.available || snapshotConsumerReady) {
      // Convert Moddcraft's phase (0 noon, .25 sunset, .5 midnight, .75 sunrise) to
      // Voxolith's expected timeOfDay convention before calculating the sun/moon arc.
      // This keeps sky, celestial direction and surface lighting in the same phase.
      const voxolithTimeOfDay = (phase + 0.5) % 1;
      const atmosphereAngle = (voxolithTimeOfDay - 0.25) * Math.PI * 2;
      const atmosphereElevation = Math.sin(atmosphereAngle);
      const normalize3 = (v: [number, number, number]): [number, number, number] => {
        const length = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / length, v[1] / length, v[2] / length];
      };
      const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
        a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
      ];
      const smoothAtmosphere = (a: number, b: number, value: number): number => {
        const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const atmosphereDay = smoothAtmosphere(-0.12, 0.2, atmosphereElevation);
      const atmosphereHigh = Math.max(0, Math.min(1, atmosphereElevation * 2));
      const atmosphereNight = 1 - atmosphereDay;
      const sunDirection = normalize3([Math.cos(atmosphereAngle) + 0.35, atmosphereElevation * 0.9, 0.5]);
      const moonDirection = normalize3([-Math.cos(atmosphereAngle) - 0.35, -atmosphereElevation * 0.9, -0.5]);
      const skyTop = mix3([0.02, 0.03, 0.09], mix3([0.28, 0.3, 0.6], [0.35, 0.55, 0.9], atmosphereHigh), atmosphereDay);
      const skyHorizon = mix3([0.05, 0.07, 0.16], mix3([0.98, 0.56, 0.34], [0.75, 0.82, 0.92], atmosphereHigh), atmosphereDay);
      const sunColor = mix3([1.0, 0.58, 0.28], [1.0, 0.96, 0.85], atmosphereHigh);
      const voxolithFrame: VoxolithCameraFrame = {
        viewProjection: new Float32Array(voxolithViewProjection.elements),
        inverseViewProjection: new Float32Array(voxolithInverseViewProjection.elements),
        frustumPlanes: new Float32Array(voxolithFrustumPlanes),
        cameraPosition: [camera.position.x, camera.position.y, camera.position.z],
        viewportWidth: Math.max(1, window.innerWidth),
        viewportHeight: Math.max(1, window.innerHeight),
        // The WebGPU host applies its own adaptive scale. Passing the already-budgeted
        // Three.js pixel ratio here compounded both reductions and made blocks blurry.
        pixelRatio: Math.min(1.5, Math.max(0.5, window.devicePixelRatio || 1)),
        resolutionScale: manualResolutionScale,
        shadowsEnabled: manualShadowsEnabled,
        reflectionsEnabled: manualReflectionsEnabled,
        texturesEnabled: manualTexturesEnabled,
        postProcessingEnabled: manualPostProcessingEnabled,
        qualityTier: activeQualityTier,
        daylight: atmosphereDay,
        sky: [skyColor.r, skyColor.g, skyColor.b],
        sunDirection,
        moonDirection,
        sunColor,
        moonColor: [0.86, 0.9, 1.0],
        skyTop,
        skyHorizon,
        nightFactor: atmosphereNight,
        sunIntensity: atmosphereDay,
        moonIntensity: atmosphereNight * 0.7,
        cloudCover: storm ? 0.96 : raining ? 0.78 : snowing ? 0.58 : 0.26,
        cloudColor: storm ? [0.38, 0.43, 0.51] : raining ? [0.56, 0.62, 0.70] : snowing ? [0.79, 0.84, 0.89] : [0.82, 0.87, 0.94],
        cloudDrift: storm ? [0.55, 0.32] : raining ? [0.32, 0.16] : [0.10, -0.06],
        timeOfDay: voxolithTimeOfDay,
        tick: state.time,
        raining,
        snowing,
        storm,
        thirdPerson,
        localPlayerPosition: [visualX, visualY, visualZ],
        localPlayerYaw: yaw,
        localPlayerBodyYaw: thirdPersonBodyYaw,
        cameraForward: [voxolithCameraForward.x, voxolithCameraForward.y, voxolithCameraForward.z],
        cameraRight: [voxolithCameraRight.x, voxolithCameraRight.y, voxolithCameraRight.z],
        cameraUp: [voxolithCameraUp.x, voxolithCameraUp.y, voxolithCameraUp.z],
        handSwing: handAction && now - lastHandSwingAt < 300
          ? Math.max(0, Math.sin(Math.max(0, Math.min(1, (now - lastHandSwingAt) / 300)) * Math.PI)) : 0,
        handHurt: localHurt,
      };
      setVoxolithCameraFrame(voxolithFrame);
      // setVoxolithCameraFrame() renders synchronously. Re-check AFTER it: if the fresh GPU
      // submission failed, restore WebGL's opaque sky and block writes in this very frame.
      const nowPrimary = isVoxolithActivePrimary();
      if (nowPrimary !== voxolithFullScenePrimary) {
        voxolithFullScenePrimary = nowPrimary;
        scene.background = voxolithFullScenePrimary ? null : skyColor;
        renderer.setClearColor(0x000000, voxolithFullScenePrimary ? 0 : 1);
        blockMaterial.colorWrite = !voxolithFullScenePrimary;
        cloudRoot.visible = !voxolithFullScenePrimary;
      }
    }
    const volumetricCloudsActive = manualVolumetricCloudsEnabled && activeQualityTier >= 3 && rendererMode === 'threejs' && !voxolithFullScenePrimary;
    volumetricCloudDome.position.copy(camera.position);
    volumetricCloudDome.scale.setScalar(Math.max(80, camera.far * 0.94));
    volumeCloudUniforms.uCameraPosition.value.copy(camera.position);
    volumeCloudUniforms.uTime.value = state.time * 0.002;
    volumeCloudUniforms.uWind.value.set(state.time * (storm ? 0.00020 : 0.00011), state.time * (storm ? -0.00013 : -0.00006));
    volumeCloudUniforms.uCoverage.value = storm ? 0.98 : raining ? 0.79 : snowing ? 0.70 : 0.58;
    volumeCloudUniforms.uSteps.value = activeQualityTier >= 4 ? 18 : activeQualityTier >= 3 ? 12 : 0;
    volumeCloudUniforms.uDensity.value = activeQualityTier >= 4 ? 1.08 : 0.92;
    volumeCloudUniforms.uMaxDistance.value = camera.far * 0.82;
    volumeCloudUniforms.uAmbient.value = 0.10 + daylight * 0.24;
    volumeCloudUniforms.uSunDirection.value.copy(sun.position).sub(camera.position).normalize();
    volumeCloudUniforms.uSunColor.value.copy(sun.color);
    volumeCloudUniforms.uSunIntensity.value = Math.max(0, Math.min(0.9, sun.intensity * 0.34));
    volumeCloudUniforms.uCloudTint.value.setHex(storm ? 0x697586 : raining ? 0x8c9aaa : snowing ? 0xd7e3ec : daylight < 0.2 ? 0x9eaac3 : 0xf4f7fc);
    volumetricCloudDome.visible = volumetricCloudsActive;
    cloudRoot.visible = !voxolithFullScenePrimary && !volumetricCloudsActive;
    updateWaterReflectionProbe(now, voxolithFullScenePrimary);
    const voxolithOwnsFrame = voxolithFullScenePrimary || isVoxolithActivePrimary();
    if (voxolithOwnsFrame) {
      // Voxolith owns the foreground canvas after validated promotion. Never draw a second
      // scene on top of it or run the Three.js WebGPU fallback in parallel.
      setThreeWebGpuCanvasVisible(false, true);
    } else if (threeWebGpuFallbackAllowed && threeWebGpuReady && threeWebGpuRenderer) {
      try {
        renderThreeWebGpuFrame();
        threeWebGpuFirstFrame = true;
        setThreeWebGpuCanvasVisible(true);
      } catch (error) {
        console.warn('Moddcraft: Three.js WebGPURenderer frame failed; reverting to the stable WebGL scene.', error);
        try { threeWebGpuRenderer.dispose?.(); } catch { /* best-effort cleanup */ }
        threeWebGpuRenderer = null;
        threeWebGpuReady = false;
        threeWebGpuFailed = true;
        setThreeWebGpuCanvasVisible(false);
        renderAdaptiveFallbackFrame(dt);
      }
    } else {
      setThreeWebGpuCanvasVisible(false);
      renderAdaptiveFallbackFrame(dt);
    }
  }

  function destroy() {
    rendererDestroyed = true;
    for (const chunk of chunks.values()) {
      if (chunk.mesh) {
        scene.remove(chunk.mesh);
        disposeGeometry(chunk.mesh.geometry);
      }
      if (chunk.waterMesh) {
        scene.remove(chunk.waterMesh);
        chunk.waterMesh.geometry.dispose();
      }
    }
    chunks.clear();
    chunkData.clear();
    for (const avatar of avatars.values()) {
      removeHeldObject(avatar.heldRoot, avatar.heldObject);
      for (const material of avatar.materials) material.dispose();
      for (const geometry of avatar.geometries) geometry.dispose();
    }
    if (localDeathAvatar) {
      scene.remove(localDeathAvatar.root);
      removeHeldObject(localDeathAvatar.heldRoot, localDeathAvatar.heldObject);
      for (const material of localDeathAvatar.materials) material.dispose();
      for (const geometry of localDeathAvatar.geometries) geometry.dispose();
      localDeathAvatar = null;
    }
    scene.remove(deathPoints); deathGeometry.dispose(); deathMaterial.dispose(); deathParticles.length = 0;
    scene.remove(criticalPoints); criticalGeometry.dispose(); criticalMaterial.dispose(); criticalParticles.length = 0; seenCriticalEvents.clear();
    scene.remove(rainSplashPoints); rainSplashGeometry.dispose(); rainSplashMaterial.dispose(); rainSplashParticles.length = 0;
    for (const material of handMaterials) material.dispose();
    for (const geometry of handGeometries) geometry.dispose();
    clearHeldObjects(heldItemRoot);
    for (const entry of dropMeshes.values()) disposeDropObject(entry.root);
    dropMeshes.clear();
    for (const mesh of fallingSandMeshes.values()) { scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
    fallingSandMeshes.clear();
    for (const entry of animalMeshes.values()) {
      for (const geometry of entry.geometries) geometry.dispose();
      for (const material of entry.materials) material.dispose();
    }
    animalSteering.clear();
    scene.remove(targetOutline); targetOutlineGeometry.dispose(); targetOutlineMaterial.dispose();
    scene.remove(cloudRoot);
    cloudGeometry.dispose();
    cloudMaterial.dispose();
    scene.remove(volumetricCloudDome);
    volumetricCloudDome.geometry.dispose();
    volumeCloudMaterial.dispose();
    if (waterReflectionCamera) scene.remove(waterReflectionCamera);
    waterReflectionCamera = null;
    waterReflectionTarget?.dispose();
    waterReflectionTarget = null;
    disposeChunkMeshWorker();
    document.removeEventListener('visibilitychange', voxolithVisibilityListener);
    disposeVoxolithBridge();
    scene.remove(rainDrops); rainGeometry.dispose(); rainMaterial.dispose(); rainDropletTexture.dispose();
    scene.remove(snowFlakes); snowGeometry.dispose(); snowMaterial.dispose(); snowflakeTexture.dispose();
    scene.remove(breakPoints); breakGeometry.dispose(); breakMaterial.dispose(); breakParticles.length = 0; seenBreakEvents.clear();
    scene.remove(crackMesh); crackMesh.geometry.dispose(); crackMaterial.dispose(); crackTexture.dispose();
    sunDisc.geometry.dispose();
    sunDiscMaterial.dispose();
    moonBall.geometry.dispose();
    moonMaterial.dispose();
    moonCraterMaterial.dispose();
    for (const child of moonRoot.children) if (child !== moonBall && child instanceof THREE.Mesh) child.geometry.dispose();
    blockMaterial.dispose();
    waterMaterial.dispose();
    waterTexture.dispose();
    waterNormalTexture.dispose();
    atmosphereDome.geometry.dispose();
    atmosphereMaterial.dispose();
    blockAtlasTexture.dispose();
    flatBlockAtlasTexture.dispose();
    blockNormalTexture.dispose();
    blockRoughnessTexture.dispose();
    blockMetalnessTexture.dispose();
    environmentHdri.dispose();
    scene.remove(globalIrradianceProbe);
    for (const texture of dropTextures.values()) texture.dispose();
    for (const texture of flatDropTextures.values()) texture.dispose();
    dropTextures.clear();
    flatDropTextures.clear();
    disposeLocalNavigation();
    composer.dispose();
    try { advancedComposer?.dispose?.(); } catch { /* optional Ultra/Extreme pipeline cleanup */ }
    advancedComposer = null;
    advancedSsrPass = null;
    try { threeWebGpuPipeline?.dispose?.(); } catch { /* best-effort cleanup */ }
    threeWebGpuPipeline = null;
    try { threeWebGpuRenderer?.dispose?.(); } catch { /* best-effort cleanup */ }
    threeWebGpuRenderer = null;
    threeWebGpuReady = false;
    setThreeWebGpuCanvasVisible(false);
    threeWebGpuCanvas.remove();
    renderer.dispose();
  }


  function setGraphicsSettings(settings: { qualityTier?: number; resolutionScale?: number; shadows?: boolean; reflections?: boolean; postProcessing?: boolean; textures?: boolean; globalIllumination?: boolean; volumetricClouds?: boolean }): void {
    if (typeof settings.qualityTier === 'number') applyQualityTier(settings.qualityTier);

    if (typeof settings.resolutionScale === 'number' && Number.isFinite(settings.resolutionScale)) {
      const nextResolutionScale = Math.max(0.5, Math.min(1.5, settings.resolutionScale));
      if (Math.abs(nextResolutionScale - manualResolutionScale) > 0.0001) {
        manualResolutionScale = nextResolutionScale;
        canvasWidth = 0; canvasHeight = 0; resize();
        if (threeWebGpuReady && threeWebGpuRenderer) {
          try {
            const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
            const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
            threeWebGpuRenderer.setPixelRatio(Math.max(0.5, Math.min(2, renderPixelRatioForTier(activeQualityTier, width, height) * manualResolutionScale)));
            threeWebGpuRenderer.setSize(width, height, false);
          } catch { /* The stable renderer remains available if the optional path rejects a setting. */ }
        }
      }
    }
    if (typeof settings.shadows === 'boolean' && settings.shadows !== manualShadowsEnabled) {
      manualShadowsEnabled = settings.shadows;
      renderer.shadowMap.enabled = manualShadowsEnabled;
      sun.castShadow = manualShadowsEnabled;
      if (threeWebGpuReady && threeWebGpuRenderer?.shadowMap) threeWebGpuRenderer.shadowMap.enabled = manualShadowsEnabled;
      requestShadowRefresh(); lastShadowUpdateBucket = -1;
      for (const chunk of chunks.values()) if (chunk.waterMesh) chunk.waterMesh.receiveShadow = manualShadowsEnabled && activeQualityTier >= 2;
    }
    if (typeof settings.reflections === 'boolean' && settings.reflections !== manualReflectionsEnabled) {
      manualReflectionsEnabled = settings.reflections;
      waterMaterial.clearcoat = manualReflectionsEnabled ? (activeQualityTier >= 2 ? 0.92 : 0.82) : 0.04;
      waterMaterial.clearcoatRoughness = manualReflectionsEnabled ? (activeQualityTier >= 4 ? 0.012 : activeQualityTier >= 3 ? 0.016 : 0.03) : 0.3;
      waterMaterial.roughness = manualReflectionsEnabled ? (activeQualityTier >= 4 ? 0.065 : activeQualityTier >= 3 ? 0.082 : activeQualityTier === 2 ? 0.11 : 0.15) : 0.66;
      waterMaterial.reflectivity = manualReflectionsEnabled ? 0.92 : 0.16;
      waterMaterial.metalness = manualReflectionsEnabled ? 0.0 : 0.0;
      waterMaterial.normalScale.setScalar(manualReflectionsEnabled ? (activeQualityTier >= 4 ? 0.16 : activeQualityTier >= 3 ? 0.19 : activeQualityTier === 2 ? 0.23 : 0.29) : 0.12);
      waterMaterial.needsUpdate = true;
      if (!manualReflectionsEnabled) releaseWaterReflectionProbe();
      syncWaterReflectionMaterial();
      syncAdvancedGraphicsPipeline();
    }
    if (typeof settings.postProcessing === 'boolean' && settings.postProcessing !== manualPostProcessingEnabled) manualPostProcessingEnabled = settings.postProcessing;
    if (typeof settings.globalIllumination === 'boolean') {
      manualGlobalIlluminationEnabled = settings.globalIllumination;
      if (!manualGlobalIlluminationEnabled) {
        globalIrradianceProbe.intensity = 0;
        giBounceLight.intensity = 0;
      }
    }
    if (typeof settings.volumetricClouds === 'boolean') manualVolumetricCloudsEnabled = settings.volumetricClouds;
    syncAdvancedGraphicsPipeline();
    syncWaterReflectionMaterial();
    if (typeof settings.textures === 'boolean' && settings.textures !== manualTexturesEnabled) {
      manualTexturesEnabled = settings.textures;
      blockMaterial.map = manualTexturesEnabled ? blockAtlasTexture : flatBlockAtlasTexture;
      blockMaterial.normalMap = manualTexturesEnabled ? blockNormalTexture : null;
      blockMaterial.roughnessMap = manualTexturesEnabled ? blockRoughnessTexture : null;
      blockMaterial.metalnessMap = manualTexturesEnabled ? blockMetalnessTexture : null;
      blockMaterial.roughness = manualTexturesEnabled ? (currentSurfaceWetness ? 0.76 : 1.0) : 0.9;
      blockMaterial.metalness = manualTexturesEnabled ? 0.02 : 0.015;
      blockMaterial.normalScale.setScalar(manualTexturesEnabled ? 0.12 : 0.0);
      blockMaterial.needsUpdate = true;
      waterMaterial.map = manualTexturesEnabled ? waterTexture : null;
      waterMaterial.normalMap = manualTexturesEnabled ? waterNormalTexture : null;
      waterMaterial.color.setHex(manualTexturesEnabled ? 0xffffff : 0x5c9bc5);
      waterMaterial.needsUpdate = true;
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          const itemId = material.userData?.moddcraftItemTextureId;
          if (!Number.isInteger(itemId)) continue;
          const nextMap = manualTexturesEnabled ? textureForDrop(itemId) : flatTextureForDrop(itemId);
          if (material.map !== nextMap) { material.map = nextMap; material.needsUpdate = true; }
        }
      });
    }

    // Keep the WebGPU/Voxolith compatibility renderer on the exact same manual settings.
    // The bridge stores these values before the host initializes later.
    setVoxolithGraphicsSettings({
      qualityTier: activeQualityTier,
      resolutionScale: manualResolutionScale,
      shadowsEnabled: manualShadowsEnabled,
      reflectionsEnabled: manualReflectionsEnabled,
      texturesEnabled: manualTexturesEnabled,
      postProcessingEnabled: manualPostProcessingEnabled,
    });
  }

  function setHandAction(active: boolean) {
    const now = performance.now();
    // Held mining/place input repeats the swing at a readable rate instead of freezing the arm
    // in a single awkward pose. A fresh click always starts a swing immediately.
    if (active && (!handAction || now - lastHandSwingAt > 260)) lastHandSwingAt = now;
    handAction = active;
  }

  return { draw, destroy, setHandAction, setThreeWebGPUFallbackAllowed, setGraphicsSettings, setRendererMode };
}
