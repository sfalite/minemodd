/** Chunk mesh worker bridge. null means worker unsupported and caller should use local fallback. */
import * as Comlink from 'comlink';
import type { TerrainModifications } from '../worldgen.js';
import type { ChunkMeshData } from './chunk-mesh-core.js';

export type WorkerChunkMeshes = { solid: ChunkMeshData; water: ChunkMeshData; baseTerrain: Array<{ cx: number; cz: number; blocks: Uint8Array }> };
type ChunkMeshWorkerApi = { buildChunk(request: { seed: number; cx: number; cz: number; modifications: TerrainModifications }): Promise<WorkerChunkMeshes> };
type Remote = Comlink.Remote<ChunkMeshWorkerApi>;
let remote: Remote | null = null;
let instance: Worker | null = null;
let unavailable = false;
function getRemote(): Remote | null {
  if (unavailable || typeof Worker === 'undefined') return null;
  if (remote) return remote;
  try {
    instance = new Worker(new URL('./chunk-mesh-worker.ts', import.meta.url), { type: 'module', name: 'moddcraft-mesh-builder' });
    instance.addEventListener('error', () => {
      unavailable = true;
      try { instance?.terminate(); } catch { /* Worker may already be stopped. */ }
      instance = null; remote = null;
    }, { once: true });
    remote = Comlink.wrap<ChunkMeshWorkerApi>(instance);
    return remote;
  } catch {
    unavailable = true; instance?.terminate(); instance = null; remote = null;
    return null;
  }
}
export async function buildChunkMeshesOffThread(seed: number, cx: number, cz: number, modifications: TerrainModifications): Promise<WorkerChunkMeshes | null> {
  const worker = getRemote();
  if (!worker) return null;
  try { return await worker.buildChunk({ seed, cx, cz, modifications }); }
  catch {
    unavailable = true;
    try { instance?.terminate(); } catch { /* Best-effort cleanup. */ }
    instance = null; remote = null;
    return null;
  }
}
export function disposeChunkMeshWorker(): void {
  try { if (remote) void remote[Comlink.releaseProxy](); } catch { /* Best effort. */ }
  try { instance?.terminate(); } catch { /* Best effort. */ }
  instance = null; remote = null;
}
