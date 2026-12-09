/** Optional deterministic terrain worker. If the runtime blocks module workers,
 * chunk-worker-client falls back to generateTerrainChunk on the main thread. */
import * as Comlink from 'comlink';
import { generateTerrainChunk } from '../worldgen.js';

const terrainWorker = {
  generateChunk(seed: number, chunkX: number, chunkZ: number): ArrayBuffer {
    const blocks = generateTerrainChunk(seed, chunkX, chunkZ).slice();
    return Comlink.transfer(blocks.buffer as ArrayBuffer, [blocks.buffer as ArrayBuffer]);
  },
};

Comlink.expose(terrainWorker);
