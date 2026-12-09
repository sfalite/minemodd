/** Best-effort worker bridge; it always has a deterministic synchronous fallback. */
import * as Comlink from 'comlink';
import { generateTerrainChunk } from '../worldgen.js';

type TerrainWorkerApi = {
  generateChunk(seed: number, chunkX: number, chunkZ: number): Promise<ArrayBuffer>;
};

type RemoteTerrainWorker = Comlink.Remote<TerrainWorkerApi>;
let workerRemote: RemoteTerrainWorker | null = null;
let workerInstance: Worker | null = null;
let workerUnavailable = false;

function getWorkerRemote(): RemoteTerrainWorker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerRemote) return workerRemote;
  try {
    // The editor may bundle this module worker. Environments without support fall back below.
    workerInstance = new Worker(new URL('./chunk-worker.ts', import.meta.url), {
      type: 'module',
      name: 'moddcraft-terrain',
    });
    workerInstance.addEventListener('error', () => {
      workerUnavailable = true;
      workerInstance?.terminate();
      workerInstance = null;
      workerRemote = null;
    }, { once: true });
    workerRemote = Comlink.wrap<TerrainWorkerApi>(workerInstance);
    return workerRemote;
  } catch {
    workerUnavailable = true;
    workerInstance?.terminate();
    workerInstance = null;
    return null;
  }
}

export async function prefetchTerrainChunk(seed: number, chunkX: number, chunkZ: number): Promise<Uint8Array> {
  const remote = getWorkerRemote();
  if (remote) {
    try {
      const buffer = await remote.generateChunk(seed, chunkX, chunkZ);
      if (buffer && buffer.byteLength > 0) return new Uint8Array(buffer.slice(0));
    } catch {
      workerUnavailable = true;
      workerInstance?.terminate();
      workerInstance = null;
      workerRemote = null;
    }
  }
  // Same pure function as the authoritative sim, so unsupported workers do not break play.
  return generateTerrainChunk(seed, chunkX, chunkZ);
}

export function disposeTerrainWorker(): void {
  try { if (workerRemote) void workerRemote[Comlink.releaseProxy](); } catch { /* Optional proxy release. */ }
  workerInstance?.terminate();
  workerInstance = null;
  workerRemote = null;
}
