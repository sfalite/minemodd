/** Off-main-thread chunk voxel sampling and mesh generation. */
import * as Comlink from 'comlink';
import { applyTerrainModifications, generateTerrainChunk, terrainChunkKey, TERRAIN_CHUNK_SIZE as CHUNK, TERRAIN_WORLD_HEIGHT as WORLD_H, type TerrainModifications } from '../worldgen.js';
import { makeChunkGeometry, makeWaterGeometry, type ChunkMeshData } from './chunk-mesh-core.js';

type BaseChunk = { cx: number; cz: number; blocks: Uint8Array };
type ChunkMeshes = { solid: ChunkMeshData; water: ChunkMeshData; baseTerrain: BaseChunk[] };
type MeshRequest = { seed: number; cx: number; cz: number; modifications: TerrainModifications };
function makeVolume(seed: number, cx: number, cz: number, modifications: TerrainModifications): { volume: Uint8Array; baseTerrain: BaseChunk[] } {
  const width = CHUNK + 2, strideY = width * width;
  const volume = new Uint8Array((WORLD_H + 2) * strideY);
  const chunks = new Map<string, { cx: number; cz: number; base: Uint8Array; effective: Uint8Array }>();
  const get = (x: number, z: number): Uint8Array => {
    const key = terrainChunkKey(x, z);
    let entry = chunks.get(key);
    if (!entry) {
      const base = generateTerrainChunk(seed, x, z);
      const effective = modifications[key] ? base.slice() : base;
      if (modifications[key]) applyTerrainModifications(effective, x, z, modifications);
      entry = { cx: x, cz: z, base, effective };
      chunks.set(key, entry);
    }
    return entry.effective;
  };
  // Faces need only the center chunk and its four cardinal neighbors.
  const neighbours = [get(cx - 1, cz), get(cx, cz), get(cx + 1, cz), get(cx, cz - 1), get(cx, cz + 1)];
  for (let y = 0; y < WORLD_H; y++) {
    const yOffset = (y + 1) * strideY;
    for (let zLocal = -1; zLocal <= CHUNK; zLocal++) for (let xLocal = -1; xLocal <= CHUNK; xLocal++) {
      const dx = xLocal < 0 ? -1 : xLocal >= CHUNK ? 1 : 0;
      const dz = zLocal < 0 ? -1 : zLocal >= CHUNK ? 1 : 0;
      if (dx !== 0 && dz !== 0) continue;
      let source: Uint8Array;
      if (dz === 0 && dx === -1) source = neighbours[0];
      else if (dz === 0 && dx === 1) source = neighbours[2];
      else if (dx === 0 && dz === -1) source = neighbours[3];
      else if (dx === 0 && dz === 1) source = neighbours[4];
      else source = neighbours[1];
      const lx = xLocal < 0 ? CHUNK - 1 : xLocal >= CHUNK ? 0 : xLocal;
      const lz = zLocal < 0 ? CHUNK - 1 : zLocal >= CHUNK ? 0 : zLocal;
      const sourceIndex = (y * CHUNK + lz) * CHUNK + lx;
      volume[yOffset + (zLocal + 1) * width + xLocal + 1] = source[sourceIndex] || 0;
    }
  }
  // Clone unedited terrain so transferring buffers never detaches arrays used for meshing.
  const baseTerrain = [...chunks.values()].map((entry) => ({ cx: entry.cx, cz: entry.cz, blocks: entry.base.slice() }));
  return { volume, baseTerrain };
}
function sampler(volume: Uint8Array, cx: number, cz: number): (x: number, y: number, z: number) => number {
  const width = CHUNK + 2, strideY = width * width;
  const startX = cx * CHUNK, startZ = cz * CHUNK;
  return (x, y, z) => {
    const lx = x - startX, lz = z - startZ;
    if (y < -1 || y > WORLD_H || lx < -1 || lx > CHUNK || lz < -1 || lz > CHUNK) return 0;
    return volume[(y + 1) * strideY + (lz + 1) * width + lx + 1] || 0;
  };
}
function transferMeshes(meshes: ChunkMeshes): ChunkMeshes {
  const arrays = [meshes.solid.positions, meshes.solid.colors, meshes.solid.normals, meshes.solid.uvs,
    meshes.water.positions, meshes.water.colors, meshes.water.normals, meshes.water.uvs];
  const buffers = arrays.map((array) => array.buffer as ArrayBuffer);
  for (const base of meshes.baseTerrain) buffers.push(base.blocks.buffer as ArrayBuffer);
  return Comlink.transfer(meshes, buffers);
}
const api = {
  buildChunk(request: MeshRequest): ChunkMeshes {
    const { volume, baseTerrain } = makeVolume(request.seed, request.cx, request.cz, request.modifications || {});
    const getBlockAt = sampler(volume, request.cx, request.cz);
    return transferMeshes({
      solid: makeChunkGeometry(getBlockAt, request.cx, request.cz),
      water: makeWaterGeometry(getBlockAt, request.cx, request.cz),
      baseTerrain,
    });
  },
};
Comlink.expose(api);
